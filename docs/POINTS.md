# How points work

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
