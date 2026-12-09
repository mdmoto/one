import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import type { PublicSiteConfig, PublicUser } from '../../shared/types';
import { apiFetch, setStoredToken } from './api';

interface AuthContextValue {
  config: PublicSiteConfig | null;
  user: PublicUser | null;
  loading: boolean;
  refresh: () => Promise<void>;
  setUser: (u: PublicUser | null) => void;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

const AFF_STORAGE_KEY = 'one_lazzor_aff';

export function getSavedAffCode(): string {
  try {
    return localStorage.getItem(AFF_STORAGE_KEY) || '';
  } catch {
    return '';
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [config, setConfig] = useState<PublicSiteConfig | null>(null);
  const [user, setUser] = useState<PublicUser | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const aff = params.get('aff');
      if (aff && aff.trim()) {
        localStorage.setItem(AFF_STORAGE_KEY, aff.trim().toUpperCase());
      }
    } catch {
      // Ignore
    }
  }, []);

  const refresh = useCallback(async () => {
    try {
      const [cfg, me] = await Promise.all([
        apiFetch<PublicSiteConfig>('/api/public/config'),
        apiFetch<{ user: PublicUser | null }>('/api/auth/me'),
      ]);
      setConfig(cfg);
      setUser(me.user);
    } catch {
      // Keep graceful state
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const logout = useCallback(async () => {
    await apiFetch('/api/auth/logout', { method: 'POST' }).catch(() => {});
    setStoredToken('');
    setUser(null);
  }, []);

  return (
    <AuthContext.Provider value={{ config, user, loading, refresh, setUser, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
