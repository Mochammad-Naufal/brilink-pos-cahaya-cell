import { useMemo, useState } from 'react';
import { formatIDR, formatNumber } from '../utils/format.ts';
import { rangeLabel } from '../utils/dates.ts';
import { DailyChart } from './DailyChart.tsx';
import type { Overview } from './ownerApi.ts';
import type { SummaryItem, SummaryKey } from './summaryData.ts';

const TITLE: Record<SummaryKey, string> = { cash: 'Letak uang tunai', accounts: 'Saldo tiap rekening', transactions: 'Transaksi per hari', profit: 'Laba kotor per hari' };
const TONE = { up: 'text-emerald-800', down: 'text-rose-700', flat: 'text-slate-600' };

/** Bagian tiap tempat uang, dengan batang pembanding terhadap total saldo positif. */
function Shares({ item }: { item: SummaryItem }) {
  const total = item.rows.reduce((a, r) => a + Math.max(r.amount, 0), 0);
  if (item.rows.length === 0) return <p className="mt-6 text-sm text-slate-600">Belum ada rekening. Tambahkan lewat Pengaturan.</p>;
  return (
    <ul className="mt-6 max-h-[340px] space-y-5 overflow-y-auto pr-1">
      {item.rows.map((r, i) => {
        const pct = total > 0 ? (Math.max(r.amount, 0) / total) * 100 : 0;
        return (
          <li key={`${r.label}-${i}`}>
            <div className="flex items-baseline justify-between gap-4 text-[15px]">
              <span className="min-w-0 truncate">{r.label}</span>
              <span className="shrink-0 tabular-nums"><b className={`font-extrabold ${r.amount < 0 ? 'text-rose-700' : ''}`}>{r.value}</b><span className="ml-2 inline-block w-10 text-right text-[13px] text-slate-600">{Math.round(pct)}%</span></span>
            </div>
            <div className="mt-2 h-3 overflow-hidden rounded-full bg-[#EDF2F7]"><div className="h-full rounded-full bg-[#00529C]" style={{ width: `${pct}%` }} /></div>
          </li>
        );
      })}
    </ul>
  );
}

/** Papan ringkasan tablet dan desktop: empat angka sebagai pilihan, grafik atau rinciannya di sebelahnya. */
export function SummaryBoard({ items, chart }: { items: SummaryItem[]; chart: Overview['chart'] }) {
  const [active, setActive] = useState<SummaryKey>('transactions');
  const [volume, setVolume] = useState(false);
  const item = items.find((k) => k.key === active)!;
  const daily = active === 'transactions' || active === 'profit';
  const money = active === 'profit' || volume;

  const points = useMemo(() => chart.days.map((d) => ({
    label: d.date, day: `${d.dayLabel}, ${d.date}`,
    value: active === 'profit' ? d.profit : volume ? d.volume : d.txCount,
  })), [chart, active, volume]);

  return (
    <section aria-label="Ringkasan usaha" className="flex flex-col overflow-hidden rounded-3xl border border-slate-200/90 bg-white text-[#001E36] shadow-2xs lg:flex-row">
      <div className="grid shrink-0 grid-cols-4 bg-[#EDF2F7] lg:w-[260px] xl:w-[290px] lg:grid-cols-1 lg:grid-rows-4">
        {items.map((k) => {
          const on = k.key === active;
          return (
            <button key={k.key} type="button" aria-pressed={on} onClick={() => setActive(k.key)}
              className={`flex min-w-0 cursor-pointer flex-col justify-start px-4 py-4 text-left transition-colors focus-visible:outline-3 focus-visible:-outline-offset-4 focus-visible:outline-[#FF6600] motion-reduce:transition-none lg:justify-center lg:px-6 ${on ? 'bg-[#001E36] text-white' : 'hover:bg-[#DFE8F0]'}`}>
              <span className="block text-sm font-semibold">{k.name}</span>
              <span className="mt-1 block w-full truncate text-[clamp(15px,2vw,20px)] font-extrabold tracking-tight tabular-nums lg:text-[23px]">{k.value}</span>
              <span className={`mt-1 block text-[13px] leading-snug ${on ? 'text-[#C4D3E1]' : 'text-slate-600'}`}>{k.when}{k.change ? `, ${k.change.text.toLowerCase()}` : ''}</span>
            </button>
          );
        })}
      </div>

      <div className="min-w-0 flex-1 p-5 xl:p-7 lg:min-h-[460px]">
        <div className="flex min-h-10 flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-extrabold leading-tight">{TITLE[active]}</h2>
            <p className="mt-0.5 text-[13px] text-slate-600">{daily ? rangeLabel(chart.from, chart.to) : 'Saat ini'}</p>
          </div>
          {active === 'transactions' && (
            <div role="group" aria-label="Isi grafik" className="flex rounded-full bg-[#EDF2F7] p-1 text-[13px] font-bold">
              {[false, true].map((v) => (
                <button key={String(v)} type="button" aria-pressed={volume === v} onClick={() => setVolume(v)} className={`h-9 cursor-pointer rounded-full px-4 transition-colors motion-reduce:transition-none ${volume === v ? 'bg-white shadow-2xs' : 'text-slate-600 hover:text-[#001E36]'}`}>{v ? 'Volume (Rp)' : 'Jumlah'}</button>
              ))}
            </div>
          )}
        </div>

        {daily ? (
          <>
            <div className="mt-4">
              <DailyChart whole={!money} points={points} format={money ? formatIDR : (v) => `${formatNumber(v)} transaksi`} label={`Grafik ${active === 'transactions' && volume ? 'volume transaksi' : TITLE[active].toLowerCase()}, ${rangeLabel(chart.from, chart.to)}`} />
            </div>
            <dl className="mt-4 flex flex-wrap gap-x-8 gap-y-2 text-sm">
              {item.rows.map((r) => <div key={r.label} className="flex gap-1.5"><dt className="text-slate-600">{r.label}</dt><dd className="font-bold tabular-nums">{r.value}</dd></div>)}
              {item.change && <div className={`font-bold ${TONE[item.change.tone]}`}>{item.change.text} dari periode sebelumnya</div>}
            </dl>
          </>
        ) : <Shares item={item} />}
      </div>
    </section>
  );
}
