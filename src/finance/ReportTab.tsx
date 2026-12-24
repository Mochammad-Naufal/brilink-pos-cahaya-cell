import { useState } from 'react';
import { btnPrimary, Card, ErrorNote, rupiah, useLoad } from '../settings/ui.tsx';
import { rangeLabel } from '../utils/dates.ts';
import { financeApi, type FinanceReport, type ReportLine } from './financeApi.ts';
import { defaultPeriod, PeriodPicker, type PeriodValue } from './Period.tsx';

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

const VARIANCE_CODE = '5101';
const money = (n: number) => (n < 0 ? `-${rupiah(-n)}` : rupiah(n));
const lineName = (i: ReportLine) => (i.code === VARIANCE_CODE ? 'Selisih yang ditanggung toko' : i.name);
/** Asal angka "Selisih yang ditanggung toko". Yang nol tidak ditulis. */
const varianceLines = (r: FinanceReport) => (!r.variance ? [] : [
  { label: 'Uang kurang', amount: r.variance.short },
  { label: 'Uang lebih', amount: -r.variance.over },
  { label: 'Menjadi tanggungan kasir', amount: -r.variance.claimed },
  { label: 'Tanggungan yang dibebaskan', amount: r.variance.waived },
  { label: 'Pembetulan salah catat gaji', amount: r.variance.salaryFix },
].filter((x) => x.amount !== 0));

function printHtml(r: FinanceReport) {
  const rows = (items: ReportLine[]) => items.map((i) => `<tr><td>${esc(lineName(i))}</td><td class="n">${esc(money(i.amount))}</td></tr>${i.code === VARIANCE_CODE ? varianceLines(r).map((v) => `<tr class="d"><td>${esc(v.label)}</td><td class="n">${esc(money(v.amount))}</td></tr>`).join('') : ''}`).join('') || '<tr><td colspan="2" class="m">Tidak ada</td></tr>';
  return `<!doctype html><html lang="id"><head><meta charset="utf-8"><title>Laporan Keuangan ${esc(rangeLabel(r.from, r.to))}</title>
<style>
  body{font:13px/1.5 system-ui,-apple-system,"Segoe UI",sans-serif;color:#0f172a;margin:32px auto;max-width:680px;padding:0 16px}
  h1{font-size:20px;margin:0}h2{font-size:14px;margin:24px 0 6px;color:#001E36}.s{color:#64748b;margin:2px 0 0}
  table{width:100%;border-collapse:collapse}td{padding:6px 0;border-bottom:1px solid #e2e8f0}.n{text-align:right;font-variant-numeric:tabular-nums}.m{color:#94a3b8}
  .d td{padding:3px 0 3px 16px;color:#64748b;font-size:12px}.t td{font-weight:700;border-bottom:2px solid #001E36}.net td{font-size:16px;font-weight:800;border:0;padding-top:14px}
  @page{margin:18mm}
</style></head><body>
<h1>Laporan Keuangan</h1><p class="s">Cahaya Cell · ${esc(rangeLabel(r.from, r.to))}</p>
<h2>Pendapatan</h2><table>${rows(r.revenue)}<tr class="t"><td>Total pendapatan</td><td class="n">${esc(rupiah(r.totalRevenue))}</td></tr></table>
<h2>Biaya</h2><table>${rows(r.expense)}<tr class="t"><td>Total biaya</td><td class="n">${esc(rupiah(r.totalExpense))}</td></tr></table>
<table><tr class="net"><td>Laba bersih</td><td class="n">${esc(money(r.net))}</td></tr></table>
<p class="s">Laba kotor dari transaksi: ${esc(money(r.grossProfit))} (fee luar + komisi BRI − fee dalam).</p>
${r.receivables.length ? `<h2>Piutang kasir saat ini</h2><table>${r.receivables.map((x) => `<tr><td>${esc(x.name)}</td><td class="n">${esc(rupiah(x.remaining + x.overpaid))}</td></tr>`).join('')}</table>` : ''}
<p class="s" style="margin-top:28px;font-size:11px">Dibuat dari buku besar aplikasi BRILink POS. Biaya admin BRI (fee dalam) dan komisi BRI sudah dihitung.</p>
<script>window.onload=function(){setTimeout(function(){window.print()},150)}</script>
</body></html>`;
}

