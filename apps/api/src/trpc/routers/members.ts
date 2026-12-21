import { memberInputSchema } from '@rota/shared';
import { TRPCError } from '@trpc/server';
import { and, asc, eq } from 'drizzle-orm';
import { z } from 'zod';
import type { DbOrTx } from '../../db/client';
import { members, type MemberRow } from '../../db/schema';
import { authedProcedure, leadProcedure, router } from '../init';

const EMAIL_TAKEN = 'This email already belongs to a team member.';

/** A member of the caller's team, or NOT_FOUND (also for other teams' ids — no hint they exist). */
async function ownMember(db: DbOrTx, teamId: string, id: string): Promise<MemberRow> {
  const [m] = await db.select().from(members).where(and(eq(members.id, id), eq(members.teamId, teamId)));
  if (!m) throw new TRPCError({ code: 'NOT_FOUND', message: 'Member not found.' });
  return m;
}

async function assertEmailFree(db: DbOrTx, email: string, exceptId?: string) {
  const [taken] = await db.select({ id: members.id }).from(members).where(eq(members.email, email));
  if (taken && taken.id !== exceptId) throw new TRPCError({ code: 'CONFLICT', message: EMAIL_TAKEN });
}

export const membersRouter = router({
  // Input: none · Who: any team member
  // Output: lead → full rows; engineer → { id, name, countryCode, timezone, active } (no emails)
  list: authedProcedure.query(async ({ ctx }) => {
    const rows = await ctx.db.select().from(members).where(eq(members.teamId, ctx.user.teamId)).orderBy(asc(members.name));
    if (ctx.user.role === 'lead') return rows;
    return rows.map(({ id, name, countryCode, timezone, active }) => ({ id, name, countryCode, timezone, active }));
  }),

  // Input: { name, email, countryCode, timezone } · Who: lead · Output: the new row
  create: leadProcedure.input(memberInputSchema).mutation(async ({ ctx, input }) => {
    await assertEmailFree(ctx.db, input.email);
    const [row] = await ctx.db.insert(members).values({ ...input, teamId: ctx.user.teamId }).returning();
    return row!;
  }),

  // Input: { id, ...any member fields } · Who: lead · Output: the updated row
  update: leadProcedure
    .input(memberInputSchema.partial().extend({ id: z.string() }))
    .mutation(async ({ ctx, input }) => {
      const { id, ...changes } = input;
      const current = await ownMember(ctx.db, ctx.user.teamId, id);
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
});
