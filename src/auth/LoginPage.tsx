import { useState, type FormEvent } from 'react';
import { ApiError } from './api.ts';
import { useAuth } from './AuthContext.tsx';

export function LoginPage() {
  const { signIn } = useAuth();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await signIn(username.trim(), password);
    } catch (err) {
      if (err instanceof ApiError && err.code === 'ACCOUNT_TEMPORARILY_LOCKED') {
        const minutes = Math.max(1, Math.ceil(Number(err.extra.retryAfterSeconds ?? 60) / 60));
        setError(`Terlalu banyak percobaan gagal. Coba lagi sekitar ${minutes} menit lagi.`);
      } else if (err instanceof ApiError && err.status === 401) {
        setError('Username atau password salah.');
      } else {
        setError('Tidak dapat terhubung ke server. Coba lagi sebentar.');
      }
      setPassword('');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-slate-50 px-4">
      <form onSubmit={submit} className="w-full max-w-sm bg-white rounded-2xl shadow-sm border border-slate-200 p-6 space-y-4">
        <div className="text-center space-y-1">
          <div className="mx-auto w-12 h-12 rounded-2xl bg-[#001E36] flex items-center justify-center font-black text-white">
            <span className="text-[#FF6600]">B</span>RI
          </div>
          <h1 className="text-lg font-extrabold text-[#001E36]">BRILink POS</h1>
          <p className="text-xs text-slate-500">Cahaya Cell — masuk untuk melanjutkan</p>
        </div>
        <label className="block text-sm font-semibold text-slate-700">
          Username
          <input
            className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm outline-none focus:border-[#001E36]"
            value={username} onChange={(e) => setUsername(e.target.value)}
            autoComplete="username" autoCapitalize="none" required autoFocus
          />
        </label>
        <label className="block text-sm font-semibold text-slate-700">
          Password
          <input
            type="password"
            className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm outline-none focus:border-[#001E36]"
            value={password} onChange={(e) => setPassword(e.target.value)}
            autoComplete="current-password" required
          />
        </label>
        {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
        <button
          type="submit" disabled={busy}
          className="w-full rounded-xl bg-[#001E36] text-white font-bold py-2.5 text-sm disabled:opacity-60"
        >
          {busy ? 'Memproses…' : 'Masuk'}
        </button>
      </form>
    </div>
  );
}
