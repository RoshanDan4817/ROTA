import type { ExclusionCode } from '@rota/shared';
import type { Assignment, Coverage, HolidayInput, MemberInput, Slot } from './types';
import { buildEligibilityCtx, hardExclusion, quietExclusion } from './eligibility';
import { fairnessClasses, peerGroups } from './peerGroups';
import { slotPoints } from './points';

// "What would this swap do?" — computed before the request is sent, shown to
// both engineers, and re-checked by the API at the moment of acceptance.
//
//   give:  my shift → colleague
//   trade: my shift ↔ one of the colleague's shifts
//
// Blocked (allowed = false) if anyone would break a rule: holiday, 12 h rest,
// quiet hours, inactive, the shift already started, or it isn't theirs.
// Extra weekend/evening load is allowed but shown as a warning.

export interface SwapState {
  month: string;
  coverage: Coverage;
  members: MemberInput[];
  holidays: HolidayInput[];
  carryOver: Record<string, number>;
  assignments: (Assignment & { id: string })[];
  nowUtc: string;
}

export interface SwapAsk {
  requesterMemberId: string;
  shiftId: string;
  targetMemberId: string;
  targetShiftId?: string; // present = trade
}

export type SwapViolationCode = ExclusionCode | 'PAST' | 'NOT_OWNER' | 'SAME_MEMBER';

interface Spread {
  team: number;
  byClass: Record<string, number>;
}

export interface SwapPreview {
  allowed: boolean;
  violations: { memberId: string; shiftId: string; code: SwapViolationCode; detail: string }[];
  warnings: string[];
  deltas: { memberId: string; before: number; after: number }[];
  spread: { before: Spread; after: Spread };
  apply: { shiftId: string; memberId: string; points: number }[]; // what the API writes on accept
}

const round2 = (n: number) => Math.round(n * 100) / 100;
const spreadOf = (xs: number[]) => (xs.length ? round2(Math.max(...xs) - Math.min(...xs)) : 0);

export function previewSwap(state: SwapState, ask: SwapAsk): SwapPreview {
  const { members, coverage } = state;
  const byId = new Map(members.map((m) => [m.id, m]));
  const name = (id: string) => byId.get(id)?.name ?? 'A former member';
  const violations: SwapPreview['violations'] = [];
  const warnings: string[] = [];

  const mine = state.assignments.find((a) => a.id === ask.shiftId);
  const theirs = ask.targetShiftId ? state.assignments.find((a) => a.id === ask.targetShiftId) : undefined;

  // Ownership and timing.
  if (ask.requesterMemberId === ask.targetMemberId) {
    violations.push({ memberId: ask.targetMemberId, shiftId: ask.shiftId, code: 'SAME_MEMBER', detail: 'You cannot swap with yourself.' });
  }
  if (!mine || mine.memberId !== ask.requesterMemberId) {
    violations.push({ memberId: ask.requesterMemberId, shiftId: ask.shiftId, code: 'NOT_OWNER', detail: 'This shift is not yours.' });
  }
  if (ask.targetShiftId && (!theirs || theirs.memberId !== ask.targetMemberId)) {
    violations.push({ memberId: ask.targetMemberId, shiftId: ask.targetShiftId, code: 'NOT_OWNER', detail: `This shift is not ${name(ask.targetMemberId)}'s.` });
  }
  for (const s of [mine, theirs]) {
    if (s && Date.parse(s.startUtc) <= Date.parse(state.nowUtc)) {
      violations.push({ memberId: s.memberId ?? '', shiftId: s.id, code: 'PAST', detail: 'This shift has already started.' });
    }
  }

  // Who takes what.
  const moves: { shift: Assignment & { id: string }; to: string }[] = [];
  if (mine) moves.push({ shift: mine, to: ask.targetMemberId });
  if (theirs) moves.push({ shift: theirs, to: ask.requesterMemberId });
  const movedIds = new Set(moves.map((m) => m.shift.id));

  // Rule checks for each new owner, against everyone's shifts except the ones moving.
  const assignedByMember = new Map<string, Slot[]>();
  for (const a of state.assignments) {
    if (!a.memberId || movedIds.has(a.id)) continue;
    if (!assignedByMember.has(a.memberId)) assignedByMember.set(a.memberId, []);
    assignedByMember.get(a.memberId)!.push(a);
  }
  const ctx = buildEligibilityCtx(state.holidays, assignedByMember);

  const apply: SwapPreview['apply'] = [];
  if (violations.length === 0) {
    for (const { shift, to } of moves) {
      const member = byId.get(to);
      if (!member) {
        violations.push({ memberId: to, shiftId: shift.id, code: 'INACTIVE', detail: 'Not a current team member.' });
        continue;
      }
      const hit = hardExclusion(member, shift, ctx) ?? quietExclusion(member, shift);
      if (hit) {
        violations.push({ memberId: to, shiftId: shift.id, code: hit.code, detail: hit.detail });
        continue;
      }
      const sp = slotPoints(member, shift, coverage.blockHours, false);
      apply.push({ shiftId: shift.id, memberId: to, points: sp.points });
      if (sp.weekend) warnings.push(`${member.name} takes a weekend shift (+0.5).`);
      if (sp.nightHours > 0) warnings.push(`${member.name} takes ${sp.nightHours} evening/early hours (+${round2(sp.nightHours * 0.25)}).`);
    }
  }

  // Load before → after.
  const before = new Map<string, number>(members.map((m) => [m.id, 0]));
  for (const a of state.assignments) if (a.memberId) before.set(a.memberId, (before.get(a.memberId) ?? 0) + a.points);
  const after = new Map(before);
  const allowed = violations.length === 0 && apply.length === moves.length;
  if (allowed) {
    for (const { shift } of moves) after.set(shift.memberId!, (after.get(shift.memberId!) ?? 0) - shift.points);
    for (const x of apply) after.set(x.memberId, (after.get(x.memberId) ?? 0) + x.points);
  }
  const affected = [...new Set([ask.requesterMemberId, ask.targetMemberId])];
  const deltas = affected.map((id) => ({ memberId: id, before: round2(before.get(id) ?? 0), after: round2(after.get(id) ?? 0) }));

  // Fairness spread before → after, measured the same way as generateRota.
  const classes = fairnessClasses(peerGroups(state.month, coverage, members), members);
  const activeIds = members.filter((m) => m.active).map((m) => m.id);
  const spread = (pts: Map<string, number>): Spread => ({
    team: spreadOf(activeIds.map((id) => pts.get(id) ?? 0)),
    byClass: Object.fromEntries(Object.entries(classes).map(([k, ids]) => [k, spreadOf(ids.map((id) => pts.get(id) ?? 0))])),
  });

  return { allowed, violations, warnings, deltas, spread: { before: spread(before), after: spread(after) }, apply: allowed ? apply : [] };
}
