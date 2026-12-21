'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { MonthPicker, useMonth } from '@/components/MonthPicker';
import { Empty, ErrorState, Loading } from '@/components/States';
import { type Preview, SwapPreview } from '@/components/SwapPreview';
import { SwapStatus } from '@/components/SwapStatus';
import { Button, Card, PageHeader } from '@/components/ui';
import { errorCode, friendlyError } from '@/lib/errors';
import { useMe } from '@/lib/me';
import { requestHeadline } from '@/lib/swaps';
import { fmtDay, fmtRange } from '@/lib/time';
import { type RouterOutputs, useTRPC } from '@/lib/trpc';
import { useViewerZone } from '@/lib/viewerZone';

type Req = RouterOutputs['swaps']['list'][number];

/** The engineer's swap inbox: requests sent to me, and ones I sent. */
export default function RequestsPage() {
  const trpc = useTRPC();
  const month = useMonth();
  const params = useSearchParams();
  const { data: me } = useMe();
  const list = useQuery(trpc.swaps.list.queryOptions({ month }));
  const rota = useQuery(trpc.rota.get.queryOptions({ month }));
  const [tab, setTab] = useState<'in' | 'out'>(params.get('sent') ? 'out' : 'in');
  const meId = me?.member?.id ?? null;

  const incoming = (list.data ?? []).filter((r) => r.target.id === meId);
  const outgoing = (list.data ?? []).filter((r) => r.requester.id === meId);
  const shown = tab === 'in' ? incoming : outgoing;
  const waiting = incoming.filter((r) => r.status === 'pending').length;

  return (
    <>
      <PageHeader title="Requests" description="Swap requests you’ve received and sent." actions={<MonthPicker />} />
      {params.get('sent') && <p className="mb-4 rounded-md border border-accent/30 bg-accent-soft px-3 py-2 text-[13px] text-accent">Request sent. Nothing changes until your colleague accepts.</p>}
      <div className="mb-4 inline-flex rounded-md border border-border bg-surface p-0.5" role="tablist">
        {([['in', `Incoming${waiting ? ` (${waiting})` : ''}`], ['out', 'Sent']] as const).map(([k, label]) => (
          <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)}
            className={`rounded px-3 py-1 text-[13px] ${tab === k ? 'bg-sunken font-medium' : 'text-muted hover:text-text'}`}>{label}</button>
        ))}
      </div>
      {list.isPending ? <Loading rows={4} /> : list.error ? <ErrorState error={list.error} onRetry={() => list.refetch()} /> : shown.length === 0 ? (
        <Empty title={tab === 'in' ? 'No requests for you' : 'You haven’t sent any requests'}>
          {tab === 'out' && <Link href="/my-shifts" className="font-medium text-accent hover:underline">Pick a shift to swap</Link>}
        </Empty>
      ) : (
        <div className="space-y-3">
          {shown.map((r) => <RequestCard key={r.id} r={r} meId={meId} members={rota.data?.members ?? []} blockHours={rota.data?.rota.coverage.blockHours ?? 8} />)}
        </div>
      )}
    </>
  );
}

function RequestCard({ r, meId, members, blockHours }: { r: Req; meId: string | null; members: { id: string; name: string; color: string }[]; blockHours: number }) {
  const trpc = useTRPC();
  const qc = useQueryClient();
  const { zone } = useViewerZone();
  const [open, setOpen] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const done = () => qc.invalidateQueries();
  const onError = (e: unknown) => {
    const msg = friendlyError(e);
    setErr(errorCode(e) === 'CONFLICT' && !msg.startsWith('This swap is no longer possible') ? `This swap is no longer possible: ${msg}` : msg);
    done();
  };
  const respond = useMutation(trpc.swaps.respond.mutationOptions({ onSuccess: done, onError }));
  const cancel = useMutation(trpc.swaps.cancel.mutationOptions({ onSuccess: done, onError }));
  const busy = respond.isPending || cancel.isPending;
  const when = (s: { startUtc: string; endUtc: string } | null) => s ? `${fmtDay(s.startUtc, zone)} · ${fmtRange(s.startUtc, s.endUtc, zone)}` : 'a shift that no longer exists';

  return (
    <Card className="p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="text-[14px] font-medium">{requestHeadline(r, meId)}</p>
          <p className="time mt-1 text-[13px]">{r.type === 'trade' ? `${r.requester.id === meId ? 'Yours' : 'Theirs'}: ` : ''}{when(r.shift)}</p>
          {r.type === 'trade' && <p className="time text-[13px]">{r.target.id === meId ? 'Yours' : 'Theirs'}: {when(r.targetShift)}</p>}
          <p className="mt-1 text-[12px] text-subtle">Sent {new Date(r.createdAt).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</p>
        </div>
        <SwapStatus status={r.status} />
      </div>

      {r.preview && (
        <button className="mt-2 text-[12px] font-medium text-accent hover:underline" onClick={() => setOpen(!open)}>
          {open ? 'Hide impact' : 'Show impact'}
        </button>
      )}
      {open && r.preview && <div className="mt-3 border-t border-border pt-3"><SwapPreview preview={r.preview as Preview} members={members} blockHours={blockHours} /></div>}
      {err && <p className="mt-3 rounded-md bg-danger-soft px-3 py-2 text-[13px] text-danger">{err}</p>}

      {r.status === 'pending' && (
        <div className="mt-3 flex justify-end gap-2">
          {r.target.id === meId ? (
            <>
              <Button onClick={() => respond.mutate({ id: r.id, accept: false })} disabled={busy}>Decline</Button>
              <Button variant="primary" onClick={() => respond.mutate({ id: r.id, accept: true })} disabled={busy}>
                {respond.isPending && respond.variables?.accept ? 'Accepting…' : 'Accept'}
              </Button>
            </>
          ) : (
            <Button onClick={() => cancel.mutate({ id: r.id })} disabled={busy}>{cancel.isPending ? 'Cancelling…' : 'Cancel request'}</Button>
          )}
        </div>
      )}
    </Card>
  );
}
