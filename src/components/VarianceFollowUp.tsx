import { useCallback, useEffect, useState } from 'react';
import { ApiError } from '../auth/api';
import { ownerApi, type VarianceInfo } from '../owner/ownerApi';
import { formatIDR } from '../utils/format';

const KIND = { OPENING: 'saat buka shift', CLOSING: 'saat tutup shift', RECONCILIATION: 'pada pencocokan saldo', RECOUNT: 'pada hitung ulang' } as const;
const when = (iso: string) => new Date(iso).toLocaleString('id-ID', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: 'Asia/Jakarta' });
const plusMinus = (v: number) => (v > 0 ? `+${formatIDR(v)}` : formatIDR(v));
const ghost = 'px-4 py-2.5 rounded-xl border border-slate-300 text-slate-700 hover:bg-slate-100 font-bold text-xs transition-colors cursor-pointer disabled:opacity-50';
const solid = 'px-4 py-2.5 rounded-xl bg-[#00529C] hover:bg-[#00417d] text-white font-bold text-xs transition-colors cursor-pointer disabled:opacity-50';
const input = 'w-full text-xs p-3 rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-[#00529C]/30 focus:border-[#00529C]';

/** Bahan pemeriksaan Owner di modal Tinjau: jejak uang laci sejak hitungan terakhir, dan hitung ulang oleh kasir. */
export function VarianceFollowUp({ shiftId, phase, onActive, onChanged }: {
  shiftId: string; phase: 'OPENING' | 'CLOSING'; onActive: (active: boolean) => void; onChanged?: () => void;
}) {
  const [info, setInfo] = useState<VarianceInfo | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState(false);
  const [text, setText] = useState('');

  const accept = useCallback((i: VarianceInfo) => {
    setInfo(i);
    onActive(i.recount?.status === 'REQUESTED' || i.recount?.status === 'PENDING_REVIEW');
  }, [onActive]);
  const load = useCallback(() => {
    ownerApi.varianceInfo(shiftId, phase).then((i) => { accept(i); setError(null); }).catch(() => setError('Jejak uang laci belum bisa dimuat.'));
  }, [shiftId, phase, accept]);
  useEffect(() => { load(); return () => onActive(false); }, [load, onActive]);
  const waiting = info?.recount?.status === 'REQUESTED';
  // Selama menunggu kasir, cek berkala supaya hasilnya muncul tanpa menutup modal.
  useEffect(() => {
    if (!waiting) return;
    const t = setInterval(load, 15_000);
    return () => clearInterval(t);
  }, [waiting, load]);

  async function run(fn: () => Promise<VarianceInfo>) {
    setBusy(true); setError(null);
    try { accept(await fn()); setText(''); setAsking(false); onChanged?.(); }
    catch (e) { setError(e instanceof ApiError ? e.message : 'Tidak dapat terhubung ke server. Coba lagi.'); load(); }
    finally { setBusy(false); }
  }

  if (!info) return <p className="text-xs text-slate-500">{error ?? 'Memuat jejak uang laci…'}</p>;
  const { lastCount, movements, recount: r } = info;
  const at = phase === 'OPENING' ? 'buka shift' : 'tutup shift';
  return (
    <div className="space-y-4">
      <div>
        <h4 className="text-xs font-bold text-[#001E36] mb-1.5">Jejak uang laci sebelum {at}</h4>
        <div className="text-xs text-slate-700 bg-slate-50 p-3 rounded-xl border border-slate-100 space-y-1.5">
          <p>{lastCount
            ? <>Terakhir dihitung <b className="tabular-nums">{formatIDR(lastCount.amount)}</b> {KIND[lastCount.kind]}, {when(lastCount.at)}, oleh {lastCount.by}.</>
            : 'Laci ini belum pernah dihitung sebelumnya.'}</p>
          {movements.total === 0
            ? <p>Setelah itu tidak ada pergerakan uang yang tercatat.</p>
            : (
              <>
                <p>Setelah itu ada {movements.total} pergerakan tercatat, total <b className="tabular-nums">{plusMinus(movements.net)}</b>.{movements.total > movements.recent.length && ` ${movements.recent.length} terakhir:`}</p>
                <ul className="divide-y divide-slate-200/70">
                  {movements.recent.map((m, i) => (
                    <li key={i} className="flex items-baseline justify-between gap-3 py-1">
                      <span className="min-w-0 break-words">{when(m.at)}, {m.description}</span>
                      <span className="shrink-0 font-semibold tabular-nums">{plusMinus(m.amount)}</span>
                    </li>
                  ))}
                </ul>
              </>
            )}
        </div>
      </div>

      <div>
        <h4 className="text-xs font-bold text-[#001E36] mb-1.5">Hitung ulang laci</h4>
        {r?.status === 'REQUESTED' && (
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-amber-900 bg-amber-50 p-3 rounded-xl border border-amber-200">
            <span>Menunggu kasir menghitung. Diminta {when(r.requestedAt)}.</span>
            <button type="button" className={ghost} disabled={busy} onClick={() => void run(() => ownerApi.cancelRecount(r.id))}>Batalkan permintaan</button>
          </div>
        )}
        {r?.status === 'PENDING_REVIEW' && r.variance !== null && (
          <div className="text-xs text-slate-700 bg-blue-50/70 p-3 rounded-xl border border-blue-200 space-y-2.5">
            <p>Kasir menghitung <b className="tabular-nums">{formatIDR(r.actual ?? 0)}</b> pada {r.countedAt && when(r.countedAt)}. Saldo sistem saat itu <b className="tabular-nums">{formatIDR(r.expected ?? 0)}</b>, jadi {r.variance < 0 ? 'kurang' : 'lebih'} <b className="tabular-nums">{formatIDR(Math.abs(r.variance))}</b>.</p>
            {r.cashierNote && <p className="break-words">Catatan kasir: {r.cashierNote}</p>}
            {r.stale && <p className="font-semibold text-amber-800">Laci sudah dihitung lagi setelah hasil ini, jadi saldonya sudah benar dan hasil ini tidak bisa dipakai.</p>}
            <input className={input} value={text} maxLength={300} onChange={(e) => setText(e.target.value)} aria-label="Catatan atas hasil hitung ulang" placeholder="Catatan (wajib bila hasil tidak dipakai)" />
            <div className="flex flex-col sm:flex-row gap-2">
              <button type="button" className={ghost} disabled={busy || !text.trim()} onClick={() => void run(() => ownerApi.decideRecount(r.id, false, text.trim()))}>Tidak dipakai</button>
              <button type="button" className={`${solid} sm:ml-auto`} disabled={busy || r.stale} onClick={() => void run(() => ownerApi.decideRecount(r.id, true, text.trim() || undefined))}>Pakai hasil ini, sesuaikan saldo</button>
            </div>
          </div>
        )}
        {r?.status === 'MATCHED' && <p className="text-xs text-emerald-800 bg-emerald-50 p-3 rounded-xl border border-emerald-200">Kasir menghitung ulang dan hasilnya cocok dengan saldo sekarang, {formatIDR(r.actual ?? 0)}.</p>}
        {r?.status === 'APPLIED' && <p className="text-xs text-emerald-800 bg-emerald-50 p-3 rounded-xl border border-emerald-200">Hasil hitung ulang sudah dipakai. Saldo laci disesuaikan {plusMinus(r.variance ?? 0)}.</p>}
        {r?.status === 'DISMISSED' && <p className="text-xs text-slate-600 mb-2">Hasil hitung ulang terakhir tidak dipakai.</p>}

        {info.canRequest && !asking && <button type="button" className={`${ghost} mt-2`} onClick={() => setAsking(true)}>Minta kasir hitung ulang</button>}
        {info.canRequest && asking && (
          <div className="mt-2 space-y-2">
            <input className={input} value={text} maxLength={300} autoFocus onChange={(e) => setText(e.target.value)} aria-label="Pesan untuk kasir" placeholder="Pesan untuk kasir (opsional)" />
            <div className="flex gap-2">
              <button type="button" className={solid} disabled={busy} onClick={() => void run(() => ownerApi.requestRecount(shiftId, phase, text.trim() || undefined))}>Kirim permintaan</button>
              <button type="button" className={ghost} disabled={busy} onClick={() => { setAsking(false); setText(''); }}>Batal</button>
            </div>
          </div>
        )}
        {!info.canRequest && info.blockedReason && <p className="text-xs text-slate-600">{info.blockedReason}</p>}
        {error && <p role="alert" className="mt-2 text-xs font-semibold text-red-600">{error}</p>}
      </div>
    </div>
  );
}
