import { createDb, type Db } from './client';
import { migrateDb } from './migrate';

/** A fresh, migrated in-memory database for tests. */
export async function freshDb(): Promise<Db> {
  const db = createDb(':memory:');
  await migrateDb(db);
  return db;
}
