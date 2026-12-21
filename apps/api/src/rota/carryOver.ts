import type { MemberMetrics } from './types';

// Next month's adjustment: half the difference between what you carried and
// what people who could cover the same blocks carried on average. Positive =
// you did more than your peers, so you start next month a little "heavier".

export function carryOverFrom(prev: MemberMetrics[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const m of prev) out[m.memberId] = Math.round(0.5 * (m.points - m.peerMean) * 100) / 100;
  return out;
}
