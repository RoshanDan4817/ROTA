import { and, eq, gte, inArray, like, lte, ne, or } from 'drizzle-orm';
import { DateTime } from 'luxon';
import type { DbOrTx } from '../db/client';
import { holidayFetches, holidays } from '../db/schema';
import type { HolidayInput } from '../rota/types';
import { DEFAULT_TIMEOUT_MS, type Fetcher } from './fetcher';
import { fetchGoogle } from './googleIcal';
import { fetchNager } from './nager';

export type { Fetcher } from './fetcher';

// Holidays per (country, year), cached in the database.
//   1. Fetched successfully in the last 30 days? Use the cache.
//   2. Otherwise: Nager.Date → Google calendar → nothing.
//   3. Nothing → source 'none'. If that was because of an error, retry after 1 hour.
// Never throws: a holiday outage must not stop a rota from being generated.

const CACHE_MS = 30 * 24 * 3_600_000;
const RETRY_FAILED_MS = 3_600_000;
export const REMOVED = '__removed__'; // manual tombstone: hides a fetched holiday for one team

export interface HolidayStatus {
  countryCode: string;
  year: number;
  source: 'nager' | 'google' | 'none';
  count: number; // fetched holidays for that year
  fetchedAt: string | null;
  failed: boolean; // true = a source errored or timed out (temporary)
}

export async function ensureHolidays(
  db: DbOrTx,
  countries: string[],
  year: number,
  opts: { force?: boolean; fetcher?: Fetcher; now?: Date; timeoutMs?: number } = {},
): Promise<HolidayStatus[]> {
  const now = opts.now ?? new Date();
  const f = opts.fetcher ?? fetch;
  const timeoutMs = opts.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const out: HolidayStatus[] = [];

  for (const country of [...new Set(countries)]) {
    const [cached] = await db
      .select()
      .from(holidayFetches)
      .where(and(eq(holidayFetches.countryCode, country), eq(holidayFetches.year, year)));
    if (cached && !opts.force) {
      const age = now.getTime() - Date.parse(cached.fetchedAt);
      const fresh = cached.status === 'ok' ? age < CACHE_MS : age < RETRY_FAILED_MS;
      if (fresh) {
        out.push({ countryCode: country, year, source: cached.source, count: await countFetched(db, country, year),
          fetchedAt: cached.fetchedAt, failed: cached.status === 'failed' });
        continue;
      }
    }

    let found: HolidayInput[] | null = null;
    let source: HolidayStatus['source'] = 'none';
    let failed = false;
    for (const [name, fetcher] of [['nager', fetchNager], ['google', fetchGoogle]] as const) {
      try {
        found = await fetcher(country, year, f, timeoutMs);
      } catch {
        failed = true;
        found = null;
      }
      if (found?.length) {
        source = name;
        failed = false;
        break;
      }
      found = null; // an empty answer is "no data", try the next source
    }

    const fetchedAt = now.toISOString();
    await db.transaction(async (tx) => {
      if (found) {
        await tx.delete(holidays).where(and(
          eq(holidays.countryCode, country), ne(holidays.source, 'manual'), like(holidays.date, `${year}-%`),
        ));
        if (found.length) {
          await tx.insert(holidays).values(found.map((h) => ({ ...h, source: source as 'nager' | 'google' })));
        }
      }
      const row = { countryCode: country, year, source, status: failed ? ('failed' as const) : ('ok' as const), fetchedAt };
      await tx.insert(holidayFetches).values(row).onConflictDoUpdate({
        target: [holidayFetches.countryCode, holidayFetches.year],
        set: { source: row.source, status: row.status, fetchedAt },
      });
    });
    out.push({ countryCode: country, year, source, count: found?.length ?? 0, fetchedAt, failed });
  }
  return out;
}

async function countFetched(db: DbOrTx, country: string, year: number): Promise<number> {
  const rows = await db
    .select({ id: holidays.id })
    .from(holidays)
    .where(and(eq(holidays.countryCode, country), ne(holidays.source, 'manual'), like(holidays.date, `${year}-%`)));
  return rows.length;
}

/**
 * Holidays the engine should respect for a team's month: fetched ones plus
 * the team's manual ones, from the day before the month to the day after
 * (shifts near midnight UTC can fall on a neighbouring local date).
 * Manual '__removed__' entries hide a fetched holiday for this team.
 */
export async function holidaysFor(db: DbOrTx, teamId: string, countries: string[], month: string): Promise<HolidayInput[]> {
  if (countries.length === 0) return [];
  const first = DateTime.fromISO(`${month}-01`);
  const from = first.minus({ days: 1 }).toISODate()!;
  const to = first.endOf('month').plus({ days: 1 }).toISODate()!;
  const rows = await db
    .select()
    .from(holidays)
    .where(and(
      inArray(holidays.countryCode, countries),
      gte(holidays.date, from),
      lte(holidays.date, to),
      or(ne(holidays.source, 'manual'), eq(holidays.teamId, teamId)),
    ));
  const removed = new Set(rows.filter((r) => r.source === 'manual' && r.name === REMOVED).map((r) => `${r.countryCode}|${r.date}`));
  return rows
    .filter((r) => r.name !== REMOVED && !(r.source !== 'manual' && removed.has(`${r.countryCode}|${r.date}`)))
    .map((r) => ({ countryCode: r.countryCode, date: r.date, name: r.name }));
}
