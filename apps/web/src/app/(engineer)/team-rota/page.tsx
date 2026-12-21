'use client';

import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { MonthPicker, useMonth } from '@/components/MonthPicker';
import { RotaGrid } from '@/components/RotaGrid';
import { Empty, ErrorState, Loading } from '@/components/States';
import { PageHeader } from '@/components/ui';
import { WhyPanel } from '@/components/WhyPanel';
import { useMe } from '@/lib/me';
import { fmtMonth } from '@/lib/time';
import { useTRPC } from '@/lib/trpc';
import { useViewerZone } from '@/lib/viewerZone';

/** The whole team's month, read-only, in the engineer's time, with their own shifts highlighted. */
export default function TeamRotaPage() {
  const trpc = useTRPC();
  const month = useMonth();
  const { zone } = useViewerZone();
  const { data: me } = useMe();
  const rota = useQuery(trpc.rota.get.queryOptions({ month }));
  const [onlyMine, setOnlyMine] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);

  return (
    <>
      <PageHeader title="Team rota" description="Everyone’s shifts for the month, in your time." actions={<MonthPicker />} />
      {rota.isPending ? (
        <Loading rows={10} label="Loading rota" />
      ) : rota.error ? (
        <ErrorState error={rota.error} onRetry={() => rota.refetch()} />
      ) : !rota.data ? (
        <Empty title={`Your lead hasn’t published the ${fmtMonth(month)} rota yet`} />
      ) : (
        <>
          <label className="mb-3 inline-flex items-center gap-2 text-[13px] text-muted">
            <input type="checkbox" className="h-4 w-4 accent-[var(--color-accent)]" checked={onlyMine} onChange={(e) => setOnlyMine(e.target.checked)} />
            Highlight my shifts
          </label>
          <RotaGrid data={rota.data} zoneMode="viewer" viewerZone={zone}
            highlightMemberId={onlyMine ? me?.member?.id : null} selectedId={selected} onSelect={setSelected} />
          <WhyPanel data={rota.data} shift={rota.data.shifts.find((s) => s.id === selected) ?? null} viewerZone={zone} onClose={() => setSelected(null)} />
        </>
      )}
    </>
  );
}
