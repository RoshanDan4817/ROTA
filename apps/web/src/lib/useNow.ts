'use client';

import { useEffect, useState } from 'react';

/** The current time, refreshed every `ms` (default: each minute, on the minute). */
export function useNow(ms = 60_000): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    let interval: ReturnType<typeof setInterval> | undefined;
    const align = setTimeout(() => {
      setNow(new Date());
      interval = setInterval(() => setNow(new Date()), ms);
    }, ms - (Date.now() % ms));
    return () => {
      clearTimeout(align);
      if (interval) clearInterval(interval);
    };
  }, [ms]);
  return now;
}
