import { DateTime, Interval } from 'luxon';

// Local-time helpers. Every slot is stored in UTC; these answer
// "what does this slot look like on the member's own clock?".
// Luxon applies each zone's daylight-saving rules for the actual date.

const local = (iso: string, zone: string) => DateTime.fromISO(iso, { zone: 'utc' }).setZone(zone);

/** Local calendar dates (YYYY-MM-DD) a UTC interval touches. End is exclusive. */
export function localDatesSpanned(startUtc: string, endUtc: string, zone: string): string[] {
  const first = local(startUtc, zone).startOf('day');
  const last = local(endUtc, zone).minus({ milliseconds: 1 }).startOf('day');
  const dates: string[] = [];
  for (let d = first; d <= last; d = d.plus({ days: 1 })) dates.push(d.toISODate()!);
  return dates;
}

/**
 * Minutes of [startUtc, endUtc) that fall inside a daily local window
 * [fromHour, toHour). The window may wrap midnight (e.g. 20 → 8).
 */
export function minutesInLocalWindow(
  startUtc: string,
  endUtc: string,
  zone: string,
  fromHour: number,
  toHour: number,
): number {
  const slot = Interval.fromDateTimes(local(startUtc, zone), local(endUtc, zone));
  // Start a day early so a window that began the previous evening is counted.
  let day = slot.start!.startOf('day').minus({ days: 1 });
  let ms = 0;
  while (day < slot.end!) {
    const wStart = day.set({ hour: fromHour });
    const wEnd = fromHour < toHour ? day.set({ hour: toHour }) : day.plus({ days: 1 }).set({ hour: toHour });
    const overlap = slot.intersection(Interval.fromDateTimes(wStart, wEnd));
    if (overlap) ms += overlap.toDuration().toMillis();
    day = day.plus({ days: 1 });
  }
  return Math.round(ms / 60_000);
}

/** True if the slot overlaps 00:00–05:00 on the member's clock. Touching 00:00 is not overlap. */
export function overlapsQuietHours(startUtc: string, endUtc: string, zone: string): boolean {
  return minutesInLocalWindow(startUtc, endUtc, zone, 0, 5) > 0;
}

/** 'HH:mm–HH:mm local' for a UTC interval in a zone. */
export function localRange(startUtc: string, endUtc: string, zone: string): string {
  return `${local(startUtc, zone).toFormat('HH:mm')}–${local(endUtc, zone).toFormat('HH:mm')} local`;
}
