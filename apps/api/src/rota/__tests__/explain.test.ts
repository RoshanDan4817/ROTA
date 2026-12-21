import { describe, expect, test } from 'bun:test';
import { explainShift } from '../explain';
import { generateRota } from '../index';
import type { Assignment, EngineInput } from '../types';
import { DEC_2026_HOLIDAYS, SEED_MEMBERS, slotAt } from './fixtures';

const members = new Map(SEED_MEMBERS.map((m) => [m.id, m]));
const input: EngineInput = {
  month: '2026-12', coverage: { blockHours: 8, headcount: 1 }, members: SEED_MEMBERS,
  holidays: DEC_2026_HOLIDAYS, carryOver: {}, locked: [],
};
const rota = generateRota(input).assignments;
const at = (iso: string) => rota.find((a) => a.startUtc === iso)!;

describe('explainShift', () => {
  test('normal shift: winner vs runner-up with their points', () => {
    const a = at('2026-12-02T08:00:00.000Z');
    const [first] = explainShift(a, members);
    const winner = members.get(a.memberId!)!.name;
    const runner = members.get(a.reason.runnerUp!.memberId)!.name;
    expect(first).toBe(`${winner} took this shift with the lowest load: ${a.reason.chosen!.total} points vs ${runner} ${a.reason.runnerUp!.total}.`);
  });

  test('Christmas evening: relaxed quiet hours and holidays are spelled out', () => {
    const lines = explainShift(at('2026-12-25T16:00:00.000Z'), members);
    expect(lines).toContain('Maria Lopez: public holiday (Christmas Day).');
    expect(lines).toContain('Emma Clarke: public holiday (Christmas Day).');
    expect(lines.some((l) => /^Nobody was available outside quiet hours, so the 00:00–05:00 rule was relaxed for (Omar Haddad|Faisal Al-Harbi) \(\d\d:\d\d–\d\d:\d\d local\)\.$/.test(l))).toBe(true);
  });

  test('quiet-hours and rest exclusions read naturally', () => {
    const lines = explainShift(at('2026-12-02T16:00:00.000Z'), members);
    expect(lines).toContain('Lukas Becker: 17:00–01:00 local, inside quiet hours.');
    const restLine = lines.find((l) => l.endsWith('needs 12 h rest between shifts.'));
    if (restLine) expect(restLine).toMatch(/^[A-Z].+: needs 12 h rest between shifts\.$/);
  });

  test('gap: says nobody could take it, then why', () => {
    const gap: Assignment = {
      ...slotAt('2026-12-25T16:00:00.000Z', 8), memberId: null, points: 0, flags: ['COVERAGE_GAP'],
      reason: { excluded: [{ memberId: 'maria', code: 'HOLIDAY', detail: 'Christmas Day' }] },
    };
    expect(explainShift(gap, members)).toEqual(['No one could take this shift.', 'Maria Lopez: public holiday (Christmas Day).']);
  });

  test('only one eligible person', () => {
    const a: Assignment = {
      ...slotAt('2026-12-02T08:00:00.000Z', 8), memberId: 'emma', points: 1, flags: [],
      reason: { chosen: { memberId: 'emma', running: 0, carryOver: 0, slotPoints: 1, total: 1 }, excluded: [] },
    };
    expect(explainShift(a, members)).toEqual(['Emma Clarke was the only eligible member.']);
  });

  test('locked shift explains it was kept, then the original reason', () => {
    const original = at('2026-12-02T08:00:00.000Z');
    const locked: Assignment = { ...original, flags: ['LOCKED'], reason: { ...original.reason, locked: true } };
    const lines = explainShift(locked, members);
    expect(lines[0]).toBe('Kept as is: the shift had already started when the rota was regenerated.');
    expect(lines[1]).toContain('took this shift with the lowest load');
  });

  test('swapped shift starts with who it came from', () => {
    const original = at('2026-12-02T08:00:00.000Z');
    const swapped: Assignment = { ...original, memberId: 'emma', flags: ['SWAPPED'], reason: { ...original.reason, swappedFrom: 'Omar Haddad' } };
    expect(explainShift(swapped, members)[0]).toBe('Swapped from Omar Haddad by agreement.');
  });

  test('a member who has since been removed is named generically', () => {
    const a: Assignment = {
      ...slotAt('2026-12-02T08:00:00.000Z', 8), memberId: 'ghost', points: 1, flags: [],
      reason: { chosen: { memberId: 'ghost', running: 0, carryOver: 0, slotPoints: 1, total: 1 }, excluded: [] },
    };
    expect(explainShift(a, members)[0]).toBe('A former member was the only eligible member.');
  });
});
