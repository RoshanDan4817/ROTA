import { describe, expect, test } from 'bun:test';
import { buildSlots } from '../slots';

describe('buildSlots', () => {
  test('December 2026 with 3×8h blocks, 1 seat → 93 slots spanning the UTC month', () => {
    const slots = buildSlots('2026-12', { blockHours: 8, headcount: 1 });
    expect(slots).toHaveLength(93);
    expect(slots[0]!.startUtc).toBe('2026-12-01T00:00:00.000Z');
    expect(slots[0]!.endUtc).toBe('2026-12-01T08:00:00.000Z');
    expect(slots.at(-1)!.endUtc).toBe('2027-01-01T00:00:00.000Z');
  });

  test('slot fields: dayIndex, blockIndex, seat', () => {
    const slots = buildSlots('2026-12', { blockHours: 8, headcount: 1 });
    expect(slots[4]).toMatchObject({ dayIndex: 1, blockIndex: 1, seat: 0, startUtc: '2026-12-02T08:00:00.000Z' });
  });

  test('February 2027 with 6h blocks and 2 seats → 224 slots, seats share a start', () => {
    const slots = buildSlots('2027-02', { blockHours: 6, headcount: 2 });
    expect(slots).toHaveLength(28 * 4 * 2);
    expect(slots[0]!.seat).toBe(0);
    expect(slots[1]!.seat).toBe(1);
    expect(slots[1]!.startUtc).toBe(slots[0]!.startUtc);
    expect(slots[2]!.startUtc).toBe('2027-02-01T06:00:00.000Z');
  });

  test('slots are contiguous: each block starts where the previous ended', () => {
    const slots = buildSlots('2027-03', { blockHours: 12, headcount: 1 });
    for (let i = 1; i < slots.length; i++) expect(slots[i]!.startUtc).toBe(slots[i - 1]!.endUtc);
  });
});
