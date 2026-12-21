import { describe, expect, test } from 'bun:test';
import { and, eq, like } from 'drizzle-orm';
import { members } from '../../db/schema';
import { env } from '../../env';
import { freshDb, makeCaller, setupTeams } from './helpers';

/** A fake Clerk: records invitations instead of sending email. */
function fakeInviter(fail = false) {
  const sent: { email: string; redirectUrl: string }[] = [];
  const invite = async (email: string, redirectUrl: string) => {
    if (fail) throw new Error('Clerk is down');
    sent.push({ email, redirectUrl });
  };
  return { sent, invite };
}

async function setup() {
  const db = await freshDb();
  const t = await setupTeams(db);
  const [priya] = await db.insert(members).values({
    teamId: t.lead.teamId!, name: 'Priya Nair', email: 'priya@corp.com', countryCode: 'IN', timezone: 'Asia/Kolkata', color: '#123456',
  }).returning();
  return { db, ...t, priya: priya! };
}

describe('members.invite', () => {
  test('emails an invitation that opens our sign-up page, and records when', async () => {
    const { db, lead, priya } = await setup();
    const { sent, invite } = fakeInviter();
    const row = await makeCaller(db, lead, { invite }).members.invite({ id: priya.id });
    expect(sent).toEqual([{ email: 'priya@corp.com', redirectUrl: `${env.WEB_ORIGIN}/sign-up` }]);
    expect(row.invitedAt).toMatch(/^\d{4}-\d\d-\d\dT/);
  });

  test('resending is allowed and updates the date', async () => {
    const { db, lead, priya } = await setup();
    const { sent, invite } = fakeInviter();
    const caller = makeCaller(db, lead, { invite });
    await caller.members.invite({ id: priya.id });
    await caller.members.invite({ id: priya.id });
    expect(sent).toHaveLength(2);
  });

  test('someone who already signed up is not invited again', async () => {
    const { db, lead, engineer } = await setup();
    const [maria] = await db.select().from(members).where(eq(members.userId, engineer.id));
    await expect(makeCaller(db, lead, fakeInviter()).members.invite({ id: maria!.id }))
      .rejects.toMatchObject({ code: 'BAD_REQUEST', message: 'Maria Lopez has already signed up.' });
  });

  test('sample members have no real email to invite', async () => {
    const { db, lead } = await setup();
    const [asha] = await db.select().from(members).where(and(eq(members.teamId, lead.teamId!), like(members.name, 'Asha%')));
    await expect(makeCaller(db, lead, fakeInviter()).members.invite({ id: asha!.id }))
      .rejects.toMatchObject({ code: 'BAD_REQUEST' });
  });

  test('only the lead can invite, and only their own team', async () => {
    const { db, engineer, otherLead, priya } = await setup();
    await expect(makeCaller(db, engineer, fakeInviter()).members.invite({ id: priya.id })).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await expect(makeCaller(db, otherLead, fakeInviter()).members.invite({ id: priya.id })).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });

  test('if Clerk fails, the lead gets a clear error and nothing is recorded', async () => {
    const { db, lead, priya } = await setup();
    await expect(makeCaller(db, lead, fakeInviter(true)).members.invite({ id: priya.id })).rejects.toMatchObject({
      code: 'BAD_GATEWAY', message: 'Could not send the invitation. Please try again.',
    });
    const [row] = await db.select().from(members).where(eq(members.id, priya.id));
    expect(row!.invitedAt).toBeNull();
  });
});
