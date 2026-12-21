import type { ShiftFlag } from '@rota/shared';
import type { Assignment, EngineInput, Exclusion, MemberInput, ScoreLine, Slot } from './types';
import { buildEligibilityCtx, hardExclusion, quietExclusion } from './eligibility';
import { slotPoints } from './points';
import { buildSlots } from './slots';

// The rota algorithm ("greedy"): walk through the month slot by slot, in
// time order, and give each slot to the eligible person with the lowest
// load so far. Every decision records why, so the UI can explain it.
//
// For each slot:
//   1. Already started (locked)? Keep it as is.
//   2. Who passes every rule (hard rules + quiet hours)?
//   3. Nobody? Allow quiet hours for people who pass the hard rules → flag QUIET_HOURS_RELAXED.
//   4. Still nobody? Leave it empty → flag COVERAGE_GAP.
//   5. Otherwise pick the lowest total = running points + carry-over + this slot's points.
//      Ties go to whoever comes first in a member order that rotates each month.

const EPSILON = 1e-9;

/** Members sorted by id, rotated by month so ties don't favour the same person every month. */
function tieBreakOrder(members: MemberInput[], month: string): string[] {
  const ids = members.map((m) => m.id).sort();
  if (ids.length === 0) return ids;
  const [year, mon] = month.split('-').map(Number) as [number, number];
  const shift = (year * 12 + mon) % ids.length;
  return [...ids.slice(shift), ...ids.slice(0, shift)];
}

export function assign(input: EngineInput): Assignment[] {
  const { month, coverage, members, holidays, carryOver, locked } = input;
  const order = tieBreakOrder(members, month);
  const rank = new Map(order.map((id, i) => [id, i]));
  const running = new Map<string, number>(members.map((m) => [m.id, 0]));
  const assignedByMember = new Map<string, Slot[]>(members.map((m) => [m.id, []]));
  const ctx = buildEligibilityCtx(holidays, assignedByMember);
  const lockedByKey = new Map(locked.map((l) => [`${l.startUtc}|${l.seat}`, l]));
  const membersById = new Map(members.map((m) => [m.id, m]));

  const take = (memberId: string, slot: Slot, points: number) => {
    running.set(memberId, (running.get(memberId) ?? 0) + points);
    assignedByMember.get(memberId)?.push(slot);
  };

  const result: Assignment[] = [];

  for (const slot of buildSlots(month, coverage)) {
    // 1. Locked: keep, and count its load.
    const kept = lockedByKey.get(`${slot.startUtc}|${slot.seat}`);
    if (kept) {
      const member = kept.memberId ? membersById.get(kept.memberId) : undefined;
      const relaxed = kept.flags.includes('QUIET_HOURS_RELAXED');
      const points = member ? slotPoints(member, slot, coverage.blockHours, relaxed).points : 0;
      if (member) take(member.id, slot, points);
      const flags: ShiftFlag[] = kept.flags.includes('LOCKED') ? kept.flags : [...kept.flags, 'LOCKED'];
      result.push({ ...slot, memberId: kept.memberId, points, flags, reason: { ...kept.reason, locked: true } });
      continue;
    }

    // 2. Check every rule for every member.
    const excluded: Exclusion[] = [];
    const passesAll: MemberInput[] = [];
    const passesHard: MemberInput[] = [];
    for (const m of members) {
      const hard = hardExclusion(m, slot, ctx);
      if (hard) {
        excluded.push(hard);
        continue;
      }
      passesHard.push(m);
      const quiet = quietExclusion(m, slot);
      if (quiet) excluded.push(quiet);
      else passesAll.push(m);
    }

    // 3. Relax quiet hours only if nobody passes everything.
    const relaxed = passesAll.length === 0 && passesHard.length > 0;
    const pool = relaxed ? passesHard : passesAll;

    // 4. Nobody at all → visible gap.
    if (pool.length === 0) {
      result.push({ ...slot, memberId: null, points: 0, flags: ['COVERAGE_GAP'], reason: { excluded } });
      continue;
    }

    // 5. Score and pick the lowest total; ties by rotated order.
    const scored: ScoreLine[] = pool.map((m) => {
      const r = running.get(m.id) ?? 0;
      const c = carryOver[m.id] ?? 0;
      const p = slotPoints(m, slot, coverage.blockHours, relaxed).points;
      return { memberId: m.id, running: r, carryOver: c, slotPoints: p, total: r + c + p };
    });
    scored.sort((a, b) =>
      Math.abs(a.total - b.total) < EPSILON ? rank.get(a.memberId)! - rank.get(b.memberId)! : a.total - b.total,
    );
    const chosen = scored[0]!;
    const runnerUp = scored[1];

    take(chosen.memberId, slot, chosen.slotPoints);
    result.push({
      ...slot,
      memberId: chosen.memberId,
      points: chosen.slotPoints,
      flags: relaxed ? ['QUIET_HOURS_RELAXED'] : [],
      reason: {
        chosen,
        runnerUp,
        // When relaxed, the winner's own quiet-hours entry is no longer a reason they were excluded.
        excluded: excluded.filter((e) => e.memberId !== chosen.memberId),
      },
    });
  }
  return result;
}
