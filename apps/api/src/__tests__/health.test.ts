import { describe, expect, test } from 'bun:test';
import { createApp } from '../app';
import { freshDb } from '../db/testing';

describe('HTTP app', () => {
  test('GET /health returns ok', async () => {
    const app = createApp(await freshDb());
    const res = await app.request('/health');
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
  });

  test('tRPC is mounted at /trpc and rejects calls without a token', async () => {
    const app = createApp(await freshDb());
    const res = await app.request('/trpc/me.get');
    expect(res.status).toBe(401);
  });

  test('CORS allows the web origin only', async () => {
    const app = createApp(await freshDb());
    const ok = await app.request('/health', { headers: { Origin: 'http://localhost:3000' } });
    expect(ok.headers.get('access-control-allow-origin')).toBe('http://localhost:3000');
    const evil = await app.request('/health', { headers: { Origin: 'https://evil.example' } });
    expect(evil.headers.get('access-control-allow-origin')).toBeNull();
  });

  test('security headers are set', async () => {
    const app = createApp(await freshDb());
    const res = await app.request('/health');
    expect(res.headers.get('x-content-type-options')).toBe('nosniff');
  });
});
