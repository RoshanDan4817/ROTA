'use client';

import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { addMonths, currentMonth, fmtMonth } from '@/lib/time';

/** The selected month lives in the URL (?month=YYYY-MM) so it survives reloads and links. */
export function useMonth(): string {
  const params = useSearchParams();
  const m = params.get('month');
  return m && /^\d{4}-(0[1-9]|1[0-2])$/.test(m) ? m : currentMonth();
}

export function MonthPicker() {
  const month = useMonth();
  const router = useRouter();
  const pathname = usePathname();
  const go = (m: string) => router.replace(`${pathname}?month=${m}`);
  const btn = 'h-8 w-8 rounded-md text-muted hover:bg-sunken hover:text-text';
  return (
    <div className="inline-flex items-center gap-1 rounded-md border border-border bg-surface px-1">
      <button aria-label="Previous month" className={btn} onClick={() => go(addMonths(month, -1))}>‹</button>
      <span className="min-w-32 text-center text-[13px] font-medium">{fmtMonth(month)}</span>
      <button aria-label="Next month" className={btn} onClick={() => go(addMonths(month, 1))}>›</button>
    </div>
  );
}
