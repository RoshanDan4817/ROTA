// Public entry point of the rota engine.
import type { Assignment, EngineInput, EngineResult } from './types';
import { assign } from './generate';
import { computeMetrics, structuralFindings } from './metrics';
import { fairnessClasses, peerGroups } from './peerGroups';

export * from './types';
export { carryOverFrom } from './carryOver';
export { explainShift } from './explain';
export { computeMetrics } from './metrics';
export { fairnessClasses, peerGroups } from './peerGroups';
export { previewSwap, type SwapAsk, type SwapPreview, type SwapState } from './swap';

const spreadOf = (xs: number[]) => (xs.length ? Math.round((Math.max(...xs) - Math.min(...xs)) * 100) / 100 : 0);

export type RotaSummary = Omit<EngineResult, 'assignments' | 'algorithmVersion'>;

/** Totals, fairness groups, spread and warnings for a set of assignments (after generation or a swap). */
export function summarize(
  input: Pick<EngineInput, 'month' | 'coverage' | 'members' | 'carryOver'>,
  assignments: Assignment[],
): RotaSummary {
  const groups = peerGroups(input.month, input.coverage, input.members);
  const classes = fairnessClasses(groups, input.members);
  const metrics = computeMetrics(assignments, input.members, classes, input.carryOver, input.coverage.blockHours);
  const findings = structuralFindings(metrics, groups, input.members, input.coverage);
  const pts = new Map(metrics.map((m) => [m.memberId, m.points]));
  const activeIds = input.members.filter((m) => m.active).map((m) => m.id);
  const byClass: Record<string, number> = {};
  for (const [key, ids] of Object.entries(classes)) byClass[key] = spreadOf(ids.map((id) => pts.get(id) ?? 0));
  return {
    metrics,
    peerGroups: groups,
    fairnessClasses: classes,
    findings,
    spread: { team: spreadOf(activeIds.map((id) => pts.get(id) ?? 0)), byClass },
  };
}

/** Generate a month: assignments + per-member load + fairness groups + warnings. */
export function generateRota(input: EngineInput): EngineResult {
  const assignments = assign(input);
  return { algorithmVersion: 'greedy-v1', assignments, ...summarize(input, assignments) };
}
