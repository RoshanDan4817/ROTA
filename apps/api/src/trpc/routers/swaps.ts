import { monthSchema, swapRequestSchema } from '@rota/shared';
import { TRPCError } from '@trpc/server';
import { and, eq, inArray, or } from 'drizzle-orm';
import { z } from 'zod';
import type { DbOrTx } from '../../db/client';
import { members, rotas, shifts, swapRequests, type MemberRow, type RotaRow, type SwapRow } from '../../db/schema';
import { previewSwap, summarize, type SwapAsk } from '../../rota';
import { loadSwapState, toAssignment, toMemberInput } from '../../rota/load';
import { authedProcedure, engineerProcedure, router } from '../init';
import type { Ctx } from '../context';

// Swap requests (spec §6.7). An engineer previews and sends; the colleague
// accepts or declines. On accept everything is re-checked against the
// current rota, because it may have changed since the request was sent.

type AuthedCtx = Ctx & { user: { id: string; teamId: string } };

const byName = (state: { members: { id: string; name: string }[] }, id: string) =>
  state.members.find((m) => m.id === id)?.name ?? 'A former member';

/** The caller's own member row (engineers only). */
async function myMember(ctx: AuthedCtx): Promise<MemberRow> {
  const [m] = await ctx.db.select().from(members).where(eq(members.userId, ctx.user.id));
  if (!m) throw new TRPCError({ code: 'FORBIDDEN', message: "Your account isn't linked to a team member." });
  return m;
}

/** The published rota a shift belongs to, if it's in the caller's team; else NOT_FOUND. */
async function rotaOfShift(db: DbOrTx, teamId: string, shiftId: string): Promise<RotaRow> {
  const [row] = await db.select({ rota: rotas }).from(shifts).innerJoin(rotas, eq(rotas.id, shifts.rotaId))
    .where(and(eq(shifts.id, shiftId), eq(rotas.teamId, teamId)));
  if (!row) throw new TRPCError({ code: 'NOT_FOUND', message: 'Shift not found.' });
  if (row.rota.status !== 'published') throw new TRPCError({ code: 'BAD_REQUEST', message: 'Swaps open once the rota is published.' });
  return row.rota;
}

async function ownRequest(db: DbOrTx, teamId: string, id: string): Promise<SwapRow> {
  const [row] = await db.select({ swap: swapRequests }).from(swapRequests).innerJoin(rotas, eq(rotas.id, swapRequests.rotaId))
    .where(and(eq(swapRequests.id, id), eq(rotas.teamId, teamId)));
  if (!row) throw new TRPCError({ code: 'NOT_FOUND', message: 'Request not found.' });
  return row.swap;
}

async function preview(ctx: AuthedCtx, input: z.infer<typeof swapRequestSchema>) {
  const me = await myMember(ctx);
  const rota = await rotaOfShift(ctx.db, ctx.user.teamId, input.shiftId);
  const ask: SwapAsk = { requesterMemberId: me.id, ...input };
  return { me, rota, ask, result: previewSwap(await loadSwapState(ctx.db, rota, ctx.now()), ask) };
}

