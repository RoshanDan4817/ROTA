import { DateTime } from 'luxon';

// Helpers for the engineer's "My shifts" screen.

type Shift = { id: string; memberId: string | null; startUtc: string; endUtc: string };

/** This member's shifts that are still running or still to come, earliest first. */
export function myUpcoming<S extends Shift>(shifts: S[], memberId: string, now: Date): S[] {
  const t = now.getTime();
  return shifts
    .filter((s) => s.memberId === memberId && Date.parse(s.endUtc) > t)
    .sort((a, b) => a.startUtc.localeCompare(b.startUtc));
}

/** 'in 2 d 4 h', 'in 3 h 30 min', 'in 20 min', or 'now' once it has started. */
export function fmtIn(now: Date, startUtc: string): string {
  const mins = Math.round((Date.parse(startUtc) - now.getTime()) / 60_000);
  if (mins <= 0) return 'now';
  const d = Math.floor(mins / 1440);
  const h = Math.floor((mins % 1440) / 60);
  const m = mins % 60;
  if (d > 0) return `in ${d} d${h ? ` ${h} h` : ''}`;
  if (h > 0) return `in ${h} h${m ? ` ${m} min` : ''}`;
  return `in ${m} min`;
}

/** Group shifts by the week (Mon–Sun) they start in, on the viewer's clock. */
export function groupByWeek<S extends Shift>(shifts: S[], zone: string): { label: string; shifts: S[] }[] {
  const groups: { key: string; label: string; shifts: S[] }[] = [];
  for (const s of shifts) {
    const monday = DateTime.fromISO(s.startUtc, { zone: 'utc' }).setZone(zone).startOf('week');
    const key = monday.toISODate()!;
    let g = groups.find((x) => x.key === key);
    if (!g) groups.push((g = { key, label: `Week of ${monday.toFormat('d LLL')}`, shifts: [] }));
    g.shifts.push(s);
  }
  return groups.map(({ label, shifts }) => ({ label, shifts }));
}
