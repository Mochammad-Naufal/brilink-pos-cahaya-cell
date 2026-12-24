import { useState } from 'react';
import { maxDeduction, monthLabel, salaryApi, type OwnerSalary } from '../salary/salaryApi.ts';
import { btnGhost, btnPrimary } from '../schedule/fx.tsx';
import { hm } from '../schedule/scheduleApi.ts';
import { ErrorNote, errorText, Field, inputCls, MoneyInput, rupiah, useLoad } from '../settings/ui.tsx';
import { PaymentRow } from './SalaryHistory.tsx';
import { Section } from './Section.tsx';
import { dayShort } from './shared.tsx';

function RateForm({ cashierId, data, onDone, onCancel }: { cashierId: string; data: OwnerSalary; onDone: () => void; onCancel: () => void }) {
  const [amount, setAmount] = useState(data.current ? String(data.current.amount) : '');
  const [month, setMonth] = useState(data.month);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const n = Number(amount || 0);
  async function save() {
    setBusy(true); setError(null);
    try { await salaryApi.setRate(cashierId, n, month); onDone(); } catch (e) { setError(errorText(e)); setBusy(false); }
  }
  return (
    <div className="space-y-3 rounded-xl bg-slate-50 p-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Gaji per bulan"><MoneyInput value={amount} onChange={setAmount} disabled={busy} placeholder="0" /></Field>
        <Field label="Mulai berlaku" hint="Gaji yang sudah dibayar tidak berubah.">
          <select className={inputCls} value={month} disabled={busy} onChange={(e) => setMonth(e.target.value)}>
            {data.rateMonths.map((m) => <option key={m} value={m}>{monthLabel(m)}</option>)}
          </select>
        </Field>
      </div>
      <ErrorNote text={error} />
      <div className="flex flex-wrap gap-2">
        <button className={btnPrimary} disabled={busy || n < 1} onClick={() => void save()}>{busy ? 'Menyimpan…' : n < 1 ? 'Isi nominal' : 'Simpan gaji'}</button>
        <button className={btnGhost} disabled={busy} onClick={onCancel}>Batal</button>
      </div>
    </div>
  );
}

function PayForm({ cashierId, data, onDone, onCancel }: { cashierId: string; data: OwnerSalary; onDone: () => void; onCancel: () => void }) {
  const [key] = useState(() => crypto.randomUUID()); // satu kunci per form: kirim ulang tidak membayar dua kali
  // Kelebihan gaji didahulukan, lalu tanggungan yang direncanakan; semuanya paling banyak setengah gaji.
  const suggestOver = (gross: number) => Math.min(data.overpaid, maxDeduction(gross));
  const suggest = (gross: number) => String(Math.min(data.debtPlanned, maxDeduction(gross) - suggestOver(gross)));
  const [period, setPeriod] = useState(data.unpaid[0].period);
  const rate = data.unpaid.find((u) => u.period === period)!.amount;
  const [gross, setGross] = useState(String(rate));
  const [cut, setCut] = useState(suggest(rate));
  const [over, setOver] = useState(String(suggestOver(rate)));
  const [accountId, setAccountId] = useState(data.accounts[0]?.id ?? '');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [g, d, x] = [Number(gross || 0), Number(cut || 0), Number(over || 0)];
  const net = g - d - x;
  const account = data.accounts.find((a) => a.id === accountId);
  const problem = g < 1 ? 'Isi nominal gaji' : d > data.debtRemaining ? 'Potongan melebihi sisa tanggungan' : x > data.overpaid ? 'Potongan melebihi kelebihan gaji' : d + x > maxDeduction(g) ? 'Potongan lebih dari setengah gaji'
    : !account ? 'Pilih sumber uang' : account.balance < net ? `Saldo ${account.name} tidak cukup` : g !== rate && !note.trim() ? 'Isi catatan karena gajinya berbeda' : null;
  const pick = (p: string) => { const a = data.unpaid.find((u) => u.period === p)!.amount; setPeriod(p); setGross(String(a)); setCut(suggest(a)); setOver(String(suggestOver(a))); };
  async function save() {
    setBusy(true); setError(null);
    try {
      await salaryApi.pay(cashierId, { idempotencyKey: key, period, grossAmount: g, deduction: d, overpayDeduction: x, accountId, ...(note.trim() ? { note: note.trim() } : {}) });
      onDone();
    } catch (e) { setError(errorText(e)); setBusy(false); }
  }
  return (
    <div className="space-y-3 rounded-xl bg-slate-50 p-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Gaji bulan">
          <select className={inputCls} value={period} disabled={busy} onChange={(e) => pick(e.target.value)}>
            {data.unpaid.map((u) => <option key={u.period} value={u.period}>{monthLabel(u.period)}</option>)}
          </select>
        </Field>
        <Field label="Dibayar dari">
          <select className={inputCls} value={accountId} disabled={busy} onChange={(e) => setAccountId(e.target.value)}>
            {data.accounts.map((a) => <option key={a.id} value={a.id}>{a.name} ({rupiah(a.balance)})</option>)}
          </select>
        </Field>
        <Field label="Gaji sebelum potongan" hint={g !== rate ? `Yang ditetapkan ${rupiah(rate)}` : undefined}><MoneyInput value={gross} onChange={setGross} disabled={busy} /></Field>
        {data.debtRemaining > 0 && (
          <Field label="Potongan tanggungan" hint={`Sisa tanggungan ${rupiah(data.debtRemaining)}. Paling banyak ${rupiah(Math.min(data.debtRemaining, maxDeduction(g)))}.`}>
            <MoneyInput value={cut} onChange={setCut} disabled={busy} placeholder="0" />
          </Field>
        )}
        {data.overpaid > 0 && (
          <Field label="Potongan kelebihan gaji" hint={`Belum dipotong ${rupiah(data.overpaid)}. Semua potongan paling banyak ${rupiah(maxDeduction(g))}.`}>
            <MoneyInput value={over} onChange={setOver} disabled={busy} placeholder="0" />
          </Field>
        )}
      </div>
      <Field label={g !== rate ? 'Catatan (wajib, terlihat oleh kasir)' : 'Catatan (opsional, terlihat oleh kasir)'}><input className={inputCls} maxLength={300} value={note} disabled={busy} onChange={(e) => setNote(e.target.value)} /></Field>
      <div className="flex items-baseline justify-between gap-3 border-t border-slate-200 pt-3" aria-live="polite">
        <span className="text-sm font-bold text-[#001E36]">Diterima kasir</span>
        <span className="text-lg font-extrabold tabular-nums text-[#001E36]">{rupiah(Math.max(net, 0))}</span>
      </div>
      <ErrorNote text={error} />
      <div className="flex flex-wrap gap-2">
        <button className={btnPrimary} disabled={busy || !!problem} onClick={() => void save()}>{busy ? 'Menyimpan…' : problem ?? 'Catat gaji dibayar'}</button>
        <button className={btnGhost} disabled={busy} onClick={onCancel}>Batal</button>
      </div>
    </div>
  );
}

