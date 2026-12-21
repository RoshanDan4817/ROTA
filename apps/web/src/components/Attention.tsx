'use client';

import { getCountry } from '@rota/shared';
import Link from 'next/link';
import type { RouterOutputs } from '@/lib/trpc';

type Finding = RouterOutputs['rota']['dashboard']['findings'][number];
type HolidayWarning = RouterOutputs['rota']['dashboard']['holidayWarnings'][number];

/** Things the lead should act on: structural imbalance, missing holiday data, an out-of-date rota. */
export function Attention({ findings, holidayWarnings = [], teamChanged, onRegenerate }: {
  findings: Finding[];
  holidayWarnings?: HolidayWarning[];
  teamChanged?: boolean;
  onRegenerate?: () => void;
}) {
  const items: React.ReactNode[] = [];
  if (teamChanged) {
    items.push(
      <Item key="changed" tone="warning" title="The team changed since this rota was generated">
        Members were added, edited or deactivated afterwards.{' '}
        {onRegenerate && <button className="font-medium text-accent hover:underline" onClick={onRegenerate}>Regenerate</button>}
      </Item>,
    );
  }
  for (const f of findings) {
    items.push(
      <Item key={`f${f.blockIndex}`} tone="warning" title={f.message}>
        <ul className="mt-0.5 list-disc pl-4">
          {f.suggestions.map((s) => <li key={s}>{s}</li>)}
        </ul>
      </Item>,
    );
  }
  for (const h of holidayWarnings) {
    const name = getCountry(h.countryCode)?.name ?? h.countryCode;
    items.push(
      <Item key={`h${h.countryCode}`} tone="neutral" title={`No holiday data for ${name}`}>
        {h.failed ? 'The holiday sources could not be reached; we will retry within the hour. ' : 'Our holiday sources do not cover it. '}
        <Link href="/team" className="font-medium text-accent hover:underline">Add holidays manually</Link>
      </Item>,
    );
  }
  if (items.length === 0) return null;
  return <div className="space-y-2">{items}</div>;
}

function Item({ tone, title, children }: { tone: 'warning' | 'neutral'; title: string; children: React.ReactNode }) {
  return (
    <div className={`rounded-md border px-3 py-2.5 ${tone === 'warning' ? 'border-warning/30 bg-warning-soft' : 'border-border bg-surface'}`}>
      <p className={`text-[13px] font-medium ${tone === 'warning' ? 'text-warning' : 'text-text'}`}>{title}</p>
      <div className="text-[12px] text-muted">{children}</div>
    </div>
  );
}
