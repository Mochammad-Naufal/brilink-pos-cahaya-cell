import { useCallback, useEffect, useState } from 'react';
import { ApiError } from '../auth/api.ts';
import { Badge, Card, ErrorNote, btnPrimary, errorText, rupiah, useLoad } from '../settings/ui.tsx';
import { CloseShift } from './CloseShift.tsx';
import { TransactionForm } from './TransactionForm.tsx';
import { hm, STATUS_CLS, STATUS_LABEL } from '../schedule/scheduleApi.ts';
import { longDate } from '../utils/dates.ts';
import { cashierApi, type TransactionView } from './cashierApi.ts';
import { BrandMark } from '../auth/BrandMark.tsx';
import { BottomSheet } from './BottomSheet.tsx';
import { CashierNav, type Tab } from './CashierNav.tsx';
import { ProfileMenu } from './ProfileMenu.tsx';
import { ServicePicker } from './ServicePicker.tsx';
import { SummaryCards } from './SummaryCards.tsx';
import { useMedia } from './useMedia.ts';

const WARNINGS: Record<string, string> = {
  CASH_BALANCE_NEGATIVE: 'Saldo kas yang dipakai menjadi minus. Transaksi tetap tercatat; periksa uang fisiknya.',
};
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

/** Daftar jadwal mendatang kasir. */
function ScheduleView() {
  const sched = useLoad(() => cashierApi.schedule());
  const s = sched.data;
  if (sched.error) return <ErrorNote text={sched.error} />;
  if (!s) return <p className="text-sm text-slate-500">Memuat jadwal…</p>;
  if (s.upcoming.length === 0) return <Card><p className="text-sm text-slate-600">Belum ada jadwal. Hubungi Owner untuk jadwal shift Anda.</p></Card>;
  return (
    <Card className="!p-0 divide-y divide-slate-100">
      {s.upcoming.map((a) => (
        <div key={a.id} className="flex items-center justify-between gap-3 px-4 py-3 text-sm">
          <div>
            <p className="font-semibold text-[#001E36]">{a.name}{a.source === 'AD_HOC' ? ' ⚡' : ''}</p>
            <p className="text-xs text-slate-500">{longDate(jakartaDay(a.startAt))} · {hm(a.startAt)}–{hm(a.endAt)} WIB</p>
          </div>
          <span className={`rounded-full border px-2 py-0.5 text-[11px] font-bold ${STATUS_CLS[a.status]}`}>{STATUS_LABEL[a.status]}</span>
        </div>
      ))}
    </Card>
  );
}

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
    </>
  );
}

