import { useState, type FormEvent } from 'react';
import { settingsApi } from './settingsApi.ts';
import { btnPrimary, Card, ErrorNote, errorText, Field, inputCls, MoneyInput, rupiah, useLoad } from './ui.tsx';

const dateLabel = (iso: string) => new Date(`${iso}T00:00:00`).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' });

function Tile({ label, value, hint, accent }: { label: string; value: number; hint: string; accent?: boolean }) {
  return (
    <div className={`rounded-2xl border p-4 ${accent ? 'border-[#FF6600]/40 bg-orange-50' : 'border-slate-200 bg-white'}`}>
      <p className="text-[11px] font-semibold text-slate-500">{label}</p>
      <p className="mt-1 text-xl font-extrabold text-[#001E36]">{rupiah(value)}</p>
      <p className="mt-0.5 text-[11px] text-slate-400">{hint}</p>
    </div>
  );
}

/** Komisi fee dalam dari BRI diakumulasi, lalu dicatat saat BRI mencairkannya ke rekening agen. */
export function CommissionTab() {
  const { data, error, reload } = useLoad(settingsApi.commission);
  const accounts = useLoad(settingsApi.accounts);
  const banks = (accounts.data ?? []).filter((a) => a.isActive && (a.category === 'BANK_ACCOUNT' || a.category === 'DIGITAL_ACCOUNT'));
  const [amount, setAmount] = useState('');
  const [accountId, setAccountId] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  const problem = !accountId ? 'Pilih rekening yang menerima pencairan.'
    : Number(amount || 0) < 1 ? 'Isi nominal yang cair.'
    : data && Number(amount) > data.pending ? `Nominal melebihi komisi yang menunggu cair (${rupiah(data.pending)}).` : null;

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (problem || busy) return;
    setBusy(true); setFormError(null); setSaved(false);
    try {
      await settingsApi.settleCommission({ amount: Number(amount), accountId, ...(note.trim() ? { note: note.trim() } : {}) });
      setAmount(''); setNote(''); setSaved(true);
      await reload();
    } catch (e2) { setFormError(errorText(e2)); } finally { setBusy(false); }
  }

  return (
    <div className="space-y-4">
      <p className="text-sm text-slate-500">
        Bagian agen dari fee dalam diakui sebagai pendapatan saat transaksi, tetapi uangnya diakumulasi BRI dan cair berkala.
        Catat di sini saat komisi masuk ke rekening, supaya saldo rekening di aplikasi sama dengan saldo sebenarnya.
      </p>
      <ErrorNote text={error} />
      {data && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 fx-fade">
          <Tile label="Menunggu cair" value={data.pending} hint="Belum masuk rekening" accent />
          <Tile label="Total komisi diakui" value={data.accrued} hint="Dari semua transaksi" />
          <Tile label="Sudah cair" value={data.settled} hint="Sudah dicatat masuk rekening" />
        </div>
      )}
      <div className="grid gap-4 lg:grid-cols-2 items-start">
        <Card>
          <form onSubmit={submit} className="space-y-3">
            <h3 className="font-extrabold text-[#001E36]">Catat pencairan komisi</h3>
            <Field label="Nominal yang cair"><MoneyInput value={amount} onChange={setAmount} placeholder="0" /></Field>
            <Field label="Masuk ke rekening">
              <select className={inputCls} value={accountId} onChange={(e) => setAccountId(e.target.value)}>
                <option value="">Pilih rekening…</option>
                {banks.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
              </select>
            </Field>
            <Field label="Catatan (opsional)" hint="Mis. periode komisi atau nomor referensi.">
              <input className={inputCls} value={note} maxLength={200} onChange={(e) => setNote(e.target.value)} />
            </Field>
            {(amount !== '' || accountId !== '') && problem && <p className="text-xs text-amber-700">{problem}</p>}
            <ErrorNote text={formError} />
            {saved && <p role="status" className="text-sm font-semibold text-emerald-700 fx-fade">Pencairan tercatat.</p>}
            <button className={btnPrimary} disabled={busy || !!problem}>{busy ? 'Menyimpan…' : 'Simpan pencairan'}</button>
          </form>
        </Card>
        <Card>
          <h3 className="font-extrabold text-[#001E36] mb-2">Riwayat pencairan</h3>
          {data && data.settlements.length === 0 && <p className="text-sm text-slate-500">Belum ada pencairan yang dicatat.</p>}
          <ul className="divide-y divide-slate-100">
            {data?.settlements.map((s) => (
              <li key={s.id} className="py-2 flex items-start justify-between gap-3 text-sm">
                <div className="min-w-0">
                  <p className="font-semibold text-slate-700">{dateLabel(s.settledOn)} · {s.accountName}</p>
                  {s.note && <p className="text-xs text-slate-400 break-words">{s.note}</p>}
                </div>
                <b className="shrink-0 text-emerald-700">+{rupiah(s.amount)}</b>
              </li>
            ))}
          </ul>
        </Card>
      </div>
    </div>
  );
}
