import type { Assignment, Exclusion, MemberInput } from './types';
import { localRange } from './time';

// Turns a shift's stored reason into plain-English lines for the "Why" panel.
// First line = the decision; then any relaxed rule; then who was excluded and why.

const fmt = (n: number) => String(Math.round(n * 100) / 100);

export function explainShift(a: Assignment, membersById: Map<string, MemberInput>): string[] {
  const name = (id: string) => membersById.get(id)?.name ?? 'A former member';
  const lines: string[] = [];

  if (a.flags.includes('SWAPPED') && a.reason.swappedFrom) {
    lines.push(`Swapped from ${a.reason.swappedFrom} by agreement.`);
  }

  if (a.reason.locked) {
    lines.push('Kept as is: the shift had already started when the rota was regenerated.');
    // Then the original explanation, without repeating the locked line.
    const original = explainShift({ ...a, flags: a.flags.filter((f) => f !== 'SWAPPED'), reason: { ...a.reason, locked: false } }, membersById);
    return [...lines, ...original];
  }

  if (a.memberId === null) {
    lines.push('No one could take this shift.');
  } else if (a.reason.chosen) {
    const { chosen, runnerUp } = a.reason;
    lines.push(
      runnerUp
        ? `${name(chosen.memberId)} took this shift with the lowest load: ${fmt(chosen.total)} points vs ${name(runnerUp.memberId)} ${fmt(runnerUp.total)}.`
        : `${name(chosen.memberId)} was the only eligible member.`,
    );
  }

  if (a.flags.includes('QUIET_HOURS_RELAXED') && a.memberId) {
    const tz = membersById.get(a.memberId)?.timezone;
    const range = tz ? ` (${localRange(a.startUtc, a.endUtc, tz)})` : '';
    lines.push(`Nobody was available outside quiet hours, so the 00:00–05:00 rule was relaxed for ${name(a.memberId)}${range}.`);
  }

  for (const e of a.reason.excluded) lines.push(exclusionLine(e, name(e.memberId)));
  return lines;
}

function exclusionLine(e: Exclusion, who: string): string {
  switch (e.code) {
    case 'HOLIDAY':
      return `${who}: public holiday (${e.detail}).`;
    case 'REST':
      return `${who}: needs 12 h rest between shifts.`;
    case 'QUIET_HOURS':
      return `${who}: ${e.detail}, inside quiet hours.`;
    case 'INACTIVE':
      return `${who}: inactive.`;
  }
}
