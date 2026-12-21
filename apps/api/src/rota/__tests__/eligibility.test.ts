import { describe, expect, test } from 'bun:test';
import { buildEligibilityCtx, hardExclusion, quietExclusion } from '../eligibility';
import { localDatesSpanned, minutesInLocalWindow, overlapsQuietHours } from '../time';
import type { Slot } from '../types';
import { byId, DEC_2026_HOLIDAYS, slotAt } from './fixtures';

const noCtx = () => buildEligibilityCtx([], new Map());

describe('time helpers', () => {
  test('localDatesSpanned: 16:00–24:00 UTC is two local dates in India', () => {
    expect(localDatesSpanned('2026-12-01T16:00:00.000Z', '2026-12-02T00:00:00.000Z', 'Asia/Kolkata'))
      .toEqual(['2026-12-01', '2026-12-02']);
  });
  test('localDatesSpanned: a slot ending exactly at local midnight stays on one date', () => {
    expect(localDatesSpanned('2026-12-01T16:00:00.000Z', '2026-12-02T00:00:00.000Z', 'Europe/London'))
      .toEqual(['2026-12-01']);
  });
  test('minutesInLocalWindow handles a window that wraps midnight (20:00→08:00)', () => {
    // Asha 05:30–13:30 IST → 05:30–08:00 is inside 20→08 = 150 min
    expect(minutesInLocalWindow('2026-12-02T00:00:00.000Z', '2026-12-02T08:00:00.000Z', 'Asia/Kolkata', 20, 8)).toBe(150);
  });
  test('overlapsQuietHours false when the slot only touches 00:00', () => {
    expect(overlapsQuietHours('2026-12-01T16:00:00.000Z', '2026-12-02T00:00:00.000Z', 'Europe/London')).toBe(false);
  });
});

describe('quiet hours (00:00–05:00 member-local)', () => {
  const early = slotAt('2026-12-01T00:00:00.000Z', 8);
  const late = slotAt('2026-12-01T16:00:00.000Z', 8);

  test('Asha is eligible for 00–08 UTC (05:30–13:30 IST)', () => {
    expect(quietExclusion(byId('asha'), early)).toBeNull();
  });
  test('Omar is excluded for 00–08 UTC (04:00–12:00 Dubai) with his local range', () => {
    expect(quietExclusion(byId('omar'), early)).toEqual({ memberId: 'omar', code: 'QUIET_HOURS', detail: '04:00–12:00 local' });
  });
  test('Emma is eligible for 16–24 UTC in winter (ends exactly at local midnight)', () => {
    expect(quietExclusion(byId('emma'), late)).toBeNull();
  });
  test('Lukas is excluded for 16–24 UTC (17:00–01:00 Berlin)', () => {
    expect(quietExclusion(byId('lukas'), late)?.code).toBe('QUIET_HOURS');
  });
});

describe('daylight saving: US and EU switch on different dates (March 2027)', () => {
  test('20 Mar: Emma still on GMT → 16–24 UTC eligible', () => {
    expect(quietExclusion(byId('emma'), slotAt('2027-03-20T16:00:00.000Z', 8))).toBeNull();
  });
  test('20 Mar: Maria already on EDT (since 14 Mar) → 12:00–20:00, eligible', () => {
    expect(quietExclusion(byId('maria'), slotAt('2027-03-20T16:00:00.000Z', 8))).toBeNull();
  });
  test('29 Mar: Emma now on BST → 17:00–01:00, excluded', () => {
    expect(quietExclusion(byId('emma'), slotAt('2027-03-29T16:00:00.000Z', 8))?.detail).toBe('17:00–01:00 local');
  });
});

describe('hard rules', () => {
  const ctx = () => buildEligibilityCtx(DEC_2026_HOLIDAYS, new Map());

  test('Asha cannot work Christmas Day in India', () => {
    expect(hardExclusion(byId('asha'), slotAt('2026-12-25T08:00:00.000Z', 8), ctx()))
      .toEqual({ memberId: 'asha', code: 'HOLIDAY', detail: 'Christmas Day' });
  });
  test('Jake on 25 Dec 00–08 UTC is fine: that is 24 Dec 16:00–24:00 in Los Angeles', () => {
    expect(hardExclusion(byId('jake'), slotAt('2026-12-25T00:00:00.000Z', 8), ctx())).toBeNull();
  });
  test('Omar has no holiday on 25 Dec (not a UAE public holiday)', () => {
    expect(hardExclusion(byId('omar'), slotAt('2026-12-25T08:00:00.000Z', 8), ctx())).toBeNull();
  });

  test('12h rest: after 00–08 UTC, the next two 8h blocks are excluded', () => {
    const assigned = new Map<string, Slot[]>([['asha', [slotAt('2026-12-01T00:00:00.000Z', 8)]]]);
    const c = buildEligibilityCtx([], assigned);
    expect(hardExclusion(byId('asha'), slotAt('2026-12-01T08:00:00.000Z', 8), c)?.code).toBe('REST');
    expect(hardExclusion(byId('asha'), slotAt('2026-12-01T16:00:00.000Z', 8), c)?.code).toBe('REST');
  });
  test('12h rest: a slot starting exactly 12h after the last one ends is allowed', () => {
    const assigned = new Map<string, Slot[]>([['asha', [slotAt('2026-12-01T00:00:00.000Z', 8)]]]);
    expect(hardExclusion(byId('asha'), slotAt('2026-12-01T20:00:00.000Z', 4), buildEligibilityCtx([], assigned))).toBeNull();
  });
  test('12h rest also applies backwards (a later shift already assigned)', () => {
    const assigned = new Map<string, Slot[]>([['asha', [slotAt('2026-12-02T00:00:00.000Z', 8)]]]);
    expect(hardExclusion(byId('asha'), slotAt('2026-12-01T08:00:00.000Z', 8), buildEligibilityCtx([], assigned))?.code).toBe('REST');
  });

  test('inactive is checked first, even on a holiday', () => {
    const asha = { ...byId('asha'), active: false };
    expect(hardExclusion(asha, slotAt('2026-12-25T08:00:00.000Z', 8), ctx())?.code).toBe('INACTIVE');
  });
  test('no rules hit → null', () => {
    expect(hardExclusion(byId('emma'), slotAt('2026-12-02T08:00:00.000Z', 8), noCtx())).toBeNull();
  });
});
