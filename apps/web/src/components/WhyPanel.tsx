'use client';

import { getCountry } from '@rota/shared';
import { fmtDay, fmtRange } from '@/lib/time';
import { Drawer } from './Drawer';
import type { RotaData, RotaShift } from './RotaGrid';
import { Badge, ColorDot } from './ui';

/** "Why did this shift go to this person?" — the API's explanation, plus the times on every relevant clock. */
export function WhyPanel({ data, shift, viewerZone, onClose }: {
  data: RotaData; shift: RotaShift | null; viewerZone: string; onClose: () => void;
}) {
  const member = shift?.memberId ? data.members.find((m) => m.id === shift.memberId) : undefined;
  const [decision, ...reasons] = shift?.explanation ?? [];
  return (
    <Drawer open={!!shift} title="Why this shift" onClose={onClose}>
      {shift && (
        <div className="space-y-5">
          <section>
            <p className="flex items-center gap-2 text-[16px] font-semibold">{member && <ColorDot color={member.color} size={12} />}{member ? member.name : 'Uncovered'}</p>
            {member && (
              <p className="text-[12px] text-muted">
                {getCountry(member.countryCode)?.name} · {member.timezone.replace(/_/g, ' ')}
              </p>
            )}
            <div className="mt-2 flex flex-wrap gap-1.5">
              {shift.flags.includes('QUIET_HOURS_RELAXED') && <Badge tone="warning">Quiet hours relaxed</Badge>}
              {shift.flags.includes('COVERAGE_GAP') && <Badge tone="danger">Uncovered</Badge>}
              {shift.flags.includes('SWAPPED') && <Badge tone="accent">Swapped</Badge>}
              {shift.flags.includes('LOCKED') && <Badge>Kept on regeneration</Badge>}
              {member && <Badge>{shift.points} points</Badge>}
            </div>
          </section>

          <section>
            <h3 className="mb-1.5 text-[11px] font-medium uppercase tracking-wide text-subtle">When</h3>
            <dl className="time grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-[13px]">
              <dt className="text-muted">UTC</dt>
              <dd>{fmtDay(shift.startUtc, 'UTC')} · {fmtRange(shift.startUtc, shift.endUtc, 'UTC')}</dd>
              {member && (<>
                <dt className="text-muted">{member.name.split(' ')[0]}</dt>
                <dd>{fmtDay(shift.startUtc, member.timezone)} · {fmtRange(shift.startUtc, shift.endUtc, member.timezone)}</dd>
              </>)}
              <dt className="text-muted">You</dt>
              <dd>{fmtDay(shift.startUtc, viewerZone)} · {fmtRange(shift.startUtc, shift.endUtc, viewerZone)}</dd>
            </dl>
          </section>

          <section>
            <h3 className="mb-1.5 text-[11px] font-medium uppercase tracking-wide text-subtle">Decision</h3>
            <p className="text-[13px]">{decision}</p>
            {reasons.length > 0 && (
              <ul className="mt-3 space-y-1.5 border-l-2 border-border pl-3 text-[13px] text-muted">
                {reasons.map((r, i) => <li key={i}>{r}</li>)}
              </ul>
            )}
          </section>
        </div>
      )}
    </Drawer>
  );
}
