import { app } from './app';

// Bun starts an HTTP server for any default export with { port, fetch }.
export default {
  port: Number(process.env.PORT ?? 8787),
  fetch: app.fetch,
};
