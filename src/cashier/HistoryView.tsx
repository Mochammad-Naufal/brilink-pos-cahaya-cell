import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { Badge, Card, ErrorNote, rupiah, useLoad } from '../settings/ui.tsx';
import { addDays, longDate, todayIso } from '../utils/dates.ts';
import { cashierApi, type HistoryItem } from './cashierApi.ts';

const jam = (iso: string) => new Date(iso).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Jakarta' }).replace('.', ':');
const waktu = (iso: string) => new Date(iso).toLocaleString('id-ID', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Jakarta' }).replace(/\./g, ':').replace(',', ' ·');
const signed = (n: number) => (n > 0 ? `+${rupiah(n)}` : n < 0 ? `−${rupiah(-n)}` : rupiah(0));

function Stat({ label, value, sub, tone }: { label: string; value: string; sub?: string; tone?: 'orange' }) {
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-2.5 sm:p-4">
      <p className="text-[11px] font-semibold text-slate-500 sm:text-xs">{label}</p>
      <p className={`mt-1 text-[13px] font-extrabold tabular-nums sm:text-xl ${tone === 'orange' ? 'text-[#E55C00]' : 'text-[#001E36]'}`}>{value}</p>
      {sub && <p className="mt-0.5 text-[10px] leading-tight text-slate-500 sm:text-xs">{sub}</p>}
    </div>
  );
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-4 py-2.5 text-sm">
      <dt className="shrink-0 text-slate-500">{label}</dt>
      <dd className="min-w-0 text-right font-semibold text-[#001E36] [overflow-wrap:anywhere]">{children}</dd>
    </div>
  );
}

function Detail({ t, onBack }: { t: HistoryItem; onBack: () => void }) {
  const reversed = t.status === 'REVERSED';
  const cashIn = t.fundFlow === 'CASH_IN_ACCOUNT_OUT';
  const self = t.mode === 'SELF_TRANSFER';
  return (
    <div className="fx-slide mx-auto max-w-3xl space-y-3">
      <button type="button" onClick={onBack} className="inline-flex items-center gap-1.5 rounded-xl px-2 py-1.5 text-sm font-bold text-[#001E36] transition duration-150 hover:bg-white hover:shadow-sm active:scale-95 motion-reduce:transition-none">
        <span aria-hidden>←</span> Kembali ke daftar
      </button>
      <Card className="fx-fade space-y-1">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-base font-extrabold text-[#001E36]">{t.serviceName}</h2>
          {reversed ? <Badge tone="slate">Dibatalkan</Badge> : <Badge tone="green">Berhasil</Badge>}
          {t.isSpecialFee && <Badge tone="amber">Fee khusus</Badge>}
          {self && <Badge tone="slate">Transfer sendiri</Badge>}
        </div>
        <p className="text-xs text-slate-500">{t.code} · {waktu(t.occurredAt)} WIB</p>
        <p className={`pt-2 text-3xl font-extrabold tabular-nums ${reversed ? 'text-slate-400 line-through' : 'text-[#001E36]'}`}>{rupiah(t.principalAmount)}</p>
      </Card>
      {reversed && (
        <div role="status" className="fx-fade rounded-2xl border border-slate-300 bg-slate-100 p-4 text-sm text-slate-700">
          <p className="font-bold">Transaksi ini dibatalkan{t.reversedAt ? ` pada ${waktu(t.reversedAt)} WIB` : ''}.</p>
          {t.reversalReason && <p className="mt-1">Alasan: {t.reversalReason}</p>}
        </div>
      )}
      <Card className="fx-fade !py-2">
        <p className="pt-2 text-xs font-extrabold text-slate-400">Uang</p>
        <dl className="divide-y divide-slate-100">
          {self
            ? <Row label="Uang pokok">Ditransfer pelanggan sendiri, tidak lewat agen</Row>
            : <Row label="Rekening pokok">{t.principalAccountName ?? '—'}</Row>}
          <Row label={self ? 'Fee tunai diterima di' : cashIn ? 'Tunai diterima di' : 'Tunai dikeluarkan dari'}>{t.cashFromMain ? 'Kas Induk' : 'Laci saya'}</Row>
          <Row label="Fee standar">{rupiah(t.standardFee)}</Row>
          <Row label="Fee dikenakan">{rupiah(t.actualFee)}</Row>
          {t.specialFeeNote && <Row label="Catatan fee khusus">{t.specialFeeNote}</Row>}
          {t.actualFee > 0 && t.feePaymentMethod && <Row label="Fee dibayar">{t.feePaymentMethod === 'CASH' ? 'Tunai' : 'Transfer'}</Row>}
        </dl>
      </Card>
      <Card className="fx-fade !py-2">
        <p className="pt-2 text-xs font-extrabold text-slate-400">Pelanggan dan catatan</p>
        <dl className="divide-y divide-slate-100">
          <Row label="Nama pelanggan">{t.customerName ?? '—'}</Row>
          {t.customerPhone && <Row label="No. HP">{t.customerPhone}</Row>}
          {t.destinationAccount && <Row label="Rekening tujuan">{t.destinationAccount}</Row>}
          {t.destinationName && <Row label="Nama penerima">{t.destinationName}</Row>}
          <Row label="Nomor referensi">{t.refNumber ?? '—'}</Row>
          <Row label="Catatan">{t.notes ?? '—'}</Row>
        </dl>
      </Card>
    </div>
  );
}

const SearchIcon = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="M20 20l-3.5-3.5" /></svg>
);
const stepBtn = 'flex h-10 w-10 items-center justify-center rounded-xl border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 disabled:opacity-40 disabled:hover:bg-white';