export function CashierApp() {
  const state = useLoad(() => cashierApi.shift());
  const [tab, setTab] = useState<Tab>('catat');
  const [stamp, setStamp] = useState(0);
  const opts = useLoad(() => cashierApi.options(), stamp);
  const [picked, setPicked] = useState<string | null>(null);
  const [sheet, setSheet] = useState(false);
  const [saved, setSaved] = useState<{ tx: TransactionView; warnings: string[] } | null>(null);
  const wide = useMedia('(min-width: 1024px)');
  const s = state.data;
  const services = opts.data?.services ?? [];
  const selected = picked ?? (wide ? services[0]?.id ?? null : null);
  const service = services.find((x) => x.id === selected);

  const refresh = () => { setStamp((n) => n + 1); void state.reload(); };
  const closeSheet = useCallback(() => setSheet(false), []);
  useEffect(() => {
    if (!saved) return;
    const t = setTimeout(() => setSaved(null), 8000);
    return () => clearTimeout(t);
  }, [saved]);

  const onSaved = (tx: TransactionView, warnings: string[]) => { setSaved({ tx, warnings }); setSheet(false); refresh(); };
  const form = service && opts.data ? <TransactionForm key={service.id} options={opts.data} serviceId={service.id} onSaved={onSaved} /> : null;
  const showPill = tab === 'catat' && !!s?.shift && !wide && !!service && !sheet;

  return (
    <div className="min-h-full bg-slate-50 pb-36">
      <header className="sticky top-0 z-20 border-b border-slate-200 bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-2.5">
          <div className="flex min-w-0 items-center gap-2.5">
            <BrandMark size={36} />
            <div className="min-w-0"><p className="truncate text-sm font-extrabold text-[#001E36]">Cahaya Cell</p><p className="text-xs text-slate-500">Kasir</p></div>
          </div>
          <ProfileMenu photo={s?.photo ?? null} />
        </div>
      </header>

      <main className="mx-auto w-full max-w-6xl space-y-4 px-4 py-4">
        <ErrorNote text={state.error} />
        {!s && !state.error && <p className="text-sm text-slate-500">Memuat…</p>}

        {s && tab === 'catat' && (
          <>
            <div className="mx-auto max-w-3xl lg:max-w-none"><SummaryCards state={s} /></div>
            {saved && (
              <div role="status" className="fx-fade mx-auto flex max-w-3xl items-start justify-between gap-3 rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800 lg:max-w-none">
                <div>
                  <p className="font-bold">Tersimpan: {saved.tx.code}</p>
                  <p>{saved.tx.serviceName} · {rupiah(saved.tx.principalAmount)} · fee {rupiah(saved.tx.actualFee)}</p>
                  {saved.warnings.map((w) => <p key={w} className="mt-1 text-amber-700">{WARNINGS[w] ?? w}</p>)}
                </div>
                <button onClick={() => setSaved(null)} aria-label="Tutup pemberitahuan" className="rounded-full p-1 text-emerald-700 hover:bg-emerald-100">✕</button>
              </div>
            )}
            {!s.shift && <div className="mx-auto max-w-3xl space-y-3"><StartShift balance={s.drawer.balance} recentAutoClose={!!s.recentAutoClose} onOpened={state.reload} /></div>}
            {s.shift && (
              <>
                {s.shift.assignment && (
                  <p className="mx-auto max-w-3xl px-1 text-[11px] text-slate-500 lg:max-w-none">
                    {s.shift.assignment.name} · jadwal berakhir {hm(s.shift.assignment.endAt)}. Tutup shift setelah selesai; bila belum ditutup sampai {hm(s.shift.assignment.autoCloseAt)}, sistem menutupnya otomatis dan Owner diberi tanda.
                  </p>
                )}
                {opts.error && <ErrorNote text={opts.error} />}
                {!opts.data && !opts.error && <p className="text-sm text-slate-500">Memuat layanan…</p>}
                {opts.data && services.length === 0 && <Card><p className="text-sm text-slate-600">Belum ada layanan aktif. Minta Owner menyiapkannya di Pengaturan.</p></Card>}
                {opts.data && services.length > 0 && (
                  <div className="mx-auto max-w-3xl lg:grid lg:max-w-none lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:items-start lg:gap-5">
                    <section aria-label="Layanan" className="space-y-2">
                      <h2 className="px-1 text-sm font-extrabold text-[#001E36]">Pilih layanan</h2>
                      <ServicePicker services={services} selected={selected} onPick={(id) => { setPicked(id); if (!wide) setSheet(true); }} />
                    </section>
                    {wide && <section aria-label="Form transaksi" className="sticky top-20">{form}</section>}
                  </div>
                )}
              </>
            )}
          </>
        )}

        {s && tab === 'riwayat' && <div className="mx-auto max-w-3xl"><History refreshKey={stamp} /></div>}
        {s && tab === 'jadwal' && <div className="mx-auto max-w-3xl"><ScheduleView /></div>}
        {s && tab === 'tutup' && (
          <div className="mx-auto max-w-3xl">
            {s.shift
              ? <CloseShift onClosed={() => { setTab('catat'); refresh(); }} />
              : <Card><p className="text-sm text-slate-600">Belum ada shift yang terbuka. Buka shift lewat menu Transaksi.</p></Card>}
          </div>
        )}
      </main>

      {showPill && service && (
        <div className="pointer-events-none fixed inset-x-0 bottom-[5.5rem] z-30 flex justify-center px-4">
          <button onClick={() => setSheet(true)} className="pill-in pointer-events-auto flex items-center gap-2 rounded-full bg-[#FF6600] px-5 py-3 text-sm font-extrabold text-white shadow-[0_8px_24px_rgba(255,102,0,0.4)] active:bg-[#E55C00]">
            Catat {service.name}
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M9 6l6 6-6 6" /></svg>
          </button>
        </div>
      )}
      {sheet && !wide && service && <BottomSheet title={`Catat ${service.name}`} onClose={closeSheet}>{form}</BottomSheet>}

      <CashierNav tab={tab} onChange={setTab} />
    </div>
  );
}
