import { useState, type FormEvent, type ReactNode } from 'react';
import { Avatar } from './Avatar.tsx';
import { DeleteCashierDialog } from './DeleteCashierDialog.tsx';
import { PhotoCropper } from './PhotoCropper.tsx';
import { accountLabel, accountTone, dateLong, dayShort, ResetRequested, TodayBadge } from './shared.tsx';
import { btnAccent, btnGhost, btnPrimary, Spinner } from '../schedule/fx.tsx';
import { hm, KIND_LABEL, scheduleApi, STATUS_CLS, STATUS_LABEL, type CashierOverview, type CashierShift } from '../schedule/scheduleApi.ts';
import { settingsApi, type CashierWithPassword } from '../settings/settingsApi.ts';
import { Badge, Card, ErrorNote, errorText, Field, inputCls, rupiah, useLoad } from '../settings/ui.tsx';

const addDays = (iso: string, n: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
const signed = (n: number) => `${n > 0 ? '+' : n < 0 ? '-' : ''}${rupiah(Math.abs(n))}`;

function Section({ title, hint, children, className = '' }: { title: string; hint?: string; children: ReactNode; className?: string }) {
  return (
    <Card className={`fx-fade ${className}`}>
      <div className="mb-3 flex items-baseline justify-between gap-2">
        <h3 className="font-extrabold text-[#001E36]">{title}</h3>
        {hint && <span className="text-[11px] text-slate-400">{hint}</span>}
      </div>
      {children}
    </Card>
  );
}

function Stat({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="rounded-xl bg-slate-50 px-3 py-2.5">
      <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">{label}</p>
      <div className="mt-1 text-sm font-extrabold text-[#001E36] tabular-nums">{children}</div>
    </div>
  );
}

function ShiftRow({ s }: { s: CashierShift }) {
  const needsReview = (s.hasVariance || s.closeType === 'AUTO') && s.reviewStatus !== 'RESOLVED' && s.status === 'CLOSED';
  return (
    <li className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 border-t border-slate-100 py-2.5 first:border-t-0">
      <div className="min-w-0">
        <p className="text-sm font-bold text-[#001E36]">{dayShort(s.openedAt)} <span className="font-normal text-slate-500">{hm(s.openedAt)}{s.closedAt ? `–${hm(s.closedAt)}` : ''}</span></p>
        <p className="text-[11px] text-slate-400">Kas awal {rupiah(s.openingCash)}</p>
      </div>
      <div className="flex flex-wrap items-center justify-end gap-1.5">
        {s.status === 'OPEN' ? <Badge tone="green">Berjalan</Badge> : <Badge tone="slate">Ditutup</Badge>}
        {s.closeType === 'AUTO' && <Badge tone="amber">tutup otomatis</Badge>}
        {s.status === 'CLOSED' && (
          <span className={`text-xs font-bold tabular-nums ${s.variance ? 'text-rose-600' : 'text-slate-400'}`}>{s.variance ? `Selisih ${signed(s.variance)}` : 'Tanpa selisih'}</span>
        )}
        {needsReview && <span className="rounded-full bg-rose-100 px-2 py-0.5 text-[11px] font-bold text-rose-700">Perlu ditinjau</span>}
      </div>
    </li>
  );
}

function TempPassword({ result, onClose }: { result: CashierWithPassword; onClose: () => void }) {
  const [copied, setCopied] = useState(false);
  return (
    <div role="status" className="fx-fade rounded-xl border border-amber-300 bg-amber-50 p-4">
      <p className="font-extrabold text-[#001E36]">Password sementara untuk {result.cashier.fullName}</p>
      <p className="mt-1 text-xs text-slate-600">Username: <b>{result.cashier.username}</b>. Password ini <b>hanya tampil sekali</b>. Catat dan berikan ke kasir sekarang; kasir wajib menggantinya saat login berikutnya.</p>
      <code className="mt-3 block select-all break-all rounded-lg border border-amber-200 bg-white px-3 py-2 text-center text-lg font-bold tracking-wider">{result.temporaryPassword}</code>
      <div className="mt-3 flex flex-wrap gap-2">
        <button className={btnGhost} onClick={async () => { await navigator.clipboard?.writeText(result.temporaryPassword).catch(() => undefined); setCopied(true); }}>{copied ? 'Tersalin' : 'Salin password'}</button>
        <button className={btnPrimary} onClick={onClose}>Sudah saya catat</button>
      </div>
    </div>
  );
}

function ManageAccount({ c, onChanged, onDeleted }: { c: CashierOverview; onChanged: () => void; onDeleted: () => void }) {
  const [name, setName] = useState(c.fullName);
  const [phone, setPhone] = useState(c.phone ?? '');
  const [image, setImage] = useState<string | null>(null);
  const [photoOpen, setPhotoOpen] = useState(false);
  const [confirm, setConfirm] = useState<null | 'status' | 'reset' | 'photo'>(null);
  const [notice, setNotice] = useState<CashierWithPassword | null>(null);
  const [saved, setSaved] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inactive = c.accountStatus === 'INACTIVE';
  const dirty = name.trim() !== c.fullName || (phone.trim() || null) !== (c.phone ?? null);

  async function run(fn: () => Promise<void>) {
    setBusy(true); setError(null); setSaved(false);
    try { await fn(); onChanged(); } catch (e) { setError(errorText(e)); } finally { setBusy(false); }
  }
  const saveData = (e: FormEvent) => {
    e.preventDefault();
    void run(async () => { await settingsApi.updateCashier(c.id, { fullName: name.trim(), phone: phone.trim() || null }); setSaved(true); });
  };

  return (
    <Section title="Kelola akun" className="space-y-5">
      <form onSubmit={saveData} className="space-y-3">
        <Field label="Nama lengkap"><input className={inputCls} value={name} onChange={(e) => { setName(e.target.value); setSaved(false); }} required disabled={busy} /></Field>
        <Field label="No. HP"><input className={inputCls} value={phone} onChange={(e) => { setPhone(e.target.value); setSaved(false); }} inputMode="tel" disabled={busy} /></Field>
        <div className="flex items-center gap-3">
          <button className={btnPrimary} disabled={busy || !dirty || !name.trim()}>{busy && <Spinner />}Simpan data</button>
          {saved && !dirty && <span role="status" className="fx-fade text-xs font-semibold text-emerald-600">Tersimpan</span>}
        </div>
      </form>

      <div className="border-t border-slate-100 pt-4">
        <div className="flex items-center justify-between gap-2">
          <div><p className="text-sm font-bold text-[#001E36]">Foto profil</p><p className="text-[11px] text-slate-400">Hanya terlihat oleh Owner. Dikecilkan menjadi 256×256 px.</p></div>
          <button className={btnGhost} onClick={() => { setPhotoOpen((v) => !v); setImage(null); }}>{photoOpen ? 'Tutup' : 'Ubah foto'}</button>
        </div>
        {photoOpen && (
          <div className="fx-fade mt-3 space-y-3">
            <PhotoCropper onChange={setImage} disabled={busy} />
            <div className="flex flex-wrap gap-2">
              <button className={btnPrimary} disabled={busy || !image} onClick={() => void run(async () => { await scheduleApi.setPhoto(c.id, image!); setPhotoOpen(false); setImage(null); })}>{busy && <Spinner />}Simpan foto</button>
              {c.photo && (confirm === 'photo' ? (
                <>
                  <button className={btnGhost} disabled={busy} onClick={() => void run(async () => { await scheduleApi.deletePhoto(c.id); setConfirm(null); setPhotoOpen(false); })}>Ya, hapus foto</button>
                  <button className={btnGhost} onClick={() => setConfirm(null)}>Batal</button>
                </>
              ) : <button className={btnGhost} disabled={busy} onClick={() => setConfirm('photo')}>Hapus foto</button>)}
            </div>
          </div>
        )}
      </div>

      <div className="space-y-3 border-t border-slate-100 pt-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div><p className="text-sm font-bold text-[#001E36]">Status akun</p><p className="text-[11px] text-slate-400">{inactive ? 'Nonaktif: kasir tidak bisa login.' : 'Nonaktifkan bila kasir berhenti bekerja.'}</p></div>
          {inactive ? (
            <button className={btnGhost} disabled={busy} onClick={() => void run(async () => { await settingsApi.updateCashier(c.id, { accountStatus: 'ACTIVE' }); })}>Aktifkan akun</button>
          ) : confirm === 'status' ? (
            <div className="flex gap-2">
              <button className={btnPrimary} disabled={busy} onClick={() => void run(async () => { await settingsApi.updateCashier(c.id, { accountStatus: 'INACTIVE' }); setConfirm(null); })}>Ya, nonaktifkan</button>
              <button className={btnGhost} onClick={() => setConfirm(null)}>Batal</button>
            </div>
          ) : <button className={btnGhost} disabled={busy} onClick={() => setConfirm('status')}>Nonaktifkan akun</button>}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div><p className="text-sm font-bold text-[#001E36]">Reset password</p><p className="text-[11px] text-slate-400">Membuat password sementara baru; kasir wajib menggantinya saat login.</p>
            {c.resetRequestedAt && <p className="mt-1 text-[11px] font-semibold text-amber-700">Kasir meminta reset password pada {new Date(c.resetRequestedAt).toLocaleString('id-ID', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Jakarta' })} WIB.</p>}</div>
          {confirm === 'reset' ? (
            <div className="flex gap-2">
              <button className={btnAccent} disabled={busy} onClick={() => void run(async () => { setNotice(await settingsApi.resetPassword(c.id)); setConfirm(null); })}>Ya, reset password</button>
              <button className={btnGhost} onClick={() => setConfirm(null)}>Batal</button>
            </div>
          ) : <button className={btnGhost} disabled={busy} onClick={() => setConfirm('reset')}>Reset password</button>}
        </div>
        {notice && <TempPassword result={notice} onClose={() => setNotice(null)} />}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-rose-100 pt-4">
        <div><p className="text-sm font-bold text-rose-700">Hapus akun</p><p className="text-[11px] text-slate-400">Permanen. Hanya untuk akun yang belum pernah dipakai (salah buat).</p></div>
        <button className="rounded-xl border border-rose-300 px-3 py-1.5 text-xs font-semibold text-rose-700 transition duration-150 hover:bg-rose-50 active:scale-[0.97] disabled:opacity-60 motion-reduce:transition-none" disabled={busy} onClick={() => setDeleting(true)}>Hapus akun</button>
      </div>
      <ErrorNote text={error} />
      {deleting && <DeleteCashierDialog id={c.id} fullName={c.fullName} username={c.username} onClose={() => setDeleting(false)} onDeleted={() => { setDeleting(false); onDeleted(); }} />}
    </Section>
  );
}

export function CashierDetail({ c, today, onBack, onChanged }: { c: CashierOverview; today: string; onBack: () => void; onChanged: () => void }) {
  const [key, setKey] = useState(0);
  const info = useLoad(() => settingsApi.cashiers(), key);
  const agenda = useLoad(async () => {
    const to = addDays(today, 13);
    const [a, d, sh] = await Promise.all([scheduleApi.schedule(today, to, c.id), scheduleApi.dayOffs(today, to, c.id), scheduleApi.cashierShifts(c.id)]);
    return { assignments: a.assignments, dayOffs: d.dayOffs, shifts: sh.shifts };
  }, key);
  const item = info.data?.find((x) => x.id === c.id);
  const changed = () => { setKey((n) => n + 1); onChanged(); };

  const rows = [
    ...(agenda.data?.assignments ?? []).map((a) => ({ at: a.startAt, date: a.workDate, node: (
      <>
        <span className="text-sm font-bold text-[#001E36]">{dayShort(a.startAt)}</span>
        <span className="text-sm text-slate-600">{a.name} · {hm(a.startAt)}–{hm(a.endAt)}{a.source === 'AD_HOC' && <span className="ml-1 text-[11px] text-slate-400">(dadakan)</span>}</span>
        {a.workDate <= today && <span className={`rounded-full border px-2 py-0.5 text-[11px] font-bold ${STATUS_CLS[a.status]}`}>{STATUS_LABEL[a.status]}</span>}
      </>
    ) })),
    ...(agenda.data?.dayOffs ?? []).map((o) => ({ at: `${o.date}T00:00:00`, date: o.date, node: (
      <>
        <span className="text-sm font-bold text-[#001E36]">{dayShort(`${o.date}T12:00:00+07:00`)}</span>
        <span className="rounded-full border border-amber-300 bg-amber-100 px-2 py-0.5 text-[11px] font-bold text-amber-800">{KIND_LABEL[o.kind]}</span>
        {o.note && <span className="text-xs text-slate-500">{o.note}</span>}
      </>
    ) })),
  ].sort((a, b) => a.date.localeCompare(b.date) || a.at.localeCompare(b.at));

  return (
    <div className="fx-slide space-y-3">
      <button type="button" onClick={onBack} className="inline-flex items-center gap-1.5 rounded-xl px-2 py-1.5 text-sm font-bold text-[#001E36] transition duration-150 hover:bg-white hover:shadow-sm active:scale-95 motion-reduce:transition-none">
        <span aria-hidden>←</span> Kembali ke daftar
      </button>

      {/* HP/tablet: satu kolom berurutan (profil, ringkasan, jadwal, shift, kelola akun). ≥1024: dua kolom bebas tinggi. */}
      <div className="flex flex-col gap-3 lg:grid lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] lg:items-start">
       <div className="contents lg:flex lg:flex-col lg:gap-3">
        <Card className="order-1 lg:order-none">
          <div className="flex items-center gap-4">
            <Avatar name={c.fullName} photo={c.photo} size={72} />
            <div className="min-w-0">
              <h2 className="text-lg font-black tracking-tight text-[#001E36]">{c.fullName}</h2>
              <p className="truncate text-xs text-slate-400">@{c.username}</p>
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                <Badge tone={accountTone[c.accountStatus]}>{accountLabel[c.accountStatus]}</Badge>
                <ResetRequested c={c} />
                {item?.lockedUntil && <Badge tone="amber">Terkunci sementara</Badge>}
                {item?.mustChangePassword && <Badge tone="amber">Belum ganti password</Badge>}
                {item?.hasOpenShift && <Badge tone="green">Shift berjalan</Badge>}
              </div>
            </div>
          </div>
          <dl className="mt-4 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-xs">
            <dt className="text-slate-400">No. HP</dt><dd className="text-slate-700">{c.phone || '—'}</dd>
            <dt className="text-slate-400">Bergabung</dt><dd className="text-slate-700">{dateLong(c.joinedAt)}</dd>
            <dt className="text-slate-400">Terakhir login</dt><dd className="text-slate-700">{info.data ? (item?.lastLoginAt ? new Date(item.lastLoginAt).toLocaleString('id-ID', { timeZone: 'Asia/Jakarta', dateStyle: 'medium', timeStyle: 'short' }) : 'belum pernah') : '…'}</dd>
          </dl>
        </Card>
        <div className="order-5 lg:order-none"><ManageAccount key={c.id} c={c} onChanged={changed} onDeleted={() => { onChanged(); onBack(); }} /></div>
       </div>
       <div className="contents lg:flex lg:flex-col lg:gap-3">
        <div className="order-2 grid grid-cols-2 gap-2 lg:order-none lg:grid-cols-4">
          <Stat label="Hari ini"><TodayBadge c={c} /></Stat>
          <Stat label="Kas di laci">{item ? (item.drawerBalance === null ? '—' : rupiah(item.drawerBalance)) : '…'}</Stat>
          <Stat label="Transaksi">{c.transactionCount.toLocaleString('id-ID')}</Stat>
          <Stat label="Selisih belum ditinjau"><span className={c.pendingReview > 0 ? 'text-rose-600' : ''}>{c.pendingReview}</span></Stat>
        </div>

        <Section title="Jadwal" hint="14 hari ke depan" className="order-3 lg:order-none">
          {!agenda.data ? <p className="text-sm text-slate-400">{agenda.error ?? 'Memuat…'}</p>
            : rows.length === 0 ? <p className="py-3 text-sm text-slate-500">Belum ada jadwal atau libur dalam 14 hari ke depan.</p>
            : <ul className="divide-y divide-slate-100">{rows.map((r, i) => <li key={i} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2 first:pt-0">{r.node}</li>)}</ul>}
        </Section>

        <Section title="Shift terakhir" hint="maksimal 10" className="order-4 lg:order-none">
          {!agenda.data ? <p className="text-sm text-slate-400">{agenda.error ?? 'Memuat…'}</p>
            : agenda.data.shifts.length === 0 ? <p className="py-3 text-sm text-slate-500">Kasir ini belum pernah membuka shift.</p>
            : <ul>{agenda.data.shifts.map((s) => <ShiftRow key={s.id} s={s} />)}</ul>}
        </Section>

       </div>
      </div>
    </div>
  );
}
