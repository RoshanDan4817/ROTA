# Rota (on-call rota planner) — Design

Status: draft for approval · Date: 2026-12-21 · Source brief: `On-call Rota Planner - Take-home Assignment.pdf`

## 1. Intent

A support lead currently fills a monthly on-call spreadsheet by hand for a team spread across India, the Gulf, Europe and the US. The result is unfair (same people get weekends), unsafe (people paged at 3 am local) and blind to public holidays. Rota generates a fair month rota in the API, explains every assignment, shows times in each person's local zone, and lets engineers swap shifts with a preview of what the swap does.

This is a take-home (≈8 h budget, 7-day deadline). Reviewers weigh, in order: rota logic quality and explainability → ASSUMPTIONS.md honesty → professional, non-AI-looking UI. "One feature done well beats five done halfway."

## 2. Goals, non-goals, anti-goals

**Goals**
- Lead (web): manage team members (name, email, country, IANA timezone), choose a month + coverage, generate the rota, view it in own time and each member's time, see per-person load and *why* each shift went to whom.
- Engineer (web, phone-friendly): sign in, see my upcoming shifts in my local time, see the team month in my local time, request a swap with a fairness/coverage preview, accept/decline incoming swaps.
- Public holidays per member's country from an external API, respected by the generator.
- Persistence surviving API restarts; API + web deployed publicly on free tiers for ≥14 days.
- Seeded test data (≥5 members across India, Gulf, Europe, US).

**Non-goals**
- **Mobile app (React Native/Expo) — dropped by decision of the developer** ("I haven't worked with mobile; better to drop it than build it blind"). The engineer role is served by a responsive web view. The API stays client-agnostic (tRPC + Bearer token) so an Expo client can be added later; recorded under "Not done".
- Email/push notifications, multiple teams per lead, payroll/compensation, on-call paging integration.

**Anti-goals (failure even if it "works")**
- A silent failure: an unfilled slot, a country with no holiday data, or a relaxed rule that the lead cannot see. Every such case shows a visible flag and a fix action.
- Unexplainable assignments ("the algorithm decided").
- UI that looks AI-generated: gradients, glow, emoji headings, hero sections, default library styling, marketing copy.
- Rota logic in the client.

## 3. Constraints (fixed by the brief)

| Part | Requirement |
|---|---|
| Repo | One public GitHub monorepo, normal (unsquashed) commit history |
| API | Bun + Hono, tRPC on top of Hono; rota logic lives here |
| Web | Next.js |
| Shared | Web consumes the tRPC API and its types |
| Hosting | API and web at public URLs, free tier, no spend, ≥14 days up; web must call the hosted API |
| Data | Survives API restart |
| Secrets | Not in repo; `.env.example` committed |
| Docs | README (clone → run locally), ASSUMPTIONS.md (every decision + hosting limits + "Not done") |
| Holidays | External API (Nager.Date suggested); uncovered countries handled defensibly |

Verified 2026-12-21: Nager.Date `AvailableCountries` does **not** include IN, AE, SA, QA, KW, OM; it does include BH, GB, DE, IE, NL, US.

## 4. Approaches considered (decided in conversation)

| Decision | Chosen | Rejected | Why |
|---|---|---|---|
| Shift model | **Follow-the-sun** UTC blocks (default 3×8 h, lead-configurable block length and headcount) | 24 h per person per day; fully custom lead-defined shifts | Removes night paging by construction, splits work across regions; still satisfies "lead chooses coverage". *Chosen by developer.* |
| Algorithm | Greedy cost-based assignment with recorded reasons | ILP/constraint solver | Explainable, deterministic, cheap swap previews; solver output is hard to justify per shift |
| Monorepo | Bun workspaces | Turborepo | No extra tooling; caching not needed at this size |
| DB | SQLite via Turso (hosted libSQL) + Drizzle ORM | Neon Postgres | Local dev = plain file, zero install for reviewers; hosted copy persists |
| Auth | Clerk (hosted), Bearer JWT verified in API | Better Auth in API | Fastest secure path; avoids cross-site cookies between Vercel and Render |
| Hosting | API: Render free (Docker); Web: Vercel; DB: Turso | Fly.io (card), self-tunnel (uptime) | Free, no card; sleep/wake limit documented |
| UI kit | Tailwind + shadcn/ui with own tokens | Mantine | Owns the look; avoids default styling tell |
| Time lib | Luxon | date-fns-tz | Clear IANA/DST handling |
| Mobile | Dropped (see non-goals) | Expo thin client as optional last step | Developer decision |

Rows other than "Shift model" and "Mobile" were proposed by the assistant and not objected to; treat them as the assistant's calls.

