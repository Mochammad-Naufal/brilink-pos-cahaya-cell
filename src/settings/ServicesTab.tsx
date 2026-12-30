import { useRef, useState, type FormEvent } from 'react';
import { closeLayer } from '../nav/history.ts';
import { emptyTiers, netLabel, netOf, rangeName, TierEditor, tiersToRows, useTiers } from './TierEditor.tsx';
import { settingsApi, type FundFlow, type ServiceItem } from './settingsApi.ts';
import { Choice, GroupTitle, Input, Loading, Page, softBtn, Tear, Ticket } from './ticket.tsx';
import { ErrorNote, errorText, rupiah, useLoad } from './ui.tsx';

const FLOW_LABEL: Record<FundFlow, string> = {
  CASH_IN_ACCOUNT_OUT: 'Uang tunai masuk, rekening berkurang',
  ACCOUNT_IN_CASH_OUT: 'Rekening bertambah, uang tunai keluar',
};

function ServiceTicket({ s, onEdit }: { s: ServiceItem; onEdit: () => void }) {
  return (
    <Ticket>
      <div className="flex items-center justify-between gap-2.5 py-3.5 pl-[18px] pr-4">
        <div className="min-w-0">
          <h3 className="break-words text-[19px] font-extrabold leading-snug text-[#001E36]">{s.name}</h3>
          <p className="mt-0.5 text-[13px] text-slate-600">{s.isActive ? FLOW_LABEL[s.fundFlow] : <b className="text-[#A61B1B]">Nonaktif, tidak bisa dipilih kasir</b>}</p>
        </div>
        <button type="button" aria-label={`Ubah ${s.name}`} className={softBtn} onClick={onEdit}>Ubah</button>
      </div>
      <Tear />
      <ul className={`px-[18px] pb-3 pt-2 ${s.isActive ? '' : 'opacity-60'}`}>
        {s.tiers.map((t, i) => {
          const net = netOf(t);
          return (
            <li key={t.minAmount} className="flex items-center justify-between gap-3 py-[7px]">
              <span className="text-[15px] text-[#001E36]">{rangeName(t.maxAmount, i === 0 ? null : s.tiers[i - 1].maxAmount)}</span>
              <span className="shrink-0 text-right">
                <b className="block text-lg font-extrabold leading-snug tabular-nums text-[#001E36]">{rupiah(t.feeAmount)}</b>
                <span className={`block text-[13px] tabular-nums ${net < 0 ? 'font-bold text-[#A61B1B]' : 'text-slate-600'}`}>{netLabel(net)} {rupiah(Math.abs(net))}</span>
              </span>
            </li>
          );
        })}
      </ul>
    </Ticket>
  );
}

function EditFeePage({ s, onSaved, onClose, onToggled }: { s: ServiceItem; onSaved: () => Promise<void>; onClose: () => void; onToggled: () => Promise<void> }) {
  const tiers = useTiers(() => tiersToRows(s.tiers));
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  async function run(fn: () => Promise<unknown>) {
    setBusy(true); setError(null);
    try { await fn(); } catch (e) { setError(errorText(e)); } finally { setBusy(false); }
  }
  function submit(e: FormEvent) {
    e.preventDefault();
    const r = tiers.read();
    if (r.error) return setError(r.error);
    void run(async () => { await settingsApi.replaceTiers(s.id, r.tiers); await onSaved(); });
  }
  const toggle = (
    <div className="mt-4 flex items-center justify-between gap-4 border-t-2 border-dashed border-[#A9C3DB] pt-4">
      <p className="text-sm leading-snug text-slate-600">
        <b className="block text-base text-[#001E36]">{s.isActive ? 'Tidak dipakai lagi?' : 'Layanan ini nonaktif'}</b>
        {s.isActive ? 'Kasir tidak bisa memilihnya, riwayat tetap ada.' : 'Kasir belum bisa memilihnya.'}
      </p>
      <button type="button" className={softBtn} disabled={busy} onClick={() => void run(async () => { await settingsApi.updateService(s.id, { isActive: !s.isActive }); await onToggled(); })}>{s.isActive ? 'Nonaktifkan' : 'Aktifkan'}</button>
    </div>
  );
  return (
    <Page narrow title={`Ubah fee ${s.name}`} sub="Tekan karcis untuk mengubah tarifnya." onBack={closeLayer} onLayerBack={() => { if (busy) return false; onClose(); }} action={{ label: 'Simpan fee', form: 'ubah-fee', busy }} footer={toggle}>
      <form id="ubah-fee" onSubmit={submit}>
        <TierEditor {...tiers.editor} />
        <div className="mt-3"><ErrorNote text={error} /></div>
        <p className="mt-1 px-0.5 text-sm leading-relaxed text-slate-600">Fee baru dipakai mulai transaksi berikutnya. Fee lama tetap tersimpan.</p>
      </form>
    </Page>
  );
}

