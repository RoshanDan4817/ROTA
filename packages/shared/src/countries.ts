// Countries The Rosta supports. Each one drives three things in the API:
//  - weekend:  which local days count as the weekend (fairness weight)
//  - defaultTimezone: pre-filled when the lead picks the country
//  - googleHolidayCalendarId: fallback holiday source for countries
//    Nager.Date doesn't cover (checked 2026-12-21: IN, AE, SA, QA, KW, OM).

export type Weekend = 'FRI_SAT' | 'SAT_SUN';

export interface Country {
  code: string; // ISO 3166-1 alpha-2
  name: string;
  weekend: Weekend;
  defaultTimezone: string; // IANA zone
  googleHolidayCalendarId?: string;
  /** Region whose regional public holidays also apply (matches defaultTimezone), e.g. England for the UK. */
  holidayRegion?: string;
}

export const COUNTRIES: readonly Country[] = [
  { code: 'IN', name: 'India', weekend: 'SAT_SUN', defaultTimezone: 'Asia/Kolkata', googleHolidayCalendarId: 'en.indian' },
  { code: 'AE', name: 'United Arab Emirates', weekend: 'SAT_SUN', defaultTimezone: 'Asia/Dubai', googleHolidayCalendarId: 'en.ae' },
  { code: 'SA', name: 'Saudi Arabia', weekend: 'FRI_SAT', defaultTimezone: 'Asia/Riyadh', googleHolidayCalendarId: 'en.saudiarabian' },
  { code: 'QA', name: 'Qatar', weekend: 'FRI_SAT', defaultTimezone: 'Asia/Qatar', googleHolidayCalendarId: 'en.qa' },
  { code: 'KW', name: 'Kuwait', weekend: 'FRI_SAT', defaultTimezone: 'Asia/Kuwait', googleHolidayCalendarId: 'en.kw' },
  { code: 'OM', name: 'Oman', weekend: 'FRI_SAT', defaultTimezone: 'Asia/Muscat', googleHolidayCalendarId: 'en.om' },
  { code: 'BH', name: 'Bahrain', weekend: 'FRI_SAT', defaultTimezone: 'Asia/Bahrain' },
  { code: 'GB', name: 'United Kingdom', weekend: 'SAT_SUN', defaultTimezone: 'Europe/London', holidayRegion: 'GB-ENG' },
  { code: 'IE', name: 'Ireland', weekend: 'SAT_SUN', defaultTimezone: 'Europe/Dublin' },
  { code: 'DE', name: 'Germany', weekend: 'SAT_SUN', defaultTimezone: 'Europe/Berlin' },
  { code: 'FR', name: 'France', weekend: 'SAT_SUN', defaultTimezone: 'Europe/Paris' },
  { code: 'NL', name: 'Netherlands', weekend: 'SAT_SUN', defaultTimezone: 'Europe/Amsterdam' },
  { code: 'ES', name: 'Spain', weekend: 'SAT_SUN', defaultTimezone: 'Europe/Madrid', holidayRegion: 'ES-MD' },
  { code: 'PL', name: 'Poland', weekend: 'SAT_SUN', defaultTimezone: 'Europe/Warsaw' },
  { code: 'US', name: 'United States', weekend: 'SAT_SUN', defaultTimezone: 'America/New_York' },
  { code: 'CA', name: 'Canada', weekend: 'SAT_SUN', defaultTimezone: 'America/Toronto', holidayRegion: 'CA-ON' },
];

const BY_CODE = new Map(COUNTRIES.map((c) => [c.code, c]));

export function getCountry(code: string): Country | undefined {
  return BY_CODE.get(code);
}

/** Local weekend as Luxon weekday numbers (Mon=1 … Sun=7). Unknown → Sat–Sun. */
export function weekendDays(code: string): [number, number] {
  return getCountry(code)?.weekend === 'FRI_SAT' ? [5, 6] : [6, 7];
}
