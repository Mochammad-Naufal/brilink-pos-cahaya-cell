import { useEffect, useState, type ReactNode } from 'react';
import { History, VarianceReviewModal, varianceText } from '../components/VarianceReviewModal';
import { settledLabel } from '../debts/debtsApi.ts';
import { ownerApi, type CashierVariance } from '../owner/ownerApi.ts';
import { btnAccent, btnGhost } from '../schedule/fx.tsx';
import { hm, scheduleApi, type CashierShift, type ShiftCountLine } from '../schedule/scheduleApi.ts';
import { Badge, errorText, useLoad } from '../settings/ui.tsx';
import type { OwnerActionItem } from '../types/dashboard.ts';
import { formatIDR } from '../utils/format.ts';
import { Section } from './Section.tsx';
import { dayShort } from './shared.tsx';

const addDays = (iso: string, n: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
const cap = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

/** Selisih yang masih menunggu keputusan Owner. Tampil paling atas, dan hilang setelah diputuskan. */
export function PendingVariances({ cashierId, today, refreshKey, onChanged }: { cashierId: string; today: string; refreshKey: number; onChanged: () => void }) {
  const { data, error, reload } = useLoad(() => ownerApi.cashierRecord(cashierId, today, today), refreshKey);
  const [item, setItem] = useState<OwnerActionItem | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [all, setAll] = useState(false);
  if (error && !data) return <p role="alert" className="text-sm text-red-600">Selisih yang belum ditinjau tidak bisa dimuat: {error}</p>;
  if (!data || (data.pending.length === 0 && !item)) return null;
  return (
    <>
      <ul className="space-y-2" aria-label="Selisih yang perlu ditinjau">
        {(all ? data.pending : data.pending.slice(0, 2)).map((p) => {
          const auto = p.closeType === 'AUTO';
          return (
            <li key={p.id} className="fx-fade flex flex-col gap-3 rounded-2xl border border-rose-200 bg-rose-50 p-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0">
                <p className="text-sm font-extrabold text-[#001E36]">
                  {auto ? 'Kasir lupa menutup shift, laci belum dihitung' : `Saldo ${p.phase === 'OPENING' ? 'buka' : 'tutup'} shift ${(p.variance ?? 0) === 0 ? 'berbeda antar rekening' : varianceText(p.variance ?? 0)}`}
                </p>
                <p className="mt-0.5 break-words text-xs text-slate-600">{p.submittedAt}{p.cashierNote ? `. Catatan kasir: ${p.cashierNote}` : ''}</p>
                {p.recountStatus && <p className="mt-1 text-xs font-bold text-amber-800">{p.recountStatus === 'REQUESTED' ? 'Menunggu kasir menghitung ulang laci' : 'Hasil hitung ulang sudah masuk, perlu keputusan'}</p>}
                {!p.recountStatus && p.status === 'investigated' && <p className="mt-1 text-xs font-bold text-slate-600">Sudah ditinjau, masih dipantau{p.reviewNote ? `: ${p.reviewNote}` : ''}</p>}
              </div>
              <button className={`${btnAccent} shrink-0`} onClick={() => { setFailed(null); setItem(p); }}>Tinjau</button>
            </li>
          );
        })}
      </ul>
      {data.pending.length > 2 && <button type="button" className={btnGhost} onClick={() => setAll((v) => !v)}>{all ? 'Tampilkan lebih sedikit' : `Lihat ${data.pending.length - 2} selisih lain yang perlu ditinjau`}</button>}
      {failed && <p role="alert" className="text-sm text-red-600">{failed}</p>}
      <VarianceReviewModal
        item={item}
        onClose={() => setItem(null)}
        onChanged={() => void reload()}
        onDecide={async (shiftId, d, phase) => {
          try { await ownerApi.reviewShift(shiftId, d, phase); setFailed(null); onChanged(); return true; }
          catch (e) { setFailed(errorText(e)); setItem(null); return false; }
        }}
      />
    </>
  );
}

const PERIODS = [
  { id: '30', label: '30 hari' },
  { id: '90', label: '90 hari' },
  { id: 'month', label: 'Bulan ini' },
] as const;

function Measure({ label, value, children }: { label: string; value: ReactNode; children: ReactNode }) {
  return (
    <div className="border-t border-slate-100 py-2.5 sm:grid sm:grid-cols-[9rem_minmax(0,1fr)] sm:gap-4">
      <dt className="text-sm text-slate-500">{label}</dt>
      <dd>
        <p className="text-sm font-extrabold tabular-nums text-[#001E36]">{value}</p>
        <p className="mt-0.5 text-xs text-slate-500">{children}</p>
      </dd>
    </div>
  );
}

/** Performa kasir. Tiap ukuran berdiri sendiri; sengaja tanpa nilai gabungan. */
export function Performance({ cashierId, today, refreshKey }: { cashierId: string; today: string; refreshKey: number }) {
  const [period, setPeriod] = useState<(typeof PERIODS)[number]['id']>('30');
  const from = period === 'month' ? `${today.slice(0, 8)}01` : addDays(today, 1 - Number(period));
  const { data, error } = useLoad(async () => {
    const [record, att] = await Promise.all([ownerApi.cashierRecord(cashierId, from, today), scheduleApi.attendance(from, today, cashierId)]);
    return { from, record, att: att.summary[0] ?? { scheduled: 0, present: 0, late: 0, absent: 0, totalLateMinutes: 0 } };
  }, refreshKey * 3 + PERIODS.findIndex((p) => p.id === period));
  const d = data && data.from === from ? data : null;
  return (
    <Section title="Performa">
      <div className="mb-2 flex flex-wrap gap-1.5" role="group" aria-label="Periode performa">
        {PERIODS.map((p) => (
          <button key={p.id} type="button" aria-pressed={period === p.id} onClick={() => setPeriod(p.id)}
            className={`rounded-full px-3 py-1.5 text-xs font-bold transition-colors ${period === p.id ? 'bg-[#001E36] text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'}`}>{p.label}</button>
        ))}
      </div>
      {!d ? <p className="py-3 text-sm text-slate-500">{error ?? 'Memuat…'}</p> : (
        <dl>
          <Measure label="Ketepatan waktu" value={d.att.scheduled === 0 ? 'Belum ada jadwal' : `${d.att.present} dari ${d.att.scheduled} jadwal tepat waktu`}>
            {d.att.scheduled > 0 && <>Telat {d.att.late} kali{d.att.late > 0 && `, rata-rata ${Math.round(d.att.totalLateMinutes / d.att.late)} menit`}. Tidak hadir {d.att.absent} kali.</>}
          </Measure>
          <Measure label="Selisih terkonfirmasi" value={d.record.confirmed.count === 0 ? 'Tidak ada' : `${d.record.confirmed.count} kejadian`}>
            {d.record.confirmed.count > 0 ? `Total kurang ${formatIDR(d.record.confirmed.short)}, total lebih ${formatIDR(d.record.confirmed.over)}.` : 'Hanya selisih yang Anda putuskan sebagai selisih kasir yang dihitung.'}
          </Measure>
          <Measure label="Shift rapi" value={d.record.shifts.closed === 0 ? 'Belum ada shift selesai' : `${d.record.shifts.neat} dari ${d.record.shifts.closed} shift`}>
            Cocok saat buka dan tutup, dan ditutup sendiri oleh kasir.
          </Measure>
          <Measure label="Lupa tutup shift" value={d.record.shifts.autoClosed === 0 ? 'Tidak pernah' : `${d.record.shifts.autoClosed} kali`}>Ditutup otomatis oleh sistem.</Measure>
          <Measure label="Transaksi" value={d.record.transactions.count.toLocaleString('id-ID')}>Total fee luar {formatIDR(d.record.transactions.fee)}.</Measure>
        </dl>
      )}
    </Section>
  );
}

/** Memuat riwayat 10 baris sekali ambil, mulai dari awal lagi bila `refreshKey` berubah. */
function usePages<T>(fetchPage: (offset: number) => Promise<{ hasMore: boolean; rows: T[] }>, id: string, refreshKey: number) {
  const [rows, setRows] = useState<T[] | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let off = false;
    fetchPage(0).then((r) => { if (!off) { setRows(r.rows); setHasMore(r.hasMore); setError(null); } }).catch((e) => { if (!off) setError(errorText(e)); });
    return () => { off = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, refreshKey]);
  const more = async () => {
    setBusy(true);
    try { const r = await fetchPage(rows?.length ?? 0); setRows((p) => [...(p ?? []), ...r.rows]); setHasMore(r.hasMore); setError(null); }
    catch (e) { setError(errorText(e)); } finally { setBusy(false); }
  };
  return { rows, hasMore, busy, error, more };
}

