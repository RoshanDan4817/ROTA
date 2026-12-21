'use client';

import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { useState } from 'react';
import { Attention } from '@/components/Attention';
import { GenerateDialog } from '@/components/GenerateDialog';
import type { RotaData } from '@/components/RotaGrid';
import { MonthPicker, useMonth } from '@/components/MonthPicker';
import { Empty, ErrorState, Loading } from '@/components/States';
import { Badge, Button, Card, ColorDot, PageHeader } from '@/components/ui';
import { upcoming } from '@/lib/dashboard';
import { fmtDay, fmtMonth, fmtRange } from '@/lib/time';
import { useTRPC } from '@/lib/trpc';
import { useNow } from '@/lib/useNow';
import { useViewerZone } from '@/lib/viewerZone';

export default function DashboardPage() {
  const trpc = useTRPC();
  const month = useMonth();
  const { zone } = useViewerZone();
  const now = useNow();
  const dash = useQuery(trpc.rota.dashboard.queryOptions({ month }));
  const rota = useQuery(trpc.rota.get.queryOptions({ month }));
  const [generating, setGenerating] = useState(false);

  const d = dash.data;
  const classSpreads = Object.values(rota.data?.spread.byClass ?? {});
  const withinMax = classSpreads.length ? Math.max(...classSpreads) : 0;
  const q = `?month=${month}`;

  return (
    <>
      <PageHeader title="Dashboard" description={`On-call overview for ${fmtMonth(month)}.`} actions={<MonthPicker />} />

      {dash.isPending ? (
        <Loading rows={6} label="Loading dashboard" />
      ) : dash.error ? (
        <ErrorState error={dash.error} onRetry={() => dash.refetch()} />
      ) : d!.status === 'none' ? (
        <div className="space-y-4">
          <Empty title={`No rota for ${fmtMonth(month)} yet`} action={<Button variant="primary" onClick={() => setGenerating(true)}>Generate rota</Button>}>
            Generating uses your team, their time zones and public holidays to spread the month’s shifts as evenly as possible. You can review it before publishing.
          </Empty>
          <Attention findings={[]} holidayWarnings={d!.holidayWarnings} />
        </div>
      ) : (
        <div className="space-y-6">
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Stat label="Rota" href={`/rota${q}`}
              value={d!.status === 'published' ? 'Published' : 'Draft'}
              tone={d!.status === 'published' ? 'accent' : 'warning'}
              note={d!.generatedAt ? `Generated ${new Date(d!.generatedAt).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}` : undefined} />
            <Stat label="Coverage" href={`/rota${q}`}
              value={`${d!.filledPct}%`}
              tone={d!.gaps ? 'danger' : 'neutral'}
              note={<>{d!.gaps ? <span className="text-danger">{d!.gaps} uncovered</span> : 'All shifts covered'}{d!.relaxed ? <> · <span className="text-warning">{d!.relaxed} relaxed</span></> : null}</>} />
            <Stat label="Fairness" href={`/load${q}`}
              value={<span className="time">{withinMax.toFixed(2)}</span>}
              note={<>max difference within a group · team-wide <span className="time">{d!.spreadTeam.toFixed(2)}</span></>} />
            <Stat label="Swap requests" href={`/swaps${q}`}
              value={String(d!.pendingSwaps)}
              note={d!.pendingSwaps ? 'waiting for an answer' : 'none pending'} />
          </div>

          <Attention findings={d!.findings} holidayWarnings={d!.holidayWarnings} teamChanged={d!.teamChangedSinceGeneration} onRegenerate={() => setGenerating(true)} />

          <Card>
            <div className="flex items-center justify-between border-b border-border px-4 py-3">
              <h2 className="text-[14px] font-semibold">Next 7 days</h2>
              <Link href={`/rota${q}`} className="text-[12px] font-medium text-accent hover:underline">Full rota</Link>
            </div>
            {rota.isPending ? <div className="p-4"><Loading rows={4} /></div>
              : rota.error ? <div className="p-4"><ErrorState error={rota.error} onRetry={() => rota.refetch()} /></div>
              : rota.data ? <NextDays data={rota.data} now={now} zone={zone} /> : null}
          </Card>
        </div>
      )}

      <GenerateDialog open={generating} month={month} current={rota.data?.rota.coverage} onClose={() => setGenerating(false)} />
    </>
  );
}

function Stat({ label, value, note, tone = 'neutral', href }: {
  label: string; value: React.ReactNode; note?: React.ReactNode; tone?: 'neutral' | 'accent' | 'warning' | 'danger'; href: string;
}) {
  const color = { neutral: 'text-text', accent: 'text-accent', warning: 'text-warning', danger: 'text-danger' }[tone];
  return (
    <Link href={href} className="rounded-md border border-border bg-surface px-4 py-3 transition hover:border-border-strong">
      <p className="text-[12px] text-muted">{label}</p>
      <p className={`mt-0.5 text-[22px] font-semibold leading-tight tracking-tight ${color}`}>{value}</p>
      {note && <p className="mt-0.5 text-[12px] text-subtle">{note}</p>}
    </Link>
  );
}

function NextDays({ data, now, zone }: { data: RotaData; now: Date; zone: string }) {
  const members = new Map(data.members.map((m) => [m.id, m]));
  const list = upcoming(data.shifts, now, 7);
  if (list.length === 0) return <p className="px-4 py-6 text-[13px] text-muted">This month is over.</p>;
  let lastDay = '';
  return (
    <ul className="divide-y divide-border">
      {list.map((s) => {
        const day = fmtDay(s.startUtc, zone);
        const showDay = day !== lastDay;
        lastDay = day;
        const m = s.memberId ? members.get(s.memberId) : undefined;
        return (
          <li key={s.id} className="flex items-center gap-4 px-4 py-2 text-[13px]">
            <span className="time w-24 shrink-0 text-muted">{showDay ? day : ''}</span>
            <span className="time w-44 shrink-0">{fmtRange(s.startUtc, s.endUtc, zone)}</span>
            <span className="flex min-w-0 items-center gap-2">
              {m ? <><ColorDot color={m.color} /><span className="truncate">{m.name}</span></> : <span className="font-medium text-danger">Uncovered</span>}
            </span>
            <span className="ml-auto flex gap-1.5">
              {s.now && <Badge tone="accent">On call now</Badge>}
              {s.flags.includes('QUIET_HOURS_RELAXED') && <Badge tone="warning">Quiet hours relaxed</Badge>}
              {s.flags.includes('SWAPPED') && <Badge>Swapped</Badge>}
            </span>
          </li>
        );
      })}
    </ul>
  );
}
