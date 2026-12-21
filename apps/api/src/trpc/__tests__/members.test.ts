import { describe, expect, test } from 'bun:test';
import { eq } from 'drizzle-orm';
import { members } from '../../db/schema';
import { fakeFetch, freshDb, makeCaller, setupTeams } from './helpers';

const newMember = { name: 'Priya Nair', email: 'Priya@Corp.com', countryCode: 'IN', timezone: 'Asia/Kolkata' };

describe('team', () => {
  test('team.get returns name and member count', async () => {
    const db = await freshDb();
    const { lead } = await setupTeams(db);
    expect(await makeCaller(db, lead).team.get()).toMatchObject({ name: 'My team', memberCount: 8 });
  });

  test('lead can rename the team; engineer cannot', async () => {
    const db = await freshDb();
    const { lead, engineer } = await setupTeams(db);
    await makeCaller(db, lead).team.rename({ name: 'Platform support' });
    expect((await makeCaller(db, engineer).team.get()).name).toBe('Platform support');
    await expect(makeCaller(db, engineer).team.rename({ name: 'x' })).rejects.toMatchObject({ code: 'FORBIDDEN' });
  });

  test('resetSample puts back exactly the 8 sample members', async () => {
    const db = await freshDb();
    const { lead } = await setupTeams(db);
    const caller = makeCaller(db, lead);
    await caller.members.create(newMember);
    await caller.team.resetSample();
    const list = await caller.members.list();
    expect(list).toHaveLength(8);
    expect(list.map((m) => m.name)).not.toContain('Priya Nair');
  });
});

describe('members', () => {
  test('lead adds a member; email is stored lowercase', async () => {
    const db = await freshDb();
    const { lead } = await setupTeams(db);
    const created = await makeCaller(db, lead).members.create(newMember);
    expect(created.email).toBe('priya@corp.com');
    expect((await makeCaller(db, lead).members.list()).map((m) => m.name)).toContain('Priya Nair');
  });

  test('an email already on any team is refused with a clear message', async () => {
    const db = await freshDb();
    const { lead, otherLead } = await setupTeams(db);
    await makeCaller(db, lead).members.create(newMember);
    await expect(makeCaller(db, otherLead).members.create(newMember)).rejects.toMatchObject({
      code: 'CONFLICT', message: 'This email already belongs to a team member.',
    });
  });

  test('invalid input is rejected before anything runs', async () => {
    const db = await freshDb();
    const { lead } = await setupTeams(db);
    await expect(makeCaller(db, lead).members.create({ ...newMember, timezone: 'Mars/Base' })).rejects.toMatchObject({ code: 'BAD_REQUEST' });
  });

  test('engineers cannot add members', async () => {
    const db = await freshDb();
    const { engineer } = await setupTeams(db);
    await expect(makeCaller(db, engineer).members.create(newMember)).rejects.toMatchObject({ code: 'FORBIDDEN' });
  });

  test('engineers see teammates without email addresses', async () => {
    const db = await freshDb();
    const { engineer } = await setupTeams(db);
    const list = await makeCaller(db, engineer).members.list();
    expect(list).toHaveLength(8);
    for (const m of list) expect('email' in m).toBe(false);
  });

  test('a lead cannot touch another team\'s member (looks like it does not exist)', async () => {
    const db = await freshDb();
    const { lead, otherLead } = await setupTeams(db);
    const [theirs] = await db.select().from(members).where(eq(members.teamId, otherLead.teamId!));
    await expect(makeCaller(db, lead).members.update({ id: theirs!.id, name: 'Hacked' })).rejects.toMatchObject({ code: 'NOT_FOUND' });
    await expect(makeCaller(db, lead).members.setActive({ id: theirs!.id, active: false })).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });

  test('update and deactivate', async () => {
    const db = await freshDb();
    const { lead } = await setupTeams(db);
    const caller = makeCaller(db, lead);
    const m = await caller.members.create(newMember);
    const updated = await caller.members.update({ id: m.id, timezone: 'Asia/Dubai', countryCode: 'AE' });
    expect(updated).toMatchObject({ timezone: 'Asia/Dubai', countryCode: 'AE' });
    expect((await caller.members.setActive({ id: m.id, active: false })).active).toBe(false);
  });

  test('a signed-up member\'s email cannot be changed (it is their login link)', async () => {
    const db = await freshDb();
    const { lead, engineer } = await setupTeams(db);
    const [maria] = await db.select().from(members).where(eq(members.userId, engineer.id));
    await expect(makeCaller(db, lead).members.update({ id: maria!.id, email: 'new@corp.com' })).rejects.toMatchObject({ code: 'BAD_REQUEST' });
  });
});

describe('holidays', () => {
  const fetcher = fakeFetch({
    'PublicHolidays/2026/GB': () => new Response(JSON.stringify([
      { date: '2026-12-25', name: 'Christmas Day', global: true, counties: null, types: ['Public'] },
      { date: '2026-12-28', name: 'Boxing Day', global: true, counties: null, types: ['Public'] },
    ])),
  });

  test('status lists every team country with its source; unreachable ones show none', async () => {
    const db = await freshDb();
    const { lead } = await setupTeams(db);
    const status = await makeCaller(db, lead, { fetcher }).holidays.status({ year: 2026 });
    expect(status.map((s) => s.countryCode).sort()).toEqual(['AE', 'DE', 'GB', 'IN', 'SA', 'US']);
    expect(status.find((s) => s.countryCode === 'GB')).toMatchObject({ source: 'nager', count: 2, manualCount: 0 });
    expect(status.find((s) => s.countryCode === 'IN')!.source).toBe('none'); // fake internet has no Google feed
  });

  test('lead adds a manual holiday and removes a fetched one; list reflects both', async () => {
    const db = await freshDb();
    const { lead } = await setupTeams(db);
    const caller = makeCaller(db, lead, { fetcher });
    await caller.holidays.status({ year: 2026 });
    await caller.holidays.addManual({ countryCode: 'GB', date: '2026-12-24', name: 'Office closed' });
    const boxing = (await caller.holidays.list({ countryCode: 'GB', year: 2026 })).find((h) => h.name === 'Boxing Day')!;
    await caller.holidays.remove({ id: boxing.id });
    const names = (await caller.holidays.list({ countryCode: 'GB', year: 2026 })).map((h) => h.name);
    expect(names).toEqual(['Office closed', 'Christmas Day']);
  });

  test('another team still sees the holiday one team removed', async () => {
    const db = await freshDb();
    const { lead, otherLead } = await setupTeams(db);
    await makeCaller(db, lead, { fetcher }).holidays.status({ year: 2026 });
    const boxing = (await makeCaller(db, lead).holidays.list({ countryCode: 'GB', year: 2026 })).find((h) => h.name === 'Boxing Day')!;
    await makeCaller(db, lead).holidays.remove({ id: boxing.id });
    const theirs = (await makeCaller(db, otherLead).holidays.list({ countryCode: 'GB', year: 2026 })).map((h) => h.name);
    expect(theirs).toContain('Boxing Day');
  });

  test('engineers can read holidays but not change them', async () => {
    const db = await freshDb();
    const { engineer } = await setupTeams(db);
    expect(await makeCaller(db, engineer).holidays.list({ countryCode: 'GB', year: 2026 })).toEqual([]);
    await expect(makeCaller(db, engineer).holidays.addManual({ countryCode: 'GB', date: '2026-12-24', name: 'x' }))
      .rejects.toMatchObject({ code: 'FORBIDDEN' });
  });
});