## 5. Architecture

```
ROTA/
  apps/api      Bun + Hono + tRPC (@hono/trpc-server). Rota engine, holiday service, auth, DB.
  apps/web      Next.js (App Router) + Clerk + tRPC client (@trpc/react-query) + Tailwind/shadcn
  packages/shared  zod schemas, enums (roles, swap status), country→weekend map, constants
```
- `apps/api` exports `type AppRouter`; web imports the type only (no runtime API code in web).
- Rota engine = pure functions in `apps/api/src/rota/` (no DB, no I/O): input snapshot → slots, assignments, reasons, metrics. All I/O (DB, holidays) happens in tRPC procedures around it.
- Times are stored and computed in UTC (ISO strings / epoch ms); conversion to local happens only for eligibility checks (in API) and display (in web).

## 6. Domain rules

### 6.1 Month and slots
- A month `YYYY-MM` covers UTC `[first day 00:00, next month first day 00:00)`.
- Coverage config: `blockHours ∈ {4, 6, 8, 12}` (default 8), `headcount ∈ {1,2,3}` per block (default 1). Blocks start at 00:00 UTC.
- Slot = (UTC day, block index, seat index). Default month of 30 days → 90 slots.

### 6.2 Hard constraints (never relaxed)
1. **Local public holiday**: member is ineligible if the slot overlaps any part of a holiday date in the member's local timezone.
2. **Rest**: at least 12 h between the end of one of a member's shifts and the start of their next (prevents back-to-back blocks).
3. **Active**: inactive members are never assigned.

### 6.3 Soft-hard constraint (relaxed only as a last resort, with a flag)
4. **Quiet hours**: slot must not overlap 00:00–05:00 member-local ("the 3 am rule"). If no member is eligible for a slot under rules 1–4, rule 4 is relaxed for that slot; the assignment is flagged `QUIET_HOURS_RELAXED` and shown in red on the rota and dashboard.
5. If still nobody is eligible, the slot is left **unfilled** and flagged `COVERAGE_GAP` with the per-member exclusion reasons. Never silently.

With the default 3×8 h model, this naturally yields: 00–08 UTC → India (05:30–13:30 IST) and US West evening; 08–16 UTC → India afternoon, Gulf, Europe; 16–24 UTC → US, UK (winter).

### 6.4 Cost (fairness)
For each eligible member, cost of taking a slot = their running **load points** for the month + carry-over, where a shift's points are:
- base: `blockHours / 8`
- `+0.5` if the slot touches the member's **local weekend** (country map: Fri–Sat for SA, QA, KW, OM, BH; Sat–Sun for AE and all others)
- `+0.25` per hour falling in member-local 20:00–08:00 (outside quiet hours)
- `+1.0` if quiet hours were relaxed

**Carry-over**: `0.5 × (member's points last month − their fairness-class mean last month)` (see §6.4a), from the previous month's rota if one exists (new members start at 0). Fixes "same people get weekends every month" without re-penalising structurally forced load.

**Choice**: lowest (running points + carry-over + this slot's points). Ties broken by a member order rotated by month index (so ties don't always favour the same person). Fully deterministic: same inputs → same rota.

Slots are processed in chronological order; rare/hard slots first within a day? → **Builder's call** (see §12).

