# Stack primer

A short guide to each tool in this repo, written for someone who knows Node/npm, Express and MySQL but not this stack. Each section: what it is, the closest thing you already know, how this repo uses it, the commands that matter, and common errors. Sections are added as the build reaches each tool.

---

## TypeScript for JavaScript developers

TypeScript = JavaScript + labels describing what values look like. Bun strips the labels before running, so the code that runs is plain JS. The labels let the editor and `bun run typecheck` catch typos and wrong arguments before anything runs.

| You see | Meaning | Plain JS |
|---|---|---|
| `function f(member: MemberInput): Exclusion \| null` | parameter must look like a member; returns an exclusion **or** null | `function f(member)` |
| `interface Slot { startUtc: string; seat: number }` | describes an object's shape (like a JSDoc `@typedef`); gone at runtime | — |
| `interface A extends B { … }` | everything B has, plus more | — |
| `name?: string` | optional property | — |
| `'lead' \| 'engineer'` | only these exact values allowed | a string |
| `Slot[]` | array of slots | an array |
| `Map<string, Slot[]>` | Map with string keys and slot-array values | `new Map()` |
| `import type { Slot } from './types'` | import only the description | line disappears |
| `x!` | "trust me, not undefined" | `x` |
| `a ?? b` | `a`, or `b` if `a` is null/undefined | ≈ `a \|\| b` |
| `a?.b` | `a.b`, or undefined if `a` is missing (no crash) | same in modern JS |
| `const [a, b] = f()` | array destructuring | same in JS |

Reading tip: cover the labels with your thumb and read it as JS. Each engine file starts with a comment saying what it decides.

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

---

## How the rota engine works (`apps/api/src/rota/`)

Pure functions — no database, network or clock. The API gathers inputs, calls the engine, stores the result. Tests call the engine directly.

| File | Question it answers |
|---|---|
| `types.ts` | What shapes of data exist (Slot, MemberInput, Assignment, Reason…) |
| `slots.ts` | Which slots does this month have? (`buildSlots`) |
| `time.ts` | What does this UTC slot look like on someone's clock? |
| `eligibility.ts` | Who may take this slot? hard rules (inactive, holiday, 12 h rest) + quiet hours |
| `points.ts` | How heavy is this slot for this person? (`slotPoints`) |
| `generate.ts` | Who gets each slot? (greedy: lowest points wins; relax quiet hours or leave a gap only as a last resort) |
| `peerGroups.ts` | Who could cover each block in daytime; who can cover exactly the same blocks (fairness classes) |
| `metrics.ts` | Per-person totals; structural-imbalance warnings |
| `carryOver.ts` | What each person carries into next month |
| `explain.ts` | The plain-English "why" lines for a shift |
| `swap.ts` | What a swap would do, before anyone accepts it |
| `index.ts` | Front door: `generateRota(input)` + re-exports |

**See it run:** `cd apps/api && bun scripts/print-rota.ts 2026-12` prints the month grid, per-person load and warnings; add `why 25 2` to explain day 25, block 2.

**Luxon** (date library): `DateTime.fromISO(iso, { zone: 'utc' }).setZone('Asia/Kolkata')` converts a UTC time to Indian local time, applying daylight-saving rules for that date. `.toFormat('HH:mm')` formats it; `.weekday` gives Mon=1 … Sun=7.
