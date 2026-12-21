import { describe, expect, test } from 'bun:test';
import { buildEligibilityCtx, hardExclusion } from '../eligibility';
import { assign } from '../generate';
import type { Assignment, EngineInput, LockedAssignment, MemberInput, Slot } from '../types';
import { byId, DEC_2026_HOLIDAYS, SEED_MEMBERS } from './fixtures';

const decInput = (over: Partial<EngineInput> = {}): EngineInput => ({
  month: '2026-12',
  coverage: { blockHours: 8, headcount: 1 },
  members: SEED_MEMBERS,
  holidays: DEC_2026_HOLIDAYS,
  carryOver: {},
  locked: [],
  ...over,
});

describe('assign (greedy rota)', () => {
  test('same input → same rota (deterministic)', () => {
    expect(assign(decInput())).toEqual(assign(decInput()));
  });

  test('fills every December slot for the 8-person sample team', () => {
    const rota = assign(decInput());
    expect(rota).toHaveLength(93);
    expect(rota.filter((a) => a.memberId === null)).toHaveLength(0);
  });

  test('no assignment breaks a hard rule (holiday, 12 h rest)', () => {
    const rota = assign(decInput());
    for (const a of rota) {
      if (!a.memberId) continue;
      const others = new Map<string, Slot[]>([[a.memberId, rota.filter((o) => o.memberId === a.memberId && o !== a)]]);
      const ctx = buildEligibilityCtx(DEC_2026_HOLIDAYS, others);
      expect(hardExclusion(byId(a.memberId), a, ctx)).toBeNull();
    }
  });

  test('Christmas evening (25 Dec 16–24 UTC): US + UK are on holiday, so a Gulf member covers it with quiet hours relaxed', () => {
    const slot = assign(decInput()).find((a) => a.startUtc === '2026-12-25T16:00:00.000Z')!;
    expect(['omar', 'faisal']).toContain(slot.memberId!);
    expect(slot.flags).toContain('QUIET_HOURS_RELAXED');
    const holidayIds = slot.reason.excluded.filter((e) => e.code === 'HOLIDAY').map((e) => e.memberId);
    expect(holidayIds).toEqual(expect.arrayContaining(['maria', 'jake', 'emma']));
  });

  test('every filled slot records who won and why', () => {
    const a = assign(decInput())[0]!;
    expect(a.reason.chosen?.memberId).toBe(a.memberId!);
    expect(a.reason.chosen!.total).toBeCloseTo(a.reason.chosen!.running + a.reason.chosen!.carryOver + a.reason.chosen!.slotPoints);
  });

  test('team too small: 1 person, 3 per block → no crash, never double-booked, extra seats are gaps', () => {
    const solo = [byId('asha')];
    const rota = assign(decInput({ members: solo, coverage: { blockHours: 8, headcount: 3 } }));
    const seen = new Set<string>();
    for (const a of rota) {
      if (!a.memberId) continue;
      const key = `${a.startUtc}|${a.memberId}`;
      expect(seen.has(key)).toBe(false);
      seen.add(key);
    }
    for (const a of rota.filter((x) => x.seat > 0)) {
      expect(a.memberId).toBeNull();
      expect(a.flags).toEqual(['COVERAGE_GAP']);
    }
  });

  test('a gap lists everyone who was excluded and why', () => {
    const rota = assign(decInput({ members: [byId('asha')] }));
    const gap = rota.find((a) => a.memberId === null)!;
    expect(gap.reason.excluded.length).toBeGreaterThan(0);
  });

  test('locked (already started) shifts are kept and count toward that person\'s load', () => {
    const base = assign(decInput());
    const locked: LockedAssignment[] = base.slice(0, 3).map((a) => ({
      ...a, memberId: 'lukas', flags: [], reason: { excluded: [] },
    }));
    const rota = assign(decInput({ locked }));
    for (let i = 0; i < 3; i++) {
      expect(rota[i]!.memberId).toBe('lukas');
      expect(rota[i]!.flags).toContain('LOCKED');
      expect(rota[i]!.reason.locked).toBe(true);
    }
    const nextLukas = rota.slice(3).find((a) => a.memberId === 'lukas');
    if (nextLukas) expect(nextLukas.reason.chosen!.running).toBeGreaterThanOrEqual(3);
  });

  test('carry-over: a member who carried extra last month gets fewer shifts this month', () => {
    const count = (r: Assignment[], id: string) => r.filter((a) => a.memberId === id).length;
    const normal = count(assign(decInput()), 'omar');
    const penalised = count(assign(decInput({ carryOver: { omar: 3 } })), 'omar');
    expect(penalised).toBeLessThan(normal);
  });

  test('ties are broken in a different order each month', () => {
    const twin = (id: string): MemberInput => ({ id, name: id, countryCode: 'IN', timezone: 'Asia/Kolkata', active: true });
    const input = (month: string): EngineInput => ({
      month, coverage: { blockHours: 12, headcount: 1 }, members: [twin('a'), twin('b')], holidays: [], carryOver: {}, locked: [],
    });
    expect(assign(input('2026-12'))[0]!.memberId).not.toBe(assign(input('2027-01'))[0]!.memberId);
  });
});
