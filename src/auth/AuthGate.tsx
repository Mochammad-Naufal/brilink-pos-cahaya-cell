import { useLayoutEffect, useState, type ReactNode } from 'react';
import { BackNotices } from '../nav/BackLayer.tsx';
import { startHistory } from '../nav/history.ts';
import { useAuth } from './AuthContext.tsx';
import { BrandMark } from './BrandMark.tsx';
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
  const { status, user, retryNow } = useAuth();
  if (status === 'loading') {
    return <div className="min-h-screen flex items-center justify-center text-sm text-slate-500">Memuat…</div>;
  }
  if (status === 'reconnecting') {
    return (
      <div role="status" className="fx-fade flex h-dvh flex-col items-center justify-center gap-5 px-6 text-center text-[#001E36]">
        <BrandMark size={56} />
        <div>
          <h1 className="text-xl font-extrabold">Menyambungkan kembali…</h1>
          <p className="mx-auto mt-2 max-w-xs text-sm leading-relaxed text-slate-600">Server belum menjawab. Anda tidak perlu login ulang; halaman terbuka sendiri begitu tersambung.</p>
        </div>
        <button type="button" onClick={retryNow} className="h-12 cursor-pointer rounded-xl bg-[#00529C] px-6 text-sm font-bold text-white hover:bg-[#003E78] focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-[#FF6600]">Coba sekarang</button>
      </div>
    );
  }
  // html/body dikunci overflow-hidden (Owner mengatur scroll sendiri), jadi layar non-Owner membawa area scroll sendiri.
  const scroll = (node: ReactNode) => <div className="h-full overflow-y-auto">{node}</div>;
  if (status === 'anonymous' || !user) return scroll(<LoginPage />);
  if (user.mustChangePassword) return scroll(<ChangePasswordPage />);
  return <SignedIn key={user.id}>{user.role === 'OWNER' ? owner : scroll(<CashierApp />)}</SignedIn>;
}
