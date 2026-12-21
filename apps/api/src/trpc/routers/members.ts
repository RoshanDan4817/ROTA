import { memberInputSchema, pickColor } from '@rota/shared';
import { TRPCError } from '@trpc/server';
import { and, asc, eq } from 'drizzle-orm';
import { z } from 'zod';
import type { DbOrTx } from '../../db/client';
import { members, type MemberRow } from '../../db/schema';
import { env } from '../../env';
import { authedProcedure, leadProcedure, router } from '../init';

const EMAIL_TAKEN = 'This email already belongs to a team member.';

/** A member of the caller's team, or NOT_FOUND (also for other teams' ids — no hint they exist). */
async function ownMember(db: DbOrTx, teamId: string, id: string): Promise<MemberRow> {
  const [m] = await db.select().from(members).where(and(eq(members.id, id), eq(members.teamId, teamId)));
  if (!m) throw new TRPCError({ code: 'NOT_FOUND', message: 'Member not found.' });
  return m;
}

/** CONFLICT if a teammate (other than `exceptId`) already has this colour. */
async function assertColorFree(db: DbOrTx, teamId: string, color: string, exceptId?: string) {
  const [taken] = await db.select({ id: members.id, name: members.name }).from(members)
    .where(and(eq(members.teamId, teamId), eq(members.color, color)));
  if (taken && taken.id !== exceptId) throw new TRPCError({ code: 'CONFLICT', message: `${taken.name} already uses this colour.` });
}

async function teamColors(db: DbOrTx, teamId: string): Promise<string[]> {
  return (await db.select({ c: members.color }).from(members).where(eq(members.teamId, teamId)))
    .map((r) => r.c)
    .filter((c): c is string => !!c);
}

async function assertEmailFree(db: DbOrTx, email: string, exceptId?: string) {
  const [taken] = await db.select({ id: members.id }).from(members).where(eq(members.email, email));
  if (taken && taken.id !== exceptId) throw new TRPCError({ code: 'CONFLICT', message: EMAIL_TAKEN });
}

export const membersRouter = router({
  // Input: none · Who: any team member
  // Output: lead → full rows; engineer → { id, name, countryCode, timezone, active, color } (no emails)
  list: authedProcedure.query(async ({ ctx }) => {
    const rows = await ctx.db.select().from(members).where(eq(members.teamId, ctx.user.teamId)).orderBy(asc(members.name));
    if (ctx.user.role === 'lead') return rows;
    return rows.map(({ id, name, countryCode, timezone, active, color }) => ({ id, name, countryCode, timezone, active, color }));
  }),

  // Input: { name, email, countryCode, timezone, color? } · Who: lead · Output: the new row
  // No colour given → the first unused palette colour in the team.
  create: leadProcedure.input(memberInputSchema).mutation(async ({ ctx, input }) => {
    await assertEmailFree(ctx.db, input.email);
    const teamId = ctx.user.teamId;
    if (input.color) await assertColorFree(ctx.db, teamId, input.color);
    const color = input.color ?? pickColor(await teamColors(ctx.db, teamId));
    const [row] = await ctx.db.insert(members).values({ ...input, color, teamId }).returning();
    return row!;
  }),

  // Input: { id, ...any member fields } · Who: lead · Output: the updated row
  update: leadProcedure
    .input(memberInputSchema.partial().extend({ id: z.string() }))
    .mutation(async ({ ctx, input }) => {
      const { id, ...changes } = input;
      const current = await ownMember(ctx.db, ctx.user.teamId, id);
      if (changes.color && changes.color !== current.color) await assertColorFree(ctx.db, ctx.user.teamId, changes.color, id);
      if (changes.email && changes.email !== current.email) {
        if (current.userId) {
          throw new TRPCError({ code: 'BAD_REQUEST', message: 'This person has signed up; their email is their login and cannot be changed here.' });
        }
        await assertEmailFree(ctx.db, changes.email, id);
      }
      const [row] = await ctx.db.update(members).set(changes).where(eq(members.id, id)).returning();
      return row!;
    }),

  // Input: { id, active } · Who: lead · Output: the updated row (inactive members get no new shifts)
  setActive: leadProcedure.input(z.object({ id: z.string(), active: z.boolean() })).mutation(async ({ ctx, input }) => {
    await ownMember(ctx.db, ctx.user.teamId, input.id);
    const [row] = await ctx.db.update(members).set({ active: input.active }).where(eq(members.id, input.id)).returning();
    return row!;
  }),

  // Input: { id } · Who: lead · Output: the updated row (invitedAt set)
  // Emails an invitation; the link opens our sign-up page with their email filled in.
  invite: leadProcedure.input(z.object({ id: z.string() })).mutation(async ({ ctx, input }) => {
    const m = await ownMember(ctx.db, ctx.user.teamId, input.id);
    if (m.userId) throw new TRPCError({ code: 'BAD_REQUEST', message: `${m.name} has already signed up.` });
    if (m.email.endsWith('@example.invalid')) {
      throw new TRPCError({ code: 'BAD_REQUEST', message: 'Sample members have no real email. Edit their email first.' });
    }
    if (!ctx.invite) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: 'Invitations are not configured.' });
    try {
      await ctx.invite(m.email, `${env.WEB_ORIGIN}/sign-up`);
    } catch (err) {
      console.error('[invite]', (err as Error).message);
      throw new TRPCError({ code: 'BAD_GATEWAY', message: 'Could not send the invitation. Please try again.' });
    }
    const [row] = await ctx.db.update(members).set({ invitedAt: ctx.now().toISOString() }).where(eq(members.id, m.id)).returning();
    return row!;
  }),
});
