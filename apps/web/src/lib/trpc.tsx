'use client';

import { useAuth } from '@clerk/nextjs';
import type { AppRouter } from '@rota/api/router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createTRPCClient, httpBatchLink, TRPCClientError } from '@trpc/client';
import { createTRPCContext } from '@trpc/tanstack-react-query';
import type { inferRouterInputs, inferRouterOutputs } from '@trpc/server';
import { useRef, useState } from 'react';
import { ViewerZoneProvider } from './viewerZone';

// The web side of tRPC. `useTRPC()` gives typed access to every API procedure:
//   const trpc = useTRPC();
//   const { data } = useQuery(trpc.rota.get.queryOptions({ month }));
// Only the AppRouter *type* comes from the API package — no server code ships to the browser.

export const { TRPCProvider, useTRPC } = createTRPCContext<AppRouter>();
export type RouterOutputs = inferRouterOutputs<AppRouter>;
export type RouterInputs = inferRouterInputs<AppRouter>;

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:8787';

/** True for "couldn't reach the server" (e.g. a free-tier host waking up), not for API errors. */
export function isNetworkError(err: unknown): boolean {
  if (err instanceof TRPCClientError) return !err.data; // no tRPC payload = no response
  return err instanceof TypeError;
}

export function Providers({ children }: { children: React.ReactNode }) {
  const { getToken } = useAuth();
  const tokenRef = useRef(getToken);
  tokenRef.current = getToken;

  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: 30_000,
            refetchOnWindowFocus: false,
            // Retry only when the server couldn't be reached (cold start), ~45 s in total.
            retry: (count, err) => isNetworkError(err) && count < 5,
            retryDelay: (n) => Math.min(1500 * 2 ** n, 15_000),
          },
        },
      }),
  );
  const [trpcClient] = useState(() =>
    createTRPCClient<AppRouter>({
      links: [
        httpBatchLink({
          url: `${API_URL}/trpc`,
          async headers() {
            const token = await tokenRef.current();
            return token ? { Authorization: `Bearer ${token}` } : {};
          },
        }),
      ],
    }),
  );

  return (
    <QueryClientProvider client={queryClient}>
      <TRPCProvider trpcClient={trpcClient} queryClient={queryClient}>
        <ViewerZoneProvider>{children}</ViewerZoneProvider>
      </TRPCProvider>
    </QueryClientProvider>
  );
}
