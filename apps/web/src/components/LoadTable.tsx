'use client';

import { classLabel } from '@/lib/dashboard';
import type { RotaData } from './RotaGrid';
import { ColorDot } from './ui';

/**
 * Per-person load for the month, grouped by fairness class (people who can
 * cover the same blocks), because that's who fairness is judged against.
 */
export function LoadTable({ data }: { data: RotaData }) {
  const byId = new Map(data.metrics.map((m) => [m.memberId, m]));
  const members = new Map(data.members.map((m) => [m.id, m]));
  const max = Math.max(1, ...data.metrics.map((m) => m.points));
  const classes = Object.entries(data.fairnessClasses).sort((a, b) => a[0].localeCompare(b[0]));
  const { blockHours } = data.rota.coverage;
  const fmt = (n: number) => (Math.round(n * 100) / 100).toString();

  return (
    <div className="overflow-x-auto rounded-md border border-border bg-surface">
      <table className="w-full min-w-[820px] text-[13px]">
        <thead className="border-b border-border bg-sunken/50 text-left text-[12px] text-muted">
          <tr>
            <th className="px-4 py-2 font-medium">Member</th>
            <th className="px-3 py-2 text-right font-medium">Shifts</th>
            <th className="px-3 py-2 text-right font-medium">Hours</th>
            <th className="px-3 py-2 text-right font-medium" title="Shifts touching their own weekend">Weekend</th>
            <th className="px-3 py-2 text-right font-medium" title="Hours between 20:00 and 08:00 their time">Night h</th>
            <th className="px-3 py-2 text-right font-medium" title="Shifts where quiet hours had to be relaxed">Relaxed</th>
            <th className="px-3 py-2 text-right font-medium" title="Adjustment carried in from last month">Carry-over</th>
            <th className="px-3 py-2 text-right font-medium">Points</th>
            <th className="w-[28%] px-4 py-2 font-medium">Load</th>
          </tr>
        </thead>
        {classes.map(([key, ids]) => (
          <tbody key={key} className="border-b border-border last:border-0">
            <tr className="bg-sunken/30">
              <td colSpan={9} className="px-4 py-1.5 text-[12px] text-muted">
                <span className="font-medium text-text">Can cover {classLabel(key, blockHours)}</span>
                {ids.length > 1 && <> · difference within this group: <span className="time">{fmt(data.spread.byClass[key] ?? 0)}</span> points</>}
              </td>
            </tr>
            {ids.map((id) => {
              const m = byId.get(id);
              const member = members.get(id);
              if (!m || !member) return null;
              return (
                <tr key={id} className="border-t border-border/60">
                  <td className="px-4 py-2"><span className="flex items-center gap-2"><ColorDot color={member.color} />{member.name}</span></td>
                  <td className="time px-3 py-2 text-right">{m.shifts}</td>
                  <td className="time px-3 py-2 text-right">{m.hours}</td>
                  <td className="time px-3 py-2 text-right">{m.weekendShifts}</td>
                  <td className="time px-3 py-2 text-right">{fmt(m.nightHours)}</td>
                  <td className={`time px-3 py-2 text-right ${m.relaxedCount ? 'text-warning' : ''}`}>{m.relaxedCount}</td>
                  <td className="time px-3 py-2 text-right text-muted">{m.carryOver > 0 ? '+' : ''}{fmt(m.carryOver)}</td>
                  <td className="time px-3 py-2 text-right font-medium">{fmt(m.points)}</td>
                  <td className="px-4 py-2">
                    <div className="relative h-2.5 rounded-sm bg-sunken" title={`${fmt(m.points)} points · group average ${fmt(m.peerMean)}`}>
                      <div className="absolute inset-y-0 left-0 rounded-sm" style={{ width: `${(m.points / max) * 100}%`, background: member.color }} />
                      {ids.length > 1 && (
                        <div className="absolute -inset-y-0.5 w-px bg-text/60" style={{ left: `${(m.peerMean / max) * 100}%` }} aria-hidden />
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        ))}
      </table>
    </div>
  );
}
