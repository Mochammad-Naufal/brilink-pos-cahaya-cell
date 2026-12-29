import { useLayoutEffect, useState, type ReactNode } from 'react';
import { BackNotices } from '../nav/BackLayer.tsx';
import { startHistory } from '../nav/history.ts';
import { useAuth } from './AuthContext.tsx';
import { LoginPage } from './LoginPage.tsx';
import { ChangePasswordPage } from './ChangePasswordPage.tsx';
import { CashierApp } from '../cashier/CashierApp.tsx';

/** Pencatat langkah browser menyala selama ada yang login, dan sudah siap sebelum halaman pertama digambar. */
function SignedIn({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  useLayoutEffect(() => { const stop = startHistory(); setReady(true); return stop; }, []);
  return ready ? <>{children}<BackNotices /></> : null;
}

/** Menentukan layar yang boleh dilihat: login -> ganti password -> layar sesuai peran. */
export function AuthGate({ owner }: { owner: ReactNode }) {
  const { status, user } = useAuth();
  if (status === 'loading') {
    return <div className="min-h-screen flex items-center justify-center text-sm text-slate-500">Memuat…</div>;
  }
  // html/body dikunci overflow-hidden (Owner mengatur scroll sendiri), jadi layar non-Owner membawa area scroll sendiri.
  const scroll = (node: ReactNode) => <div className="h-full overflow-y-auto">{node}</div>;
  if (status === 'anonymous' || !user) return scroll(<LoginPage />);
  if (user.mustChangePassword) return scroll(<ChangePasswordPage />);
  return <SignedIn key={user.id}>{user.role === 'OWNER' ? owner : scroll(<CashierApp />)}</SignedIn>;
}
