import { getCountry } from '@rota/shared';
import type { HolidayInput } from '../rota/types';
import { DEFAULT_TIMEOUT_MS, type Fetcher } from './fetcher';

// Fallback source: Google's public holiday calendars, published as iCal
// (.ics) text — no key needed. Used for countries Nager.Date doesn't cover.

/** Parse an .ics feed into the year's public holidays. Skips "Observance" entries (not days off). */
export function parseIcal(text: string, country: string, year: number): HolidayInput[] {
  // iCal "folds" long lines: a line starting with a space continues the previous one.
  const unfolded = text.replace(/\r?\n[ \t]/g, '');
  const out: HolidayInput[] = [];
  for (const block of unfolded.split('BEGIN:VEVENT').slice(1)) {
    const field = (name: string) => block.match(new RegExp(`^${name}[^:\\r\\n]*:(.*)$`, 'm'))?.[1]?.trim();
    const start = field('DTSTART');
    const summary = field('SUMMARY');
    const description = field('DESCRIPTION') ?? '';
    if (!start || !summary || !/^\d{8}$/.test(start)) continue;
    if (description.startsWith('Observance')) continue;
    const date = `${start.slice(0, 4)}-${start.slice(4, 6)}-${start.slice(6, 8)}`;
    if (!date.startsWith(`${year}-`)) continue;
    out.push({ countryCode: country, date, name: unescapeIcal(summary) });
  }
  return out.sort((a, b) => a.date.localeCompare(b.date));
}

function unescapeIcal(s: string): string {
  return s.replace(/\\n/gi, ' ').replace(/\\([,;\\])/g, '$1');
}

/** Holidays from Google's calendar for this country. null = no calendar for it. Throws on failure. */
export async function fetchGoogle(
  country: string,
  year: number,
  f: Fetcher = fetch,
  timeoutMs = DEFAULT_TIMEOUT_MS,
): Promise<HolidayInput[] | null> {
  const id = getCountry(country)?.googleHolidayCalendarId;
  if (!id) return null;
  const calendar = encodeURIComponent(`${id}#holiday@group.v.calendar.google.com`);
  const res = await f(`https://calendar.google.com/calendar/ical/${calendar}/public/basic.ics`, {
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`Google Calendar ${res.status}`);
  return parseIcal(await res.text(), country, year);
}
