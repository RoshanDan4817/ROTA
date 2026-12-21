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

## Hono

**What it is.** A small web framework. **Closest thing you know.** Express.

| Express | Hono (`apps/api/src/app.ts`) |
|---|---|
| `app.get('/health', (req, res) => res.json({ ok: true }))` | `app.get('/health', (c) => c.json({ ok: true }))` |
| `app.use(cors())` | `app.use('*', cors({...}))` |
| `app.use(helmet())` | `app.use('*', secureHeaders())` |
| `app.listen(8787)` | `export default { port, fetch: app.fetch }` in `index.ts` (Bun serves it) |

`c` (the context) holds the request (`c.req.header('Authorization')`) and builds the response. `app.request('/health')` calls a route in-process — that's how tests hit the API without a server.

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

---

## SQLite, libSQL and Turso (the database)

**What it is.** SQLite is a full SQL database stored in **one file** — no server process, no install, no user/password. libSQL is a compatible fork that can also talk to a hosted copy; **Turso** is that hosted copy (free tier), used in production.
**Closest thing you know.** MySQL, minus the server. Same `SELECT / INSERT / JOIN / UNIQUE / FOREIGN KEY` ideas.

**How this repo uses it.**
| Where | `DATABASE_URL` | What it is |
|---|---|---|
| Your machine | `file:local.db` | the file `apps/api/local.db` (git-ignored) |
| Tests | `:memory:` | a throwaway database in RAM, fresh for every test |
| Production | `https://rota-….turso.io` + token | hosted Turso. Use `https://`, not `libsql://`: the WebSocket that `libsql://` keeps open went stale on Render and every query failed until a restart. |

Same code for all three — only the URL changes (`src/db/client.ts`).

**Look inside the local file:**
```bash
cd apps/api
sqlite3 local.db '.tables'                    # list tables
sqlite3 local.db 'select name, country_code from members;'
sqlite3 local.db '.schema members'            # the CREATE TABLE statement
```

**Differences from MySQL worth knowing.** No real boolean or date types: we store booleans as 0/1 and timestamps as ISO text (`2026-12-01T08:00:00.000Z`). Foreign keys are off by default — `migrateDb` turns them on.

## Drizzle ORM

**What it is.** A TypeScript ORM: tables are defined in code, queries are typed.
**Closest thing you know.** Sequelize / Prisma, but thinner — queries look like SQL.

**How this repo uses it.**
- `src/db/schema.ts` — every table, column, unique rule and foreign key.
- `drizzle/0000_….sql` — SQL generated from the schema (the "migration"). Committed.
- `src/db/migrate.ts` — applies pending migrations; the API calls it on start-up.

```ts
// SELECT * FROM members WHERE team_id = ?
await db.select().from(members).where(eq(members.teamId, teamId));
// INSERT
await db.insert(members).values({ teamId, name: 'Asha', email: 'asha@x.com', countryCode: 'IN', timezone: 'Asia/Kolkata' });
```

| Command (in `apps/api`) | What it does |
|---|---|
| `bun run db:generate` | After editing `schema.ts`: write a new SQL migration file |
| `bun run db:migrate` | Apply migrations to `DATABASE_URL` |
| `bun run db:studio` | Open a browser UI to browse/edit data |

**Common errors.** `UNIQUE constraint failed: members.email` — that email is already on a team. `no such table` — run `bun run db:migrate`. Changed `schema.ts` but nothing happened — run `db:generate` first, then `db:migrate`.

**The tables (spec §9).** `teams`, `users` (one per signed-in person, role lead/engineer), `members` (people on a rota; `user_id` links once they sign up), `holidays` + `holiday_fetches` (cache), `rotas` (one per team per month, with stored metrics), `shifts` (one per slot), `swap_requests`.

---

## tRPC (the API layer)

**What it is.** A way to call server functions from the browser **as if they were local functions**, with TypeScript checking both sides. No REST routes, no hand-written fetch calls, no OpenAPI.
**Closest thing you know.** An Express controller + a typed client SDK generated for free.

| REST / Express idea | tRPC in this repo |
|---|---|
| route file / controller | **router** (`src/trpc/routers/me.ts`) |
| one endpoint (`GET /me`) | **procedure** (`me.get`) — `.query()` for reads, `.mutation()` for writes |
| request body validation (Joi) | `.input(zodSchema)` |
| auth middleware | `authedProcedure`, `leadProcedure`, `engineerProcedure` (`src/trpc/init.ts`) |
| `req.user` | `ctx.user` (built in `src/trpc/context.ts`) |
| client: `fetch('/me')` | web: `trpc.me.get` — autocompleted, return type known |

```ts
// server (apps/api/src/trpc/routers/me.ts)
get: authedProcedure.query(async ({ ctx }) => ({ user: ctx.user, ... }))
// web (Phase 3)
const { data } = useQuery(trpc.me.get.queryOptions());   // data is fully typed
```

Over HTTP it's ordinary requests: `GET /trpc/me.get`. Without a token you get `401 {"error": {"message": "Sign in first." ...}}`.

**The access rules** (checked before any procedure body runs):
- `authedProcedure` — signed in, else 401 UNAUTHORIZED
- `leadProcedure` — signed in **and** lead, else 403 FORBIDDEN
- `engineerProcedure` — signed in **and** engineer, else 403

**Shared types.** The web imports only `type AppRouter` from `@rota/api/router` — no server code goes to the browser; types disappear at build time.

## Clerk (sign-in)

