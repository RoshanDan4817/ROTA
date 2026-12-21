import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { holidays as holidaysTable } from '../../db/schema';
import { freshDb } from '../../db/testing';
import { parseIcal } from '../googleIcal';
import { fetchNager } from '../nager';
import { ensureHolidays, holidaysFor, type Fetcher } from '../service';

const ICS = readFileSync(join(import.meta.dir, 'fixtures/en.indian.ics'), 'utf8');

/** A fake internet: answers by URL, counts calls. */
function fakeFetch(routes: Record<string, () => Response | Promise<Response>>) {
  const calls: string[] = [];
  const f: Fetcher = async (url) => {
    calls.push(url);
    const key = Object.keys(routes).find((k) => url.includes(k));
    if (!key) return new Response('not found', { status: 404 });
    return routes[key]!();
  };
  return { f, calls };
}
const json = (body: unknown) => () => new Response(JSON.stringify(body), { status: 200 });
const NAGER_GB = [
  { date: '2026-12-25', name: 'Christmas Day', global: true, counties: null, types: ['Public'] },
  { date: '2026-12-28', name: 'Boxing Day', global: true, counties: null, types: ['Public'] },
  { date: '2026-03-17', name: "Saint Patrick's Day", global: false, counties: ['GB-NIR'], types: ['Public'] },
];
// Real Nager data marks New Year's Day as "regional" because it lists all four UK nations.
const NAGER_GB_REGIONAL = [
  { date: '2026-01-01', name: "New Year's Day", global: false, counties: ['GB-ENG', 'GB-NIR', 'GB-SCT', 'GB-WLS'], types: ['Public'] },
  { date: '2026-01-02', name: '2 January', global: false, counties: ['GB-SCT'], types: ['Public'] },
  { date: '2026-04-06', name: 'Easter Monday', global: false, counties: ['GB-ENG', 'GB-WLS', 'GB-NIR'], types: ['Public'] },
];

describe('parseIcal (Google holiday calendar)', () => {
  test('keeps public holidays for the year, joins folded lines, unescapes commas', () => {
    expect(parseIcal(ICS, 'IN', 2026)).toEqual([
      { countryCode: 'IN', date: '2026-10-02', name: 'Mahatma Gandhi Jayanti' },
      { countryCode: 'IN', date: '2026-11-08', name: 'Diwali/Deepavali, Festival of Lights' },
    ]);
  });
  test('skips observances (not days off) and other years', () => {
    const names = parseIcal(ICS, 'IN', 2026).map((h) => h.name);
    expect(names).not.toContain('Vasant Panchami');
    expect(names).not.toContain('Christmas'); // 2025 entry
  });
});

describe('fetchNager', () => {
  test('keeps national public holidays only (drops regional ones)', async () => {
    const { f } = fakeFetch({ 'PublicHolidays/2026/GB': json(NAGER_GB) });
    expect(await fetchNager('GB', 2026, f)).toEqual([
      { countryCode: 'GB', date: '2026-12-25', name: 'Christmas Day' },
      { countryCode: 'GB', date: '2026-12-28', name: 'Boxing Day' },
    ]);
  });
  test('also keeps regional holidays of the country\'s main region (England for the UK)', async () => {
    const { f } = fakeFetch({ 'PublicHolidays/2026/GB': json(NAGER_GB_REGIONAL) });
    expect((await fetchNager('GB', 2026, f))!.map((h) => h.name)).toEqual(["New Year's Day", 'Easter Monday']);
  });
  test('countries without a main region keep national holidays only', async () => {
    const { f } = fakeFetch({ 'PublicHolidays/2026/DE': json([
      { date: '2026-01-06', name: 'Epiphany', global: false, counties: ['DE-BW', 'DE-BY', 'DE-ST'], types: ['Public'] },
      { date: '2026-12-25', name: 'Christmas Day', global: true, counties: null, types: ['Public'] },
    ]) });
    expect((await fetchNager('DE', 2026, f))!.map((h) => h.name)).toEqual(['Christmas Day']);
  });
  test('204 No Content (country not covered) → null', async () => {
    const { f } = fakeFetch({ 'PublicHolidays/2026/IN': () => new Response(null, { status: 204 }) });
    expect(await fetchNager('IN', 2026, f)).toBeNull();
  });
});

