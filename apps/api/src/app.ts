import { trpcServer } from '@hono/trpc-server';
import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { secureHeaders } from 'hono/secure-headers';
import type { Db } from './db/client';
import { env } from './env';
import { createContext } from './trpc/context';
import { appRouter } from './trpc/router';

// The HTTP app (think: an Express app). Built by a function so tests can pass
// an in-memory database; index.ts passes the real one.
export function createApp(db: Db) {
  const app = new Hono();

  app.use('*', secureHeaders());
  app.use(
    '*',
    cors({
      origin: (origin) => (origin === env.WEB_ORIGIN ? origin : null), // only our web app may call from a browser
      allowHeaders: ['Authorization', 'Content-Type'],
      allowMethods: ['GET', 'POST', 'OPTIONS'],
    }),
  );

  // Liveness probe for Render's health check.
  app.get('/health', (c) => c.json({ ok: true }));

  // All API calls: /trpc/<router>.<procedure>, e.g. /trpc/me.get
  app.use(
    '/trpc/*',
    trpcServer({
      endpoint: '/trpc',
      router: appRouter,
      createContext: (_opts, c) => createContext(db, c.req.header('Authorization')),
    }),
  );

  return app;
}
