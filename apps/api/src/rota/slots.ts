import { DateTime } from 'luxon';
import type { Coverage, Slot } from './types';

/**
 * Split a UTC month into slots: every day, every block, every seat.
 * Ordered chronologically, then by seat. Blocks start at 00:00 UTC.
 */
export function buildSlots(month: string, coverage: Coverage): Slot[] {
  const start = DateTime.fromISO(`${month}-01T00:00:00`, { zone: 'utc' });
  const days = start.daysInMonth!;
  const blocksPerDay = 24 / coverage.blockHours;
  const slots: Slot[] = [];

  for (let dayIndex = 0; dayIndex < days; dayIndex++) {
    for (let blockIndex = 0; blockIndex < blocksPerDay; blockIndex++) {
      const s = start.plus({ days: dayIndex, hours: blockIndex * coverage.blockHours });
      const e = s.plus({ hours: coverage.blockHours });
      for (let seat = 0; seat < coverage.headcount; seat++) {
        slots.push({ startUtc: s.toISO()!, endUtc: e.toISO()!, dayIndex, blockIndex, seat });
      }
    }
  }
  return slots;
}
