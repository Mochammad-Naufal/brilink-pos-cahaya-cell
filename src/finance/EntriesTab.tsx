import { useState, type FormEvent } from 'react';
import { BottomSheet } from '../cashier/BottomSheet.tsx';
import { useMedia } from '../cashier/useMedia.ts';
import { settingsApi } from '../settings/settingsApi.ts';
import { Badge, btnGhost, btnPrimary, Card, ErrorNote, errorText, Field, inputCls, MoneyInput, rupiah, useLoad } from '../settings/ui.tsx';
import { addDays, longDate, todayIso } from '../utils/dates.ts';
import { financeApi, type FinanceCategory, type FinanceEntry, type Kind } from './financeApi.ts';
import { defaultPeriod, PeriodPicker, type PeriodValue } from './Period.tsx';

const KIND_LABEL: Record<Kind, string> = { EXPENSE: 'Pengeluaran', INCOME: 'Pemasukan' };

function EntryForm({ categories, onSaved, initialKind }: { categories: FinanceCategory[]; onSaved: () => void; initialKind: Kind }) {
  const accounts = useLoad(settingsApi.accounts);
  const [kind, setKind] = useState<Kind>(initialKind);
  const [categoryId, setCategoryId] = useState('');
  const [accountId, setAccountId] = useState('');
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState(todayIso());
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);

  const cats = categories.filter((c) => c.kind === kind && c.isActive);
  const accs = (accounts.data ?? []).filter((a) => a.isActive && a.category !== 'CASH_DRAWER');
  const account = accs.find((a) => a.id === accountId);
  const value = Number(amount || 0);
  const short = kind === 'EXPENSE' && account && value > account.currentBalance ? value - account.currentBalance : 0;
  const problem = !categoryId ? 'Pilih kategori.' : !accountId ? (kind === 'EXPENSE' ? 'Pilih sumber dana.' : 'Pilih rekening tujuan.')
    : value < 1 ? 'Isi nominal.' : short > 0 ? `Saldo ${account!.name} kurang ${rupiah(short)}.` : null;

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (problem || busy) return;
    setBusy(true); setError(null); setSaved(null);
    try {
      await financeApi.createEntry({ kind, categoryId, accountId, amount: value, entryDate: date, ...(note.trim() ? { note: note.trim() } : {}) });
      setSaved(`${KIND_LABEL[kind]} ${rupiah(value)} tercatat.`);
      setAmount(''); setNote('');
      await accounts.reload();
      onSaved();
    } catch (e2) { setError(errorText(e2)); } finally { setBusy(false); }
  }

  return (
    <form onSubmit={submit} className="space-y-3">
      <div role="radiogroup" aria-label="Jenis catatan" className="grid grid-cols-2 gap-2">
        {(['EXPENSE', 'INCOME'] as const).map((k) => (
          <button key={k} type="button" role="radio" aria-checked={kind === k} onClick={() => { setKind(k); setCategoryId(''); setSaved(null); }}
            className={`rounded-xl border px-3 py-2 text-sm font-bold transition-colors ${kind === k ? 'border-[#001E36] bg-[#001E36] text-white' : 'border-slate-300 text-slate-700'}`}>
            {KIND_LABEL[k]}
          </button>
        ))}
      </div>
      <Field label="Kategori">
        <select className={inputCls} value={categoryId} onChange={(e) => { setCategoryId(e.target.value); setSaved(null); }}>
          <option value="">Pilih kategori…</option>
          {cats.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
      </Field>
      {kind === 'EXPENSE' && /gaji/i.test(cats.find((c) => c.id === categoryId)?.name ?? '') && (
        <p className="fx-fade rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-[#001E36]">Gaji kasir dibayar lewat <b>Manajemen Kasir, detail kasir, bagian Gaji</b>. Jangan catat lagi di sini supaya biayanya tidak terhitung dua kali.</p>
      )}
      <Field label={kind === 'EXPENSE' ? 'Sumber dana' : 'Masuk ke'}>
        <select className={inputCls} value={accountId} onChange={(e) => { setAccountId(e.target.value); setSaved(null); }}>
          <option value="">Pilih rekening…</option>
          {accs.map((a) => <option key={a.id} value={a.id}>{a.name} · {rupiah(a.currentBalance)}</option>)}
        </select>
      </Field>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Nominal"><MoneyInput value={amount} onChange={(v) => { setAmount(v); setSaved(null); }} placeholder="0" /></Field>
        <Field label="Tanggal"><input type="date" className={inputCls} value={date} max={todayIso()} min={addDays(todayIso(), -62)} onChange={(e) => e.target.value && setDate(e.target.value)} /></Field>
      </div>
      <Field label="Catatan (opsional)"><input className={inputCls} value={note} maxLength={300} onChange={(e) => setNote(e.target.value)} /></Field>
      {!saved && (amount !== '' || categoryId !== '' || accountId !== '') && problem && <p className="fx-fade text-xs text-amber-700" aria-live="polite">{problem}</p>}
      <ErrorNote text={error} />
      {saved && <p role="status" className="fx-fade text-sm font-semibold text-emerald-700">{saved}</p>}
      <button className={`${btnPrimary} w-full py-2.5`} disabled={busy || !!problem}>{busy ? 'Menyimpan…' : `Simpan ${KIND_LABEL[kind].toLowerCase()}`}</button>
    </form>
  );
}

