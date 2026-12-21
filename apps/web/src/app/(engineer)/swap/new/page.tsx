'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useMemo, useState } from 'react';
import { inputClass } from '@/components/Drawer';
import { Empty, ErrorState, Loading } from '@/components/States';
import { SwapPreview } from '@/components/SwapPreview';
import { Button, Card, ColorDot, PageHeader } from '@/components/ui';
import { friendlyError } from '@/lib/errors';
import { useMe } from '@/lib/me';
import { currentMonth, fmtDay, fmtRange } from '@/lib/time';
import { useTRPC } from '@/lib/trpc';
import { useNow } from '@/lib/useNow';
import { useViewerZone } from '@/lib/viewerZone';

/** Ask a colleague to take a shift, or trade one — with a live preview of what it does. */
export default function NewSwapPage() {
  const trpc = useTRPC();
  const qc = useQueryClient();
  const router = useRouter();
  const params = useSearchParams();
  const month = params.get('month') ?? currentMonth();
  const { data: me } = useMe();
  const { zone } = useViewerZone();
  const now = useNow();
  const rota = useQuery(trpc.rota.get.queryOptions({ month }));

  const [shiftId, setShiftId] = useState(params.get('shiftId') ?? '');
  const [targetId, setTargetId] = useState('');
  const [mode, setMode] = useState<'give' | 'trade'>('give');
  const [targetShiftId, setTargetShiftId] = useState('');

  const data = rota.data;
  const meId = me?.member?.id;
  const future = (s: { startUtc: string }) => Date.parse(s.startUtc) > now.getTime();
  const myShifts = useMemo(() => (data?.shifts ?? []).filter((s) => s.memberId === meId && future(s)), [data, meId, now]); // eslint-disable-line react-hooks/exhaustive-deps
  const theirShifts = useMemo(() => (data?.shifts ?? []).filter((s) => s.memberId === targetId && future(s)), [data, targetId, now]); // eslint-disable-line react-hooks/exhaustive-deps
  const colleagues = (data?.members ?? []).filter((m) => m.active && m.id !== meId);

  const ready = !!shiftId && !!targetId && (mode === 'give' || !!targetShiftId);
  const input = { shiftId, targetMemberId: targetId, targetShiftId: mode === 'trade' ? targetShiftId : undefined };
  const preview = useQuery({ ...trpc.swaps.preview.queryOptions(input), enabled: ready });
  const create = useMutation(trpc.swaps.create.mutationOptions({
    onSuccess: () => { qc.invalidateQueries(); router.push(`/requests?month=${month}&sent=1`); },
  }));

  const shiftLabel = (s: { startUtc: string; endUtc: string }) => `${fmtDay(s.startUtc, zone)} · ${fmtRange(s.startUtc, s.endUtc, zone)}`;

  return (
    <>
      <PageHeader title="Request a swap" description="Your colleague has to accept before anything changes." />
      {rota.isPending ? <Loading rows={5} /> : rota.error ? <ErrorState error={rota.error} onRetry={() => rota.refetch()} /> : !data ? (
        <Empty title="No published rota for this month" />
      ) : myShifts.length === 0 ? (
        <Empty title="You have no upcoming shifts to swap" action={<Link className="text-[13px] font-medium text-accent hover:underline" href="/my-shifts">Back to my shifts</Link>} />
      ) : (
        <div className="grid gap-5 lg:grid-cols-[1fr_1fr]">
          <Card className="space-y-4 p-4">
            <Step n={1} title="Your shift">
              <select className={inputClass} value={shiftId} onChange={(e) => setShiftId(e.target.value)}>
                <option value="">Choose a shift…</option>
                {myShifts.map((s) => <option key={s.id} value={s.id}>{shiftLabel(s)}</option>)}
              </select>
            </Step>
            <Step n={2} title="Colleague">
              <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
                {colleagues.map((m) => (
                  <button key={m.id} type="button" onClick={() => { setTargetId(m.id); setTargetShiftId(''); }}
                    className={`flex items-center gap-2 rounded-md border px-2.5 py-1.5 text-left text-[13px] ${targetId === m.id ? 'border-accent bg-accent-soft' : 'border-border hover:border-border-strong'}`}>
                    <ColorDot color={m.color} /><span className="truncate">{m.name}</span>
                  </button>
                ))}
              </div>
            </Step>
            <Step n={3} title="What kind of swap">
              <div className="inline-flex rounded-md border border-border p-0.5" role="group">
                {(['give', 'trade'] as const).map((m) => (
                  <button key={m} type="button" onClick={() => setMode(m)}
                    className={`rounded px-3 py-1 text-[13px] ${mode === m ? 'bg-sunken font-medium' : 'text-muted hover:text-text'}`}>
                    {m === 'give' ? 'Give this shift' : 'Trade for one of theirs'}
                  </button>
                ))}
              </div>
              {mode === 'trade' && targetId && (
                <select className={`${inputClass} mt-2`} value={targetShiftId} onChange={(e) => setTargetShiftId(e.target.value)}>
                  <option value="">{theirShifts.length ? 'Choose their shift…' : 'They have no upcoming shifts'}</option>
                  {theirShifts.map((s) => <option key={s.id} value={s.id}>{shiftLabel(s)}</option>)}
                </select>
              )}
            </Step>
          </Card>

          <Card className="p-4">
            <h2 className="mb-3 text-[14px] font-semibold">Preview</h2>
            {!ready ? (
              <p className="text-[13px] text-muted">Choose your shift, a colleague{mode === 'trade' ? ' and their shift' : ''} to see what the swap would do.</p>
            ) : preview.isPending ? <Loading rows={3} /> : preview.error ? <ErrorState error={preview.error} onRetry={() => preview.refetch()} /> : (
              <>
                <SwapPreview preview={preview.data} members={data.members} blockHours={data.rota.coverage.blockHours} />
                {create.error && <p className="mt-3 rounded-md bg-danger-soft px-3 py-2 text-[13px] text-danger">{friendlyError(create.error)}</p>}
                <div className="mt-4 flex justify-end gap-2">
                  <Link href="/my-shifts" className="inline-flex h-9 items-center rounded-md px-3 text-[13px] text-muted hover:bg-sunken">Cancel</Link>
                  <Button variant="primary" disabled={!preview.data.allowed || create.isPending} onClick={() => create.mutate(input)}>
                    {create.isPending ? 'Sending…' : 'Send request'}
                  </Button>
                </div>
              </>
            )}
          </Card>
        </div>
      )}
    </>
  );
}

function Step({ n, title, children }: { n: number; title: string; children: React.ReactNode }) {
  return (
    <section>
      <h2 className="mb-1.5 text-[12px] font-medium text-muted"><span className="time mr-1.5 text-subtle">{n}</span>{title}</h2>
      {children}
    </section>
  );
}
