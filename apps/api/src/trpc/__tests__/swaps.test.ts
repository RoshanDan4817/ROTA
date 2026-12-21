import { describe, expect, test } from 'bun:test';
import { and, eq, like } from 'drizzle-orm';
import { provisionUser } from '../../auth/provision';
import type { Db } from '../../db/client';
import { members, shifts, swapRequests } from '../../db/schema';
import { fakeFetch, freshDb, makeCaller, setupTeams } from './helpers';

const fetcher = fakeFetch({});
const DEFAULT = { blockHours: 8, headcount: 1 } as const;

/** Link a sample member (by first name) to a real signed-in engineer account. */
async function linkEngineer(db: Db, teamId: string, first: string) {
  await db.update(members).set({ email: `${first}@corp.com` }).where(and(eq(members.teamId, teamId), like(members.email, `${first}.%`)));
  return provisionUser(db, { clerkUserId: `u_${first}`, email: `${first}@corp.com`, verified: true });
}

async function setup({ publish = true } = {}) {
  const db = await freshDb();
  const t = await setupTeams(db); // Maria is linked
  const jakeUser = await linkEngineer(db, t.lead.teamId!, 'jake');
  const emmaUser = await linkEngineer(db, t.lead.teamId!, 'emma');
  const lead = makeCaller(db, t.lead, { fetcher });
  await lead.rota.generate({ month: '2026-12', coverage: DEFAULT });
  if (publish) await lead.rota.publish({ month: '2026-12' });
  const memberId = async (first: string) =>
    (await db.select().from(members).where(and(eq(members.teamId, t.lead.teamId!), like(members.name, `${first}%`))))[0]!.id;
  const ids = { maria: await memberId('Maria'), jake: await memberId('Jake'), emma: await memberId('Emma') };
  const data = (await lead.rota.get({ month: '2026-12' }))!;
  const maria = makeCaller(db, t.engineer, { fetcher });
  const jake = makeCaller(db, jakeUser, { fetcher });
  const emma = makeCaller(db, emmaUser, { fetcher });
  /** First of Maria's shifts that every one of `to` could take. */
  const giveable = async (...to: string[]) => {
    for (const s of data.shifts.filter((x) => x.memberId === ids.maria)) {
      let ok = true;
      for (const target of to) ok &&= (await maria.swaps.preview({ shiftId: s.id, targetMemberId: target })).allowed;
      if (ok) return s;
    }
    throw new Error('no giveable shift');
  };
  return { db, t, lead, maria, jake, emma, ids, data, giveable };
}

