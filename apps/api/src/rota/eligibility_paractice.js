import { localDatesSpanned, localRange, overlapsQuietHours } from './time';

const REST_MS = 12 * 3600000;   // 12 hours in milliseconds

// Turn the holiday list into a quick lookup:  { 'IN' → { '2026-12-25' → 'Christmas Day' } }
export function buildEligibilityCtx(holidays, assignedByMember) {
  const holidaysByCountry = new Map();
  for (const h of holidays) {
    if (!holidaysByCountry.has(h.countryCode)) holidaysByCountry.set(h.countryCode, new Map());
    holidaysByCountry.get(h.countryCode).set(h.date, h.name);
  }
  return { holidaysByCountry, assignedByMember };
}

// Returns the reason a person CAN'T take a slot, or null if they can.
export function hardExclusion(member, slot, ctx) {
  // Rule 1: inactive
  if (!member.active) return { memberId: member.id, code: 'INACTIVE', detail: 'inactive' };

  // Rule 2: public holiday on their local calendar
  const holidays = ctx.holidaysByCountry.get(member.countryCode);
  if (holidays) {
    for (const date of localDatesSpanned(slot.startUtc, slot.endUtc, member.timezone)) {
      const name = holidays.get(date);
      if (name) return { memberId: member.id, code: 'HOLIDAY', detail: name };
    }
  }

  // Rule 3: 12 hours rest from any shift they already have
  const start = Date.parse(slot.startUtc);
  const end = Date.parse(slot.endUtc);
  for (const other of ctx.assignedByMember.get(member.id) || []) {
    const oStart = Date.parse(other.startUtc);
    const oEnd = Date.parse(other.endUtc);
    if (start < oEnd + REST_MS && oStart < end + REST_MS) {
      return { memberId: member.id, code: 'REST', detail: 'needs 12 h rest' };
    }
  }
  return null;   // passed every rule
}

// Rule 4: quiet hours (00:00–05:00 on their clock)
export function quietExclusion(member, slot) {
  if (!overlapsQuietHours(slot.startUtc, slot.endUtc, member.timezone)) return null;
  return { memberId: member.id, code: 'QUIET_HOURS', detail: localRange(slot.startUtc, slot.endUtc, member.timezone) };
}