function Section({ title, items, total, totalLabel, details = [] }: { title: string; items: ReportLine[]; total: number; totalLabel: string; details?: { label: string; amount: number }[] }) {
  return (
    <Card className="!p-0 overflow-hidden">
      <h3 className="border-b border-slate-100 px-4 py-3 text-sm font-extrabold text-[#001E36]">{title}</h3>
      <ul className="divide-y divide-slate-100">
        {items.length === 0 && <li className="px-4 py-3 text-sm text-slate-400">Tidak ada di periode ini.</li>}
        {items.map((i) => (
          <li key={i.code} className="px-4 py-2.5 text-sm">
            <div className="flex items-center justify-between gap-3">
              <span className="min-w-0 truncate text-slate-700">{lineName(i)}</span>
              <span className="shrink-0 font-semibold tabular-nums text-slate-800">{money(i.amount)}</span>
            </div>
            {i.code === VARIANCE_CODE && details.length > 0 && (
              <dl className="mt-1.5 space-y-1 pl-4 text-xs text-slate-500">
                {details.map((d) => <div key={d.label} className="flex justify-between gap-3"><dt>{d.label}</dt><dd className="tabular-nums">{money(d.amount)}</dd></div>)}
              </dl>
            )}
          </li>
        ))}
      </ul>
      <div className="flex items-center justify-between border-t border-slate-200 bg-slate-50 px-4 py-3 text-sm font-extrabold text-[#001E36]">
        <span>{totalLabel}</span><span className="tabular-nums">{rupiah(total)}</span>
      </div>
    </Card>
  );
}

/** Laba rugi sederhana per periode, langsung dari buku besar. Cetak membuka halaman bersih yang bisa disimpan sebagai PDF. */
export function ReportTab() {
  const [period, setPeriod] = useState<PeriodValue>(defaultPeriod);
  const [popupBlocked, setPopupBlocked] = useState(false);
  const { data, error } = useLoad(() => financeApi.report(period.from, period.to), Number(period.from.replaceAll('-', '')) * 3 + Number(period.to.replaceAll('-', '')));

  function print() {
    if (!data) return;
    const w = window.open('', '_blank');
    if (!w) { setPopupBlocked(true); return; }
    setPopupBlocked(false);
    w.document.open();
    w.document.write(printHtml(data));
    w.document.close();
  }

  return (
    <div className="space-y-4 fx-fade">
      <Card className="flex flex-wrap items-start justify-between gap-3">
        <PeriodPicker value={period} onChange={setPeriod} />
        <button className={btnPrimary} disabled={!data} onClick={print}>Cetak / Simpan PDF</button>
      </Card>
      {popupBlocked && <p role="alert" className="text-sm text-amber-700">Browser menahan jendela cetak. Izinkan pop-up untuk situs ini, lalu coba lagi.</p>}
      <ErrorNote text={error} />
      {data && (
        <div className="space-y-3">
          <Card className="!p-4">
            <div className="flex items-baseline justify-between gap-3">
              <span className="text-sm font-extrabold text-[#001E36]">Laba kotor dari transaksi</span>
              <span className="shrink-0 text-base font-extrabold tabular-nums text-[#001E36]">{money(data.grossProfit)}</span>
            </div>
            <p className="mt-0.5 text-xs text-slate-500">Fee luar + komisi BRI − fee dalam. Belum dikurangi pengeluaran dan selisih.</p>
          </Card>
          <Section title="Pendapatan" items={data.revenue} total={data.totalRevenue} totalLabel="Total pendapatan" />
          <Section title="Biaya" items={data.expense} total={data.totalExpense} totalLabel="Total biaya" details={varianceLines(data)} />
          <div className={`flex items-center justify-between rounded-2xl border p-4 ${data.net < 0 ? 'border-red-200 bg-red-50' : 'border-emerald-200 bg-emerald-50'}`}>
            <span className="font-extrabold text-[#001E36]">Laba bersih</span>
            <span className={`text-xl font-extrabold tabular-nums ${data.net < 0 ? 'text-red-700' : 'text-emerald-700'}`}>{money(data.net)}</span>
          </div>
          {data.receivables.length > 0 && (
            <Card className="!p-0 overflow-hidden">
              <div className="border-b border-slate-100 px-4 py-3">
                <h3 className="text-sm font-extrabold text-[#001E36]">Piutang kasir saat ini</h3>
                <p className="mt-0.5 text-xs text-slate-500">Uang toko yang masih harus dikembalikan kasir. Bukan bagian dari laba rugi periode ini.</p>
              </div>
              <ul className="divide-y divide-slate-100">
                {data.receivables.map((x) => <li key={x.cashierId} className="flex justify-between gap-3 px-4 py-2.5 text-sm"><span className="min-w-0 text-slate-700"><span className="block truncate">{x.name}</span>{x.overpaid > 0 && <span className="block text-xs text-slate-500">{x.remaining > 0 ? `Selisih ${rupiah(x.remaining)}, kelebihan gaji ${rupiah(x.overpaid)}` : 'Kelebihan gaji'}</span>}</span><span className="shrink-0 font-semibold tabular-nums text-slate-800">{rupiah(x.remaining + x.overpaid)}</span></li>)}
              </ul>
            </Card>
          )}
        </div>
      )}
    </div>
  );
}
