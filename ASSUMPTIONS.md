# Assumptions and decisions

Every gap in the brief I filled, with one line on why. Details: [design spec](docs/superpowers/specs/2026-12-21-arotaa-design.md) · [how points work](docs/POINTS.md) · [roadmap](docs/ROADMAP.md).

## Shifts and rules
- **Follow-the-sun: the UTC day is split into blocks (default 3 × 8 h).** Each block falls in someone's daytime, so nobody needs to cover nights.
- **"Coverage" = block length (4/6/8/12 h) × people per block (1–3).** Easy for a lead to choose, and covers everything from one person 24/7 to two people per 4 h.
- **Months and days are UTC; every screen shows times in the viewer's and each member's zone.** Shifts are UTC blocks, so the month has to be too.
- **The lead is not on the rota.** The brief separates the lead (manages) from engineers (on call).
- **Holidays and 12 h rest are never broken; an unfillable shift stays "uncovered" with each person's reason.** A visible gap is better than a silently broken rule.
- **No shifts between 00:00 and 05:00 local, unless nobody else can take it, and then it's flagged.** This is the brief's "3 am" problem, with an honest escape hatch.
- **A holiday counts if the shift touches that date on the member's own clock.** Holidays are local days; shifts are UTC blocks.
- **Weekends by country: Fri–Sat for SA, QA, KW, OM, BH; Sat–Sun elsewhere, including the UAE.** That's when people there are actually off.

## Fairness
- **Each shift is worth points for the person who takes it** (base 1 per 8 h, +0.5 weekend, +0.25 per hour between 20:00 and 08:00 local, +1 if quiet hours were relaxed). "Fair" has to be measurable. [Examples](docs/POINTS.md).
- **Greedy and deterministic: each shift goes to the allowed person with the fewest points so far; ties rotate monthly.** Same input gives the same rota, and every choice fits in one sentence.
- **Fairness is compared within groups of people who can cover the same blocks.** Comparing India (the only ones who can cover 00–08 UTC) with the Gulf would wrongly call India unfair.
- **Structural imbalance is flagged with a fix, not hidden** ("Only 3 people can cover 00:00–08:00 UTC. They carry 44% of the month"). That's a staffing problem; moving shifts around can't solve it.
- **Carry-over: next month starts at half your difference from your group's average.** Stops the same people getting weekends every month, without over-correcting.
- **Every shift stores its "why"** (winner vs runner-up, everyone excluded and the reason). The brief asks to see why each shift went to whom.

## Holidays
- **Nager.Date → Google public-holiday calendars → manual entry.** Nager has no data for India, the UAE, Saudi Arabia, Qatar, Kuwait or Oman; Google's free calendars do.
- **Google "Observance" entries are skipped.** They aren't days off.
- **Nager regional days: only the main region's (England, Madrid, Ontario).** Members aren't asked for a region; leads can add the rest by hand.
- **Cached 30 days; a failed source retries after 1 h; an outage never blocks generating.** A rota shouldn't depend on a free API being up.
- **Leads can add holidays and hide fetched ones.** Covers company days off and wrong entries.

## Accounts and security
- **Clerk email + password with an emailed code; phone sign-up off.** A hosted provider handles hashing and brute-force protection; Clerk's dev mode can't text India.
- **The role comes from our database: a verified email matching a team member → engineer; anyone else → lead with a sandbox team.** That's how engineers get accounts: the lead adds them, optionally with an emailed invitation.
- **Every new lead gets 8 sample members across India, the Gulf, Europe and the US** (on the never-deliverable `example.invalid` domain). A reviewer can generate a rota straight away.
- **One team per user; a member email belongs to one team.** Otherwise one sign-in could match two teams.
- **API: token checked on every request and tied to our web origin, role checked per procedure, every query scoped to the caller's team, zod input validation, CORS limited to the web app, security headers.** No trusting the browser.
- **Engineers see teammates' names and shifts, not their emails; no secrets in the repo.** Least exposure.

## Rota and swaps
- **Draft → Published; engineers see only published months.** The lead reviews first.
- **Regenerating keeps started shifts and warns about swaps it will cancel; coverage is fixed once a month starts.** It never rewrites the past.
- **The dashboard flags "team changed since generation".** Member edits never change a rota silently.
- **Swaps are "give away" or "trade", always previewed; rule-breaking swaps can't be sent.** You see the effect before asking.
- **Only the other engineer's acceptance is needed; everything is re-checked on accept; requests expire when the shift starts.** As the brief says, and nothing stale gets applied.

## Interface
- **24-hour monospace times with a zone label (`21:30–05:30 IST (+1)`); the viewer's zone is switchable.** Times are the core of this product.
- **No component library: small Tailwind components, neutral greys, one teal accent.** It should look like a product, not a theme.
- **Each member gets a unique colour (auto or chosen); no reds or ambers.** Easy to follow one person, and warning colours stay unambiguous.
- **Every screen has loading, empty and error states, including "waking the server".** Free hosting cold starts are real.

## Hosting
| Part | Where | Limits that matter |
|---|---|---|
| Web | Vercel, https://rota-lyart.vercel.app | none in practice |
| API | Render free (Docker, Singapore), https://rota-api-0912.onrender.com | **Sleeps after 15 min; the first request takes ~30–50 s.** The web app shows "Waking the server…" and retries. |
| Database | Turso free (Singapore) | far above this app's needs |
| Sign-in | Clerk development instance | "Development mode" badge and a user cap; production needs an owned domain. |

- **Turso over `https://`, not `libsql://`.** The WebSocket that `libsql://` keeps open went stale on Render.
- **API and database in the same region.** Each page makes several database calls.
- **Product name "Rota", as in the brief.**

## Mobile
**Not built.** I've never built a mobile app and chose not to ship one I couldn't reason about. The engineer's side of the web app is built phone-first instead. An Expo app would reuse the same tRPC types and Clerk sign-in, with no API changes (first item under Not done).

## Screen recording
The first 15 minutes were recorded, continuously and full screen. The link is in the submission email.

## Not done
In order of priority. The full plan for each is in [docs/ROADMAP.md](docs/ROADMAP.md).
1. **Expo mobile app:** four screens on the same tRPC router type, Clerk's Expo SDK, an EAS build for the APK.
2. **Attendance / clock-in:** a "Clock in" button or automatic on sign-in during the shift; on-time/late/missed on the rota and dashboard.
3. **Live notifications:** for new rota assignments and swap requests: an in-app bell via server-sent events, plus browser push and email.
4. **Lead edits to single shifts,** with the same preview and checks as swaps.
5. **Leave and availability per member,** as another hard rule next to holidays.
6. **Better optimisation:** a local search after the greedy pass to lower the spread within groups.
7. **End-to-end tests** with Playwright (200 unit and API tests exist; browser flows were checked by hand).
8. **Several teams per lead, and several leads per team.**
9. **Keep the API warm** with an uptime pinger (left out to stay honestly free).
10. **Two-factor sign-in:** authenticator apps and passkeys via Clerk, required for leads.
11. **A friendlier redesign:** calendar and agenda views, a "who's on call now" card, plain-language explanations, first-run guidance, accessibility and dark mode.
12. **Shift timer:** a countdown of the time left in the current shift, optional focus intervals and a handover reminder.

## Known small issues
- Two members added at the same instant can collide on the same automatic colour; the second gets a generic error.
- Grid rows are UTC days, so far from UTC a row's last block can be the viewer's next day (the "Why" panel shows the exact local time).
