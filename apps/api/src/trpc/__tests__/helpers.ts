import type { Db } from '../../db/client';
import type { UserRow } from '../../db/schema';
import { appRouter } from '../router';

export { freshDb } from '../../db/testing';

export const TEST_NOW = new Date('2026-11-30T00:00:00Z');

/** Call procedures directly (no HTTP), as `user` (null = signed out). */
export function makeCaller(db: Db, user: UserRow | null, now: Date = TEST_NOW) {
  return appRouter.createCaller({ db, user, now: () => now });
}
