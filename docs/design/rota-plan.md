# Rota — Implementation Plan

**Goal:** A two-role web app (lead + engineer) that generates a fair, explainable follow-the-sun on-call rota for a month, respects local public holidays, and supports previewed, accepted swaps. API and web are deployed on free tiers.

**Architecture:** Bun workspace monorepo. `apps/api` (Bun + Hono + tRPC) holds a **pure rota engine** (`src/rota/`, no I/O, unit-tested) wrapped by tRPC routers that do DB (SQLite/Turso via Drizzle), holiday fetching and auth (Clerk JWT). `apps/web` (Next.js App Router) imports only the `AppRouter` *type* and calls the API with a Bearer token. `packages/shared` holds zod schemas, enums and the country table.

**Tech Stack:** Bun, Hono, tRPC v11 (`@hono/trpc-server`, `@trpc/tanstack-react-query`), Drizzle ORM + `@libsql/client` (SQLite file locally, Turso hosted), Luxon, zod, Clerk (`@clerk/nextjs`, `@clerk/backend`), Next.js 16, Tailwind 4 + shadcn/ui, `bun test`.

**Spec:** `docs/design/rota-design.md` (read it first; § numbers below refer to it).

## Global Constraints

- One monorepo, Bun workspaces: `apps/api`, `apps/web`, `packages/shared`. Package names `@rota/api`, `@rota/web`, `@rota/shared`.
- Rota logic lives only in `apps/api`. Web never computes assignments, points, eligibility or previews.
- All times stored/transferred as UTC ISO-8601 strings (`2026-12-01T08:00:00.000Z`). No tRPC transformer (plain JSON).
- Month = UTC `[YYYY-MM-01T00:00Z, next month 01T00:00Z)`. Blocks start 00:00 UTC. `blockHours ∈ {4,6,8,12}` default 8; `headcount ∈ {1,2,3}` default 1.
- Hard rules: holiday overlap (member-local date), 12 h rest between a member's shifts, inactive excluded. Never relaxed.
- Quiet hours: slot overlapping member-local 00:00–05:00 is ineligible; relaxed per slot only when nobody else is eligible → flag `QUIET_HOURS_RELAXED`. Still nobody → `memberId: null` + `COVERAGE_GAP`.
- Points per shift: `blockHours/8` + `0.5` if it touches member-local weekend + `0.25` per hour in member-local 20:00–08:00 excluding 00:00–05:00 + `1.0` if quiet hours relaxed.
- Weekend: Fri–Sat for `SA, QA, KW, OM, BH`; Sat–Sun for everyone else (incl. `AE`).
- Carry-over = `0.5 × (lastMonthPoints − lastMonthPeerMean)`; structural imbalance when a block's peer group averages `> 1.25 ×` team mean.
- Algorithm version string: `"greedy-v1"`.
- Secrets only in `.env` (gitignored); every app ships `.env.example`.
- Copy and UI: no gradients, glow, emoji, hero sections, marketing copy. Neutral greys + one accent (deep teal `#0f766e`). Times in monospace, 24 h, with zone abbreviation.
- Every screen has loading (skeleton), empty and error (message + Retry) states; network errors on a cold API show "Waking the server — this can take ~30 s on the free tier."
- Developer is new to Bun, Hono, tRPC, SQLite/Turso, Drizzle, Clerk (§14): each phase starts by appending that phase's tools to `docs/STACK-PRIMER.md` (what it is / closest familiar thing / how this repo uses it / key commands / common errors) and ends with a **Hands-on check** the developer runs himself. Every tRPC procedure carries a 3-line comment: input, who may call it, output.
- Library versions resolved at install time (Dec 2026: hono 5.x, @hono/trpc-server 0.4.x, @trpc/* 11.x, next 16.x, @clerk/nextjs 7.x, drizzle-orm 0.45.x, zod 4.x, tailwind 4.x). Before using an API of next/clerk/trpc/hono/drizzle, check current docs via context7 — Next 16 renamed `middleware.ts` → `proxy.ts`.
- Commit after every task (normal history, no squashing).

## Review Focus

1. **DST months** (e.g. March 2027: US switches 14 Mar, EU 28 Mar) — local times, quiet hours and peer groups must be right on every day of the month. Test owned by Task 4.
2. **Half-hour zones** (India UTC+5:30) — night-hour minutes and display must not round to whole hours. Tests in Tasks 5 and 16.
3. **Team too small for coverage** (1 member, headcount 3; a whole region on holiday) — produces gaps/relaxed flags, never throws or double-books one person into two seats. Test in Task 6.
4. **Stale swap on accept** (rota regenerated, a shift already swapped, or the shift has started) — accept fails with a clear reason, no double assignment. Test in Task 15.
5. **Holiday API down/slow** — generation still works from cache/manual data, country shows a warning; fetch timeout 5 s. Test in Task 11.

---

## File map

```
ROTA/
  package.json                     workspaces + root scripts (dev, test, typecheck)
  tsconfig.base.json
  .env.example (none at root; per app)
  README.md, ASSUMPTIONS.md
  docs/STACK-PRIMER.md
  packages/shared/src/
    countries.ts                   COUNTRIES table: code, name, weekend, defaultTimezone, googleHolidayCalendarId?
    enums.ts                       Role, RotaStatus, SwapStatus, SwapType, ShiftFlag, ExclusionCode
    schemas.ts                     zod inputs shared by API and web (member, coverage, month, swap request)
    index.ts
  apps/api/
    src/index.ts                   Hono app: secureHeaders, CORS, /health, /trpc
    src/env.ts                     zod-validated env
    src/rota/                      PURE ENGINE (no imports from db/, holidays/, trpc/)
      types.ts  slots.ts  time.ts  eligibility.ts  points.ts  generate.ts
      peerGroups.ts  metrics.ts  carryOver.ts  swap.ts  explain.ts  index.ts
      __tests__/*.test.ts  fixtures.ts
    src/db/schema.ts  client.ts  migrate.ts   drizzle.config.ts   drizzle/ (migrations)
    src/holidays/nager.ts  googleIcal.ts  service.ts  __tests__/
    src/auth/verify.ts  provision.ts
    src/seed/sampleTeam.ts  seedDemo.ts
    src/trpc/init.ts  context.ts  router.ts
    src/trpc/routers/me.ts team.ts members.ts holidays.ts rota.ts swaps.ts
    src/trpc/__tests__/ helpers.ts  *.test.ts
    Dockerfile  .env.example
  apps/web/
    src/proxy.ts                   Clerk route protection
    src/app/layout.tsx, page.tsx (role redirect)
    src/app/sign-in/[[...sign-in]]/page.tsx, sign-up/[[...sign-up]]/page.tsx
    src/app/(lead)/dashboard, team, rota, load, swaps  /page.tsx
    src/app/(engineer)/my-shifts, team-rota, swap/new, requests  /page.tsx
    src/lib/trpc.tsx  time.ts  viewerZone.ts   __tests__/time.test.ts
    src/components/ui/* (shadcn, restyled)  AppShell.tsx  States.tsx  MonthPicker.tsx
      RotaGrid.tsx  WhyPanel.tsx  LoadTable.tsx  SwapPreview.tsx  MemberDrawer.tsx
    .env.example
```

---

## Phase 0 — Foundation

### Task 1: Toolchain, monorepo skeleton, primer

**Files:** Create `package.json`, `tsconfig.base.json`, `packages/shared/{package.json,tsconfig.json,src/index.ts}`, `apps/api/{package.json,tsconfig.json,src/index.ts}`, `docs/STACK-PRIMER.md`. Modify `.gitignore`.

**Interfaces:** Produces root scripts `bun run test` (runs `bun test` in all workspaces), `bun run typecheck` (`tsc --noEmit` per workspace), `bun run dev` (api + web concurrently, web added in Task 16).

- [ ] **Step 1: Install Bun** — `sudo pacman -S bun` (Arch extra); if not found, `curl -fsSL https://bun.sh/install | bash`. Verify: `bun --version` prints ≥ 1.x.
- [ ] **Step 2: Create workspace** — root `package.json` with `"private": true, "workspaces": ["apps/*", "packages/*"]`; `tsconfig.base.json` (`strict`, `noUncheckedIndexedAccess`, `moduleResolution: "bundler"`, `target: "ES2022"`). `@rota/shared` exports `src/index.ts` directly (`"exports": {".": "./src/index.ts"}`), no build step.
- [ ] **Step 3: API hello** — `apps/api/src/index.ts`: Hono app with `GET /health → { ok: true }`, exported as `export default { port: Number(process.env.PORT ?? 8787), fetch: app.fetch }`. Install `hono`, then `@hono/trpc-server`; check its `peerDependencies` accept the installed hono major — if not, pin `hono@^4` and record why in the primer.
- [ ] **Step 4: Smoke test** — `apps/api/src/__tests__/health.test.ts`: `const res = await app.request('/health'); expect(res.status).toBe(200); expect(await res.json()).toEqual({ ok: true })`. Run `bun test` in `apps/api` → PASS.
- [ ] **Step 5: Primer** — `docs/STACK-PRIMER.md` sections for **Bun** (≈ Node + npm in one binary; `bun install`, `bun run`, `bun test`, `bun --watch`) and **Bun workspaces** (≈ npm workspaces; `bun add <pkg> --cwd apps/api`).
- [ ] **Step 6: Hands-on check** — developer runs `bun install && bun run --cwd apps/api dev` then `curl localhost:8787/health` → `{"ok":true}`.
- [ ] **Step 7: Commit** — `chore: bun workspace skeleton with api health check`.

---

## Phase 1 — Rota engine (pure, test-first; most of the budget)

Primer at phase start: **Luxon** (≈ moment.js with real IANA zones; `DateTime.fromISO(x, { zone })`, `.setZone()`, `.toFormat()`), and a section "How the engine works" (slots → eligibility → points → greedy → metrics) linking to the files.

All engine files import nothing from `db/`, `holidays/`, `trpc/`. Fixtures live in `apps/api/src/rota/__tests__/fixtures.ts`.

### Task 2: Shared country table and enums

**Files:** Create `packages/shared/src/{countries.ts,enums.ts,schemas.ts}`; test `packages/shared/src/__tests__/countries.test.ts`.

**Interfaces — Produces:**
```ts
type Weekend = 'FRI_SAT' | 'SAT_SUN';
interface Country { code: string; name: string; weekend: Weekend; defaultTimezone: string; googleHolidayCalendarId?: string }
const COUNTRIES: readonly Country[];            // IN, AE, SA, QA, KW, OM, BH, GB, IE, DE, FR, NL, ES, PL, US, CA
function getCountry(code: string): Country | undefined;
function weekendDays(code: string): [number, number];   // Luxon weekday numbers: FRI_SAT → [5,6], SAT_SUN → [6,7]
type Role = 'lead' | 'engineer';
type RotaStatus = 'draft' | 'published';
type SwapType = 'give' | 'trade';
type SwapStatus = 'pending' | 'accepted' | 'declined' | 'cancelled' | 'expired' | 'invalid';
type ShiftFlag = 'QUIET_HOURS_RELAXED' | 'COVERAGE_GAP' | 'SWAPPED' | 'LOCKED';
type ExclusionCode = 'HOLIDAY' | 'REST' | 'QUIET_HOURS' | 'INACTIVE';
// zod (schemas.ts):
monthSchema = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/)
coverageSchema = z.object({ blockHours: z.union([4,6,8,12 literals]), headcount: z.union([1,2,3 literals]) })
memberInputSchema = z.object({ name: 1..80 chars trimmed, email: z.email() lowercased, countryCode: one of COUNTRIES codes, timezone: string validated by `Intl.supportedValuesOf('timeZone').includes` })
swapRequestSchema = z.object({ shiftId: z.string(), targetMemberId: z.string(), targetShiftId: z.string().optional() })
```
Google calendar ids: `IN en.indian`, `AE en.ae`, `SA en.saudiarabian`, `QA en.qa`, `KW en.kw`, `OM en.om` (verified in Task 11).

- [ ] **Step 1: Failing tests** — `weekendDays('SA')` → `[5,6]`; `weekendDays('AE')` → `[6,7]`; `weekendDays('GB')` → `[6,7]`; every country's `defaultTimezone` is in `Intl.supportedValuesOf('timeZone')`; `monthSchema.safeParse('2026-13').success === false`; `memberInputSchema.parse({... email: 'A@X.COM' }).email === 'a@x.com'`.
- [ ] **Step 2:** Run `bun test` in `packages/shared` → FAIL (module missing).
- [ ] **Step 3:** Implement the three files.
- [ ] **Step 4:** Run → PASS.
- [ ] **Step 5: Commit** — `feat(shared): country table, enums and zod schemas`.

### Task 3: Engine types and slot generation

**Files:** Create `apps/api/src/rota/{types.ts,slots.ts}`; test `__tests__/slots.test.ts`.

**Interfaces — Produces (types.ts):**
```ts
interface MemberInput { id: string; name: string; countryCode: string; timezone: string; active: boolean }
interface HolidayInput { countryCode: string; date: string /* YYYY-MM-DD */; name: string }
interface Coverage { blockHours: 4|6|8|12; headcount: 1|2|3 }
interface Slot { startUtc: string; endUtc: string; dayIndex: number; blockIndex: number; seat: number }
interface Exclusion { memberId: string; code: ExclusionCode; detail: string }   // detail e.g. "Christmas Day", "02:00 local"
interface ScoreLine { memberId: string; running: number; carryOver: number; slotPoints: number; total: number }
interface Reason { chosen?: ScoreLine; runnerUp?: ScoreLine; excluded: Exclusion[]; locked?: boolean; swappedFrom?: string /* member name */ }
interface Assignment extends Slot { memberId: string | null; points: number; flags: ShiftFlag[]; reason: Reason }
interface LockedAssignment extends Slot { memberId: string | null; flags: ShiftFlag[]; reason: Reason }
interface EngineInput { month: string; coverage: Coverage; members: MemberInput[]; holidays: HolidayInput[];
  carryOver: Record<string, number>; locked: LockedAssignment[] }