**What it is.** Hosted sign-up/sign-in: forms, password hashing, email verification, sessions, brute-force protection. **Closest thing you know.** Auth0 / Cognito.

**How it flows here.**
```
Browser: Clerk sign-in form → Clerk issues a short-lived signed token (JWT)
Web → API: every call sends  Authorization: Bearer <token>
API (src/auth/verify.ts): verifyToken() checks the signature with our secret key
                          and that it was issued for our web origin
API (src/trpc/context.ts): find or create our own user row → ctx.user
```
The API never sees passwords. The role (lead/engineer) comes from **our** database, never from the browser.

**First sign-in** (`src/auth/provision.ts`): verified email on a team's member list → engineer of that team; otherwise → lead of a new team with the 8-person sample team. Unverified email → refused.

**Common errors.** `[auth] CLERK_SECRET_KEY is not set` in the API log → copy keys into `apps/api/.env`. Every call 401 with a token → the web origin doesn't match `WEB_ORIGIN`, or the API and web use keys from different Clerk applications.

---

## Next.js (the web app, `apps/web`)

**What it is.** A React framework: each folder under `src/app/` is a URL. **Closest thing you know.** React + React Router, with the server part built in.

| File | URL / role |
|---|---|
| `src/app/layout.tsx` | wraps every page (Clerk + data providers) |
| `src/app/page.tsx` | `/` — sends you to your role's home |
| `src/app/(lead)/dashboard/page.tsx` | `/dashboard` — `(lead)` is a *route group*: groups pages under one layout without adding to the URL |
| `src/app/(lead)/layout.tsx` | lead-only shell; sends engineers to `/my-shifts` |
| `src/app/(engineer)/…` | engineer pages, phone-friendly |
| `src/app/sign-in/[[...sign-in]]/page.tsx` | Clerk's sign-in form (`[[...x]]` = catch-all, Clerk uses sub-paths) |
| `src/proxy.ts` | runs before every request; sends signed-out visitors to sign-in (Next 16 renamed `middleware.ts` → `proxy.ts`) |

`'use client'` at the top of a file = it runs in the browser (needed for hooks like `useState`, `useQuery`). Our data pages are all client components: they call the API with the user's token.

**Commands (in `apps/web`):** `bun run dev` (http://localhost:3100), `bun run build`, `bun test` (time formatting tests).

## Calling the API from the web (tRPC + React Query)

```tsx
const trpc = useTRPC();
const { data, error, isPending, refetch } = useQuery(trpc.rota.get.queryOptions({ month }));
const generate = useMutation(trpc.rota.generate.mutationOptions());
generate.mutate({ month, coverage: { blockHours: 8, headcount: 1 } });
```
- **React Query** caches results and tracks loading/error state (like SWR).
- `src/lib/trpc.tsx` adds `Authorization: Bearer <Clerk token>` to every call and retries when the server can't be reached (free-tier wake-up), not on real errors.
- Types flow from the API: rename a field in a router and the web stops compiling until it's fixed.

## Styling (Tailwind)

Utility classes in JSX (`className="rounded-md border px-3"`). Our colours are tokens in `src/app/globals.css` (`bg-surface`, `text-muted`, `text-accent`, `bg-warning-soft`…). Shared bits: `src/components/ui.tsx` (Button, Card, PageHeader, Badge) and `src/components/States.tsx` (Loading, Empty, ErrorState) — every screen uses the same three states.

## Environment files

| File | For | Contains |
|---|---|---|
| `apps/api/.env` | API | `DATABASE_URL`, `CLERK_SECRET_KEY`, `CLERK_PUBLISHABLE_KEY`, `WEB_ORIGIN` |
| `apps/web/.env.local` | web | `NEXT_PUBLIC_API_URL`, `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY`, `CLERK_SECRET_KEY` |

Both are git-ignored; `.env.example` next to each shows the keys. Anything starting `NEXT_PUBLIC_` is visible in the browser — never put a secret there.

---

## Deployment (Phase 4)

Three free services, one job each:

| Service | Hosts | Express-world equivalent | Its settings live in |
|---|---|---|---|
| **Turso** | the database (hosted SQLite, "libSQL") | a hosted MySQL/Postgres | Turso dashboard → database → URL + token |
| **Render** | the API, as a Docker container | Heroku / a VM running `node server.js` | Render dashboard → service → Environment |
| **Vercel** | the Next.js website | Netlify / static hosting with server functions | Vercel dashboard → project → Settings → Environment Variables |
| **Clerk** | sign-in (already set up) | Passport + your own users table | Clerk dashboard |

```
browser ──► Vercel (website) ──tRPC + Clerk token──► Render (API) ──► Turso (database)
                 ▲                                         │
                 └──────────── Clerk (sign-in) ◄───────────┘ (token check)
```

**Docker in one paragraph.** A Dockerfile is a recipe for a tiny Linux machine with Bun, our code and its packages already installed. Render follows the recipe (`apps/api/Dockerfile`) on every push and runs the result. Try it locally:
```bash
docker build -f apps/api/Dockerfile -t rota-api .      # from the repo root
docker run -p 8790:8787 -e DATABASE_URL=file:/tmp/x.db rota-api
curl localhost:8790/health                               # {"ok":true}
```

**Environment variables in production.** Same names as the local `.env` files, typed into each dashboard instead. Nothing secret is in git. Migrations run automatically every time the API starts.

**Free-tier behaviour.** Render's free API *sleeps after 15 minutes* without traffic; the next request wakes it in ~30–50 s. The website shows "Waking the server…" and retries by itself.
