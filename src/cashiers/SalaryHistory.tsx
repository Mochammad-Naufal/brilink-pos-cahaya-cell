import { useState, type ReactNode } from 'react';
import { cancelHtml, correctionHtml, openPrint, slipHtml } from '../salary/printSalary.ts';
import { correctionLines, cutText, maxDeduction, MIN_REASON, monthLabel, salaryApi, stampText, type OwnerSalary, type SalaryPayment } from '../salary/salaryApi.ts';
import { btnGhost, btnPrimary } from '../schedule/fx.tsx';
import { Badge, ErrorNote, errorText, Field, inputCls, MoneyInput, rupiah } from '../settings/ui.tsx';

const reasonProblem = (r: string) => (r.trim().length < MIN_REASON ? `Isi alasan, minimal ${MIN_REASON} huruf` : null);

function CancelForm({ p, onDone, onCancel }: { p: SalaryPayment; onDone: () => void; onCancel: () => void }) {
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const problem = reasonProblem(reason);
  async function save() {
    setBusy(true); setError(null);
    try { await salaryApi.reverse(p.id, reason.trim()); onDone(); } catch (e) { setError(errorText(e)); setBusy(false); }
  }
  return (
    <div className="space-y-3 rounded-xl bg-slate-50 p-3">
      <p className="text-xs text-slate-600">{rupiah(p.netAmount)} dikembalikan ke {p.accountName}{p.deduction > 0 ? ' dan tanggungan yang dipotong terbuka lagi' : ''}. Catatan pembayarannya tetap ada dengan tanda Dibatalkan.</p>
      <Field label="Alasan pembatalan (terlihat oleh kasir)"><input className={inputCls} maxLength={300} value={reason} disabled={busy} onChange={(e) => setReason(e.target.value)} /></Field>
      <ErrorNote text={error} />
      <div className="flex flex-wrap gap-2">
        <button className={btnPrimary} disabled={busy || !!problem} onClick={() => void save()}>{busy ? 'Menyimpan…' : problem ?? 'Batalkan pembayaran'}</button>
        <button className={btnGhost} disabled={busy} onClick={onCancel}>Tidak jadi</button>
      </div>
    </div>
  );
}

