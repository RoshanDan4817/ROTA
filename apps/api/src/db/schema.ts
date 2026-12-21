import { index, integer, primaryKey, real, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core';
import type { Role, RotaStatus, ShiftFlag, SwapStatus, SwapType } from '@rota/shared';
import type { EngineInput, MemberMetrics, Finding, Reason } from '../rota/types';
import type { SwapPreview } from '../rota/swap';

// The database tables, written in TypeScript. Drizzle turns this file into
// SQL migrations (bun run db:generate) and gives typed queries.
// Ids are random UUID strings; timestamps are ISO-8601 UTC strings.

const id = () => text('id').primaryKey().$defaultFn(() => crypto.randomUUID());
const now = () => new Date().toISOString();
const createdAt = () => text('created_at').notNull().$defaultFn(now);

export const teams = sqliteTable('teams', {
  id: id(),
  name: text('name').notNull(),
  leadUserId: text('lead_user_id'), // set after the lead's user row exists
  createdAt: createdAt(),
});

export const users = sqliteTable('users', {
  id: id(),
  clerkUserId: text('clerk_user_id').notNull().unique(),
  email: text('email').notNull(),
  role: text('role').$type<Role>().notNull(),
  teamId: text('team_id').references(() => teams.id, { onDelete: 'set null' }),
  createdAt: createdAt(),
});

export const members = sqliteTable(
  'members',
  {
  id: id(),
  teamId: text('team_id').notNull().references(() => teams.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  email: text('email').notNull().unique(), // globally unique: one person, one team
  countryCode: text('country_code').notNull(),
  timezone: text('timezone').notNull(),
  active: integer('active', { mode: 'boolean' }).notNull().default(true),
  userId: text('user_id').references(() => users.id, { onDelete: 'set null' }), // set when they sign up
  color: text('color'), // '#rrggbb', unique per team; always set by the API (nullable only for back-fill)
  invitedAt: text('invited_at'), // last time the lead emailed them an invitation
  createdAt: createdAt(),
  updatedAt: text('updated_at').notNull().$defaultFn(now).$onUpdateFn(now),
  },
  (t) => [uniqueIndex('members_team_color').on(t.teamId, t.color)],
);

export const holidays = sqliteTable(
  'holidays',
  {
    id: id(),
    countryCode: text('country_code').notNull(),
    date: text('date').notNull(), // YYYY-MM-DD local date
    name: text('name').notNull(),
    source: text('source').$type<'nager' | 'google' | 'manual'>().notNull(),
    teamId: text('team_id').references(() => teams.id, { onDelete: 'cascade' }), // manual entries belong to a team
  },
  (t) => [index('holidays_country_date').on(t.countryCode, t.date)],
);

export const holidayFetches = sqliteTable(
  'holiday_fetches',
  {
    countryCode: text('country_code').notNull(),
    year: integer('year').notNull(),
    source: text('source').$type<'nager' | 'google' | 'none'>().notNull(),
    status: text('status').$type<'ok' | 'failed'>().notNull(),
    fetchedAt: text('fetched_at').notNull(),
  },
  (t) => [primaryKey({ columns: [t.countryCode, t.year] })],
);

export type RotaMetrics = {
  metrics: MemberMetrics[];
  peerGroups: Record<number, string[]>;
  fairnessClasses: Record<string, string[]>;
  findings: Finding[];
  spread: { team: number; byClass: Record<string, number> };
};

export const rotas = sqliteTable(
  'rotas',
  {
    id: id(),
    teamId: text('team_id').notNull().references(() => teams.id, { onDelete: 'cascade' }),
    month: text('month').notNull(), // YYYY-MM
    blockHours: integer('block_hours').notNull(),
    headcount: integer('headcount').notNull(),
    status: text('status').$type<RotaStatus>().notNull(),
    algorithmVersion: text('algorithm_version').notNull(),
    inputSnapshot: text('input_snapshot', { mode: 'json' }).$type<EngineInput>(),
    metrics: text('metrics', { mode: 'json' }).$type<RotaMetrics>(),
    generatedAt: text('generated_at').notNull().$defaultFn(now),
  },
  (t) => [uniqueIndex('rotas_team_month').on(t.teamId, t.month)],
);

export const shifts = sqliteTable(
  'shifts',
  {
    id: id(),
    rotaId: text('rota_id').notNull().references(() => rotas.id, { onDelete: 'cascade' }),
    startUtc: text('start_utc').notNull(),
    endUtc: text('end_utc').notNull(),
    dayIndex: integer('day_index').notNull(),
    blockIndex: integer('block_index').notNull(),
    seat: integer('seat').notNull(),
    memberId: text('member_id').references(() => members.id, { onDelete: 'set null' }), // null = gap
    points: real('points').notNull().default(0),
    reason: text('reason', { mode: 'json' }).$type<Reason>().notNull(),
    flags: text('flags', { mode: 'json' }).$type<ShiftFlag[]>().notNull(),
  },
  (t) => [index('shifts_rota').on(t.rotaId, t.startUtc)],
);

export const swapRequests = sqliteTable('swap_requests', {
  id: id(),
  rotaId: text('rota_id').notNull().references(() => rotas.id, { onDelete: 'cascade' }),
  requesterMemberId: text('requester_member_id').notNull(),
  requesterShiftId: text('requester_shift_id').notNull(),
  targetMemberId: text('target_member_id').notNull(),
  targetShiftId: text('target_shift_id'),
  type: text('type').$type<SwapType>().notNull(),
  status: text('status').$type<SwapStatus>().notNull(),
  preview: text('preview', { mode: 'json' }).$type<SwapPreview>(),
  createdAt: createdAt(),
  decidedAt: text('decided_at'),
});

// Row types for use elsewhere, e.g. `UserRow` = one row of `users`.
export type TeamRow = typeof teams.$inferSelect;
export type UserRow = typeof users.$inferSelect;
export type MemberRow = typeof members.$inferSelect;
export type RotaRow = typeof rotas.$inferSelect;
export type ShiftRow = typeof shifts.$inferSelect;
export type SwapRow = typeof swapRequests.$inferSelect;
