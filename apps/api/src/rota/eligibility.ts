import type { Exclusion, HolidayInput, MemberInput, Slot } from './types';
import { localDatesSpanned, localRange, overlapsQuietHours } from './time';

// Who may take a slot. Two kinds of rule:
//  - hard rules (inactive, public holiday, 12 h rest): never broken
//  - quiet hours (00:00–05:00 local): broken only when nobody else can
//    take the slot, and then flagged (see generate.ts)

const REST_MS = 12 * 3_600_000;

export interface EligibilityCtx {
  holidaysByCountry: Map<string, Map<string, string>>; // country → date → holiday name
  assignedByMember: Map<string, Slot[]>; // shifts each member already holds
}

export function buildEligibilityCtx(holidays: HolidayInput[], assignedByMember: Map<string, Slot[]>): EligibilityCtx {
  const holidaysByCountry = new Map<string, Map<string, string>>();
  for (const h of holidays) {
    if (!holidaysByCountry.has(h.countryCode)) holidaysByCountry.set(h.countryCode, new Map());
    holidaysByCountry.get(h.countryCode)!.set(h.date, h.name);
  }
  return { holidaysByCountry, assignedByMember };
}

/** First hard rule the member breaks for this slot, checked in order INACTIVE → HOLIDAY → REST. */
export function hardExclusion(member: MemberInput, slot: Slot, ctx: EligibilityCtx): Exclusion | null {
  if (!member.active) return { memberId: member.id, code: 'INACTIVE', detail: 'inactive' };

  const holidays = ctx.holidaysByCountry.get(member.countryCode);
  if (holidays) {
    for (const date of localDatesSpanned(slot.startUtc, slot.endUtc, member.timezone)) {
      const name = holidays.get(date);
      if (name) return { memberId: member.id, code: 'HOLIDAY', detail: name };
    }
  }

  const start = Date.parse(slot.startUtc);
  const end = Date.parse(slot.endUtc);
  for (const other of ctx.assignedByMember.get(member.id) ?? []) {
    const oStart = Date.parse(other.startUtc);
    const oEnd = Date.parse(other.endUtc);
    // Too close if the gap between the two shifts (either order) is under 12 h, or they overlap.
    if (start < oEnd + REST_MS && oStart < end + REST_MS) {
      return { memberId: member.id, code: 'REST', detail: 'needs 12 h rest' };
    }
  }
  return null;
}

/** Quiet-hours check: excluded if the slot overlaps 00:00–05:00 on the member's clock. */
export function quietExclusion(member: MemberInput, slot: Slot): Exclusion | null {
  if (!overlapsQuietHours(slot.startUtc, slot.endUtc, member.timezone)) return null;
  return { memberId: member.id, code: 'QUIET_HOURS', detail: localRange(slot.startUtc, slot.endUtc, member.timezone) };
}
