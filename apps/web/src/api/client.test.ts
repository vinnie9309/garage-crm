import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError, refreshSession, setTokens, storedRefreshToken } from './client';

/** Answers every fetch with this status. */
const respondWith = (status: number, body: unknown = null) =>
  vi.stubGlobal('fetch', vi.fn(async () => new Response(body === null ? null : JSON.stringify(body), { status })));

describe('refreshSession', () => {
  beforeEach(() => {
    const store = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => store.set(k, v),
      removeItem: (k: string) => store.delete(k),
    });
    setTokens({ accessToken: 'a', refreshToken: 'r1' });
  });
  afterEach(() => vi.unstubAllGlobals());

  it('swaps the refresh token for a new pair', async () => {
    respondWith(200, { accessToken: 'a2', refreshToken: 'r2' });
    await expect(refreshSession()).resolves.toBe(true);
    expect(storedRefreshToken()).toBe('r2');
  });

  it('ends the session when the API rejects the token', async () => {
    respondWith(401, { code: 'UNAUTHORIZED', message: 'Unauthorized' });
    await expect(refreshSession()).resolves.toBe(false);
    expect(storedRefreshToken()).toBeNull();
  });

  it('keeps the token when the API is rate-limiting, so busy reloads log nobody out', async () => {
    respondWith(429, { code: 'TOO_MANY_REQUESTS', message: 'Too many requests' });
    await expect(refreshSession()).rejects.toBeInstanceOf(ApiError);
    expect(storedRefreshToken()).toBe('r1');
  });

  it('keeps the token when the API is down, so an outage logs nobody out', async () => {
    respondWith(502);
    await expect(refreshSession()).rejects.toBeInstanceOf(ApiError);
    expect(storedRefreshToken()).toBe('r1');
  });
});
