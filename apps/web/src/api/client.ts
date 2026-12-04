/**
 * The one place that talks to the API.
 *
 * Login gives two tokens: a short-lived access token (15 min), sent with every
 * request, and a long-lived refresh token, used only to get a new access token.
 * The access token lives in memory only. The refresh token is kept in
 * localStorage so a page reload doesn't log you out.
 *
 * When a request gets 401 because the access token expired, the client gets a
 * new one with the refresh token and retries once. If that fails too, the
 * session is over and listeners (the auth store) send the user to login.
 */

const REFRESH_KEY = 'garage-crm.refreshToken';

/**
 * The API's address. The web app is deployed apart from the API, so the
 * production build sets VITE_API_URL; in development it's empty and Vite's dev
 * server passes /api on to the API.
 */
const API = `${import.meta.env.VITE_API_URL ?? ''}/api/v1`;

let accessToken: string | null = null;
let refreshing: Promise<boolean> | null = null;
const sessionEndedListeners = new Set<() => void>();

/** Every API error has this shape (see the API's AllExceptionsFilter). */
export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details?: unknown;

  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export interface Tokens {
  accessToken: string;
  refreshToken: string;
}

export function setTokens(tokens: Tokens) {
  accessToken = tokens.accessToken;
  localStorage.setItem(REFRESH_KEY, tokens.refreshToken);
}

export function clearTokens() {
  accessToken = null;
  localStorage.removeItem(REFRESH_KEY);
}

export const storedRefreshToken = () => localStorage.getItem(REFRESH_KEY);

export function onSessionEnded(listener: () => void) {
  sessionEndedListeners.add(listener);
  return () => {
    sessionEndedListeners.delete(listener);
  };
}

/**
 * Swaps the refresh token for a new pair. Several requests can hit 401 at the
 * same moment; they all wait on the same refresh, because each refresh token
 * works only once (the API treats reuse as theft and ends every session).
 */
export function refreshSession(): Promise<boolean> {
  refreshing ??= (async () => {
    const refreshToken = storedRefreshToken();
    if (!refreshToken) return false;
    const res = await fetch(`${API}/auth/refresh`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refreshToken }),
    });
    // A 5xx means the API is down, and a 429 that too many requests came from this
    // network: neither means the session is over. The token was not used, so keep
    // it for the next try, rather than logging people out.
    if (res.status >= 500 || res.status === 429) throw await toApiError(res);
    if (!res.ok) {
      clearTokens();
      return false;
    }
    setTokens(await res.json());
    return true;
  })().finally(() => {
    refreshing = null;
  });
  return refreshing;
}

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  const send = () =>
    fetch(`${API}${path}`, {
      method,
      headers: {
        ...(body !== undefined && { 'Content-Type': 'application/json' }),
        ...(accessToken && { Authorization: `Bearer ${accessToken}` }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });

  let res = await send();
  if (res.status === 401 && !path.startsWith('/auth/')) {
    if (await refreshSession()) {
      res = await send();
    } else {
      sessionEndedListeners.forEach((listener) => listener());
    }
  }

  if (res.status === 204) return undefined as T;
  if (!res.ok) throw await toApiError(res);
  return (await res.json().catch(() => null)) as T;
}

/** Reads the API's error body; a response from elsewhere (a proxy's 502) has none, so its code is 'ERROR'. */
async function toApiError(res: Response) {
  const data = await res.json().catch(() => null);
  return new ApiError(res.status, data?.code ?? 'ERROR', data?.message ?? res.statusText, data?.details);
}

/** Builds "?a=1&b=2", skipping empty values. */
export function query(params: Record<string, string | number | boolean | null | undefined>) {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== '') search.set(key, String(value));
  }
  const s = search.toString();
  return s ? `?${s}` : '';
}

export const api = {
  get: <T>(path: string) => request<T>('GET', path),
  post: <T>(path: string, body: unknown = {}) => request<T>('POST', path, body),
  patch: <T>(path: string, body: unknown) => request<T>('PATCH', path, body),
  delete: (path: string) => request<void>('DELETE', path),
};
