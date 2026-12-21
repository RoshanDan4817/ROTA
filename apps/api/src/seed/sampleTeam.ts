import { PALETTE } from '@rota/shared';
import type { DbOrTx } from '../db/client';
import { members } from '../db/schema';

// The sample team every new lead gets, so they can generate a rota at once.
// Emails use the reserved .invalid domain (can never receive mail or sign up)
// and include the team id, so two sandboxes never share an address.

export const SAMPLE_MEMBERS = [
  { first: 'asha', name: 'Asha Kulkarni', countryCode: 'IN', timezone: 'Asia/Kolkata' },
  { first: 'rohan', name: 'Rohan Mehta', countryCode: 'IN', timezone: 'Asia/Kolkata' },
  { first: 'omar', name: 'Omar Haddad', countryCode: 'AE', timezone: 'Asia/Dubai' },
  { first: 'faisal', name: 'Faisal Al-Harbi', countryCode: 'SA', timezone: 'Asia/Riyadh' },
  { first: 'emma', name: 'Emma Clarke', countryCode: 'GB', timezone: 'Europe/London' },
  { first: 'lukas', name: 'Lukas Becker', countryCode: 'DE', timezone: 'Europe/Berlin' },
  { first: 'maria', name: 'Maria Lopez', countryCode: 'US', timezone: 'America/New_York' },
  { first: 'jake', name: 'Jake Turner', countryCode: 'US', timezone: 'America/Los_Angeles' },
] as const;

export function sampleEmail(first: string, teamId: string): string {
  return `${first}.${teamId.replace(/-/g, '').slice(0, 12)}@example.invalid`;
}

export async function seedSampleTeam(db: DbOrTx, teamId: string): Promise<void> {
  await db.insert(members).values(
    SAMPLE_MEMBERS.map((m, i) => ({
      teamId,
      color: PALETTE[i],
      name: m.name,
      email: sampleEmail(m.first, teamId),
      countryCode: m.countryCode,
      timezone: m.timezone,
    })),
  );
}
