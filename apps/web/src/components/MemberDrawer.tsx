'use client';

import { COUNTRIES, getCountry, memberInputSchema, PALETTE, pickColor } from '@rota/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useState } from 'react';
import { errorCode, friendlyError } from '@/lib/errors';
import { type RouterOutputs, useTRPC } from '@/lib/trpc';
import { Drawer, Field, inputClass } from './Drawer';
import { Button } from './ui';

type Member = RouterOutputs['members']['create'];
type Form = { name: string; email: string; countryCode: string; timezone: string; color: string };
type Errors = Partial<Record<keyof Form | 'form', string>>;

const ALL_ZONES = typeof Intl.supportedValuesOf === 'function' ? Intl.supportedValuesOf('timeZone') : [];

/** Add (member = null) or edit a team member. */
export function MemberDrawer({ open, member, onClose, onNotice }: {
  open: boolean; member: Member | null; onClose: () => void; onNotice?: (n: { text: string; ok: boolean }) => void;
}) {
  const trpc = useTRPC();
  const qc = useQueryClient();
  const list = useQuery(trpc.members.list.queryOptions());
  // Colours other teammates already use → who has them.
  const takenBy = useMemo(() => {
    const map = new Map<string, string>();
    for (const m of list.data ?? []) if (m.color && m.id !== member?.id) map.set(m.color, m.name);
    return map;
  }, [list.data, member?.id]);
  const blank: Form = { name: '', email: '', countryCode: 'IN', timezone: 'Asia/Kolkata', color: '' };
  const [form, setForm] = useState<Form>(blank);
  const [errors, setErrors] = useState<Errors>({});
  const [sendInvite, setSendInvite] = useState(true);

  useEffect(() => {
    if (!open) return;
    setErrors({});
    setSendInvite(true);
    setForm(member
      ? { name: member.name, email: member.email, countryCode: member.countryCode, timezone: member.timezone, color: member.color ?? '' }
      : { ...blank, color: pickColor([...takenBy.keys()]) }); // show the colour they'd get automatically
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, member]);

  // Zones for the chosen country first, then everything else.
  const zones = useMemo(() => {
    const def = getCountry(form.countryCode)?.defaultTimezone;
    return [...new Set([...(def ? [def] : []), ...ALL_ZONES])];
  }, [form.countryCode]);

  const done = () => {
    qc.invalidateQueries(); // members, holiday status and the dashboard's "team changed" all depend on this
    onClose();
  };
  const onError = (err: unknown) => {
    const msg = friendlyError(err);
    const field = errorCode(err) !== 'CONFLICT' ? 'form' : msg.includes('colour') ? 'color' : 'email';
    setErrors({ [field]: msg });
  };
  const invite = useMutation(trpc.members.invite.mutationOptions());
  const create = useMutation(trpc.members.create.mutationOptions({
    onSuccess: async (row) => {
      if (sendInvite && !row.email.endsWith('@example.invalid')) {
        // The member is saved either way; a failed email only shows a note on the Team page.
        try {
          await invite.mutateAsync({ id: row.id });
          onNotice?.({ text: `${row.name} was added and invited (${row.email}).`, ok: true });
        } catch {
          onNotice?.({ text: `${row.name} was added, but the invitation could not be sent. Use “Send invite” in their row.`, ok: false });
        }
      }
      done();
    },
    onError,
  }));
  const update = useMutation(trpc.members.update.mutationOptions({ onSuccess: done, onError }));
  const busy = create.isPending || update.isPending || invite.isPending;
  const linked = !!member?.userId;

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    // Same rules the API applies (shared zod schema), checked here for instant feedback.
    const parsed = memberInputSchema.safeParse({ ...form, color: form.color || undefined });
    if (!parsed.success) {
      const next: Errors = {};
      for (const issue of parsed.error.issues) next[issue.path[0] as keyof Form] ??= issue.message;
      setErrors(next);
      return;
    }
    if (member) update.mutate({ id: member.id, ...parsed.data });
    else create.mutate(parsed.data);
  };

  const set = (k: keyof Form) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
    setForm((f) => ({ ...f, [k]: e.target.value }));

  return (
    <Drawer
      open={open}
      title={member ? 'Edit member' : 'Add member'}
      onClose={onClose}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button variant="primary" type="submit" form="member-form" disabled={busy}>
            {busy ? 'Saving…' : member ? 'Save changes' : 'Add member'}
          </Button>
        </>
      }
    >
      <form id="member-form" onSubmit={submit} noValidate>
        {errors.form && <p className="mb-4 rounded-md bg-danger-soft px-3 py-2 text-[13px] text-danger">{errors.form}</p>}
        <Field label="Name" error={errors.name}>
          <input className={inputClass} value={form.name} onChange={set('name')} autoFocus />
        </Field>
        <Field
          label="Work email"
          error={errors.email}
          hint={linked ? 'Signed up — this is their login, so it can’t be changed here.' : 'When they sign up with this email they’ll see their shifts.'}
        >
          <input className={inputClass} type="email" value={form.email} onChange={set('email')} disabled={linked} />
        </Field>
        <Field label="Country" error={errors.countryCode} hint="Sets their weekend and public holidays.">
          <select
            className={inputClass}
            value={form.countryCode}
            onChange={(e) => {
              const code = e.target.value;
              setForm((f) => ({ ...f, countryCode: code, timezone: getCountry(code)?.defaultTimezone ?? f.timezone }));
            }}
          >
            {COUNTRIES.map((c) => (
              <option key={c.code} value={c.code}>{c.name}</option>
            ))}
          </select>
        </Field>
        <Field label="Time zone" error={errors.timezone} hint="Where they actually work — decides which shifts fall in their daytime.">
          <input className={inputClass} list="tz-list" value={form.timezone} onChange={set('timezone')} spellCheck={false} />
          <datalist id="tz-list">
            {zones.map((z) => <option key={z} value={z} />)}
          </datalist>
        </Field>
        {!member && (
          <label className="mb-4 flex items-start gap-2 text-[13px]">
            <input type="checkbox" className="mt-0.5 h-4 w-4 accent-[var(--color-accent)]" checked={sendInvite} onChange={(e) => setSendInvite(e.target.checked)} />
            <span>
              Email them an invitation
              <span className="block text-[12px] text-subtle">The link opens sign-up with their email filled in, so they’re linked to this member straight away.</span>
            </span>
          </label>
        )}
        <Field label="Colour" error={errors.color} hint={form.color && takenBy.has(form.color) ? undefined : 'Used for their shifts in the rota. Each teammate has a different colour.'}>
          <div className="flex flex-wrap items-center gap-1.5">
            {PALETTE.map((c) => {
              const owner = takenBy.get(c);
              const selected = form.color === c;
              return (
                <button
                  key={c}
                  type="button"
                  disabled={!!owner}
                  onClick={() => setForm((f) => ({ ...f, color: c }))}
                  title={owner ? `Used by ${owner}` : c}
                  aria-label={owner ? `${c}, used by ${owner}` : `Use ${c}`}
                  aria-pressed={selected}
                  className={`relative h-7 w-7 rounded-full border-2 transition ${selected ? 'border-text' : 'border-transparent'} ${owner ? 'cursor-not-allowed opacity-25' : 'hover:scale-110'}`}
                  style={{ background: c }}
                >
                  {owner && <span className="absolute inset-0 flex items-center justify-center text-[11px] text-white">✕</span>}
                </button>
              );
            })}
            <label className="ml-1 inline-flex items-center gap-1.5 text-[12px] text-muted" title="Custom colour">
              <input type="color" className="h-7 w-9 cursor-pointer rounded border border-border-strong bg-surface p-0.5"
                value={form.color || '#2563eb'} onChange={(e) => setForm((f) => ({ ...f, color: e.target.value }))} aria-label="Custom colour" />
              <span className="time">{form.color || 'auto'}</span>
            </label>
          </div>
          {form.color && takenBy.has(form.color) && (
            <span className="mt-1 block text-[12px] text-danger">{takenBy.get(form.color)} already uses this colour.</span>
          )}
        </Field>
      </form>
    </Drawer>
  );
}
