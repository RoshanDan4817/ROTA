'use client';

import { useQuery } from '@tanstack/react-query';
import { useTRPC } from './trpc';

/** Who is signed in: role, team, and (for engineers) their member row. */
export function useMe() {
  const trpc = useTRPC();
  return useQuery({ ...trpc.me.get.queryOptions(), staleTime: 5 * 60_000 });
}
