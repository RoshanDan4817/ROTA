import { describe, expect, test } from 'bun:test';
import { createDb } from '../client';
import { migrateDb } from '../migrate';
import { members, rotas, teams } from '../schema';

async function freshDb() {
  const db = createDb(':memory:');
  await migrateDb(db);
  return db;
}

describe('database schema', () => {
  test('migrations create all 8 tables', async () => {
    const db = await freshDb();
    const rows = await db.$client.execute(
      "select name from sqlite_master where type = 'table' and name not like 'sqlite_%' and name not like '__drizzle%' order by name",
    );
    expect(rows.rows.map((r) => r.name)).toEqual([
      'holiday_fetches', 'holidays', 'members', 'rotas', 'shifts', 'swap_requests', 'teams', 'users',
    ]);
  });

  test('a member email can belong to only one team, across all teams', async () => {
    const db = await freshDb();
    await db.insert(teams).values([{ id: 'tA', name: 'A' }, { id: 'tB', name: 'B' }]);
    const asha = { name: 'Asha', email: 'asha@x.com', countryCode: 'IN', timezone: 'Asia/Kolkata' };
    await db.insert(members).values({ id: 'm1', teamId: 'tA', ...asha });
    await expect(Promise.resolve(db.insert(members).values({ id: 'm2', teamId: 'tB', ...asha }))).rejects.toThrow();
  });

  test('one rota per team per month', async () => {
    const db = await freshDb();
    await db.insert(teams).values({ id: 'tA', name: 'A' });
    const rota = { teamId: 'tA', month: '2026-12', blockHours: 8, headcount: 1, status: 'draft' as const, algorithmVersion: 'greedy-v1' };
    await db.insert(rotas).values({ id: 'r1', ...rota });
    await expect(Promise.resolve(db.insert(rotas).values({ id: 'r2', ...rota }))).rejects.toThrow();
  });

  test('new members are active, with created/updated timestamps', async () => {
    const db = await freshDb();
    await db.insert(teams).values({ id: 'tA', name: 'A' });
    await db.insert(members).values({ id: 'm1', teamId: 'tA', name: 'Asha', email: 'a@x.com', countryCode: 'IN', timezone: 'Asia/Kolkata' });
    const [m] = await db.select().from(members);
    expect(m!.active).toBe(true);
    expect(m!.createdAt).toMatch(/^\d{4}-\d\d-\d\dT/);
    expect(m!.updatedAt).toMatch(/^\d{4}-\d\d-\d\dT/);
  });

  test('deleting a team deletes its members (foreign keys are on)', async () => {
    const db = await freshDb();
    await db.insert(teams).values({ id: 'tA', name: 'A' });
    await db.insert(members).values({ id: 'm1', teamId: 'tA', name: 'Asha', email: 'a@x.com', countryCode: 'IN', timezone: 'Asia/Kolkata' });
    await db.delete(teams);
    expect(await db.select().from(members)).toHaveLength(0);
  });
});
