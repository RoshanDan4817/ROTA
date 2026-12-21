import { Suspense } from 'react';
import { RoleGate } from '@/components/RoleGate';

export default function EngineerLayout({ children }: { children: React.ReactNode }) {
  return (
    <Suspense>
      <RoleGate role="engineer">{children}</RoleGate>
    </Suspense>
  );
}
