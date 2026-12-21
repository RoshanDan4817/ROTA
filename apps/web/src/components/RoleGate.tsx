'use client';

import { useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { useMe } from '@/lib/me';
import { AppShell } from './AppShell';
import { ErrorState, Loading } from './States';

const HOME = { lead: '/dashboard', engineer: '/my-shifts' } as const;

/**
 * Wraps lead-only or engineer-only pages: shows the shell for the right role,
 * sends the wrong role to their own home. (The API enforces roles regardless.)
 */
export function RoleGate({ role, children }: { role: 'lead' | 'engineer'; children: React.ReactNode }) {
  const { data: me, error, refetch, isPending } = useMe();
  const router = useRouter();
  const actual = me?.user.role;

  useEffect(() => {
    if (actual && actual !== role) router.replace(HOME[actual]);
  }, [actual, role, router]);

  if (isPending || (actual && actual !== role)) {
    return (
      <div className="mx-auto max-w-7xl px-4 py-10">
        <Loading rows={5} />
      </div>
    );
  }
  if (error) {
    return (
      <div className="mx-auto max-w-xl px-4 py-16">
        <ErrorState error={error} onRetry={() => refetch()} />
      </div>
    );
  }
  return <AppShell role={role}>{children}</AppShell>;
}

export { HOME };
