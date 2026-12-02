import { useQueryClient } from '@tanstack/react-query';
import { createContext, type ReactNode, useCallback, useContext, useEffect, useState } from 'react';
import { api, clearTokens, hasRefreshToken, onSessionEnded, refreshSession, setTokens } from '../api/client';
import type { Role, User } from '../api/types';

interface Auth {
  /** undefined while checking a saved session on page load; null when logged out. */
  user: User | null | undefined;
  login: (email: string, password: string) => Promise<void>;
  /** Creates a new shop with this user as its owner, then logs them in. */
  registerShop: (input: RegisterShopInput) => Promise<void>;
  /** Logs in to a fresh private demo shop; it is deleted on logout or when left idle. */
  startDemo: () => Promise<void>;
  logout: () => Promise<void>;
  /** True if the user has one of these roles. */
  can: (...roles: Role[]) => boolean;
}

export interface RegisterShopInput {
  shopName: string;
  vatNumber?: string;
  fullName: string;
  email: string;
  password: string;
}

const AuthContext = createContext<Auth | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null | undefined>(undefined);
  const queryClient = useQueryClient();

  const endSession = useCallback(() => {
    clearTokens();
    queryClient.clear(); // never show one user's cached data to the next
    setUser(null);
  }, [queryClient]);

  // On page load, resume the session if a refresh token was saved.
  useEffect(() => {
    (async () => {
      if (hasRefreshToken() && (await refreshSession())) {
        setUser(await api.get<User>('/auth/me'));
      } else {
        setUser(null);
      }
    })().catch(() => setUser(null));
  }, []);

  useEffect(() => onSessionEnded(endSession), [endSession]);

  const login = useCallback(async (email: string, password: string) => {
    setTokens(await api.post('/auth/login', { email, password }));
    setUser(await api.get<User>('/auth/me'));
  }, []);

  const registerShop = useCallback(async (input: RegisterShopInput) => {
    setTokens(await api.post('/auth/register-shop', input));
    setUser(await api.get<User>('/auth/me'));
  }, []);

  const startDemo = useCallback(async () => {
    setTokens(await api.post('/auth/demo'));
    setUser(await api.get<User>('/auth/me'));
  }, []);

  const logout = useCallback(async () => {
    const refreshToken = localStorage.getItem('garage-crm.refreshToken');
    if (refreshToken) await api.post('/auth/logout', { refreshToken }).catch(() => undefined);
    endSession();
  }, [endSession]);

  const can = useCallback((...roles: Role[]) => !!user && roles.includes(user.role), [user]);

  return <AuthContext.Provider value={{ user, login, registerShop, startDemo, logout, can }}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const auth = useContext(AuthContext);
  if (!auth) throw new Error('useAuth must be used inside AuthProvider');
  return auth;
}

/** The logged-in user, for pages that only render when logged in. */
export function useUser() {
  const { user } = useAuth();
  if (!user) throw new Error('useUser needs a logged-in user');
  return user;
}
