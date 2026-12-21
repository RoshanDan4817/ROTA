import { classLabel } from './dashboard';

// Turns a swap preview / request into readable lines for the swap screens.

const f2 = (n: number) => n.toFixed(2);

export function impactRows(deltas: { memberId: string; before: number; after: number }[], names: Record<string, string>) {
  return deltas.map((d) => {
    const diff = Math.round((d.after - d.before) * 100) / 100;
    return {
      memberId: d.memberId,
      name: names[d.memberId] ?? 'Someone',
      before: f2(d.before),
      after: f2(d.after),
      change: diff > 0 ? `+${f2(diff)}` : diff < 0 ? `−${f2(-diff)}` : '0.00',
    };
  });
}

type Spread = { team: number; byClass: Record<string, number> };

/** Fairness spreads that move because of the swap (higher = less fair). */
export function spreadChanges(before: Spread, after: Spread, blockHours: number) {
  const rows: { label: string; before: string; after: string; worse: boolean }[] = [];
  for (const key of Object.keys(after.byClass).sort()) {
    const b = before.byClass[key] ?? 0, a = after.byClass[key] ?? 0;
    if (Math.abs(a - b) > 0.001) rows.push({ label: `People who can cover ${classLabel(key, blockHours)}`, before: f2(b), after: f2(a), worse: a > b });
  }
  if (Math.abs(after.team - before.team) > 0.001) {
    rows.push({ label: 'Whole team', before: f2(before.team), after: f2(after.team), worse: after.team > before.team });
  }
  return rows;
}

/** One line describing a request, from the reader's point of view (null = the lead). */
export function requestHeadline(
  r: { type: 'give' | 'trade'; requester: { id: string; name: string }; target: { id: string; name: string } },
  myMemberId: string | null,
): string {
  if (myMemberId === r.target.id) {
    return r.type === 'give' ? `${r.requester.name} asks you to take their shift` : `${r.requester.name} wants to trade shifts with you`;
  }
  if (myMemberId === r.requester.id) {
    return r.type === 'give' ? `You asked ${r.target.name} to take your shift` : `You offered ${r.target.name} a trade`;
  }
  return `${r.requester.name} → ${r.target.name} (${r.type === 'give' ? 'give away' : 'trade'})`;
}
