import { useState } from 'react';
import { btnPrimary, Card, ErrorNote, rupiah, useLoad } from '../settings/ui.tsx';
import { rangeLabel } from '../utils/dates.ts';
import { financeApi, type FinanceReport, type ReportLine } from './financeApi.ts';
import { defaultPeriod, PeriodPicker, type PeriodValue } from './Period.tsx';

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

function printHtml(r: FinanceReport) {
  const rows = (items: ReportLine[]) => items.map((i) => `<tr><td>${esc(i.name)}</td><td class="n">${esc(rupiah(i.amount))}</td></tr>`).join('') || '<tr><td colspan="2" class="m">Tidak ada</td></tr>';
  return `<!doctype html><html lang="id"><head><meta charset="utf-8"><title>Laporan Keuangan ${esc(rangeLabel(r.from, r.to))}</title>
<style>
  body{font:13px/1.5 system-ui,-apple-system,"Segoe UI",sans-serif;color:#0f172a;margin:32px auto;max-width:680px;padding:0 16px}
  h1{font-size:20px;margin:0}h2{font-size:14px;margin:24px 0 6px;color:#001E36}.s{color:#64748b;margin:2px 0 0}
  table{width:100%;border-collapse:collapse}td{padding:6px 0;border-bottom:1px solid #e2e8f0}.n{text-align:right;font-variant-numeric:tabular-nums}.m{color:#94a3b8}
  .t td{font-weight:700;border-bottom:2px solid #001E36}.net td{font-size:16px;font-weight:800;border:0;padding-top:14px}
  @page{margin:18mm}
</style></head><body>
<h1>Laporan Keuangan</h1><p class="s">Cahaya Cell · ${esc(rangeLabel(r.from, r.to))}</p>
<h2>Pendapatan</h2><table>${rows(r.revenue)}<tr class="t"><td>Total pendapatan</td><td class="n">${esc(rupiah(r.totalRevenue))}</td></tr></table>
<h2>Biaya</h2><table>${rows(r.expense)}<tr class="t"><td>Total biaya</td><td class="n">${esc(rupiah(r.totalExpense))}</td></tr></table>
<table><tr class="net"><td>Laba bersih</td><td class="n">${esc(rupiah(r.net))}</td></tr></table>
<p class="s" style="margin-top:28px;font-size:11px">Dibuat dari buku besar aplikasi BRILink POS. Biaya admin BRI (fee dalam) dan komisi BRI sudah dihitung.</p>
<script>window.onload=function(){setTimeout(function(){window.print()},150)}</script>
</body></html>`;
}

function Section({ title, items, total, totalLabel }: { title: string; items: ReportLine[]; total: number; totalLabel: string }) {
  return (
    <Card className="!p-0 overflow-hidden">
      <h3 className="border-b border-slate-100 px-4 py-3 text-sm font-extrabold text-[#001E36]">{title}</h3>
      <ul className="divide-y divide-slate-100">
        {items.length === 0 && <li className="px-4 py-3 text-sm text-slate-400">Tidak ada di periode ini.</li>}
        {items.map((i) => (
          <li key={i.code} className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm">
            <span className="min-w-0 truncate text-slate-700">{i.name}</span>
            <span className="shrink-0 font-semibold tabular-nums text-slate-800">{rupiah(i.amount)}</span>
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
          <Section title="Pendapatan" items={data.revenue} total={data.totalRevenue} totalLabel="Total pendapatan" />
          <Section title="Biaya" items={data.expense} total={data.totalExpense} totalLabel="Total biaya" />
          <div className={`flex items-center justify-between rounded-2xl border p-4 ${data.net < 0 ? 'border-red-200 bg-red-50' : 'border-emerald-200 bg-emerald-50'}`}>
            <span className="font-extrabold text-[#001E36]">Laba bersih</span>
            <span className={`text-xl font-extrabold tabular-nums ${data.net < 0 ? 'text-red-700' : 'text-emerald-700'}`}>{rupiah(data.net)}</span>
          </div>
        </div>
      )}
    </div>
  );
}