interface MemberMetrics { memberId: string; shifts: number; hours: number; weekendShifts: number; nightHours: number;
  relaxedCount: number; points: number; carryOver: number; peerMean: number }
type Finding = { type: 'STRUCTURAL_IMBALANCE'; blockIndex: number; memberIds: string[]; share: number; message: string; suggestions: string[] };
interface EngineResult { algorithmVersion: 'greedy-v1'; assignments: Assignment[]; metrics: MemberMetrics[];
  peerGroups: Record<number, string[]>; findings: Finding[]; spread: { team: number; byBlock: Record<number, number> } }
```
`slots.ts`: `buildSlots(month: string, coverage: Coverage): Slot[]` — chronological, then seat.

- [ ] **Step 1: Failing tests** — `buildSlots('2026-12', {blockHours:8, headcount:1})` has length `93` (31×3), first `startUtc` `'2026-12-01T00:00:00.000Z'`, last `endUtc` `'2027-01-01T00:00:00.000Z'`; `{blockHours:6, headcount:2}` for `'2027-02'` → length `28*4*2 = 224`, seats `0,1` share the same `startUtc`.
- [ ] **Step 2:** Run → FAIL. **Step 3:** Implement. **Step 4:** Run → PASS.
- [ ] **Step 5: Commit** — `feat(rota): engine types and slot generation`.

### Task 4: Time helpers and eligibility

**Files:** Create `apps/api/src/rota/{time.ts,eligibility.ts}`; tests `__tests__/eligibility.test.ts`, `__tests__/fixtures.ts`.

**Interfaces — Produces:**
```ts
// time.ts
function localDatesSpanned(startUtc: string, endUtc: string, zone: string): string[];          // YYYY-MM-DD list
function minutesInLocalWindow(startUtc: string, endUtc: string, zone: string, fromHour: number, toHour: number): number; // window may wrap midnight (20→8)
function overlapsQuietHours(startUtc: string, endUtc: string, zone: string): boolean;           // local 00:00–05:00, half-open interval
// eligibility.ts
interface EligibilityCtx { holidaysByCountry: Map<string, Map<string, string>>; assignedByMember: Map<string, Slot[]> }
function hardExclusion(member: MemberInput, slot: Slot, ctx: EligibilityCtx): Exclusion | null;  // INACTIVE → HOLIDAY → REST, first hit wins
function quietExclusion(member: MemberInput, slot: Slot): Exclusion | null;                       // detail "HH:mm local"
```
Fixtures: `SEED_MEMBERS` = 8 members from §12 (`asha` IN Asia/Kolkata, `rohan` IN Asia/Kolkata, `omar` AE Asia/Dubai, `faisal` SA Asia/Riyadh, `emma` GB Europe/London, `lukas` DE Europe/Berlin, `maria` US America/New_York, `jake` US America/Los_Angeles); `DEC_2026_HOLIDAYS` with `2026-12-25` for IN, GB, DE, US ("Christmas Day") and `2026-12-26` GB, DE ("Boxing Day" / "St. Stephen's Day").

- [ ] **Step 1: Failing tests**
  - quiet hours: slot `2026-12-01T00:00Z–08:00Z` → `asha` (05:30–13:30 IST) eligible; `omar` (04:00–12:00) excluded, detail `"04:00 local"`; `emma` slot `16:00Z–24:00Z` (16:00–00:00 GMT) eligible — end touching midnight is not overlap; `lukas` same slot excluded.
  - **DST (Review Focus 1):** `2027-03-20T16:00Z–24:00Z` → `emma` (still GMT) eligible, `maria` (EDT since 14 Mar: 12:00–20:00) eligible; `2027-03-29T16:00Z–24:00Z` → `emma` (BST 17:00–01:00) excluded.
  - holiday: `asha` on `2026-12-25T08:00Z` slot → `{code:'HOLIDAY', detail:'Christmas Day'}`; `jake` on slot `2026-12-25T00:00Z–08:00Z` (local 24 Dec 16:00–24:00) → no holiday exclusion (local date is the 24th).
  - rest: member assigned `2026-12-01T00:00Z–08:00Z` → excluded with `REST` for `08:00Z–16:00Z` and `16:00Z–24:00Z` (8 h gap) but eligible for `2026-12-01T20:00Z` start (12 h) using a 4 h-block slot.
  - inactive → `INACTIVE`, checked first.
- [ ] **Step 2:** Run → FAIL. **Step 3:** Implement with Luxon. **Step 4:** Run → PASS.
- [ ] **Step 5: Commit** — `feat(rota): eligibility rules with DST-safe local time`.

### Task 5: Shift points

**Files:** Create `apps/api/src/rota/points.ts`; test `__tests__/points.test.ts`.

**Interfaces — Produces:** `slotPoints(member: MemberInput, slot: Slot, blockHours: number, relaxed: boolean): { points: number; weekend: boolean; nightHours: number }` — rounding: points to 2 decimals.

- [ ] **Step 1: Failing tests**
  - `emma`, `2026-12-02T08:00Z–16:00Z` (Wed) → `{ points: 1, weekend: false, nightHours: 0 }`.
  - `faisal`, `2026-12-04T08:00Z–16:00Z` (Fri, SA weekend) → `weekend: true`, `points: 1.5`.
  - `omar`, same Friday slot (AE weekend is Sat–Sun) → `weekend: false`.
  - **Half-hour (Review Focus 2):** `asha`, `2026-12-02T00:00Z–08:00Z` (05:30–13:30 IST) → `nightHours: 2.5` (05:30–08:00), `points: 1 + 0.625 = 1.63` (`1.625` rounded to 2 dp → `1.63`).
  - `jake`, `2026-12-02T00:00Z–08:00Z` (Tue 16:00–24:00 PST) → `nightHours: 4`, `points: 2`.
  - relaxed: `omar` `2026-12-02T00:00Z–08:00Z` relaxed → nightHours counts 05:00–08:00 only (= 3), points `1 + 0.75 + 1 = 2.75`.
- [ ] **Step 2–4:** FAIL → implement (uses `minutesInLocalWindow(…, 20, 8)` minus `00–05` window) → PASS.
- [ ] **Step 5: Commit** — `feat(rota): weighted shift points`.

### Task 6: Greedy generator with relaxation, gaps, locks and tie-break

**Files:** Create `apps/api/src/rota/generate.ts`; test `__tests__/generate.test.ts`.

**Interfaces:** Consumes Tasks 3–5. Produces `assign(input: EngineInput): Assignment[]` (metrics come in Task 7; `generateRota` in Task 7 wraps this).

Algorithm (decided; spec §12 left order to builder → chronological):
```
order = members sorted by id, rotated left by (year*12 + monthNumber) % n
for slot in buildSlots(month, coverage):
  if a locked assignment matches (startUtc, seat): keep it (flags + 'LOCKED', reason.locked = true), add its points to running; continue
  candidates = active members; excluded = []
  for m: e = hardExclusion(m) ?? quietExclusion(m); if e: excluded.push(e) else eligible.push(m)
  relaxed = false
  if eligible empty: eligible = members with no hard exclusion; relaxed = eligible.length > 0
  if eligible empty: push { memberId:null, points:0, flags:['COVERAGE_GAP'], reason:{excluded} }; continue
  score each: total = running[m] + (carryOver[m] ?? 0) + slotPoints(m, slot, relaxed).points
  pick min total; ties (|Δ| < 1e-9) → earliest in `order`
  runnerUp = second lowest (if any); when relaxed, excluded keeps only the quiet-hours entries of non-chosen members plus hard exclusions
  running[chosen] += points; record slot in assignedByMember
