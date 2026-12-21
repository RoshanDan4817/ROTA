import { Hono } from 'hono';

// The Hono app (think: an Express app). Kept separate from the server entry
// (index.ts) so tests can call app.request(...) without opening a port.
export const app = new Hono();

// Liveness probe used by Render's health check and by the README smoke test.
app.get('/health', (c) => c.json({ ok: true }));
