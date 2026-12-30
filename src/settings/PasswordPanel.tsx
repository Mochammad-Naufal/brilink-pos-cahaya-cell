import { useState, type FormEvent } from 'react';
import { ApiError } from '../auth/api.ts';
import { useAuth } from '../auth/AuthContext.tsx';
import { Input, Page, Tear, Ticket } from './ticket.tsx';
import { ErrorNote } from './ui.tsx';

/** Isian password dengan tombol Lihat, supaya salah ketik terlihat sebelum disimpan. */
function Secret({ label, hint, value, onChange, autoComplete }: { label: string; hint?: string; value: string; onChange: (v: string) => void; autoComplete: string }) {
  const [shown, setShown] = useState(false);
  return (
    <Input label={label} hint={hint} type={shown ? 'text' : 'password'} value={value} onChange={onChange} autoComplete={autoComplete} required
      end={<button type="button" aria-label={`${shown ? 'Sembunyikan' : 'Lihat'} ${label.toLowerCase()}`} onClick={() => setShown((v) => !v)} className="h-11 shrink-0 cursor-pointer px-1 text-[15px] font-bold text-[#00529C]">{shown ? 'Tutup' : 'Lihat'}</button>} />
  );
}

/** Owner mengganti passwordnya sendiri. Sesi di perangkat lain berakhir otomatis (diatur server). */
export function PasswordPanel({ onBack }: { onBack: () => void }) {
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
    if (next !== confirm) return setError('Ulangan password baru tidak sama.');
    if (next === current) return setError('Password baru harus berbeda dari yang lama.');
    setBusy(true);
    try {
      await changePassword(current, next);
      setCurrent(''); setNext(''); setConfirm(''); setDone(true);
    } catch (err) {
      setError(err instanceof ApiError && err.code === 'WRONG_CURRENT_PASSWORD' ? 'Password sekarang salah.' : 'Password belum bisa diganti. Periksa isian Anda lalu coba lagi.');
    } finally { setBusy(false); }
  }

  return (
    <Page narrow title="Keamanan" onBack={onBack} action={{ label: 'Simpan password baru', form: 'ganti-password', busy, disabled: !current || !next || !confirm }}>
      <form id="ganti-password" onSubmit={(e) => void submit(e)}>
        <Ticket>
          <div className="px-[18px] pb-5 pt-[18px]"><Secret label="Password sekarang" value={current} onChange={setCurrent} autoComplete="current-password" /></div>
          <Tear />
          <div className="grid gap-4 px-[18px] pb-5 pt-5">
            <Secret label="Password baru" hint="Minimal 10 karakter." value={next} onChange={setNext} autoComplete="new-password" />
            <Secret label="Ulangi password baru" value={confirm} onChange={setConfirm} autoComplete="new-password" />
          </div>
        </Ticket>
        <div className="mt-3 space-y-3 px-0.5">
          <ErrorNote text={error} />
          {done && <p role="status" className="rounded-xl bg-emerald-50 px-3.5 py-2.5 text-sm font-semibold text-emerald-800">Password berhasil diganti.</p>}
          <p className="text-sm leading-relaxed text-slate-600">Setelah diganti, HP atau laptop lain yang sedang masuk akan keluar sendiri.</p>
        </div>
      </form>
    </Page>
  );
}
