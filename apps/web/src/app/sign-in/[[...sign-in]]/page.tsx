import { SignIn } from '@clerk/nextjs';
import { Suspense } from 'react';

export default function Page() {
  return (
    <div className="flex min-h-full flex-col items-center justify-center gap-6 px-4 py-12">
      <div className="text-center">
        <p className="text-[15px] font-semibold tracking-tight">The Rosta</p>
        <p className="text-[13px] text-muted">On-call rota for teams across time zones</p>
      </div>
      <Suspense>
        <SignIn />
      </Suspense>
    </div>
  );
}
