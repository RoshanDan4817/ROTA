import { describe, expect, test } from 'bun:test';
import { members } from '../../db/schema';
import { fakeFetch, freshDb, makeCaller, setupTeams } from './helpers';

const DEFAULT = { blockHours: 8, headcount: 1 } as const;
// Fake internet: US and UK Christmas; everything else "no data".
const fetcher = fakeFetch({
  'PublicHolidays/2026/US': () => new Response(JSON.stringify([{ date: '2026-12-25', name: 'Christmas Day', global: true, counties: null, types: ['Public'] }])),
  'PublicHolidays/2026/GB': () => new Response(JSON.stringify([{ date: '2026-12-25', name: 'Christmas Day', global: true, counties: null, types: ['Public'] }])),
});
const MID_DEC = new Date('2026-12-15T00:00:00Z');

async function setup() {
  const db = await freshDb();
  const t = await setupTeams(db);
  return {
    db, leadUser: t.lead, otherLead: t.otherLead,
    lead: makeCaller(db, t.lead, { fetcher }), eng: makeCaller(db, t.engineer, { fetcher }),
  };
}

describe('rota.generate + rota.get', () => {
  test('generates December for the sample team with explanations', async () => {
    const { lead } = await setup();
    const res = await lead.rota.generate({ month: '2026-12', coverage: DEFAULT });
    expect(res.needsConfirm).toBe(false);
    const data = (await lead.rota.get({ month: '2026-12' }))!;
    expect(data.rota.status).toBe('draft');
    expect(data.shifts).toHaveLength(93);
    expect(data.shifts.every((s) => s.explanation.length > 0)).toBe(true);
    expect(data.members).toHaveLength(8);
  });

  test('fetched holidays reach the engine: US/UK Christmas evening explains the holiday', async () => {
    const { lead } = await setup();
    await lead.rota.generate({ month: '2026-12', coverage: DEFAULT });
    const xmas = (await lead.rota.get({ month: '2026-12' }))!.shifts.find((s) => s.startUtc === '2026-12-25T16:00:00.000Z')!;
    expect(xmas.explanation).toContain('Maria Lopez: public holiday (Christmas Day).');
    expect(xmas.flags).toContain('QUIET_HOURS_RELAXED');
  });

  test('no rota yet → null (not an error)', async () => {
    const { lead } = await setup();
    expect(await lead.rota.get({ month: '2026-12' })).toBeNull();
  });

  test('engineers see nothing until it is published, then the full month', async () => {
    const { lead, eng } = await setup();
    await lead.rota.generate({ month: '2026-12', coverage: DEFAULT });
    expect(await eng.rota.get({ month: '2026-12' })).toBeNull();
    await lead.rota.publish({ month: '2026-12' });
    expect((await eng.rota.get({ month: '2026-12' }))!.shifts).toHaveLength(93);
  });

  test('engineers cannot generate or publish', async () => {
    const { eng } = await setup();
    await expect(eng.rota.generate({ month: '2026-12', coverage: DEFAULT })).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await expect(eng.rota.publish({ month: '2026-12' })).rejects.toMatchObject({ code: 'FORBIDDEN' });
  });

  test('another team cannot see this team\'s rota', async () => {
    const { db, lead, otherLead } = await setup();
    await lead.rota.generate({ month: '2026-12', coverage: DEFAULT });
    expect(await makeCaller(db, otherLead, { fetcher }).rota.get({ month: '2026-12' })).toBeNull();
  });
});

describe('regenerating', () => {
  test('a published rota asks for confirmation first and changes nothing', async () => {
    const { lead } = await setup();
    await lead.rota.generate({ month: '2026-12', coverage: DEFAULT });
    await lead.rota.publish({ month: '2026-12' });
    const before = (await lead.rota.get({ month: '2026-12' }))!.shifts.map((s) => s.id);
    const res = await lead.rota.generate({ month: '2026-12', coverage: DEFAULT });
    expect(res).toEqual({ needsConfirm: true, pendingSwaps: 0, acceptedSwaps: 0 });
    expect((await lead.rota.get({ month: '2026-12' }))!.shifts.map((s) => s.id)).toEqual(before);
  });

  test('mid-month with confirm: shifts that already started are kept (same id, LOCKED), the rest are redone', async () => {
    const { db, leadUser, lead } = await setup();
    await lead.rota.generate({ month: '2026-12', coverage: DEFAULT });
    await lead.rota.publish({ month: '2026-12' });
    const before = (await lead.rota.get({ month: '2026-12' }))!.shifts;
    const midLead = makeCaller(db, leadUser, { now: MID_DEC, fetcher });
    await midLead.rota.generate({ month: '2026-12', coverage: DEFAULT, confirm: true });
    const after = (await midLead.rota.get({ month: '2026-12' }))!;
    expect(after.rota.status).toBe('published');
    const past = after.shifts.filter((s) => s.startUtc < MID_DEC.toISOString());
    const future = after.shifts.filter((s) => s.startUtc >= MID_DEC.toISOString());
    expect(past).toHaveLength(42); // 14 days × 3
    for (const s of past) {
      expect(s.flags).toContain('LOCKED');
      expect(before.map((b) => b.id)).toContain(s.id);
    }
    expect(future.every((s) => !before.map((b) => b.id).includes(s.id))).toBe(true);
  });

  test('coverage cannot change once the month has started', async () => {
    const { db, leadUser, lead } = await setup();
    await lead.rota.generate({ month: '2026-12', coverage: DEFAULT });
    const mid = makeCaller(db, leadUser, { now: MID_DEC, fetcher });
    await expect(mid.rota.generate({ month: '2026-12', coverage: { blockHours: 12, headcount: 1 }, confirm: true }))
      .rejects.toMatchObject({ code: 'BAD_REQUEST' });
  });

  test('carry-over: December uses November\'s result', async () => {
    const { db, lead } = await setup();
    await lead.rota.generate({ month: '2026-11', coverage: DEFAULT });
    await lead.rota.generate({ month: '2026-12', coverage: DEFAULT });
    const snapshot = await db.query.rotas.findFirst({ where: (r, { eq }) => eq(r.month, '2026-12') });
    expect(Object.keys(snapshot!.inputSnapshot!.carryOver).length).toBeGreaterThan(0);
  });
});

describe('rota.dashboard', () => {
  test('no rota → status none', async () => {
    const { lead } = await setup();
    expect((await lead.rota.dashboard({ month: '2026-12' })).status).toBe('none');
  });

  test('after generating: coverage, warnings, holiday gaps', async () => {
    const { lead } = await setup();
    await lead.rota.generate({ month: '2026-12', coverage: DEFAULT });
    const d = await lead.rota.dashboard({ month: '2026-12' });
    expect(d).toMatchObject({ status: 'draft', filledPct: 100, gaps: 0, relaxed: 1, pendingSwaps: 0, teamChangedSinceGeneration: false });
    expect(d.findings.length).toBeGreaterThan(0);
    expect(d.holidayWarnings.map((h) => h.countryCode).sort()).toEqual(['AE', 'DE', 'IN', 'SA']); // fake internet only has GB + US
  });

  test('editing a member afterwards raises "team changed"', async () => {
    const { db, lead } = await setup();
    await lead.rota.generate({ month: '2026-12', coverage: DEFAULT });
    await Bun.sleep(5);
    const [m] = await db.select().from(members).limit(1);
    await lead.members.update({ id: m!.id, timezone: 'Asia/Dubai' });
    expect((await lead.rota.dashboard({ month: '2026-12' })).teamChangedSinceGeneration).toBe(true);
  });
});
