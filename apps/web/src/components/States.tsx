'use client';

import { isNetworkError } from '@/lib/trpc';
import { Button } from './ui';

// Every screen uses these three, so loading, empty and error look the same everywhere.

export function Loading({ rows = 4, label = 'Loading' }: { rows?: number; label?: string }) {
  return (
    <div role="status" aria-label={label} className="space-y-2">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="h-9 animate-pulse rounded-md bg-sunken" style={{ opacity: 1 - i * 0.12 }} />
      ))}
    </div>
  );
}

export function Empty({ title, children, action }: { title: string; children?: React.ReactNode; action?: React.ReactNode }) {
  return (
    <div className="rounded-md border border-dashed border-border-strong bg-surface px-6 py-10 text-center">
      <p className="font-medium">{title}</p>
      {children && <p className="mx-auto mt-1 max-w-md text-[13px] text-muted">{children}</p>}
      {action && <div className="mt-4 flex justify-center">{action}</div>}
    </div>
  );
}

export function ErrorState({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  const network = isNetworkError(error);
  const message = network
    ? 'Waking the server — this can take about 30 seconds on the free tier.'
    : error instanceof Error
      ? error.message
      : 'Something went wrong.';
  return (
    <div role="alert" className={`rounded-md border px-4 py-3 ${network ? 'border-warning/30 bg-warning-soft' : 'border-danger/30 bg-danger-soft'}`}>
      <p className={`text-[13px] font-medium ${network ? 'text-warning' : 'text-danger'}`}>
        {network ? 'Cannot reach the server yet' : 'Could not load this'}
      </p>
      <p className="mt-0.5 text-[13px] text-muted">{message}</p>
      {onRetry && (
        <Button className="mt-3" onClick={onRetry}>
          Try again
        </Button>
      )}
    </div>
  );
}
