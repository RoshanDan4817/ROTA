import { DateTime } from 'luxon';
import type { Coverage, MemberInput } from './types';
import { quietExclusion } from './eligibility';

// Who *could* cover each block in their daytime, judged on a typical day
// (the 15th, so the month's daylight-saving state is used). Holidays and
// rest are ignored here: this is about where people live, not the calendar.

/** blockIndex → sorted ids of active members for whom that block avoids quiet hours. */
export function peerGroups(month: string, coverage: Coverage, members: MemberInput[]): Record<number, string[]> {
  const day15 = DateTime.fromISO(`${month}-15T00:00:00`, { zone: 'utc' });
  const groups: Record<number, string[]> = {};
  for (let b = 0; b < 24 / coverage.blockHours; b++) {
    const start = day15.plus({ hours: b * coverage.blockHours });
    const slot = {
      startUtc: start.toISO()!,
      endUtc: start.plus({ hours: coverage.blockHours }).toISO()!,
      dayIndex: 14,
      blockIndex: b,
      seat: 0,
    };
    groups[b] = members
      .filter((m) => m.active && quietExclusion(m, slot) === null)
      .map((m) => m.id)
      .sort();
  }
  return groups;
}

/**
 * Group people who can cover exactly the same set of blocks. Fairness is
 * judged inside each class, so nobody is compared with people who could
 * never have taken their shifts. Key = block indexes joined by '+', or 'none'.
 */
export function fairnessClasses(groups: Record<number, string[]>, members: MemberInput[]): Record<string, string[]> {
  const classes: Record<string, string[]> = {};
  for (const m of members.filter((x) => x.active)) {
    const blocks = Object.entries(groups)
      .filter(([, ids]) => ids.includes(m.id))
      .map(([b]) => Number(b))
      .sort((a, b) => a - b);
    const key = blocks.length ? blocks.join('+') : 'none';
    (classes[key] ??= []).push(m.id);
  }
  for (const ids of Object.values(classes)) ids.sort();
  return classes;
}