function CorrectForm({ p, data, onDone, onCancel }: { p: SalaryPayment; data: OwnerSalary; onDone: () => void; onCancel: () => void }) {
  const [key] = useState(() => crypto.randomUUID()); // satu kunci per form: tombol tertekan dua kali tidak mengoreksi dua kali
  const [gross, setGross] = useState(String(p.grossAmount));
  const [cut, setCut] = useState(String(p.deduction));
  const [handed, setHanded] = useState(String(p.handed));
  const [overpaid, setOverpaid] = useState<'RETURNED_NOW' | 'NEXT_SALARY' | null>(null);
  const [accountId, setAccountId] = useState(data.accounts[0]?.id ?? '');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [g, d, h] = [Number(gross || 0), Number(cut || 0), Number(handed || 0)];
  const maxCut = Math.min(maxDeduction(g) - p.overpayDeduction, p.deduction + data.debtRemaining);
  const net = g - d - p.overpayDeduction;
  // Hitungan yang sama dengan server, supaya Owner melihat akibatnya sebelum menyimpan.
  const claimed = p.corrections.reduce((a, c) => a + c.overpayDelta, 0);
  const extra = h - net - claimed;
  const offset = extra < 0 ? Math.min(-extra, claimed, data.overpaid) : 0;
  const payNow = extra < 0 ? -extra - offset : 0;
  const cash = extra > 0 ? (overpaid === 'RETURNED_NOW' ? extra : 0) : payNow;
  const changed = g !== p.grossAmount || d !== p.deduction || h !== p.handed;
  const account = data.accounts.find((a) => a.id === accountId);
  const problem = g < 1 ? 'Isi gaji yang benar' : d > Math.max(maxCut, 0) ? 'Potongan terlalu besar' : !changed ? 'Belum ada yang berubah'
    : extra > 0 && !overpaid ? 'Pilih penyelesaian kelebihan' : cash > 0 && !account ? 'Pilih kas' : payNow > 0 && account!.balance < payNow ? `Saldo ${account!.name} tidak cukup` : reasonProblem(reason);
  async function save() {
    setBusy(true); setError(null);
    try {
      await salaryApi.correct(p.id, {
        idempotencyKey: key, expectedCorrections: p.corrections.length, grossAmount: g, deduction: d, handedAmount: h, reason: reason.trim(),
        ...(extra > 0 && overpaid ? { overpaid } : {}), ...(cash > 0 ? { accountId } : {}),
      });
      onDone();
    } catch (e) { setError(errorText(e)); setBusy(false); }
  }
  const result = !changed ? null : extra > 0 ? `Kasir menerima lebih ${rupiah(extra)}.` : payNow > 0 ? `Kasir masih kurang ${rupiah(payNow)}. Bayarkan sekarang.` : 'Uang yang diserahkan sudah pas. Kas tidak berubah.';
  const option = (value: 'RETURNED_NOW' | 'NEXT_SALARY', label: string) => (
    <label className={`flex cursor-pointer items-center gap-2 rounded-xl border px-3 py-2.5 text-sm font-semibold transition-colors ${overpaid === value ? 'border-[#001E36] bg-white text-[#001E36] ring-1 ring-[#001E36]' : 'border-slate-300 bg-white text-slate-600'}`}>
      <input type="radio" name={`lebih-${p.id}`} checked={overpaid === value} disabled={busy} onChange={() => setOverpaid(value)} />{label}
    </label>
  );
  const hint = (now: number) => `Tercatat ${rupiah(now)}`;
  return (
    <div className="space-y-3 rounded-xl bg-slate-50 p-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Gaji yang benar" hint={hint(p.grossAmount)}><MoneyInput value={gross} onChange={setGross} disabled={busy} /></Field>
        {p.deduction + data.debtRemaining > 0 && <Field label="Potongan tanggungan yang benar" hint={`${hint(p.deduction)}. Paling banyak ${rupiah(Math.max(maxCut, 0))}.`}><MoneyInput value={cut} onChange={setCut} disabled={busy} placeholder="0" /></Field>}
        <Field label="Uang yang benar-benar diserahkan" hint={hint(p.handed)}><MoneyInput value={handed} onChange={setHanded} disabled={busy} placeholder="0" /></Field>
      </div>
      {p.overpayDeduction > 0 && <p className="text-xs text-slate-500">Potongan kelebihan gaji sebelumnya {rupiah(p.overpayDeduction)} tetap berlaku.</p>}
      <div className="border-t border-slate-200 pt-3" aria-live="polite">
        <div className="flex items-baseline justify-between gap-3"><span className="text-sm font-bold text-[#001E36]">Seharusnya diterima</span><span className="text-lg font-extrabold tabular-nums text-[#001E36]">{rupiah(Math.max(net, 0))}</span></div>
        {result && <p className={`mt-1 text-sm font-semibold ${extra > 0 || payNow > 0 ? 'text-amber-800' : 'text-emerald-700'}`}>{result}</p>}
        {offset > 0 && <p className="mt-0.5 text-xs text-slate-600">Kelebihan yang akan dipotong dari gaji berikutnya berkurang {rupiah(offset)}.</p>}
      </div>
      {changed && extra > 0 && <div role="radiogroup" aria-label="Penyelesaian kelebihan" className="grid gap-2 sm:grid-cols-2">{option('NEXT_SALARY', 'Potong dari gaji berikutnya')}{option('RETURNED_NOW', 'Dikembalikan sekarang')}</div>}
      {changed && cash > 0 && (
        <Field label={payNow > 0 ? 'Dibayar dari' : 'Dikembalikan ke'}>
          <select className={inputCls} value={accountId} disabled={busy} onChange={(e) => setAccountId(e.target.value)}>{data.accounts.map((a) => <option key={a.id} value={a.id}>{a.name} ({rupiah(a.balance)})</option>)}</select>
        </Field>
      )}
      <Field label="Alasan koreksi (terlihat oleh kasir)"><input className={inputCls} maxLength={300} value={reason} disabled={busy} onChange={(e) => setReason(e.target.value)} /></Field>
      <ErrorNote text={error} />
      <div className="flex flex-wrap gap-2">
        <button className={btnPrimary} disabled={busy || !!problem} onClick={() => void save()}>{busy ? 'Menyimpan…' : problem ?? 'Simpan koreksi'}</button>
        <button className={btnGhost} disabled={busy} onClick={onCancel}>Batal</button>
      </div>
    </div>
  );
}

const seenText = (at: string | null) => (at ? `Sudah dilihat kasir ${stampText(at)}` : 'Belum dilihat kasir');
const linkBtn = 'py-1 font-semibold text-slate-600 underline underline-offset-2 hover:text-[#001E36]';

