# Assumptions and decisions

The brief left a lot open on purpose. Every gap I filled is below, each with one line on why.
The full design is in [docs/superpowers/specs/2026-12-21-arotaa-design.md](docs/superpowers/specs/2026-12-21-arotaa-design.md).

## Shifts and coverage

- **Follow-the-sun: the UTC day is split into equal blocks (default 3 × 8 h: 00–08, 08–16, 16–24 UTC).** Each block lands in someone's daytime somewhere, so nobody has to cover nights; it's the model the team's spread across India, the Gulf, Europe and the US is built for.
- **"Coverage the team needs" = block length (4, 6, 8 or 12 h) × people per block (1–3).** Simple for a lead to choose, and covers "one person 24/7" through "two people in 4-hour blocks".
- **Months and days are UTC.** Shifts are UTC blocks, so a month must be too; every screen still shows times in the viewer's and each member's zone.
- **The lead is not on the rota.** The brief separates the lead (manages) from engineers (on call).

## Rules the rota respects

- **Local public holidays and 12 h rest between shifts are never broken.** If no one can take a slot, it stays **uncovered** and is shown in red with each person's reason. Silently breaking a rule is worse than a visible gap.
- **Quiet hours: nobody is scheduled between 00:00 and 05:00 their time**, unless no one else is eligible. Then the rule is relaxed for that one shift, which is flagged amber with the reason. That's the brief's "3 am" problem, with an honest escape hatch.
- **A holiday counts if the shift overlaps any part of that date on the member's own clock.** The holiday is a local calendar day, and the shift is a UTC block.
- **Weekends follow the member's country:** Friday–Saturday for Saudi Arabia, Qatar, Kuwait, Oman and Bahrain; Saturday–Sunday everywhere else, including the UAE since 2022.

## Fairness

