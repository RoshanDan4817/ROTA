'use client';

import { COUNTRIES, getCountry, memberInputSchema } from '@rota/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useState } from 'react';
import { errorCode, friendlyError } from '@/lib/errors';
import { type RouterOutputs, useTRPC } from '@/lib/trpc';
import { Drawer, Field, inputClass } from './Drawer';
import { Button } from './ui';

type Member = RouterOutputs['members']['create'];
type Form = { name: string; email: string; countryCode: string; timezone: string };
type Errors = Partial<Record<keyof Form | 'form', string>>;

const ALL_ZONES = typeof Intl.supportedValuesOf === 'function' ? Intl.supportedValuesOf('timeZone') : [];

/** Add (member = null) or edit a team member. */
export function MemberDrawer({ open, member, onClose }: { open: boolean; member: Member | null; onClose: () => void }) {
  const trpc = useTRPC();
  const qc = useQueryClient();
  const blank: Form = { name: '', email: '', countryCode: 'IN', timezone: 'Asia/Kolkata' };
  const [form, setForm] = useState<Form>(blank);
  const [errors, setErrors] = useState<Errors>({});

  useEffect(() => {
    if (!open) return;
    setErrors({});
    setForm(member ? { name: member.name, email: member.email, countryCode: member.countryCode, timezone: member.timezone } : blank);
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
    setErrors(errorCode(err) === 'CONFLICT' ? { email: msg } : { form: msg });
  };
  const create = useMutation(trpc.members.create.mutationOptions({ onSuccess: done, onError }));
  const update = useMutation(trpc.members.update.mutationOptions({ onSuccess: done, onError }));
  const busy = create.isPending || update.isPending;
  const linked = !!member?.userId;

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    // Same rules the API applies (shared zod schema), checked here for instant feedback.
    const parsed = memberInputSchema.safeParse(form);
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
      </form>
    </Drawer>
  );
}
