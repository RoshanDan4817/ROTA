'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { friendlyError } from '@/lib/errors';
import { fmtMonth } from '@/lib/time';
import { useTRPC } from '@/lib/trpc';
import { Dialog } from './Dialog';
import { Field, inputClass } from './Drawer';
import { Button } from './ui';

type Coverage = { blockHours: 4 | 6 | 8 | 12; headcount: 1 | 2 | 3 };

/** Choose coverage and generate (or regenerate) a month. Published rotas ask for confirmation first. */
export function GenerateDialog({ open, month, current, onClose }: {
  open: boolean; month: string; current?: Coverage; onClose: () => void;
}) {
  const trpc = useTRPC();
  const qc = useQueryClient();
  const [coverage, setCoverage] = useState<Coverage>(current ?? { blockHours: 8, headcount: 1 });
  const [confirm, setConfirm] = useState<{ pendingSwaps: number; acceptedSwaps: number } | null>(null);

  useEffect(() => {
    if (open) { setCoverage(current ?? { blockHours: 8, headcount: 1 }); setConfirm(null); }
  }, [open, current]);

  const generate = useMutation(trpc.rota.generate.mutationOptions({
    onSuccess: (res) => {
      if (res.needsConfirm) { setConfirm({ pendingSwaps: res.pendingSwaps, acceptedSwaps: res.acceptedSwaps }); return; }
      qc.invalidateQueries();
      onClose();
    },
  }));
  const run = (confirmed: boolean) => generate.mutate({ month, coverage, confirm: confirmed || undefined });
  const blocks = 24 / coverage.blockHours;

  return (
    <Dialog
      open={open}
      title={`${current ? 'Regenerate' : 'Generate'} rota · ${fmtMonth(month)}`}
      onClose={onClose}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          {confirm ? (
            <Button variant="danger" onClick={() => run(true)} disabled={generate.isPending}>
              {generate.isPending ? 'Regenerating…' : 'Regenerate anyway'}
            </Button>
          ) : (
            <Button variant="primary" onClick={() => run(false)} disabled={generate.isPending}>
              {generate.isPending ? 'Generating…' : 'Generate'}
            </Button>
          )}
        </>
      }
    >
      {confirm ? (
        <div className="space-y-2 text-[13px]">
          <p className="font-medium">This rota is already published.</p>
          <p className="text-muted">
            Regenerating keeps shifts that have already started and redoes the rest.
            {confirm.pendingSwaps > 0 && <> {confirm.pendingSwaps} pending swap request{confirm.pendingSwaps === 1 ? '' : 's'} will be cancelled.</>}
            {confirm.acceptedSwaps > 0 && <> {confirm.acceptedSwaps} accepted swap{confirm.acceptedSwaps === 1 ? '' : 's'} in future shifts will be lost.</>}
            {' '}Engineers will see the new rota straight away.
          </p>
        </div>
      ) : (
        <>
          <p className="mb-4 text-[13px] text-muted">
            The day is split into equal blocks in UTC. Each block goes to people for whom it falls in their daytime,
            so nobody is on call between 00:00 and 05:00 their time unless there is no other option.
          </p>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Block length">
              <select className={inputClass} value={coverage.blockHours}
                onChange={(e) => setCoverage((c) => ({ ...c, blockHours: Number(e.target.value) as Coverage['blockHours'] }))}>
                <option value={4}>4 hours (6 per day)</option>
                <option value={6}>6 hours (4 per day)</option>
                <option value={8}>8 hours (3 per day)</option>
                <option value={12}>12 hours (2 per day)</option>
              </select>
            </Field>
            <Field label="People per block">
              <select className={inputClass} value={coverage.headcount}
                onChange={(e) => setCoverage((c) => ({ ...c, headcount: Number(e.target.value) as Coverage['headcount'] }))}>
                <option value={1}>1 person</option>
                <option value={2}>2 people</option>
                <option value={3}>3 people</option>
              </select>
            </Field>
          </div>
          <p className="text-[12px] text-subtle">{blocks} blocks × {coverage.headcount} per day.</p>
        </>
      )}
      {generate.error && <p className="mt-3 rounded-md bg-danger-soft px-3 py-2 text-[13px] text-danger">{friendlyError(generate.error)}</p>}
    </Dialog>
  );
}