export function HistoryView({ refreshKey }: { refreshKey: number }) {
  const today = todayIso();
  const [date, setDate] = useState(today);
  const [all, setAll] = useState(false);
  const [q, setQ] = useState('');
  const [openId, setOpenId] = useState<string | null>(null);
  const top = useRef<HTMLDivElement>(null);
  const scrollAt = useRef(0);
  const { data, error } = useLoad(() => cashierApi.history(all ? null : date), refreshKey * 1e9 + Number(date.replaceAll('-', '')) * 2 + (all ? 1 : 0));

  const scroller = () => top.current?.closest('.overflow-y-auto') as HTMLElement | null;
  const open = (id: string) => {
    scrollAt.current = scroller()?.scrollTop ?? 0;
    window.history.pushState({ riwayat: id }, '');
    setOpenId(id);
    scroller()?.scrollTo({ top: 0 });
  };
  const back = () => { if (window.history.state?.riwayat) window.history.back(); else setOpenId(null); };
  useEffect(() => {
    const pop = () => setOpenId(null);
    const esc = (e: globalThis.KeyboardEvent) => { if (e.key === 'Escape') setOpenId((id) => { if (id && window.history.state?.riwayat) window.history.back(); return id; }); };
    window.addEventListener('popstate', pop);
    window.addEventListener('keydown', esc);
    return () => { window.removeEventListener('popstate', pop); window.removeEventListener('keydown', esc); };
  }, []);
  useEffect(() => { if (openId === null) requestAnimationFrame(() => scroller()?.scrollTo({ top: scrollAt.current })); }, [openId]);

  const wanted = all ? null : date;
  const loading = !data || data.date !== wanted;
  const items = useMemo(() => {
    const k = q.trim().toLowerCase();
    const list = data?.transactions ?? [];
    if (!k) return list;
    return list.filter((t) => [t.serviceName, t.code, t.customerName, t.refNumber].some((v) => v?.toLowerCase().includes(k)));
  }, [data, q]);

  const selected = openId ? data?.transactions.find((t) => t.id === openId) ?? null : null;
  if (selected) return <div ref={top}><Detail t={selected} onBack={back} /></div>;

  const sm = data?.summary;
  const onKey = (id: string) => (e: KeyboardEvent) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(id); } };
  const chip = (on: boolean) => `rounded-full px-3 py-1.5 text-xs font-bold ${on ? 'bg-[#001E36] text-white' : 'border border-slate-300 bg-white text-slate-600 hover:bg-slate-50'}`;

  return (
    <div ref={top} className="fx-fade space-y-4">
      <div className="grid grid-cols-3 gap-2 sm:gap-3">
        <Stat label="Transaksi" value={sm && !loading ? String(sm.transactionCount) : '—'} sub={sm && !loading && sm.reversedCount > 0 ? `${sm.reversedCount} dibatalkan` : undefined} />
        <Stat label="Total fee" value={sm && !loading ? rupiah(sm.totalFee) : '—'} sub={sm && !loading && sm.specialFeeCount > 0 ? `${sm.specialFeeCount} fee khusus` : undefined} />
        <Stat label="Arus tunai laci" value={sm && !loading ? signed(sm.drawerNet) : '—'} sub="dari transaksi" tone={sm && !loading && sm.drawerNet < 0 ? 'orange' : undefined} />
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white">
        <div className="flex flex-col gap-3 p-3 sm:p-4 lg:flex-row lg:items-center lg:justify-between">
          <label className="relative block lg:w-80">
            <span className="sr-only">Cari transaksi</span>
            <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"><SearchIcon /></span>
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Cari pelanggan, kode, atau layanan" className="w-full rounded-xl border border-slate-300 bg-slate-50 py-2.5 pl-10 pr-3 text-sm outline-none focus:border-[#001E36] focus:bg-white" />
          </label>
          <div className="flex flex-wrap items-center gap-2">
            <button className={stepBtn} aria-label="Hari sebelumnya" disabled={all} onClick={() => setDate(addDays(date, -1))}>‹</button>
            <input type="date" aria-label="Tanggal" disabled={all} max={today} value={date} onChange={(e) => e.target.value && setDate(e.target.value > today ? today : e.target.value)} className="h-10 rounded-xl border border-slate-300 bg-white px-3 text-sm outline-none focus:border-[#001E36] disabled:opacity-40" />
            <button className={stepBtn} aria-label="Hari berikutnya" disabled={all || date >= today} onClick={() => setDate(addDays(date, 1))}>›</button>
            <button className={chip(!all && date === today)} onClick={() => { setAll(false); setDate(today); }}>Hari ini</button>
            <button className={chip(all)} onClick={() => setAll(true)}>Semua</button>
          </div>
        </div>
        <p className="px-4 pb-3 text-xs font-semibold text-slate-500">
          {all ? '200 transaksi terakhir' : date === today ? `Hari ini, ${longDate(date)}` : longDate(date)}
          {!loading && ` · ${items.length}${q.trim() ? ' hasil' : ' transaksi'}`}
        </p>

        <ErrorNote text={error} />
        {loading && !error && <p className="px-4 pb-4 text-sm text-slate-500">Memuat…</p>}
        {!loading && items.length === 0 && (
          <p className="px-4 pb-6 text-sm text-slate-600">
            {q.trim() ? `Tidak ada hasil untuk "${q.trim()}".` : all ? 'Belum ada transaksi.' : 'Belum ada transaksi pada tanggal ini.'}
          </p>
        )}

        {!loading && items.length > 0 && (
          <>
            <div className="hidden border-t border-slate-100 lg:block">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-xs font-bold text-slate-500">
                    <th className="px-4 py-3">Layanan</th><th className="px-4 py-3">Kode</th><th className="px-4 py-3">Pelanggan</th>
                    <th className="px-4 py-3 text-right">Nominal</th><th className="px-4 py-3 text-right">Fee</th><th className="px-4 py-3 text-right">Jam</th>
                  </tr>
                </thead>
                <tbody>
                  {items.map((t) => {
                    const rev = t.status === 'REVERSED';
                    return (
                      <tr key={t.id} role="button" tabIndex={0} aria-label={`Lihat detail ${t.code}`} onClick={() => open(t.id)} onKeyDown={onKey(t.id)}
                        className={`cursor-pointer border-t border-slate-100 hover:bg-slate-50 focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[#001E36] ${rev ? 'text-slate-400' : ''}`}>
                        <td className="px-4 py-3 font-semibold text-[#001E36]"><span className={rev ? 'text-slate-400 line-through' : ''}>{t.serviceName}</span> {rev && <Badge tone="slate">Dibatalkan</Badge>} {t.mode === 'SELF_TRANSFER' && <Badge tone="slate">sendiri</Badge>}</td>
                        <td className="px-4 py-3 text-slate-500">{t.code}</td>
                        <td className="px-4 py-3">{t.customerName ?? '—'}</td>
                        <td className={`px-4 py-3 text-right font-semibold tabular-nums ${rev ? 'line-through' : 'text-[#001E36]'}`}>{rupiah(t.principalAmount)}</td>
                        <td className="px-4 py-3 text-right tabular-nums">{rupiah(t.actualFee)} {t.isSpecialFee && <Badge tone="amber">khusus</Badge>}</td>
                        <td className="px-4 py-3 text-right text-slate-500">{jam(t.occurredAt)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <ul className="divide-y divide-slate-100 border-t border-slate-100 lg:hidden">
              {items.map((t) => {
                const rev = t.status === 'REVERSED';
                return (
                  <li key={t.id}>
                    <button onClick={() => open(t.id)} aria-label={`Lihat detail ${t.code}`} className="flex w-full items-start justify-between gap-3 px-4 py-3 text-left hover:bg-slate-50 focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[#001E36]">
                      <div className="min-w-0">
                        <p className={`text-sm font-bold ${rev ? 'text-slate-400 line-through' : 'text-[#001E36]'}`}>{t.serviceName} · {rupiah(t.principalAmount)}</p>
                        <p className="truncate text-xs text-slate-500">{t.customerName ?? 'Tanpa nama'} · {jam(t.occurredAt)}</p>
                        <p className="text-[11px] text-slate-400">{t.code}{rev && ' · dibatalkan'}</p>
                      </div>
                      <div className="shrink-0 text-right text-xs text-slate-500">fee<br /><b className="text-sm text-slate-700">{rupiah(t.actualFee)}</b>{t.isSpecialFee && <div><Badge tone="amber">khusus</Badge></div>}</div>
                    </button>
                  </li>
                );
              })}
            </ul>
          </>
        )}
        {data?.truncated && <p className="border-t border-slate-100 px-4 py-3 text-xs text-slate-500">Menampilkan 200 transaksi terbaru. Persempit dengan pilihan tanggal.</p>}
      </div>
    </div>
  );
}
