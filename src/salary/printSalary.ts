import { correctionLines, cutText, monthLabel, stampText, type SalaryCorrection, type SalaryPayment } from './salaryApi.ts';

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const rp = (n: number) => (n < 0 ? `-Rp${(-n).toLocaleString('id-ID')}` : `Rp${n.toLocaleString('id-ID')}`);
type Row = [label: string, value: string];

function page(title: string, info: Row[], body: string, reasonHtml = '') {
  return `<!doctype html><html lang="id"><head><meta charset="utf-8"><title>${esc(title)}</title>
<style>
  body{font:13px/1.5 system-ui,-apple-system,"Segoe UI",sans-serif;color:#0f172a;margin:32px auto;max-width:640px;padding:0 16px}
  h1{font-size:20px;margin:0}h2{font-size:14px;margin:22px 0 4px;color:#001E36}.s{color:#475569;margin:2px 0 0}
  table{width:100%;border-collapse:collapse}td,th{padding:6px 0;border-bottom:1px solid #e2e8f0;text-align:left;vertical-align:top}.n{text-align:right;font-variant-numeric:tabular-nums}
  .i td{border:0;padding:2px 0}.i td:first-child{width:150px;color:#475569}.t td{font-weight:800;border-bottom:2px solid #001E36}
  ul{margin:4px 0 0;padding-left:18px}.r{overflow-wrap:anywhere}
  .g{display:flex;gap:48px;margin-top:44px;break-inside:avoid}.g div{flex:1;text-align:center}.g p{margin:0 0 64px}.g span{display:block;border-top:1px solid #0f172a;padding-top:4px}
  @page{margin:18mm}
</style></head><body>
<h1>${esc(title)}</h1><p class="s">Cahaya Cell</p>
<table class="i" style="margin-top:14px">${info.map(([a, b]) => `<tr><td>${esc(a)}</td><td>${esc(b)}</td></tr>`).join('')}</table>
${body}${reasonHtml}`;
}
const sign = (owner: string, cashier: string) => `<div class="g"><div><p>Owner</p><span>${esc(owner)}</span></div><div><p>Kasir</p><span>${esc(cashier)}</span></div></div>
<p class="s" style="margin-top:28px;font-size:11px">Dicetak dari aplikasi BRILink POS pada ${esc(stampText(new Date().toISOString()))}.</p>
<script>window.onload=function(){setTimeout(function(){window.print()},150)}</script></body></html>`;
const reason = (text: string) => `<h2>Alasan</h2><p class="r" style="margin:0">${esc(text)}</p>`;

/** Slip dengan angka yang berlaku sekarang; bila pernah dikoreksi, angka awal dan nomor buktinya ikut tertulis. */
export function slipHtml(p: SalaryPayment, cashier: string) {
  const line = (a: string, v: number) => `<tr><td>${esc(a)}</td><td class="n">${esc(rp(v))}</td></tr>`;
  const cutTotal = p.cuts.reduce((a, c) => a + c.amount, 0);
  const cuts = cutTotal === p.deduction ? p.cuts.map((c) => line(`Potongan ${cutText(c).replace('Selisih', 'selisih')}`, -c.amount)).join('') : line('Potongan tanggungan', -p.deduction);
  return page(`Slip gaji ${monthLabel(p.period)}`, [['Nomor', p.number], ['Nama', cashier], ['Dibayar', stampText(p.paidAt)], ...(p.note ? [['Catatan', p.note] as Row] : [])],
    `<h2>Rincian</h2><table>${line('Gaji', p.grossAmount)}${p.deduction > 0 ? cuts : ''}${p.overpayDeduction > 0 ? line('Potongan kelebihan gaji sebelumnya', -p.overpayDeduction) : ''}
<tr class="t"><td>${p.corrections.length ? 'Seharusnya diterima' : 'Diterima'}</td><td class="n">${esc(rp(p.netAmount))}</td></tr></table>
${p.corrections.length ? `<h2>Pernah dikoreksi</h2><p class="s">Angka awal: gaji ${esc(rp(p.original.grossAmount))}, diterima ${esc(rp(p.original.netAmount))}. Uang yang sudah diserahkan sekarang ${esc(rp(p.handed))}.</p><ul>${p.corrections.map((c) => `<li>${esc(stampText(c.at))}, bukti ${esc(c.number)}</li>`).join('')}</ul>` : ''}`)
    + sign(p.paidBy, cashier);
}

export function correctionHtml(p: SalaryPayment, c: SalaryCorrection, cashier: string) {
  const row = (a: string, x: number, y: number, cls = '') => `<tr class="${cls}"><td>${esc(a)}</td><td class="n">${esc(rp(x))}</td><td class="n">${esc(rp(y))}</td></tr>`;
  const other = p.overpayDeduction;
  return page('Bukti koreksi gaji', [['Nomor bukti', c.number], ['Slip yang dikoreksi', `${p.number}, ${monthLabel(p.period)}`], ['Nama kasir', cashier], ['Dikoreksi', `${stampText(c.at)}, oleh ${c.by}`]],
    `<h2>Yang berubah</h2><table><tr><th></th><th class="n">Sebelum</th><th class="n">Sesudah</th></tr>${row('Gaji', c.grossBefore, c.grossAfter)}${row('Potongan tanggungan', c.deductionBefore, c.deductionAfter)}
${other > 0 ? row('Potongan kelebihan gaji sebelumnya', other, other) : ''}${row('Seharusnya diterima', c.grossBefore - c.deductionBefore - other, c.grossAfter - c.deductionAfter - other, 't')}</table>
<h2>Uang yang diserahkan</h2><p style="margin:0">Sebelum koreksi kasir menerima ${esc(rp(c.handedActual))}. Setelah koreksi ${esc(rp(c.handedAfter))}.</p>
<ul>${correctionLines(c).filter((t) => !/^(Gaji|Potongan) /.test(t)).map((t) => `<li>${esc(t)}</li>`).join('')}</ul>`, reason(c.reason)) + sign(c.by, cashier);
}

export function cancelHtml(p: SalaryPayment, cashier: string) {
  return page('Bukti pembatalan pembayaran gaji', [['Nomor bukti', p.reversalNumber ?? ''], ['Slip yang dibatalkan', `${p.number}, ${monthLabel(p.period)}`], ['Nama kasir', cashier],
    ['Dibayar', `${stampText(p.paidAt)}, oleh ${p.paidBy}`], ['Dibatalkan', `${stampText(p.reversedAt!)}, oleh ${p.reversedBy ?? ''}`]],
    `<h2>Yang dibatalkan</h2><table><tr><td>Gaji</td><td class="n">${esc(rp(p.grossAmount))}</td></tr><tr><td>Potongan</td><td class="n">${esc(rp(-(p.deduction + p.overpayDeduction)))}</td></tr>
<tr class="t"><td>Dikembalikan ke ${esc(p.accountName)}</td><td class="n">${esc(rp(p.netAmount))}</td></tr></table>`, reason(p.reversalReason ?? '')) + sign(p.reversedBy ?? '', cashier);
}

/** Membuka halaman cetak bersih. False bila browser menahan jendela baru. */
export function openPrint(html: string): boolean {
  const w = window.open('', '_blank');
  if (!w) return false;
  w.document.open(); w.document.write(html); w.document.close();
  return true;
}
