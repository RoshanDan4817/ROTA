import { createClerkClient, verifyToken } from '@clerk/backend';
import { env } from '../env';

// Clerk does sign-in on the web. Every API call carries the session token as
// `Authorization: Bearer <jwt>`. We check its signature with Clerk's keys and
// that it was issued for our web origin (authorizedParties). Nothing from the
// client is trusted beyond the user id inside a valid token.

function secretKey(): string {
  if (!env.CLERK_SECRET_KEY) throw new Error('CLERK_SECRET_KEY is not set (see apps/api/.env.example)');
  return env.CLERK_SECRET_KEY;
}

/** The Clerk user id from a valid Bearer token, or null if missing/invalid/expired. */
export async function verifyBearer(authHeader: string | undefined): Promise<{ clerkUserId: string } | null> {
  if (!authHeader?.startsWith('Bearer ')) return null;
  const key = secretKey();
  try {
    const payload = await verifyToken(authHeader.slice('Bearer '.length), {
      secretKey: key,
      authorizedParties: [env.WEB_ORIGIN],
    });
    return payload.sub ? { clerkUserId: payload.sub } : null;
  } catch {
    return null;
  }
}

/** Primary email + whether Clerk has verified it. Called only on a user's first API call. */
export async function fetchClerkEmail(clerkUserId: string): Promise<{ email: string; verified: boolean }> {
  const user = await createClerkClient({ secretKey: secretKey() }).users.getUser(clerkUserId);
  const primary = user.primaryEmailAddress;
  return { email: primary?.emailAddress ?? '', verified: primary?.verification?.status === 'verified' };
}

/** Ask Clerk to email an invitation; the link opens `redirectUrl` (our sign-up page) with the email filled in. */
export async function sendClerkInvitation(email: string, redirectUrl: string): Promise<void> {
  await createClerkClient({ secretKey: secretKey() }).invitations.createInvitation({
    emailAddress: email,
    redirectUrl,
    notify: true,
    ignoreExisting: true, // so "Resend" works
  });
}
