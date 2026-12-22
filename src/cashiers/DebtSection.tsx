import { useState } from 'react';
import { debtsApi, phaseText, settledLabel, settlementText, type Debt, type OwnerDebts, type SettleMethod, type Settlement } from '../debts/debtsApi.ts';
import { btnGhost, btnPrimary } from '../schedule/fx.tsx';
import { hm } from '../schedule/scheduleApi.ts';
import { ErrorNote, errorText, Field, inputCls, MoneyInput, useLoad } from '../settings/ui.tsx';
import { formatIDR } from '../utils/format.ts';
import { Section } from './Section.tsx';
import { dayShort } from './shared.tsx';

const METHODS: { id: SettleMethod; label: string; hint: string }[] = [
  { id: 'PAID', label: 'Diganti kasir', hint: 'Uangnya sudah Anda terima. Saldo kas yang dipilih bertambah.' },
  { id: 'SALARY', label: 'Potong gaji', hint: 'Dipotong saat Anda membayar gaji berikutnya. Sampai saat itu tanggungannya belum lunas.' },
  { id: 'WAIVED', label: 'Dibebaskan', hint: 'Menjadi kerugian toko dan mengurangi laba. Alasan wajib diisi.' },
];

function SettleForm({ debt, options, onDone, onCancel }: { debt: Debt; options: OwnerDebts; onDone: () => void; onCancel: () => void }) {
  const [key] = useState(() => crypto.randomUUID()); // satu kunci per form: kirim ulang tidak menggandakan
  const [method, setMethod] = useState<SettleMethod>('PAID');
  const [amount, setAmount] = useState(String(debt.remaining));
  const [accountId, setAccountId] = useState(options.accounts[0]?.id ?? '');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const n = Number(amount || 0);
  const problem = n < 1 ? 'Isi nominal' : n > debt.remaining ? 'Melebihi sisa tanggungan' : method === 'PAID' && !accountId ? 'Pilih kas tujuan' : method === 'WAIVED' && !note.trim() ? 'Isi alasan' : null;

  async function save() {
    setBusy(true); setError(null);
    try {
      if (method === 'SALARY') await debtsApi.planSalary(debt.id, n);
      else await debtsApi.settle(debt.id, { idempotencyKey: key, method, amount: n, ...(method === 'PAID' ? { accountId } : {}), ...(note.trim() ? { note: note.trim() } : {}) });
      onDone();
    } catch (e) { setError(errorText(e)); setBusy(false); }
  }
  return (
    <div className="mt-3 space-y-3 rounded-xl bg-slate-50 p-3">
      <fieldset>
        <legend className="text-xs font-semibold text-slate-600">Cara penyelesaian</legend>
        <div className="mt-1 grid gap-2 sm:grid-cols-3">
          {METHODS.map((m) => (
            <label key={m.id} className={`flex cursor-pointer items-center gap-2 rounded-xl border bg-white px-3 py-2.5 text-sm font-semibold ${method === m.id ? 'border-[#001E36] text-[#001E36] ring-1 ring-[#001E36]' : 'border-slate-300 text-slate-600'}`}>
              <input type="radio" name={`m-${debt.id}`} checked={method === m.id} onChange={() => setMethod(m.id)} />{m.label}
            </label>
          ))}
        </div>
        <p className="mt-1.5 text-xs text-slate-500">{METHODS.find((m) => m.id === method)!.hint}</p>
      </fieldset>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Nominal" hint={`Sisa ${formatIDR(debt.remaining)}. Boleh sebagian.`}><MoneyInput value={amount} onChange={setAmount} disabled={busy} /></Field>
        {method === 'PAID' && (
          <Field label="Uang dimasukkan ke">
            <select className={inputCls} value={accountId} disabled={busy} onChange={(e) => setAccountId(e.target.value)}>
              {options.accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
            </select>
          </Field>
        )}
      </div>
      {method !== 'SALARY' && <Field label={method === 'WAIVED' ? 'Alasan' : 'Catatan (opsional)'}><input className={inputCls} maxLength={300} value={note} disabled={busy} onChange={(e) => setNote(e.target.value)} /></Field>}
      <ErrorNote text={error} />
      <div className="flex flex-wrap gap-2">
        <button className={btnPrimary} disabled={busy || !!problem} onClick={() => void save()}>{busy ? 'Menyimpan…' : problem ?? (method === 'SALARY' ? 'Rencanakan potongan' : 'Simpan penyelesaian')}</button>
        <button className={btnGhost} disabled={busy} onClick={onCancel}>Batal</button>
      </div>
    </div>
  );
}

function SalaryPlan({ debt, onDone }: { debt: Debt; onDone: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function cancel() {
    setBusy(true); setError(null);
    try { await debtsApi.planSalary(debt.id, 0); onDone(); } catch (e) { setError(errorText(e)); } finally { setBusy(false); }
  }
  return (
    <div className="mt-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-[#001E36]">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <p><b className="tabular-nums">{formatIDR(debt.salaryPlan)}</b> akan dipotong dari gaji berikutnya.</p>
        <button className="py-1 font-semibold underline underline-offset-2 hover:text-rose-700 disabled:opacity-60" disabled={busy} onClick={() => void cancel()}>Batalkan rencana</button>
      </div>
      <ErrorNote text={error} />
    </div>
  );
}

function SettlementRow({ s, onDone }: { s: Settlement; onDone: () => void }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function undo() {
    setBusy(true); setError(null);
    try { await debtsApi.reverse(s.id, reason.trim()); onDone(); } catch (e) { setError(errorText(e)); setBusy(false); }
  }
  return (
    <li className="py-2 text-xs text-slate-600">
      <div className="flex items-start justify-between gap-3">
        <div className={`min-w-0 ${s.reversedAt ? 'text-slate-400 line-through' : ''}`}>
          <p className="font-semibold text-slate-700">{settlementText(s)}</p>
          <p className="break-words">{dayShort(s.at)} {hm(s.at)}{s.note ? `. ${s.note}` : ''}</p>
        </div>
        <div className="shrink-0 text-right">
          <p className={`font-bold tabular-nums ${s.reversedAt ? 'text-slate-400 line-through' : 'text-[#001E36]'}`}>{formatIDR(s.amount)}</p>
          {!s.reversedAt && !s.viaPayroll && !open && <button className="mt-0.5 font-semibold text-slate-500 underline underline-offset-2 hover:text-rose-700" onClick={() => setOpen(true)}>Batalkan</button>}
        </div>
      </div>
      {s.reversedAt && <p className="mt-0.5 break-words">Dibatalkan: {s.reversalReason}</p>}
      {open && !s.reversedAt && (
        <div className="mt-2 space-y-2">
          <input className={inputCls} maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} aria-label="Alasan pembatalan" placeholder="Alasan pembatalan" />
          <ErrorNote text={error} />
          <div className="flex gap-2">
            <button className={btnPrimary} disabled={busy || !reason.trim()} onClick={() => void undo()}>Batalkan penyelesaian</button>
            <button className={btnGhost} disabled={busy} onClick={() => setOpen(false)}>Tidak jadi</button>
          </div>
        </div>
      )}
    </li>
  );
}

/** Tanggungan kasir di detail kasir. Tidak tampil bila kasir belum pernah punya tanggungan. */
export function DebtSection({ cashierId, refreshKey, onChanged }: { cashierId: string; refreshKey: number; onChanged: () => void }) {
  const { data, error, reload } = useLoad(() => debtsApi.forCashier(cashierId), refreshKey);
  const [form, setForm] = useState<string | null>(null);
  const [showDone, setShowDone] = useState(false);
  if (error && !data) return <Section title="Tanggungan"><ErrorNote text={error} /></Section>;
  if (!data || data.debts.length === 0) return null;
  const open = data.debts.filter((d) => d.remaining > 0);
  const done = data.debts.filter((d) => d.remaining === 0);
  const saved = () => { setForm(null); void reload(); onChanged(); };

  const item = (d: Debt) => {
    const waived = d.settlements.filter((s) => s.method === 'WAIVED' && !s.reversedAt).reduce((a, s) => a + s.amount, 0);
    return (
      <li key={d.id} className="border-t border-slate-100 py-3 first:border-t-0 first:pt-0">
        <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
          <div className="min-w-0">
            <p className="text-sm font-bold text-[#001E36]">Kurang {formatIDR(d.amount)} saat {phaseText(d.phase)}</p>
            <p className="text-xs text-slate-500">{dayShort(d.occurredAt)} {hm(d.occurredAt)}</p>
          </div>
          <p className={`text-sm font-extrabold tabular-nums ${d.remaining > 0 ? 'text-rose-700' : 'text-emerald-700'}`}>{d.remaining > 0 ? `Sisa ${formatIDR(d.remaining)}` : settledLabel(d.amount, waived)}</p>
        </div>
        <p className={`mt-1 break-words text-xs ${d.response === 'OBJECTED' ? 'font-semibold text-amber-800' : 'text-slate-500'}`}>
          {d.response === 'OBJECTED' ? `Kasir keberatan: ${d.responseNote}` : d.response === 'ACKNOWLEDGED' ? 'Kasir sudah mengerti.' : 'Kasir belum menanggapi.'}
        </p>
        {d.salaryPlan > 0 && <SalaryPlan debt={d} onDone={saved} />}
        {d.settlements.length > 0 && <ul className="mt-2 divide-y divide-slate-100 rounded-xl border border-slate-100 px-3">{d.settlements.map((s) => <SettlementRow key={s.id} s={s} onDone={saved} />)}</ul>}
        {d.remaining > 0 && (
          <div className={`grid transition-[grid-template-rows] duration-200 ease-out motion-reduce:transition-none ${form === d.id ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]'}`}>
            <div className="overflow-hidden">{form === d.id && <SettleForm debt={d} options={data} onDone={saved} onCancel={() => setForm(null)} />}</div>
          </div>
        )}
        {d.remaining > 0 && form !== d.id && <button className={`${btnPrimary} mt-3`} onClick={() => setForm(d.id)}>Catat penyelesaian</button>}
      </li>
    );
  };
  return (
    <Section title="Tanggungan" hint={data.totalRemaining > 0 ? `Total sisa ${formatIDR(data.totalRemaining)}` : 'Semua selesai'}>
      {open.length > 0 && <ul>{open.map(item)}</ul>}
      {done.length > 0 && (
        <>
          <button className={`${btnGhost} ${open.length > 0 ? 'mt-2' : ''}`} aria-expanded={showDone} onClick={() => setShowDone((v) => !v)}>{showDone ? 'Sembunyikan yang selesai' : `Lihat ${done.length} yang sudah selesai`}</button>
          {showDone && <ul className="mt-3">{done.map(item)}</ul>}
        </>
      )}
    </Section>
  );
}
