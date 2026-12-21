'use client';

import { PageHeader } from '@/components/ui';
import { useMe } from '@/lib/me';

// Built out in Task 20.
export default function MyShiftsPage() {
  const { data: me } = useMe();
  return <PageHeader title="My shifts" description={me?.member ? `${me.member.name} · ${me.member.timezone}` : undefined} />;
}
