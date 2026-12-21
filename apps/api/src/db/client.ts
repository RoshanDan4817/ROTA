import { createClient } from '@libsql/client';
import { drizzle } from 'drizzle-orm/libsql';
import * as schema from './schema';

// One client for both cases:
//   local dev / tests → 'file:local.db' or ':memory:' (a SQLite file, no server)
//   production        → 'libsql://<db>.turso.io' + auth token (hosted Turso)
export function createDb(url: string, authToken?: string) {
  return drizzle(createClient({ url, authToken }), { schema });
}

export type Db = ReturnType<typeof createDb>;
/** A transaction handle — same query API as Db. */
export type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];
export type DbOrTx = Db | Tx;
