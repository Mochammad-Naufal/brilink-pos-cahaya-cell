import { useCallback, useEffect, useRef, useState } from 'react';
import { btnPrimary, ErrorNote, errorText, Field, inputCls, MoneyInput } from '../settings/ui.tsx';
import { BottomSheet } from './BottomSheet.tsx';
import { cashierApi } from './cashierApi.ts';

type Req = { id: string; message: string | null };

function RecountForm({ req, onSent }: { req: Req; onSent: () => void }) {
  const [value, setValue] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function send() {
    setBusy(true); setError(null);
    try { await cashierApi.submitRecount(req.id, Number(value), note.trim() || undefined); onSent(); }
    catch (e) { setError(errorText(e)); } finally { setBusy(false); }
  }
  return (
    <div className="space-y-4">
      <p className="text-sm text-slate-600">Hitung semua uang di laci Anda sekarang, lalu ketik jumlahnya. Hasil yang sudah dikirim tidak bisa diubah.</p>
      {req.message && <p className="rounded-xl bg-white px-3 py-2 text-sm text-slate-700">Pesan Owner: {req.message}</p>}
      <Field label="Uang yang Anda hitung di laci"><MoneyInput value={value} onChange={setValue} placeholder="Ketik hasil hitungan" /></Field>
      <Field label="Catatan (opsional)"><input className={inputCls} maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} /></Field>
      <ErrorNote text={error} />
      <button className={`${btnPrimary} w-full py-3`} disabled={busy || value === ''} onClick={() => void send()}>{busy ? 'Mengirim…' : 'Kirim hasil hitung'}</button>
    </div>
  );
}

/** Kartu di layar Transaksi saat Owner meminta kasir menghitung ulang lacinya. Saldo laci disembunyikan sampai hasil terkirim. */
export function RecountCard({ refreshKey, onSent, onFound }: { refreshKey: number; onSent: () => void; onFound: () => void }) {
  const [req, setReq] = useState<Req | null>(null);
  const [open, setOpen] = useState(false);
  const [sent, setSent] = useState(false);
  const found = useRef(onFound);
  found.current = onFound;
  const seen = useRef<string | null>(null);
  const load = useCallback(async () => {
    try {
      const { request } = await cashierApi.recount();
      setReq(request);
      if (request && seen.current !== request.id) { seen.current = request.id; setSent(false); found.current(); }
    } catch { /* kartu opsional: gagal memuat = coba lagi nanti */ }
  }, []);
  useEffect(() => { void load(); }, [load, refreshKey]);
  useEffect(() => {
    const t = setInterval(() => void load(), 30_000);
    return () => clearInterval(t);
  }, [load]);
  const close = useCallback(() => setOpen(false), []);

  if (sent) {
    return (
      <p role="status" className="fx-fade mx-auto flex max-w-3xl items-center justify-between gap-3 rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800 lg:max-w-none">
        <span>Hasil hitung ulang terkirim. Owner akan meninjaunya.</span>
        <button onClick={() => setSent(false)} aria-label="Tutup pemberitahuan" className="rounded-full p-1 hover:bg-emerald-100">✕</button>
      </p>
    );
  }
  if (!req) return null;
  return (
    <>
      <section aria-label="Hitung ulang laci" className="fx-slide mx-auto flex max-w-3xl flex-col gap-3 rounded-2xl border border-[#FF6600]/40 bg-orange-50 p-4 sm:flex-row sm:items-center sm:justify-between lg:max-w-none">
        <div className="min-w-0">
          <p className="text-sm font-extrabold text-[#001E36]">Owner meminta Anda menghitung ulang laci</p>
          <p className="mt-0.5 break-words text-xs text-slate-600">{req.message ? `Pesan Owner: ${req.message}` : 'Hitung uang di laci Anda, lalu kirim jumlahnya.'}</p>
        </div>
        <button className={`${btnPrimary} shrink-0 !bg-[#FF6600] py-2.5`} onClick={() => setOpen(true)}>Mulai hitung</button>
      </section>
      {open && (
        <BottomSheet title="Hitung ulang laci" onClose={close}>
          <RecountForm req={req} onSent={() => { setOpen(false); setReq(null); setSent(true); onSent(); }} />
        </BottomSheet>
      )}
    </>
  );
}
