import { describe, expect, test } from 'bun:test';
import { fmtIn, groupByWeek, myUpcoming } from '../myShifts';

const sh = (id: string, startUtc: string, memberId: string | null) => ({
  id, memberId, startUtc, endUtc: new Date(Date.parse(startUtc) + 8 * 3_600_000).toISOString(),
});

describe('myUpcoming', () => {
  const shifts = [
    sh('past', '2026-12-01T00:00:00.000Z', 'me'),
    sh('now', '2026-12-05T08:00:00.000Z', 'me'),
    sh('other', '2026-12-06T08:00:00.000Z', 'you'),
    sh('later', '2026-12-07T16:00:00.000Z', 'me'),
  ];
  test('my shifts that are still running or in the future, in time order', () => {
    expect(myUpcoming(shifts, 'me', new Date('2026-12-05T10:00:00Z')).map((s) => s.id)).toEqual(['now', 'later']);
  });
});

describe('fmtIn', () => {
  const now = new Date('2026-12-05T10:00:00Z');
  test('days and hours, hours and minutes, or "now"', () => {
    expect(fmtIn(now, '2026-12-07T14:00:00.000Z')).toBe('in 2 d 4 h');
    expect(fmtIn(now, '2026-12-05T13:30:00.000Z')).toBe('in 3 h 30 min');
    expect(fmtIn(now, '2026-12-05T10:20:00.000Z')).toBe('in 20 min');
    expect(fmtIn(now, '2026-12-05T08:00:00.000Z')).toBe('now');
  });
});

describe('groupByWeek', () => {
  test('groups by the ISO week the shift starts in, in the given zone', () => {
    const groups = groupByWeek([
      sh('a', '2026-12-06T20:00:00.000Z', 'me'), // Sun 6 Dec in London… but Mon 7 Dec 01:30 in India
      sh('b', '2026-12-08T08:00:00.000Z', 'me'),
    ], 'Asia/Kolkata');
    expect(groups).toHaveLength(1);
    expect(groups[0]!.label).toBe('Week of 7 Dec');
    expect(groupByWeek([sh('a', '2026-12-06T20:00:00.000Z', 'me'), sh('b', '2026-12-08T08:00:00.000Z', 'me')], 'Europe/London')).toHaveLength(2);
  });
});