function Expandable({ summary, children }: { summary: ReactNode; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <li className="border-t border-slate-100 first:border-t-0">
      <button type="button" aria-expanded={open} onClick={() => setOpen((v) => !v)} className="flex w-full items-start justify-between gap-3 rounded-lg py-2.5 text-left transition-colors hover:bg-slate-50">
        <span className="min-w-0 flex-1">{summary}</span>
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"
          className={`mt-1 shrink-0 text-slate-400 transition-transform duration-200 motion-reduce:transition-none ${open ? 'rotate-180' : ''}`}><path d="M6 9l6 6 6-6" /></svg>
      </button>
      <div className={`grid transition-[grid-template-rows] duration-200 ease-out motion-reduce:transition-none ${open ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]'}`}>
        <div className="overflow-hidden">{open && <div className="pb-3">{children}</div>}</div>
      </div>
    </li>
  );
}

function More({ show, busy, onClick }: { show: boolean; busy: boolean; onClick: () => void }) {
  return show ? <button className={`${btnGhost} mt-2 w-full py-2`} disabled={busy} onClick={onClick}>{busy ? 'Memuat…' : 'Muat lagi'}</button> : null;
}

function Outcome({ label, lines, variance, empty }: { label: string; lines: ShiftCountLine[] | null; variance: number | null; empty: string }) {
  const off = !!lines?.some((l) => l.variance !== 0);
  return (
    <span className={`text-xs font-semibold tabular-nums ${off ? 'text-rose-700' : 'text-slate-500'}`}>
      {label}: {!lines ? empty : !off ? 'cocok' : variance === 0 ? 'berbeda antar rekening' : varianceText(variance ?? 0)}
    </span>
  );
}

