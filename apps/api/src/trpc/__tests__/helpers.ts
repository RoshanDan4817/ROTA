import { provisionUser } from '../../auth/provision';
import type { Db } from '../../db/client';
import { members, type UserRow } from '../../db/schema';
import type { Fetcher } from '../../holidays/fetcher';
import { appRouter } from '../router';

export { freshDb } from '../../db/testing';

export const TEST_NOW = new Date('2026-11-30T00:00:00Z');

/** Call procedures directly (no HTTP), as `user` (null = signed out). */
export function makeCaller(
  db: Db,
  user: UserRow | null,
  opts: { now?: Date; fetcher?: Fetcher; invite?: (email: string, redirectUrl: string) => Promise<void> } = {},
) {
  const now = opts.now ?? TEST_NOW;
  return appRouter.createCaller({ db, user, now: () => now, fetcher: opts.fetcher, invite: opts.invite });
}

/**
 * A lead with the sample team, one real engineer linked to "Maria",
 * and a second, unrelated lead (to test that teams can't see each other).
 */
export async function setupTeams(db: Db) {
  const lead = await provisionUser(db, { clerkUserId: 'u_lead', email: 'lead@corp.com', verified: true });
  const { eq, and, like } = await import('drizzle-orm');
  await db.update(members).set({ email: 'maria@corp.com' })
    .where(and(eq(members.teamId, lead.teamId!), like(members.email, 'maria.%')));
  const engineer = await provisionUser(db, { clerkUserId: 'u_maria', email: 'maria@corp.com', verified: true });
  const otherLead = await provisionUser(db, { clerkUserId: 'u_other', email: 'other@corp.com', verified: true });
  return { lead, engineer, otherLead };
}

/** Fake internet for holiday sources: answers by URL substring. */
export function fakeFetch(routes: Record<string, () => Response>): Fetcher {
  return async (url) => {
    const key = Object.keys(routes).find((k) => url.includes(k));
    return key ? routes[key]!() : new Response(null, { status: 204 });
  };
}
