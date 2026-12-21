import { describe, expect, test } from 'bun:test';
import { COUNTRIES, getCountry, weekendDays } from '../countries';
import { coverageSchema, memberInputSchema, monthSchema, swapRequestSchema } from '../schemas';

describe('weekendDays', () => {
  test('Saudi Arabia has a Friday–Saturday weekend', () => {
    expect(weekendDays('SA')).toEqual([5, 6]);
  });
  test('UAE has a Saturday–Sunday weekend (since 2022)', () => {
    expect(weekendDays('AE')).toEqual([6, 7]);
  });
  test('UK has a Saturday–Sunday weekend', () => {
    expect(weekendDays('GB')).toEqual([6, 7]);
  });
  test('Fri–Sat countries are exactly SA, QA, KW, OM, BH', () => {
    const friSat = COUNTRIES.filter((c) => c.weekend === 'FRI_SAT').map((c) => c.code).sort();
    expect(friSat).toEqual(['BH', 'KW', 'OM', 'QA', 'SA']);
  });
  test('unknown country falls back to Saturday–Sunday', () => {
    expect(weekendDays('ZZ')).toEqual([6, 7]);
  });
});

describe('COUNTRIES', () => {
  test('covers India, the Gulf, Europe and the US', () => {
    for (const code of ['IN', 'AE', 'SA', 'QA', 'KW', 'OM', 'BH', 'GB', 'IE', 'DE', 'FR', 'NL', 'ES', 'PL', 'US', 'CA']) {
      expect(getCountry(code)?.code).toBe(code);
    }
  });
  test('every default timezone is a real IANA zone', () => {
    const zones = new Set(Intl.supportedValuesOf('timeZone'));
    for (const c of COUNTRIES) expect(zones.has(c.defaultTimezone)).toBe(true);
  });
  test('countries Nager.Date does not cover have a Google holiday calendar id', () => {
    for (const code of ['IN', 'AE', 'SA', 'QA', 'KW', 'OM']) {
      expect(getCountry(code)?.googleHolidayCalendarId).toBeTruthy();
    }
  });
});

describe('schemas', () => {
  test('monthSchema rejects month 13', () => {
    expect(monthSchema.safeParse('2026-13').success).toBe(false);
  });
  test('monthSchema accepts 2026-12', () => {
    expect(monthSchema.safeParse('2026-12').success).toBe(true);
  });
  test('coverageSchema rejects a 5-hour block', () => {
    expect(coverageSchema.safeParse({ blockHours: 5, headcount: 1 }).success).toBe(false);
  });
  test('memberInputSchema lowercases email and trims name', () => {
    const m = memberInputSchema.parse({
      name: '  Asha Kulkarni ',
      email: 'A@X.COM',
      countryCode: 'IN',
      timezone: 'Asia/Kolkata',
    });
    expect(m.email).toBe('a@x.com');
    expect(m.name).toBe('Asha Kulkarni');
  });
  test('memberInputSchema rejects an unknown timezone', () => {
    const r = memberInputSchema.safeParse({ name: 'A', email: 'a@x.com', countryCode: 'IN', timezone: 'Mars/Base' });
    expect(r.success).toBe(false);
  });
  test('memberInputSchema rejects an unsupported country', () => {
    const r = memberInputSchema.safeParse({ name: 'A', email: 'a@x.com', countryCode: 'ZZ', timezone: 'UTC' });
    expect(r.success).toBe(false);
  });
  test('swapRequestSchema makes targetShiftId optional', () => {
    expect(swapRequestSchema.safeParse({ shiftId: 's1', targetMemberId: 'm2' }).success).toBe(true);
  });
});
