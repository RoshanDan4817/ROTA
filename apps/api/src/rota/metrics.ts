import type { Assignment, Coverage, Finding, MemberInput, MemberMetrics } from './types';
import { slotPoints } from './points';

const round2 = (n: number) => Math.round(n * 100) / 100;
const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
const hhmm = (h: number) => `${String(h).padStart(2, '0')}:00`; // 24 stays '24:00' for the end of a day

/** Per-member totals for the month. peerMean = mean points of the member's fairness class. */
export function computeMetrics(
  assignments: Assignment[],
  members: MemberInput[],
  classes: Record<string, string[]>,
  carryOver: Record<string, number>,
  blockHours: number,
): MemberMetrics[] {
  const metrics = new Map<string, MemberMetrics>(
    members.map((m) => [
      m.id,
      { memberId: m.id, shifts: 0, hours: 0, weekendShifts: 0, nightHours: 0, relaxedCount: 0, points: 0,
        carryOver: carryOver[m.id] ?? 0, peerMean: 0 },
    ]),
  );
  const byId = new Map(members.map((m) => [m.id, m]));

  for (const a of assignments) {
    const mm = a.memberId ? metrics.get(a.memberId) : undefined;
    const member = a.memberId ? byId.get(a.memberId) : undefined;
    if (!mm || !member) continue;
    const relaxed = a.flags.includes('QUIET_HOURS_RELAXED');
    const sp = slotPoints(member, a, blockHours, relaxed);
    mm.shifts += 1;
    mm.hours += blockHours;
    mm.weekendShifts += sp.weekend ? 1 : 0;
    mm.nightHours += sp.nightHours;
    mm.relaxedCount += relaxed ? 1 : 0;
    mm.points += a.points;
  }

  const teamMean = mean([...metrics.values()].filter((m) => byId.get(m.memberId)?.active).map((m) => m.points));
  const classOf = new Map<string, string[]>();
  for (const ids of Object.values(classes)) for (const id of ids) classOf.set(id, ids);
  for (const mm of metrics.values()) {
    mm.points = round2(mm.points);
    mm.nightHours = round2(mm.nightHours);
  }
  for (const mm of metrics.values()) {
    const peers = classOf.get(mm.memberId);
    mm.peerMean = round2(peers ? mean(peers.map((id) => metrics.get(id)!.points)) : teamMean);
  }
  return [...metrics.values()];
}

/**
 * Flag blocks that only a few people can cover and that leave those people
 * carrying clearly more than everyone else: their average points exceed
 * 1.25 × the average of the rest of the active team.
 */
export function structuralFindings(
  metrics: MemberMetrics[],
  groups: Record<number, string[]>,
  members: MemberInput[],
  coverage: Coverage,
): Finding[] {
  const active = new Set(members.filter((m) => m.active).map((m) => m.id));
  const points = new Map(metrics.map((m) => [m.memberId, m.points]));
  const totalPoints = metrics.filter((m) => active.has(m.memberId)).reduce((s, m) => s + m.points, 0);
  const findings: Finding[] = [];

  for (const [block, ids] of Object.entries(groups)) {
    const inGroup = ids.filter((id) => active.has(id));
    const rest = [...active].filter((id) => !inGroup.includes(id));
    if (inGroup.length === 0 || rest.length === 0 || totalPoints === 0) continue;
    const groupAvg = mean(inGroup.map((id) => points.get(id) ?? 0));
    const restAvg = mean(rest.map((id) => points.get(id) ?? 0));
    if (groupAvg <= 1.25 * restAvg) continue;

    const b = Number(block);
    const range = `${hhmm(b * coverage.blockHours)}–${hhmm((b + 1) * coverage.blockHours)} UTC`;
    const share = inGroup.reduce((s, id) => s + (points.get(id) ?? 0), 0) / totalPoints;
    findings.push({
      type: 'STRUCTURAL_IMBALANCE',
      blockIndex: b,
      memberIds: inGroup,
      share: round2(share),
      message: `Only ${inGroup.length} people can cover ${range}. They carry ${Math.round(share * 100)}% of the month.`,
      suggestions: [`Add a member whose daytime covers ${range}.`, 'Relax quiet hours for this block.'],
    });
  }
  return findings;
}
