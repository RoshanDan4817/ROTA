import { migrate } from 'drizzle-orm/libsql/migrator';
import { join } from 'node:path';
import type { Db } from './client';

// Apply any migrations in apps/api/drizzle/ that haven't run yet.
// Safe to call on every start: already-applied migrations are skipped.
export async function migrateDb(db: Db): Promise<void> {
  await db.$client.execute('PRAGMA foreign_keys = ON'); // SQLite has them off by default
  await migrate(db, { migrationsFolder: join(import.meta.dir, '../../drizzle') });
}
