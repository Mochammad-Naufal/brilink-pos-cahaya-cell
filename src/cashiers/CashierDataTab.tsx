import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { Avatar } from './Avatar.tsx';
import { PhotoCropper } from './PhotoCropper.tsx';
import { Drawer } from '../schedule/Drawer.tsx';
import { CashierDetail } from './CashierDetail.tsx';
import { accountLabel, accountTone, dateLong, DebtTag, LastShift, nextText, Pending, ResetRequested, TodayBadge } from './shared.tsx';
import { btnAccent, btnGhost, btnPrimary, rowHover, Spinner } from '../schedule/fx.tsx';
import { scheduleApi } from '../schedule/scheduleApi.ts';
import { Badge, Card, ErrorNote, errorText, Field, inputCls, MoneyInput, useLoad } from '../settings/ui.tsx';
import { settingsApi, type CashierWithPassword } from '../settings/settingsApi.ts';

function AddCashierPanel({ onDone }: { onDone: (r: CashierWithPassword, photoFailed: boolean) => void }) {
  const [photo, setPhoto] = useState<string | null>(null);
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
      const created = await settingsApi.createCashier({ fullName: fullName.trim(), username: username.trim().toLowerCase(), phone: phone.trim() || undefined, openingCash: Number(openingCash || 0) });
      let photoFailed = false;
      if (photo) { try { await scheduleApi.setPhoto(created.cashier.id, photo); } catch { photoFailed = true; } }
      onDone(created, photoFailed);
    } catch (err) { setError(errorText(err)); } finally { setBusy(false); }
  }
  return (
    <form className="space-y-4" onSubmit={submit}>
      <p className="text-xs text-slate-600">Laci kas dibuat otomatis untuk kasir ini. Setelah disimpan, password sementara tampil satu kali.</p>
      <Field label="Nama lengkap"><input className={inputCls} value={fullName} onChange={(e) => setFullName(e.target.value)} required /></Field>
      <Field label="Username" hint="Huruf kecil, angka, titik, atau garis bawah (3-32 karakter).">
        <input className={inputCls} value={username} onChange={(e) => setUsername(e.target.value)} autoCapitalize="none" required />
      </Field>
      <Field label="No. HP (opsional)"><input className={inputCls} value={phone} onChange={(e) => setPhone(e.target.value)} inputMode="tel" /></Field>
      <Field label="Kas awal di laci (Rp)" hint="Uang tunai yang disiapkan di laci kasir ini."><MoneyInput value={openingCash} onChange={setOpeningCash} placeholder="0" /></Field>
      <Field label="Foto profil (opsional)"><PhotoCropper onChange={setPhoto} disabled={busy} /></Field>
      <ErrorNote text={error} />
      <button className={`${btnPrimary} w-full`} disabled={busy}>{busy && <Spinner />}{busy ? 'Menyimpan…' : 'Buat akun kasir'}</button>
    </form>
  );
}

function PasswordPanel({ result, photoFailed, onClose }: { result: CashierWithPassword; photoFailed: boolean; onClose: () => void }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-amber-300 bg-amber-50 p-4">
        <p className="font-extrabold text-[#001E36]">Akun {result.cashier.fullName} dibuat</p>
        <p className="mt-1 text-xs text-slate-600">Username: <b>{result.cashier.username}</b>. Password sementara di bawah <b>hanya tampil sekali</b>. Catat dan berikan ke kasir sekarang; kasir wajib menggantinya saat login pertama.</p>
        <code className="mt-3 block select-all break-all rounded-lg border border-amber-200 bg-white px-3 py-2 text-center text-lg font-bold tracking-wider">{result.temporaryPassword}</code>
        <button className={`${btnGhost} mt-3 w-full`} onClick={async () => { await navigator.clipboard?.writeText(result.temporaryPassword).catch(() => undefined); setCopied(true); }}>{copied ? 'Tersalin' : 'Salin password'}</button>
      </div>
      {photoFailed && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">Akun dibuat, tetapi foto gagal diunggah. Atur lewat klik foto kasir di daftar.</p>}
      <button className={`${btnPrimary} w-full`} onClick={onClose}>Sudah saya catat</button>
    </div>
  );
}

