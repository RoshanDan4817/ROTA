'use client';

import { impactRows, spreadChanges } from '@/lib/swaps';
import type { RouterOutputs } from '@/lib/trpc';
import { ColorDot } from './ui';

export type Preview = RouterOutputs['swaps']['preview'];

/** What a swap would do: whether it's allowed (and why not), warnings, each person's load and fairness. */
export function SwapPreview({ preview, members, blockHours }: {
  preview: Preview;
  members: { id: string; name: string; color: string }[];
  blockHours: number;
}) {
  const names = Object.fromEntries(members.map((m) => [m.id, m.name]));
  const colors = Object.fromEntries(members.map((m) => [m.id, m.color]));
  const rows = impactRows(preview.deltas, names);
  const spreads = spreadChanges(preview.spread.before, preview.spread.after, blockHours);

  return (
    <div className="space-y-4">
      {preview.allowed ? (
        <p className="rounded-md border border-accent/30 bg-accent-soft px-3 py-2 text-[13px] font-medium text-accent">This swap is allowed.</p>
      ) : (
        <div className="rounded-md border border-danger/30 bg-danger-soft px-3 py-2 text-[13px]">
          <p className="font-medium text-danger">This swap isn’t possible</p>
          <ul className="mt-1 list-disc pl-4 text-danger">
            {preview.violations.map((v, i) => (
              <li key={i}>{v.memberId && names[v.memberId] ? `${names[v.memberId]}: ` : ''}{v.detail}</li>
            ))}
          </ul>
        </div>
      )}

      {preview.warnings.length > 0 && (
        <ul className="space-y-1 text-[13px] text-warning">
          {preview.warnings.map((w) => <li key={w}>⚠ {w}</li>)}
        </ul>
      )}

      {rows.length > 0 && (
        <table className="w-full text-[13px]">
          <thead className="text-left text-[12px] text-muted">
            <tr>
              <th className="py-1 font-medium">Load this month</th>
              <th className="py-1 text-right font-medium">Before</th>
              <th className="py-1 text-right font-medium">After</th>
              <th className="py-1 text-right font-medium">Change</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.memberId} className="border-t border-border">
                <td className="py-1.5"><span className="flex items-center gap-2"><ColorDot color={colors[r.memberId]} />{r.name}</span></td>
                <td className="time py-1.5 text-right text-muted">{r.before}</td>
                <td className="time py-1.5 text-right">{r.after}</td>
                <td className="time py-1.5 text-right font-medium">{r.change}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      {spreads.length > 0 ? (
        <div className="text-[12px] text-muted">
          <p className="mb-0.5 font-medium text-text">Fairness (difference in points — lower is fairer)</p>
          {spreads.map((s) => (
            <p key={s.label}>
              {s.label}: <span className="time">{s.before}</span> → <span className={`time font-medium ${s.worse ? 'text-warning' : 'text-accent'}`}>{s.after}</span>
            </p>
          ))}
        </div>
      ) : preview.allowed ? (
        <p className="text-[12px] text-muted">Fairness doesn’t change.</p>
      ) : null}
    </div>
  );
}