function CountTable({ title, lines }: { title: string; lines: ShiftCountLine[] }) {
  return (
    <div>
      <p className="text-xs font-bold text-[#001E36]">{title}</p>
      <ul className="mt-1 divide-y divide-slate-100 rounded-xl bg-slate-50 px-3">
        {lines.map((l) => (
          <li key={l.name} className="py-2 text-xs text-slate-600">
            <p className="font-semibold text-slate-700">{l.name}</p>
            <p className="tabular-nums">Sistem {formatIDR(l.expected)}, dihitung {formatIDR(l.actual)}{l.variance !== 0 && <b className="text-rose-700"> ({varianceText(l.variance)})</b>}</p>
            {l.note && <p className="break-words">Catatan: {l.note}</p>}
          </li>
        ))}
      </ul>
    </div>
  );
}

function ShiftSummary({ s }: { s: CashierShift }) {
  const pending = (s.hasOpeningVariance && s.openingReviewStatus !== 'RESOLVED') || (s.status === 'CLOSED' && (s.hasVariance || s.closeType === 'AUTO') && s.reviewStatus !== 'RESOLVED');
  return (
    <>
      <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <span className="text-sm font-bold text-[#001E36]">{dayShort(s.openedAt)}</span>
        <span className="text-sm text-slate-500">{hm(s.openedAt)}{s.closedAt ? `–${hm(s.closedAt)}` : ''}</span>
        {s.status === 'OPEN' && <Badge tone="green">Berjalan</Badge>}
        {pending && <span className="rounded-full bg-rose-100 px-2 py-0.5 text-[11px] font-bold text-rose-700">Perlu ditinjau</span>}
      </span>
      <span className="mt-0.5 flex flex-wrap gap-x-4 gap-y-0.5">
        <Outcome label="Buka" lines={s.opening} variance={s.openingVariance} empty="tidak dihitung" />
        <Outcome label="Tutup" lines={s.closing} variance={s.variance} empty={s.status === 'OPEN' ? 'belum' : s.closeType === 'AUTO' ? 'otomatis, tidak dihitung' : 'tidak dihitung'} />
      </span>
    </>
  );
}

