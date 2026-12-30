import { useRef, useState, type FormEvent } from 'react';
import { closeLayer } from '../nav/history.ts';
import { settingsApi, type AccountCategory, type AccountItem } from './settingsApi.ts';
import { Choice, GroupTitle, Input, Loading, Money, Page, softBtn, StubTicket, Tear, Ticket } from './ticket.tsx';
import { ErrorNote, errorText, rupiah, useLoad } from './ui.tsx';

const CATEGORY_LABEL: Record<AccountCategory, string> = {
  MAIN_CASH: 'Tunai di luar laci', SAFE: 'Tunai disimpan', CASH_DRAWER: 'Laci kasir', BANK_ACCOUNT: 'Rekening bank', DIGITAL_ACCOUNT: 'Dompet digital',
};
const hintOf = (a: AccountItem) =>
  !a.isActive ? 'Nonaktif' : a.cashierName ? `Dipegang ${a.cashierName}` : a.institutionName && a.institutionName !== a.name ? `${CATEGORY_LABEL[a.category]}, ${a.institutionName}` : CATEGORY_LABEL[a.category];

/** Rekening yang ditekan: saldo awal, ganti nama, dan nonaktifkan. */
function OpenAccount({ a, onChanged, onClose }: { a: AccountItem; onChanged: () => Promise<void>; onClose: () => void }) {
  const [renaming, setRenaming] = useState(false);
  const [name, setName] = useState(a.name);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  async function run(fn: () => Promise<unknown>) {
    setBusy(true); setError(null);
    try { await fn(); await onChanged(); setRenaming(false); } catch (e) { setError(errorText(e)); } finally { setBusy(false); }
  }
  return (
    <Ticket className="fx-fade">
      <button type="button" aria-expanded="true" onClick={onClose} className="flex min-h-[76px] w-full cursor-pointer items-center justify-between gap-3 px-[18px] py-3.5 text-left">
        <span className="min-w-0">
          <b className="block break-words text-[17px] font-extrabold leading-snug text-[#001E36]">{a.name}</b>
          <span className="mt-0.5 block text-sm text-slate-600">{hintOf(a)}</span>
        </span>
        <b className="shrink-0 text-[19px] font-extrabold tabular-nums text-[#00529C]">{rupiah(a.currentBalance)}</b>
      </button>
      <Tear />
      <div className="px-[18px] pb-4 pt-3.5">
        <p className="flex justify-between gap-3 text-[15px]"><span className="text-slate-600">Saldo awal</span><b className="tabular-nums text-[#001E36]">{rupiah(a.openingBalance)}</b></p>
        {renaming ? (
          <form className="mt-3.5 space-y-3" onSubmit={(e) => { e.preventDefault(); if (name.trim()) void run(() => settingsApi.updateAccount(a.id, { name: name.trim() })); }}>
            <Input label="Nama baru" value={name} onChange={setName} required maxLength={80} autoFocus />
            <div className="flex gap-2.5">
              <button className="h-11 cursor-pointer rounded-full bg-[#00529C] px-5 text-[15px] font-bold text-white hover:bg-[#003E78]" disabled={busy}>{busy ? 'Menyimpan…' : 'Simpan nama'}</button>
              <button type="button" className={softBtn} disabled={busy} onClick={() => { setRenaming(false); setName(a.name); setError(null); }}>Batal</button>
            </div>
          </form>
        ) : (
          <div className="mt-3.5 flex flex-wrap gap-2.5">
            <button type="button" className={softBtn} disabled={busy} onClick={() => setRenaming(true)}>Ganti nama</button>
            <button type="button" className={softBtn} disabled={busy} onClick={() => void run(() => settingsApi.updateAccount(a.id, { isActive: !a.isActive }))}>{a.isActive ? 'Nonaktifkan' : 'Aktifkan'}</button>
          </div>
        )}
        {error && <div className="mt-3"><ErrorNote text={error} /></div>}
      </div>
    </Ticket>
  );
}

