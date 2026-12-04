import { create } from 'zustand';
import { api, clearTokens, onSessionEnded, refreshSession, setTokens, storedRefreshToken, type Tokens } from '../api/client';
import type { Role, User } from '../api/types';
import { queryClient } from '../lib/queryClient';
import { identify } from '../lib/sentry';

export interface RegisterShopInput {
  shopName: string;
  vatNumber?: string;
  fullName: string;
  email: string;
  password: string;
  acceptTerms: boolean;
  /** The hidden field only bots fill in. */
  website: string;
}

interface AuthState {
  /** undefined while checking a saved session on page load; null when logged out. */
  user: User | null | undefined;
}

/**
 * Who is logged in. Server data stays in TanStack Query; this store holds only
 * the session, and the actions below are the only way to change it.
 */
export const useAuthStore = create<AuthState>(() => ({ user: undefined }));

function setUser(user: User | null) {
  identify(user);
  useAuthStore.setState({ user });
}
const loadMe = async () => setUser(await api.get<User>('/auth/me'));

function endSession() {
  clearTokens();
  queryClient.clear(); // never show one user's cached data to the next
  setUser(null);
}

/** Runs once at start-up: resumes a saved session and listens for the API ending it. */
export async function initAuth() {
  onSessionEnded(endSession);
  const resumed = storedRefreshToken() !== null && (await refreshSession().catch(() => false));
  if (!resumed) return setUser(null);
  await loadMe().catch(() => setUser(null));
}

export async function login(email: string, password: string) {
  setTokens(await api.post('/auth/login', { email, password }));
  await loadMe();
}

/**
 * Creates a new shop with this user as its owner. It usually waits for the
 * operator's approval ('pending'); the operator's own is logged in at once.
 */
export async function registerShop(input: RegisterShopInput): Promise<'pending' | 'loggedIn'> {
  const res = await api.post<Tokens | { pending: true }>('/auth/register-shop', input);
  if ('pending' in res) return 'pending';
  setTokens(res);
  await loadMe();
  return 'loggedIn';
}

/** Logs in to a fresh private demo shop; it is deleted on logout or when left idle. */
export async function startDemo() {
  setTokens(await api.post('/auth/demo'));
  await loadMe();
}

export async function logout() {
  const refreshToken = storedRefreshToken();
  if (refreshToken) await api.post('/auth/logout', { refreshToken }).catch(() => undefined);
  endSession();
}

/** True if the user has one of these roles. */
export const hasRole = (user: User | null | undefined, roles: Role[]) => !!user && roles.includes(user.role);

/** `can('owner', 'advisor')` for the logged-in user; re-renders when the user changes. */
export function useCan() {
  const user = useAuthStore((s) => s.user);
  return (...roles: Role[]) => hasRole(user, roles);
}

/** The logged-in user, for pages that only render when logged in. */
export function useUser() {
  const user = useAuthStore((s) => s.user);
  if (!user) throw new Error('useUser needs a logged-in user');
  return user;
}