/** Gaji bulanan kasir di detail kasir: nominal, pembayaran dengan potongan tanggungan, dan riwayatnya. */
export function SalarySection({ cashierId, cashierName, refreshKey, onChanged }: { cashierId: string; cashierName: string; refreshKey: number; onChanged: () => void }) {
  const { data, error, reload } = useLoad(() => salaryApi.forCashier(cashierId), refreshKey);
  const [form, setForm] = useState<'rate' | 'pay' | null>(null);
  const [history, setHistory] = useState(false);
  if (error && !data) return <Section title="Gaji"><ErrorNote text={error} /></Section>;
  if (!data) return null;
  const saved = () => { setForm(null); void reload(); onChanged(); };
  const { current, unpaid, payments } = data;
  return (
    <Section title="Gaji" hint="Per bulan">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <p className={current ? 'text-xl font-extrabold tabular-nums text-[#001E36]' : 'text-sm text-slate-500'}>{current ? rupiah(current.amount) : 'Nominal gaji belum diisi.'}</p>
          {current && <p className="text-xs text-slate-500">Berlaku sejak {monthLabel(current.effectiveMonth)}</p>}
          {[...data.upcoming].reverse().map((u) => <p key={u.effectiveMonth} className="text-xs text-slate-500">Menjadi {rupiah(u.amount)} mulai {monthLabel(u.effectiveMonth)}</p>)}
          {current && <p className={`mt-1 text-xs font-semibold ${unpaid.length > 0 ? 'text-amber-800' : 'text-emerald-700'}`}>{unpaid.length > 0 ? `Belum dibayar: ${unpaid.map((u) => monthLabel(u.period)).join(', ')}` : `Gaji ${monthLabel(data.month)} sudah dibayar`}</p>}
          {data.overpaid > 0 && <p className="mt-0.5 text-xs font-semibold text-amber-800">Kelebihan gaji {rupiah(data.overpaid)} menunggu dipotong</p>}
        </div>
        {form === null && (
          <div className="flex flex-wrap items-center gap-2">
            {unpaid.length > 0 && <button className={btnPrimary} onClick={() => setForm('pay')}>Bayar gaji</button>}
            <button className={current ? btnGhost : btnPrimary} onClick={() => setForm('rate')}>{current ? 'Ubah gaji' : 'Isi gaji'}</button>
          </div>
        )}
      </div>
      <div className={`grid transition-[grid-template-rows] duration-200 ease-out motion-reduce:transition-none ${form ? 'mt-3 grid-rows-[1fr]' : 'grid-rows-[0fr]'}`}>
        <div className="overflow-hidden">
          {form === 'rate' && <RateForm cashierId={cashierId} data={data} onDone={saved} onCancel={() => setForm(null)} />}
          {form === 'pay' && unpaid.length > 0 && <PayForm cashierId={cashierId} data={data} onDone={saved} onCancel={() => setForm(null)} />}
        </div>
      </div>
      {(payments.length > 0 || data.rates.length > 1) && (
        <button className={`${btnGhost} mt-3`} aria-expanded={history} onClick={() => setHistory((v) => !v)}>{history ? 'Sembunyikan riwayat gaji' : 'Lihat riwayat gaji'}</button>
      )}
      {history && (
        <div className="mt-2">
          {payments.length > 0 && <ul className="divide-y divide-slate-100">{payments.map((p) => <PaymentRow key={p.id} p={p} data={data} cashierName={cashierName} onDone={saved} />)}</ul>}
          {data.rates.length > 1 && (
            <div className="mt-3 border-t border-slate-100 pt-3 text-xs text-slate-600">
              <p className="font-bold text-[#001E36]">Perubahan nominal</p>
              {data.rates.map((r) => <p key={r.createdAt} className="mt-1 tabular-nums">{rupiah(r.amount)} mulai {monthLabel(r.effectiveMonth)}, dicatat {dayShort(r.createdAt)} {hm(r.createdAt)}</p>)}
            </div>
          )}
        </div>
      )}
    </Section>
  );
}
