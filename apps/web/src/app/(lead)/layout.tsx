import { Suspense } from 'react';
import { RoleGate } from '@/components/RoleGate';

export default function LeadLayout({ children }: { children: React.ReactNode }) {
  return (
    <Suspense>
      <RoleGate role="lead">{children}</RoleGate>
    </Suspense>
  );
}