function CategoryManager({ categories, onChanged }: { categories: FinanceCategory[]; onChanged: () => void }) {
  const [name, setName] = useState('');
  const [kind, setKind] = useState<Kind>('EXPENSE');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  async function run(fn: () => Promise<unknown>) {
    setBusy(true); setError(null);
    try { await fn(); onChanged(); return true; } catch (e) { setError(errorText(e)); return false; } finally { setBusy(false); }
  }
  return (
    <div className="space-y-3">
      <form className="flex flex-wrap items-end gap-2" onSubmit={async (e) => { e.preventDefault(); if (name.trim().length >= 2 && await run(() => financeApi.createCategory({ kind, name: name.trim() }))) setName(''); }}>
        <div className="grow basis-40"><Field label="Kategori baru"><input className={inputCls} value={name} maxLength={60} onChange={(e) => setName(e.target.value)} /></Field></div>
        <select aria-label="Jenis kategori" className={`${inputCls} !w-auto`} value={kind} onChange={(e) => setKind(e.target.value as Kind)}>
          <option value="EXPENSE">Pengeluaran</option><option value="INCOME">Pemasukan</option>
        </select>
        <button className={btnPrimary} disabled={busy || name.trim().length < 2}>Tambah</button>
      </form>
      <ErrorNote text={error} />
      <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white">
        {categories.map((c) => (
          <li key={c.id} className="flex items-center justify-between gap-2 px-3 py-2 text-sm">
            <span className={`min-w-0 truncate ${c.isActive ? 'text-slate-800' : 'text-slate-400 line-through'}`}>{c.name} <span className="text-xs text-slate-400">· {KIND_LABEL[c.kind]}</span></span>
            <button className={btnGhost} disabled={busy} onClick={() => void run(() => financeApi.updateCategory(c.id, { isActive: !c.isActive }))}>{c.isActive ? 'Nonaktifkan' : 'Aktifkan'}</button>
          </li>
        ))}
      </ul>
    </div>
  );
}

function EntryRow({ e, onReversed }: { e: FinanceEntry; onReversed: () => void }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const rev = e.status === 'REVERSED';
  async function submit() {
    setBusy(true); setError(null);
    try { await financeApi.reverseEntry(e.id, reason.trim()); setOpen(false); onReversed(); } catch (x) { setError(errorText(x)); } finally { setBusy(false); }
  }
  return (
    <li className="px-4 py-3">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className={`text-sm font-bold ${rev ? 'text-slate-400 line-through' : 'text-[#001E36]'}`}>{e.categoryName} {rev && <Badge tone="slate">Dibatalkan</Badge>}</p>
          <p className="text-xs text-slate-500">{longDate(e.entryDate)} · {e.accountName}{e.note ? ` · ${e.note}` : ''}</p>
          {rev && e.reversalReason && <p className="text-xs text-slate-500">Alasan batal: {e.reversalReason}</p>}
        </div>
        <div className="shrink-0 text-right">
          <p className={`text-sm font-extrabold tabular-nums ${rev ? 'text-slate-400 line-through' : e.kind === 'INCOME' ? 'text-emerald-700' : 'text-[#001E36]'}`}>{e.kind === 'INCOME' ? '+' : '−'}{rupiah(e.amount)}</p>
          {!rev && !open && <button className="mt-1 text-xs font-semibold text-red-600 hover:underline" onClick={() => setOpen(true)}>Batalkan</button>}
        </div>
      </div>
      {open && (
        <div className="fx-fade mt-2 space-y-2 rounded-xl bg-slate-50 p-3">
          <Field label="Alasan pembatalan"><input className={inputCls} value={reason} maxLength={300} onChange={(x) => setReason(x.target.value)} autoFocus /></Field>
          <ErrorNote text={error} />
          <div className="flex gap-2">
            <button className={btnPrimary} disabled={busy || reason.trim().length < 3} onClick={() => void submit()}>{busy ? 'Membatalkan…' : 'Batalkan catatan'}</button>
            <button className={btnGhost} onClick={() => { setOpen(false); setError(null); }}>Tutup</button>
          </div>
        </div>
      )}
    </li>
  );
}

