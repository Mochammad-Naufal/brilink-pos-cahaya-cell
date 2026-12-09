import type { ReactNode } from 'react';
import { useAuth } from './AuthContext.tsx';
import { LoginPage } from './LoginPage.tsx';
import { ChangePasswordPage } from './ChangePasswordPage.tsx';
import { CashierApp } from '../cashier/CashierApp.tsx';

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
  return user.role === 'OWNER' ? <>{owner}</> : scroll(<CashierApp />);
}
