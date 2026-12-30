import { useId, useState, type FormEvent } from 'react';
import { settingsApi } from './settingsApi.ts';
import { GroupTitle, Input, Loading, mainBtn, Money, Page, Tear, Ticket } from './ticket.tsx';
import { ErrorNote, errorText, rupiah, useLoad } from './ui.tsx';

const dateLabel = (iso: string) => new Date(`${iso}T00:00:00`).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' });

/** Komisi fee dalam dari BRI diakumulasi, lalu dicatat saat BRI mencairkannya ke rekening agen. */
export function CommissionTab({ onBack }: { onBack: () => void }) {
  const { data, error, reload } = useLoad(settingsApi.commission);
  const accounts = useLoad(settingsApi.accounts);
  const banks = (accounts.data ?? []).filter((a) => a.isActive && (a.category === 'BANK_ACCOUNT' || a.category === 'DIGITAL_ACCOUNT'));
  const [amount, setAmount] = useState('');
  const [accountId, setAccountId] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  const selectId = useId();

  const problem = Number(amount || 0) < 1 ? 'Isi nominal yang masuk.'
    : data && Number(amount) > data.pending ? `Nominalnya melebihi komisi yang belum dicairkan (${rupiah(data.pending)}).`
    : !accountId ? 'Pilih rekening yang menerima komisi.' : null;

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    setSaved(null); setFormError(problem);
    if (problem) return;
    setBusy(true);
    try {
      await settingsApi.settleCommission({ amount: Number(amount), accountId, ...(note.trim() ? { note: note.trim() } : {}) });
      setSaved(`${rupiah(Number(amount))} tercatat masuk ke ${banks.find((b) => b.id === accountId)?.name ?? 'rekening'}.`);
      setAmount(''); setNote('');
      await reload();
    } catch (e2) { setFormError(errorText(e2)); } finally { setBusy(false); }
  }

  return (
    <Page title="Komisi BRI" onBack={onBack}>
      <ErrorNote text={error} />
      {!data && !error && <Loading />}
      {data && (
        <div className="grid items-start gap-6 lg:grid-cols-2">
          <div className="lg:space-y-6">
            <Ticket className="fx-fade">
              <div className="px-[18px] pb-[18px] pt-5 text-center">
                <p className="text-[15px] text-slate-600">Belum dicairkan BRI</p>
                <p className="mt-0.5 break-words text-[34px] font-extrabold leading-tight tracking-tight tabular-nums text-[#00529C] sm:text-[38px]">{rupiah(data.pending)}</p>
              </div>
              <Tear />
              <div className="grid grid-cols-2 gap-3 px-[18px] pb-4 pt-[15px] text-center text-sm text-slate-600">
                <p>Total komisi<b className="block text-[17px] tabular-nums text-[#001E36]">{rupiah(data.accrued)}</b></p>
                <p>Sudah cair<b className="block text-[17px] tabular-nums text-[#001E36]">{rupiah(data.settled)}</b></p>
              </div>
            </Ticket>
            <section className="hidden lg:block"><History items={data.settlements} /></section>
          </div>
          <section>
            <GroupTitle>Catat komisi yang masuk</GroupTitle>
            <Ticket className="mt-2.5 p-[18px]">
              <form onSubmit={submit} className="grid gap-4">
                <p className="text-sm leading-relaxed text-slate-600">Isi saat BRI mengirim komisi, supaya saldo di aplikasi sama dengan saldo aslinya.</p>
                <Money label="Nominal yang masuk" value={amount} onChange={(v) => { setAmount(v); setFormError(null); }} />
                <div>
                  <label htmlFor={selectId} className="mb-1.5 block text-sm font-bold text-[#001E36]">Masuk ke rekening</label>
                  <select id={selectId} value={accountId} onChange={(e) => { setAccountId(e.target.value); setFormError(null); }} className={`h-[50px] w-full cursor-pointer rounded-xl border-[1.5px] border-[#A9C3DB] bg-white px-3 text-[17px] outline-none focus:border-[#00529C] focus:ring-2 focus:ring-[#00529C]/20 ${accountId ? 'font-bold text-[#001E36]' : 'font-medium text-slate-500'}`}>
                    <option value="">Pilih rekening</option>
                    {banks.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
                  </select>
                </div>
                <Input label="Catatan (boleh kosong)" value={note} onChange={setNote} maxLength={200} placeholder="Contoh: komisi November" />
                <ErrorNote text={formError} />
                {saved && <p role="status" className="fx-fade rounded-xl bg-emerald-50 px-3.5 py-2.5 text-sm font-semibold text-emerald-800">{saved}</p>}
                <button className={mainBtn} disabled={busy}>{busy ? 'Menyimpan…' : 'Simpan komisi masuk'}</button>
              </form>
            </Ticket>
          </section>
          <section className="lg:hidden"><History items={data.settlements} /></section>
        </div>
      )}
    </Page>
  );
}

function History({ items }: { items: { id: string; amount: number; settledOn: string; note: string | null; accountName: string }[] }) {
  return (
    <>
      <GroupTitle>Riwayat</GroupTitle>
      <Ticket className="mt-2.5 px-[18px] py-1.5">
        {items.length === 0 && <p className="py-2.5 text-[15px] text-slate-600">Belum ada komisi yang dicatat masuk.</p>}
        <ul className="divide-y-2 divide-dashed divide-[#C9DAE9]">
          {items.map((s) => (
            <li key={s.id} className="flex justify-between gap-3 py-3">
              <span className="min-w-0">
                <b className="block text-[15px] text-[#001E36]">{dateLabel(s.settledOn)}</b>
                <span className="block break-words text-sm text-slate-600">{s.accountName}{s.note ? `. ${s.note}` : ''}</span>
              </span>
              <b className="shrink-0 text-[17px] font-extrabold tabular-nums text-emerald-800">+{rupiah(s.amount)}</b>
            </li>
          ))}
        </ul>
      </Ticket>
    </>
  );
}