describe('swaps', () => {
  test('happy path: Maria offers a shift, Jake accepts, the rota and loads update', async () => {
    const { db, lead, maria, jake, ids, giveable } = await setup();
    const shift = await giveable(ids.jake);
    const preview = await maria.swaps.preview({ shiftId: shift.id, targetMemberId: ids.jake });
    expect(preview.allowed).toBe(true);
    const req = await maria.swaps.create({ shiftId: shift.id, targetMemberId: ids.jake });
    expect(req.status).toBe('pending');
    await jake.swaps.respond({ id: req.id, accept: true });
    const [row] = await db.select().from(shifts).where(eq(shifts.id, shift.id));
    expect(row!.memberId).toBe(ids.jake);
    expect(row!.flags).toContain('SWAPPED');
    const after = (await lead.rota.get({ month: '2026-12' }))!;
    expect(after.shifts.find((s) => s.id === shift.id)!.explanation[0]).toBe('Swapped from Maria Lopez by agreement.');
    const jakeShifts = after.metrics.find((m) => m.memberId === ids.jake)!.shifts;
    expect(jakeShifts).toBe(after.shifts.filter((s) => s.memberId === ids.jake).length);
  });

  test('decline leaves the rota as it was', async () => {
    const { db, maria, jake, ids, giveable } = await setup();
    const shift = await giveable(ids.jake);
    const req = await maria.swaps.create({ shiftId: shift.id, targetMemberId: ids.jake });
    expect((await jake.swaps.respond({ id: req.id, accept: false })).status).toBe('declined');
    const [row] = await db.select().from(shifts).where(eq(shifts.id, shift.id));
    expect(row!.memberId).toBe(ids.maria);
  });

  test('a swap that breaks a rule cannot be sent', async () => {
    const { db, maria, t, data, ids } = await setup();
    const asha = (await db.select().from(members).where(and(eq(members.teamId, t.lead.teamId!), like(members.name, 'Asha%'))))[0]!;
    const evening = data.shifts.find((s) => s.memberId === ids.maria && s.blockIndex === 2)!;
    await expect(maria.swaps.create({ shiftId: evening.id, targetMemberId: asha.id })).rejects.toMatchObject({ code: 'BAD_REQUEST' });
  });

  test('stale: the same shift offered twice — once one is accepted, the other can no longer be', async () => {
    const { db, maria, jake, emma, ids, giveable } = await setup();
    const shift = await giveable(ids.jake, ids.emma);
    const toJake = await maria.swaps.create({ shiftId: shift.id, targetMemberId: ids.jake });
    const toEmma = await maria.swaps.create({ shiftId: shift.id, targetMemberId: ids.emma });
    await jake.swaps.respond({ id: toJake.id, accept: true });
    await expect(emma.swaps.respond({ id: toEmma.id, accept: true })).rejects.toMatchObject({ code: 'CONFLICT' });
    const [row] = await db.select().from(shifts).where(eq(shifts.id, shift.id));
    expect(row!.memberId).toBe(ids.jake);
    const [b] = await db.select().from(swapRequests).where(eq(swapRequests.id, toEmma.id));
    expect(b!.status).toBe('invalid');
  });

  test('stale: if the shift changed hands meanwhile, accept fails with a reason and nothing is applied', async () => {
    const { db, maria, jake, ids, giveable } = await setup();
    const shift = await giveable(ids.jake);
    const req = await maria.swaps.create({ shiftId: shift.id, targetMemberId: ids.jake });
    await db.update(shifts).set({ memberId: ids.emma }).where(eq(shifts.id, shift.id)); // e.g. an edit elsewhere
    await expect(jake.swaps.respond({ id: req.id, accept: true })).rejects.toMatchObject({
      code: 'CONFLICT', message: 'This swap is no longer possible: the shift has changed hands since the request was sent.',
    });
    const [row] = await db.select().from(shifts).where(eq(shifts.id, shift.id));
    expect(row!.memberId).toBe(ids.emma);
  });

  test('stale: accepting after the shift has started fails', async () => {
    const { db, maria, ids, giveable } = await setup();
    const shift = await giveable(ids.jake);
    const req = await maria.swaps.create({ shiftId: shift.id, targetMemberId: ids.jake });
    const jakeLater = makeCaller(db, (await db.query.users.findFirst({ where: (u, { eq }) => eq(u.clerkUserId, 'u_jake') }))!,
      { now: new Date(Date.parse(shift.startUtc) + 60_000), fetcher });
    await expect(jakeLater.swaps.respond({ id: req.id, accept: true })).rejects.toMatchObject({ code: 'CONFLICT' });
  });

  test('regenerating the rota cancels pending requests', async () => {
    const { db, lead, maria, ids, giveable } = await setup();
    const shift = await giveable(ids.jake);
    const req = await maria.swaps.create({ shiftId: shift.id, targetMemberId: ids.jake });
    await lead.rota.generate({ month: '2026-12', coverage: DEFAULT, confirm: true });
    const [r] = await db.select().from(swapRequests).where(eq(swapRequests.id, req.id));
    expect(r!.status).toBe('cancelled');
  });

  test('only the person asked can answer; the requester can cancel', async () => {
    const { maria, jake, emma, ids, giveable } = await setup();
    const shift = await giveable(ids.jake);
    const req = await maria.swaps.create({ shiftId: shift.id, targetMemberId: ids.jake });
    await expect(emma.swaps.respond({ id: req.id, accept: true })).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await expect(jake.swaps.cancel({ id: req.id })).rejects.toMatchObject({ code: 'FORBIDDEN' });
    expect((await maria.swaps.cancel({ id: req.id })).status).toBe('cancelled');
  });

  test('swaps need a published rota', async () => {
    const { maria, ids, data } = await setup({ publish: false });
    const shift = data.shifts.find((s) => s.memberId === ids.maria)!;
    await expect(maria.swaps.preview({ shiftId: shift.id, targetMemberId: ids.jake })).rejects.toMatchObject({ code: 'BAD_REQUEST' });
  });

  test('someone from another team cannot see or touch these shifts', async () => {
    const { db, t, ids, data } = await setup();
    const outsider = await linkEngineer(db, t.otherLead.teamId!, 'asha');
    const shift = data.shifts.find((s) => s.memberId === ids.maria)!;
    await expect(makeCaller(db, outsider, { fetcher }).swaps.preview({ shiftId: shift.id, targetMemberId: ids.jake }))
      .rejects.toMatchObject({ code: 'NOT_FOUND' });
  });

  test('list: engineers see their own requests, the lead sees all', async () => {
    const { lead, maria, jake, emma, ids, giveable } = await setup();
    const shift = await giveable(ids.jake);
    await maria.swaps.create({ shiftId: shift.id, targetMemberId: ids.jake });
    expect(await lead.swaps.list({ month: '2026-12' })).toHaveLength(1);
    expect(await jake.swaps.list({ month: '2026-12' })).toHaveLength(1);
    expect(await emma.swaps.list({ month: '2026-12' })).toHaveLength(0);
    const [item] = await maria.swaps.list({ month: '2026-12' });
    expect(item).toMatchObject({ type: 'give', status: 'pending', requester: { name: 'Maria Lopez' }, target: { name: 'Jake Turner' } });
  });

  test('a pending request whose shift has started shows as expired', async () => {
    const { db, maria, ids, giveable } = await setup();
    const shift = await giveable(ids.jake);
    await maria.swaps.create({ shiftId: shift.id, targetMemberId: ids.jake });
    const mariaLater = makeCaller(db, (await db.query.users.findFirst({ where: (u, { eq }) => eq(u.clerkUserId, 'u_maria') }))!,
      { now: new Date(Date.parse(shift.startUtc) + 60_000), fetcher });
    const [item] = await mariaLater.swaps.list({ month: '2026-12' });
    expect(item!.status).toBe('expired');
  });
});
