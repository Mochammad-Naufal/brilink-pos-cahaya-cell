import { useCallback, useEffect, useState } from 'react';
import { cashierReconApi, dateTime, type CountPreview } from '../cash/cashApi.ts';
import { CountForm } from '../cash/CountForm.tsx';
import { btnPrimary, ErrorNote, errorText } from '../settings/ui.tsx';
import { BottomSheet } from './BottomSheet.tsx';

function CountSheetBody({ onSent }: { onSent: () => void }) {
  const [key] = useState(() => crypto.randomUUID());
  const [preview, setPreview] = useState<CountPreview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  useEffect(() => { cashierReconApi.preview().then(setPreview).catch((e) => setError(errorText(e))); }, []);

  if (sent) {
    return (
      <div className="fx-fade space-y-4 py-2 text-center">
        <p className="text-lg font-extrabold text-[#001E36]">Hasil hitung terkirim</p>
        <p className="text-sm text-slate-600">Terima kasih. Owner akan meninjau hasilnya. Anda tidak perlu melakukan apa pun lagi.</p>
        <button className={`${btnPrimary} w-full py-3`} onClick={onSent}>Selesai</button>
      </div>
    );
  }
  if (error) return <ErrorNote text={error} />;
  if (!preview) return <p className="text-sm text-slate-500">Memuat…</p>;
  return (
    <CountForm lines={preview.lines} bookOnlyCount={0} submitLabel="Kirim hasil hitung"
      onSubmit={async (counts, note) => { await cashierReconApi.submit({ idempotencyKey: key, counts, ...(note ? { note } : {}) }); setSent(true); }} />
  );
}

/** Kartu di layar Transaksi: muncul hanya saat Owner memberi izin pencocokan saldo (sekali pakai, ada batas waktu). */
export function ReconcileCard({ refreshKey }: { refreshKey: number }) {
  const [permit, setPermit] = useState<{ id: string; note: string | null; expiresAt: string } | null>(null);
  const [open, setOpen] = useState(false);
  const load = useCallback(async () => {
    try { setPermit((await cashierReconApi.status()).permit); } catch { /* kartu opsional: gagal memuat = tidak ditampilkan */ }
  }, []);
  useEffect(() => { void load(); }, [load, refreshKey]);
  // Izin bisa diberikan Owner saat layar terbuka, jadi cek berkala.
  useEffect(() => {
    const t = setInterval(() => void load(), 60_000);
    return () => clearInterval(t);
  }, [load]);
  const close = useCallback(() => setOpen(false), []);

  if (!permit && !open) return null;
  return (
    <>
      {permit && (
        <section aria-label="Pencocokan saldo" className="fx-slide mx-auto flex max-w-3xl flex-col gap-3 rounded-2xl border border-[#FF6600]/40 bg-orange-50 p-4 sm:flex-row sm:items-center sm:justify-between lg:max-w-none">
          <div className="min-w-0">
            <p className="text-sm font-extrabold text-[#001E36]">Owner meminta pencocokan saldo</p>
            <p className="mt-0.5 text-xs text-slate-600">
              Hitung uang tunai di Kas Induk dan laci Anda, lalu isi saldo rekening seperti tampak di aplikasinya. Berlaku sampai {dateTime(permit.expiresAt)}.
              {permit.note ? ` Catatan Owner: ${permit.note}` : ''}
            </p>
          </div>
          <button className={`${btnPrimary} shrink-0 !bg-[#FF6600] py-2.5`} onClick={() => setOpen(true)}>Mulai hitung</button>
        </section>
      )}
      {open && (
        <BottomSheet title="Pencocokan saldo" onClose={close}>
          <CountSheetBody onSent={() => { setOpen(false); setPermit(null); void load(); }} />
        </BottomSheet>
      )}
    </>
  );
}
