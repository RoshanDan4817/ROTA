import { describe, expect, test } from 'bun:test';
import { eq } from 'drizzle-orm';
import { provisionUser } from '../../auth/provision';
import { members, teams } from '../../db/schema';
import { createContext, type AuthDeps } from '../context';
import { freshDb, makeCaller } from './helpers';

const lead = { clerkUserId: 'user_lead', email: 'lead@corp.com', verified: true };

describe('first sign-in (provisionUser)', () => {
  test('a new verified email becomes a lead with their own team and an 8-person sample team', async () => {
    const db = await freshDb();
    const user = await provisionUser(db, lead);
    expect(user.role).toBe('lead');
    expect(user.teamId).toBeTruthy();
    const [team] = await db.select().from(teams).where(eq(teams.id, user.teamId!));
    expect(team!.leadUserId).toBe(user.id);
    const team8 = await db.select().from(members).where(eq(members.teamId, user.teamId!));
    expect(team8).toHaveLength(8);
    expect(team8.every((m) => m.email.endsWith('@example.invalid'))).toBe(true);
  });

  test('signing in again returns the same user and does not re-seed', async () => {
    const db = await freshDb();
    const a = await provisionUser(db, lead);
    const b = await provisionUser(db, lead);
    expect(b.id).toBe(a.id);
    expect(await db.select().from(members)).toHaveLength(8);
  });

  test('two leads get separate sandboxes (sample emails never collide)', async () => {
    const db = await freshDb();
    await provisionUser(db, lead);
    await provisionUser(db, { clerkUserId: 'user_2', email: 'other@corp.com', verified: true });
    expect(await db.select().from(members)).toHaveLength(16);
  });

  test('an email the lead added to the team becomes that team\'s engineer (case-insensitive)', async () => {
    const db = await freshDb();
    const l = await provisionUser(db, lead);
    await db.insert(members).values({ teamId: l.teamId!, name: 'Real Person', email: 'real@corp.com', countryCode: 'IN', timezone: 'Asia/Kolkata' });
    const eng = await provisionUser(db, { clerkUserId: 'user_eng', email: 'Real@Corp.com', verified: true });
    expect(eng.role).toBe('engineer');
    expect(eng.teamId).toBe(l.teamId);
    const [m] = await db.select().from(members).where(eq(members.email, 'real@corp.com'));
    expect(m!.userId).toBe(eng.id);
  });

  test('an unverified email is refused', async () => {
    const db = await freshDb();
    await expect(provisionUser(db, { ...lead, verified: false })).rejects.toMatchObject({ code: 'FORBIDDEN' });
  });
});

describe('createContext (who is calling?)', () => {
  const fakeAuth = (valid: boolean): AuthDeps => ({
    verifyBearer: async (h) => (valid && h === 'Bearer good' ? { clerkUserId: 'user_lead' } : null),
    fetchEmail: async () => ({ email: 'lead@corp.com', verified: true }),
  });

  test('valid token → user provisioned and attached', async () => {
    const db = await freshDb();
    const ctx = await createContext(db, 'Bearer good', fakeAuth(true));
    expect(ctx.user?.role).toBe('lead');
  });

  test('missing or bad token → signed out', async () => {
    const db = await freshDb();
    expect((await createContext(db, undefined, fakeAuth(true))).user).toBeNull();
    expect((await createContext(db, 'Bearer bad', fakeAuth(true))).user).toBeNull();
  });
});

describe('me.get', () => {
  test('signed out → UNAUTHORIZED', async () => {
    const db = await freshDb();
    await expect(makeCaller(db, null).me.get()).rejects.toMatchObject({ code: 'UNAUTHORIZED' });
  });

  test('lead sees role and team, no member row', async () => {
    const db = await freshDb();
    const user = await provisionUser(db, lead);
    const me = await makeCaller(db, user).me.get();
    expect(me.user).toEqual({ id: user.id, email: 'lead@corp.com', role: 'lead' });
    expect(me.team.name).toBe('My team');
    expect(me.member).toBeNull();
  });

  test('engineer sees their member row', async () => {
    const db = await freshDb();
    const l = await provisionUser(db, lead);
    await db.insert(members).values({ teamId: l.teamId!, name: 'Real Person', email: 'real@corp.com', countryCode: 'IN', timezone: 'Asia/Kolkata' });
    const eng = await provisionUser(db, { clerkUserId: 'user_eng', email: 'real@corp.com', verified: true });
    const me = await makeCaller(db, eng).me.get();
    expect(me.user.role).toBe('engineer');
    expect(me.member?.name).toBe('Real Person');
  });
});
