import { describe, expect, test } from 'bun:test';
import { generateRota } from '../index';
import { previewSwap, type SwapState } from '../swap';
import type { Assignment } from '../types';
import { DEC_2026_HOLIDAYS, SEED_MEMBERS } from './fixtures';

const base = {
  month: '2026-12', coverage: { blockHours: 8, headcount: 1 } as const,
  members: SEED_MEMBERS, holidays: DEC_2026_HOLIDAYS, carryOver: {},
};
const assignments = generateRota({ ...base, locked: [] }).assignments.map((a, i) => ({ ...a, id: `s${i}` }));
const state = (nowUtc = '2026-11-30T00:00:00.000Z'): SwapState => ({ ...base, assignments, nowUtc });

const H12 = 12 * 3_600_000;
/** True if `memberId` has no shift within 12 h of `shift` (ignoring `except`). */
const restClear = (memberId: string, shift: Assignment, except?: string) =>
  assignments.every((o) => o.memberId !== memberId || (o as { id: string }).id === except ||
    Date.parse(shift.startUtc) >= Date.parse(o.endUtc) + H12 || Date.parse(o.startUtc) >= Date.parse(shift.endUtc) + H12);
const shiftsOf = (id: string, block?: number) => assignments.filter((a) => a.memberId === id && (block === undefined || a.blockIndex === block));

describe('previewSwap', () => {
  test('give-away to a colleague who can take it: allowed, loads move, one change to apply', () => {
    const shift = shiftsOf('maria', 2).find((s) => restClear('jake', s))!;
    const p = previewSwap(state(), { requesterMemberId: 'maria', shiftId: shift.id, targetMemberId: 'jake' });
    expect(p.allowed).toBe(true);
    expect(p.violations).toEqual([]);
    const maria = p.deltas.find((d) => d.memberId === 'maria')!;
    const jake = p.deltas.find((d) => d.memberId === 'jake')!;
    expect(maria.after).toBeLessThan(maria.before);
    expect(jake.after).toBeGreaterThan(jake.before);
    expect(p.apply).toEqual([{ shiftId: shift.id, memberId: 'jake', points: expect.any(Number) }]);
  });

  test('giving an evening UTC shift to Asha is blocked: 21:30–05:30 in India is quiet hours', () => {
    const shift = shiftsOf('maria', 2).find((s) => restClear('asha', s))!;
    const p = previewSwap(state(), { requesterMemberId: 'maria', shiftId: shift.id, targetMemberId: 'asha' });
    expect(p.allowed).toBe(false);
    expect(p.violations[0]).toMatchObject({ memberId: 'asha', shiftId: shift.id, code: 'QUIET_HOURS', detail: '21:30–05:30 local' });
  });

  test('cannot hand a Christmas Day shift to Emma (UK public holiday)', () => {
    const shift = assignments.find((a) => a.startUtc === '2026-12-25T08:00:00.000Z')!;
    const p = previewSwap(state(), { requesterMemberId: shift.memberId!, shiftId: shift.id, targetMemberId: 'emma' });
    expect(p.allowed).toBe(false);
    expect(p.violations[0]).toMatchObject({ memberId: 'emma', code: 'HOLIDAY', detail: 'Christmas Day' });
  });

  test('trade: both shifts change hands and the load changes add up', () => {
    const mine = shiftsOf('maria', 2)[0]!;
    const theirs = shiftsOf('jake', 2).find((s) => Math.abs(s.dayIndex - mine.dayIndex) >= 3)!;
    const p = previewSwap(state(), { requesterMemberId: 'maria', shiftId: mine.id, targetMemberId: 'jake', targetShiftId: theirs.id });
    expect(p.apply.map((x) => x.shiftId).sort()).toEqual([mine.id, theirs.id].sort());
    const movedBefore = mine.points + theirs.points;
    const movedAfter = p.apply.reduce((s, x) => s + x.points, 0);
    const deltaSum = p.deltas.reduce((s, d) => s + (d.after - d.before), 0);
    expect(deltaSum).toBeCloseTo(movedAfter - movedBefore, 5);
  });

  test('spread before and after are reported', () => {
    const shift = shiftsOf('maria', 2).find((s) => restClear('jake', s))!;
    const p = previewSwap(state(), { requesterMemberId: 'maria', shiftId: shift.id, targetMemberId: 'jake' });
    expect(p.spread.before.team).toBeGreaterThan(0);
    expect(typeof p.spread.after.byClass['2']).toBe('number');
  });

  test('a shift that has already started cannot be swapped', () => {
    const shift = shiftsOf('maria', 2)[0]!;
    const p = previewSwap(state('2026-12-31T00:00:00.000Z'), { requesterMemberId: 'maria', shiftId: shift.id, targetMemberId: 'jake' });
    expect(p.violations.map((v) => v.code)).toContain('PAST');
    expect(p.allowed).toBe(false);
  });

  test('you can only offer your own shift', () => {
    const shift = shiftsOf('maria', 2)[0]!;
    const p = previewSwap(state(), { requesterMemberId: 'jake', shiftId: shift.id, targetMemberId: 'emma' });
    expect(p.violations[0]!.code).toBe('NOT_OWNER');
  });

  test('you cannot swap with yourself', () => {
    const shift = shiftsOf('maria', 2)[0]!;
    const p = previewSwap(state(), { requesterMemberId: 'maria', shiftId: shift.id, targetMemberId: 'maria' });
    expect(p.violations[0]!.code).toBe('SAME_MEMBER');
  });

  test('a soft cost is a warning, not a block', () => {
    const shift = shiftsOf('maria', 2).find((s) => restClear('emma', s))!; // Emma: 16:00–24:00 London = evening hours
    const p = previewSwap(state(), { requesterMemberId: 'maria', shiftId: shift.id, targetMemberId: 'emma' });
    expect(p.allowed).toBe(true);
    expect(p.warnings.some((w) => w.startsWith('Emma Clarke takes 4 evening/early hours'))).toBe(true);
  });
});
