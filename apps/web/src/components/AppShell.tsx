'use client';

import { UserButton } from '@clerk/nextjs';
import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import { useMe } from '@/lib/me';
import { useViewerZone } from '@/lib/viewerZone';
import { fmtTime, zoneAbbr } from '@/lib/time';

const NAV = {
  lead: [
    { href: '/dashboard', label: 'Dashboard' },
    { href: '/rota', label: 'Rota' },
    { href: '/team', label: 'Team' },
    { href: '/load', label: 'Load' },
    { href: '/swaps', label: 'Swaps' },
  ],
  engineer: [
    { href: '/my-shifts', label: 'My shifts' },
    { href: '/team-rota', label: 'Team rota' },
    { href: '/requests', label: 'Requests' },
  ],
} as const;

const COMMON_ZONES = [
  'Asia/Kolkata', 'Asia/Dubai', 'Asia/Riyadh', 'Europe/London', 'Europe/Berlin',
  'America/New_York', 'America/Chicago', 'America/Los_Angeles', 'UTC',
];

function ZoneSelect() {
  const { zone, setZone, browserZone } = useViewerZone();
  const zones = [...new Set([browserZone, zone, ...COMMON_ZONES])];
  const now = new Date().toISOString();
  return (
    <label className="flex items-center gap-2 text-[12px] text-muted">
      <span className="hidden sm:inline">Times in</span>
      <select
        value={zone}
        onChange={(e) => setZone(e.target.value)}
        className="h-8 rounded-md border border-border bg-surface px-2 text-[12px] text-text"
        aria-label="Time zone for displayed times"
      >
        {zones.map((z) => (
          <option key={z} value={z}>
            {z.replace('_', ' ')} ({zoneAbbr(now, z)}){z === browserZone ? ' · this device' : ''}
          </option>
        ))}
      </select>
      <span className="time hidden text-text md:inline">{fmtTime(now, zone)}</span>
    </label>
  );
}

export function AppShell({ role, children }: { role: 'lead' | 'engineer'; children: React.ReactNode }) {
  const pathname = usePathname();
  const search = useSearchParams();
  const month = search.get('month');
  const { data: me } = useMe();
  const items = NAV[role];
  const withMonth = (href: string) => (month ? `${href}?month=${month}` : href);

  return (
    <div className="min-h-full pb-16 sm:pb-0">
      <header className="sticky top-0 z-20 border-b border-border bg-surface/95 backdrop-blur">
        <div className="mx-auto flex h-12 max-w-7xl items-center gap-6 px-4">
          <Link href="/" className="flex items-baseline gap-2">
            <span className="text-[15px] font-semibold tracking-tight">The Rosta</span>
            <span className="hidden text-[12px] text-subtle sm:inline">{me?.team.name}</span>
          </Link>
          <nav className="hidden h-full items-stretch gap-1 sm:flex">
            {items.map((i) => {
              const active = pathname.startsWith(i.href);
              return (
                <Link
                  key={i.href}
                  href={withMonth(i.href)}
                  className={`flex items-center border-b-2 px-2 text-[13px] ${active ? 'border-accent font-medium text-text' : 'border-transparent text-muted hover:text-text'}`}
                >
                  {i.label}
                </Link>
              );
            })}
          </nav>
          <div className="ml-auto flex items-center gap-3">
            <ZoneSelect />
            <UserButton />
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-4 py-6">{children}</main>

      {/* Phone: bottom tab bar instead of top nav. */}
      <nav className="fixed inset-x-0 bottom-0 z-20 flex border-t border-border bg-surface sm:hidden">
        {items.map((i) => {
          const active = pathname.startsWith(i.href);
          return (
            <Link
              key={i.href}
              href={withMonth(i.href)}
              className={`flex-1 py-3 text-center text-[12px] ${active ? 'font-semibold text-accent' : 'text-muted'}`}
            >
              {i.label}
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
