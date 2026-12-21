// Shared test data: the 8-person sample team and December 2026 holidays.
import type { HolidayInput, MemberInput, Slot } from '../types';

const m = (id: string, name: string, countryCode: string, timezone: string): MemberInput => ({
  id, name, countryCode, timezone, active: true,
});

export const SEED_MEMBERS: MemberInput[] = [
  m('asha', 'Asha Kulkarni', 'IN', 'Asia/Kolkata'),      // UTC+5:30
  m('rohan', 'Rohan Mehta', 'IN', 'Asia/Kolkata'),
  m('omar', 'Omar Haddad', 'AE', 'Asia/Dubai'),          // UTC+4, Sat–Sun weekend
  m('faisal', 'Faisal Al-Harbi', 'SA', 'Asia/Riyadh'),   // UTC+3, Fri–Sat weekend
  m('emma', 'Emma Clarke', 'GB', 'Europe/London'),       // UTC+0 / +1 in summer
  m('lukas', 'Lukas Becker', 'DE', 'Europe/Berlin'),     // UTC+1 / +2 in summer
  m('maria', 'Maria Lopez', 'US', 'America/New_York'),   // UTC-5 / -4 in summer
  m('jake', 'Jake Turner', 'US', 'America/Los_Angeles'), // UTC-8 / -7 in summer
];

export const byId = (id: string): MemberInput => {
  const found = SEED_MEMBERS.find((x) => x.id === id);
  if (!found) throw new Error(`no fixture member ${id}`);
  return found;
};

export const DEC_2026_HOLIDAYS: HolidayInput[] = [
  { countryCode: 'IN', date: '2026-12-25', name: 'Christmas Day' },
  { countryCode: 'GB', date: '2026-12-25', name: 'Christmas Day' },
  { countryCode: 'DE', date: '2026-12-25', name: 'Christmas Day' },
  { countryCode: 'US', date: '2026-12-25', name: 'Christmas Day' },
  { countryCode: 'GB', date: '2026-12-26', name: 'Boxing Day' },
  { countryCode: 'DE', date: '2026-12-26', name: "St. Stephen's Day" },
];

/** Build a slot from a UTC start and a length in hours. */
export function slotAt(startUtc: string, hours: number, blockIndex = 0, seat = 0): Slot {
  const s = new Date(startUtc);
  const e = new Date(s.getTime() + hours * 3_600_000);
  return { startUtc: s.toISOString(), endUtc: e.toISOString(), dayIndex: 0, blockIndex, seat };
}
