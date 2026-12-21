'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { inputClass } from '@/components/Drawer';
import { GenerateDialog } from '@/components/GenerateDialog';
import { MonthPicker, useMonth } from '@/components/MonthPicker';
import { RotaGrid } from '@/components/RotaGrid';
import { Empty, ErrorState, Loading } from '@/components/States';
import { Badge, Button, PageHeader } from '@/components/ui';
import { WhyPanel } from '@/components/WhyPanel';
import { fmtMonth } from '@/lib/time';
import { useTRPC } from '@/lib/trpc';
import { useViewerZone } from '@/lib/viewerZone';

export default function RotaPage() {
  const trpc = useTRPC();
  const qc = useQueryClient();
  const month = useMonth();
  const { zone } = useViewerZone();
  const rota = useQuery(trpc.rota.get.queryOptions({ month }));
  const publish = useMutation(trpc.rota.publish.mutationOptions({ onSuccess: () => qc.invalidateQueries() }));
  const [zoneMode, setZoneMode] = useState<'viewer' | 'member'>('viewer');
  const [highlight, setHighlight] = useState<string | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [generating, setGenerating] = useState(false);

  const data = rota.data;
  const gaps = data?.shifts.filter((s) => s.flags.includes('COVERAGE_GAP')).length ?? 0;
  const relaxed = data?.shifts.filter((s) => s.flags.includes('QUIET_HOURS_RELAXED')).length ?? 0;

  return (
    <>
      <PageHeader
        title="Rota"
        description={data ? <>Generated {new Date(data.rota.generatedAt).toLocaleString()} · {24 / data.rota.coverage.blockHours} blocks of {data.rota.coverage.blockHours} h, {data.rota.coverage.headcount} per block</> : 'Follow-the-sun shifts for the month.'}
        actions={
          <>
            <MonthPicker />
            {data && (data.rota.status === 'draft'
              ? <Badge tone="warning">Draft — engineers can’t see it yet</Badge>
              : <Badge tone="accent">Published</Badge>)}
            {data && <Button onClick={() => setGenerating(true)}>Regenerate</Button>}
            {data?.rota.status === 'draft' && (
              <Button variant="primary" onClick={() => publish.mutate({ month })} disabled={publish.isPending}>
                {publish.isPending ? 'Publishing…' : 'Publish'}
              </Button>
            )}
          </>
        }
      />

      {rota.isPending ? (
        <Loading rows={10} label="Loading rota" />
      ) : rota.error ? (
        <ErrorState error={rota.error} onRetry={() => rota.refetch()} />
      ) : !data ? (
        <Empty title={`No rota for ${fmtMonth(month)} yet`} action={<Button variant="primary" onClick={() => setGenerating(true)}>Generate rota</Button>}>
          Generating takes the team, their time zones and public holidays, and spreads the month’s shifts as evenly as possible.
        </Empty>
      ) : (
        <>
          <div className="mb-3 flex flex-wrap items-center gap-3 text-[13px]">
            <div className="inline-flex rounded-md border border-border bg-surface p-0.5" role="group" aria-label="Show times in">
              {(['viewer', 'member'] as const).map((m) => (
                <button key={m} onClick={() => setZoneMode(m)}
                  className={`rounded px-2.5 py-1 text-[12px] ${zoneMode === m ? 'bg-sunken font-medium text-text' : 'text-muted hover:text-text'}`}>
                  {m === 'viewer' ? 'My time' : 'Each member’s time'}
                </button>
              ))}
            </div>
            <select className={`${inputClass} h-8 w-auto`} value={highlight ?? ''} onChange={(e) => setHighlight(e.target.value || null)} aria-label="Highlight a member">
              <option value="">Highlight: nobody</option>
              {data.members.filter((m) => m.active).map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
            </select>
            <span className="ml-auto flex flex-wrap gap-3 text-[12px] text-muted">
              {gaps > 0 ? <span className="font-medium text-danger">{gaps} uncovered</span> : <span>All shifts covered</span>}
              {relaxed > 0 && <span className="text-warning">{relaxed} with quiet hours relaxed</span>}
              <span>Click a shift to see why it went to that person.</span>
            </span>
          </div>
          <RotaGrid data={data} zoneMode={zoneMode} viewerZone={zone} highlightMemberId={highlight} selectedId={selected} onSelect={setSelected} />
          <WhyPanel data={data} shift={data.shifts.find((s) => s.id === selected) ?? null} viewerZone={zone} onClose={() => setSelected(null)} />
        </>
      )}

      <GenerateDialog open={generating} month={month} current={data?.rota.coverage} onClose={() => setGenerating(false)} />
    </>
  );
}
