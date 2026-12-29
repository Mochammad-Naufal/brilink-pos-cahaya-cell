import { useCallback, useEffect, useState } from 'react';
import { Card, ErrorNote, rupiah, useLoad } from '../settings/ui.tsx';
import { ScheduleTab } from './ScheduleTab.tsx';
import { HistoryView } from './HistoryView.tsx';
import { CloseShift } from './CloseShift.tsx';
import { TransactionForm } from './TransactionForm.tsx';
import { hm } from '../schedule/scheduleApi.ts';
import { cashierApi, type TransactionView } from './cashierApi.ts';
import { BrandMark } from '../auth/BrandMark.tsx';
import { BottomSheet } from './BottomSheet.tsx';
import { CashierNav, type Tab } from './CashierNav.tsx';
import { ProfileMenu } from './ProfileMenu.tsx';
import { ReconcileCard } from './ReconcileCard.tsx';
import { RecountCard } from './RecountCard.tsx';
import { ServicePicker } from './ServicePicker.tsx';
import { DebtNotice, MyVariances } from './MyVariances.tsx';
import { SalaryNotice, SalarySheet } from './SalarySheet.tsx';
import { OpenShift } from './OpenShift.tsx';
import { SummaryCards } from './SummaryCards.tsx';
import { useMedia } from './useMedia.ts';
import { useRoute } from '../nav/history.ts';

const WARNINGS: Record<string, string> = {
  CASH_BALANCE_NEGATIVE: 'Saldo kas yang dipakai menjadi minus. Transaksi tetap tercatat; periksa uang fisiknya.',
};

const TAB_PATH: Record<Tab, string> = { catat: '/', riwayat: '/riwayat', jadwal: '/jadwal', tutup: '/tutup-shift' };

export function CashierApp() {
  const state = useLoad(() => cashierApi.shift());
  const [tab, setTab] = useRoute<Tab>(TAB_PATH, 'catat');
  const [stamp, setStamp] = useState(0);
  const opts = useLoad(() => cashierApi.options(), stamp);
  const flow = useLoad(() => cashierApi.accountsFlow(), stamp * 2 + (state.data?.shift ? 1 : 0));
  const [flowPick, setFlowPick] = useState<string | null>(() => { try { return sessionStorage.getItem('kasir.rekening'); } catch { return null; } });
  const pickFlowAccount = useCallback((id: string) => {
    setFlowPick(id);
    try { sessionStorage.setItem('kasir.rekening', id); } catch { /* penyimpanan boleh gagal; pilihan tetap berlaku selama halaman terbuka */ }
  }, []);
  const [picked, setPicked] = useState<string | null>(null);
  const [sheet, setSheet] = useState(false);
  const [salary, setSalary] = useState(false);
  const [salarySeen, setSalarySeen] = useState(0);
  const [saved, setSaved] = useState<{ tx: TransactionView; warnings: string[] } | null>(null);
  const wide = useMedia('(min-width: 1024px)');
  const s = state.data;
  const services = opts.data?.services ?? [];
  const selected = picked ?? (wide ? services[0]?.id ?? null : null);
  const service = services.find((x) => x.id === selected);

  const refresh = () => { setStamp((n) => n + 1); void state.reload(); };
  const closeSheet = useCallback(() => setSheet(false), []);
  const closeSalary = useCallback(() => setSalary(false), []);
  useEffect(() => {
    if (!saved) return;
    const t = setTimeout(() => setSaved(null), 8000);
    return () => clearTimeout(t);
  }, [saved]);

  const onSaved = (tx: TransactionView, warnings: string[]) => { setSaved({ tx, warnings }); setSheet(false); refresh(); };
  const form = service && opts.data ? <TransactionForm key={service.id} options={opts.data} serviceId={service.id} onSaved={onSaved} onAccountPick={pickFlowAccount} /> : null;
  const showPill = tab === 'catat' && !!s?.shift && !wide && !!service && !sheet;

  return (
    <div className="min-h-full bg-slate-50 pb-36">
      <header className="sticky top-0 z-20 border-b border-slate-200 bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-2.5">
          <div className="flex min-w-0 items-center gap-2.5">
            <BrandMark size={36} />
            <div className="min-w-0"><p className="truncate text-sm font-extrabold text-[#001E36]">Cahaya Cell</p><p className="text-xs text-slate-500">Kasir</p></div>
          </div>
          <ProfileMenu photo={s?.photo ?? null} onSalary={() => setSalary(true)} />
        </div>
      </header>

      <main className="mx-auto w-full max-w-6xl space-y-4 px-4 py-4">
        <ErrorNote text={state.error} />
        {!s && !state.error && <p className="text-sm text-slate-500">Memuat…</p>}

        {s && tab === 'catat' && (
          <>
            <RecountCard refreshKey={stamp} onSent={refresh} onFound={() => { if (s.drawer.balance !== null) refresh(); }} />
            <DebtNotice refreshKey={stamp} onOpen={() => setTab('riwayat')} />
            <SalaryNotice refreshKey={stamp * 1000 + salarySeen} onOpen={() => setSalary(true)} />
            <ReconcileCard refreshKey={stamp} />
            <div className="mx-auto max-w-3xl lg:max-w-none"><SummaryCards state={s} accounts={s.shift ? flow.data?.accounts ?? null : null} accountId={flowPick} onPickAccount={pickFlowAccount} /></div>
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
            {!s.shift && <div className="mx-auto max-w-3xl space-y-3"><OpenShift recentAutoClose={!!s.recentAutoClose} onOpened={async () => { await state.reload(); setStamp((n) => n + 1); }} /></div>}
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

        {s && tab === 'riwayat' && <div className="mx-auto max-w-5xl space-y-4"><MyVariances refreshKey={stamp} onResponded={() => setStamp((n) => n + 1)} /><HistoryView refreshKey={stamp} /></div>}
        {s && tab === 'jadwal' && <div className="mx-auto max-w-5xl"><ScheduleTab onOpenShift={() => setTab('catat')} /></div>}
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
      {salary && <SalarySheet onClose={closeSalary} onSeen={() => setSalarySeen((n) => n + 1)} />}

      <CashierNav tab={tab} onChange={setTab} />
    </div>
  );
}
