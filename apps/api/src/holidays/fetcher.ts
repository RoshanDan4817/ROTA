/** Same shape as the global fetch; tests pass a fake one. */
export type Fetcher = (url: string, init?: RequestInit) => Promise<Response>;

export const DEFAULT_TIMEOUT_MS = 5000;
