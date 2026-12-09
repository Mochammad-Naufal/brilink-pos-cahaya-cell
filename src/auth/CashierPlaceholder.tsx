import { useAuth } from './AuthContext.tsx';

// Layar kasir sesungguhnya (buka shift, catat transaksi) dibangun di Tahap 4.
export function CashierPlaceholder() {
  const { user, signOut } = useAuth();
  return (
    <div className="min-h-screen flex items-center justify-center bg-slate-50 px-4">
      <div className="w-full max-w-sm bg-white rounded-2xl border border-slate-200 p-6 space-y-3 text-center">
        <h1 className="text-lg font-extrabold text-[#001E36]">Halo, {user?.fullName}</h1>
        <p className="text-sm text-slate-600">Anda masuk sebagai Kasir. Layar shift dan pencatatan transaksi sedang disiapkan.</p>
        <button onClick={() => void signOut()} className="rounded-xl bg-[#001E36] text-white font-bold px-4 py-2 text-sm">Keluar</button>
      </div>
    </div>
  );
}
