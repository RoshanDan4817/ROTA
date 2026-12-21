import { describe, expect, test } from 'bun:test';
import { fmtDay, fmtRange, fmtTime, zoneAbbr } from '../time';

describe('time display', () => {
  test('half-hour zone: 00:00 UTC is 05:30 in India', () => {
    expect(fmtTime('2026-12-01T00:00:00.000Z', 'Asia/Kolkata')).toBe('05:30');
  });

  test('a range that crosses local midnight is marked (+1)', () => {
    expect(fmtRange('2026-12-01T16:00:00.000Z', '2026-12-02T00:00:00.000Z', 'Asia/Kolkata')).toBe('21:30–05:30 IST (+1)');
  });

  test('a range ending exactly at local midnight shows 24:00, not "+1"', () => {
    expect(fmtRange('2026-12-01T16:00:00.000Z', '2026-12-02T00:00:00.000Z', 'Europe/London')).toBe('16:00–24:00 GMT');
  });

  test('daylight saving: London is on BST at the end of March', () => {
    expect(fmtTime('2027-03-29T16:00:00.000Z', 'Europe/London')).toBe('17:00');
    expect(zoneAbbr('2027-03-29T16:00:00.000Z', 'Europe/London')).toBe('BST');
  });

  test('Gulf: Dubai is GST; Riyadh has no common abbreviation, so it falls back to the offset', () => {
    expect(zoneAbbr('2026-12-01T00:00:00.000Z', 'Asia/Dubai')).toBe('GST');
    expect(zoneAbbr('2026-12-01T00:00:00.000Z', 'Asia/Riyadh')).toBe('GMT+3');
  });

  test('day label is in the viewer\'s zone', () => {
    // 22:00 UTC on 1 Dec is already 2 Dec in India
    expect(fmtDay('2026-12-01T22:00:00.000Z', 'Asia/Kolkata')).toBe('Wed 2 Dec');
    expect(fmtDay('2026-12-01T22:00:00.000Z', 'America/New_York')).toBe('Tue 1 Dec');
  });
});
