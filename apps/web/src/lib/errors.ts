import { TRPCClientError } from '@trpc/client';

// Turn API errors into one readable sentence for the UI.
// Validation failures arrive as a JSON list of issues; show the first message.

export function friendlyError(err: unknown): string {
  if (!(err instanceof Error)) return 'Something went wrong. Please try again.';
  const msg = err.message;
  if (msg.trim().startsWith('[')) {
    try {
      const issues = JSON.parse(msg) as { message?: string }[];
      if (issues[0]?.message) return issues[0].message;
    } catch {
      /* not JSON — fall through */
    }
  }
  return msg || 'Something went wrong. Please try again.';
}

/** 'CONFLICT', 'FORBIDDEN', 'BAD_REQUEST'… or undefined if it isn't an API error. */
export function errorCode(err: unknown): string | undefined {
  if (err instanceof TRPCClientError) return (err.data as { code?: string } | undefined)?.code;
  return undefined;
}
