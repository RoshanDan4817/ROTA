import { and, count, eq } from 'drizzle-orm';
import { z } from 'zod';
import { holidays, members, rotas, swapRequests, teams } from '../../db/schema';
import { seedSampleTeam } from '../../seed/sampleTeam';
import { authedProcedure, leadProcedure, router } from '../init';

export const teamRouter = router({
  // Input: none · Who: any team member · Output: { id, name, memberCount }
  get: authedProcedure.query(async ({ ctx }) => {
    const [team] = await ctx.db.select().from(teams).where(eq(teams.id, ctx.user.teamId));
    const [{ n }] = (await ctx.db.select({ n: count() }).from(members).where(eq(members.teamId, ctx.user.teamId))) as [{ n: number }];
    return { id: team!.id, name: team!.name, memberCount: n };
  }),

  // Input: { name } · Who: lead · Output: { id, name }
  rename: leadProcedure.input(z.object({ name: z.string().trim().min(1).max(80) })).mutation(async ({ ctx, input }) => {
    await ctx.db.update(teams).set({ name: input.name }).where(eq(teams.id, ctx.user.teamId));
    return { id: ctx.user.teamId, name: input.name };
  }),

  // Input: none · Who: lead · Output: { ok: true }
  // Wipes the team's rotas, swaps, members and manual holidays, then re-adds the 8 sample members.
  resetSample: leadProcedure.mutation(async ({ ctx }) => {
    const teamId = ctx.user.teamId;
    await ctx.db.transaction(async (tx) => {
      const teamRotas = await tx.select({ id: rotas.id }).from(rotas).where(eq(rotas.teamId, teamId));
      for (const r of teamRotas) await tx.delete(swapRequests).where(eq(swapRequests.rotaId, r.id));
      await tx.delete(rotas).where(eq(rotas.teamId, teamId)); // shifts go with them (cascade)
      await tx.delete(members).where(eq(members.teamId, teamId));
      await tx.delete(holidays).where(and(eq(holidays.teamId, teamId), eq(holidays.source, 'manual')));
      await seedSampleTeam(tx, teamId);
    });
    return { ok: true as const };
  }),
});
