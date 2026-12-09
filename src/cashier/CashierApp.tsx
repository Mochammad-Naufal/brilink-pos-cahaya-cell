import { useEffect, useState } from 'react';
import { useAuth } from '../auth/AuthContext.tsx';
import { ApiError } from '../auth/api.ts';
import { Badge, Card, ErrorNote, btnGhost, btnPrimary, errorText, rupiah, useLoad } from '../settings/ui.tsx';
import { CloseShift } from './CloseShift.tsx';
import { TransactionForm } from './TransactionForm.tsx';
import { hm, STATUS_CLS, STATUS_LABEL } from '../schedule/scheduleApi.ts';
import { longDate } from '../utils/dates.ts';
import { cashierApi } from './cashierApi.ts';

type Tab = 'catat' | 'riwayat' | 'tutup';
const TABS: { id: Tab; label: string }[] = [{ id: 'catat', label: 'Catat' }, { id: 'riwayat', label: 'Transaksi Saya' }, { id: 'tutup', label: 'Tutup Shift' }];
const fmtTime = (iso: string) => new Date(iso).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Jakarta' });

function History({ refreshKey }: { refreshKey: number }) {
  const { data, error } = useLoad(() => cashierApi.mine(), refreshKey);
  if (error) return <ErrorNote text={error} />;
  if (!data) return <p className="text-sm text-slate-500">Memuat…</p>;
  if (data.length === 0) return <Card><p className="text-sm text-slate-500">Belum ada transaksi.</p></Card>;
  return (
    <Card className="!p-0 divide-y divide-slate-100">
      {data.map((t) => (
        <div key={t.id} className="flex items-start justify-between gap-3 px-4 py-3 text-sm">
          <div>
            <p className="font-semibold text-[#001E36]">{t.serviceName} · {rupiah(t.principalAmount)}</p>
            <p className="text-xs text-slate-500">{t.principalAccountName}{t.customerName ? ` · ${t.customerName}` : ''}</p>
            <p className="text-[11px] text-slate-400">{t.code} · {fmtTime(t.occurredAt)}</p>
          </div>
          <div className="text-right text-xs text-slate-500">fee<br /><b className="text-sm text-slate-700">{rupiah(t.actualFee)}</b>{t.isSpecialFee && <div><Badge tone="amber">khusus</Badge></div>}</div>
        </div>
      ))}
    </Card>
  );
}

const jakartaDay = (iso: string) => new Date(iso).toLocaleDateString('en-CA', { timeZone: 'Asia/Jakarta' });

/** Absen + buka shift: hanya aktif pada jadwal kasir (mulai 30 menit sebelum jam mulai). */
function StartShift({ balance, recentAutoClose, onOpened }: { balance: number; recentAutoClose: boolean; onOpened: () => Promise<void> }) {
  const sched = useLoad(() => cashierApi.schedule());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Muat ulang tiap 30 detik agar tombol aktif sendiri saat jendela absen terbuka.
  useEffect(() => {
    const t = setInterval(() => void sched.reload(), 30_000);
    return () => clearInterval(t);
  }, [sched.reload]);
  const s = sched.data;

  async function open() {
    setBusy(true); setError(null);
    try { await cashierApi.openShift(); await onOpened(); } catch (e) { setError(e instanceof ApiError ? e.message : errorText(e)); void sched.reload(); } finally { setBusy(false); }
  }

  return (
    <>
      {recentAutoClose && (
        <p role="status" className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          Shift Anda sebelumnya <b>ditutup otomatis oleh sistem</b> karena tidak ditutup setelah jadwalnya berakhir. Kas laci tercatat menurut sistem dan Owner akan meninjaunya.
        </p>
      )}
      <Card className="space-y-3">
        <h1 className="text-base font-extrabold text-[#001E36]">Absen &amp; Buka Shift</h1>
        <ErrorNote text={sched.error} />
        {!s && !sched.error && <p className="text-sm text-slate-500">Memuat jadwal…</p>}
        {s?.canOpen && s.assignment && (
          <>
            <p className="text-sm text-slate-600">
              Jadwal Anda sekarang: <b>{s.assignment.name}</b>, {hm(s.assignment.startAt)}–{hm(s.assignment.endAt)} WIB.
              {s.assignment.lateMinutes > 0 && <span className="text-amber-700"> Anda terlambat {s.assignment.lateMinutes} menit; keterlambatan dicatat.</span>}
            </p>
            <p className="text-xs text-slate-500">Kas awal dihitung dari saldo laci saat ini:</p>
            <p className="text-2xl font-extrabold text-[#001E36]">{rupiah(balance)}</p>
          </>
        )}
        {s && !s.canOpen && (
          <p role="status" className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-700">{s.reason?.message}</p>
        )}
        <ErrorNote text={error} />
        <button className={`${btnPrimary} w-full py-3`} disabled={busy || !s?.canOpen} onClick={() => void open()}>
          {busy ? 'Memproses…' : s?.canOpen ? 'Absen & Buka Shift' : 'Belum bisa absen'}
        </button>
      </Card>
      {s && s.upcoming.length > 0 && (
        <Card className="!p-0 divide-y divide-slate-100">
          <p className="px-4 py-3 text-xs font-extrabold uppercase tracking-wider text-slate-400">Jadwal Anda</p>
          {s.upcoming.slice(0, 6).map((a) => (
            <div key={a.id} className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm">
              <div>
                <p className="font-semibold text-[#001E36]">{a.name}{a.source === 'AD_HOC' ? ' ⚡' : ''}</p>
                <p className="text-xs text-slate-500">{longDate(jakartaDay(a.startAt))} · {hm(a.startAt)}–{hm(a.endAt)}</p>
              </div>
              <span className={`rounded-full border px-2 py-0.5 text-[11px] font-bold ${STATUS_CLS[a.status]}`}>{STATUS_LABEL[a.status]}</span>
            </div>
          ))}
        </Card>
      )}
    </>
  );
}

