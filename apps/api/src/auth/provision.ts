import { TRPCError } from '@trpc/server';
import { eq } from 'drizzle-orm';
import type { Db } from '../db/client';
import { members, teams, users, type UserRow } from '../db/schema';
import { seedSampleTeam } from '../seed/sampleTeam';

// What happens the first time someone signs in (spec §8):
//   - their verified email is on a team's member list → engineer of that team
//   - otherwise → lead of a brand-new team, pre-filled with the sample team
// Later sign-ins just return the existing user.

export async function provisionUser(
  db: Db,
  a: { clerkUserId: string; email: string; verified: boolean },
): Promise<UserRow> {
  const existing = await findUser(db, a.clerkUserId);
  if (existing) return existing;
  if (!a.verified) throw new TRPCError({ code: 'FORBIDDEN', message: 'Verify your email first.' });
  const email = a.email.trim().toLowerCase();

  try {
    return await db.transaction(async (tx) => {
      const [member] = await tx.select().from(members).where(eq(members.email, email));
      if (member) {
        const [user] = await tx
          .insert(users)
          .values({ clerkUserId: a.clerkUserId, email, role: 'engineer', teamId: member.teamId })
          .returning();
        await tx.update(members).set({ userId: user!.id }).where(eq(members.id, member.id));
        return user!;
      }
      const [team] = await tx.insert(teams).values({ name: 'My team' }).returning();
      const [user] = await tx
        .insert(users)
        .values({ clerkUserId: a.clerkUserId, email, role: 'lead', teamId: team!.id })
        .returning();
      await tx.update(teams).set({ leadUserId: user!.id }).where(eq(teams.id, team!.id));
      await seedSampleTeam(tx, team!.id);
      return user!;
    });
  } catch (err) {
    // Two first requests at once (the web batches calls): the other one won the race.
    const raced = await findUser(db, a.clerkUserId);
    if (raced) return raced;
    throw err;
  }
}

async function findUser(db: Db, clerkUserId: string): Promise<UserRow | undefined> {
  const [u] = await db.select().from(users).where(eq(users.clerkUserId, clerkUserId));
  return u;
}
