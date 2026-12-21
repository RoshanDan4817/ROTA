'use client';

import { getCountry } from '@rota/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { inputClass } from '@/components/Drawer';
import { HolidayPanel } from '@/components/HolidayPanel';
import { MemberDrawer } from '@/components/MemberDrawer';
import { Empty, ErrorState, Loading } from '@/components/States';
import { Badge, Button, Card, ColorDot, PageHeader } from '@/components/ui';
import { friendlyError } from '@/lib/errors';
import { fmtTime, zoneAbbr } from '@/lib/time';
import { type RouterOutputs, useTRPC } from '@/lib/trpc';
import { useNow } from '@/lib/useNow';

type Member = RouterOutputs['members']['create'];

export default function TeamPage() {
  const trpc = useTRPC();
  const qc = useQueryClient();
  const now = useNow().toISOString();
  const list = useQuery(trpc.members.list.queryOptions());
  const [editing, setEditing] = useState<Member | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const setActive = useMutation(trpc.members.setActive.mutationOptions({ onSuccess: () => qc.invalidateQueries() }));
  const [banner, setBanner] = useState<{ text: string; ok: boolean } | null>(null);
  const [inviteMsg, setInviteMsg] = useState<{ id: string; text: string; ok: boolean } | null>(null);
  const invite = useMutation(trpc.members.invite.mutationOptions({
    onSuccess: (row) => { setInviteMsg({ id: row.id, text: `Invitation sent to ${row.email}`, ok: true }); qc.invalidateQueries(); },
    onError: (err, vars) => setInviteMsg({ id: vars.id, text: friendlyError(err), ok: false }),
  }));

  // The lead's list has full rows (with email/userId); engineers never reach this page.
  const members = (list.data ?? []) as Member[];
  const activeCount = members.filter((m) => m.active).length;
  const openEditor = (m: Member | null) => { setEditing(m); setDrawerOpen(true); };

  return (
    <>
      <PageHeader
        title="Team"
        description="Who shares on-call, where they are, and the holidays that apply to them."
        actions={<Button variant="primary" onClick={() => openEditor(null)}>Add member</Button>}
      />

      {banner && (
        <div className={`mb-4 flex items-center justify-between rounded-md border px-3 py-2 text-[13px] ${banner.ok ? 'border-accent/30 bg-accent-soft text-accent' : 'border-danger/30 bg-danger-soft text-danger'}`}>
          <span>{banner.text}</span>
          <button className="text-[12px] opacity-70 hover:opacity-100" onClick={() => setBanner(null)} aria-label="Dismiss">✕</button>
        </div>
      )}

      <Card className="mb-6 overflow-hidden">
        {list.isPending ? (
          <div className="p-4"><Loading rows={6} /></div>
        ) : list.error ? (
          <div className="p-4"><ErrorState error={list.error} onRetry={() => list.refetch()} /></div>
        ) : activeCount === 0 ? (
          <div className="p-4">
            <Empty title="No active team members" action={<Button variant="primary" onClick={() => openEditor(null)}>Add member</Button>}>
              Add the people who share on-call. Each person’s country and time zone decide which shifts fall in their daytime.
            </Empty>
          </div>
        ) : null}

        {members.length > 0 && !list.error && (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-[13px]">
              <thead className="border-b border-border bg-sunken/50 text-left text-[12px] text-muted">
                <tr>
                  <th className="px-4 py-2 font-medium">Name</th>
                  <th className="px-4 py-2 font-medium">Email</th>
                  <th className="px-4 py-2 font-medium">Country</th>
                  <th className="px-4 py-2 font-medium">Time zone</th>
                  <th className="px-4 py-2 text-right font-medium">Local time</th>
                  <th className="px-4 py-2 font-medium">Account</th>
                  <th className="px-4 py-2 font-medium">On rota</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {members.map((m) => (
                  <tr key={m.id} className={`cursor-pointer hover:bg-sunken/50 ${m.active ? '' : 'text-subtle'}`} onClick={() => openEditor(m)}>
                    <td className="px-4 py-2.5 font-medium"><span className="flex items-center gap-2"><ColorDot color={m.color} />{m.name}</span></td>
                    <td className="px-4 py-2.5 text-muted">{m.email.endsWith('@example.invalid') ? <span className="text-subtle">sample address</span> : m.email}</td>
                    <td className="px-4 py-2.5">{getCountry(m.countryCode)?.name ?? m.countryCode}</td>
                    <td className="px-4 py-2.5 text-muted">{m.timezone.replace(/_/g, ' ')}</td>
                    <td className="time px-4 py-2.5 text-right">{fmtTime(now, m.timezone)} <span className="text-subtle">{zoneAbbr(now, m.timezone)}</span></td>
                    <td className="px-4 py-2.5" onClick={(e) => e.stopPropagation()}>
                      {m.userId ? (
                        <Badge tone="accent">Signed up</Badge>
                      ) : m.email.endsWith('@example.invalid') ? (
                        <span className="text-[12px] text-subtle">Sample</span>
                      ) : (
                        <span className="flex flex-col items-start gap-0.5">
                          <span className="text-[12px] text-muted">
                            {m.invitedAt ? `Invited ${new Date(m.invitedAt).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}` : 'Not yet'}
                          </span>
                          <button className="text-[12px] font-medium text-accent hover:underline disabled:text-subtle"
                            disabled={invite.isPending && invite.variables?.id === m.id}
                            onClick={() => invite.mutate({ id: m.id })}>
                            {invite.isPending && invite.variables?.id === m.id ? 'Sending…' : m.invitedAt ? 'Resend invite' : 'Send invite'}
                          </button>
                          {inviteMsg?.id === m.id && (
                            <span className={`text-[11px] ${inviteMsg.ok ? 'text-accent' : 'text-danger'}`}>{inviteMsg.text}</span>
                          )}
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-2.5" onClick={(e) => e.stopPropagation()}>
                      <label className="inline-flex cursor-pointer items-center gap-2">
                        <input type="checkbox" className="h-4 w-4 accent-[var(--color-accent)]" checked={m.active}
                          onChange={(e) => setActive.mutate({ id: m.id, active: e.target.checked })} aria-label={`${m.name} on rota`} />
                        <span className="text-[12px] text-muted">{m.active ? 'Active' : 'Inactive'}</span>
                      </label>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <div className="mb-6"><HolidayPanel /></div>

      <TeamSettings />

      <MemberDrawer open={drawerOpen} member={editing} onClose={() => setDrawerOpen(false)} onNotice={setBanner} />
    </>
  );
}

function TeamSettings() {
  const trpc = useTRPC();
  const qc = useQueryClient();
  const team = useQuery(trpc.team.get.queryOptions());
  const [name, setName] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const rename = useMutation(trpc.team.rename.mutationOptions({ onSuccess: () => { setName(null); qc.invalidateQueries(); } }));
  const reset = useMutation(trpc.team.resetSample.mutationOptions({ onSuccess: () => { setConfirming(false); qc.invalidateQueries(); } }));

  return (
    <Card>
      <div className="border-b border-border px-4 py-3">
        <h2 className="text-[14px] font-semibold">Team settings</h2>
      </div>
      <div className="space-y-5 p-4">
        <form className="flex flex-wrap items-end gap-2" onSubmit={(e) => { e.preventDefault(); if (name) rename.mutate({ name }); }}>
          <label className="block">
            <span className="mb-1 block text-[12px] font-medium text-muted">Team name</span>
            <input className={`${inputClass} w-64`} value={name ?? team.data?.name ?? ''} onChange={(e) => setName(e.target.value)} />
          </label>
          <Button type="submit" disabled={!name || rename.isPending}>Save</Button>
          {rename.error && <span className="text-[12px] text-danger">{friendlyError(rename.error)}</span>}
        </form>

        <div className="rounded-md border border-danger/25 p-3">
          <p className="text-[13px] font-medium">Reset sample data</p>
          <p className="mt-0.5 text-[12px] text-muted">
            Deletes all rotas, swap requests, members and holidays you added, then restores the 8-person sample team.
          </p>
          {confirming ? (
            <div className="mt-3 flex items-center gap-2">
              <Button variant="danger" onClick={() => reset.mutate()} disabled={reset.isPending}>
                {reset.isPending ? 'Resetting…' : 'Yes, reset everything'}
              </Button>
              <Button variant="ghost" onClick={() => setConfirming(false)}>Cancel</Button>
            </div>
          ) : (
            <Button variant="danger" className="mt-3" onClick={() => setConfirming(true)}>Reset sample data…</Button>
          )}
        </div>
      </div>
    </Card>
  );
}
