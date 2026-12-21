// Small helpers for the Dashboard and Load pages.

const hh = (h: number) => `${String(h).padStart(2, '0')}:00`;

/**
 * Shifts to show under "Next 7 days": the one on call now plus the next `days` days.
 * Before the month starts it shows the month's first `days` days instead.
 */
export function upcoming<S extends { startUtc: string; endUtc: string }>(shifts: S[], now: Date, days: number): (S & { now: boolean })[] {
  if (shifts.length === 0) return [];
  const sorted = [...shifts].sort((a, b) => a.startUtc.localeCompare(b.startUtc));
  const t = now.getTime();
  const from = Math.max(t, Date.parse(sorted[0]!.startUtc));
  const to = from + days * 86_400_000;
  return sorted
    .filter((s) => Date.parse(s.endUtc) > from && Date.parse(s.startUtc) < to)
    .map((s) => ({ ...s, now: Date.parse(s.startUtc) <= t && t < Date.parse(s.endUtc) }));
}

/** '0+1' → '00:00–08:00 and 08:00–16:00 UTC' — the blocks a fairness class can cover. */
export function classLabel(key: string, blockHours: number): string {
  if (key === 'none') return 'No daytime block';
  const ranges = key.split('+').map(Number).map((b) => `${hh(b * blockHours)}–${hh((b + 1) * blockHours)}`);
  return `${ranges.join(' and ')} UTC`;
}
