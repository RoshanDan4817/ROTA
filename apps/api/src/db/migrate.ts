import { pickColor } from '@rota/shared';
import { eq, isNull } from 'drizzle-orm';
import { migrate } from 'drizzle-orm/libsql/migrator';
import { join } from 'node:path';
import type { Db } from './client';
import { members } from './schema';

// Apply any migrations in apps/api/drizzle/ that haven't run yet.
// Safe to call on every start: already-applied migrations are skipped.
export async function migrateDb(db: Db): Promise<void> {
  await db.$client.execute('PRAGMA foreign_keys = ON'); // SQLite has them off by default
  await migrate(db, { migrationsFolder: join(import.meta.dir, '../../drizzle') });
  await backfillColors(db);
}

/** Give every member without a colour one that's unused in their team (rows from before colours existed). */
export async function backfillColors(db: Db): Promise<void> {
  const missing = await db.select().from(members).where(isNull(members.color));
  for (const m of missing) {
    const used = (await db.select({ c: members.color }).from(members).where(eq(members.teamId, m.teamId)))
      .map((r) => r.c)
      .filter((c): c is string => !!c);
    await db.update(members).set({ color: pickColor(used) }).where(eq(members.id, m.id));
  }
}
