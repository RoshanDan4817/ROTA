import { router } from './init';
import { holidaysRouter } from './routers/holidays';
import { meRouter } from './routers/me';
import { membersRouter } from './routers/members';
import { rotaRouter } from './routers/rota';
import { teamRouter } from './routers/team';

// The whole API. The web app imports only the *type* AppRouter, which gives it
// autocomplete and type checks for every call without shipping server code.
export const appRouter = router({
  me: meRouter,
  team: teamRouter,
  members: membersRouter,
  holidays: holidaysRouter,
  rota: rotaRouter,
  // swaps (Task 15)
});

export type AppRouter = typeof appRouter;
