// Types for the pure rota engine. Nothing in src/rota/ touches the database,
// the network or the clock: the API gathers inputs, calls the engine, and
// stores what it returns. That keeps the logic easy to test and explain.
import type { ExclusionCode, ShiftFlag } from '@rota/shared';

export interface MemberInput {
  id: string;
  name: string;
  countryCode: string;
  timezone: string; // IANA zone, e.g. 'Asia/Kolkata'
  active: boolean;
}

export interface HolidayInput {
  countryCode: string;
  date: string; // YYYY-MM-DD, a local calendar date in that country
  name: string;
}

export interface Coverage {
  blockHours: 4 | 6 | 8 | 12;
  headcount: 1 | 2 | 3;
}

/** One seat in one UTC block on one day. */
export interface Slot {
  startUtc: string; // ISO-8601, e.g. '2026-12-01T08:00:00.000Z'
  endUtc: string;
  dayIndex: number; // 0 = first day of the month
  blockIndex: number; // 0 = block starting 00:00 UTC
  seat: number; // 0..headcount-1
}

export interface Exclusion {
  memberId: string;
  code: ExclusionCode;
  detail: string; // e.g. 'Christmas Day', '02:00 local'
}

/** How a candidate scored for a slot (lower total wins). */
export interface ScoreLine {
  memberId: string;
  running: number; // points already earned this month
  carryOver: number; // adjustment from last month
  slotPoints: number; // points this slot would add
  total: number;
}

export interface Reason {
  chosen?: ScoreLine;
  runnerUp?: ScoreLine;
  excluded: Exclusion[];
  locked?: boolean; // kept from before a regeneration
  swappedFrom?: string; // member name, set when a swap is accepted
}

export interface Assignment extends Slot {
  memberId: string | null; // null = coverage gap
  points: number;
  flags: ShiftFlag[];
  reason: Reason;
}

/** A shift that already started; the engine keeps it as is. */
export interface LockedAssignment extends Slot {
  memberId: string | null;
  flags: ShiftFlag[];
  reason: Reason;
}

export interface EngineInput {
  month: string; // 'YYYY-MM' (UTC month)
  coverage: Coverage;
  members: MemberInput[];
  holidays: HolidayInput[];
  carryOver: Record<string, number>; // memberId → points adjustment
  locked: LockedAssignment[];
}

export interface MemberMetrics {
  memberId: string;
  shifts: number;
  hours: number;
  weekendShifts: number;
  nightHours: number;
  relaxedCount: number;
  points: number;
  carryOver: number;
  peerMean: number; // mean points of this member's fairness class (people who can cover the same blocks)
}

export type Finding = {
  type: 'STRUCTURAL_IMBALANCE';
  blockIndex: number;
  memberIds: string[];
  share: number; // 0..1 share of the month's points carried by this group
  message: string;
  suggestions: string[];
};

export interface EngineResult {
  algorithmVersion: 'greedy-v1';
  assignments: Assignment[];
  metrics: MemberMetrics[];
  peerGroups: Record<number, string[]>; // blockIndex → members who can cover it in daytime
  fairnessClasses: Record<string, string[]>; // e.g. '0+1' → members who can cover exactly blocks 0 and 1
  findings: Finding[];
  spread: { team: number; byClass: Record<string, number> }; // max − min points
}
