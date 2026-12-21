import { z } from 'zod';
import { isHexColor } from './colors';
import { COUNTRIES } from './countries';

// Validation shared by the API (tRPC inputs) and the web (forms).

const COUNTRY_CODES = new Set(COUNTRIES.map((c) => c.code));
const TIMEZONES = new Set(Intl.supportedValuesOf('timeZone'));
// Intl's list omits the canonical alias 'UTC' in some runtimes.
TIMEZONES.add('UTC');

/** 'YYYY-MM', months 01–12. */
export const monthSchema = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Use YYYY-MM');

export const coverageSchema = z.object({
  blockHours: z.union([z.literal(4), z.literal(6), z.literal(8), z.literal(12)]),
  headcount: z.union([z.literal(1), z.literal(2), z.literal(3)]),
});
export type CoverageInput = z.infer<typeof coverageSchema>;

export const memberInputSchema = z.object({
  name: z.string().trim().min(1, 'Name is required').max(80),
  email: z.string().trim().toLowerCase().pipe(z.email('Enter a valid email')),
  countryCode: z.string().refine((c) => COUNTRY_CODES.has(c), 'Unsupported country'),
  timezone: z.string().refine((t) => TIMEZONES.has(t), 'Unknown timezone'),
  color: z.string().trim().toLowerCase().refine(isHexColor, 'Use a colour like #2563eb').optional(),
});
export type MemberInput = z.infer<typeof memberInputSchema>;

export const swapRequestSchema = z.object({
  shiftId: z.string().min(1),
  targetMemberId: z.string().min(1),
  targetShiftId: z.string().min(1).optional(),
});
export type SwapRequestInput = z.infer<typeof swapRequestSchema>;
