import { and, asc, eq } from 'drizzle-orm';
import { DateTime } from 'luxon';
import type { DbOrTx } from '../db/client';
import { members, rotas, shifts, type MemberRow, type RotaRow, type ShiftRow } from '../db/schema';
import type { Fetcher } from '../holidays/fetcher';
import { ensureHolidays, holidaysFor } from '../holidays/service';
import { carryOverFrom } from './carryOver';
import type { SwapState } from './swap';
import type { Assignment, Coverage, EngineInput, LockedAssignment, MemberInput } from './types';

// The one bridge between the database and the pure engine: read rows, shape
// them into engine input; and turn shift rows back into engine assignments.
// Nothing else in the API builds engine input by hand.

export const toMemberInput = (m: MemberRow): MemberInput => ({
  id: m.id, name: m.name, countryCode: m.countryCode, timezone: m.timezone, active: m.active,
});

export const toAssignment = (s: ShiftRow): Assignment => ({
  startUtc: s.startUtc, endUtc: s.endUtc, dayIndex: s.dayIndex, blockIndex: s.blockIndex, seat: s.seat,
  memberId: s.memberId, points: s.points, flags: s.flags, reason: s.reason,
});

export async function teamMembers(db: DbOrTx, teamId: string): Promise<MemberRow[]> {
  return db.select().from(members).where(eq(members.teamId, teamId)).orderBy(asc(members.name));
}

/** Years whose holidays can touch this month (December also needs 1 Jan; January needs 31 Dec). */
function yearsFor(month: string): number[] {
  const first = DateTime.fromISO(`${month}-01`);
  return [...new Set([first.minus({ days: 1 }).year, first.year, first.endOf('month').plus({ days: 1 }).year])];
}

export async function loadEngineInput(
  db: DbOrTx,
  teamId: string,
  month: string,
  coverage: Coverage,
  now: Date,
  fetcher?: Fetcher,
): Promise<EngineInput> {
  const rows = await teamMembers(db, teamId);
  const countries = [...new Set(rows.map((m) => m.countryCode))];
  for (const year of yearsFor(month)) await ensureHolidays(db, countries, year, { fetcher, now });

  const prevMonth = DateTime.fromISO(`${month}-01`).minus({ months: 1 }).toFormat('yyyy-MM');
  const [prev] = await db.select().from(rotas).where(and(eq(rotas.teamId, teamId), eq(rotas.month, prevMonth)));
  const [current] = await db.select().from(rotas).where(and(eq(rotas.teamId, teamId), eq(rotas.month, month)));

  const nowIso = now.toISOString();
  const locked: LockedAssignment[] = current
    ? (await db.select().from(shifts).where(eq(shifts.rotaId, current.id)))
        .filter((s) => s.startUtc < nowIso)
        .map((s) => ({ ...toAssignment(s) }))
    : [];

  return {
    month,
    coverage,
    members: rows.map(toMemberInput),
    holidays: await holidaysFor(db, teamId, countries, month),
    carryOver: prev?.metrics ? carryOverFrom(prev.metrics.metrics) : {},
    locked,
  };
}

/** Everything previewSwap needs, read fresh from the database (also used at acceptance time). */
export async function loadSwapState(db: DbOrTx, rota: RotaRow, now: Date): Promise<SwapState> {
  const rows = await teamMembers(db, rota.teamId);
  const countries = [...new Set(rows.map((m) => m.countryCode))];
  const shiftRows = await db.select().from(shifts).where(eq(shifts.rotaId, rota.id));
  return {
    month: rota.month,
    coverage: { blockHours: rota.blockHours as Coverage['blockHours'], headcount: rota.headcount as Coverage['headcount'] },
    members: rows.map(toMemberInput),
    holidays: await holidaysFor(db, rota.teamId, countries, rota.month),
    carryOver: rota.inputSnapshot?.carryOver ?? {},
    assignments: shiftRows.map((s) => ({ ...toAssignment(s), id: s.id })),
    nowUtc: now.toISOString(),
  };
}
