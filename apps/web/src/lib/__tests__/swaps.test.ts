import { describe, expect, test } from 'bun:test';
import { impactRows, requestHeadline, spreadChanges } from '../swaps';

const names = { m: 'Maria Lopez', j: 'Jake Turner' };

describe('impactRows', () => {
  test('each person: points before, after and the change', () => {
    expect(impactRows([{ memberId: 'm', before: 20, after: 18.75 }, { memberId: 'j', before: 20, after: 21.25 }], names)).toEqual([
      { memberId: 'm', name: 'Maria Lopez', before: '20.00', after: '18.75', change: '−1.25' },
      { memberId: 'j', name: 'Jake Turner', before: '20.00', after: '21.25', change: '+1.25' },
    ]);
  });
});

describe('spreadChanges', () => {
  test('only the groups whose fairness spread actually changes, plus the team', () => {
    const rows = spreadChanges({ team: 8.56, byClass: { '2': 0, '0+1': 1.63 } }, { team: 8.56, byClass: { '2': 2.5, '0+1': 1.63 } }, 8);
    expect(rows).toEqual([{ label: 'People who can cover 16:00–24:00 UTC', before: '0.00', after: '2.50', worse: true }]);
  });
  test('team-wide change is listed when it moves', () => {
    const rows = spreadChanges({ team: 8, byClass: {} }, { team: 7.5, byClass: {} }, 8);
    expect(rows).toEqual([{ label: 'Whole team', before: '8.00', after: '7.50', worse: false }]);
  });
});

describe('requestHeadline', () => {
  const base = { requester: { id: 'm', name: 'Maria Lopez' }, target: { id: 'j', name: 'Jake Turner' } };
  test('from the point of view of the person reading it', () => {
    expect(requestHeadline({ ...base, type: 'give' }, 'j')).toBe('Maria Lopez asks you to take their shift');
    expect(requestHeadline({ ...base, type: 'trade' }, 'j')).toBe('Maria Lopez wants to trade shifts with you');
    expect(requestHeadline({ ...base, type: 'give' }, 'm')).toBe('You asked Jake Turner to take your shift');
    expect(requestHeadline({ ...base, type: 'trade' }, 'm')).toBe('You offered Jake Turner a trade');
    expect(requestHeadline({ ...base, type: 'give' }, null)).toBe('Maria Lopez → Jake Turner (give away)');
  });
});