export const swapsRouter = router({
  // Input: { shiftId, targetMemberId, targetShiftId? } · Who: engineer (shiftId must be theirs)
  // Output: SwapPreview { allowed, violations, warnings, deltas, spread {before, after}, apply }
  preview: engineerProcedure.input(swapRequestSchema).query(async ({ ctx, input }) => (await preview(ctx, input)).result),

  // Input: same as preview · Who: engineer · Output: the new request (status 'pending')
  // Refused with the first reason if the preview says it isn't allowed.
  create: engineerProcedure.input(swapRequestSchema).mutation(async ({ ctx, input }) => {
    const { me, rota, result } = await preview(ctx, input);
    if (!result.allowed) {
      throw new TRPCError({ code: 'BAD_REQUEST', message: result.violations[0]?.detail ?? 'This swap is not allowed.' });
    }
    const [row] = await ctx.db.insert(swapRequests).values({
      rotaId: rota.id, requesterMemberId: me.id, requesterShiftId: input.shiftId,
      targetMemberId: input.targetMemberId, targetShiftId: input.targetShiftId ?? null,
      type: input.targetShiftId ? 'trade' : 'give', status: 'pending', preview: result,
    }).returning();
    return row!;
  }),

  // Input: { id, accept } · Who: the engineer who was asked · Output: the updated request
  // Accept re-checks everything; if the swap is no longer possible → CONFLICT and status 'invalid'.
  respond: engineerProcedure.input(z.object({ id: z.string(), accept: z.boolean() })).mutation(async ({ ctx, input }) => {
    const me = await myMember(ctx);
    const req = await ownRequest(ctx.db, ctx.user.teamId, input.id);
    if (req.targetMemberId !== me.id) throw new TRPCError({ code: 'FORBIDDEN', message: 'This request was not sent to you.' });
    if (req.status !== 'pending') throw new TRPCError({ code: 'CONFLICT', message: `This swap is no longer possible: it is ${req.status}.` });
    const nowIso = ctx.now().toISOString();

    if (!input.accept) {
      const [row] = await ctx.db.update(swapRequests).set({ status: 'declined', decidedAt: nowIso }).where(eq(swapRequests.id, req.id)).returning();
      return row!;
    }

    const failure = await ctx.db.transaction(async (tx) => {
      const [rota] = await tx.select().from(rotas).where(eq(rotas.id, req.rotaId));
      const state = await loadSwapState(tx, rota!, ctx.now());
      const result = previewSwap(state, {
        requesterMemberId: req.requesterMemberId, shiftId: req.requesterShiftId,
        targetMemberId: req.targetMemberId, targetShiftId: req.targetShiftId ?? undefined,
      });
      if (!result.allowed) {
        const v = result.violations[0];
        // Phrase it for the person accepting, not the sender.
        if (!v) return 'the rota has changed.';
        if (v.code === 'NOT_OWNER') return 'the shift has changed hands since the request was sent.';
        if (v.code === 'PAST') return 'the shift has already started.';
        return `${byName(state, v.memberId)}: ${v.detail}.`;
      }

      const byId = new Map(state.members.map((m) => [m.id, m]));
      for (const change of result.apply) {
        const old = state.assignments.find((a) => a.id === change.shiftId)!;
        await tx.update(shifts).set({
          memberId: change.memberId,
          points: change.points,
          flags: [...old.flags.filter((f) => f !== 'SWAPPED'), 'SWAPPED'],
          reason: { ...old.reason, swappedFrom: old.memberId ? byId.get(old.memberId)?.name : undefined },
        }).where(eq(shifts.id, change.shiftId));
      }
      // Recompute the month's totals and warnings with the new owners.
      const rows = await tx.select().from(shifts).where(eq(shifts.rotaId, rota!.id));
      const summary = summarize(state, rows.map(toAssignment));
      await tx.update(rotas).set({ metrics: summary }).where(eq(rotas.id, rota!.id));
      await tx.update(swapRequests).set({ status: 'accepted', decidedAt: nowIso, preview: result }).where(eq(swapRequests.id, req.id));
      // Other pending requests touching these shifts can no longer go ahead.
      const touched = [req.requesterShiftId, ...(req.targetShiftId ? [req.targetShiftId] : [])];
      const others = await tx.select().from(swapRequests).where(and(eq(swapRequests.rotaId, rota!.id), eq(swapRequests.status, 'pending'),
        or(inArray(swapRequests.requesterShiftId, touched), inArray(swapRequests.targetShiftId, touched))));
      if (others.length) {
        await tx.update(swapRequests).set({ status: 'invalid', decidedAt: nowIso }).where(inArray(swapRequests.id, others.map((o) => o.id)));
      }
      return null;
    });

    if (failure) {
      await ctx.db.update(swapRequests).set({ status: 'invalid', decidedAt: nowIso }).where(eq(swapRequests.id, req.id));
      throw new TRPCError({ code: 'CONFLICT', message: `This swap is no longer possible: ${failure}` });
    }
    const [row] = await ctx.db.select().from(swapRequests).where(eq(swapRequests.id, req.id));
    return row!;
  }),

  // Input: { id } · Who: the engineer who sent it (pending only) · Output: the updated request
  cancel: engineerProcedure.input(z.object({ id: z.string() })).mutation(async ({ ctx, input }) => {
    const me = await myMember(ctx);
    const req = await ownRequest(ctx.db, ctx.user.teamId, input.id);
    if (req.requesterMemberId !== me.id) throw new TRPCError({ code: 'FORBIDDEN', message: 'Only the sender can cancel this request.' });
    if (req.status !== 'pending') throw new TRPCError({ code: 'CONFLICT', message: `This request is already ${req.status}.` });
    const [row] = await ctx.db.update(swapRequests).set({ status: 'cancelled', decidedAt: ctx.now().toISOString() }).where(eq(swapRequests.id, req.id)).returning();
    return row!;
  }),

  // Input: { month } · Who: lead → all requests; engineer → ones they sent or received
  // Output: [{ id, type, status, requester {id,name}, target {id,name}, shift, targetShift, preview, createdAt, decidedAt }]
  // Pending requests whose shift has started are marked 'expired' on the way out.
  list: authedProcedure.input(z.object({ month: monthSchema })).query(async ({ ctx, input }) => {
    const [rota] = await ctx.db.select().from(rotas).where(and(eq(rotas.teamId, ctx.user.teamId), eq(rotas.month, input.month)));
    if (!rota) return [];
    let rows = await ctx.db.select().from(swapRequests).where(eq(swapRequests.rotaId, rota.id));
    if (ctx.user.role !== 'lead') {
      const me = await myMember(ctx);
      rows = rows.filter((r) => r.requesterMemberId === me.id || r.targetMemberId === me.id);
    }
    const shiftRows = new Map((await ctx.db.select().from(shifts).where(eq(shifts.rotaId, rota.id))).map((s) => [s.id, s]));
    const memberRows = new Map((await ctx.db.select().from(members).where(eq(members.teamId, ctx.user.teamId))).map((m) => [m.id, toMemberInput(m)]));
    const nowIso = ctx.now().toISOString();
    const expired: string[] = [];
    const out = rows.map((r) => {
      const shift = shiftRows.get(r.requesterShiftId);
      const targetShift = r.targetShiftId ? shiftRows.get(r.targetShiftId) : undefined;
      const earliest = [shift?.startUtc, targetShift?.startUtc].filter(Boolean).sort()[0];
      let status = r.status;
      if (status === 'pending' && earliest && earliest <= nowIso) {
        status = 'expired';
        expired.push(r.id);
      }
      const person = (id: string) => ({ id, name: memberRows.get(id)?.name ?? 'A former member' });
      const slim = (s?: typeof shift) => (s ? { id: s.id, startUtc: s.startUtc, endUtc: s.endUtc } : null);
      return {
        id: r.id, type: r.type, status, requester: person(r.requesterMemberId), target: person(r.targetMemberId),
        shift: slim(shift), targetShift: slim(targetShift), preview: r.preview, createdAt: r.createdAt, decidedAt: r.decidedAt,
      };
    });
    if (expired.length) await ctx.db.update(swapRequests).set({ status: 'expired', decidedAt: nowIso }).where(inArray(swapRequests.id, expired));
    return out.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }),
});
