import { BackLayer } from '../nav/BackLayer.tsx';
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { btnGhost, Spinner } from '../schedule/fx.tsx';
import { settingsApi } from '../settings/settingsApi.ts';
import { ErrorNote, errorText, inputCls } from '../settings/ui.tsx';

/**
 * Hapus akun dengan verifikasi 2 langkah: (1) peringatan dan "Lanjutkan", (2) ketik ulang username.
 * Username juga dicocokkan di server, jadi langkah kedua tidak bisa dilewati.
 */
export function DeleteCashierDialog({ id, fullName, username, onClose, onDeleted }: { id: string; fullName: string; username: string; onClose: () => void; onDeleted: () => void }) {
  const [step, setStep] = useState<1 | 2>(1);
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const match = typed.trim().toLowerCase() === username.toLowerCase();

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' && !busy) onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, busy]);

  async function confirm() {
    setBusy(true); setError(null);
    try { await settingsApi.deleteCashier(id, typed.trim()); onDeleted(); } catch (e) { setError(errorText(e)); setBusy(false); }
  }

  return createPortal(
    <div className="fixed inset-0 z-[60] flex items-center justify-center p-4">
      <BackLayer onBack={() => { if (busy) return false; onClose(); }} />
      <div className="fx-backdrop absolute inset-0 bg-slate-900/50" onClick={() => !busy && onClose()} aria-hidden />
      <div role="alertdialog" aria-modal="true" aria-labelledby="del-title" className="fx-fade relative w-full max-w-md rounded-2xl bg-white p-5 shadow-2xl">
        <div className="mb-3 flex items-center gap-2 text-[11px] font-bold uppercase tracking-wider text-rose-600">
          <span className="h-1.5 w-6 rounded-full bg-rose-500" />
          <span className={`h-1.5 w-6 rounded-full ${step === 2 ? 'bg-rose-500' : 'bg-rose-200'}`} />
          Langkah {step} dari 2
        </div>
        {step === 1 ? (
          <div className="space-y-3">
            <h2 id="del-title" className="text-lg font-extrabold text-[#001E36]">Hapus akun {fullName}?</h2>
            <ul className="list-disc space-y-1 pl-5 text-sm text-slate-600">
              <li>Akun dihapus <b>permanen</b> dan <b>tidak bisa dikembalikan</b>.</li>
              <li>Hanya bisa untuk akun yang belum pernah dipakai (belum login, tanpa shift, transaksi, atau jadwal). Kas awal laci, jika ada, dibatalkan lewat jurnal pembalik.</li>
              <li>Untuk kasir yang sudah pernah bekerja atau berhenti, gunakan <b>Nonaktifkan akun</b> agar riwayatnya tetap utuh.</li>
            </ul>
            <div className="flex justify-end gap-2 pt-1">
              <button className={btnGhost} onClick={onClose}>Batal</button>
              <button className="rounded-xl bg-rose-600 px-4 py-2 text-sm font-bold text-white transition duration-150 hover:bg-rose-700 active:scale-[0.97] motion-reduce:transition-none" onClick={() => setStep(2)}>Lanjutkan</button>
            </div>
          </div>
        ) : (
          <div className="fx-fade space-y-3">
            <h2 id="del-title" className="text-lg font-extrabold text-[#001E36]">Konfirmasi penghapusan</h2>
            <p className="text-sm text-slate-600">Untuk memastikan tidak salah pencet, ketik username kasir: <code className="rounded bg-slate-100 px-1.5 py-0.5 font-bold text-[#001E36]">{username}</code></p>
            <input className={inputCls} value={typed} onChange={(e) => setTyped(e.target.value)} placeholder="Ketik username di sini" autoFocus autoCapitalize="none" autoComplete="off" spellCheck={false} disabled={busy}
              onKeyDown={(e) => { if (e.key === 'Enter' && match && !busy) void confirm(); }} />
            <ErrorNote text={error} />
            <div className="flex justify-end gap-2 pt-1">
              <button className={btnGhost} disabled={busy} onClick={() => { setStep(1); setTyped(''); setError(null); }}>Kembali</button>
              <button className="rounded-xl bg-rose-600 px-4 py-2 text-sm font-bold text-white transition duration-150 hover:bg-rose-700 active:scale-[0.97] disabled:opacity-40 motion-reduce:transition-none" disabled={!match || busy} onClick={() => void confirm()}>{busy && <Spinner />}Hapus permanen</button>
            </div>
          </div>
        )}
      </div>
    </div>,
    document.body,
  );
}
