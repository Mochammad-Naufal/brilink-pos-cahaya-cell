import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { ApiError } from '../auth/api.ts';
import { useAuth } from '../auth/AuthContext.tsx';
import { Field, btnPrimary, inputCls } from '../settings/ui.tsx';
import { BottomSheet } from './BottomSheet.tsx';
import { SalarySheet } from './SalarySheet.tsx';

function ChangePasswordSheet({ onClose }: { onClose: () => void }) {
  const { changePassword } = useAuth();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (next.length < 10) return setError('Password baru minimal 10 karakter.');
    if (next !== confirm) return setError('Konfirmasi password tidak sama.');
    if (next === current) return setError('Password baru harus berbeda dari yang lama.');
    setBusy(true);
    try { await changePassword(current, next); setDone(true); }
    catch (err) { setError(err instanceof ApiError && err.code === 'WRONG_CURRENT_PASSWORD' ? 'Password saat ini salah.' : 'Gagal mengganti password. Periksa isian Anda lalu coba lagi.'); }
    finally { setBusy(false); }
  }

  return (
    <BottomSheet title="Ganti password" onClose={onClose}>
      {done ? (
        <div className="space-y-3">
          <p role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">Password diganti.</p>
          <button className={`${btnPrimary} w-full py-3`} onClick={onClose}>Selesai</button>
        </div>
      ) : (
        <form onSubmit={(e) => void submit(e)} className="space-y-3">
          <Field label="Password saat ini"><input type="password" className={inputCls} value={current} onChange={(e) => setCurrent(e.target.value)} autoComplete="current-password" required /></Field>
          <Field label="Password baru" hint="Minimal 10 karakter."><input type="password" className={inputCls} value={next} onChange={(e) => setNext(e.target.value)} autoComplete="new-password" required /></Field>
          <Field label="Ulangi password baru"><input type="password" className={inputCls} value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="new-password" required /></Field>
          {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
          <button type="submit" disabled={busy} className={`${btnPrimary} w-full py-3`}>{busy ? 'Menyimpan…' : 'Simpan password baru'}</button>
        </form>
      )}
    </BottomSheet>
  );
}

const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join('');

/** Foto kasir di pojok kanan atas; membuka menu Gaji saya, Ganti password, dan Keluar. */
export function ProfileMenu({ photo }: { photo: string | null }) {
  const { user, signOut } = useAuth();
  const [open, setOpen] = useState(false);
  const [pw, setPw] = useState(false);
  const [salary, setSalary] = useState(false);
  const closeSalary = useCallback(() => setSalary(false), []);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const down = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', down);
    window.addEventListener('keydown', key);
    return () => { document.removeEventListener('mousedown', down); window.removeEventListener('keydown', key); };
  }, [open]);

  const item = 'block w-full px-4 py-2.5 text-left text-sm font-semibold text-slate-700 hover:bg-slate-50';
  return (
    <div ref={box} className="relative">
      <button onClick={() => setOpen((o) => !o)} aria-haspopup="menu" aria-expanded={open} aria-label="Menu akun"
        className="flex h-10 w-10 items-center justify-center overflow-hidden rounded-full bg-[#001E36] text-sm font-extrabold text-white ring-2 ring-white outline-none focus-visible:ring-[#FF6600]">
        {photo ? <img src={photo} alt="" className="h-full w-full object-cover" /> : initials(user?.fullName ?? '')}
      </button>
      {open && (
        <div role="menu" className="fx-fade absolute right-0 top-12 z-30 w-56 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl">
          <div className="border-b border-slate-100 px-4 py-3">
            <p className="truncate text-sm font-extrabold text-[#001E36]">{user?.fullName}</p>
            <p className="truncate text-xs text-slate-500">@{user?.username}</p>
          </div>
          <button role="menuitem" className={item} onClick={() => { setOpen(false); setSalary(true); }}>Gaji saya</button>
          <button role="menuitem" className={item} onClick={() => { setOpen(false); setPw(true); }}>Ganti password</button>
          <button role="menuitem" className={`${item} !text-red-600`} onClick={() => void signOut()}>Keluar</button>
        </div>
      )}
      {salary && <SalarySheet onClose={closeSalary} />}
      {pw && <ChangePasswordSheet onClose={() => setPw(false)} />}
    </div>
  );
}
