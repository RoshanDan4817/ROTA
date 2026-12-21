import { DateTime } from 'luxon';

/** '20:00–04:00 GST' — a UTC interval on someone's clock, with zone abbreviation. */
export function fmtLocal(startUtc: string, endUtc: string, zone: string): string {
  const s = DateTime.fromISO(startUtc, { zone: 'utc' }).setZone(zone);
  const e = DateTime.fromISO(endUtc, { zone: 'utc' }).setZone(zone);
  return `${s.toFormat('ccc d LLL HH:mm')}–${e.toFormat('HH:mm')} ${s.toFormat('ZZZZ')}`;
}
