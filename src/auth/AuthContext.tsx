import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import * as api from './api.ts';
import type { AuthUser } from './api.ts';
import { resetPath } from '../nav/history.ts';

type Status = 'loading' | 'reconnecting' | 'anonymous' | 'authenticated';

/** Jeda percobaan menyambung lagi (detik): cepat di awal, lalu tiap 10 detik. */
const RETRY_SECONDS = [1, 2, 4, 6, 10];

interface AuthValue {
  status: Status;
  user: AuthUser | null;
  /** Mencoba menyambung lagi sekarang juga (saat status 'reconnecting'). */
  retryNow: () => void;
  signIn: (username: string, password: string) => Promise<void>;
  signOut: () => Promise<void>;
  changePassword: (current: string, next: string) => Promise<void>;
}

const Ctx = createContext<AuthValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<Status>('loading');
  const [user, setUser] = useState<AuthUser | null>(null);

  const retry = useRef<() => void>(() => undefined);

  const clear = useCallback(() => {
    setUser(null);
    setStatus('anonymous');
  }, []);

  // Saat halaman dibuka: coba lanjutkan sesi lewat cookie refresh.
  useEffect(() => {
    api.setSessionLostHandler(clear);
    let cancelled = false;
    let tries = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const resume = async () => {
      clearTimeout(timer);
      const s = await api.refreshSession();
      if (cancelled) return;
      if (s === 'lost') { stop(); clear(); return; }
      if (s === 'offline') { // jangan tampilkan halaman login: sesinya mungkin masih sah
        setStatus('reconnecting');
        clearTimeout(timer);
        timer = setTimeout(() => void resume(), RETRY_SECONDS[Math.min(tries++, RETRY_SECONDS.length - 1)] * 1000);
        return;
      }
      stop();
      setUser(s.user);
      setStatus('authenticated');
    };
    const now = () => void resume();
    const stop = () => { clearTimeout(timer); window.removeEventListener('online', now); };
    window.addEventListener('online', now);
    retry.current = now;
    now();
    return () => {
      cancelled = true;
      stop();
      api.setSessionLostHandler(null);
    };
  }, [clear]);

  const value = useMemo<AuthValue>(
    () => ({
      status,
      user,
      retryNow: () => retry.current(),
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
