import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import * as api from './api.ts';
import type { AuthUser } from './api.ts';
import { resetPath } from '../nav/history.ts';

type Status = 'loading' | 'anonymous' | 'authenticated';

interface AuthValue {
  status: Status;
  user: AuthUser | null;
  signIn: (username: string, password: string) => Promise<void>;
  signOut: () => Promise<void>;
  changePassword: (current: string, next: string) => Promise<void>;
}

const Ctx = createContext<AuthValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<Status>('loading');
  const [user, setUser] = useState<AuthUser | null>(null);

  const clear = useCallback(() => {
    setUser(null);
    setStatus('anonymous');
  }, []);

  // Saat halaman dibuka: coba lanjutkan sesi lewat cookie refresh.
  useEffect(() => {
    api.setSessionLostHandler(clear);
    let cancelled = false;
    api.refreshSession().then((s) => {
      if (cancelled) return;
      if (s) {
        setUser(s.user);
        setStatus('authenticated');
      } else clear();
    });
    return () => {
      cancelled = true;
      api.setSessionLostHandler(null);
    };
  }, [clear]);

  const value = useMemo<AuthValue>(
    () => ({
      status,
      user,
      signIn: async (username, password) => {
        setUser(await api.login(username, password));
        setStatus('authenticated');
      },
      signOut: async () => {
        await api.logout().catch(() => undefined);
        resetPath();
        clear();
      },
      changePassword: async (current, next) => {
        setUser(await api.changePassword(current, next));
      },
    }),
    [status, user, clear],
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAuth(): AuthValue {
  const v = useContext(Ctx);
  if (!v) throw new Error('useAuth harus dipakai di dalam AuthProvider');
  return v;
}
