import { useState, type FormEvent } from 'react';
import { commissionOf, emptyTiers, rowsToTiers, TierEditor, tiersToRows, type TierRowState } from './TierEditor.tsx';
import { settingsApi, type FundFlow, type ServiceItem } from './settingsApi.ts';
import { Badge, btnGhost, btnPrimary, Card, ErrorNote, errorText, Field, inputCls, rupiah, useLoad } from './ui.tsx';

const FLOW_LABEL: Record<FundFlow, string> = {
  CASH_IN_ACCOUNT_OUT: 'Nasabah serahkan tunai, saldo rekening berkurang (transfer, top-up, bayar tagihan)',
  ACCOUNT_IN_CASH_OUT: 'Saldo rekening bertambah, tunai keluar (tarik tunai)',
};

function TiersView({ s }: { s: ServiceItem }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full table-fixed text-sm min-w-[520px]">
        <thead>
          <tr className="text-left text-[11px] text-slate-500">
            <th className="py-1 font-semibold w-[34%]">Nominal</th>
            <th className="py-1 font-semibold text-right">Fee dalam</th>
            <th className="py-1 font-semibold text-right">Komisi BRI</th>
            <th className="py-1 font-semibold text-right">Fee luar</th>
            <th className="py-1 font-semibold text-right">Bersih agen</th>
          </tr>
        </thead>
        <tbody>
          {s.tiers.map((t) => (
            <tr key={t.minAmount} className="border-t border-slate-100">
              <td className="py-1.5">{rupiah(t.minAmount)} {t.maxAmount === null ? 'ke atas' : `– ${rupiah(t.maxAmount)}`}</td>
              <td className="py-1.5 text-right text-slate-600">{rupiah(t.systemFee)}</td>
              <td className="py-1.5 text-right text-slate-600">{t.commissionPercent}% ({rupiah(commissionOf(t.systemFee, t.commissionPercent))})</td>
              <td className="py-1.5 text-right text-slate-600">{rupiah(t.feeAmount)}</td>
              <td className="py-1.5 text-right font-semibold">{rupiah(t.feeAmount + commissionOf(t.systemFee, t.commissionPercent) - t.systemFee)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function ServiceCard({ s, onChanged }: { s: ServiceItem; onChanged: () => void }) {
  const [editing, setEditing] = useState(false);
  const [rows, setRows] = useState<TierRowState[]>(() => tiersToRows(s.tiers));
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function run(fn: () => Promise<unknown>) {
    setBusy(true); setError(null);
    try { await fn(); await onChanged(); return true; } catch (e) { setError(errorText(e)); return false; } finally { setBusy(false); }
  }
  async function saveTiers() {
    const { tiers, error: err } = rowsToTiers(rows);
    if (err) return setError(err);
    if (await run(() => settingsApi.replaceTiers(s.id, tiers))) setEditing(false);
  }

  return (
    <Card className={s.isActive ? '' : 'opacity-70'}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 className="font-extrabold text-[#001E36]">{s.name} {!s.isActive && <Badge tone="slate">Nonaktif</Badge>}</h3>
          <p className="text-xs text-slate-500 mt-0.5">{FLOW_LABEL[s.fundFlow]}</p>
        </div>
        <div className="flex gap-2">
          {!editing && <button className={btnGhost} onClick={() => { setRows(tiersToRows(s.tiers)); setEditing(true); }}>Ubah fee</button>}
          <button className={btnGhost} disabled={busy} onClick={() => run(() => settingsApi.updateService(s.id, { isActive: !s.isActive }))}>
            {s.isActive ? 'Nonaktifkan' : 'Aktifkan'}
          </button>
        </div>
      </div>
      <div className="mt-3">
        {editing ? (
          <div className="space-y-3">
            <TierEditor rows={rows} onChange={setRows} />
            <p className="text-[11px] text-slate-400">Fee lama tetap tersimpan sebagai riwayat. Fee baru berlaku untuk transaksi berikutnya. Komisi fee dalam dari BRI diakumulasi dan dicatat di tab Komisi BRI.</p>
            <div className="flex gap-2">
              <button className={btnPrimary} disabled={busy} onClick={saveTiers}>Simpan fee</button>
              <button className={btnGhost} onClick={() => { setEditing(false); setError(null); }}>Batal</button>
            </div>
          </div>
        ) : <TiersView s={s} />}
      </div>
      <div className="mt-2"><ErrorNote text={error} /></div>
    </Card>
  );
}

function NewServiceForm({ onDone }: { onDone: () => void }) {
  const [name, setName] = useState('');
  const [fundFlow, setFundFlow] = useState<FundFlow>('CASH_IN_ACCOUNT_OUT');
  const [follows, setFollows] = useState(false);
  const [rows, setRows] = useState<TierRowState[]>(emptyTiers);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const { tiers, error: err } = rowsToTiers(rows);
    if (err) return setError(err);
    setBusy(true); setError(null);
    try {
      await settingsApi.createService({ name: name.trim(), fundFlow, feeFollowsPrincipalAccount: follows, tiers });
      onDone();
    } catch (e2) { setError(errorText(e2)); } finally { setBusy(false); }
  }

  return (
    <Card>
      <form onSubmit={submit} className="space-y-4">
        <h3 className="font-extrabold text-[#001E36]">Tambah layanan</h3>
        <div className="grid sm:grid-cols-2 gap-3">
          <Field label="Nama layanan"><input className={inputCls} value={name} onChange={(e) => setName(e.target.value)} placeholder="mis. Transfer Antar Bank" required /></Field>
          <Field label="Jenis aliran dana">
            <select className={inputCls} value={fundFlow} onChange={(e) => setFundFlow(e.target.value as FundFlow)}>
              <option value="CASH_IN_ACCOUNT_OUT">Tunai masuk, saldo rekening berkurang</option>
              <option value="ACCOUNT_IN_CASH_OUT">Saldo rekening bertambah, tunai keluar</option>
            </select>
          </Field>
        </div>
        <label className="flex items-center gap-2 text-sm text-slate-700">
          <input type="checkbox" checked={follows} onChange={(e) => setFollows(e.target.checked)} />
          Fee otomatis masuk ke rekening yang sama dengan uang pokok (seperti tarik tunai)
        </label>
        <div>
          <p className="text-xs font-semibold text-slate-600 mb-2">Fee berdasarkan nominal transaksi</p>
          <p className="text-[11px] text-slate-400 mb-2">Fee dalam = admin yang dipotong sistem BRI dari rekening agen. Komisi BRI = persen dari fee dalam yang dikembalikan BRI ke agen (dibulatkan ke bawah, cair berkala). Fee luar = jasa agen yang dibayar pelanggan.</p>
          <TierEditor rows={rows} onChange={setRows} />
        </div>
        <ErrorNote text={error} />
        <button className={btnPrimary} disabled={busy}>{busy ? 'Menyimpan…' : 'Simpan layanan'}</button>
      </form>
    </Card>
  );
}

export function ServicesTab() {
  const { data, error, reload } = useLoad(settingsApi.services);
  const [adding, setAdding] = useState(false);
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <p className="text-sm text-slate-500">Layanan yang bisa dicatat kasir beserta fee dalam (BRI) dan fee luar (agen).</p>
        {!adding && <button className={btnPrimary} onClick={() => setAdding(true)}>+ Tambah layanan</button>}
      </div>
      {adding && <NewServiceForm onDone={() => { setAdding(false); void reload(); }} />}
      <ErrorNote text={error} />
      {data?.length === 0 && !adding && <Card><p className="text-sm text-slate-500">Belum ada layanan. Tambahkan layanan pertama Anda.</p></Card>}
      {data?.map((s) => <ServiceCard key={s.id} s={s} onChanged={reload} />)}
    </div>
  );
}
