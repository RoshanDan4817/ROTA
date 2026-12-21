'use client';

import { useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { HOME } from '@/components/RoleGate';
import { ErrorState, Loading } from '@/components/States';
import { useMe } from '@/lib/me';

/** "/" → the right home for the signed-in role. */
export default function Home() {
  const { data: me, error, refetch } = useMe();
  const router = useRouter();
  useEffect(() => {
    if (me) router.replace(HOME[me.user.role]);
  }, [me, router]);

  return (
    <div className="mx-auto max-w-xl px-4 py-16">
      {error ? <ErrorState error={error} onRetry={() => refetch()} /> : <Loading rows={3} label="Opening your workspace" />}
    </div>
  );
}