```
Locked slots are those with `startUtc < now` supplied by the API; the engine never reads the clock.

- [ ] **Step 1: Failing tests**
  - Determinism: `assign(input)` twice → deep-equal.
  - Every assignment's member passes `hardExclusion` given all *other* assignments (no rest/holiday violation) on the seed team, December 2026.
  - Christmas: slot `2026-12-25T16:00Z–24:00Z` → assigned to `omar` or `faisal`, flags include `QUIET_HOURS_RELAXED`, `reason.excluded` contains `HOLIDAY` for `maria`, `jake`, `emma`.
  - **Too small (Review Focus 3):** one member, `{blockHours:8, headcount:3}`, `'2026-12'` → no throw; no two assignments with the same `startUtc` share a `memberId`; seats 1 and 2 of every block are `COVERAGE_GAP`.
  - Locked: input with `locked` = first 3 slots assigned to `lukas` → output keeps them with `LOCKED` and `lukas`'s running points include them (his next assignment's `reason.chosen.running ≥ 3`, if any).
  - Tie-break rotates: two identical members (same tz/country), `blockHours: 12`, months `2026-12` and `2027-01` → first slot goes to different members.
- [ ] **Step 2–4:** FAIL → implement → PASS.
- [ ] **Step 5: Commit** — `feat(rota): greedy assignment with relaxation, gaps and locks`.

### Task 7: Peer groups, metrics, findings, carry-over, `generateRota`

**Files:** Create `apps/api/src/rota/{peerGroups.ts,metrics.ts,carryOver.ts,index.ts}`; test `__tests__/fairness.test.ts`.

**Interfaces — Produces:**
```ts
function peerGroups(month: string, coverage: Coverage, members: MemberInput[]): Record<number, string[]>;
  // per blockIndex: active members passing quietExclusion for that block on day 15 of the month (holidays/rest ignored)
function computeMetrics(assignments: Assignment[], members: MemberInput[], groups: Record<number,string[]>,
  carryOver: Record<string, number>, blockHours: number): MemberMetrics[];
  // peerMean(m) = mean points of the union of all groups containing m (incl. m); members in no group → team mean
