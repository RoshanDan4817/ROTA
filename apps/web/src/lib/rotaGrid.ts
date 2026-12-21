import { DateTime } from 'luxon';
import { fmtRange } from './time';

// Shapes the API's flat list of shifts into the month grid:
// rows = UTC days, columns = UTC blocks, each cell = the seats in that block.

export interface GridShift {
  id: string;
  dayIndex: number;
  blockIndex: number;
  seat: number;
  memberId: string | null;
  startUtc: string;
  endUtc: string;
}

export interface GridRow<S extends GridShift> {
  dayIndex: number;
  dayStartUtc: string; // 00:00 UTC of that day
  cells: { blockIndex: number; shifts: S[] }[];
}

export function buildGrid<S extends GridShift>(shifts: S[], blockHours: number): GridRow<S>[] {
  const blocks = 24 / blockHours;
  const byDay = new Map<number, GridRow<S>>();
  for (const s of shifts) {
    let row = byDay.get(s.dayIndex);
    if (!row) {
      const dayStart = DateTime.fromISO(s.startUtc, { zone: 'utc' }).startOf('day').toISO()!;
      row = { dayIndex: s.dayIndex, dayStartUtc: dayStart, cells: Array.from({ length: blocks }, (_, b) => ({ blockIndex: b, shifts: [] })) };
      byDay.set(s.dayIndex, row);
    }
    row.cells[s.blockIndex]?.shifts.push(s);
  }
  for (const row of byDay.values()) for (const c of row.cells) c.shifts.sort((a, b) => a.seat - b.seat);
  return [...byDay.values()].sort((a, b) => a.dayIndex - b.dayIndex);
}

/** A UTC block as seen on a clock, e.g. block 0 of 8 h in India → '05:30–13:30 IST'. */
export function blockLabel(dayStartUtc: string, blockIndex: number, blockHours: number, zone: string): string {
  const start = DateTime.fromISO(dayStartUtc, { zone: 'utc' }).plus({ hours: blockIndex * blockHours });
  return fmtRange(start.toISO()!, start.plus({ hours: blockHours }).toISO()!, zone);
}

/** Compact names for grid cells: first name, plus last initial when two people share a first name. */
export function shortNames(members: { id: string; name: string }[]): Record<string, string> {
  const first = (n: string) => n.trim().split(/\s+/)[0] ?? n;
  const counts = new Map<string, number>();
  for (const m of members) counts.set(first(m.name), (counts.get(first(m.name)) ?? 0) + 1);
  const out: Record<string, string> = {};
  for (const m of members) {
    const parts = m.name.trim().split(/\s+/);
    const f = first(m.name);
    out[m.id] = (counts.get(f) ?? 0) > 1 && parts.length > 1 ? `${f} ${parts.at(-1)![0]}.` : f;
  }
  return out;
}
