'use client';

import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { Empty, ErrorState, Loading } from '@/components/States';
import { Badge, Card, ColorDot, PageHeader } from '@/components/ui';
import { useMe } from '@/lib/me';
import { fmtIn, groupByWeek, myUpcoming } from '@/lib/myShifts';
import { addMonths, currentMonth, fmtDay, fmtMonth, fmtRange } from '@/lib/time';
import { useTRPC } from '@/lib/trpc';
import { useNow } from '@/lib/useNow';
import { useViewerZone } from '@/lib/viewerZone';

/** The engineer's home: next shift, upcoming shifts, and this month's load. Phone-first. */
export default function MyShiftsPage() {
  const trpc = useTRPC();
  const { data: me } = useMe();
  const { zone } = useViewerZone();
  const now = useNow();
  const month = currentMonth();
  const next = addMonths(month, 1);
  const thisMonth = useQuery(trpc.rota.get.queryOptions({ month }));
  const nextMonth = useQuery(trpc.rota.get.queryOptions({ month: next }));
  const member = me?.member;

  const header = (
    <PageHeader
      title="My shifts"
      description={member ? <span className="inline-flex items-center gap-2"><ColorDot color={member.color} />{member.name} · times shown in {zone.replace(/_/g, ' ')}</span> : undefined}
    />
  );

  if (!member) {
    return <>{header}<Empty title="Your account isn’t linked to a team member">Ask your lead to check the email address they added for you.</Empty></>;
  }
  if (thisMonth.isPending) return <>{header}<Loading rows={5} label="Loading your shifts" /></>;
  if (thisMonth.error) return <>{header}<ErrorState error={thisMonth.error} onRetry={() => thisMonth.refetch()} /></>;

  const shifts = [
    ...(thisMonth.data?.shifts ?? []).map((s) => ({ ...s, month })),
    ...(nextMonth.data?.shifts ?? []).map((s) => ({ ...s, month: next })),
  ];
  const mine = myUpcoming(shifts, member.id, now);
  const first = mine[0];
  const metrics = thisMonth.data?.metrics.find((m) => m.memberId === member.id);

  return (
    <>
      {header}
      {!thisMonth.data ? (
        <Empty title={`Your lead hasn’t published the ${fmtMonth(month)} rota yet`}>You’ll see your shifts here as soon as it’s published.</Empty>
      ) : (
        <div className="space-y-5">
          {first ? (
            <Card className="border-accent/30 p-4">
              <p className="text-[12px] font-medium uppercase tracking-wide text-accent">
                {Date.parse(first.startUtc) <= now.getTime() ? 'On call now' : `Next shift · ${fmtIn(now, first.startUtc)}`}
              </p>
              <p className="mt-1 text-[18px] font-semibold">{fmtDay(first.startUtc, zone)}</p>
              <p className="time text-[16px]">{fmtRange(first.startUtc, first.endUtc, zone)}</p>
              <p className="time mt-0.5 text-[12px] text-subtle">{fmtRange(first.startUtc, first.endUtc, 'UTC')}</p>
              <Flags flags={first.flags} />
            </Card>
          ) : (
            <Empty title="You have no upcoming shifts">Nothing scheduled for you for the rest of {fmtMonth(month)}{nextMonth.data ? ` or ${fmtMonth(next)}` : ''}.</Empty>
          )}

          {mine.length > 1 && (
            <div className="space-y-4">
              {groupByWeek(mine.slice(1), zone).map((g) => (
                <section key={g.label}>
                  <h2 className="mb-1.5 text-[12px] font-medium text-muted">{g.label}</h2>
                  <Card>
                    <ul className="divide-y divide-border">
                      {g.shifts.map((s) => (
                        <li key={s.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-2.5">
                          <span className="time w-24 text-[13px] text-muted">{fmtDay(s.startUtc, zone)}</span>
                          <span className="time text-[13px]">{fmtRange(s.startUtc, s.endUtc, zone)}</span>
                          <Flags flags={s.flags} />
                          <Link href={`/swap/new?shiftId=${s.id}&month=${s.month}`} className="ml-auto text-[12px] font-medium text-accent hover:underline">
                            Request swap
                          </Link>
                        </li>
                      ))}
                    </ul>
                  </Card>
                </section>
              ))}
            </div>
          )}
          {first && (
            <p className="text-[12px]">
              <Link href={`/swap/new?shiftId=${first.id}&month=${first.month}`} className="font-medium text-accent hover:underline">Request a swap for your next shift</Link>
            </p>
          )}

          {metrics && (
            <p className="text-[12px] text-muted">
              {fmtMonth(month)}: <span className="time">{metrics.shifts}</span> shifts · <span className="time">{metrics.points.toFixed(2)}</span> points
              (people who cover the same hours average <span className="time">{metrics.peerMean.toFixed(2)}</span>).
            </p>
          )}
        </div>
      )}
    </>
  );
}

function Flags({ flags }: { flags: string[] }) {
  return (
    <span className="mt-1 flex flex-wrap gap-1.5">
      {flags.includes('QUIET_HOURS_RELAXED') && <Badge tone="warning">Quiet hours relaxed</Badge>}
      {flags.includes('SWAPPED') && <Badge tone="accent">Swapped</Badge>}
    </span>
  );
}
