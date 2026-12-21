import { eq } from 'drizzle-orm';
import { members, teams } from '../../db/schema';
import { authedProcedure, router } from '../init';

export const meRouter = router({
  // Input: none · Who: any signed-in user
  // Output: { user: {id, email, role}, team: {id, name}, member: row | null } — the web uses role to pick lead or engineer screens
  get: authedProcedure.query(async ({ ctx }) => {
    const [team] = await ctx.db.select().from(teams).where(eq(teams.id, ctx.user.teamId));
    const [member] = await ctx.db.select().from(members).where(eq(members.userId, ctx.user.id));
    return {
      user: { id: ctx.user.id, email: ctx.user.email, role: ctx.user.role },
      team: { id: team!.id, name: team!.name },
      member: member ?? null,
    };
  }),
});
