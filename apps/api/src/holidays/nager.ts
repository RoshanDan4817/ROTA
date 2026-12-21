import { getCountry } from '@rota/shared';
import type { HolidayInput } from '../rota/types';
import { DEFAULT_TIMEOUT_MS, type Fetcher } from './fetcher';

// Nager.Date — free, no key. Covers the UK, EU, US, Bahrain…; not India or
// most of the Gulf (checked 2026-12-21), which answer 204 No Content.

interface NagerHoliday {
  date: string;
  name: string; // English name
  global: boolean; // false = only some regions/states observe it
  counties: string[] | null; // regions observing it when not global, e.g. ['GB-ENG', 'GB-WLS']
  types: string[];
}

/**
 * Public holidays for a country/year: national ones, plus regional ones
 * observed in the country's main region (Country.holidayRegion, e.g. England).
 * Returns null when Nager doesn't cover the country. Throws on network errors/timeouts.
 */
export async function fetchNager(
  country: string,
  year: number,
  f: Fetcher = fetch,
  timeoutMs = DEFAULT_TIMEOUT_MS,
): Promise<HolidayInput[] | null> {
  const res = await f(`https://date.nager.at/api/v3/PublicHolidays/${year}/${country}`, {
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (res.status === 204 || res.status === 404) return null;
  if (!res.ok) throw new Error(`Nager.Date ${res.status}`);
  const list = (await res.json()) as NagerHoliday[];
  const region = getCountry(country)?.holidayRegion;
  return list
    .filter((h) => h.types.includes('Public') && (h.global || (!!region && !!h.counties?.includes(region))))
    .map((h) => ({ countryCode: country, date: h.date, name: h.name }));
}
