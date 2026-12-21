# Rota

> **Disclaimer.** I'm not familiar with Bun, Hono and tRPC. I created this mainly with the help of the Hermes agent connected to Claude. My initial plan was a Next.js frontend, an Express.js backend and PostgreSQL, all in a single Docker Compose file, hosted either locally via ngrok or on services like the ones I've used for this project. Thank you.

A fair, explainable on-call rota for a support team spread across India, the Gulf, Europe and the US.
A lead generates a month of follow-the-sun shifts that respect local public holidays, weekends and quiet hours; engineers see their shifts in their own time and swap them with a preview of what the swap does.

| | |
|---|---|
| **Web app** | https://rota-lyart.vercel.app |
| **API** | https://rota-api-0912.onrender.com (`/health`) |
| **Test accounts** | in the submission email: a demo lead and two linked engineers who can swap with each other, with December 2026 and January 2027 published. Or sign up with any email: every new sign-up gets its own sandbox team of 8 sample members. |
| **Decisions** | [ASSUMPTIONS.md](ASSUMPTIONS.md), including hosting limits and the "Not done" list |

> The API is on Render's free tier and sleeps after 15 minutes. The first request then takes ~30–50 s; the web app shows "Waking the server…" and retries by itself.

There is **no mobile app**: engineers use the web app, which is built phone-first. Why, and how a mobile client would plug in, is in [ASSUMPTIONS.md → Mobile](ASSUMPTIONS.md#mobile).

---

## Run it locally

### Prerequisites
- [Bun](https://bun.sh) 1.4 or newer (`bun --version`)
- A free [Clerk](https://clerk.com) application (for sign-in). In its dashboard:
  **Configure → Email, phone, username**: Email address **on** with *Verify at sign-up → Email code*, Password **on**, Phone number **off**.
  **Configure → API keys**: you'll need the publishable key (`pk_test_…`) and secret key (`sk_test_…`).

No database server is needed: locally the API uses a SQLite file (`apps/api/local.db`), created on first start.

### Steps
```bash
git clone https://github.com/RoshanDan4817/ROTA.git rota
cd rota
bun install

cp apps/api/.env.example apps/api/.env          # then fill in CLERK_SECRET_KEY and CLERK_PUBLISHABLE_KEY
cp apps/web/.env.example apps/web/.env.local    # then fill in NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY and CLERK_SECRET_KEY

bun run dev
```
This starts both apps:

| App | URL |
|---|---|
| Web (Next.js) | http://localhost:3100 |
| API (Bun + Hono + tRPC) | http://localhost:8787 (`curl localhost:8787/health` → `{"ok":true}`) |

The API applies database migrations every time it starts. Open http://localhost:3100, **sign up**, enter the emailed code, and you land on the Dashboard as a lead with a sample team. Pick a month → **Generate rota** → **Publish**.

### Trying the engineer side
Engineers are team members whose email the lead entered. Two ways in:
1. **Invite** (easiest): Team → add a member with an email you can read → keep "Email them an invitation" ticked (or press **Send invite** on their row). The email's link opens sign-up with the address filled in.
2. **Sign up yourself**: Team → edit a sample member (e.g. Maria) → set their email to a second address you own (`you+eng@gmail.com` works) → in a private window, sign up with exactly that address.

Either way they land on **My shifts** as that member. To try swaps you need two engineers; repeat with another member.

> Anyone whose email isn't on a team when they first sign in becomes a lead with their own sandbox. So add the engineer's email *before* they sign up.

### Tests and checks
```bash
bun run test        # all packages: rota engine, API (tRPC on in-memory SQLite), web helpers
bun run typecheck
```
Useful API scripts (run in `apps/api`):
```bash
bun scripts/print-rota.ts 2026-12            # generate the sample team's month in the terminal, with load table
bun scripts/print-rota.ts 2026-12 why 25 2   # explain one shift (day 25, block 2)
bun scripts/check-holidays.ts 2026           # which holiday source answers for each supported country
bun run db:studio                            # browse local.db in the browser (Drizzle Studio)
```

---

## How it's built

```
apps/
  api/        Bun + Hono + tRPC. The rota logic lives here (src/rota/), plus the database (Drizzle + libSQL),
              the holiday service (src/holidays/) and auth (src/auth/). Dockerfile for hosting.
  web/        Next.js 16 (App Router) + Tailwind + TanStack Query, Clerk for sign-in.
packages/
  shared/     zod schemas, country data (weekends, time zones, holiday sources), colours — used by both apps.
docs/
  STACK-PRIMER.md                 plain-English guide to every tool in the stack
  POINTS.md                       how fairness points work, with worked examples
  ROADMAP.md                      the detailed plan for everything under "Not done"
  superpowers/specs/…-design.md   the design spec
  superpowers/plans/…md           the task-by-task build plan
```

- **Rota engine** (`apps/api/src/rota/`), pure functions, no I/O: `slots` (UTC blocks for the month) → `eligibility` (holidays, 12 h rest, quiet hours 00:00–05:00 local) → `generate` (greedy, lowest load wins, deterministic) → `peerGroups` (fairness classes, structural-imbalance findings) → `explain` (plain-English "why") → `swap` (preview and validation).
- **API**: every procedure checks the Clerk token, looks the user's role up in our database, and only touches their own team's rows. The web app imports the API's router *type*, so a renamed field breaks the web build rather than production.
- **Holidays**: Nager.Date → Google public-holiday calendars → manual entry, cached in the database for 30 days.

## How it was developed

Built with **agentic development**, using the **Hermes agent** connected to **Claude** as the coding assistant. The workflow:

- **Spec first.** The brief was turned into a design spec and a task-by-task plan (`docs/superpowers/`) before any code. Every open question was decided by me and recorded in [ASSUMPTIONS.md](ASSUMPTIONS.md).
- **One task at a time, reviewed.** The agent built a single plan task, then stopped with a report: what changed, test output, decisions taken, and a hands-on check for me to run. The next task started only after I'd checked it.
- **Tests before code.** Logic was written test-first (failing test, then the code to pass it). That's 200 tests across the packages.
- **Changes on request.** Features added mid-build (member colours, email invitations) were proposed as a short design, approved, added to the spec, then built the same way.
- **Learning as I went.** The stack (Bun, Hono, tRPC, Drizzle, Turso) was new to me. [docs/STACK-PRIMER.md](docs/STACK-PRIMER.md) is the plain-English guide written alongside the build.
- **Commits** follow the tasks, so the history shows the order things were built in.

## Deployment

| Part | Host | Settings |
|---|---|---|
| Database | Turso (hosted libSQL) | database URL **as `https://…turso.io`** (not `libsql://`) + token. Put it in the same region as the API. |
| API | Render, free web service, Docker | Dockerfile `./apps/api/Dockerfile`, build context `.` (repo root; **no** root directory), health check `/health`. Env: `DATABASE_URL`, `DATABASE_AUTH_TOKEN`, `CLERK_SECRET_KEY`, `CLERK_PUBLISHABLE_KEY`, `WEB_ORIGIN`. `render.yaml` is a blueprint of the same. |
| Web | Vercel | Root directory `apps/web`, install command `cd ../.. && bun install --frozen-lockfile`. Env: `NEXT_PUBLIC_API_URL`, `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY`, `CLERK_SECRET_KEY`, `NEXT_PUBLIC_CLERK_SIGN_IN_URL=/sign-in`, `NEXT_PUBLIC_CLERK_SIGN_UP_URL=/sign-up` |

`WEB_ORIGIN` must be the web app's address **exactly as the browser shows it, with no trailing slash** (`https://rota-lyart.vercel.app`); the API only accepts calls and tokens from that origin.

## Troubleshooting

| Symptom | Cause |
|---|---|
| Browser console: *CORS request did not succeed*, status **(null)** | The API isn't running (or is waking up). Check `curl <api>/health`. |
| Browser console: *CORS header 'Access-Control-Allow-Origin' missing*, status **204** | `WEB_ORIGIN` doesn't match the site's address exactly (often a trailing `/`). |
| *Publishable key not valid* | `apps/web/.env.local` still has the `pk_test_xxx` placeholder. |
| Every call returns 401 | API and web use keys from different Clerk applications, or `CLERK_SECRET_KEY` is missing in `apps/api/.env`. The API logs the reason as `[auth] …`. |
| Sign-up asks for a phone number | Turn phone numbers off in the Clerk dashboard (see Prerequisites). |
| Hosted API: every call fails after it has been up a while, log shows `[auth] Failed query: …` | `DATABASE_URL` uses `libsql://` (one long-lived WebSocket that can go stale). Use `https://` instead. |
| Port 3100 or 8787 already in use | Change `--port` in `apps/web/package.json` / `PORT` in `apps/api/.env` (and `WEB_ORIGIN` to match). |
