import { useState, type FormEvent } from 'react';
import { Drawer } from '../schedule/Drawer.tsx';
import { btnAccent, btnGhost, btnPrimary, rowHover, Spinner } from '../schedule/fx.tsx';
import { hm, KIND_LABEL, scheduleApi, STATUS_CLS, type CashierOverview } from '../schedule/scheduleApi.ts';
import { Badge, Card, ErrorNote, errorText, Field, inputCls, MoneyInput, useLoad } from '../settings/ui.tsx';
import { settingsApi, type CashierWithPassword } from '../settings/settingsApi.ts';

const dayShort = (iso: string) => new Date(iso).toLocaleDateString('id-ID', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'Asia/Jakarta' });
const dateLong = (iso: string) => new Date(iso).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Jakarta' });
const rank: Record<CashierOverview['accountStatus'], 'green' | 'slate' | 'amber'> = { ACTIVE: 'green', INACTIVE: 'slate', LOCKED: 'amber' };
const accountLabel = { ACTIVE: 'Aktif', INACTIVE: 'Nonaktif', LOCKED: 'Terkunci' } as const;
const TODAY_LABEL = { PRESENT: 'Hadir', LATE: 'Telat', WAITING: 'Menunggu absen', UPCOMING: 'Belum mulai', ABSENT: 'Tidak hadir' } as const;

function TodayBadge({ c }: { c: CashierOverview }) {
  const cls = 'inline-block whitespace-nowrap rounded-full border px-2 py-0.5 text-[11px] font-bold';
  if (c.todayStatus === 'DAY_OFF') return <span className={`${cls} border-amber-300 bg-amber-100 text-amber-800`}>{c.todayDayOff ? KIND_LABEL[c.todayDayOff] : 'Libur'}</span>;
  if (c.todayStatus === 'NO_SCHEDULE') return <span className={`${cls} border-slate-200 bg-slate-50 text-slate-500`}>Tidak ada jadwal</span>;
  return <span className={`${cls} ${STATUS_CLS[c.todayStatus]}`}>{TODAY_LABEL[c.todayStatus]}</span>;
}
const nextText = (c: CashierOverview) => (c.next ? `${c.next.name} · ${dayShort(c.next.startAt)} ${hm(c.next.startAt)}–${hm(c.next.endAt)}` : '—');
function LastShift({ c }: { c: CashierOverview }) {
  const l = c.lastShift;
  if (!l) return <>—</>;
  if (l.status === 'OPEN') return <>Berjalan sejak {hm(l.openedAt)}</>;
  return <>{dayShort(l.openedAt)}{l.closeType === 'AUTO' && <> <Badge tone="amber">tutup otomatis</Badge></>}</>;
}
const Pending = ({ n }: { n: number }) => (n > 0 ? <span className="inline-block rounded-full bg-rose-100 px-2 py-0.5 text-[11px] font-bold text-rose-700">{n}</span> : <span className="text-slate-400">—</span>);

function AddCashierPanel({ onDone }: { onDone: (r: CashierWithPassword) => void }) {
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
      onDone(await settingsApi.createCashier({ fullName: fullName.trim(), username: username.trim().toLowerCase(), phone: phone.trim() || undefined, openingCash: Number(openingCash || 0) }));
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
      <ErrorNote text={error} />
      <button className={`${btnPrimary} w-full`} disabled={busy}>{busy && <Spinner />}{busy ? 'Menyimpan…' : 'Buat akun kasir'}</button>
    </form>
  );
}

function PasswordPanel({ result, onClose }: { result: CashierWithPassword; onClose: () => void }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-amber-300 bg-amber-50 p-4">
        <p className="font-extrabold text-[#001E36]">Akun {result.cashier.fullName} dibuat</p>
        <p className="mt-1 text-xs text-slate-600">Username: <b>{result.cashier.username}</b>. Password sementara di bawah <b>hanya tampil sekali</b>. Catat dan berikan ke kasir sekarang; kasir wajib menggantinya saat login pertama.</p>
        <code className="mt-3 block select-all break-all rounded-lg border border-amber-200 bg-white px-3 py-2 text-center text-lg font-bold tracking-wider">{result.temporaryPassword}</code>
        <button className={`${btnGhost} mt-3 w-full`} onClick={async () => { await navigator.clipboard?.writeText(result.temporaryPassword).catch(() => undefined); setCopied(true); }}>{copied ? 'Tersalin' : 'Salin password'}</button>
      </div>
      <button className={`${btnPrimary} w-full`} onClick={onClose}>Sudah saya catat</button>
    </div>
  );
}

