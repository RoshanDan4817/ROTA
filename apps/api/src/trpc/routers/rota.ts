import { coverageSchema, monthSchema } from '@rota/shared';
import { TRPCError } from '@trpc/server';
import { and, eq, gte, inArray, max } from 'drizzle-orm';
import { z } from 'zod';
import { members, rotas, shifts, swapRequests } from '../../db/schema';
import { ensureHolidays } from '../../holidays/service';
import { explainShift, generateRota } from '../../rota';
import { loadEngineInput, teamMembers, toAssignment, toMemberInput } from '../../rota/load';
import type { Coverage } from '../../rota/types';
import { authedProcedure, leadProcedure, router } from '../init';

const monthInput = z.object({ month: monthSchema });

export const rotaRouter = router({
  // Input: { month, coverage: { blockHours, headcount }, confirm? } · Who: lead
  // Output: { needsConfirm: false, rotaId } — or, for a published rota without confirm,
  //         { needsConfirm: true, pendingSwaps, acceptedSwaps } and nothing changes.
  // Shifts that already started are kept; pending swaps on this rota are cancelled.
  generate: leadProcedure
    .input(z.object({ month: monthSchema, coverage: coverageSchema, confirm: z.boolean().optional() }))
    .mutation(async ({ ctx, input }) => {
      const teamId = ctx.user.teamId;
      const now = ctx.now();
      const nowIso = now.toISOString();
      const [existing] = await ctx.db.select().from(rotas).where(and(eq(rotas.teamId, teamId), eq(rotas.month, input.month)));

      if (existing) {
        const existingShifts = await ctx.db.select({ startUtc: shifts.startUtc }).from(shifts).where(eq(shifts.rotaId, existing.id));
        const started = existingShifts.some((s) => s.startUtc < nowIso);
        const coverageChanged = existing.blockHours !== input.coverage.blockHours || existing.headcount !== input.coverage.headcount;
        if (started && coverageChanged) {
          throw new TRPCError({ code: 'BAD_REQUEST', message: 'Block length and people per block cannot change once the month has started.' });
        }
        if (existing.status === 'published' && !input.confirm) {
          const swaps = await ctx.db.select({ status: swapRequests.status }).from(swapRequests).where(eq(swapRequests.rotaId, existing.id));
          return {
            needsConfirm: true as const,
            pendingSwaps: swaps.filter((s) => s.status === 'pending').length,
            acceptedSwaps: swaps.filter((s) => s.status === 'accepted').length,
          };
        }
      }

      const engineInput = await loadEngineInput(ctx.db, teamId, input.month, input.coverage, now, ctx.fetcher);
      const result = generateRota(engineInput);
      const { assignments, ...summary } = result;
      const metrics = { metrics: summary.metrics, peerGroups: summary.peerGroups, fairnessClasses: summary.fairnessClasses, findings: summary.findings, spread: summary.spread };

      const rotaId = await ctx.db.transaction(async (tx) => {
        const values = {
          teamId, month: input.month, blockHours: input.coverage.blockHours, headcount: input.coverage.headcount,
          algorithmVersion: result.algorithmVersion, inputSnapshot: engineInput, metrics, generatedAt: new Date().toISOString(),
        };
        let id: string;
        if (existing) {
          id = existing.id;
          await tx.update(rotas).set(values).where(eq(rotas.id, id));
          await tx.update(swapRequests).set({ status: 'cancelled', decidedAt: nowIso })
            .where(and(eq(swapRequests.rotaId, id), eq(swapRequests.status, 'pending')));
          await tx.delete(shifts).where(and(eq(shifts.rotaId, id), gte(shifts.startUtc, nowIso)));
        } else {
          const [row] = await tx.insert(rotas).values({ ...values, status: 'draft' }).returning();
          id = row!.id;
        }
        const lockedRows = existing ? await tx.select().from(shifts).where(eq(shifts.rotaId, id)) : [];
        const lockedByKey = new Map(lockedRows.map((s) => [`${s.startUtc}|${s.seat}`, s]));
        const fresh = [];
        for (const a of assignments) {
          const keep = lockedByKey.get(`${a.startUtc}|${a.seat}`);
          if (keep) await tx.update(shifts).set({ flags: a.flags, reason: a.reason, points: a.points }).where(eq(shifts.id, keep.id));
          else fresh.push({ rotaId: id, ...a });
        }
        for (let i = 0; i < fresh.length; i += 100) await tx.insert(shifts).values(fresh.slice(i, i + 100));
        return id;
      });
      return { needsConfirm: false as const, rotaId };
    }),

  // Input: { month } · Who: lead · Output: { ok: true } — engineers can now see it and request swaps
  publish: leadProcedure.input(monthInput).mutation(async ({ ctx, input }) => {
    const [r] = await ctx.db.update(rotas).set({ status: 'published' })
      .where(and(eq(rotas.teamId, ctx.user.teamId), eq(rotas.month, input.month))).returning();
    if (!r) throw new TRPCError({ code: 'NOT_FOUND', message: 'Generate the rota first.' });
    return { ok: true as const };
  }),

  // Input: { month } · Who: any team member (engineers: published rotas only)
  // Output: null when there is nothing to show, else { rota, shifts (with plain-English explanation), members, metrics, findings, peerGroups, fairnessClasses, spread }
  get: authedProcedure.input(monthInput).query(async ({ ctx, input }) => {
    const [rota] = await ctx.db.select().from(rotas).where(and(eq(rotas.teamId, ctx.user.teamId), eq(rotas.month, input.month)));
    if (!rota || (ctx.user.role !== 'lead' && rota.status !== 'published')) return null;
    const memberRows = await teamMembers(ctx.db, ctx.user.teamId);
    const byId = new Map(memberRows.map((m) => [m.id, toMemberInput(m)]));
    const rows = (await ctx.db.select().from(shifts).where(eq(shifts.rotaId, rota.id)))
      .sort((a, b) => a.startUtc.localeCompare(b.startUtc) || a.seat - b.seat);
    return {
      rota: {
        id: rota.id, month: rota.month, status: rota.status, generatedAt: rota.generatedAt,
        coverage: { blockHours: rota.blockHours as Coverage['blockHours'], headcount: rota.headcount as Coverage['headcount'] },
      },
      shifts: rows.map((s) => ({
        id: s.id, startUtc: s.startUtc, endUtc: s.endUtc, dayIndex: s.dayIndex, blockIndex: s.blockIndex, seat: s.seat,
        memberId: s.memberId, points: s.points, flags: s.flags, explanation: explainShift(toAssignment(s), byId),
      })),
      members: memberRows.map((m) => ({ ...toMemberInput(m), color: m.color ?? '#737373' })),
      metrics: rota.metrics?.metrics ?? [],
      findings: rota.metrics?.findings ?? [],
      peerGroups: rota.metrics?.peerGroups ?? {},
      fairnessClasses: rota.metrics?.fairnessClasses ?? {},
      spread: rota.metrics?.spread ?? { team: 0, byClass: {} },
    };
  }),

  // Input: { month } · Who: lead
  // Output: { status none|draft|published, generatedAt, filledPct, gaps, relaxed, spreadTeam, findings,
  //           holidayWarnings (countries with no holiday data), pendingSwaps, teamChangedSinceGeneration }
  dashboard: leadProcedure.input(monthInput).query(async ({ ctx, input }) => {
    const teamId = ctx.user.teamId;
    const year = Number(input.month.slice(0, 4));
    const countries = (await ctx.db.selectDistinct({ c: members.countryCode }).from(members).where(eq(members.teamId, teamId))).map((r) => r.c);
    const holidayWarnings = (await ensureHolidays(ctx.db, countries, year, { fetcher: ctx.fetcher, now: ctx.now() }))
      .filter((h) => h.source === 'none');
    const [rota] = await ctx.db.select().from(rotas).where(and(eq(rotas.teamId, teamId), eq(rotas.month, input.month)));
    if (!rota) {
      return { status: 'none' as const, generatedAt: null, filledPct: 0, gaps: 0, relaxed: 0, spreadTeam: 0, findings: [], holidayWarnings, pendingSwaps: 0, teamChangedSinceGeneration: false };
    }
    const rows = await ctx.db.select().from(shifts).where(eq(shifts.rotaId, rota.id));
    const gaps = rows.filter((s) => s.memberId === null).length;
    const pending = await ctx.db.select({ id: swapRequests.id }).from(swapRequests)
      .where(and(eq(swapRequests.rotaId, rota.id), inArray(swapRequests.status, ['pending'])));
    const [{ lastChange }] = (await ctx.db.select({ lastChange: max(members.updatedAt) }).from(members).where(eq(members.teamId, teamId))) as [{ lastChange: string | null }];
    return {
      status: rota.status,
      generatedAt: rota.generatedAt,
      filledPct: rows.length ? Math.round(((rows.length - gaps) / rows.length) * 100) : 0,
      gaps,
      relaxed: rows.filter((s) => s.flags.includes('QUIET_HOURS_RELAXED')).length,
      spreadTeam: rota.metrics?.spread.team ?? 0,
      findings: rota.metrics?.findings ?? [],
      holidayWarnings,
      pendingSwaps: pending.length,
      teamChangedSinceGeneration: !!lastChange && lastChange > rota.generatedAt,
    };
  }),
});