function NewAccountPage({ onSaved, onClose }: { onSaved: () => Promise<void>; onClose: () => void }) {
  const [category, setCategory] = useState<'BANK_ACCOUNT' | 'DIGITAL_ACCOUNT'>('BANK_ACCOUNT');
  const [name, setName] = useState('');
  const [institution, setInstitution] = useState('');
  const [opening, setOpening] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const bank = category === 'BANK_ACCOUNT';

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true); setError(null);
    try {
      await settingsApi.createAccount({
        category, name: name.trim(), institutionName: institution.trim() || undefined, openingBalance: Number(opening || 0),
      });
      await onSaved();
    } catch (e2) { setError(errorText(e2)); setBusy(false); }
  }

  return (
    <Page narrow title="Tambah rekening" onBack={closeLayer} onLayerBack={() => { if (busy) return false; onClose(); }} action={{ label: 'Simpan rekening', form: 'rekening-baru', busy }}>
      <form id="rekening-baru" onSubmit={submit}>
        <Ticket>
          <div className="grid gap-[18px] p-[18px]">
            <Choice columns label="Jenis" value={category} onChange={setCategory} options={[{ id: 'BANK_ACCOUNT', title: 'Rekening bank' }, { id: 'DIGITAL_ACCOUNT', title: 'Dompet digital' }]} />
            <Input label="Nama rekening" value={name} onChange={setName} placeholder={bank ? 'Contoh: BRI Utama' : 'Contoh: DANA Toko'} required maxLength={80} />
            <Input label={bank ? 'Nama bank (boleh kosong)' : 'Nama penyedia (boleh kosong)'} value={institution} onChange={setInstitution} placeholder={bank ? 'Contoh: Bank BRI' : 'Contoh: DANA'} maxLength={80} />
          </div>
          <Tear />
          <div className="p-[18px]">
            <Money label="Saldo awal" value={opening} onChange={setOpening} hint="Isi sesuai saldo di aplikasi bank atau dompet sekarang. Tidak bisa diubah setelah disimpan." />
          </div>
        </Ticket>
        <div className="mt-3"><ErrorNote text={error} /></div>
      </form>
    </Page>
  );
}

export function AccountsTab({ onBack }: { onBack: () => void }) {
  const { data, error, reload } = useLoad(settingsApi.accounts);
  const [adding, setAdding] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const keep = useRef(0);
  if (adding) return <NewAccountPage onSaved={async () => { await reload(); setAdding(false); }} onClose={() => setAdding(false)} />;

  const groups = [
    { title: 'Rekening dan dompet digital', items: data?.filter((a) => a.editable) ?? [] },
    { title: 'Uang tunai', items: data?.filter((a) => !a.editable) ?? [] },
  ];
  return (
    <Page title="Rekening dan kas" sub="Tekan rekening untuk mengganti nama atau menonaktifkannya." onBack={onBack} keep={keep} action={{ label: 'Tambah rekening', onClick: () => setAdding(true) }}>
      <ErrorNote text={error} />
      {!data && !error && <Loading />}
      {data && groups[0].items.length === 0 && <Ticket className="mb-5 p-[18px]"><p className="text-[15px] text-slate-600">Belum ada rekening. Tekan "Tambah rekening" untuk membuat yang pertama.</p></Ticket>}
      <div className="space-y-5">
        {groups.filter((g) => g.items.length > 0).map((g) => (
          <section key={g.title}>
            <GroupTitle>{g.title}</GroupTitle>
            <div className="mt-2.5 grid items-start gap-2.5 lg:grid-cols-2 lg:gap-3.5">
              {g.items.map((a) => (a.editable && a.id === openId
                ? <OpenAccount key={a.id} a={a} onChanged={reload} onClose={() => setOpenId(null)} />
                : <StubTicket key={a.id} wide dim={!a.isActive} name={a.name} hint={hintOf(a)} value={rupiah(a.currentBalance)} unit="saldo" expanded={a.editable ? false : undefined} onClick={a.editable ? () => setOpenId(a.id) : undefined} />))}
            </div>
          </section>
        ))}
      </div>
    </Page>
  );
}
