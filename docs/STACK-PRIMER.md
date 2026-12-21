# Stack primer

A short guide to each tool in this repo, written for someone who knows Node/npm, Express and MySQL but not this stack. Each section: what it is, the closest thing you already know, how this repo uses it, the commands that matter, and common errors. Sections are added as the build reaches each tool.

---

## Bun

**What it is.** A JavaScript/TypeScript runtime, package manager and test runner in one binary.
**Closest thing you know.** Node + npm + Jest, rolled together. It runs `.ts` files directly — no `tsc` build step, no `ts-node`.

**How this repo uses it.** Runs the API (`bun src/index.ts`), installs all packages (`bun install`), and runs every test (`bun test`). Any default export shaped `{ port, fetch }` becomes an HTTP server — see `apps/api/src/index.ts`.

| Command | What it does | npm equivalent |
|---|---|---|
| `bun install` | Install everything for all workspaces (writes `bun.lock`) | `npm install` |
| `bun add <pkg> --cwd apps/api` | Add a dependency to one app | `npm i <pkg> -w apps/api` |
| `bun run <script>` | Run a `package.json` script | `npm run <script>` |
| `bun test` | Run `*.test.ts` files in the current folder tree | `npx jest` |
| `bun --watch src/index.ts` | Run and restart on file change | `nodemon` |

Tests import from `bun:test`: `import { test, expect } from 'bun:test'` — same `expect(...)` style as Jest.

**Common errors.**
- `Cannot find module '../x'` — wrong relative path or the file doesn't exist yet.
- `bun: command not found` — install with `sudo pacman -S bun`.
- Port already in use — another `bun run dev` is still running; stop it or set `PORT=8788`.

## Bun workspaces (the monorepo)

**What it is.** One repository holding several packages that can import each other.
**Closest thing you know.** npm workspaces / Lerna.

**How this repo uses it.** The root `package.json` lists `"workspaces": ["apps/*", "packages/*"]`:

```
apps/api         @rota/api      Bun + Hono + tRPC server (all rota logic lives here)
apps/web         @rota/web      Next.js web app (added in phase 3)
packages/shared  @rota/shared   country table, enums, validation schemas used by both
```

`bun install` at the root links them together, so `apps/api` can `import { COUNTRIES } from '@rota/shared'` without publishing anything. `@rota/shared` has no build step: its `package.json` points straight at `src/index.ts`.

Root scripts run across all workspaces: `bun run test`, `bun run typecheck`, `bun run dev`.

## Hono (preview — used from Task 12)

**What it is.** A small web framework. **Closest thing you know.** Express.
`app.get('/health', (c) => c.json({ ok: true }))` is Express's `app.get('/health', (req, res) => res.json({ ok: true }))`. `c` (the "context") holds the request and builds the response. `app.request('/health')` calls a route in-process, which is how the tests hit the API without starting a server.

**Version note.** Hono 5.x is installed; `@hono/trpc-server` 0.4.x declares `hono >= 4`, so it's compatible.