function Event({ at, children }: { at: string; children: ReactNode }) {
  return (
    <li className="grid gap-x-4 py-2 sm:grid-cols-[9.5rem_1fr]">
      <time dateTime={at} className="tabular-nums text-slate-500">{stampText(at)}</time>
      <div className="min-w-0 space-y-0.5 break-words">{children}</div>
    </li>
  );
}

/** Satu pembayaran gaji beserta seluruh kejadiannya. Catatan lama tidak pernah disembunyikan. */
export function PaymentRow({ p, data, cashierName, onDone }: { p: SalaryPayment; data: OwnerSalary; cashierName: string; onDone: () => void }) {
  const [form, setForm] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const print = (html: string) => setBlocked(!openPrint(html));
  const done = () => { setForm(false); onDone(); };
  const off = !!p.reversedAt;
  return (
    <li className="py-3 text-xs text-slate-600">
      <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-2">
        <div className="min-w-0">
          <p className="flex flex-wrap items-center gap-2 text-sm font-bold text-[#001E36]">{monthLabel(p.period)}
            {off ? <Badge tone="slate">Dibatalkan</Badge> : p.corrections.length > 0 && <Badge tone="amber">Dikoreksi {p.corrections.length} kali</Badge>}</p>
          <p className={`text-base font-extrabold tabular-nums ${off ? 'text-slate-400 line-through' : 'text-[#001E36]'}`}>{rupiah(p.netAmount)}</p>
        </div>
        {!form && !off && (
          <div className="flex flex-wrap gap-2">
            <button className={btnGhost} onClick={() => print(slipHtml(p, cashierName))}>Cetak slip</button>
            <button className={btnGhost} onClick={() => setForm(true)}>{p.locked ? 'Koreksi' : 'Batalkan'}</button>
          </div>
        )}
      </div>
      {blocked && <p role="alert" className="mt-1 text-amber-700">Browser menahan jendela cetak. Izinkan pop-up untuk situs ini, lalu coba lagi.</p>}
      {form && !off && <div className="mt-2">{p.locked ? <CorrectForm p={p} data={data} onDone={done} onCancel={() => setForm(false)} /> : <CancelForm p={p} onDone={done} onCancel={() => setForm(false)} />}</div>}
      <ol className="mt-1 divide-y divide-slate-100">
        <Event at={p.paidAt}>
          <p><b className="text-slate-800">Dibayar {rupiah(p.original.netAmount)}</b> dari {p.accountName}, oleh {p.paidBy}</p>
          {p.original.netAmount !== p.original.grossAmount && <p className="tabular-nums">Gaji {rupiah(p.original.grossAmount)}{p.original.deduction > 0 ? `, potongan tanggungan ${rupiah(p.original.deduction)}` : ''}{p.overpayDeduction > 0 ? `, potongan kelebihan gaji ${rupiah(p.overpayDeduction)}` : ''}</p>}
          {p.cuts.map((c, i) => <p key={i} className="tabular-nums text-slate-500">{cutText(c)}: {rupiah(c.amount)}{p.corrections.length > 0 ? ' (setelah koreksi)' : ''}</p>)}
          {p.note && <p>Catatan: {p.note}</p>}
        </Event>
        {p.corrections.map((c) => (
          <Event key={c.id} at={c.at}>
            <p><b className="text-slate-800">Dikoreksi</b>, oleh {c.by}</p>
            {correctionLines(c).map((t) => <p key={t} className="tabular-nums text-slate-700">{t}</p>)}
            <p>Alasan: {c.reason}</p>
            <p className="flex flex-wrap items-center gap-x-4"><span className={c.seenAt ? 'text-emerald-700' : 'text-amber-800'}>{seenText(c.seenAt)}</span><button className={linkBtn} onClick={() => print(correctionHtml(p, c, cashierName))}>Cetak bukti</button></p>
          </Event>
        ))}
        {p.reversedAt && (
          <Event at={p.reversedAt}>
            <p><b className="text-slate-800">Dibatalkan</b>, oleh {p.reversedBy}. {rupiah(p.netAmount)} kembali ke {p.accountName}</p>
            <p>Alasan: {p.reversalReason}</p>
            <p className="flex flex-wrap items-center gap-x-4"><span className={p.reversalSeenAt ? 'text-emerald-700' : 'text-amber-800'}>{seenText(p.reversalSeenAt)}</span><button className={linkBtn} onClick={() => print(cancelHtml(p, cashierName))}>Cetak bukti</button></p>
          </Event>
        )}
      </ol>
    </li>
  );
}