function structuralFindings(metrics: MemberMetrics[], groups: Record<number,string[]>, members: MemberInput[], coverage: Coverage): Finding[];
  // per block: groupAvg > 1.25 × teamMean (active members) → finding; share = group points / all points (0..1)
  // message: "Only {n} people can cover {HH:mm}–{HH:mm} UTC. They carry {share%} of the month."
  // suggestions: ["Add a member whose daytime covers {HH:mm}–{HH:mm} UTC.", "Relax quiet hours for this block."]
function carryOverFrom(prev: MemberMetrics[]): Record<string, number>;   // 0.5 × (points − peerMean), 2 dp
function generateRota(input: EngineInput): EngineResult;                 // assign + groups + metrics + findings + spread
  // spread.team = max−min points over active members; spread.byBlock[b] = max−min over group b
export * from './types'  (index.ts re-exports generateRota, carryOverFrom, previewSwap, explainShift)
```

- [ ] **Step 1: Failing tests**
  - `peerGroups('2026-12', default, SEED_MEMBERS)` → `{0: ['asha','jake','rohan'], 1: ['asha','emma','faisal','lukas','omar','rohan'], 2: ['emma','jake','maria']}` (sorted ids). For `'2027-07'` block 2 excludes `emma`.
  - Seed team December 2026: `spread.byBlock[1] ≤ 1.5` and `spread.byBlock[0] ≤ 1.5` (threshold §6.4a: 1.0 base + 0.5 weekend). If this fails with chronological order, switch to most-constrained-slot-first within each day and document it in the primer.
  - 5-member team `asha, omar, lukas, maria, jake`, December 2026 → `findings` contains a `STRUCTURAL_IMBALANCE` for block 2 with `memberIds` `['jake','maria']`.
  - `carryOverFrom([{memberId:'a', points: 14, peerMean: 12, …}, {memberId:'b', points: 10, peerMean: 12, …}])` → `{a: 1, b: -1}`.
- [ ] **Step 2–4:** FAIL → implement → PASS.
- [ ] **Step 5: Commit** — `feat(rota): peer-group fairness, findings and carry-over`.

### Task 8: Explanation text

**Files:** Create `apps/api/src/rota/explain.ts`; test `__tests__/explain.test.ts`.

**Interfaces — Produces:** `explainShift(a: Assignment, membersById: Map<string, MemberInput>): string[]` — one sentence per line, first line the decision.

Exact copy:
- chosen: `"{Name} took this shift with the lowest load: {total} points vs {RunnerName} {runnerTotal}."` (no runner: `"{Name} was the only eligible member."`)
- locked: `"Kept as is: the shift had already started when the rota was regenerated."`
- relaxed: `"Nobody was available outside quiet hours, so the 00:00–05:00 rule was relaxed for {Name} ({HH:mm}–{HH:mm} local)."`
- gap: `"No one could take this shift."`
- exclusions: `"{Name}: public holiday ({detail})."`, `"{Name}: needs 12 h rest after their previous shift."`, `"{Name}: {detail}, inside quiet hours."`, `"{Name}: inactive."`
- swapped: `"Swapped from {reason.swappedFrom} by agreement."` (prepended when flag `SWAPPED`)

- [ ] **Step 1–4:** Failing tests for the Christmas relaxed slot (contains `"public holiday (Christmas Day)"` for Maria and the relaxed line) and a gap slot → implement → PASS.
- [ ] **Step 5: Commit** — `feat(rota): plain-English shift explanations`.

### Task 9: Swap preview (pure)

**Files:** Create `apps/api/src/rota/swap.ts`; test `__tests__/swap.test.ts`.

**Interfaces — Produces:**
```ts
interface SwapState { month: string; coverage: Coverage; members: MemberInput[]; holidays: HolidayInput[];
  carryOver: Record<string, number>; assignments: (Assignment & { id: string })[]; nowUtc: string }
interface SwapAsk { requesterMemberId: string; shiftId: string; targetMemberId: string; targetShiftId?: string }
interface SwapPreview { allowed: boolean;
  violations: { memberId: string; shiftId: string; code: ExclusionCode | 'PAST' | 'NOT_OWNER' | 'SAME_MEMBER'; detail: string }[];
  warnings: string[];                                   // soft: weekend/night load added, e.g. "Omar takes a weekend shift (+0.5)."
  deltas: { memberId: string; before: number; after: number }[];
  spread: { before: { team: number; byBlock: Record<number, number> }; after: { team: number; byBlock: Record<number, number> } };
  apply: { shiftId: string; memberId: string; points: number }[] }   // what the API writes on accept