export function CashierDataTab() {
  const [stamp, setStamp] = useState(0);
  const { data, error } = useLoad(() => scheduleApi.cashiersOverview(), stamp);
  const [panel, setPanel] = useState<null | 'add' | CashierWithPassword>(null);
  const list = data?.cashiers ?? [];
  const closePanel = () => { setPanel(null); setStamp((n) => n + 1); };

  return (
    <div className="fx-fade space-y-4">
      <Card className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-slate-600">{data ? `${list.length} kasir` : 'Memuat…'}. Ubah status akun atau reset password lewat menu Pengaturan.</p>
        <button className={btnAccent} onClick={() => setPanel('add')}>+ Tambah Kasir</button>
      </Card>
      <ErrorNote text={error} />
      {data && list.length === 0 && <Card><p className="py-6 text-center text-sm text-slate-500">Belum ada kasir. Klik "Tambah Kasir" untuk membuat akun pertama.</p></Card>}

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
                  <tr key={c.id} className={`border-t border-slate-100 ${rowHover} ${c.accountStatus === 'INACTIVE' ? 'opacity-60' : ''}`}>
                    <td className="px-4 py-2.5 font-bold text-[#001E36]">{c.fullName}<span className="block text-[11px] font-normal text-slate-400">@{c.username}</span></td>
                    <td className="px-2 py-2.5"><Badge tone={rank[c.accountStatus]}>{accountLabel[c.accountStatus]}</Badge></td>
                    <td className="px-2 py-2.5"><TodayBadge c={c} /></td>
                    <td className="px-2 py-2.5 text-xs text-slate-600">{nextText(c)}</td>
                    <td className="px-2 py-2.5 text-xs text-slate-600"><LastShift c={c} /></td>
                    <td className="px-2 py-2.5 text-center"><Pending n={c.pendingReview} /></td>
                    <td className="px-2 py-2.5 text-right tabular-nums">{c.transactionCount.toLocaleString('id-ID')}</td>
                    <td className="px-4 py-2.5 text-xs text-slate-600 whitespace-nowrap">{dateLong(c.joinedAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>

          <div className="grid gap-3 sm:grid-cols-2 lg:hidden">
            {list.map((c) => (
              <Card key={c.id} className={`space-y-2 transition duration-150 hover:shadow-md motion-reduce:transition-none ${c.accountStatus === 'INACTIVE' ? 'opacity-60' : ''}`}>
                <div className="flex items-start justify-between gap-2">
                  <p className="font-bold text-[#001E36]">{c.fullName}<span className="block text-[11px] font-normal text-slate-400">@{c.username}</span></p>
                  <div className="flex flex-col items-end gap-1"><Badge tone={rank[c.accountStatus]}>{accountLabel[c.accountStatus]}</Badge><TodayBadge c={c} /></div>
                </div>
                <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-xs">
                  <dt className="text-slate-400">Berikutnya</dt><dd className="text-slate-700">{nextText(c)}</dd>
                  <dt className="text-slate-400">Shift terakhir</dt><dd className="text-slate-700"><LastShift c={c} /></dd>
                  <dt className="text-slate-400">Selisih</dt><dd><Pending n={c.pendingReview} /></dd>
                  <dt className="text-slate-400">Transaksi</dt><dd className="tabular-nums text-slate-700">{c.transactionCount.toLocaleString('id-ID')}</dd>
                  <dt className="text-slate-400">Bergabung</dt><dd className="text-slate-700">{dateLong(c.joinedAt)}</dd>
                </dl>
              </Card>
            ))}
          </div>
        </>
      )}

      {panel === 'add' && <Drawer title="Tambah kasir" onClose={() => setPanel(null)}><AddCashierPanel onDone={(r) => setPanel(r)} /></Drawer>}
      {panel && panel !== 'add' && <Drawer title="Password sementara" onClose={closePanel}><PasswordPanel result={panel} onClose={closePanel} /></Drawer>}
    </div>
  );
}