export function ShiftHistory({ cashierId, refreshKey }: { cashierId: string; refreshKey: number }) {
  const p = usePages<CashierShift>(async (o) => { const r = await scheduleApi.cashierShifts(cashierId, o); return { hasMore: r.hasMore, rows: r.shifts }; }, cashierId, refreshKey);
  return (
    <Section title="Riwayat shift">
      {!p.rows ? <p className="text-sm text-slate-500">{p.error ?? 'Memuat…'}</p>
        : p.rows.length === 0 ? <p className="py-3 text-sm text-slate-500">Kasir ini belum pernah membuka shift.</p>
        : (
          <ul>
            {p.rows.map((s) => (
              <Expandable key={s.id} summary={<ShiftSummary s={s} />}>
                <div className="space-y-3">
                  {s.opening ? <CountTable title="Saat buka shift" lines={s.opening} /> : <p className="text-xs text-slate-500">Kas awal {formatIDR(s.openingCash)} diisi oleh sistem, belum dihitung kasir.</p>}
                  {s.closing && <CountTable title="Saat tutup shift" lines={s.closing} />}
                </div>
              </Expandable>
            ))}
          </ul>
        )}
      {p.rows && p.error && <p role="alert" className="text-sm text-red-600">{p.error}</p>}
      <More show={p.hasMore} busy={p.busy} onClick={() => void p.more()} />
    </Section>
  );
}

const SOURCE = { SHIFT: 'Tutup shift', SHIFT_OPENING: 'Buka shift', RECONCILIATION: 'Pencocokan saldo' } as const;
const STATUS: Record<CashierVariance['status'], { label: string; cls: string }> = {
  PENDING: { label: 'Belum ditinjau', cls: 'bg-rose-100 text-rose-700' },
  MONITORING: { label: 'Dipantau', cls: 'bg-amber-100 text-amber-800' },
  CONFIRMED_CASHIER: { label: 'Selisih kasir', cls: 'bg-[#001E36] text-white' },
  NOT_CASHIER_FAULT: { label: 'Bukan kesalahan kasir', cls: 'bg-emerald-50 text-emerald-700' },
  RESOLVED_LEGACY: { label: 'Selesai (aturan lama)', cls: 'bg-slate-100 text-slate-600' },
  APPROVED: { label: 'Disetujui', cls: 'bg-slate-100 text-slate-600' },
  DISMISSED: { label: 'Tidak dibukukan', cls: 'bg-slate-100 text-slate-600' },
};

/** Selisih yang menjadi tanggungan memakai status penyelesaiannya, bukan sekadar "selisih kasir". */
const badgeOf = (v: CashierVariance) => !v.debt ? STATUS[v.status]
  : v.debt.remaining > 0 ? { label: `Belum diselesaikan, sisa ${formatIDR(v.debt.remaining)}`, cls: 'bg-rose-100 text-rose-700' }
  : { label: settledLabel(v.debt.amount, v.debt.waived), cls: 'bg-emerald-50 text-emerald-700' };

export function VarianceHistory({ cashierId, refreshKey }: { cashierId: string; refreshKey: number }) {
  const p = usePages<CashierVariance>(async (o) => { const r = await ownerApi.cashierVariances(cashierId, o); return { hasMore: r.hasMore, rows: r.items }; }, cashierId, refreshKey);
  return (
    <Section title="Riwayat selisih">
      {!p.rows ? <p className="text-sm text-slate-500">{p.error ?? 'Memuat…'}</p>
        : p.rows.length === 0 ? <p className="py-3 text-sm text-slate-500">Belum pernah ada selisih.</p>
        : (
          <ul>
            {p.rows.map((v) => (
              <Expandable key={v.id} summary={(
                <>
                  <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <span className="text-sm font-bold text-[#001E36]">{v.autoClosed ? 'Lupa tutup shift' : v.amount === 0 ? 'Berbeda antar rekening' : cap(varianceText(v.amount))}</span>
                    <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${badgeOf(v).cls}`}>{badgeOf(v).label}</span>
                  </span>
                  <span className="mt-0.5 block text-xs text-slate-500">
                    {SOURCE[v.source]}, {dayShort(v.occurredAt)} {hm(v.occurredAt)}
                    {v.finalAmount !== null && v.finalAmount !== v.amount && `. Setelah hitung ulang: ${varianceText(v.finalAmount)}`}
                  </span>
                </>
              )}>
                <History entries={v.history} />
              </Expandable>
            ))}
          </ul>
        )}
      {p.rows && p.error && <p role="alert" className="text-sm text-red-600">{p.error}</p>}
      <More show={p.hasMore} busy={p.busy} onClick={() => void p.more()} />
    </Section>
  );
}
