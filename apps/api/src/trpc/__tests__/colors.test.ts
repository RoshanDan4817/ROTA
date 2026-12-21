import { describe, expect, test } from 'bun:test';
import { PALETTE } from '@rota/shared';
import { eq } from 'drizzle-orm';
import { backfillColors } from '../../db/migrate';
import { members, teams } from '../../db/schema';
import { fakeFetch, freshDb, makeCaller, setupTeams } from './helpers';

const priya = { name: 'Priya Nair', email: 'priya@corp.com', countryCode: 'IN', timezone: 'Asia/Kolkata' };

describe('member colours', () => {
  test('the sample team gets 8 different palette colours', async () => {
    const db = await freshDb();
    const { lead } = await setupTeams(db);
    const list = await makeCaller(db, lead).members.list();
    const colors = list.map((m) => m.color);
    expect(new Set(colors).size).toBe(8);
    for (const c of colors) expect(PALETTE).toContain(c!);
  });

  test('a new member automatically gets an unused colour', async () => {
    const db = await freshDb();
    const { lead } = await setupTeams(db);
    const caller = makeCaller(db, lead);
    const before = (await caller.members.list()).map((m) => m.color);
    const created = await caller.members.create(priya);
    expect(created.color).toBeTruthy();
    expect(before).not.toContain(created.color);
  });

  test('choosing a colour a teammate already has is refused, naming them', async () => {
    const db = await freshDb();
    const { lead } = await setupTeams(db);
    const caller = makeCaller(db, lead);
    const omar = (await caller.members.list()).find((m) => m.name === 'Omar Haddad')!;
    await expect(caller.members.create({ ...priya, color: omar.color!.toUpperCase() })).rejects.toMatchObject({
      code: 'CONFLICT', message: 'Omar Haddad already uses this colour.',
    });
    const asha = (await caller.members.list()).find((m) => m.name === 'Asha Kulkarni')!;
    await expect(caller.members.update({ id: asha.id, color: omar.color! })).rejects.toMatchObject({ code: 'CONFLICT' });
  });

  test('keeping your own colour on edit is fine; a free custom colour is saved', async () => {
    const db = await freshDb();
    const { lead } = await setupTeams(db);
    const caller = makeCaller(db, lead);
    const asha = (await caller.members.list()).find((m) => m.name === 'Asha Kulkarni')!;
    expect((await caller.members.update({ id: asha.id, color: asha.color!, name: 'Asha K' })).color).toBe(asha.color);
    expect((await caller.members.update({ id: asha.id, color: '#123456' })).color).toBe('#123456');
  });

  test('another team may use the same colour', async () => {
    const db = await freshDb();
    const { lead, otherLead } = await setupTeams(db);
    const mine = (await makeCaller(db, lead).members.list())[0]!.color!;
    const theirs = (await makeCaller(db, otherLead).members.list()).map((m) => m.color);
    expect(theirs).toContain(mine);
  });

  test('engineers see colours; the rota carries them for the grid', async () => {
    const db = await freshDb();
    const { lead, engineer } = await setupTeams(db);
    expect((await makeCaller(db, engineer).members.list()).every((m) => !!m.color)).toBe(true);
    const leadCaller = makeCaller(db, lead, { fetcher: fakeFetch({}) });
    await leadCaller.rota.generate({ month: '2026-12', coverage: { blockHours: 8, headcount: 1 } });
    const data = (await leadCaller.rota.get({ month: '2026-12' }))!;
    expect(data.members.every((m) => /^#[0-9a-f]{6}$/.test(m.color))).toBe(true);
  });

  test('back-fill gives existing colourless members distinct colours, per team', async () => {
    const db = await freshDb();
    await db.insert(teams).values({ id: 't1', name: 'T' });
    await db.insert(members).values(['a', 'b', 'c'].map((x) => ({ teamId: 't1', name: x, email: `${x}@x.com`, countryCode: 'IN', timezone: 'Asia/Kolkata' })));
    await db.update(members).set({ color: PALETTE[0] }).where(eq(members.name, 'a'));
    await db.update(members).set({ color: null }).where(eq(members.name, 'b'));
    await db.update(members).set({ color: null }).where(eq(members.name, 'c'));
    await backfillColors(db);
    const colors = (await db.select().from(members)).map((m) => m.color);
    expect(colors.every(Boolean)).toBe(true);
    expect(new Set(colors).size).toBe(3);
  });
});
