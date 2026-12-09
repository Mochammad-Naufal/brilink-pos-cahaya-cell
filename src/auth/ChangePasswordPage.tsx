import { useState, type FormEvent } from 'react';
import { ApiError } from './api.ts';
import { useAuth } from './AuthContext.tsx';

export function ChangePasswordPage() {
  const { user, changePassword, signOut } = useAuth();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (next.length < 10) return setError('Password baru minimal 10 karakter.');
    if (next !== confirm) return setError('Konfirmasi password tidak sama.');
    if (next === current) return setError('Password baru harus berbeda dari yang lama.');
    setBusy(true);
    try {
      await changePassword(current, next);
    } catch (err) {
      setError(
        err instanceof ApiError && err.code === 'WRONG_CURRENT_PASSWORD'
          ? 'Password saat ini salah.'
          : 'Gagal mengganti password. Periksa isian Anda lalu coba lagi.',
      );
    } finally {
      setBusy(false);
    }
  }

  const input = 'mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm outline-none focus:border-[#001E36]';
  return (
    <div className="min-h-screen flex items-center justify-center bg-slate-50 px-4">
      <form onSubmit={submit} className="w-full max-w-sm bg-white rounded-2xl shadow-sm border border-slate-200 p-6 space-y-4">
        <div className="space-y-1">
          <h1 className="text-lg font-extrabold text-[#001E36]">Ganti password</h1>
          <p className="text-xs text-slate-500">
            Halo {user?.fullName}. Demi keamanan, Anda harus mengganti password awal sebelum memakai aplikasi.
          </p>
        </div>
        <label className="block text-sm font-semibold text-slate-700">Password saat ini
          <input type="password" className={input} value={current} onChange={(e) => setCurrent(e.target.value)} autoComplete="current-password" required />
        </label>
        <label className="block text-sm font-semibold text-slate-700">Password baru (min. 10 karakter)
          <input type="password" className={input} value={next} onChange={(e) => setNext(e.target.value)} autoComplete="new-password" required />
        </label>
        <label className="block text-sm font-semibold text-slate-700">Ulangi password baru
          <input type="password" className={input} value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="new-password" required />
        </label>
        {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
        <button type="submit" disabled={busy} className="w-full rounded-xl bg-[#001E36] text-white font-bold py-2.5 text-sm disabled:opacity-60">
          {busy ? 'Menyimpan…' : 'Simpan password baru'}
        </button>
        <button type="button" onClick={() => void signOut()} className="w-full text-xs text-slate-500 underline">Keluar</button>
      </form>
    </div>
  );
}