export function CashierApp() {
  const { user, signOut } = useAuth();
  const state = useLoad(() => cashierApi.shift());
  const [tab, setTab] = useState<Tab>('catat');
  const [stamp, setStamp] = useState(0);
  const opts = useLoad(() => cashierApi.options(), stamp);
  const s = state.data;

  const refresh = () => { setStamp((n) => n + 1); void state.reload(); };

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="sticky top-0 z-10 flex items-center justify-between border-b border-slate-200 bg-white px-4 py-3">
        <div><p className="text-sm font-extrabold text-[#001E36]">Cahaya Cell</p><p className="text-xs text-slate-500">{user?.fullName}</p></div>
        <button className={btnGhost} onClick={() => void signOut()}>Keluar</button>
      </header>
      <main className="mx-auto max-w-md space-y-3 p-4">
        <ErrorNote text={state.error} />
        {!s && !state.error && <p className="text-sm text-slate-500">Memuat…</p>}
        {s && !s.shift && <StartShift balance={s.drawer.balance} recentAutoClose={!!s.recentAutoClose} onOpened={state.reload} />}
        {s?.shift && (
          <>
            <Card className="grid grid-cols-3 gap-2 text-center">
              <div><p className="text-[11px] text-slate-500">Laci</p><p className="text-sm font-bold text-[#001E36]">{rupiah(s.drawer.balance)}</p></div>
              <div><p className="text-[11px] text-slate-500">Transaksi</p><p className="text-sm font-bold text-[#001E36]">{s.summary?.transactionCount ?? 0}</p></div>
              <div><p className="text-[11px] text-slate-500">Total fee</p><p className="text-sm font-bold text-[#001E36]">{rupiah(s.summary?.totalFee ?? 0)}</p></div>
            </Card>
            {s.shift.assignment && (
              <p className="px-1 text-[11px] text-slate-500">
                {s.shift.assignment.name} · jadwal berakhir {hm(s.shift.assignment.endAt)}. Tutup shift setelah selesai; bila belum ditutup sampai {hm(s.shift.assignment.autoCloseAt)}, sistem menutupnya otomatis dan Owner diberi tanda.
              </p>
            )}
            <nav className="grid grid-cols-3 gap-1 rounded-xl bg-slate-200 p-1">
              {TABS.map((t) => (
                <button key={t.id} onClick={() => setTab(t.id)} className={`rounded-lg py-2 text-xs font-bold ${tab === t.id ? 'bg-white text-[#001E36] shadow-sm' : 'text-slate-600'}`}>{t.label}</button>
              ))}
            </nav>
            {tab === 'catat' && (opts.error ? <ErrorNote text={opts.error} /> : opts.data ? <TransactionForm options={opts.data} onSaved={refresh} /> : <p className="text-sm text-slate-500">Memuat…</p>)}
            {tab === 'riwayat' && <History refreshKey={stamp} />}
            {tab === 'tutup' && <CloseShift onClosed={() => { setTab('catat'); refresh(); }} />}
          </>
        )}
      </main>
    </div>
  );
}
