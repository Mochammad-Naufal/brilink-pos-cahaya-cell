import { useState, type FormEvent } from 'react';
import { BottomSheet } from '../cashier/BottomSheet.tsx';
import { cashApi, dateTime, type CashOverview, type TransferItem } from '../cash/cashApi.ts';
import { btnPrimary, Card, ErrorNote, errorText, Field, inputCls, MoneyInput, rupiah } from '../settings/ui.tsx';

function SafeForm({ onDone }: { onDone: () => void }) {
  const [opening, setOpening] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy || opening === '') return;
    setBusy(true); setError(null);
    try { await cashApi.createSafe(Number(opening)); onDone(); } catch (e2) { setError(errorText(e2)); } finally { setBusy(false); }
  }
  return (
    <form onSubmit={submit} className="space-y-4">
      <p className="text-sm text-slate-600">Brankas adalah kas tersendiri di luar Kas Induk, untuk uang tunai yang disimpan. Isi uang yang ada di brankas saat ini sebagai saldo awal (boleh 0).</p>
      <Field label="Saldo awal Brankas"><MoneyInput value={opening} onChange={setOpening} placeholder="0" /></Field>
      <ErrorNote text={error} />
      <button className={`${btnPrimary} w-full py-3`} disabled={busy || opening === ''}>{busy ? 'Menyimpan…' : 'Siapkan Brankas'}</button>
    </form>
  );
}

function TransferForm({ ov, onDone }: { ov: CashOverview; onDone: () => void }) {
  const [direction, setDirection] = useState<'IN' | 'OUT'>('IN');
  const [amount, setAmount] = useState('');
  const [notes, setNotes] = useState('');
  const [key] = useState(() => crypto.randomUUID());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const safe = ov.safe!;
  const main = ov.mainCash!;
  const from = direction === 'IN' ? main : safe;
  const to = direction === 'IN' ? safe : main;
  const value = Number(amount || 0);
  const problem = value < 1 ? 'Isi nominal.' : value > from.balance ? `Saldo ${from.name} kurang ${rupiah(value - from.balance)}.` : null;

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (problem || busy) return;
    setBusy(true); setError(null);
    try {
      await cashApi.transfer({ idempotencyKey: key, fromAccountId: from.id, toAccountId: to.id, amount: value, ...(notes.trim() ? { notes: notes.trim() } : {}) });
      onDone();
    } catch (e2) { setError(errorText(e2)); } finally { setBusy(false); }
  }
  return (
    <form onSubmit={submit} className="space-y-4">
      <div role="radiogroup" aria-label="Arah pemindahan" className="grid grid-cols-2 gap-2">
        {([['IN', 'Ke Brankas'], ['OUT', 'Ke Kas Induk']] as const).map(([d, label]) => (
          <button key={d} type="button" role="radio" aria-checked={direction === d} onClick={() => setDirection(d)}
            className={`rounded-xl border px-3 py-2 text-sm font-bold transition-colors ${direction === d ? 'border-[#001E36] bg-[#001E36] text-white' : 'border-slate-300 text-slate-700'}`}>{label}</button>
        ))}
      </div>
      <p className="rounded-xl bg-slate-100 px-3 py-2 text-xs text-slate-600">
        {from.name} <b className="tabular-nums">{rupiah(from.balance)}</b> → {to.name} <b className="tabular-nums">{rupiah(to.balance)}</b>
      </p>
      <Field label="Nominal"><MoneyInput value={amount} onChange={setAmount} placeholder="0" /></Field>
      <Field label="Catatan (opsional)"><input className={inputCls} maxLength={300} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Mis. setoran akhir hari" /></Field>
      {problem && amount !== '' && <p className="text-sm text-amber-700">{problem}</p>}
      <ErrorNote text={error} />
      <button className={`${btnPrimary} w-full py-3`} disabled={!!problem || busy}>{busy ? 'Memindahkan…' : 'Pindahkan dana'}</button>
    </form>
  );
}

/** Brankas: menyiapkan, memindahkan dana dari/ke Kas Induk, dan melihat pemindahan terakhir. */
export function SafePanel({ ov, transfers, onChanged }: { ov: CashOverview; transfers: TransferItem[]; onChanged: () => void }) {
  const [sheet, setSheet] = useState<'safe' | 'transfer' | null>(null);
  const done = () => { setSheet(null); onChanged(); };
  return (
    <Card className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h3 className="text-sm font-extrabold text-[#001E36]">Brankas</h3>
          {ov.safe
            ? <p className="mt-0.5 text-2xl font-extrabold tabular-nums text-[#001E36]">{rupiah(ov.safe.balance)}</p>
            : <p className="mt-0.5 text-sm text-slate-500">Belum disiapkan. Siapkan agar uang yang disimpan ikut tercatat dan dicocokkan.</p>}
        </div>
        {ov.safe
          ? <button className={btnPrimary} onClick={() => setSheet('transfer')}>Pindah dana</button>
          : <button className={btnPrimary} onClick={() => setSheet('safe')}>Siapkan Brankas</button>}
      </div>
      {ov.safe && transfers.length > 0 && (
        <div>
          <p className="mb-1 text-xs font-semibold text-slate-500">Pemindahan terakhir</p>
          <ul className="divide-y divide-slate-100 text-sm">
            {transfers.slice(0, 4).map((t) => (
              <li key={t.id} className="flex items-center justify-between gap-3 py-2">
                <span className="min-w-0 truncate text-slate-700">{t.fromName} → {t.toName}<span className="ml-2 text-xs text-slate-400">{dateTime(t.transferredAt)}</span></span>
                <span className="shrink-0 font-bold tabular-nums text-[#001E36]">{rupiah(t.amount)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
      {sheet === 'safe' && <BottomSheet title="Siapkan Brankas" onClose={() => setSheet(null)}><SafeForm onDone={done} /></BottomSheet>}
      {sheet === 'transfer' && ov.safe && ov.mainCash && <BottomSheet title="Pindah dana" onClose={() => setSheet(null)}><TransferForm ov={ov} onDone={done} /></BottomSheet>}
    </Card>
  );
}
