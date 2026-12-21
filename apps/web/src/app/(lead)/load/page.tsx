'use client';

import { useQuery } from '@tanstack/react-query';
import { Attention } from '@/components/Attention';
import { LoadTable } from '@/components/LoadTable';
import { MonthPicker, useMonth } from '@/components/MonthPicker';
import { Empty, ErrorState, Loading } from '@/components/States';
import { ButtonLink, PageHeader } from '@/components/ui';
import { fmtMonth } from '@/lib/time';
import { useTRPC } from '@/lib/trpc';

export default function LoadPage() {
  const trpc = useTRPC();
  const month = useMonth();
  const rota = useQuery(trpc.rota.get.queryOptions({ month }));

  return (
    <>
      <PageHeader
        title="Load"
        description="Each person’s share of the month. Points weigh weekends, evenings and relaxed quiet hours; fairness is judged within each group of people who can cover the same blocks."
        actions={<MonthPicker />}
      />
      {rota.isPending ? (
        <Loading rows={8} label="Loading load" />
      ) : rota.error ? (
        <ErrorState error={rota.error} onRetry={() => rota.refetch()} />
      ) : !rota.data ? (
        <Empty title={`No rota for ${fmtMonth(month)} yet`} action={<ButtonLink variant="primary" href={`/rota?month=${month}`}>Go to rota</ButtonLink>}>
          Load appears once the month has been generated.
        </Empty>
      ) : (
        <div className="space-y-4">
          <Attention findings={rota.data.findings} />
          <LoadTable data={rota.data} />
          <p className="text-[12px] text-subtle">
            Points per shift: 1 per 8 hours · +0.5 if it touches the person’s own weekend · +0.25 per hour between 20:00 and 08:00 their time · +1 if quiet hours (00:00–05:00) had to be relaxed.
            Carry-over is half the difference from last month’s group average. The thin line on each bar marks the group average.
          </p>
        </div>
      )}
    </>
  );
}
