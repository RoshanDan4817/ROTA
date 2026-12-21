import { describe, expect, test } from 'bun:test';
import { carryOverFrom } from '../carryOver';
import { generateRota } from '../index';
import { fairnessClasses, peerGroups } from '../peerGroups';
import type { EngineInput, MemberMetrics } from '../types';
import { byId, DEC_2026_HOLIDAYS, SEED_MEMBERS } from './fixtures';

const DEFAULT = { blockHours: 8, headcount: 1 } as const;
const input = (over: Partial<EngineInput> = {}): EngineInput => ({
  month: '2026-12', coverage: DEFAULT, members: SEED_MEMBERS, holidays: DEC_2026_HOLIDAYS, carryOver: {}, locked: [], ...over,
});

describe('peer groups: who can cover each block in daytime', () => {
  test('December: 00–08 India + LA, 08–16 India/Gulf/Europe, 16–24 US + UK', () => {
    expect(peerGroups('2026-12', DEFAULT, SEED_MEMBERS)).toEqual({
      0: ['asha', 'jake', 'rohan'],
      1: ['asha', 'emma', 'faisal', 'lukas', 'omar', 'rohan'],
      2: ['emma', 'jake', 'maria'],
    });
  });
  test('July: UK summer time pushes 16–24 UTC to 17:00–01:00, so Emma drops out', () => {
    expect(peerGroups('2027-07', DEFAULT, SEED_MEMBERS)[2]).not.toContain('emma');
  });
  test('inactive members are in no group', () => {
    const members = SEED_MEMBERS.map((m) => (m.id === 'maria' ? { ...m, active: false } : m));
    expect(peerGroups('2026-12', DEFAULT, members)[2]).toEqual(['emma', 'jake']);
  });
});

describe('fairness classes: people who can cover exactly the same blocks', () => {
  test('December sample team', () => {
    const groups = peerGroups('2026-12', DEFAULT, SEED_MEMBERS);
    expect(fairnessClasses(groups, SEED_MEMBERS)).toEqual({
      '0+1': ['asha', 'rohan'],
      '0+2': ['jake'],
      '1': ['faisal', 'lukas', 'omar'],
      '1+2': ['emma'],
      '2': ['maria'],
    });
  });
});

describe('generateRota', () => {
  const result = generateRota(input());

  test('returns assignments, metrics for every member, groups and version', () => {
    expect(result.algorithmVersion).toBe('greedy-v1');
    expect(result.assignments).toHaveLength(93);
    expect(result.metrics.map((m) => m.memberId).sort()).toEqual(SEED_MEMBERS.map((m) => m.id).sort());
  });

  test('metrics add up to the assignments', () => {
    const total = result.assignments.reduce((s, a) => s + a.points, 0);
    expect(result.metrics.reduce((s, m) => s + m.points, 0)).toBeCloseTo(total, 5);
    expect(result.metrics.reduce((s, m) => s + m.shifts, 0)).toBe(93);
    const omar = result.metrics.find((m) => m.memberId === 'omar')!;
    expect(omar.relaxedCount).toBe(1); // Christmas evening
  });

  test('within each fairness class, load differs by at most one shift', () => {
    for (const [key, ids] of Object.entries(result.fairnessClasses)) {
      if (ids.length < 2) continue;
      const heaviest = Math.max(...result.assignments.filter((a) => a.memberId && ids.includes(a.memberId)).map((a) => a.points));
      expect(result.spread.byClass[key]!).toBeLessThanOrEqual(heaviest);
    }
  });

  test('flags 00–08 UTC: only India + LA can cover it and they carry more than the rest', () => {
    const f = result.findings.find((x) => x.blockIndex === 0);
    expect(f?.type).toBe('STRUCTURAL_IMBALANCE');
    expect(f!.memberIds).toEqual(['asha', 'jake', 'rohan']);
    expect(f!.message).toMatch(/^Only 3 people can cover 00:00–08:00 UTC\. They carry \d+% of the month\.$/);
    expect(f!.suggestions[0]).toBe('Add a member whose daytime covers 00:00–08:00 UTC.');
  });

  test('5-person team: the US pair is flagged for 16–24 UTC', () => {
    const five = ['asha', 'omar', 'lukas', 'maria', 'jake'].map(byId);
    const f = generateRota(input({ members: five })).findings.find((x) => x.blockIndex === 2);
    expect(f?.memberIds).toEqual(['jake', 'maria']);
    expect(f!.message).toContain('16:00–24:00 UTC'); // not "16:00–00:00"
  });
});

describe('carry-over into next month', () => {
  test('half the difference from your class mean', () => {
    const m = (memberId: string, points: number, peerMean: number): MemberMetrics => ({
      memberId, points, peerMean, shifts: 0, hours: 0, weekendShifts: 0, nightHours: 0, relaxedCount: 0, carryOver: 0,
    });
    expect(carryOverFrom([m('a', 14, 12), m('b', 10, 12)])).toEqual({ a: 1, b: -1 });
  });

  test('India is not penalised for load only it could carry', () => {
    const next = carryOverFrom(generateRota(input()).metrics);
    expect(Math.abs(next.asha!)).toBeLessThan(1);
    expect(Math.abs(next.rohan!)).toBeLessThan(1);
  });
});
