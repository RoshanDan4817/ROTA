import { describe, expect, test } from 'bun:test';
import { TRPCClientError } from '@trpc/client';
import { errorCode, friendlyError } from '../errors';

const trpcError = (message: string, code: string) =>
  new TRPCClientError(message, { result: { error: { message, code: -32600, data: { code, httpStatus: 400 } } } as never });

describe('friendlyError', () => {
  test('plain API message is shown as is', () => {
    expect(friendlyError(trpcError('This email already belongs to a team member.', 'CONFLICT')))
      .toBe('This email already belongs to a team member.');
  });

  test('validation errors (a JSON list of issues) become the first readable message', () => {
    const issues = JSON.stringify([{ code: 'custom', path: ['timezone'], message: 'Unknown timezone' }]);
    expect(friendlyError(trpcError(issues, 'BAD_REQUEST'))).toBe('Unknown timezone');
  });

  test('anything else falls back to a generic sentence', () => {
    expect(friendlyError(undefined)).toBe('Something went wrong. Please try again.');
  });

  test('errorCode reads the tRPC code', () => {
    expect(errorCode(trpcError('x', 'CONFLICT'))).toBe('CONFLICT');
    expect(errorCode(new Error('x'))).toBeUndefined();
  });
});
