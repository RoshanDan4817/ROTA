'use client';

import { DateTime } from 'luxon';
import { useMemo } from 'react';
import { blockLabel, buildGrid, shortNames } from '@/lib/rotaGrid';
import { fmtRange } from '@/lib/time';
import type { RouterOutputs } from '@/lib/trpc';

export type RotaData = NonNullable<RouterOutputs['rota']['get']>;
export type RotaShift = RotaData['shifts'][number];

const hh = (h: number) => `${String(h).padStart(2, '0')}:00`;

/**
 * The month at a glance. Rows are UTC days, columns are UTC blocks.
 * zoneMode 'viewer'  → column headers show the viewer's local times
 * zoneMode 'member'  → each cell shows that member's own local time
 */
export function RotaGrid({ data, zoneMode, viewerZone, highlightMemberId, selectedId, onSelect }: {
  data: RotaData;
  zoneMode: 'viewer' | 'member';
  viewerZone: string;
  highlightMemberId?: string | null;
  selectedId?: string | null;
  onSelect?: (shiftId: string) => void;
}) {
  const { blockHours } = data.rota.coverage;
  const rows = useMemo(() => buildGrid(data.shifts, blockHours), [data.shifts, blockHours]);
  const names = useMemo(() => shortNames(data.members), [data.members]);
  const zoneOf = useMemo(() => new Map(data.members.map((m) => [m.id, m.timezone])), [data.members]);
  const colorOf = useMemo(() => new Map(data.members.map((m) => [m.id, m.color])), [data.members]);
  const blocks = 24 / blockHours;
  const firstDay = rows[0]?.dayStartUtc;

  return (
    <div className="overflow-x-auto rounded-md border border-border bg-surface">
      <table className="w-full min-w-[640px] border-collapse text-[13px]">
        <thead className="sticky top-0 z-10 bg-surface">
          <tr className="border-b border-border">
            <th className="sticky left-0 z-10 w-28 bg-surface px-3 py-2 text-left text-[11px] font-medium uppercase tracking-wide text-subtle">Day (UTC)</th>
            {Array.from({ length: blocks }, (_, b) => (
              <th key={b} className="px-3 py-2 text-left font-normal">
                <div className="time text-[12px] font-medium text-text">{hh(b * blockHours)}–{hh((b + 1) * blockHours)} UTC</div>
                {zoneMode === 'viewer' && firstDay && (
                  <div className="time text-[11px] text-subtle">{blockLabel(firstDay, b, blockHours, viewerZone)}</div>
                )}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => {
            const day = DateTime.fromISO(row.dayStartUtc, { zone: 'utc' });
            const weekend = day.weekday >= 6;
            return (
              <tr key={row.dayIndex} className={`border-b border-border last:border-0 ${weekend ? 'bg-sunken/50' : ''}`}>
                <th className={`sticky left-0 z-[1] px-3 py-1.5 text-left font-normal ${weekend ? 'bg-[#f8f8f9]' : 'bg-surface'}`}>
                  <span className="time text-[12px] text-muted">{day.toFormat('ccc d')}</span>
                </th>
                {row.cells.map((cell) => (
                  <td key={cell.blockIndex} className="px-1.5 py-1 align-top">
                    <div className="flex flex-col gap-1">
                      {cell.shifts.map((s) => (
                        <ShiftCell
                          key={s.id}
                          s={s}
                          name={s.memberId ? names[s.memberId] ?? 'Former member' : null}
                          color={s.memberId ? colorOf.get(s.memberId) : undefined}
                          localRange={zoneMode === 'member' && s.memberId ? fmtRange(s.startUtc, s.endUtc, zoneOf.get(s.memberId) ?? 'UTC') : null}
                          dim={!!highlightMemberId && s.memberId !== highlightMemberId}
                          selected={selectedId === s.id}
                          onClick={onSelect ? () => onSelect(s.id) : undefined}
                        />
                      ))}
                    </div>
                  </td>
                ))}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function ShiftCell({ s, name, color, localRange, dim, selected, onClick }: {
  s: RotaShift; name: string | null; color?: string; localRange: string | null; dim: boolean; selected: boolean; onClick?: () => void;
}) {
  const gap = s.flags.includes('COVERAGE_GAP');
  const relaxed = s.flags.includes('QUIET_HOURS_RELAXED');
  const swapped = s.flags.includes('SWAPPED');
  const locked = s.flags.includes('LOCKED');
  // Member colour = 3 px stripe + light tint. Gaps stay red/dashed, relaxed shifts keep an amber outline + label.
  const tone = gap
    ? 'border-dashed border-danger/50 bg-danger-soft text-danger'
    : relaxed
      ? 'border-warning/70 border-l-[3px]'
      : 'border-border border-l-[3px]';
  const style = !gap && color ? { borderLeftColor: color, background: `${color}14` } : undefined;
  const Tag = onClick ? 'button' : 'div';
  return (
    <Tag
      onClick={onClick}
      style={style}
      className={`w-full rounded border px-2 py-1 text-left transition ${tone} ${dim ? 'opacity-30' : ''} ${locked ? 'opacity-70' : ''} ${selected ? 'ring-2 ring-accent' : ''} ${onClick ? 'hover:border-border-strong' : ''}`}
      title={relaxed ? 'Quiet hours relaxed — see why' : undefined}
    >
      <div className="flex items-center justify-between gap-2">
        <span className={`truncate ${gap ? 'font-medium' : ''}`}>{gap ? 'Uncovered' : name}</span>
        {swapped && <span className="shrink-0 text-[10px] font-medium uppercase tracking-wide text-accent">Swapped</span>}
      </div>
      {localRange && <div className="time truncate text-[11px] text-muted">{localRange}</div>}
      {relaxed && <div className="text-[11px] font-medium text-warning">⚠ Quiet hours relaxed</div>}
    </Tag>
  );
}
