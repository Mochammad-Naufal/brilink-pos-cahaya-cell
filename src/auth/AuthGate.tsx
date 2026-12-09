import type { ReactNode } from 'react';
import { useAuth } from './AuthContext.tsx';
import { LoginPage } from './LoginPage.tsx';
import { ChangePasswordPage } from './ChangePasswordPage.tsx';
import { CashierPlaceholder } from './CashierPlaceholder.tsx';

/** Menentukan layar yang boleh dilihat: login -> ganti password -> layar sesuai peran. */
export function AuthGate({ owner }: { owner: ReactNode }) {
  const { status, user } = useAuth();
  if (status === 'loading') {
    return <div className="min-h-screen flex items-center justify-center text-sm text-slate-500">Memuat…</div>;
  }
  if (status === 'anonymous' || !user) return <LoginPage />;
  if (user.mustChangePassword) return <ChangePasswordPage />;
  return user.role === 'OWNER' ? <>{owner}</> : <CashierPlaceholder />;
}
