import { useState, type FormEvent } from 'react';
import { settingsApi, type AccountCategory, type AccountItem } from './settingsApi.ts';
import { Badge, btnGhost, btnPrimary, Card, ErrorNote, errorText, Field, inputCls, MoneyInput, rupiah, useLoad } from './ui.tsx';

const CATEGORY_LABEL: Record<AccountCategory, string> = {
  MAIN_CASH: 'Kas Induk', SAFE: 'Brankas', CASH_DRAWER: 'Laci kasir', BANK_ACCOUNT: 'Rekening bank', DIGITAL_ACCOUNT: 'Dompet digital',
};

function AccountRow({ a, onChanged }: { a: AccountItem; onChanged: () => void }) {
  const [renaming, setRenaming] = useState(false);
  const [name, setName] = useState(a.name);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function run(fn: () => Promise<unknown>) {
    setBusy(true); setError(null);
    try { await fn(); await onChanged(); return true; } catch (e) { setError(errorText(e)); return false; } finally { setBusy(false); }
  }

  return (
    <div className={`border-t border-slate-100 py-3 ${a.isActive ? '' : 'opacity-60'}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          {renaming ? (
            <div className="flex gap-2">
              <input className={inputCls} value={name} onChange={(e) => setName(e.target.value)} />
              <button className={btnPrimary} disabled={busy} onClick={async () => { if (await run(() => settingsApi.updateAccount(a.id, { name: name.trim() }))) setRenaming(false); }}>Simpan</button>
              <button className={btnGhost} onClick={() => { setRenaming(false); setName(a.name); setError(null); }}>Batal</button>
            </div>
          ) : (
            <p className="font-bold text-[#001E36] truncate">
              {a.name} <Badge tone="slate">{CATEGORY_LABEL[a.category]}</Badge> {!a.isActive && <Badge tone="amber">Nonaktif</Badge>}
            </p>
          )}
          <p className="text-xs text-slate-500">{a.institutionName ?? ''}{a.cashierName ? `Pemegang: ${a.cashierName}` : ''}</p>
        </div>
        <div className="text-right">
          <p className="text-sm font-extrabold">{rupiah(a.currentBalance)}</p>
          <p className="text-[11px] text-slate-400">Saldo awal {rupiah(a.openingBalance)}</p>
        </div>
      </div>
      {a.editable && !renaming && (
        <div className="mt-2 flex gap-2">
          <button className={btnGhost} onClick={() => setRenaming(true)}>Ganti nama</button>
          <button className={btnGhost} disabled={busy} onClick={() => run(() => settingsApi.updateAccount(a.id, { isActive: !a.isActive }))}>
            {a.isActive ? 'Nonaktifkan' : 'Aktifkan'}
          </button>
        </div>
      )}
      <div className="mt-1"><ErrorNote text={error} /></div>
    </div>
  );
}

function NewAccountForm({ onDone }: { onDone: () => void }) {
  const [category, setCategory] = useState<'BANK_ACCOUNT' | 'DIGITAL_ACCOUNT'>('BANK_ACCOUNT');
  const [name, setName] = useState('');
  const [institution, setInstitution] = useState('');
  const [opening, setOpening] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true); setError(null);
    try {
      await settingsApi.createAccount({
        category, name: name.trim(), institutionName: institution.trim() || undefined, openingBalance: Number(opening || 0),
      });
      onDone();
    } catch (e2) { setError(errorText(e2)); } finally { setBusy(false); }
  }

  return (
    <Card>
      <form onSubmit={submit} className="space-y-3">
        <h3 className="font-extrabold text-[#001E36]">Tambah rekening</h3>
        <div className="grid sm:grid-cols-2 gap-3">
          <Field label="Jenis">
            <select className={inputCls} value={category} onChange={(e) => setCategory(e.target.value as typeof category)}>
              <option value="BANK_ACCOUNT">Rekening bank</option>
              <option value="DIGITAL_ACCOUNT">Dompet digital</option>
            </select>
          </Field>
          <Field label="Nama rekening"><input className={inputCls} value={name} onChange={(e) => setName(e.target.value)} placeholder="mis. BRI Utama" required /></Field>
          <Field label="Nama bank/penyedia (opsional)"><input className={inputCls} value={institution} onChange={(e) => setInstitution(e.target.value)} placeholder="mis. Bank BRI" /></Field>
          <Field label="Saldo awal (Rp)" hint="Dicatat sebagai jurnal saldo awal. Tidak bisa diubah setelah disimpan.">
            <MoneyInput value={opening} onChange={setOpening} placeholder="0" />
          </Field>
        </div>
        <ErrorNote text={error} />
        <button className={btnPrimary} disabled={busy}>{busy ? 'Menyimpan…' : 'Simpan rekening'}</button>
      </form>
    </Card>
  );
}

export function AccountsTab() {
  const { data, error, reload } = useLoad(settingsApi.accounts);
  const [adding, setAdding] = useState(false);
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <p className="text-sm text-slate-500">Rekening bank, dompet digital, laci kasir, dan Kas Induk beserta saldonya.</p>
        {!adding && <button className={btnPrimary} onClick={() => setAdding(true)}>+ Tambah rekening</button>}
      </div>
      {adding && <NewAccountForm onDone={() => { setAdding(false); void reload(); }} />}
      <ErrorNote text={error} />
      <Card className="!py-1">
        {data?.length === 0 && <p className="py-3 text-sm text-slate-500">Belum ada rekening.</p>}
        {data?.map((a) => <AccountRow key={a.id} a={a} onChanged={reload} />)}
      </Card>
    </div>
  );
}