/** Pemasukan dan pengeluaran di luar transaksi kasir. Formulir di samping (layar lebar) atau lembar bawah (HP). */
export function EntriesTab() {
  const wide = useMedia('(min-width: 1024px)');
  const [period, setPeriod] = useState<PeriodValue>(defaultPeriod);
  const [filter, setFilter] = useState<Kind | 'ALL'>('ALL');
  const [refresh, setRefresh] = useState(0);
  const [sheet, setSheet] = useState<Kind | null>(null);
  const [showCats, setShowCats] = useState(false);
  const cats = useLoad(financeApi.categories, refresh);
  const entries = useLoad(() => financeApi.entries(period.from, period.to, filter === 'ALL' ? undefined : filter), refresh + hash(period.from + period.to + filter));
  const list = entries.data ?? [];
  const live = list.filter((e) => e.status === 'POSTED');
  const income = live.filter((e) => e.kind === 'INCOME').reduce((n, e) => n + e.amount, 0);
  const expense = live.filter((e) => e.kind === 'EXPENSE').reduce((n, e) => n + e.amount, 0);
  const bump = () => setRefresh((n) => n + 1);

  const left = (
    <div className="space-y-3">
      <Card className="space-y-3">
        <PeriodPicker value={period} onChange={setPeriod} />
        <div role="group" aria-label="Jenis" className="flex flex-wrap gap-1.5">
          {([['ALL', 'Semua'], ['EXPENSE', 'Pengeluaran'], ['INCOME', 'Pemasukan']] as const).map(([id, label]) => (
            <button key={id} type="button" aria-pressed={filter === id} onClick={() => setFilter(id)}
              className={`rounded-full border px-3 py-1.5 text-xs font-bold ${filter === id ? 'border-[#001E36] bg-[#001E36] text-white' : 'border-slate-300 bg-white text-slate-600'}`}>{label}</button>
          ))}
        </div>
        <div className="grid grid-cols-2 gap-2 text-sm">
          <div className="rounded-xl bg-slate-50 p-3"><p className="text-[11px] font-semibold text-slate-500">Pemasukan</p><p className="font-extrabold tabular-nums text-emerald-700">{rupiah(income)}</p></div>
          <div className="rounded-xl bg-slate-50 p-3"><p className="text-[11px] font-semibold text-slate-500">Pengeluaran</p><p className="font-extrabold tabular-nums text-[#001E36]">{rupiah(expense)}</p></div>
        </div>
      </Card>
      <ErrorNote text={entries.error} />
      <Card className="!p-0 overflow-hidden">
        {entries.data && list.length === 0 && <p className="p-4 text-sm text-slate-500">Belum ada catatan di periode ini. Catat pengeluaran atau pemasukan pertama Anda.</p>}
        <ul className="divide-y divide-slate-100">{list.map((e) => <EntryRow key={e.id} e={e} onReversed={bump} />)}</ul>
      </Card>
    </div>
  );

  return (
    <div className="space-y-4 fx-fade">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-slate-500">Catatan di luar transaksi kasir: listrik, gaji, sewa, atau pemasukan lain.</p>
        <button className={btnGhost} onClick={() => setShowCats((v) => !v)} aria-expanded={showCats}>{showCats ? 'Tutup kategori' : 'Atur kategori'}</button>
      </div>
      {showCats && cats.data && <Card className="fx-fade"><CategoryManager categories={cats.data} onChanged={bump} /></Card>}
      {wide ? (
        <div className="grid grid-cols-[minmax(0,1fr)_380px] items-start gap-4">
          {left}
          <Card className="sticky top-4"><h3 className="mb-3 font-extrabold text-[#001E36]">Catat baru</h3>{cats.data && <EntryForm categories={cats.data} onSaved={bump} initialKind="EXPENSE" />}</Card>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-2">
            <button className={`${btnPrimary} py-2.5`} onClick={() => setSheet('EXPENSE')}>Catat pengeluaran</button>
            <button className="rounded-xl border border-[#001E36] py-2.5 text-sm font-bold text-[#001E36]" onClick={() => setSheet('INCOME')}>Catat pemasukan</button>
          </div>
          {left}
          {sheet && cats.data && (
            <BottomSheet title="Catat baru" onClose={() => setSheet(null)}>
              <EntryForm categories={cats.data} onSaved={bump} initialKind={sheet} />
            </BottomSheet>
          )}
        </>
      )}
    </div>
  );
}

/** Angka kecil dari teks, dipakai sebagai kunci muat ulang (useLoad hanya memuat ulang saat angkanya berubah). */
function hash(s: string) {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
  return h;
}
