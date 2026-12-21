import { initTRPC, TRPCError } from '@trpc/server';
import type { Ctx } from './context';

// tRPC building blocks. A "procedure" is one API function the web can call.
// The middlewares below are the access rules, applied before any procedure runs.

const t = initTRPC.context<Ctx>().create();

export const router = t.router;
export const publicProcedure = t.procedure;

/** Must be signed in. Inside, ctx.user is guaranteed non-null. */
export const authedProcedure = t.procedure.use(({ ctx, next }) => {
  if (!ctx.user || !ctx.user.teamId) throw new TRPCError({ code: 'UNAUTHORIZED', message: 'Sign in first.' });
  return next({ ctx: { ...ctx, user: { ...ctx.user, teamId: ctx.user.teamId } } });
});

/** Must be the team lead. */
export const leadProcedure = authedProcedure.use(({ ctx, next }) => {
  if (ctx.user.role !== 'lead') throw new TRPCError({ code: 'FORBIDDEN', message: 'Only the team lead can do this.' });
  return next();
});

/** Must be an engineer on the rota. */
export const engineerProcedure = authedProcedure.use(({ ctx, next }) => {
  if (ctx.user.role !== 'engineer') throw new TRPCError({ code: 'FORBIDDEN', message: 'Only engineers can do this.' });
  return next();
});
