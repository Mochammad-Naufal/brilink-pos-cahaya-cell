import { useState } from 'react';
import { btnGhost, btnPrimary, ErrorNote, errorText, Field, inputCls, MoneyInput, rupiah } from '../settings/ui.tsx';
import type { CountInput, CountLine } from './cashApi.ts';

export const CASH_HINT = {
  SAFE: 'Uang tunai di brankas',
  MAIN_CASH: 'Uang tunai di Kas Induk',
  CASH_DRAWER: 'Uang tunai di laci kasir',
  BANK_ACCOUNT: 'Saldo seperti tampak di aplikasi bank',
  DIGITAL_ACCOUNT: 'Saldo seperti tampak di aplikasi dompet digital',
} as const;
const lineTitle = (l: CountLine) => (l.category === 'CASH_DRAWER' ? `Laci ${l.cashierName ?? l.name}` : l.name);

/**
 * Formulir hitung buta, dipakai Owner dan kasir: isi uang tunai hasil hitung per kas, periksa ringkasan, lalu kirim.
 * Saldo menurut sistem sengaja tidak ditampilkan agar hitungan tidak disesuaikan dengan angka buku.
 */
export function CountForm({ lines, bookOnlyCount, submitLabel, onSubmit }: {
  lines: CountLine[];
  bookOnlyCount: number;
  submitLabel: string;
  onSubmit: (counts: CountInput[], note?: string) => Promise<void>;
}) {
  const [values, setValues] = useState<Record<string, string>>({});
  const [note, setNote] = useState('');
  const [step, setStep] = useState<'input' | 'review'>('input');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const filled = lines.every((l) => values[l.accountId] !== undefined && values[l.accountId] !== '');
  const total = lines.reduce((n, l) => n + Number(values[l.accountId] || 0), 0);

  async function send() {
    setBusy(true); setError(null);
    try {
      await onSubmit(lines.map((l) => ({ accountId: l.accountId, actualBalance: Number(values[l.accountId]) })), note.trim() || undefined);
    } catch (e) { setError(errorText(e)); setStep('input'); } finally { setBusy(false); }
  }

  if (step === 'review') {
    return (
      <div className="space-y-4 fx-fade">
        <p className="text-sm text-slate-600">Periksa hitungan Anda. Setelah dikirim, hasil tidak bisa diubah.</p>
        <ul className="divide-y divide-slate-100 rounded-2xl border border-slate-200 bg-white">
          {lines.map((l) => (
            <li key={l.accountId} className="flex items-center justify-between gap-3 px-4 py-3 text-sm">
              <span className="min-w-0 truncate font-semibold text-slate-700">{lineTitle(l)}</span>
              <span className="shrink-0 font-bold tabular-nums text-[#001E36]">{rupiah(Number(values[l.accountId]))}</span>
            </li>
          ))}
          <li className="flex items-center justify-between gap-3 bg-slate-50 px-4 py-3 text-sm">
            <span className="font-bold text-slate-700">Total hasil hitung</span>
            <span className="font-extrabold tabular-nums text-[#001E36]">{rupiah(total)}</span>
          </li>
        </ul>
        {note.trim() && <p className="rounded-xl bg-slate-100 px-3 py-2 text-xs text-slate-600">Catatan: {note.trim()}</p>}
        <ErrorNote text={error} />
        <div className="flex gap-2">
          <button type="button" className={`${btnGhost} flex-1 py-3`} disabled={busy} onClick={() => setStep('input')}>Ubah</button>
          <button type="button" className={`${btnPrimary} flex-[2] py-3`} disabled={busy} onClick={() => void send()}>{busy ? 'Mengirim…' : submitLabel}</button>
        </div>
      </div>
    );
  }

  return (
    <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); if (filled) setStep('review'); }}>
      <p className="text-sm text-slate-600">Hitung uang tunai di setiap tempat berikut dan lihat saldo rekeningnya di aplikasi, lalu isi nominalnya.</p>
      <div className="space-y-3">
        {lines.map((l) => (
          <Field key={l.accountId} label={lineTitle(l)} hint={CASH_HINT[l.category]}>
            <MoneyInput value={values[l.accountId] ?? ''} onChange={(v) => setValues((p) => ({ ...p, [l.accountId]: v }))} placeholder="0" />
          </Field>
        ))}
      </div>
      {bookOnlyCount > 0 && <p className="text-xs text-slate-500">Laci kasir lain ({bookOnlyCount}) tidak dihitung sekarang; memakai saldo dari penutupan shift terakhirnya.</p>}
      <Field label="Catatan (opsional)">
        <textarea className={inputCls} rows={2} maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Mis. dihitung ulang dua kali" />
      </Field>
      <ErrorNote text={error} />
      <button type="submit" className={`${btnPrimary} w-full py-3`} disabled={!filled}>{filled ? 'Periksa hitungan' : 'Isi semua nominal dulu'}</button>
    </form>
  );
}
