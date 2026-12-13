import { useState, type FormEvent } from 'react';
import { ApiError } from '../auth/api.ts';
import { useAuth } from '../auth/AuthContext.tsx';
import { btnPrimary, Card, ErrorNote, Field, inputCls } from './ui.tsx';

/** Owner mengganti passwordnya sendiri. Sesi di perangkat lain berakhir otomatis (diatur server). */
export function PasswordPanel() {
  const { changePassword } = useAuth();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError(null); setDone(false);
    if (next.length < 10) return setError('Password baru minimal 10 karakter.');
    if (next !== confirm) return setError('Konfirmasi password tidak sama.');
    if (next === current) return setError('Password baru harus berbeda dari yang lama.');
    setBusy(true);
    try {
      await changePassword(current, next);
      setCurrent(''); setNext(''); setConfirm(''); setDone(true);
    } catch (err) {
      setError(err instanceof ApiError && err.code === 'WRONG_CURRENT_PASSWORD' ? 'Password saat ini salah.' : 'Password belum bisa diganti. Periksa isian Anda lalu coba lagi.');
    } finally { setBusy(false); }
  }

  return (
    <Card className="mx-auto w-full max-w-xl">
      <form onSubmit={(e) => void submit(e)} className="space-y-3">
        <div>
          <h2 className="text-base font-extrabold text-[#001E36]">Ganti password</h2>
          <p className="mt-0.5 text-sm text-slate-500">Setelah diganti, perangkat lain yang sedang masuk akan keluar otomatis.</p>
        </div>
        <Field label="Password saat ini"><input type="password" className={inputCls} value={current} onChange={(e) => setCurrent(e.target.value)} autoComplete="current-password" required /></Field>
        <Field label="Password baru" hint="Minimal 10 karakter."><input type="password" className={inputCls} value={next} onChange={(e) => setNext(e.target.value)} autoComplete="new-password" required /></Field>
        <Field label="Ulangi password baru"><input type="password" className={inputCls} value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="new-password" required /></Field>
        <ErrorNote text={error} />
        {done && <p role="status" className="rounded-xl bg-emerald-50 px-3 py-2 text-sm font-semibold text-emerald-700">Password berhasil diganti.</p>}
        <button type="submit" className={`${btnPrimary} w-full py-3`} disabled={busy || !current || !next || !confirm}>{busy ? 'Menyimpan…' : 'Simpan password baru'}</button>
      </form>
    </Card>
  );
}
