import { useState } from 'react';
import { cashApi, dateTime, type ReconDetail, type ReconStatus } from '../cash/cashApi.ts';
import { Badge, btnGhost, btnPrimary, Card, ErrorNote, errorText, inputCls, rupiah } from '../settings/ui.tsx';

export const STATUS: Record<ReconStatus, { tone: 'green' | 'slate' | 'amber'; label: string }> = {
  NO_VARIANCE: { tone: 'green', label: 'Cocok' },
  PENDING_REVIEW: { tone: 'amber', label: 'Perlu ditinjau' },
  APPROVED: { tone: 'slate', label: 'Selisih dibukukan' },
  DISMISSED: { tone: 'slate', label: 'Selisih tidak dibukukan' },
};
const SOURCE = { OWNER: 'Owner', CASHIER_PERMIT: 'Kasir berizin' } as const;

export const varianceText = (v: number) => (v === 0 ? 'Cocok' : v < 0 ? `Kurang ${rupiah(-v)}` : `Lebih ${rupiah(v)}`);
export const varianceCls = (v: number) => (v === 0 ? 'text-emerald-700' : v < 0 ? 'text-red-600' : 'text-amber-700');

/** Rincian satu pencocokan, dengan tombol tinjauan Owner bila selisihnya belum diputuskan. */
export function ReconcileDetail({ detail, onBack, onChanged }: { detail: ReconDetail; onBack: () => void; onChanged: (d: ReconDetail) => void }) {
  const [dismissing, setDismissing] = useState(false);
  const [reason, setReason] = useState('');
  const [approveNote, setApproveNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const st = STATUS[detail.status];

  async function run(fn: () => Promise<ReconDetail>) {
    setBusy(true); setError(null);
    try { onChanged(await fn()); } catch (e) { setError(errorText(e)); } finally { setBusy(false); }
  }

  return (
    <div className="fx-slide space-y-4">
      <button className={btnGhost} onClick={onBack}>← Kembali</button>
      <Card className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-extrabold text-[#001E36]">Pencocokan {dateTime(detail.countedAt)}</h2>
          <Badge tone={st.tone}>{st.label}</Badge>
        </div>
        <p className="text-sm text-slate-600">
          Dihitung oleh <b>{detail.performedBy}</b> ({SOURCE[detail.source]}).
          {detail.note && <> Catatan: {detail.note}</>}
        </p>
        <div className="grid grid-cols-3 gap-2 text-center">
          <div className="rounded-xl bg-slate-50 p-2.5"><p className="text-[11px] font-semibold text-slate-500">Menurut sistem</p><p className="mt-0.5 text-sm font-extrabold tabular-nums text-[#001E36] sm:text-base">{rupiah(detail.totalExpected)}</p></div>
          <div className="rounded-xl bg-slate-50 p-2.5"><p className="text-[11px] font-semibold text-slate-500">Hasil hitung</p><p className="mt-0.5 text-sm font-extrabold tabular-nums text-[#001E36] sm:text-base">{rupiah(detail.totalActual)}</p></div>
          <div className="rounded-xl bg-slate-50 p-2.5"><p className="text-[11px] font-semibold text-slate-500">Selisih</p><p className={`mt-0.5 text-sm font-extrabold tabular-nums sm:text-base ${varianceCls(detail.totalVariance)}`}>{detail.totalVariance === 0 ? 'Rp0' : `${detail.totalVariance < 0 ? '-' : '+'}${rupiah(Math.abs(detail.totalVariance))}`}</p></div>
        </div>
      </Card>

      <Card className="!p-0 overflow-hidden">
        <h3 className="border-b border-slate-100 px-4 py-3 text-sm font-extrabold text-[#001E36]">Per kas</h3>
        <ul className="divide-y divide-slate-100">
          {detail.lines.map((l) => (
            <li key={l.accountId} className="px-4 py-3 text-sm">
              <div className="flex flex-wrap items-center justify-between gap-x-3">
                <p className="font-semibold text-slate-800">{l.name}</p>
                {l.counted
                  ? <p className={`font-bold ${varianceCls(l.variance)}`}>{varianceText(l.variance)}</p>
                  : <p className="text-xs text-slate-400">{l.category === 'SAFE' ? 'Otomatis dari catatan' : 'Tidak dihitung · saldo buku'}</p>}
              </div>
              <p className="mt-0.5 text-xs text-slate-500">
                {l.counted ? <>Hitung <b className="tabular-nums text-slate-700">{rupiah(l.actualBalance)}</b> · sistem <span className="tabular-nums">{rupiah(l.expectedBalance)}</span></> : <span className="tabular-nums">{rupiah(l.expectedBalance)}</span>}
              </p>
            </li>
          ))}
        </ul>
      </Card>

      {detail.reviewedBy && (
        <p className="rounded-xl bg-slate-100 px-4 py-3 text-sm text-slate-600">
          Ditinjau oleh <b>{detail.reviewedBy}</b>{detail.reviewedAt ? `, ${dateTime(detail.reviewedAt)}` : ''}.{detail.reviewNote ? ` Catatan: ${detail.reviewNote}` : ''}
        </p>
      )}

      {detail.status === 'PENDING_REVIEW' && (
        <Card className="space-y-3">
          <h3 className="text-sm font-extrabold text-[#001E36]">Putuskan selisih</h3>
          <p className="text-sm text-slate-600">Menyetujui akan mencatat selisih ke akun Selisih Kas dan Saldo, sehingga saldo kas mengikuti hasil hitung. Transaksi yang sudah ada tidak diubah.</p>
          <ErrorNote text={error} />
          {!dismissing ? (
            <>
              <input className={inputCls} maxLength={300} value={approveNote} onChange={(e) => setApproveNote(e.target.value)} placeholder="Catatan (opsional)" aria-label="Catatan persetujuan" />
              <div className="flex flex-col gap-2 sm:flex-row">
                <button className={`${btnPrimary} sm:flex-1`} disabled={busy} onClick={() => void run(() => cashApi.approve(detail.id, approveNote.trim() || undefined))}>{busy ? 'Memproses…' : 'Setujui dan catat selisih'}</button>
                <button className={`${btnGhost} py-2.5 sm:flex-1`} disabled={busy} onClick={() => setDismissing(true)}>Jangan catat selisih</button>
              </div>
            </>
          ) : (
            <>
              <textarea className={inputCls} rows={2} maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Alasan tidak mencatat selisih (wajib), mis. hitungan keliru" aria-label="Alasan tidak mencatat selisih" />
              <div className="flex gap-2">
                <button className={`${btnGhost} flex-1 py-2.5`} disabled={busy} onClick={() => { setDismissing(false); setError(null); }}>Batal</button>
                <button className={`${btnPrimary} flex-[2]`} disabled={busy || !reason.trim()} onClick={() => void run(() => cashApi.dismiss(detail.id, reason.trim()))}>Simpan keputusan</button>
              </div>
            </>
          )}
        </Card>
      )}
    </div>
  );
}