- **Each shift is worth points** that weigh what people actually mind: length, weekends, evenings and early mornings, and broken quiet hours. "Fair" has to be a number to be checked. The full breakdown is under [How points work](#how-points-work).
- **Greedy and deterministic:** slots are filled in time order, each to the eligible person with the lowest points so far. Ties go to a member order that rotates every month. Same inputs give the same rota, and every choice can be explained in one sentence.
- **Fairness is judged within "fairness classes": people who can cover exactly the same blocks.** India can cover 00–08 UTC and the Gulf can't. Comparing them would call India "unfair" for load only they can carry, and penalise them for it next month.
- **Structural imbalance is shown, not hidden.** When a block's group carries more than 1.25 × the rest of the team's average, the dashboard says so, e.g. "Only 3 people can cover 00:00–08:00 UTC. They carry 44% of the month", and suggests a fix (hire into that window, or relax quiet hours). That's a staffing problem; the algorithm can't solve it by moving shifts around.
- **Carry-over:** half of last month's difference from your class average is added to (or taken off) your starting points. So the same people don't get weekends every month, without over-correcting.
- **"Why" for every shift** is stored when it's generated: who got it and their points vs the runner-up, plus everyone who was excluded and why (holiday name, rest, quiet hours).

## How points work

Every shift gets a points value **for the person who takes it**, worked out on that person's own clock. The rota gives each shift to the eligible person with the lowest running total, so heavy shifts spread out over the month. The Load page shows each person's total.

| Part | Points | Why |
|---|---|---|
| **Base** | block hours ÷ 8: **1** for an 8 h block (0.5 for 4 h, 0.75 for 6 h, 1.5 for 12 h) | Longer shifts are more work. |
| **Weekend** | **+0.5** if any part of the shift falls on the person's local weekend (Fri–Sat in Saudi Arabia, Qatar, Kuwait, Oman and Bahrain; Sat–Sun elsewhere) | Weekend cover costs people their time off. This is the brief's "same people end up with weekends". |
| **Evening and early morning** | **+0.25 per hour** between 20:00 and 08:00 local, **not counting** 00:00–05:00 | Late evenings and early mornings are worse than daytime. 00:00–05:00 is excluded because it's covered by the next rule. |
| **Quiet hours relaxed** | **+1** if the shift had to break the 00:00–05:00 rule (only when nobody else could take it) | The worst kind of shift, so it weighs the most. It's also flagged on the rota. |

**Worked examples** (8-hour blocks, December 2026, computed by the app's own `slotPoints` function):

| Shift (UTC) | Person and their local time | Breakdown | Points |
|---|---|---|---|
| Tue 1 Dec, 16:00–24:00 | Maria, New York: 11:00–19:00 | base 1 | **1.00** |
| Tue 1 Dec, 00:00–08:00 | Rohan, India: 05:30–13:30 | base 1 + 2.5 h before 08:00 × 0.25 | **1.63** (1.625) |
| Fri 4 Dec, 08:00–16:00 | Faisal, Riyadh: 11:00–19:00, a Friday | base 1 + weekend 0.5 | **1.50** |
| Tue 1 Dec, 16:00–24:00 | Emma, London: 16:00–24:00 | base 1 + 4 h after 20:00 × 0.25 | **2.00** |
| Sat 5 Dec, 16:00–24:00 | Emma, London: 16:00–24:00, a Saturday | base 1 + weekend 0.5 + 4 h × 0.25 | **2.50** |
| Fri 25 Dec, 16:00–24:00 | Omar, Dubai: 20:00–04:00, into Saturday | base 1 + weekend 0.5 + 4 h (20:00–24:00) × 0.25 + quiet hours relaxed 1 | **3.50** |

Omar's 00:00–04:00 isn't counted as evening hours, because the +1 for relaxed quiet hours already covers it. Christmas was a holiday for everyone else in the sample team, so he was the only one who could take that shift.

**Carry-over between months.** Next month each person starts with **half of how far they were from their fairness group's average**: `0.5 × (their points − group average)`. Someone who did 20 points in a group averaging 18 starts the next month at +1.0, so they get slightly fewer shifts. Someone at 16 starts at −1.0. Half, not all, so one heavy month doesn't swing the next one too far. A person who is alone in their group gets 0, because there's nobody to compare them with.

**Choosing.** For each shift the score is *running points this month + carry-over + this shift's points*. The lowest score wins. On a tie, the order of members rotates every month, so ties don't keep favouring the same person. The "Why" panel on each shift shows these numbers for the winner and the runner-up.

**What points don't do.** They don't override the rules: holidays, 12 h rest and quiet hours are checked *before* points are compared. Points only decide between people who are all allowed to take the shift.

## Holidays

- **Nager.Date first, then Google's public-holiday calendars, then manual entry.** Nager has no data for India, the UAE, Saudi Arabia, Qatar, Kuwait or Oman (checked live). Google's public calendars cover them without a key.
- **From Google, only entries marked "Public holiday" are used; "Observance" entries are skipped.** Observances (e.g. Valentine's Day) aren't days off.
- **Nager: national holidays plus the main region's** (England for the UK, Madrid for Spain, Ontario for Canada). Members aren't asked for a region; a lead adds Scotland- or Northern-Ireland-only days by hand.
- **Holidays are cached for 30 days; a failed source is retried after 1 hour; a source outage never blocks generation.** Generating a rota shouldn't depend on a free API being up. The Team page shows each country's source, or "No data — add manually".
- **Leads can add holidays and hide fetched ones for their team.** This covers company days off, regional holidays and wrong entries.

## Accounts, roles and security

- **Sign-in is Clerk: email + password with a mandatory emailed code.** A hosted provider handles password hashing, brute-force protection and breached-password checks better than I would in the time.
- **Phone sign-up is off.** Clerk's development mode can't send SMS to India, and linking engineers relies on a verified email.
- **The role comes from our database, never from the browser.** On first sign-in, a *verified* email that matches a team member links the account as that **engineer**. Anyone else becomes a **lead** with a new team. That's the answer to "how engineers get an account": the lead adds them, and may email an invitation.
- **Every new lead gets a sandbox with 8 sample members** (2 India, UAE, Saudi Arabia, UK, Germany, US East, US West), so a reviewer can generate a rota straight away. Sample emails use the reserved `example.invalid` domain, which can never sign up. A "Reset sample data" button restores it.
- **One team per user; a member email can belong to only one team.** Otherwise one sign-in could match two teams.
- **API protections:** the Clerk token is verified on every request, and only tokens issued for our web origin are accepted. tRPC middleware checks the role. Every query is scoped to the caller's team, so an ID from another team behaves as "not found". All input is validated with zod. CORS allows only the web origin. Security headers are set by Hono's `secureHeaders`. No secrets are in the repo, only `.env.example`.
- **Engineers see teammates' names and shifts, not their emails.**

## Rota lifecycle and swaps

- **Draft → Published.** Engineers see a month only once the lead publishes it, so a lead can review first.
- **Regenerating keeps shifts that have already started.** It only reshuffles the future. If the rota is published, the lead must confirm, and is told how many pending swaps will be cancelled and accepted ones lost.
- **Coverage can't change once a month has started.** Started shifts are locked, and a different block layout couldn't line up with them.
- **The dashboard says when the team changed since the rota was generated.** Editing members never changes a rota silently.
- **Swaps are "give away" or "trade".** Both are previewed: rule checks for both people, each person's points before and after, and the fairness change. Anything that breaks a rule can't be sent.
- **Only the other engineer's acceptance is needed** (as the brief says). The lead sees the full history. On accept, everything is re-checked against the current rota; if it's no longer possible, the request is marked so with the reason.
- **Requests expire when the earliest shift involved starts.**

## Interface

- **Times are 24-hour, monospace, with a zone abbreviation** (`21:30–05:30 IST (+1)`). The viewer's zone defaults to their device and can be changed in the top bar.
- **No component library.** A handful of small Tailwind components in neutral greys with one teal accent, so it looks like a product rather than a default theme.
- **Each member has a colour, unique within their team,** picked automatically from a 16-colour palette or chosen by the lead. It makes one person easy to follow through the month. Reds and ambers are left out because they mean "uncovered" and "relaxed".
- **Every screen has loading, empty and error states,** including a "waking the server" message for the free-tier cold start.

## Hosting

| Part | Where | Limits that matter |
|---|---|---|
| Web | Vercel (Hobby), https://rota-lyart.vercel.app | none in practice |
| API | Render (free web service, Docker), https://rota-api-0912.onrender.com | **Sleeps after 15 minutes idle; the next request takes ~30–50 s.** The web app shows "Waking the server…" and retries automatically for ~45 s. |
| Database | Turso (free plan) | storage and read limits far above what this app uses |
| Sign-in | Clerk **development** instance | Shows a "Development mode" badge, emails carry a development notice, and there's a cap on users. A production instance needs an owned domain, and the brief says no custom domain. |

- **The API talks to Turso over plain HTTPS (`https://` URL), not a WebSocket (`libsql://`).** The WebSocket connection went stale on Render after a while and every query failed until a restart; per-request HTTPS has nothing to go stale.
- **API and database are both in Singapore,** because every page makes several database calls and an ocean between them made each one slow.
- **Holiday APIs are called from the server only,** and cached.
- **Product name: "Rota",** as in the brief (briefly "The Rosta" during the build).

## Mobile

**Not built.** The brief asks for a React Native app for engineers. I've never built a mobile app, and I chose not to ship one I couldn't reason about or debug. Instead, the engineer's part of the web app (My shifts, Team rota, swap with preview, Requests) is designed phone-first: bottom tab bar, single-column lists, tap targets sized for thumbs.

**How it would plug in:** an Expo app in `apps/mobile` would use the same tRPC router type from `@rota/api` and the zod schemas from `@rota/shared`, and sign in with Clerk's Expo SDK. The API already verifies Clerk tokens on every call; it would only need to accept the mobile app's tokens alongside the web origin it trusts today. No API changes are needed: the four screens map one-to-one to existing procedures (`rota.get`, `swaps.preview`, `swaps.create`, `swaps.list` / `respond`).

## Screen recording

The first 15 minutes of work were recorded, continuously and full screen, as the brief asks. The link is in the submission email.

## Not done

What I'd do next, in order, and how:

1. **Expo mobile app for engineers.** As described under Mobile: Expo Router with four screens, `@trpc/tanstack-react-query` with the shared router type, and `@clerk/clerk-expo` with a secure token cache. An EAS build would produce the APK. About 1–2 days for someone new to React Native.
2. **Attendance: clocking in to a shift.** This records that the on-call engineer actually started, so the lead can see who is covering *right now*, and spot missed or late starts.
   - **Two ways to clock in.** (a) A **Clock in** button on the engineer's next-shift card, shown from 15 minutes before the shift starts until it ends. (b) **Automatic:** the first time the engineer signs in or opens the app during that window, they're marked present. Both are recorded with how it happened (`button` or `sign_in`), and the lead chooses which count, because opening the app is weaker evidence than pressing a button.
   - **Data.** A new `attendance` table: `shift_id` (one row per shift), `member_id`, `clocked_in_at` (UTC), `method`. It's written by a new `attendance.clockIn` procedure, and by the auto path in the API's sign-in handling. The member is whoever holds the shift *at that moment*, so swapped shifts work.
   - **Status, worked out when read, not stored:** *on time* (within 10 minutes of the start), *late* (with how late), *missed* (nothing by the end), *upcoming*. Times are stored in UTC and shown in each viewer's zone, like everything else.
   - **Where it shows.** A tick or a late/missed marker on each rota cell. An "On call now: Francis, clocked in 16:02" line on the dashboard, with an alert if the current shift hasn't been clocked in 10 minutes after it starts. Attended / late / missed counts per person on the Load page.
   - **Points stay as they are.** Fairness is about how the work is *shared out*. Attendance is a separate record and doesn't change anyone's points.
   - **Tests:** window edges (15 minutes early allowed, after the end refused), late threshold, a swapped shift credits the new holder, a second clock-in doesn't overwrite the first, and an engineer can't clock in to someone else's shift.
3. **Live notifications: new rota assignments and swap requests.** Engineers hear about things when they happen, without having to check the app.
   - **What triggers one:** a rota they're on is **published**; their shifts **change** on regeneration; a swap request **arrives**; a request they sent is **accepted, declined or no longer possible**; a shift starts soon (optional reminder).
   - **Storage:** a `notifications(id, user_id, type, payload, created_at, read_at)` table, written in the same transaction as the change that caused it (`rota.publish`, `rota.generate`, `swaps.create`, `swaps.respond`). So a notification is never sent for something that rolled back.
   - **In the app:** a bell in the top bar with an unread count and a list. Delivered live with server-sent events from Hono (`streamSSE`), falling back to React Query polling every 30 s if the stream drops.
   - **Outside the app:** browser push (Web Push with a service worker) for when the tab is closed, and an email via Resend's free tier for the important ones (publish, swap request). Each person can switch every channel on or off.
   - **Caveat:** an open live connection keeps the free Render API awake, which helps, but free instances still restart. The client reconnects and fetches anything it missed from the table.
4. **Lead edits to single shifts.** "Assign this shift to…" with the same preview and checks as swaps. The engine already treats locked shifts as fixed input.
5. **Leave and availability per member.** A `member_unavailability(member_id, start, end, reason)` table fed into eligibility as another hard rule, next to holidays.
6. **Better optimisation.** After the greedy pass, run a local search that tries pairwise swaps and keeps those that lower the within-class spread without breaking a rule. Report the spread before and after on the Load page so the gain is visible.
7. **End-to-end tests.** Playwright with Clerk's testing tokens, covering lead generate → publish and engineer swap → accept, against a throwaway database. Unit and API-level tests exist today (200 across the packages); browser flows were checked by hand.
8. **Leads of several teams, and more than one lead per team.** A `team_members` join table with roles, plus a team switcher.
9. **Keep the API warm,** with a free uptime pinger on `/health`, or a paid instance. Left out to stay strictly free and honest about the cold start.
10. **Two-factor sign-in: authenticator apps and passkeys.** Clerk supports TOTP authenticator apps (Google Authenticator, 1Password…), backup codes and passkeys (fingerprint or Face ID). This means turning them on in the Clerk dashboard and adding Clerk's `<UserProfile />` security page, so people can enrol. I'd **require** 2FA for leads, who can change the rota and the team, and offer it to engineers. Check first whether these features are included in Clerk's free plan.
11. **A friendlier, redesigned interface.** The current UI is clean but dense: tables and grids, built to show the logic. A redesign would start from short sessions with real leads and engineers, then:
    - **Calendar views:** week and agenda views besides the month grid, with "my next shift" always visible
    - **People, not rows:** avatars with member colours, a "who's on call now" card with their local time and a "contact" action
    - **Plain-language explanations** in the "Why" panel and the Load page (e.g. "Asha has had fewer evenings than anyone this month"), with numbers one click away
    - **First-run guidance** for a new lead (add people → check holidays → generate → publish) instead of a bare dashboard
    - **Accessibility:** a WCAG 2.2 AA check (contrast, keyboard use, screen-reader labels on the grid), plus dark mode and reduced motion
12. **Shift timer ("pomodoro" for on-call).** While an engineer is on call, the My shifts card becomes a countdown: a ring showing **how much of the shift is left** ("3 h 12 min left · ends 21:30 IST"). Optional focus intervals (25 min on, 5 off) give break reminders during quiet shifts. A browser notification fires **15 minutes before handover** with who's next. It runs entirely in the browser from the shift's end time, so there are no API changes. It would also pair with attendance (#2): clocking in starts the timer.

## Known small issues

- If two members are added at exactly the same moment and both get the same automatic colour, the second fails with a generic error instead of "colour taken". That's very unlikely with one lead.
- In the rota grid, rows are UTC days. For a viewer far from UTC, a row's last block can belong to their next local day. The "Why" panel shows the exact local day and time.
