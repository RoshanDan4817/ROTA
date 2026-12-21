'use client';

import { getCountry } from '@rota/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { DateTime } from 'luxon';
import { useState } from 'react';
import { friendlyError } from '@/lib/errors';
import { useTRPC } from '@/lib/trpc';
import { inputClass } from './Drawer';
import { ErrorState, Loading } from './States';
import { Badge, Button, Card } from './ui';

const SOURCE = {
  nager: { label: 'Nager.Date', tone: 'neutral' },
  google: { label: 'Google Calendar', tone: 'neutral' },
  none: { label: 'No data', tone: 'warning' },
} as const;

/** Public holidays per team country: where they came from, and manual fixes. */
export function HolidayPanel() {
  const trpc = useTRPC();
  const qc = useQueryClient();
  const thisYear = DateTime.utc().year;
  const [year, setYear] = useState(thisYear);
  const [open, setOpen] = useState<string | null>(null);
  const status = useQuery(trpc.holidays.status.queryOptions({ year }));
  const refresh = useMutation(trpc.holidays.refresh.mutationOptions({ onSuccess: () => qc.invalidateQueries() }));

  return (
    <Card>
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-3">
        <div>
          <h2 className="text-[14px] font-semibold">Public holidays</h2>
          <p className="text-[12px] text-muted">Nobody is scheduled on a public holiday in their own country.</p>
        </div>
        <div className="flex items-center gap-2">
          <select className={`${inputClass} h-8 w-auto`} value={year} onChange={(e) => setYear(Number(e.target.value))} aria-label="Year">
            {[thisYear, thisYear + 1].map((y) => <option key={y}>{y}</option>)}
          </select>
          <Button onClick={() => refresh.mutate({ year })} disabled={refresh.isPending}>
            {refresh.isPending ? 'Refreshing…' : 'Refresh'}
          </Button>
        </div>
      </div>

      {status.isPending ? (
        <div className="p-4"><Loading rows={3} /></div>
      ) : status.error ? (
        <div className="p-4"><ErrorState error={status.error} onRetry={() => status.refetch()} /></div>
      ) : (
        <ul className="divide-y divide-border">
          {status.data.map((s) => {
            const src = SOURCE[s.source];
            const name = getCountry(s.countryCode)?.name ?? s.countryCode;
            const isOpen = open === s.countryCode;
            return (
              <li key={s.countryCode}>
                <button
                  className="flex w-full items-center gap-3 px-4 py-2.5 text-left hover:bg-sunken/60"
                  onClick={() => setOpen(isOpen ? null : s.countryCode)}
                  aria-expanded={isOpen}
                >
                  <span className="w-4 text-subtle">{isOpen ? '▾' : '▸'}</span>
                  <span className="min-w-40 font-medium">{name}</span>
                  <Badge tone={src.tone}>{src.label}</Badge>
                  <span className="text-[12px] text-muted">
                    {s.source === 'none'
                      ? s.failed ? 'Source unreachable — will retry within the hour. Add holidays manually if needed.' : 'Not covered by our sources. Add holidays manually.'
                      : `${s.count} holidays${s.manualCount ? ` · ${s.manualCount} added by you` : ''}`}
                  </span>
                </button>
                {isOpen && <CountryHolidays countryCode={s.countryCode} year={year} />}
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}

function CountryHolidays({ countryCode, year }: { countryCode: string; year: number }) {
  const trpc = useTRPC();
  const qc = useQueryClient();
  const list = useQuery(trpc.holidays.list.queryOptions({ countryCode, year }));
  const [date, setDate] = useState('');
  const [name, setName] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const changed = () => qc.invalidateQueries();
  const add = useMutation(trpc.holidays.addManual.mutationOptions({
    onSuccess: () => { setDate(''); setName(''); setErr(null); changed(); },
    onError: (e) => setErr(friendlyError(e)),
  }));
  const remove = useMutation(trpc.holidays.remove.mutationOptions({ onSuccess: changed }));

  return (
    <div className="border-t border-border bg-sunken/40 px-4 py-3 pl-11">
      {list.isPending ? <Loading rows={2} /> : list.error ? <ErrorState error={list.error} onRetry={() => list.refetch()} /> : (
        <>
          {list.data.length === 0 && <p className="mb-2 text-[13px] text-muted">No holidays for {year}.</p>}
          <table className="mb-3 w-full max-w-xl text-[13px]">
            <tbody>
              {list.data.map((h) => (
                <tr key={h.id} className="border-b border-border/70 last:border-0">
                  <td className="time w-28 py-1.5 text-muted">{DateTime.fromISO(h.date).toFormat('ccc d LLL')}</td>
                  <td className="py-1.5">{h.name}</td>
                  <td className="py-1.5 text-[11px] text-subtle">{h.source === 'manual' ? 'added by you' : ''}</td>
                  <td className="py-1.5 text-right">
                    <button className="text-[12px] text-muted hover:text-danger" onClick={() => remove.mutate({ id: h.id })}
                      title={h.source === 'manual' ? 'Delete' : 'Hide for this team (e.g. not observed by your staff)'}>
                      {h.source === 'manual' ? 'Delete' : 'Hide'}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <form className="flex flex-wrap items-center gap-2" onSubmit={(e) => { e.preventDefault(); add.mutate({ countryCode, date, name }); }}>
            <input type="date" className={`${inputClass} h-8 w-40`} value={date} onChange={(e) => setDate(e.target.value)} required aria-label="Date" />
            <input className={`${inputClass} h-8 w-56`} placeholder="Holiday name" value={name} onChange={(e) => setName(e.target.value)} required aria-label="Holiday name" />
            <Button type="submit" disabled={add.isPending || !date || !name}>Add holiday</Button>
            {err && <span className="text-[12px] text-danger">{err}</span>}
          </form>
        </>
      )}
    </div>
  );
}
