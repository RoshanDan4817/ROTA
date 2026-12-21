'use client';

import { MonthPicker } from '@/components/MonthPicker';
import { PageHeader } from '@/components/ui';
import { useMe } from '@/lib/me';

// Built out in Task 19.
export default function DashboardPage() {
  const { data: me } = useMe();
  return <PageHeader title="Dashboard" description={me ? `Signed in as ${me.user.email}` : undefined} actions={<MonthPicker />} />;
}
