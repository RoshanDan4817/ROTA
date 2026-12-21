import { eq } from 'drizzle-orm';
import { fetchClerkEmail, sendClerkInvitation, verifyBearer } from '../auth/verify';
import { provisionUser } from '../auth/provision';
import type { Db } from '../db/client';
import type { Fetcher } from '../holidays/fetcher';
import { users, type UserRow } from '../db/schema';

// The "context" every tRPC procedure receives: the database, the signed-in
// user (or null), a clock (tests freeze it) and, in tests, a fake internet
// and a fake invitation sender.
export type Ctx = {
  db: Db;
  user: UserRow | null;
  now: () => Date;
  fetcher?: Fetcher;
  invite?: (email: string, redirectUrl: string) => Promise<void>;
};

/** How we check tokens and look up emails — swapped for fakes in tests. */
export interface AuthDeps {
  verifyBearer(authHeader: string | undefined): Promise<{ clerkUserId: string } | null>;
  fetchEmail(clerkUserId: string): Promise<{ email: string; verified: boolean }>;
}
const clerkAuth: AuthDeps = { verifyBearer, fetchEmail: fetchClerkEmail };

export async function createContext(db: Db, authHeader: string | undefined, auth: AuthDeps = clerkAuth): Promise<Ctx> {
  const base = { db, now: () => new Date(), invite: sendClerkInvitation };
  try {
    const verified = await auth.verifyBearer(authHeader);
    if (!verified) return { ...base, user: null };
    const [known] = await db.select().from(users).where(eq(users.clerkUserId, verified.clerkUserId));
    if (known) return { ...base, user: known };
    const { email, verified: emailVerified } = await auth.fetchEmail(verified.clerkUserId);
    return { ...base, user: await provisionUser(db, { clerkUserId: verified.clerkUserId, email, verified: emailVerified }) };
  } catch (err) {
    // Misconfiguration (e.g. missing Clerk key) or an unverified email: treat as signed out, but say why in the logs.
    console.error('[auth]', (err as Error).message);
    return { ...base, user: null };
  }
}
