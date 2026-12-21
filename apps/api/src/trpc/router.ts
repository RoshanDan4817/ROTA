import { router } from './init';
import { meRouter } from './routers/me';

// The whole API. The web app imports only the *type* AppRouter, which gives it
// autocomplete and type checks for every call without shipping server code.
export const appRouter = router({
  me: meRouter,
  // team, members, holidays (Task 13) · rota (Task 14) · swaps (Task 15)
});

export type AppRouter = typeof appRouter;
