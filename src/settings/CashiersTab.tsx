import { useState, type FormEvent } from 'react';
import { settingsApi, type CashierItem, type CashierWithPassword } from './settingsApi.ts';
import { Badge, btnGhost, btnPrimary, Card, ErrorNote, errorText, Field, inputCls, MoneyInput, rupiah, useLoad } from './ui.tsx';

function PasswordNotice({ result, onClose }: { result: CashierWithPassword; onClose: () => void }) {
  const [copied, setCopied] = useState(false);
  return (
    <Card className="border-amber-300 bg-amber-50">
      <p className="font-extrabold text-[#001E36]">Password sementara untuk {result.cashier.fullName}</p>
      <p className="mt-1 text-xs text-slate-600">Username: <b>{result.cashier.username}</b>. Catat dan berikan ke kasir sekarang. Password ini <b>hanya tampil sekali</b>; kasir wajib menggantinya saat login pertama.</p>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <code className="rounded-lg bg-white border border-amber-200 px-3 py-2 text-base font-bold tracking-wider select-all">{result.temporaryPassword}</code>
        <button className={btnGhost} onClick={async () => { await navigator.clipboard?.writeText(result.temporaryPassword).catch(() => undefined); setCopied(true); }}>
          {copied ? 'Tersalin' : 'Salin'}
        </button>
        <button className={btnPrimary} onClick={onClose}>Sudah saya catat</button>
      </div>
    </Card>
  );
}

function CashierRow({ c, onChanged, onPassword }: { c: CashierItem; onChanged: () => void; onPassword: (r: CashierWithPassword) => void }) {
  const [confirmReset, setConfirmReset] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const inactive = c.accountStatus === 'INACTIVE';

  async function run(fn: () => Promise<unknown>) {
    setBusy(true); setError(null);
    try { await fn(); await onChanged(); } catch (e) { setError(errorText(e)); } finally { setBusy(false); }
  }

  return (
    <div className={`border-t border-slate-100 py-3 ${inactive ? 'opacity-60' : ''}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="font-bold text-[#001E36]">
            {c.fullName} <span className="font-normal text-slate-500">@{c.username}</span>{' '}
            {inactive && <Badge tone="slate">Nonaktif</Badge>}
            {c.lockedUntil && <Badge tone="amber">Terkunci sementara</Badge>}
            {c.mustChangePassword && <Badge tone="amber">Belum ganti password</Badge>}
            {c.hasOpenShift && <Badge tone="green">Shift berjalan</Badge>}
          </p>
          <p className="text-xs text-slate-500">
            {c.phone ? `${c.phone} · ` : ''}Terakhir login: {c.lastLoginAt ? new Date(c.lastLoginAt).toLocaleString('id-ID') : 'belum pernah'}
          </p>
        </div>
        <div className="text-right">
          <p className="text-sm font-extrabold">{c.drawerBalance === null ? '-' : rupiah(c.drawerBalance)}</p>
          <p className="text-[11px] text-slate-400">Kas di laci</p>
        </div>
      </div>
      <div className="mt-2 flex flex-wrap gap-2">
        <button className={btnGhost} disabled={busy} onClick={() => run(() => settingsApi.updateCashier(c.id, { accountStatus: inactive ? 'ACTIVE' : 'INACTIVE' }))}>
          {inactive ? 'Aktifkan' : 'Nonaktifkan'}
        </button>
        {confirmReset ? (
          <>
            <button className={btnPrimary} disabled={busy} onClick={() => run(async () => { onPassword(await settingsApi.resetPassword(c.id)); setConfirmReset(false); })}>
              Ya, reset password
            </button>
            <button className={btnGhost} onClick={() => setConfirmReset(false)}>Batal</button>
          </>
        ) : (
          <button className={btnGhost} disabled={busy} onClick={() => setConfirmReset(true)}>Reset password</button>
        )}
      </div>
      <div className="mt-1"><ErrorNote text={error} /></div>
    </div>
  );
}

function NewCashierForm({ onCreated }: { onCreated: (r: CashierWithPassword) => void }) {
  const [fullName, setFullName] = useState('');
  const [username, setUsername] = useState('');
  const [phone, setPhone] = useState('');
  const [openingCash, setOpeningCash] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true); setError(null);
    try {
      onCreated(await settingsApi.createCashier({
        fullName: fullName.trim(), username: username.trim().toLowerCase(), phone: phone.trim() || undefined, openingCash: Number(openingCash || 0),
      }));
    } catch (e2) { setError(errorText(e2)); } finally { setBusy(false); }
  }

  return (
    <Card>
      <form onSubmit={submit} className="space-y-3">
        <h3 className="font-extrabold text-[#001E36]">Tambah kasir</h3>
        <div className="grid sm:grid-cols-2 gap-3">
          <Field label="Nama lengkap"><input className={inputCls} value={fullName} onChange={(e) => setFullName(e.target.value)} required /></Field>
          <Field label="Username" hint="Huruf kecil, angka, titik, atau garis bawah (3-32 karakter).">
            <input className={inputCls} value={username} onChange={(e) => setUsername(e.target.value)} autoCapitalize="none" required />
          </Field>
          <Field label="No. HP (opsional)"><input className={inputCls} value={phone} onChange={(e) => setPhone(e.target.value)} inputMode="tel" /></Field>
          <Field label="Kas awal di laci (Rp)" hint="Uang tunai yang disiapkan di laci kasir ini.">
            <MoneyInput value={openingCash} onChange={setOpeningCash} placeholder="0" />
          </Field>
        </div>
        <ErrorNote text={error} />
        <button className={btnPrimary} disabled={busy}>{busy ? 'Menyimpan…' : 'Buat akun kasir'}</button>
      </form>
    </Card>
  );
}

export function CashiersTab() {
  const { data, error, reload } = useLoad(settingsApi.cashiers);
  const [adding, setAdding] = useState(false);
  const [notice, setNotice] = useState<CashierWithPassword | null>(null);
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <p className="text-sm text-slate-500">Akun kasir. Laci kas dibuat otomatis untuk setiap kasir.</p>
        {!adding && !notice && <button className={btnPrimary} onClick={() => setAdding(true)}>+ Tambah kasir</button>}
      </div>
      {notice && <PasswordNotice result={notice} onClose={() => setNotice(null)} />}
      {adding && <NewCashierForm onCreated={(r) => { setAdding(false); setNotice(r); void reload(); }} />}
      <ErrorNote text={error} />
      <Card className="!py-1">
        {data?.length === 0 && <p className="py-3 text-sm text-slate-500">Belum ada kasir.</p>}
        {data?.map((c) => <CashierRow key={c.id} c={c} onChanged={reload} onPassword={setNotice} />)}
      </Card>
    </div>
  );
}