function NewServicePage({ onSaved, onClose }: { onSaved: () => Promise<void>; onClose: () => void }) {
  const [name, setName] = useState('');
  const [fundFlow, setFundFlow] = useState<FundFlow>('CASH_IN_ACCOUNT_OUT');
  const [follows, setFollows] = useState(false);
  const tiers = useTiers(emptyTiers);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const r = tiers.read();
    if (r.error) return setError(r.error);
    setBusy(true); setError(null);
    try {
      await settingsApi.createService({ name: name.trim(), fundFlow, feeFollowsPrincipalAccount: follows, tiers: r.tiers });
      await onSaved();
    } catch (e2) { setError(errorText(e2)); setBusy(false); }
  }

  return (
    <Page narrow title="Tambah layanan" onBack={closeLayer} onLayerBack={() => { if (busy) return false; onClose(); }} action={{ label: 'Simpan layanan', form: 'layanan-baru', busy }}>
      <form id="layanan-baru" onSubmit={submit}>
        <Ticket>
          <div className="grid gap-[18px] p-[18px]">
            <Input label="Nama layanan" value={name} onChange={setName} placeholder="Contoh: Bayar Listrik" required maxLength={80} />
            <Choice label="Uangnya bergerak ke mana?" value={fundFlow} onChange={setFundFlow} options={[
              { id: 'CASH_IN_ACCOUNT_OUT', title: 'Pelanggan memberi tunai', hint: 'Laci bertambah, rekening berkurang. Seperti transfer.' },
              { id: 'ACCOUNT_IN_CASH_OUT', title: 'Pelanggan mengambil tunai', hint: 'Rekening bertambah, laci berkurang. Seperti tarik tunai.' },
            ]} />
          </div>
          <Tear />
          <label className="flex cursor-pointer items-center gap-4 px-[18px] py-4">
            <span className="flex-1 text-sm leading-snug text-slate-600"><b className="block text-[15px] text-[#001E36]">Fee ikut masuk rekening</b>Matikan kalau fee dibayar tunai.</span>
            <input type="checkbox" role="switch" checked={follows} onChange={(e) => setFollows(e.target.checked)} className="peer sr-only" />
            <span aria-hidden="true" className="relative h-[30px] w-[52px] shrink-0 rounded-full bg-[#7F9BB5] transition-colors after:absolute after:left-[3px] after:top-[3px] after:h-6 after:w-6 after:rounded-full after:bg-white after:transition-transform peer-checked:bg-[#00529C] peer-checked:after:translate-x-[22px] peer-focus-visible:ring-2 peer-focus-visible:ring-[#FF6600]" />
          </label>
        </Ticket>
        <div className="mb-2.5 mt-6"><GroupTitle>Tarif</GroupTitle></div>
        <TierEditor {...tiers.editor} />
        <div className="mt-3"><ErrorNote text={error} /></div>
      </form>
    </Page>
  );
}

export function ServicesTab({ onBack }: { onBack: () => void }) {
  const { data, error, reload } = useLoad(settingsApi.services);
  const [form, setForm] = useState<{ kind: 'new' } | { kind: 'edit'; id: string } | null>(null);
  const keep = useRef(0);
  const close = () => setForm(null);
  const saved = async () => { await reload(); close(); };
  const editing = form?.kind === 'edit' ? data?.find((s) => s.id === form.id) : undefined;

  if (form?.kind === 'new') return <NewServicePage onSaved={saved} onClose={close} />;
  if (editing) return <EditFeePage key={editing.id} s={editing} onSaved={saved} onClose={close} onToggled={reload} />;
  return (
    <Page title="Layanan dan fee" onBack={onBack} keep={keep} action={{ label: 'Tambah layanan', onClick: () => setForm({ kind: 'new' }) }}>
      <ErrorNote text={error} />
      {!data && !error && <Loading />}
      {data?.length === 0 && <Ticket className="p-[18px]"><p className="text-[15px] text-slate-600">Belum ada layanan. Tekan "Tambah layanan" untuk membuat yang pertama.</p></Ticket>}
      <div className="grid items-start gap-3.5 lg:grid-cols-2 xl:grid-cols-3">
        {data?.map((s) => <ServiceTicket key={s.id} s={s} onEdit={() => setForm({ kind: 'edit', id: s.id })} />)}
      </div>
    </Page>
  );
}
