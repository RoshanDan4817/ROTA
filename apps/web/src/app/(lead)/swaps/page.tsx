'use client';

import { useQuery } from '@tanstack/react-query';
import { MonthPicker, useMonth } from '@/components/MonthPicker';
import { Empty, ErrorState, Loading } from '@/components/States';
import { SwapStatus } from '@/components/SwapStatus';
import { Card, PageHeader } from '@/components/ui';
import { fmtDay, fmtMonth, fmtRange } from '@/lib/time';
import { useTRPC } from '@/lib/trpc';
import { useViewerZone } from '@/lib/viewerZone';

/** Every swap request for the month — the lead's audit trail. Engineers decide; the lead sees. */
export default function SwapsPage() {
  const trpc = useTRPC();
  const month = useMonth();
  const { zone } = useViewerZone();
  const list = useQuery(trpc.swaps.list.queryOptions({ month }));
  const when = (s: { startUtc: string; endUtc: string } | null) => (s ? `${fmtDay(s.startUtc, zone)} · ${fmtRange(s.startUtc, s.endUtc, zone)}` : '—');
  const date = (iso: string | null) => (iso ? new Date(iso).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '—');

  return (
    <>
      <PageHeader title="Swaps" description="Swap requests between engineers. They only need each other’s agreement; this is the record." actions={<MonthPicker />} />
      {list.isPending ? <Loading rows={5} /> : list.error ? <ErrorState error={list.error} onRetry={() => list.refetch()} /> : list.data.length === 0 ? (
        <Empty title={`No swap requests for ${fmtMonth(month)}`}>Engineers can request swaps from their own shifts once the rota is published.</Empty>
      ) : (
        <Card className="overflow-x-auto">
          <table className="w-full min-w-[820px] text-[13px]">
            <thead className="border-b border-border bg-sunken/50 text-left text-[12px] text-muted">
              <tr>
                <th className="px-4 py-2 font-medium">From</th>
                <th className="px-4 py-2 font-medium">To</th>
                <th className="px-4 py-2 font-medium">Type</th>
                <th className="px-4 py-2 font-medium">Shift(s)</th>
                <th className="px-4 py-2 font-medium">Status</th>
                <th className="px-4 py-2 font-medium">Requested</th>
                <th className="px-4 py-2 font-medium">Decided</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {list.data.map((r) => (
                <tr key={r.id}>
                  <td className="px-4 py-2.5">{r.requester.name}</td>
                  <td className="px-4 py-2.5">{r.target.name}</td>
                  <td className="px-4 py-2.5 text-muted">{r.type === 'give' ? 'Give away' : 'Trade'}</td>
                  <td className="time px-4 py-2.5">
                    <div>{when(r.shift)}</div>
                    {r.targetShift && <div className="text-muted">⇄ {when(r.targetShift)}</div>}
                  </td>
                  <td className="px-4 py-2.5"><SwapStatus status={r.status} /></td>
                  <td className="px-4 py-2.5 text-muted">{date(r.createdAt)}</td>
                  <td className="px-4 py-2.5 text-muted">{date(r.decidedAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}
    </>
  );
}
