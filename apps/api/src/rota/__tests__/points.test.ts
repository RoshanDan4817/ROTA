import { describe, expect, test } from 'bun:test';
import { slotPoints } from '../points';
import { byId, slotAt } from './fixtures';

// Points = how "heavy" a shift is for one person. Lower total load wins the next slot.
//   base 1 per 8 h · +0.5 local weekend · +0.25 per hour in 20:00–08:00 local
//   (00:00–05:00 not counted here) · +1 if quiet hours had to be relaxed

describe('slotPoints', () => {
  test('a weekday daytime shift is worth exactly 1 point', () => {
    // Emma, Wed 2 Dec, 08:00–16:00 London
    expect(slotPoints(byId('emma'), slotAt('2026-12-02T08:00:00.000Z', 8), 8, false))
      .toEqual({ points: 1, weekend: false, nightHours: 0 });
  });

  test('Friday counts as weekend in Saudi Arabia (+0.5)', () => {
    // Faisal, Fri 4 Dec, 11:00–19:00 Riyadh
    expect(slotPoints(byId('faisal'), slotAt('2026-12-04T08:00:00.000Z', 8), 8, false))
      .toEqual({ points: 1.5, weekend: true, nightHours: 0 });
  });

  test('the same Friday is a normal workday in the UAE', () => {
    expect(slotPoints(byId('omar'), slotAt('2026-12-04T08:00:00.000Z', 8), 8, false).weekend).toBe(false);
  });

  test('half-hour zone: India 05:30–13:30 has 2.5 early hours → 1.63', () => {
    expect(slotPoints(byId('asha'), slotAt('2026-12-02T00:00:00.000Z', 8), 8, false))
      .toEqual({ points: 1.63, weekend: false, nightHours: 2.5 });
  });

  test('an evening shift 16:00–24:00 in Los Angeles has 4 night hours → 2 points', () => {
    expect(slotPoints(byId('jake'), slotAt('2026-12-02T00:00:00.000Z', 8), 8, false))
      .toEqual({ points: 2, weekend: false, nightHours: 4 });
  });

  test('relaxed quiet hours: +1, and 00:00–05:00 is not double-counted as night', () => {
    // Omar 04:00–12:00 Dubai: night hours 05:00–08:00 = 3
    expect(slotPoints(byId('omar'), slotAt('2026-12-02T00:00:00.000Z', 8), 8, true))
      .toEqual({ points: 2.75, weekend: false, nightHours: 3 });
  });

  test('a 4-hour block has a base of 0.5', () => {
    expect(slotPoints(byId('emma'), slotAt('2026-12-02T08:00:00.000Z', 4), 4, false).points).toBe(0.5);
  });
});