describe('ensureHolidays', () => {
  const now = new Date('2026-12-01T00:00:00Z');

  test('Nager first, Google calendar for countries Nager lacks, "none" when both fail — never throws', async () => {
    const db = await freshDb();
    const { f } = fakeFetch({
      'PublicHolidays/2026/GB': json(NAGER_GB),
      'PublicHolidays/2026/IN': () => new Response(null, { status: 204 }),
      'en.indian': () => new Response(ICS, { status: 200 }),
      'PublicHolidays/2026/AE': () => { throw new Error('network down'); },
      'en.ae': () => { throw new Error('network down'); },
    });
    const status = await ensureHolidays(db, ['GB', 'IN', 'AE'], 2026, { fetcher: f, now });
    expect(status.map((s) => [s.countryCode, s.source, s.count])).toEqual([
      ['GB', 'nager', 2], ['IN', 'google', 2], ['AE', 'none', 0],
    ]);
    expect(status.find((s) => s.countryCode === 'AE')!.failed).toBe(true);
  });

  test('an empty answer counts as no data, not "0 holidays"', async () => {
    const db = await freshDb();
    const { f } = fakeFetch({
      'PublicHolidays/2026/IN': () => new Response(null, { status: 204 }),
      'en.indian': () => new Response('BEGIN:VCALENDAR\r\nEND:VCALENDAR\r\n', { status: 200 }),
    });
    const [s] = await ensureHolidays(db, ['IN'], 2026, { fetcher: f, now });
    expect(s).toMatchObject({ source: 'none', count: 0 });
  });

  test('cached for 30 days: a second call makes no requests', async () => {
    const db = await freshDb();
    const { f, calls } = fakeFetch({ 'PublicHolidays/2026/GB': json(NAGER_GB) });
    await ensureHolidays(db, ['GB'], 2026, { fetcher: f, now });
    const before = calls.length;
    await ensureHolidays(db, ['GB'], 2026, { fetcher: f, now: new Date('2026-12-20T00:00:00Z') });
    expect(calls.length).toBe(before);
  });

  test('force refresh re-fetches and replaces (no duplicates)', async () => {
    const db = await freshDb();
    const { f, calls } = fakeFetch({ 'PublicHolidays/2026/GB': json(NAGER_GB) });
    await ensureHolidays(db, ['GB'], 2026, { fetcher: f, now });
    await ensureHolidays(db, ['GB'], 2026, { fetcher: f, now, force: true });
    expect(calls.filter((c) => c.includes('GB'))).toHaveLength(2);
    expect(await db.select().from(holidaysTable)).toHaveLength(2);
  });

  test('a failed fetch is retried after an hour, not 30 days', async () => {
    const db = await freshDb();
    let up = false;
    const { f } = fakeFetch({
      'PublicHolidays/2026/GB': () => { if (!up) throw new Error('down'); return json(NAGER_GB)(); },
    });
    await ensureHolidays(db, ['GB'], 2026, { fetcher: f, now });
    up = true;
    const later = await ensureHolidays(db, ['GB'], 2026, { fetcher: f, now: new Date('2026-12-01T02:00:00Z') });
    expect(later[0]).toMatchObject({ source: 'nager', count: 2, failed: false });
  });

  test('a slow source times out instead of hanging', async () => {
    const db = await freshDb();
    const slow: Fetcher = (_url, init) =>
      new Promise((_resolve, reject) => init?.signal?.addEventListener('abort', () => reject(new Error('aborted'))));
    const status = await ensureHolidays(db, ['GB'], 2026, { fetcher: slow, now, timeoutMs: 50 });
    expect(status[0]).toMatchObject({ source: 'none', failed: true });
  });
});

describe('holidaysFor', () => {
  test('returns fetched + this team\'s manual holidays around the month, minus removed ones', async () => {
    const db = await freshDb();
    const { f } = fakeFetch({ 'PublicHolidays/2026/GB': json(NAGER_GB) });
    await ensureHolidays(db, ['GB'], 2026, { fetcher: f, now: new Date('2026-12-01T00:00:00Z') });
    await db.$client.execute("insert into teams (id, name, created_at) values ('t1','T','x'), ('t2','U','x')");
    await db.insert(holidaysTable).values([
      { countryCode: 'GB', date: '2026-12-24', name: 'Office closed', source: 'manual', teamId: 't1' },
      { countryCode: 'GB', date: '2026-12-31', name: 'Other team only', source: 'manual', teamId: 't2' },
      { countryCode: 'GB', date: '2026-12-28', name: '__removed__', source: 'manual', teamId: 't1' },
    ]);
    const list = await holidaysFor(db, 't1', ['GB'], '2026-12');
    expect(list.map((h) => `${h.date} ${h.name}`).sort()).toEqual(['2026-12-24 Office closed', '2026-12-25 Christmas Day']);
  });
});