### 6.4a Fairness definition — peer-group fairness (chosen by developer, option A)
- **Peer group** of a block = active members for whom that block avoids quiet hours on a typical day (the 15th, so the month's DST state applies). Used for the structural-imbalance warning and the Load page grouping.
- **Fairness class** *(build-time ruling, Task 7)* = members who can cover **exactly the same set of blocks** (e.g. India = {00–08, 08–16}; Gulf + Germany = {08–16}). Spread and carry-over are measured within a class. Reason: measuring within a block group put India (forced onto 00–08) next to the Gulf in the 08–16 group, so India looked unfair and would be penalised next month for load only they could carry — the opposite of option A.
- **Structural imbalance** *(threshold tuned in Task 7)*: a block's peer group averages > 1.25 × the average of the **rest of the active team** (spec draft said team mean, which never fired on the 8-person sample team even with India at 1.6× the Gulf). Emits `STRUCTURAL_IMBALANCE` with block, members, share of the month and suggestions ("Add a member whose daytime covers HH:00–HH:00 UTC." / "Relax quiet hours for this block."). Shown on the dashboard and Load screen.
- **Carry-over**: `0.5 × (points − class mean)`; members alone in their class get 0.
- **Spread check** (test): within each class, points differ by at most the heaviest single shift that class took (a shift can't be split).

### 6.5 Explanation ("why")
Every shift stores a `reason` JSON:
- chosen member, their score breakdown (running points, carry-over, slot points)
- runner-up and their score
- every excluded member with reason code (`HOLIDAY:<name>`, `REST`, `QUIET_HOURS`, `INACTIVE`)
- flags (`QUIET_HOURS_RELAXED`, `COVERAGE_GAP`, `SWAPPED`)
Rendered as plain English: "Asha took this because she had the lowest load (6.5 vs Omar 7.0). Lukas excluded: German public holiday (Christmas Day). Maria excluded: 02:00 local."

### 6.6 Load metrics (per member, per month)
Shifts, hours, weekend shifts, night hours, quiet-hours-relaxed count, total points; team spread (max − min points). Shown as a table and a simple bar.

### 6.7 Swaps
- Types: **give away** (target takes my shift) or **trade** (my shift ↔ one of target's shifts).
- Flow: engineer picks own future shift → picks colleague (and optionally their shift) → **preview** (server-computed: hard-constraint check for both new assignments, load/points delta per affected member, team spread before → after, any new flags) → send → target sees request with the same preview → accept/decline. Requester may cancel while pending.
- Hard-constraint violation (holiday, rest, quiet hours) → swap cannot be sent (preview shows why). Soft (night hours, weekend) → allowed, shown as delta.
- On accept the server **re-validates** against current state (rota may have changed) and applies atomically; marks shifts `SWAPPED` with history. Lead sees swap history; no lead approval (brief: other engineer's acceptance is enough).
- Requests expire when the earliest involved shift starts.

### 6.8 Rota lifecycle
- One rota per team per month. States: `draft` (lead only) → `published` (engineers see it, swaps allowed).
- Regenerating a published rota: lead must confirm; pending swaps are cancelled and accepted swaps are lost (warned explicitly, count shown).
- Changing members after publishing doesn't auto-change the rota; dashboard shows "team changed since generation — regenerate?".
- *(Assistant's call)* Regeneration **never rewrites shifts that have started**. The engine takes them as locked input (their points count toward running load); only future slots are reassigned. Reason text on locked shifts: "already started at regeneration — kept".

## 7. Holidays
- Order per (country, year): **Nager.Date** → **Google public holiday iCal** (`<id>#holiday@group.v.calendar.google.com`, e.g. `en.indian`, `en.ae`, `en.saudiarabian`, …; parse `DTSTART;VALUE=DATE` + `SUMMARY`) → none.
- Cached in DB with `source` and `fetched_at`; refreshed if older than 30 days or on lead's "refresh holidays".
- Lead can add/remove manual holidays per country (also how observances/regional holidays are handled).
- Country with no data from any source → dashboard + member row warning "No holiday data for XX — add manually"; generation still runs.
- Google feeds include some observances (non-days-off); accepted limitation, noted in ASSUMPTIONS; lead can remove entries.

## 8. Auth, roles and security
- **Clerk** email + password with mandatory email verification (code). Web uses `@clerk/nextjs` middleware; the tRPC client sends `Authorization: Bearer <session JWT>`.
- API verifies the JWT on every request with `@clerk/backend` (`authorizedParties` = web origin), then resolves the role **from our DB**, never from the client.
- **Role assignment on first sign-in**: verified email matches an existing `members.email` → linked as **engineer** of that team. Otherwise → new **lead** with a new team seeded with a sample team (8 members) so every reviewer gets an isolated sandbox. Lead has "Reset sample data".
- tRPC middlewares: `authed`, `lead`, `engineer`; every query scoped by the caller's `team_id` (no ID from client trusted across teams).
- Hono `secureHeaders`, CORS locked to the web origin, zod validation on all inputs, no secrets in repo, Clerk handles password hashing, brute-force and breached-password checks.
- Clerk on `*.vercel.app` runs as a **development instance** (production requires an owned domain): shows a dev badge and has dev user limits. Documented.
- Test accounts: one seeded lead and one seeded engineer (email/password in submission, not repo), plus free sign-up.
- *(Assistant's call)* **One team per user; member emails are globally unique** across teams (adding an email already on another team → clear error to the lead). Sample-team members use per-team fake addresses on the reserved domain `example.invalid` (e.g. `asha.k+t42@example.invalid`), which can never sign up, so no email matches two teams.
- *(Assistant's call)* **Trying the engineer side**: (a) the seeded demo team has a real linked engineer account (credentials in the submission); (b) in their own sandbox, a reviewer edits a sample member's email to a second address they own (e.g. `+eng` alias) and signs up with it. README spells out both. This is the "how engineers get an account" answer.

## 9. Data model (SQLite / Drizzle)
- `users(id, clerk_user_id unique, email, role[lead|engineer], team_id, created_at)`
- `teams(id, name, lead_user_id, created_at)`
- `members(id, team_id, name, email, country_code, timezone, active, user_id null, created_at)` — unique (team_id, email)
- `holidays(id, country_code, date, name, source[nager|google|manual], team_id null)` + `holiday_fetches(country_code, year, source, status, fetched_at)`
- `rotas(id, team_id, month, block_hours, headcount, status, algorithm_version, input_snapshot json, generated_at)` — unique (team_id, month)
- `shifts(id, rota_id, start_utc, end_utc, block_index, seat, member_id null, reason json, flags json)`
- `swap_requests(id, rota_id, requester_member_id, requester_shift_id, target_member_id, target_shift_id null, type, status[pending|accepted|declined|cancelled|expired|invalid], preview json, created_at, decided_at)`

## 10. Web screens
Shared: top bar (team name, viewer timezone with override, user menu); left nav. Times in monospace, 24 h, with zone abbreviation; member-local times shown inline beside viewer time.

**Lead**
- **Dashboard** (first screen): month switcher; rota status card (none / draft / published, generated when); coverage health (filled %, gaps, relaxed-quiet-hours count, each clickable); fairness spread; holiday warnings; pending swaps; "team changed" banner. Empty state: "No rota for December yet — Generate".
- **Team**: members table (name, email, country, timezone, current local time, linked?, active) + add/edit drawer; holiday status per country; manual holidays.
- **Rota**: month grid (rows = days, columns = blocks), cells show member + local time; toggle "show in: my time / each member's time"; click cell → "Why" side panel; generate/regenerate with coverage form; publish.
- **Load**: per-member metrics table + bars; carry-over column.
- **Swaps**: history.

**Engineer** (responsive, phone-first)
- **My shifts** (first screen): upcoming list in my local time, next shift highlighted, holiday notes.
- **Team month**: same grid, read-only, my local time.
- **Swap**: pick my shift → colleague (+ their shift) → preview → send.
- **Requests**: incoming/outgoing with preview, accept/decline/cancel.

Every screen has explicit loading (skeleton), empty and error (message + retry; API cold-start hint "waking the server, ~30 s") states.

Visual direction: neutral greys, one restrained accent (deep teal), dense tables, clear hierarchy, no gradients/glow/emoji/hero.

## 11. Hosting & ops
- API: Render free web service from `apps/api/Dockerfile` (`oven/bun`). Sleeps after 15 min idle; ~30–50 s wake → web shows a "waking server" state. Optional free external pinger to keep warm (documented, not relied on).
- Web: Vercel, root `apps/web`, env `NEXT_PUBLIC_API_URL` = Render URL.
- DB: Turso free; local dev uses `file:local.db` via the same libSQL client. Migrations via drizzle-kit; seed script.
- Env vars listed in `.env.example` per app.

## 12. Left to the builder
- Slot processing order within the greedy pass (chronological vs most-constrained-first) — pick what yields a lower spread on the seed team, document it.
- Exact UI component composition, copy, colour values within the stated direction.
- Test layout and coverage beyond: unit tests for slot generation (incl. DST), each hard constraint, relaxation + gap flags, determinism, fairness spread bound on seed data, carry-over, swap preview/validation; a few tRPC integration tests on in-memory SQLite.
- Seed team composition (≥8 members recommended: 2 India, 2 Gulf incl. one Fri–Sat-weekend country, 2 Europe, 2 US East/West).

## 13. Delivery order (for the plan)
1. Monorepo skeleton + rota engine (pure, unit-tested) ← most of the budget
2. DB schema, holiday service, tRPC API + auth
3. Web: lead flow end to end, then engineer views + swaps
4. Deploy (Turso, Render, Vercel, Clerk), seed hosted data
5. README, ASSUMPTIONS.md (incl. hosting limits, mobile drop, "Not done"), screen-recording note

## 14. Developer familiarity (how the build is run)
The developer is a senior engineer but new to **Bun, tRPC, SQLite and Turso** (also Hono, Drizzle, Clerk). Bun + Hono + tRPC are fixed by the brief; SQLite/Turso are the assistant's pick and stay (it is plain SQL in a single file — the lowest-learning-cost DB here, and reviewers run it with zero install). The build accommodates this:
- Each plan phase opens with a short "what this tool is / closest thing you know / what to look at" note and ends with a hands-on check the developer runs himself (commands + expected output), so he can explain every part in a review.
- `docs/STACK-PRIMER.md` (written in phase 1, grown per phase): one page per tool — what it is, how it is used in this repo, the 3–5 commands that matter, common errors.
- Code favours explicit, boring patterns over clever ones: one router file per domain, comments at each tRPC procedure on input/auth/output, no generated magic beyond Drizzle migrations.
- Local DB is a file (`apps/api/local.db`) inspectable with `sqlite3` or Drizzle Studio; README shows how.

## 15. Running ASSUMPTIONS list (to be expanded into ASSUMPTIONS.md)
- Fairness is measured within peer groups (people who can cover the same blocks); structural imbalance is flagged with fixes, not hidden, and not carried over as a penalty.
- Regeneration keeps already-started shifts.
- One team per user; member emails globally unique; sample members use `example.invalid` addresses.
- Holidays: Nager national holidays + regional ones of the country's main region (England for GB, Madrid for ES, Ontario for CA) — members aren't asked for a region; Scotland/NI-only days must be added manually.
- Google holiday feeds: "Observance" entries are skipped (not days off); only "Public holiday" entries are used.
- Holiday sources that error/time out (5 s) are retried after 1 hour; successful fetches are cached 30 days; an outage never blocks generation.
- Follow-the-sun 3×8 h UTC blocks by default; lead may change block length/headcount.
- Quiet hours 00:00–05:00 local are avoided; relaxed only when no one else is eligible, and flagged.
- Holidays and 12 h rest are never relaxed; unfillable slots are shown as gaps.
- Fairness = weighted points (weekend, night hours) with 50 % carry-over vs peer-group mean; rotated tie-break.
- Month boundaries are UTC.
- Local weekend by country (Fri–Sat SA/QA/KW/OM/BH; Sat–Sun elsewhere incl. AE).
- Nager.Date lacks IN/AE/SA/QA/KW/OM → Google holiday iCal fallback → manual entry; observances may appear.
- Engineers get accounts by signing up with the email the lead registered; other sign-ups become leads with a sample team.
- Swaps need only the counterpart's acceptance; lead sees history.
- Sign-in is email + password with email-code verification; phone sign-up is disabled (Clerk development mode can't send SMS to India, and engineer linking relies on a verified email).
- Lead is not on the rota.
- Product name: "Rota", as in the brief ("ARotaA" was a PDF text-extraction artefact of the quoted name; briefly "The Rosta" during the build).
- Mobile app dropped (developer unfamiliar with mobile); engineers use a responsive web view.
- Clerk dev instance on free domain (badge, user caps); Render free sleeps.
- Screen recording: first 15 minutes recorded (developer confirmed); link in the submission email.

## 16. Addendum (approved 2026-12-21): member colours

**Intent.** Make one person easy to follow through the month grid and other views.

- Each member has a `color` (hex `#rrggbb`, lowercase). **Unique within a team** (exact hex; enforced by a DB unique index on team + colour and by the API). Other teams may reuse colours.
- **Automatic:** new members (sample team, lead-added) get the first unused colour from a curated 16-colour palette with no reds/ambers (those mean "uncovered"/"relaxed"). Beyond 16, colours are generated by golden-angle hue steps (skipping red/orange/amber hues) until unused. Existing rows without a colour are back-filled on start-up.
- **Manual:** Team page add/edit panel shows palette swatches (taken ones disabled, with who has them) plus a custom hex picker. Duplicate → "<Name> already uses this colour."
- **Display:** muted — 3 px stripe in the member's colour + ~10 % tint in grid cells; dots in tables/panels. Warning (relaxed) and danger (gap) styling stays distinct.
- Deactivated members keep their colour; reset sample data reassigns from the palette start.
- Approaches: curated palette + custom (chosen) vs random colours (clashes, near-duplicates) vs free picker only (inconsistent).

## 17. Addendum (approved 2026-12-21): email invitations

**Intent.** Engineers shouldn't have to sign up with exactly the right email unaided. The lead sends an invitation; the link pre-fills and verifies the email.

- `members.invite({ id })` (lead): asks Clerk to email an invitation (`redirectUrl` = `<WEB_ORIGIN>/sign-up`, `ignoreExisting` so "Resend" works), stores `members.invited_at`. Refused for members who already signed up and for sample (`@example.invalid`) members. Clerk failure → a clear error, nothing stored.
- Team page: Account column shows Not yet → **Invited <date>** (+ Resend) → Signed up; "Send invite" button per member. Add-member panel: "Email them an invitation" (ticked by default).
- Sign-up through the link lands on our sign-up page with the email filled in; provisioning links them to the member exactly as before. Plain sign-up with the same email still works (fallback).
- ASSUMPTIONS: Clerk development mode sends the email with a development notice.
