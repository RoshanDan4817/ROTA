import { DateTime } from 'luxon';
import { weekendDays } from '@rota/shared';
import type { MemberInput, Slot } from './types';
import { localDatesSpanned, minutesInLocalWindow } from './time';

// How heavy one shift is for one person. The generator gives each slot to
// the eligible person with the lowest running total, so heavier shifts
// (weekends, evenings, relaxed quiet hours) spread out over the month.

const WEEKEND_BONUS = 0.5;
const NIGHT_PER_HOUR = 0.25; // per hour in 20:00–08:00 local, excluding 00:00–05:00
const RELAXED_BONUS = 1;

const round2 = (n: number) => Math.round(n * 100) / 100;

export interface SlotPoints {
  points: number;
  weekend: boolean; // touches the member's local weekend
  nightHours: number; // hours in 20:00–08:00 local, excluding 00:00–05:00
}

export function slotPoints(member: MemberInput, slot: Slot, blockHours: number, relaxed: boolean): SlotPoints {
  const [wd1, wd2] = weekendDays(member.countryCode);
  const weekend = localDatesSpanned(slot.startUtc, slot.endUtc, member.timezone).some((date) => {
    const weekday = DateTime.fromISO(date).weekday; // Mon=1 … Sun=7
    return weekday === wd1 || weekday === wd2;
  });

  const eveningAndEarly = minutesInLocalWindow(slot.startUtc, slot.endUtc, member.timezone, 20, 8);
  const quiet = minutesInLocalWindow(slot.startUtc, slot.endUtc, member.timezone, 0, 5);
  const nightHours = round2((eveningAndEarly - quiet) / 60);

  const points =
    blockHours / 8 + (weekend ? WEEKEND_BONUS : 0) + nightHours * NIGHT_PER_HOUR + (relaxed ? RELAXED_BONUS : 0);

  return { points: round2(points), weekend, nightHours };
}
