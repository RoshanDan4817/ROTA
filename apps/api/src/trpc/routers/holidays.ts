import { getCountry } from '@rota/shared';
import { TRPCError } from '@trpc/server';
import { and, asc, eq, like, ne, or } from 'drizzle-orm';
import { z } from 'zod';
import { holidays, members } from '../../db/schema';
import { ensureHolidays, REMOVED } from '../../holidays/service';
import { authedProcedure, leadProcedure, router } from '../init';
import type { Ctx } from '../context';

const year = z.number().int().min(2000).max(2100);
const countryCode = z.string().refine((c) => !!getCountry(c), 'Unsupported country');

async function teamCountries(ctx: Ctx & { user: { teamId: string } }): Promise<string[]> {
  const rows = await ctx.db.selectDistinct({ c: members.countryCode }).from(members).where(eq(members.teamId, ctx.user.teamId));
  return rows.map((r) => r.c).sort();
}

export const holidaysRouter = router({
  // Input: { year } · Who: lead
  // Output: per team country { countryCode, source nager|google|none, count, manualCount, failed, fetchedAt }
  // Fetches anything missing or stale (cached 30 days).
  status: leadProcedure.input(z.object({ year })).query(async ({ ctx, input }) => {
    const countries = await teamCountries(ctx);
    const status = await ensureHolidays(ctx.db, countries, input.year, { fetcher: ctx.fetcher, now: ctx.now() });
    const manual = await ctx.db.select().from(holidays).where(and(
      eq(holidays.teamId, ctx.user.teamId), eq(holidays.source, 'manual'), ne(holidays.name, REMOVED), like(holidays.date, `${input.year}-%`),
    ));
    return status.map((s) => ({ ...s, manualCount: manual.filter((m) => m.countryCode === s.countryCode).length }));
  }),

  // Input: { countryCode, year } · Who: any team member
  // Output: [{ id, date, name, source }] — fetched + this team's manual, minus ones the lead removed
  list: authedProcedure.input(z.object({ countryCode, year })).query(async ({ ctx, input }) => {
    const rows = await ctx.db.select().from(holidays).where(and(
      eq(holidays.countryCode, input.countryCode),
      like(holidays.date, `${input.year}-%`),
      or(ne(holidays.source, 'manual'), eq(holidays.teamId, ctx.user.teamId)),
    )).orderBy(asc(holidays.date));
    const removed = new Set(rows.filter((r) => r.name === REMOVED).map((r) => r.date));
    return rows
      .filter((r) => r.name !== REMOVED && !(r.source !== 'manual' && removed.has(r.date)))
      .map(({ id, date, name, source }) => ({ id, date, name, source }));
  }),

  // Input: { year } · Who: lead · Output: same as status, after re-fetching every team country
  refresh: leadProcedure.input(z.object({ year })).mutation(async ({ ctx, input }) => {
    return ensureHolidays(ctx.db, await teamCountries(ctx), input.year, { force: true, fetcher: ctx.fetcher, now: ctx.now() });
  }),

  // Input: { countryCode, date, name } · Who: lead · Output: the new holiday (applies to this team only)
  addManual: leadProcedure
    .input(z.object({ countryCode, date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), name: z.string().trim().min(1).max(80) }))
    .mutation(async ({ ctx, input }) => {
      const [row] = await ctx.db.insert(holidays).values({ ...input, source: 'manual', teamId: ctx.user.teamId }).returning();
      return { id: row!.id, date: row!.date, name: row!.name, source: row!.source };
    }),

  // Input: { id } · Who: lead · Output: { ok: true }
  // Manual holiday → deleted. Fetched holiday → hidden for this team only (other teams still see it).
  remove: leadProcedure.input(z.object({ id: z.string() })).mutation(async ({ ctx, input }) => {
    const [h] = await ctx.db.select().from(holidays).where(eq(holidays.id, input.id));
    if (!h || (h.source === 'manual' && h.teamId !== ctx.user.teamId)) {
      throw new TRPCError({ code: 'NOT_FOUND', message: 'Holiday not found.' });
    }
    if (h.source === 'manual') await ctx.db.delete(holidays).where(eq(holidays.id, h.id));
    else await ctx.db.insert(holidays).values({ countryCode: h.countryCode, date: h.date, name: REMOVED, source: 'manual', teamId: ctx.user.teamId });
    return { ok: true as const };
  }),
});
