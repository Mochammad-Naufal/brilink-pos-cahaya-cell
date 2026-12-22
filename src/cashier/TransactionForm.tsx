import { useMemo, useState } from 'react';
import { ApiError } from '../auth/api.ts';
import { Card, ErrorNote, Field, MoneyInput, btnPrimary, errorText, inputCls, rupiah } from '../settings/ui.tsx';
import { cashierApi, standardFeeFor, type CashierOptions, type CreateTransactionBody, type TransactionView } from './cashierApi.ts';

const newKey = () => crypto.randomUUID();

/**
 * Form catat transaksi. Bila `serviceId` diberikan, layanan dipilih dari luar (daftar layanan di layar kasir)
 * dan pilihan layanan di dalam form disembunyikan.
 */
export function TransactionForm({ options, serviceId: forcedService, onSaved, onAccountPick }: {
  options: CashierOptions; serviceId?: string; onSaved: (tx: TransactionView, warnings: string[]) => void;
  /** Dipanggil saat kasir memilih rekening pokok, agar kartu Saldo rekening ikut menampilkan rekening itu. */
  onAccountPick?: (accountId: string) => void;
}) {
  const [ownService, setServiceId] = useState(options.services[0]?.id ?? '');
  const serviceId = forcedService ?? ownService;
  const [accountId, setAccountId] = useState('');
  const [amount, setAmount] = useState('');
  const [special, setSpecial] = useState(false);
  const [specialFee, setSpecialFee] = useState('');
  const [specialNote, setSpecialNote] = useState('');
  const [feeMethod, setFeeMethod] = useState<'CASH' | 'TRANSFER'>('CASH');
  const [feeAccountId, setFeeAccountId] = useState('');
  const [cashSource, setCashSource] = useState<'OWN_DRAWER' | 'MAIN_CASH'>('OWN_DRAWER');
  const [mode, setMode] = useState<'HANDOVER' | 'SELF_TRANSFER'>('HANDOVER');
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [destAccount, setDestAccount] = useState('');
  const [destName, setDestName] = useState('');
  const [refNumber, setRefNumber] = useState('');
  const [notes, setNotes] = useState('');
  const [key, setKey] = useState(newKey); // satu kunci per formulir; dipakai ulang bila kirim ulang
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const service = options.services.find((s) => s.id === serviceId);
  const principal = Number(amount || 0);
  const standard = service && principal > 0 ? standardFeeFor(service.tiers, principal) : null;
  const effectiveFee = special ? Number(specialFee || 0) : standard ?? 0;
  const source = options.cashSources.find((c) => c.source === cashSource);
  const cashGoesOut = service?.fundFlow === 'ACCOUNT_IN_CASH_OUT';
  const lowCash = cashGoesOut && source !== undefined && source.balance !== null && principal > source.balance;
  const follows = service?.feeFollowsPrincipalAccount ?? false;
  // Layanan setor tunai (transfer, top-up, tagihan): uang pelanggan selalu masuk laci kasir, dan pelanggan boleh transfer sendiri.
  const cashIn = service?.fundFlow === 'CASH_IN_ACCOUNT_OUT';
  const isTransfer = cashIn && /transfer/i.test(service?.name ?? '');
  const self = cashIn && mode === 'SELF_TRANSFER';
  const destLabel = isTransfer ? 'Rekening tujuan' : 'Nomor tujuan';
  const problem = useMemo(() => {
    if (!service) return 'Pilih layanan.';
    if (customerName.trim().length < 2) return 'Isi nama pelanggan.';
    if (customerPhone.trim() && customerPhone.replace(/\D/g, '').length < 8) return 'Nomor HP belum valid. Kosongkan bila tidak ada.';
    if (cashIn && !destAccount.trim()) return `Isi ${destLabel.toLowerCase()}.`;
    if (isTransfer && !destName.trim()) return 'Isi nama penerima.';
    if (!self && !accountId) return 'Pilih rekening.';
    if (principal < 1) return 'Isi nominal transaksi.';
    if (!special && principal > 0 && standard === null) return 'Nominal ini belum punya jenjang fee. Gunakan fee khusus atau hubungi Owner.';
    if (special && specialFee === '') return 'Isi nominal fee khusus.';
    if (special && !specialNote.trim()) return 'Catatan wajib diisi untuk fee khusus.';
    if (self && effectiveFee <= 0) return 'Pada mode transfer sendiri, fee luar harus lebih dari Rp0.';
    if (!self && effectiveFee > 0 && feeMethod === 'TRANSFER' && !follows && !feeAccountId) return 'Pilih rekening penerima fee.';
    return null;
  }, [service, customerName, customerPhone, cashIn, destAccount, destLabel, isTransfer, destName, self, accountId, principal, special, standard, specialFee, specialNote, effectiveFee, feeMethod, follows, feeAccountId]);

  const reset = () => {
    setAmount(''); setSpecial(false); setSpecialFee(''); setSpecialNote(''); setFeeMethod('CASH'); setFeeAccountId('');
    setCustomerName(''); setCustomerPhone(''); setDestAccount(''); setDestName(''); setMode('HANDOVER'); setRefNumber(''); setNotes(''); setKey(newKey()); setError(null);
  };

  async function submit() {
    if (problem || busy) return;
    setBusy(true);
    setError(null);
    const body: CreateTransactionBody = {
      idempotencyKey: key, serviceId, mode: self ? 'SELF_TRANSFER' : 'HANDOVER', principalAmount: principal,
      ...(self ? {} : { principalAccountId: accountId }),
      cashSource: cashIn ? 'OWN_DRAWER' : cashSource,
      feeMode: special ? 'SPECIAL' : 'STANDARD',
      ...(special ? { specialFee: Number(specialFee), specialFeeNote: specialNote.trim() } : {}),
      ...(effectiveFee > 0 ? (self ? { feePaymentMethod: 'CASH' as const } : { feePaymentMethod: feeMethod, ...(feeMethod === 'TRANSFER' && !follows ? { feeAccountId } : {}) }) : {}),
      customerName: customerName.trim(), customerPhone: customerPhone.trim(),
      ...(cashIn ? { destinationAccount: destAccount.trim() } : {}),
      ...(isTransfer ? { destinationName: destName.trim() } : {}),
      ...(refNumber.trim() ? { refNumber: refNumber.trim() } : {}),
      ...(notes.trim() ? { notes: notes.trim() } : {}),
    };
    try {
      const r = await cashierApi.create(body);
      reset();
      onSaved(r.transaction, r.warnings);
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
      <Card className="space-y-3">
        {!forcedService && <Field label="Layanan">
          <select className={inputCls} value={serviceId} onChange={(e) => { setServiceId(e.target.value); setFeeAccountId(''); setMode('HANDOVER'); }}>
            {options.services.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        </Field>}
        {cashIn && (
          <div role="radiogroup" aria-label="Cara pelanggan membayar" className="grid grid-cols-2 gap-2">
            {([['HANDOVER', 'Pelanggan serahkan tunai'], ['SELF_TRANSFER', 'Pelanggan transfer sendiri']] as const).map(([m, label]) => (
              <button key={m} type="button" role="radio" aria-checked={mode === m} onClick={() => setMode(m)}
                className={`rounded-xl border px-3 py-2.5 text-sm font-semibold transition-colors ${mode === m ? 'border-[#001E36] bg-[#001E36] text-white' : 'border-slate-300 text-slate-700'}`}>
                {label}
              </button>
            ))}
          </div>
        )}
        {self && <p className="fx-fade text-xs text-slate-500">Uang pokok tidak lewat agen. Isi nominal hanya untuk menentukan fee luar; yang dicatat hanya fee luar yang diterima tunai.</p>}

        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Nama pelanggan"><input className={inputCls} value={customerName} maxLength={80} autoComplete="off" onChange={(e) => setCustomerName(e.target.value)} /></Field>
          <Field label="Nomor HP pelanggan (opsional)"><input className={inputCls} value={customerPhone} maxLength={30} inputMode="tel" autoComplete="off" onChange={(e) => setCustomerPhone(e.target.value.replace(/[^\d+\s-]/g, ''))} /></Field>
          {cashIn && <Field label={destLabel}><input className={inputCls} value={destAccount} maxLength={60} inputMode="numeric" autoComplete="off" onChange={(e) => setDestAccount(e.target.value)} /></Field>}
          {isTransfer && <Field label="Nama penerima"><input className={inputCls} value={destName} maxLength={80} autoComplete="off" onChange={(e) => setDestName(e.target.value)} /></Field>}
        </div>

        {!self && <Field label="Rekening pokok" hint={cashGoesOut ? 'Rekening yang menerima uang dari pelanggan.' : 'Rekening yang dipakai untuk mengirim/membayar.'}>
          <select className={inputCls} value={accountId} onChange={(e) => { setAccountId(e.target.value); if (e.target.value) onAccountPick?.(e.target.value); }}>
            <option value="">Pilih rekening…</option>
            {options.accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
          </select>
        </Field>}
        <Field label="Nominal transaksi">
          <MoneyInput value={amount} onChange={setAmount} placeholder="0" />
        </Field>

        <div className="rounded-xl bg-slate-50 p-3 space-y-2">
          <div className="flex items-center justify-between text-sm">
            <span className="text-slate-600">Fee luar {special ? 'khusus' : '(tunai dari pelanggan)'}</span>
            <span className="font-bold text-[#001E36]">{special ? rupiah(Number(specialFee || 0)) : standard === null ? '—' : rupiah(standard)}</span>
          </div>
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
          {effectiveFee > 0 && !self && (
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

        {cashGoesOut && <Field label="Uang keluar dari">
          <div className="space-y-2">
            {options.cashSources.map((c) => (
              <label key={c.source} className={`flex items-center justify-between rounded-xl border px-3 py-2 text-sm ${cashSource === c.source ? 'border-[#001E36] bg-slate-50' : 'border-slate-300'}`}>
                <span className="flex items-center gap-2">
                  <input type="radio" name="cashSource" checked={cashSource === c.source} onChange={() => setCashSource(c.source)} />
                  {c.source === 'OWN_DRAWER' ? 'Laci saya' : 'Kas Induk'}
                </span>
                <span className="text-slate-500">{c.balance === null ? 'Sedang dihitung ulang' : rupiah(c.balance)}</span>
              </label>
            ))}
          </div>
        </Field>}
        {lowCash && <p className="text-sm text-amber-700">Saldo {source?.source === 'MAIN_CASH' ? 'Kas Induk' : 'laci'} kurang dari nominal. Transaksi tetap bisa dicatat, tetapi saldo menjadi minus.</p>}

        <details className="text-sm">
          <summary className="cursor-pointer text-xs font-semibold text-slate-600">Data tambahan (opsional)</summary>
          <div className="mt-2 space-y-2">
            <Field label="Nomor referensi"><input className={inputCls} value={refNumber} maxLength={60} onChange={(e) => setRefNumber(e.target.value)} /></Field>
            <Field label="Catatan"><input className={inputCls} value={notes} maxLength={300} onChange={(e) => setNotes(e.target.value)} /></Field>
          </div>
        </details>

        {principal > 0 && (standard !== null || special) && (
          <div className="rounded-xl border border-orange-200 bg-orange-50 p-3 text-sm" aria-live="polite">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-[#001E36]">{cashGoesOut ? 'Berikan tunai ke pelanggan' : 'Terima dari pelanggan'}</span>
              <span className="text-lg font-extrabold text-[#E55C00]">{rupiah(self ? effectiveFee : cashIn ? principal + (feeMethod === 'CASH' ? effectiveFee : 0) : principal)}</span>
            </div>
            <p className="mt-0.5 text-xs text-slate-600">
              {self
                ? 'Hanya fee luar, tunai ke laci. Pelanggan mentransfer uang pokoknya sendiri.'
                : cashIn
                  ? `Uang pokok ${rupiah(principal)}${effectiveFee > 0 ? (feeMethod === 'CASH' ? ` + fee luar ${rupiah(effectiveFee)} tunai` : `, fee luar ${rupiah(effectiveFee)} lewat transfer`) : ''}.`
                  : `Saldo rekening bertambah ${rupiah(principal)}${effectiveFee > 0 ? (feeMethod === 'CASH' ? `; terima juga fee luar ${rupiah(effectiveFee)} tunai.` : `; fee luar ${rupiah(effectiveFee)} lewat transfer.`) : '.'}`}
            </p>
          </div>
        )}
        {problem && principal > 0 && <p className="text-xs text-slate-500">{problem}</p>}
        <ErrorNote text={error} />
        <button className={`${btnPrimary} w-full py-3`} disabled={busy || problem !== null} onClick={() => void submit()}>
          {busy ? 'Menyimpan…' : `Catat transaksi${principal > 0 ? ` · ${rupiah(principal)}` : ''}`}
        </button>
      </Card>
    </div>
  );
}
