import { useMemo, useState } from 'react';
import { ApiError } from '../auth/api.ts';
import { Card, ErrorNote, Field, MoneyInput, btnPrimary, errorText, inputCls, rupiah } from '../settings/ui.tsx';
import { cashierApi, standardFeeFor, type CashierOptions, type CreateTransactionBody, type TransactionView } from './cashierApi.ts';

const WARNINGS: Record<string, string> = {
  CASH_BALANCE_NEGATIVE: 'Saldo kas yang dipakai menjadi minus. Transaksi tetap tercatat; periksa uang fisiknya.',
};

const newKey = () => crypto.randomUUID();

export function TransactionForm({ options, onSaved }: { options: CashierOptions; onSaved: () => void }) {
  const [serviceId, setServiceId] = useState(options.services[0]?.id ?? '');
  const [accountId, setAccountId] = useState('');
  const [amount, setAmount] = useState('');
  const [special, setSpecial] = useState(false);
  const [specialFee, setSpecialFee] = useState('');
  const [specialNote, setSpecialNote] = useState('');
  const [feeMethod, setFeeMethod] = useState<'CASH' | 'TRANSFER'>('CASH');
  const [feeAccountId, setFeeAccountId] = useState('');
  const [cashSource, setCashSource] = useState<'OWN_DRAWER' | 'MAIN_CASH'>('OWN_DRAWER');
  const [customerName, setCustomerName] = useState('');
  const [refNumber, setRefNumber] = useState('');
  const [notes, setNotes] = useState('');
  const [key, setKey] = useState(newKey); // satu kunci per formulir; dipakai ulang bila kirim ulang
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<{ tx: TransactionView; warnings: string[] } | null>(null);

  const service = options.services.find((s) => s.id === serviceId);
  const principal = Number(amount || 0);
  const standard = service && principal > 0 ? standardFeeFor(service.tiers, principal) : null;
  const tier = service && principal > 0 ? service.tiers.find((x) => x.minAmount <= principal && (x.maxAmount === null || x.maxAmount >= principal)) : undefined;
  const effectiveFee = special ? Number(specialFee || 0) : standard ?? 0;
  const source = options.cashSources.find((c) => c.source === cashSource);
  const cashGoesOut = service?.fundFlow === 'ACCOUNT_IN_CASH_OUT';
  const lowCash = cashGoesOut && source !== undefined && principal > source.balance;
  const follows = service?.feeFollowsPrincipalAccount ?? false;

  const problem = useMemo(() => {
    if (!service) return 'Pilih layanan.';
    if (!accountId) return 'Pilih rekening.';
    if (principal < 1) return 'Isi nominal transaksi.';
    if (!special && principal > 0 && standard === null) return 'Nominal ini belum punya jenjang fee. Gunakan fee khusus atau hubungi Owner.';
    if (special && specialFee === '') return 'Isi nominal fee khusus.';
    if (special && !specialNote.trim()) return 'Catatan wajib diisi untuk fee khusus.';
    if (effectiveFee > 0 && feeMethod === 'TRANSFER' && !follows && !feeAccountId) return 'Pilih rekening penerima fee.';
    return null;
  }, [service, accountId, principal, special, standard, specialFee, specialNote, effectiveFee, feeMethod, follows, feeAccountId]);

  const reset = () => {
    setAmount(''); setSpecial(false); setSpecialFee(''); setSpecialNote(''); setFeeMethod('CASH'); setFeeAccountId('');
    setCustomerName(''); setRefNumber(''); setNotes(''); setKey(newKey()); setError(null);
  };

  async function submit() {
    if (problem || busy) return;
    setBusy(true);
    setError(null);
    const body: CreateTransactionBody = {
      idempotencyKey: key, serviceId, principalAccountId: accountId, principalAmount: principal, cashSource,
      feeMode: special ? 'SPECIAL' : 'STANDARD',
      ...(special ? { specialFee: Number(specialFee), specialFeeNote: specialNote.trim() } : {}),
      ...(effectiveFee > 0 ? { feePaymentMethod: feeMethod, ...(feeMethod === 'TRANSFER' && !follows ? { feeAccountId } : {}) } : {}),
      ...(customerName.trim() ? { customerName: customerName.trim() } : {}),
      ...(refNumber.trim() ? { refNumber: refNumber.trim() } : {}),
      ...(notes.trim() ? { notes: notes.trim() } : {}),
    };
    try {
      const r = await cashierApi.create(body);
      setDone({ tx: r.transaction, warnings: r.warnings });
      reset();
      onSaved();
    } catch (e) {
      // Kunci tidak diganti: bila ternyata sudah tersimpan, kirim ulang tidak menggandakan.
      setError(e instanceof ApiError && e.code === 'NO_FEE_TIER' ? 'Nominal ini belum punya jenjang fee. Gunakan fee khusus.' : errorText(e));
    } finally {
      setBusy(false);
    }
  }

  if (options.services.length === 0) {
    return <Card><p className="text-sm text-slate-600">Belum ada layanan aktif. Minta Owner menyiapkannya di Pengaturan.</p></Card>;
  }

  return (
    <div className="space-y-3">
      {done && (
        <div role="status" className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800">
          <p className="font-bold">Tersimpan: {done.tx.code}</p>
          <p>{done.tx.serviceName} · {rupiah(done.tx.principalAmount)} · fee luar {rupiah(done.tx.actualFee)}{done.tx.systemFee > 0 ? ` · fee dalam ${rupiah(done.tx.systemFee)}` : ''}</p>
          {done.warnings.map((w) => <p key={w} className="mt-1 text-amber-700">{WARNINGS[w] ?? w}</p>)}
        </div>
      )}
      <Card className="space-y-3">
        <Field label="Layanan">
          <select className={inputCls} value={serviceId} onChange={(e) => { setServiceId(e.target.value); setFeeAccountId(''); }}>
            {options.services.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        </Field>
        <Field label="Rekening pokok" hint={cashGoesOut ? 'Rekening yang menerima uang dari pelanggan.' : 'Rekening yang dipakai untuk mengirim/membayar.'}>
          <select className={inputCls} value={accountId} onChange={(e) => setAccountId(e.target.value)}>
            <option value="">Pilih rekening…</option>
            {options.accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
          </select>
        </Field>
        <Field label="Nominal transaksi">
          <MoneyInput value={amount} onChange={setAmount} placeholder="0" />
        </Field>

        <div className="rounded-xl bg-slate-50 p-3 space-y-2">
          <div className="flex items-center justify-between text-sm">
            <span className="text-slate-600">Fee luar {special ? 'khusus' : '(tunai dari pelanggan)'}</span>
            <span className="font-bold text-[#001E36]">{special ? rupiah(Number(specialFee || 0)) : standard === null ? '—' : rupiah(standard)}</span>
          </div>
          {tier && tier.systemFee > 0 && (
            <p className="text-[11px] text-slate-500">
              Fee dalam {rupiah(tier.systemFee)} dipotong otomatis oleh sistem BRI; bagian agen {rupiah(tier.agentShare)} dicatat sebagai komisi menunggu cair.
            </p>
          )}
          <label className="flex items-center gap-2 text-xs font-semibold text-slate-600">
            <input type="checkbox" checked={special} onChange={(e) => setSpecial(e.target.checked)} /> Pakai fee khusus (beda dari tarif)
          </label>
          {special && (
            <div className="space-y-2">
              <Field label="Nominal fee khusus"><MoneyInput value={specialFee} onChange={setSpecialFee} placeholder="0" /></Field>
              <Field label="Catatan (wajib)" hint="Mis. langganan, diskon, atau fee dinaikkan.">
                <input className={inputCls} value={specialNote} maxLength={300} onChange={(e) => setSpecialNote(e.target.value)} />
              </Field>
            </div>
          )}
          {effectiveFee > 0 && (
            <div className="space-y-2">
              <Field label="Fee dibayar dengan">
                <div className="flex gap-2">
                  {(['CASH', 'TRANSFER'] as const).map((m) => (
                    <button key={m} type="button" onClick={() => setFeeMethod(m)}
                      className={`flex-1 rounded-xl border px-3 py-2 text-sm font-semibold ${feeMethod === m ? 'border-[#001E36] bg-[#001E36] text-white' : 'border-slate-300 text-slate-700'}`}>
                      {m === 'CASH' ? 'Tunai' : 'Transfer'}
                    </button>
                  ))}
                </div>
              </Field>
              {feeMethod === 'TRANSFER' && (follows
                ? <p className="text-xs text-slate-500">Fee transfer masuk ke rekening pokok layanan ini.</p>
                : (
                  <Field label="Rekening penerima fee">
                    <select className={inputCls} value={feeAccountId} onChange={(e) => setFeeAccountId(e.target.value)}>
                      <option value="">Pilih rekening…</option>
                      {options.accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
                    </select>
                  </Field>
                ))}
            </div>
          )}
        </div>

        <Field label={cashGoesOut ? 'Uang keluar dari' : 'Uang masuk ke'}>
          <div className="space-y-2">
            {options.cashSources.map((c) => (
              <label key={c.source} className={`flex items-center justify-between rounded-xl border px-3 py-2 text-sm ${cashSource === c.source ? 'border-[#001E36] bg-slate-50' : 'border-slate-300'}`}>
                <span className="flex items-center gap-2">
                  <input type="radio" name="cashSource" checked={cashSource === c.source} onChange={() => setCashSource(c.source)} />
                  {c.source === 'OWN_DRAWER' ? 'Laci saya' : 'Kas Induk'}
                </span>
                <span className="text-slate-500">{rupiah(c.balance)}</span>
              </label>
            ))}
          </div>
        </Field>
        {lowCash && <p className="text-sm text-amber-700">Saldo {source?.source === 'MAIN_CASH' ? 'Kas Induk' : 'laci'} kurang dari nominal. Transaksi tetap bisa dicatat, tetapi saldo menjadi minus.</p>}

        <details className="text-sm">
          <summary className="cursor-pointer text-xs font-semibold text-slate-600">Data tambahan (opsional)</summary>
          <div className="mt-2 space-y-2">
            <Field label="Nama pelanggan"><input className={inputCls} value={customerName} maxLength={80} onChange={(e) => setCustomerName(e.target.value)} /></Field>
            <Field label="Nomor referensi"><input className={inputCls} value={refNumber} maxLength={60} onChange={(e) => setRefNumber(e.target.value)} /></Field>
            <Field label="Catatan"><input className={inputCls} value={notes} maxLength={300} onChange={(e) => setNotes(e.target.value)} /></Field>
          </div>
        </details>

        {problem && principal > 0 && <p className="text-xs text-slate-500">{problem}</p>}
        <ErrorNote text={error} />
        <button className={`${btnPrimary} w-full py-3`} disabled={busy || problem !== null} onClick={() => void submit()}>
          {busy ? 'Menyimpan…' : `Catat transaksi${principal > 0 ? ` · ${rupiah(principal)}` : ''}`}
        </button>
      </Card>
    </div>
  );
}
