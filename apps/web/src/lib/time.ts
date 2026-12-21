import { DateTime } from 'luxon';

// How times are shown everywhere in the web app: 24-hour, monospace in the
// UI, with a zone abbreviation. Display only — all rota logic is in the API.

const local = (iso: string, zone: string) => DateTime.fromISO(iso, { zone: 'utc' }).setZone(zone);

/** '13:30' */
export function fmtTime(isoUtc: string, zone: string): string {
  return local(isoUtc, zone).toFormat('HH:mm');
}

/** 'Tue 1 Dec' — the calendar day on that clock. */
export function fmtDay(isoUtc: string, zone: string): string {
  return local(isoUtc, zone).toFormat('ccc d LLL');
}

/**
 * Short zone name: 'IST', 'GMT', 'BST', 'EST', 'CET'… or 'GMT+4' when there's
 * no common abbreviation. Browsers give different names per locale, so try a few.
 */
export function zoneAbbr(isoUtc: string, zone: string): string {
  const date = new Date(isoUtc);
  let fallback = '';
  for (const locale of ['en-US', 'en-GB', 'en-IN']) {
    const name = new Intl.DateTimeFormat(locale, { timeZone: zone, timeZoneName: 'short' })
      .formatToParts(date)
      .find((p) => p.type === 'timeZoneName')?.value;
    if (!name) continue;
    fallback ||= name;
    if (!/^(GMT|UTC)[+-]/.test(name)) return name;
  }
  return fallback || zone;
}

/** '13:30–21:30 IST', '21:30–05:30 IST (+1)', '16:00–24:00 GMT' */
export function fmtRange(startUtc: string, endUtc: string, zone: string): string {
  const s = local(startUtc, zone);
  const e = local(endUtc, zone);
  const nextDay = e.startOf('day') > s.startOf('day');
  const endsAtMidnight = e.hour === 0 && e.minute === 0;
  const end = nextDay && endsAtMidnight ? '24:00' : e.toFormat('HH:mm');
  const plus = nextDay && !endsAtMidnight ? ' (+1)' : '';
  return `${s.toFormat('HH:mm')}–${end} ${zoneAbbr(startUtc, zone)}${plus}`;
}

/** Human month label: '2026-12' → 'December 2026' */
export function fmtMonth(month: string): string {
  return DateTime.fromISO(`${month}-01`).toFormat('LLLL yyyy');
}

/** Current UTC month as 'YYYY-MM'. */
export function currentMonth(): string {
  return DateTime.utc().toFormat('yyyy-MM');
}

/** Shift a 'YYYY-MM' by n months. */
export function addMonths(month: string, n: number): string {
  return DateTime.fromISO(`${month}-01`).plus({ months: n }).toFormat('yyyy-MM');
}
