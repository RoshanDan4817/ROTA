import { describe, expect, test } from 'bun:test';
import { blockLabel, buildGrid, shortNames } from '../rotaGrid';

const shift = (day: number, block: number, seat: number, memberId: string | null) => {
  const start = new Date(Date.UTC(2026, 11, 1 + day, block * 8));
  return {
    id: `s${day}-${block}-${seat}`, dayIndex: day, blockIndex: block, seat, memberId,
    startUtc: start.toISOString(), endUtc: new Date(start.getTime() + 8 * 3_600_000).toISOString(),
  };
};

describe('buildGrid', () => {
  test('one row per day, one column per block, seats inside a cell', () => {
    const shifts = [shift(0, 0, 0, 'a'), shift(0, 0, 1, 'b'), shift(0, 1, 0, 'c'), shift(1, 2, 0, null)];
    const grid = buildGrid(shifts, 8);
    expect(grid).toHaveLength(2);
    expect(grid[0]!.cells).toHaveLength(3);
    expect(grid[0]!.cells[0]!.shifts.map((s) => s.memberId)).toEqual(['a', 'b']);
    expect(grid[0]!.cells[2]!.shifts).toEqual([]);
    expect(grid[1]!.cells[2]!.shifts[0]!.memberId).toBeNull();
    expect(grid[1]!.dayStartUtc).toBe('2026-12-02T00:00:00.000Z');
  });

  test('rows come out in date order even if shifts arrive shuffled', () => {
    const grid = buildGrid([shift(2, 0, 0, 'a'), shift(0, 0, 0, 'b')], 8);
    expect(grid.map((r) => r.dayIndex)).toEqual([0, 2]);
  });
});

describe('blockLabel', () => {
  test('UTC block 00–08 seen from India', () => {
    expect(blockLabel('2026-12-01T00:00:00.000Z', 0, 8, 'Asia/Kolkata')).toBe('05:30–13:30 IST');
  });
  test('UTC block 16–24 seen from London ends at 24:00', () => {
    expect(blockLabel('2026-12-01T00:00:00.000Z', 2, 8, 'Europe/London')).toBe('16:00–24:00 GMT');
  });
});

describe('shortNames', () => {
  test('first names, unless two people share one — then add the last initial', () => {
    expect(shortNames([
      { id: '1', name: 'Asha Kulkarni' }, { id: '2', name: 'Asha Rao' }, { id: '3', name: 'Omar Haddad' }, { id: '4', name: 'Cher' },
    ])).toEqual({ '1': 'Asha K.', '2': 'Asha R.', '3': 'Omar', '4': 'Cher' });
  });
});
