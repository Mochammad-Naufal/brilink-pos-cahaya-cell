import { useState } from 'react';
import { ApiError } from '../auth/api.ts';
import { Badge, Card, ErrorNote, Field, MoneyInput, btnPrimary, errorText, inputCls, rupiah, useLoad } from '../settings/ui.tsx';
import { cashierApi, type CloseResult } from './cashierApi.ts';

const CATEGORY: Record<string, string> = { CASH_DRAWER: 'Laci kas', MAIN_CASH: 'Kas Induk', SAFE: 'Brankas', BANK_ACCOUNT: 'Rekening bank', DIGITAL_ACCOUNT: 'Rekening digital' };

export function CloseShift({ onClosed }: { onClosed: () => void }) {
  const { data, error: loadError } = useLoad(() => cashierApi.closingPreview());
  const [actual, setActual] = useState<Record<string, string>>({});
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<CloseResult | null>(null);

  if (result) {
    return (
      <Card className="space-y-3">
        <h2 className="text-base font-extrabold text-[#001E36]">Shift ditutup</h2>
        {result.hasVariance
          ? <p className="text-sm text-amber-700">Ada selisih yang dicatat. Owner akan meninjaunya.</p>
          : <p className="text-sm text-emerald-700">Semua saldo cocok dengan pembukuan.</p>}
        <ul className="divide-y divide-slate-100 text-sm">
          {result.closings.map((c) => (
            <li key={c.accountId} className="flex items-center justify-between py-2">
              <span>{c.name}</span>
              <span className="text-slate-600">{rupiah(c.actualBalance)}{c.variance !== 0 && <b className="ml-2 text-amber-700">({c.variance > 0 ? '+' : '−'}{rupiah(Math.abs(c.variance))})</b>}</span>
            </li>
          ))}
        </ul>
        <button className={btnPrimary} onClick={onClosed}>Selesai</button>
      </Card>
    );
  }
  if (loadError) return <ErrorNote text={loadError} />;
  if (!data) return <p className="text-sm text-slate-500">Memuat…</p>;

  const rows = data.accounts.map((a) => {
    const filled = actual[a.accountId] !== undefined && actual[a.accountId] !== '';
    const variance = filled ? Number(actual[a.accountId]) - a.expectedBalance : null;
    return { ...a, filled, variance };
  });
  const allFilled = rows.every((r) => r.filled);
  const needNote = rows.some((r) => r.variance !== null && r.variance !== 0 && !(notes[r.accountId] ?? '').trim());

  async function submit() {
    setBusy(true);
    setError(null);
    try {
      setResult(await cashierApi.close(rows.map((r) => ({
        accountId: r.accountId, actualBalance: Number(actual[r.accountId]),
        ...((notes[r.accountId] ?? '').trim() ? { note: notes[r.accountId].trim() } : {}),
      }))));
    } catch (e) {
      setError(e instanceof ApiError ? e.message : errorText(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-3">
      <Card>
        <h2 className="text-base font-extrabold text-[#001E36]">Tutup shift</h2>
        <p className="mt-1 text-sm text-slate-600">Hitung saldo akhir laci dan setiap rekening yang dipakai hari ini, lalu isi di bawah. Bila ada selisih, periksa ulang dulu; kalau belum ketemu, wajib isi catatan.</p>
      </Card>
      {rows.map((r) => (
        <Card key={r.accountId} className="space-y-2">
          <div className="flex items-center justify-between">
            <div><p className="text-sm font-bold text-[#001E36]">{r.name}</p><p className="text-[11px] text-slate-400">{CATEGORY[r.category] ?? r.category}</p></div>
            <div className="text-right text-xs text-slate-500">Menurut pembukuan<br /><b className="text-sm text-slate-700">{rupiah(r.expectedBalance)}</b></div>
          </div>
          <Field label="Saldo akhir sebenarnya">
            <MoneyInput value={actual[r.accountId] ?? ''} onChange={(v) => setActual({ ...actual, [r.accountId]: v })} placeholder="0" />
          </Field>
          {r.variance !== null && r.variance === 0 && <Badge tone="green">Cocok</Badge>}
          {r.variance !== null && r.variance !== 0 && (
            <div className="space-y-2">
              <p className="text-sm font-semibold text-amber-700">Selisih {r.variance > 0 ? 'lebih' : 'kurang'} {rupiah(Math.abs(r.variance))}. Periksa ulang hitungan dan transaksi hari ini.</p>
              <Field label="Catatan selisih (wajib bila belum ketemu)">
                <input className={inputCls} maxLength={300} value={notes[r.accountId] ?? ''} onChange={(e) => setNotes({ ...notes, [r.accountId]: e.target.value })} />
              </Field>
            </div>
          )}
        </Card>
      ))}
      <ErrorNote text={error} />
      <button className={`${btnPrimary} w-full py-3`} disabled={busy || !allFilled || needNote} onClick={() => void submit()}>
        {busy ? 'Menutup…' : 'Tutup shift'}
      </button>
    </div>
  );
}