export function CashierDataTab({ onChanged, focusId }: { onChanged?: () => void; focusId?: string }) {
  const [stamp, setStamp] = useState(0);
  const [adding, onAddingChange] = useState(false);
  const { data, error } = useLoad(() => scheduleApi.cashiersOverview(), stamp);
  const [created, setCreated] = useState<null | { result: CashierWithPassword; photoFailed: boolean }>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const focused = useRef<string | null>(null);
  const [showInactive, setShowInactive] = useState(false);
  const all = data?.cashiers ?? [];
  const inactiveCount = all.filter((c) => c.accountStatus === 'INACTIVE').length;
  const list = showInactive ? all : all.filter((c) => c.accountStatus !== 'INACTIVE');
  const listAll = all;
  const selected = selectedId ? listAll.find((c) => c.id === selectedId) ?? null : null;
  const refresh = () => { setStamp((n) => n + 1); onChanged?.(); };
  const closeCreated = () => { setCreated(null); refresh(); };

  // Dibuka dari lonceng Owner (permintaan reset password): langsung tampilkan detail kasir tersebut, sekali saja.
  useEffect(() => {
    if (!focusId || focused.current === focusId || !data) return;
    if (data.cashiers.some((c) => c.id === focusId)) { focused.current = focusId; open(focusId); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusId, data]);

  // Detail memakai riwayat browser supaya tombol Back (HP maupun browser) kembali ke daftar.
  const open = (id: string) => { window.history.pushState({ kasirDetail: id }, ''); setSelectedId(id); };
  const back = () => { if ((window.history.state as { kasirDetail?: string } | null)?.kasirDetail) window.history.back(); else setSelectedId(null); };
  useEffect(() => {
    const onPop = (e: PopStateEvent) => setSelectedId((e.state as { kasirDetail?: string } | null)?.kasirDetail ?? null);
    window.addEventListener('popstate', onPop);
    return () => {
      window.removeEventListener('popstate', onPop);
      if ((window.history.state as { kasirDetail?: string } | null)?.kasirDetail) window.history.replaceState(null, '');
    };
  }, []);
  const onKey = (id: string) => (e: KeyboardEvent) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(id); } };

  return (
    <div className="space-y-4">
      <ErrorNote text={error} />
      {selectedId && !data && <p className="text-sm text-slate-500">Memuat…</p>}
      {selectedId && data && !selected && (
        <Card><p className="text-sm text-slate-600">Kasir tidak ditemukan.</p><button className={`${btnGhost} mt-3`} onClick={back}>← Kembali ke daftar</button></Card>
      )}
      {selected && data && <CashierDetail key={selected.id} c={selected} today={data.today} onBack={back} onChanged={refresh} />}

      {!selectedId && (
        <div className="fx-fade space-y-4">
          {data && all.length === 0 && <Card><p className="py-6 text-center text-sm text-slate-500">Belum ada kasir. Klik "Tambah Kasir" untuk membuat akun pertama.</p></Card>}
          {data && all.length > 0 && list.length === 0 && <Card><p className="py-6 text-center text-sm text-slate-500">Semua kasir sedang nonaktif. Centang "Tampilkan nonaktif" untuk melihatnya.</p></Card>}
          {!data && !error && <p className="text-sm text-slate-500">Memuat…</p>}
          <div className="flex items-center justify-between gap-3 px-1">
            <div className="min-w-0 space-y-1.5">
              <p className="text-xs font-semibold text-slate-500">{data ? <>{all.length} kasir · {all.filter((c) => c.accountStatus === 'ACTIVE').length} aktif.{list.length > 0 && ' Klik kasir untuk melihat detail.'}</> : ''}</p>
              {inactiveCount > 0 && (
                <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-semibold text-slate-600">
                  <input type="checkbox" checked={showInactive} onChange={(e) => setShowInactive(e.target.checked)} className="h-4 w-4 rounded border-slate-300 accent-[#001E36]" />
                  Tampilkan nonaktif ({inactiveCount})
                </label>
              )}
            </div>
            <button type="button" className={`${btnAccent} shrink-0`} onClick={() => onAddingChange(true)}>+ Tambah Kasir</button>
          </div>
          {list.length > 0 && (
            <>

              {/* Lebar ≥1024: tabel. Di bawahnya: kartu per kasir (HP dan tablet kecil). */}
              <Card className="hidden !p-0 overflow-x-auto lg:block">
                <table className="w-full min-w-[960px] text-sm">
                  <thead><tr className="text-left text-[11px] uppercase tracking-wider text-slate-400">
                    <th className="px-4 py-3">Kasir</th><th className="px-2 py-3">Status</th><th className="px-2 py-3">Hari ini</th><th className="px-2 py-3">Jadwal berikutnya</th>
                    <th className="px-2 py-3">Shift terakhir</th><th className="px-2 py-3 text-center">Selisih belum ditinjau</th><th className="px-2 py-3 text-right">Transaksi</th><th className="px-4 py-3">Bergabung</th>
                  </tr></thead>
                  <tbody>
                    {list.map((c) => (
                      <tr key={c.id} role="button" tabIndex={0} aria-label={`Lihat detail ${c.fullName}`} onClick={() => open(c.id)} onKeyDown={onKey(c.id)}
                        className={`cursor-pointer border-t border-slate-100 ${rowHover} focus-visible:bg-slate-50 focus-visible:outline-none ${c.accountStatus === 'INACTIVE' ? 'opacity-60' : ''}`}>
                        <td className="px-4 py-2.5">
                          <div className="flex items-center gap-3">
                            <Avatar name={c.fullName} photo={c.photo} size={36} />
                            <p className="font-bold text-[#001E36]">{c.fullName}<span className="block text-[11px] font-normal text-slate-400">@{c.username}</span></p>
                          </div>
                        </td>
                        <td className="px-2 py-2.5"><div className="flex flex-col items-start gap-1"><Badge tone={accountTone[c.accountStatus]}>{accountLabel[c.accountStatus]}</Badge><ResetRequested c={c} /></div></td>
                        <td className="px-2 py-2.5"><TodayBadge c={c} /></td>
                        <td className="px-2 py-2.5 text-xs text-slate-600">{nextText(c)}</td>
                        <td className="px-2 py-2.5 text-xs text-slate-600"><LastShift c={c} /></td>
                        <td className="px-2 py-2.5 text-center"><Pending n={c.pendingReview} /><DebtTag n={c.debtRemaining} /></td>
                        <td className="px-2 py-2.5 text-right tabular-nums">{c.transactionCount.toLocaleString('id-ID')}</td>
                        <td className="px-4 py-2.5 text-xs text-slate-600 whitespace-nowrap">{dateLong(c.joinedAt)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </Card>

              <div className="grid gap-3 sm:grid-cols-2 lg:hidden">
                {list.map((c) => (
                  <div key={c.id} role="button" tabIndex={0} aria-label={`Lihat detail ${c.fullName}`} onClick={() => open(c.id)} onKeyDown={onKey(c.id)} className="cursor-pointer rounded-2xl focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#001E36]">
                    <Card className={`h-full space-y-2 transition duration-150 hover:shadow-md active:scale-[0.99] motion-reduce:transition-none ${c.accountStatus === 'INACTIVE' ? 'opacity-60' : ''}`}>
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex min-w-0 items-center gap-3">
                          <Avatar name={c.fullName} photo={c.photo} size={48} />
                          <p className="min-w-0 font-bold text-[#001E36]">{c.fullName}<span className="block truncate text-[11px] font-normal text-slate-400">@{c.username}</span></p>
                        </div>
                        <div className="flex flex-col items-end gap-1"><Badge tone={accountTone[c.accountStatus]}>{accountLabel[c.accountStatus]}</Badge><ResetRequested c={c} /><TodayBadge c={c} /></div>
                      </div>
                      <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-xs">
                        <dt className="text-slate-400">Berikutnya</dt><dd className="text-slate-700">{nextText(c)}</dd>
                        <dt className="text-slate-400">Shift terakhir</dt><dd className="text-slate-700"><LastShift c={c} /></dd>
                        <dt className="text-slate-400">Selisih</dt><dd className="flex flex-wrap gap-1"><Pending n={c.pendingReview} /><DebtTag n={c.debtRemaining} /></dd>
                        <dt className="text-slate-400">Transaksi</dt><dd className="tabular-nums text-slate-700">{c.transactionCount.toLocaleString('id-ID')}</dd>
                        <dt className="text-slate-400">Bergabung</dt><dd className="text-slate-700">{dateLong(c.joinedAt)}</dd>
                      </dl>
                    </Card>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>
      )}

      {adding && <Drawer title="Tambah kasir" onClose={() => onAddingChange(false)}><AddCashierPanel onDone={(result, photoFailed) => { onAddingChange(false); setCreated({ result, photoFailed }); refresh(); }} /></Drawer>}
      {created && <Drawer title="Password sementara" onClose={closeCreated}><PasswordPanel result={created.result} photoFailed={created.photoFailed} onClose={closeCreated} /></Drawer>}
    </div>
  );
}
