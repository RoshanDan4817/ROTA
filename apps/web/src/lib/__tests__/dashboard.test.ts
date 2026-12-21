import { describe, expect, test } from 'bun:test';
import { classLabel, upcoming } from '../dashboard';

const s = (startUtc: string, hours = 8) => ({
  id: startUtc, startUtc, endUtc: new Date(Date.parse(startUtc) + hours * 3_600_000).toISOString(),
});

describe('upcoming', () => {
  const shifts = [s('2026-12-01T00:00:00.000Z'), s('2026-12-01T08:00:00.000Z'), s('2026-12-01T16:00:00.000Z'), s('2026-12-09T00:00:00.000Z')];

  test('includes the shift on call right now, then the next 7 days', () => {
    const list = upcoming(shifts, new Date('2026-12-01T09:00:00Z'), 7);
    expect(list.map((x) => x.id)).toEqual(['2026-12-01T08:00:00.000Z', '2026-12-01T16:00:00.000Z']);
    expect(list[0]!.now).toBe(true);
    expect(list[1]!.now).toBe(false);
  });

  test('before the month starts, shows its first week', () => {
    const list = upcoming(shifts, new Date('2026-11-20T00:00:00Z'), 7);
    expect(list.map((x) => x.id)).toEqual(['2026-12-01T00:00:00.000Z', '2026-12-01T08:00:00.000Z', '2026-12-01T16:00:00.000Z']);
  });

  test('after the month ends, nothing is upcoming', () => {
    expect(upcoming(shifts, new Date('2027-01-05T00:00:00Z'), 7)).toEqual([]);
  });
});

describe('classLabel', () => {
  test('names the UTC blocks a fairness class can cover', () => {
    expect(classLabel('0+1', 8)).toBe('00:00–08:00 and 08:00–16:00 UTC');
    expect(classLabel('2', 8)).toBe('16:00–24:00 UTC');
    expect(classLabel('none', 8)).toBe('No daytime block');
  });
});