function previewSwap(state: SwapState, ask: SwapAsk): SwapPreview;
```
Rules: requester must own `shiftId`; target must own `targetShiftId` if given; both shifts must start after `nowUtc` (`PAST`); new assignee checked with `hardExclusion` + `quietExclusion` against all assignments *except the moved ones* — any hit → violation, `allowed=false`. Points recomputed via `slotPoints(newOwner, slot, blockHours, false)`.

- [ ] **Step 1: Failing tests** (state = `generateRota` seed December + ids `s0..sN`, `nowUtc '2026-11-30T00:00:00.000Z'`)
  - give: maria's first block-2 shift → jake, where jake is rest-clear → `allowed: true`, maria's `after < before`, jake's `after > before`, `apply.length === 1`.
  - give to `asha` (16:00Z = 21:30–05:30 IST) → `allowed: false`, violation `QUIET_HOURS`.
  - give a 25 Dec block-1 shift to `emma` → violation `HOLIDAY`.
  - trade two shifts → `apply.length === 2`, sum of deltas consistent with recomputed points.
  - shift starting before `nowUtc` → `PAST`; requester not owner → `NOT_OWNER`.
- [ ] **Step 2–4:** FAIL → implement → PASS.
- [ ] **Step 5: Commit** — `feat(rota): swap preview with fairness deltas`.
- [ ] **Phase 1 hands-on check:** developer runs `bun test --cwd apps/api src/rota` (all green) and `bun run --cwd apps/api scripts/print-rota.ts 2026-12` — a tiny script (create `apps/api/scripts/print-rota.ts`) that runs `generateRota` on the seed fixtures and prints a day × block table, per-member points and findings. He reads the Christmas row and explains it back.

---

## Phase 2 — API (DB, holidays, auth, tRPC)

Primer at phase start: **SQLite/libSQL/Turso** (≈ MySQL but the DB is a file; Turso = hosted copy; `sqlite3 apps/api/local.db '.tables'`), **Drizzle** (≈ Sequelize/Prisma; schema in TS, `bunx drizzle-kit generate` / `migrate`, `bunx drizzle-kit studio`), **Hono** (≈ Express), **tRPC** (≈ typed RPC: routers = controllers, procedures = endpoints, `input` = zod validation, middleware = auth; the web gets types from `AppRouter`), **Clerk** (≈ Auth0; we verify its JWT).

### Task 10: DB schema, client, migrations

**Files:** Create `apps/api/src/db/{schema.ts,client.ts,migrate.ts}`, `apps/api/drizzle.config.ts`, `apps/api/drizzle/*` (generated), `apps/api/src/env.ts`, `apps/api/.env.example`; test `src/db/__tests__/schema.test.ts`.

**Interfaces — Produces:**
- Tables exactly per spec §9, plus `rotas.metrics` (json: `EngineResult` minus assignments: `metrics`, `peerGroups`, `findings`, `spread`), `swap_requests.reason_json` not needed. Ids: `text` primary keys via `crypto.randomUUID()`. Timestamps: ISO text. Json columns: `text({ mode: 'json' }).$type<…>()`. Unique: `users.clerk_user_id`, `members.email` (**global**, §8), `(rotas.team_id, rotas.month)`.
- `env.ts`: `env = z.object({ DATABASE_URL: default 'file:local.db', DATABASE_AUTH_TOKEN: optional, CLERK_SECRET_KEY, CLERK_PUBLISHABLE_KEY, WEB_ORIGIN: default 'http://localhost:3000', PORT: default 8787 }).parse(process.env)` (`CLERK_*` optional when `NODE_ENV==='test'`).
- `client.ts`: `createDb(url: string, authToken?: string): Db` (`drizzle(createClient({url, authToken}), { schema })`); `db = createDb(env.DATABASE_URL, env.DATABASE_AUTH_TOKEN)`. `type Db`.
- `migrate.ts`: `migrateDb(db: Db): Promise<void>` using `drizzle-orm/libsql/migrator` with folder `drizzle`; script `bun run db:migrate`.
- `.env.example`: every key above with placeholder values and a one-line comment each.

- [ ] **Step 1: Failing test** — `createDb(':memory:')` + `migrateDb` → insert a team and two members with the same email in different teams → second insert rejects (unique).
- [ ] **Step 2:** FAIL. **Step 3:** Write schema, `bunx drizzle-kit generate`, implement client/migrate. **Step 4:** PASS.
- [ ] **Step 5: Hands-on check** — `bun run --cwd apps/api db:migrate && sqlite3 apps/api/local.db '.tables'` lists all 8 tables.
- [ ] **Step 6: Commit** — `feat(api): sqlite schema and migrations with drizzle`.

### Task 11: Holiday service

**Files:** Create `apps/api/src/holidays/{nager.ts,googleIcal.ts,service.ts}`; tests `holidays/__tests__/{googleIcal.test.ts,service.test.ts}`, fixture `holidays/__tests__/fixtures/en.indian.ics` (small hand-made VCALENDAR with 2 VEVENTs).

**Interfaces — Produces:**
```ts
type Fetcher = (url: string, init?: RequestInit) => Promise<Response>;
function fetchNager(country: string, year: number, f?: Fetcher): Promise<HolidayInput[] | null>;   // null = unsupported/failed; GET https://date.nager.at/api/v3/PublicHolidays/{year}/{country}; holiday name = English `name` field; 404/204 → null
function parseIcal(text: string, country: string, year: number): HolidayInput[];                 // DTSTART;VALUE=DATE:YYYYMMDD + SUMMARY, filter year, unescape "\,"
function fetchGoogle(country: string, year: number, f?: Fetcher): Promise<HolidayInput[] | null>; // https://calendar.google.com/calendar/ical/{encodeURIComponent(id + '#holiday@group.v.calendar.google.com')}/public/basic.ics
type HolidayStatus = { countryCode: string; year: number; source: 'nager' | 'google' | 'manual' | 'none'; count: number; fetchedAt: string | null };
function ensureHolidays(db: Db, countries: string[], year: number, opts?: { force?: boolean; fetcher?: Fetcher; now?: Date }): Promise<HolidayStatus[]>;
  // per country: cache hit (holiday_fetches row, < 30 days, status ok) → skip; else Nager → Google → status 'none'; replaces non-manual rows for (country, year)
function holidaysFor(db: Db, teamId: string, countries: string[], month: string): Promise<HolidayInput[]>;   // cached + manual (team_id null or = teamId), the month ± 1 day
```
Every fetch uses `AbortSignal.timeout(5000)`.

- [ ] **Step 1: Failing tests**
  - `parseIcal(fixture, 'IN', 2026)` → 2 entries with correct dates and names (one name containing an escaped comma).
  - `ensureHolidays` with fake fetcher: Nager 200 for `GB` → source `nager`; Nager 404 + Google 200 for `IN` → source `google`; **both throw/timeout for `AE` (Review Focus 5)** → source `none`, no throw, `count: 0`; second call within 30 days performs zero fetches.
- [ ] **Step 2–4:** FAIL → implement → PASS.
- [ ] **Step 5: Live check (manual, not in CI):** `bun run --cwd apps/api scripts/check-holidays.ts 2026` prints source+count for every COUNTRIES code; confirm the six Google ids return events; fix any id that returns 0 and note in ASSUMPTIONS draft.
- [ ] **Step 6: Commit** — `feat(api): holiday service with nager, google ical fallback and cache`.

### Task 12: Hono + tRPC wiring, auth, provisioning, sample team

**Files:** Create `apps/api/src/trpc/{init.ts,context.ts,router.ts}`, `src/trpc/routers/me.ts`, `src/auth/{verify.ts,provision.ts}`, `src/seed/sampleTeam.ts`; modify `src/index.ts`; tests `src/trpc/__tests__/{helpers.ts,provision.test.ts}`.

**Interfaces — Produces:**
```ts
// verify.ts
function verifyBearer(authHeader: string | undefined): Promise<{ clerkUserId: string } | null>;  // @clerk/backend verifyToken, authorizedParties [env.WEB_ORIGIN]
function fetchClerkEmail(clerkUserId: string): Promise<{ email: string; verified: boolean }>;   // primary email via clerkClient.users.getUser
// row types: type UserRow = typeof users.$inferSelect; type MemberRow = typeof members.$inferSelect (exported from db/schema.ts)
// provision.ts
function provisionUser(db: Db, a: { clerkUserId: string; email: string; verified: boolean }): Promise<UserRow>;
  // existing → return; unverified → throw FORBIDDEN "Verify your email first"; email matches members.email → engineer of that team, members.user_id set;
  // else → lead + new team "My team" + seedSampleTeam(db, teamId). Runs in a transaction.
// sampleTeam.ts
function seedSampleTeam(db: Db, teamId: string): Promise<void>;   // 8 members of §12 with emails `${first}.${teamId.slice(0,6)}@example.invalid`
// context.ts
interface Ctx { db: Db; user: UserRow | null; now: () => Date }
function createContext(db: Db, authHeader?: string): Promise<Ctx>;   // verifies, provisions on first call (fetchClerkEmail only then)
// init.ts
t = initTRPC.context<Ctx>().create();  router, publicProcedure,
authedProcedure (user required → UNAUTHORIZED), leadProcedure (role lead → FORBIDDEN), engineerProcedure (role engineer)
// me.ts
me.get: authed → { user: {id, email, role}, team: {id, name}, member: MemberRow | null }
// router.ts
export const appRouter = router({ me, team, members, holidays, rota, swaps }); export type AppRouter = typeof appRouter;
```
`index.ts`: `secureHeaders()`, `cors({ origin: env.WEB_ORIGIN, allowHeaders: ['Authorization','Content-Type'], credentials: false })`, `/health`, `trpcServer({ router: appRouter, createContext: (_o, c) => createContext(db, c.req.header('Authorization')) })` at `/trpc/*`; runs `migrateDb(db)` on boot. `apps/api/package.json` `exports: { "./router": "./src/trpc/router.ts" }` for the web's type import.

Test helper: `makeCaller(db, user | null)` = `appRouter.createCaller({ db, user, now: () => new Date('2026-11-30T00:00:00Z') })`, `freshDb()` = `:memory:` + migrate.

- [ ] **Step 1: Failing tests** — new verified email → role `lead`, team has 8 members; second call same clerk id → same user, still 8 members; email equal to a member's email → role `engineer`, that member's `user_id` set; unverified → throws `FORBIDDEN`; `me.get` with `user: null` → `UNAUTHORIZED`.
- [ ] **Step 2–4:** FAIL → implement (routers other than `me` as empty `router({})` placeholders until Tasks 13–15) → PASS.
- [ ] **Step 5: Commit** — `feat(api): trpc on hono with clerk auth and first-sign-in provisioning`.

### Task 13: Team, members, holidays routers

**Files:** Create `src/trpc/routers/{team.ts,members.ts,holidays.ts}`; test `src/trpc/__tests__/members.test.ts`.

**Interfaces — Produces (procedures):**
- `team.get` (authed) → `{ id, name, memberCount }`; `team.rename({name})` (lead); `team.resetSample()` (lead) → deletes team's swaps, rotas, shifts, members, manual holidays, re-seeds sample.
- `members.list` (authed) → lead: full rows; engineer: `{id, name, countryCode, timezone, active}` only.
- `members.create(memberInputSchema)` (lead) → row; email taken anywhere → `CONFLICT` "This email already belongs to a team member.".
- `members.update({ id, ...memberInputSchema.partial() })` (lead); `members.setActive({ id, active })` (lead). Linked member's email can't change (`BAD_REQUEST`).
- `holidays.status({ year })` (lead) → `HolidayStatus[]` for team's countries (calls `ensureHolidays`).
- `holidays.list({ countryCode, year })` (authed); `holidays.refresh({ year })` (lead, force); `holidays.addManual({ countryCode, date, name })`, `holidays.removeManual({ id })` (lead; removing a fetched holiday stores a manual tombstone row `source:'manual', name:'__removed__'` honoured by `holidaysFor`).
- All queries filter by `ctx.user.teamId`; an id from another team → `NOT_FOUND`.

- [ ] **Step 1: Failing tests** — lead creates member → appears in list; duplicate email across teams → `CONFLICT`; engineer calling `members.create` → `FORBIDDEN`; engineer `members.list` rows have no `email` key; lead A updating lead B's member id → `NOT_FOUND`; `resetSample` → exactly 8 members.
- [ ] **Step 2–4:** FAIL → implement (holiday procedures use injected fetcher in tests) → PASS.
- [ ] **Step 5: Commit** — `feat(api): team, member and holiday procedures`.

### Task 14: Rota router

**Files:** Create `src/trpc/routers/rota.ts`, `src/rota/load.ts` (DB ↔ engine mapping, the only engine/DB bridge); test `src/trpc/__tests__/rota.test.ts`.

**Interfaces — Produces:**
- `loadEngineInput(db, teamId, month, coverage, now): Promise<EngineInput>` — members, `holidaysFor`, carry-over from previous month's `rotas.metrics` (`carryOverFrom`, else `{}`), locked = existing shifts with `start_utc < now`.
- `rota.generate({ month, coverage, confirm?: boolean })` (lead) → when a **published** rota exists and `confirm !== true` → returns `{ needsConfirm: true, pendingSwaps: n, acceptedSwaps: n }` without changes; else in one transaction: cancel pending swaps (status `cancelled`), delete future shifts, insert new assignments, upsert rota (`status` stays as is, `algorithm_version 'greedy-v1'`, `input_snapshot` = the full EngineInput, `metrics`) → `{ rotaId }`.
- `rota.publish({ month })` (lead).
- `rota.get({ month })` (authed; engineer gets `NOT_FOUND` for drafts) → `{ rota: {id, month, status, coverage, generatedAt}, shifts: [{ id, startUtc, endUtc, blockIndex, seat, memberId, points, flags, explanation: string[] }], members: [...], metrics, findings, peerGroups, spread }` (`explanation` = `explainShift`).
- `rota.dashboard({ month })` (lead) → `{ status: 'none'|'draft'|'published', generatedAt, filledPct, gaps: n, relaxed: n, spreadTeam, findings, holidayWarnings: HolidayStatus[] (source none), pendingSwaps: n, teamChangedSinceGeneration: boolean }` (team changed = any member created/updated/activated after `generated_at`; add `members.updated_at`).

- [ ] **Step 1: Failing tests** — generate December for sample team → 93 shifts, `rota.get` explanations non-empty; regenerate published without confirm → `needsConfirm: true`, shift ids unchanged; with confirm and `now` mid-month (`2026-12-15T00:00Z`) → shifts before 15 Dec keep ids and `LOCKED` flag; engineer `rota.get` on draft → `NOT_FOUND`; dashboard `teamChangedSinceGeneration` flips after `members.update`.
- [ ] **Step 2–4:** FAIL → implement → PASS.
- [ ] **Step 5: Commit** — `feat(api): rota generate, publish, get and dashboard`.

### Task 15: Swaps router

**Files:** Create `src/trpc/routers/swaps.ts`; test `src/trpc/__tests__/swaps.test.ts`.

**Interfaces — Produces:**
- `loadSwapState(db, teamId, month, now): Promise<SwapState>` in `src/rota/load.ts`.
- `swaps.preview(swapRequestSchema)` (engineer; requester = caller's member) → `SwapPreview`.
- `swaps.create(swapRequestSchema)` (engineer) → re-runs preview; `allowed=false` → `BAD_REQUEST` with first violation detail; else row `pending` with `preview` json; rota must be published.
- `swaps.respond({ id, accept })` (engineer; caller must be target) → decline: `declined`. Accept: in one transaction re-run `previewSwap` on current state; not allowed / either shift's `member_id` no longer matches the request / shift started → status `invalid`, throw `CONFLICT` "This swap is no longer possible: {reason}"; else apply `preview.apply`, add `SWAPPED` flag + `reason.swappedFrom`, recompute and store `rotas.metrics` via `computeMetrics`, status `accepted`, and mark other pending requests touching those shifts `invalid`.
- `swaps.cancel({ id })` (requester, pending only).
- `swaps.list({ month })` → lead: all; engineer: where requester or target; each with names, shift times, status, preview. Pending ones whose earliest shift started are returned (and stored) as `expired`.

- [ ] **Step 1: Failing tests**
  - happy path: maria requests give to jake → jake accepts → shift owner = jake, flag `SWAPPED`, metrics updated.
  - **Stale (Review Focus 4):** create request A (maria→jake shift X) and B (maria→emma same shift X); accept A; accept B → `CONFLICT`, B `invalid`, shift X still jake. Regenerate rota (confirm) → pending request becomes `cancelled`. Accept after `now` passes shift start → `CONFLICT`.
  - jake responding to a request targeted at emma → `FORBIDDEN`; engineer of team B previewing team A shift → `NOT_FOUND`.
- [ ] **Step 2–4:** FAIL → implement → PASS.
- [ ] **Step 5: Commit** — `feat(api): swap requests with re-validation on accept`.
- [ ] **Phase 2 hands-on check:** developer runs `bun test` (all green), starts the API, opens `bunx drizzle-kit studio` and browses `shifts`; README draft section "Inspect the local DB" written from what he did.

---

## Phase 3 — Web (Next.js)

Primer at phase start: **Next.js App Router** essentials used here (layouts, route groups, client components), **Clerk in Next** (`<ClerkProvider>`, `proxy.ts`, `useAuth().getToken()`), **tRPC + React Query in the web** (`trpc.rota.get.queryOptions(...)` with `useQuery`; mutations invalidate queries), **shadcn/ui** (components copied into the repo, restyled by us).

### Task 16: Web scaffold, auth, tRPC client, shell, states, time utils

**Files:** Create Next app in `apps/web` (TypeScript, App Router, Tailwind, `src/` dir, no ESLint wizard choices beyond defaults), `src/proxy.ts`, `src/app/{layout.tsx,page.tsx}`, sign-in/up pages, `src/lib/{trpc.tsx,time.ts,viewerZone.ts}`, `src/components/{AppShell.tsx,States.tsx,MonthPicker.tsx}`, `src/app/globals.css` (tokens), `.env.example`; test `src/lib/__tests__/time.test.ts`. Modify root `package.json` `dev` to run api + web.

**Interfaces — Produces:**
```ts
// time.ts
function fmtTime(isoUtc: string, zone: string): string;          // "13:30"
function fmtDay(isoUtc: string, zone: string): string;           // "Tue 1 Dec"
function zoneAbbr(isoUtc: string, zone: string): string;         // "IST", "GMT+4" fallback when Intl gives offsets
function fmtRange(startUtc: string, endUtc: string, zone: string): string;  // "13:30–21:30 IST" ; crosses midnight → "21:30–05:30 IST (+1)"
// viewerZone.ts
function useViewerZone(): [zone: string, setZone: (z: string) => void];   // Intl default, override in localStorage 'rota.viewerZone'
// trpc.tsx
export const { TRPCProvider, useTRPC } = createTRPCContext<AppRouter>();
export type RouterOutputs = inferRouterOutputs<AppRouter>;   // httpBatchLink to `${NEXT_PUBLIC_API_URL}/trpc`, headers: Authorization Bearer await getToken()
// States.tsx
<Loading rows={n}/>, <Empty title action?/>, <ErrorState error onRetry/>  // ErrorState shows cold-start copy for network/timeout errors
```
- `AppShell`: left nav by role (lead: Dashboard, Rota, Team, Load, Swaps; engineer: My shifts, Team rota, Requests), top bar with team name, viewer-zone selector, Clerk `<UserButton/>`. Collapses to bottom tab bar under 640 px (engineer view is phone-first).
- `page.tsx`: calls `me.get`; lead → `/dashboard`, engineer → `/my-shifts`; route groups `(lead)` and `(engineer)` layouts redirect the wrong role.
- Tokens in `globals.css`: background `#fafafa`, surface `#ffffff`, border `#e5e5e5`, text `#171717`/`#525252`, accent `#0f766e`, danger `#b91c1c`, warning `#b45309`; radius 6 px; base 14 px; monospace for times (`ui-monospace`).
- `.env.example`: `NEXT_PUBLIC_API_URL=http://localhost:8787`, `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY=`, `CLERK_SECRET_KEY=`.

- [ ] **Step 1: Failing tests** — `fmtRange('2026-12-01T16:00:00.000Z','2026-12-02T00:00:00.000Z','Asia/Kolkata') === '21:30–05:30 IST (+1)'`; `fmtTime('2026-12-01T00:00:00.000Z','Asia/Kolkata') === '05:30'`; `fmtTime('2027-03-29T16:00:00.000Z','Europe/London') === '17:00'`.
- [ ] **Step 2–4:** FAIL → implement → PASS (`bun test --cwd apps/web`).
- [ ] **Step 5: Manual check** — create a Clerk dev application (developer does this; keys into `.env` files), `bun run dev`, sign up with a fresh email → lands on `/dashboard` (empty page inside shell); sign out/in works; stop the API → page shows the error state with Retry.
- [ ] **Step 6: Commit** — `feat(web): next app with clerk, trpc client and app shell`.

### Task 17: Team page

**Files:** Create `src/app/(lead)/team/page.tsx`, `src/components/MemberDrawer.tsx`.

- Table columns: Name, Email, Country, Timezone, Local time now (ticks each minute), Account (Linked / Not signed up), Status (Active toggle). Row click → drawer edit. "Add member" → drawer: name, email, country select (sets default timezone), timezone combobox (searchable `Intl.supportedValuesOf('timeZone')`).
- Holiday panel below: one row per team country from `holidays.status` — source badge (Nager.Date / Google Calendar / Manual / **No data**, warning colour), count, "Refresh", expandable list with remove + "Add holiday" (date, name).
- Errors from `CONFLICT` shown inline under the email field. "Reset sample data" in a danger zone with confirm dialog.
- Empty state (no members, e.g. a lead who created their team before seeding existed or after deactivating all): "No active team members. Add the people who share on-call." + Add member.
- [ ] **Step 1: Manual check** — add, edit, deactivate a member; duplicate email shows inline error; a country with no data shows the warning row; deactivate all members → empty-state copy appears.
- [ ] **Step 2: Commit** — `feat(web): team management page with holiday status`.

### Task 18: Rota page — generate, grid, zones, why panel

**Files:** Create `src/app/(lead)/rota/page.tsx`, `src/components/{RotaGrid.tsx,WhyPanel.tsx,GenerateDialog.tsx}`.

**Interfaces:** `RotaGrid` props `{ data: RouterOutputs['rota']['get']; zoneMode: 'viewer' | 'member'; viewerZone: string; highlightMemberId?: string; onSelect?(shiftId: string): void }` — reused read-only by the engineer team view (Task 20).

- Month from `?month=YYYY-MM` (default current UTC month) via `MonthPicker`.
- Grid: rows = days (`Tue 1 Dec`), columns = blocks with UTC header (`00:00–08:00 UTC`) and, in viewer mode, the viewer-local range under it. Cell: member name + local range (viewer mode: viewer zone; member mode: that member's zone with abbr). Flags: relaxed = warning left border + "Quiet hours relaxed" label; gap = danger cell "Uncovered"; swapped = small "Swapped" tag; locked = muted. Weekend rows lightly shaded per viewer zone.
- Toggle "Times in: My time / Each member's time".
- Cell click → `WhyPanel` (right sheet): who, when (UTC + member-local + viewer-local), points, explanation lines from API.
- Header actions: Generate / Regenerate (`GenerateDialog`: block length select 4/6/8/12, people per block 1/2/3, short note on what follow-the-sun means; on `needsConfirm` show "This rota is published. Regenerating keeps shifts that already started, cancels {n} pending swap requests and drops {m} accepted swaps." + Confirm) and Publish (draft only).
- Empty state: "No rota for December 2026 yet." + Generate. Loading skeleton grid.
- [ ] **Step 1: Manual check** — generate Dec 2026 on the sample team; Christmas 16–24 UTC cell shows relaxed label and the why panel names the holidays; toggle zones changes times; regenerate a published rota shows the confirm copy.
- [ ] **Step 2: Commit** — `feat(web): rota grid with time-zone toggle and explanations`.

### Task 18a: Member colours (spec §16, added after Task 18)

**Files:** Modify `packages/shared/src/{schemas.ts,index.ts}`, create `packages/shared/src/colors.ts` (+ test); modify `apps/api/src/db/schema.ts` (+ migration), `src/db/migrate.ts` (back-fill), `src/seed/sampleTeam.ts`, `src/trpc/routers/{members,rota}.ts` (+ tests); web: `MemberDrawer`, Team table, `RotaGrid`, `WhyPanel`.

**Interfaces — Produces:** `PALETTE: readonly string[]` (16), `isHexColor(s)`, `pickColor(used: string[]): string`; `memberInputSchema.color?: string` (lowercased hex); `members.color` (nullable column, always set by API/back-fill), unique `(team_id, color)`; `backfillColors(db)`; `members.list` and `rota.get().members[]` include `color`.

- [ ] Tests: pickColor (first unused, skips used case-insensitively, >16 distinct valid hex, never red/amber hue); sample team 8 distinct; create auto-colour unused; create/update with taken colour → CONFLICT "<Name> already uses this colour."; own colour on update OK; other team may reuse; back-fill fills nulls distinctly; engineer list + rota.get include colour.
- [ ] Implement, migrate, web UI, commit (API and web separately).

### Task 19: Dashboard and Load

**Files:** Create `src/app/(lead)/dashboard/page.tsx`, `src/app/(lead)/load/page.tsx`, `src/components/LoadTable.tsx`.

- Dashboard (first screen): month picker; row of four compact stat blocks — Rota status (None / Draft / Published + generated time), Coverage (`{filledPct}%` filled, `{gaps}` uncovered, `{relaxed}` relaxed — each links to the rota filtered), Fairness spread (team points spread, "within groups" max), Pending swaps. Below: **Attention** list (structural imbalance findings with message + suggestions, holiday warnings "No holiday data for Oman — add holidays manually" linking to Team, "Team changed since this rota was generated — Regenerate"). Below: **Next 7 days** compact list (who is on now / next, per block). No-rota state: one panel "No rota for {Month} yet" + Generate button.
- Load: `LoadTable` columns Member, Shifts, Hours, Weekend, Night h, Relaxed, Carry-over, Points, plus a horizontal bar per row scaled to the max; members grouped visually by peer group (block UTC ranges as group labels; a member in two groups appears under the first with a "also covers" note). Findings repeated above the table.
- [ ] **Step 1: Manual check** — 5-member team (deactivate 3 sample members) → dashboard shows the structural-imbalance item for 16–24 UTC with suggestions; load table bars match points.
- [ ] **Step 2: Commit** — `feat(web): dashboard and load views`.

### Task 20: Engineer — my shifts and team rota

**Files:** Create `src/app/(engineer)/my-shifts/page.tsx`, `src/app/(engineer)/team-rota/page.tsx`.

- My shifts (engineer first screen, phone-first): "Next shift" card (date, local range with abbr, "in 2 days 4 h"), then upcoming list grouped by week; each item: local range, UTC in muted text, flags, "Request swap" link → `/swap/new?shiftId=`. Below: "This month: {n} shifts · {points} points (team group average {peerMean})". Empty: "You have no upcoming shifts this month." Not-published: "Your lead hasn't published the {Month} rota yet."
- Team rota: `RotaGrid` read-only in viewer zone with own cells highlighted (`highlightMemberId`); horizontal scroll on phone with sticky day column.
- [ ] **Step 1: Manual check** — in a lead sandbox, change sample member "Maria" email to a second address you own, sign up with it in another browser → lands on My shifts with Maria's shifts in your local zone; on a 390 px wide viewport the list and grid are usable.
- [ ] **Step 2: Commit** — `feat(web): engineer shifts and team rota views`.

### Task 20a: Email invitations (spec §17, added after Task 20)

**Interfaces — Produces:** `members.invited_at` (nullable text) + migration; `Ctx.invite?: (email, redirectUrl) => Promise<void>` (default Clerk `invitations.createInvitation({ emailAddress, redirectUrl, notify: true, ignoreExisting: true })`); `members.invite({ id })` → updated row.
- [ ] Tests: invite calls the inviter with the member's email + `<WEB_ORIGIN>/sign-up` and sets invitedAt; signed-up member → BAD_REQUEST; sample member → BAD_REQUEST; engineer → FORBIDDEN; other team → NOT_FOUND; inviter throws → error, invitedAt unchanged.
- [ ] Web: Team table Account column + Send invite/Resend; add-member "Email them an invitation".

### Task 21: Swaps — request with preview, inbox, lead history

**Files:** Create `src/app/(engineer)/swap/new/page.tsx`, `src/app/(engineer)/requests/page.tsx`, `src/app/(lead)/swaps/page.tsx`, `src/components/SwapPreview.tsx`.

- New swap: step 1 pick my shift (prefilled from query), step 2 pick colleague and mode ("Give this shift" / "Trade for one of theirs" → their upcoming shifts list), step 3 `SwapPreview` (fetched from `swaps.preview` on every change): blocked violations in danger style with the reason ("Asha: 21:30–05:30 local, inside quiet hours"), warnings, per-person load before → after, spread before → after; "Send request" disabled when not allowed.
- Requests: tabs Incoming / Outgoing; each card: who, which shift(s) in my local time, status, the stored preview; Accept / Decline (incoming pending), Cancel (outgoing pending); `CONFLICT` on accept shows "This swap is no longer possible: …" and refreshes.
- Lead swaps page: table of all requests for the month with status and dates.
- [ ] **Step 1: Manual check** — as Maria request give-away to Jake → preview numbers shown; blocked target (Asha) disables Send with reason; as Jake (second linked account) accept → rota cell shows Swapped and new owner; lead swaps page lists it.
- [ ] **Step 2: Commit** — `feat(web): swap requests with preview and inbox`.
- [ ] **Phase 3 hands-on check:** developer walks the full flow on localhost (sign up lead → generate → publish → engineer sign-up → swap → accept) and notes any copy/layout he would change.

---

## Phase 4 — Deploy

Primer at phase start: **Turso CLI**, **Render**, **Vercel**, **Clerk dev instance** — what each hosts, where its env vars live. Developer creates accounts and pastes secrets into host dashboards himself; nothing secret is committed.

### Task 22: Database and API hosting

**Files:** Create `apps/api/Dockerfile`, `.dockerignore`, `render.yaml` (optional blueprint, no secrets).

- Dockerfile: `FROM oven/bun:1` → copy root `package.json`, `bun.lock`, `packages/shared`, `apps/api` → `bun install --frozen-lockfile --filter @rota/api` (or full install if filter unsupported) → `CMD ["bun","run","apps/api/src/index.ts"]`; listens on `$PORT`.
- [ ] **Step 1:** `docker build -f apps/api/Dockerfile -t rota-api . && docker run -p 8787:8787 -e DATABASE_URL=file:/tmp/x.db rota-api` → `curl localhost:8787/health` → `{"ok":true}`.
- [ ] **Step 2 (developer):** `turso db create rota` → `turso db show rota --url`, `turso db tokens create rota`.
- [ ] **Step 3 (developer):** Render → New Web Service from GitHub repo, Docker, Dockerfile path `apps/api/Dockerfile`, env: `DATABASE_URL`, `DATABASE_AUTH_TOKEN`, `CLERK_SECRET_KEY`, `CLERK_PUBLISHABLE_KEY`, `WEB_ORIGIN` (Vercel URL, set after Task 23), health check `/health`.
- [ ] **Step 4: Verify** — `curl https://<render-url>/health` → `{"ok":true}`; Turso shell `.tables` shows migrated tables (migrations run on boot).
- [ ] **Step 5: Commit** — `chore(deploy): api dockerfile and render config`.

### Task 23: Web hosting, test accounts, smoke test

- [ ] **Step 1 (developer):** Vercel → import repo, root directory `apps/web`, install command `cd ../.. && bun install`, env `NEXT_PUBLIC_API_URL` (Render URL), Clerk keys. Update Render `WEB_ORIGIN` to the Vercel URL; add the Vercel URL to Clerk allowed origins.
- [ ] **Step 2:** Create `apps/api/src/seed/seedDemo.ts` (script `bun run seed:demo`): given `DEMO_LEAD_EMAIL`, `DEMO_ENGINEER_EMAIL` env, ensures a demo team whose lead is the first and whose sample member "Maria" has the second email, and generates + publishes the current and next month. Developer creates both users in Clerk (email + password), signs in once with each, runs the script against Turso.
- [ ] **Step 3: Smoke test on the hosted URLs** — fresh sign-up → sandbox with 8 members → generate → publish; demo lead and demo engineer log in; engineer requests a swap and the lead sees it; cold start after 15 min shows the waking-server state, then loads.
- [ ] **Step 4: Commit** — `chore(deploy): demo seed script`.

---

## Phase 5 — Docs and submission

### Task 24: README, ASSUMPTIONS, primer

**Files:** Create `README.md`, `ASSUMPTIONS.md`; finish `docs/STACK-PRIMER.md`.

- README: what it is (2 lines), live URLs, test accounts placeholder ("in the submission email"), prerequisites (Bun ≥ 1.x, a free Clerk dev app), `git clone` → `bun install` → copy both `.env.example` → `bun run --cwd apps/api db:migrate` → `bun run dev` → open `http://localhost:3000`; how to try the engineer side (both ways, §8); `bun test`; inspect the DB; repo layout; deploy notes.
- ASSUMPTIONS.md: every line of spec §15 plus decisions taken during build (DST/peer-group order choice, any Google id fixes, version pins), each with one line of why; **Hosting** section (Render free sleeps after 15 min, ~30–50 s wake; Clerk development instance badge + user caps; Turso free limits); **Mobile** section (dropped, honest reason, how an Expo client would plug into the same tRPC API + Clerk Expo SDK); **Screen recording** note; **Not done** with a plan for each: Expo app, email notifications for swaps, lead-side manual shift edits, Playwright E2E, multi-team leads, per-member availability/leave, smarter optimiser (local search after greedy) with spread comparison.
- [ ] **Step 1: Verify** — follow the README from a fresh clone in `/home/roshand/.hermes/cache/scratch/rota-clone` → all three commands succeed and the app opens.
- [ ] **Step 2: Commit** — `docs: readme, assumptions and stack primer`.
- [ ] **Step 3 (developer):** push to a public GitHub repo; send submission email with all links.
