import type { ReactNode } from 'react';
import type { CashierOverview } from '../schedule/scheduleApi.ts';

/** Angka ringkas dari data kasir nyata (GET /owner/cashiers-overview). */
export function summarize(list: CashierOverview[]) {
  const active = list.filter((c) => c.accountStatus === 'ACTIVE');
  const count = (...s: CashierOverview['todayStatus'][]) => list.filter((c) => c.accountStatus === 'ACTIVE' && s.includes(c.todayStatus)).length;
  return {
    total: list.length,
    active: active.length,
    scheduledToday: count('PRESENT', 'LATE', 'WAITING', 'UPCOMING', 'ABSENT'),
    present: count('PRESENT', 'LATE'),
    late: count('LATE'),
    absent: count('ABSENT'),
    waiting: count('WAITING'),
    running: list.filter((c) => c.lastShift?.status === 'OPEN').length,
    pendingReview: list.reduce((n, c) => n + c.pendingReview, 0),
  };
}

function Tile({ label, value, hint, tone, onClick, icon }: { label: string; value: string; hint: string; tone: 'emerald' | 'blue' | 'amber' | 'rose'; onClick?: () => void; icon: ReactNode }) {
  const dot = { emerald: 'bg-emerald-500', blue: 'bg-blue-500', amber: 'bg-amber-500', rose: 'bg-rose-500' }[tone];
  const chip = { emerald: 'bg-emerald-50 text-emerald-600', blue: 'bg-blue-50 text-blue-600', amber: 'bg-amber-50 text-amber-600', rose: 'bg-rose-50 text-rose-600' }[tone];
  const cls = 'fx-fade group flex w-full items-center justify-between gap-3 p-3.5 text-left sm:p-4';
  const body = (
    <>
      <div className="min-w-0">
        <span className="flex items-center gap-1.5 text-[10px] font-bold uppercase leading-tight tracking-wider text-slate-500 sm:text-[11px]">
          <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${dot}`} />{label}
        </span>
        <div className="mt-1 flex flex-wrap items-baseline gap-x-2">
          <span className={`text-xl font-black tabular-nums tracking-tight sm:text-2xl ${tone === 'rose' && value !== '0' && value !== '—' ? 'text-rose-600' : 'text-[#001E36]'}`}>{value}</span>
          <span className="text-[10px] font-medium leading-tight text-slate-400 sm:text-[11px]">{hint}</span>
        </div>
      </div>
      <div className={`hidden h-8 w-8 shrink-0 items-center sm:flex justify-center rounded-xl transition-transform duration-150 motion-reduce:transition-none ${onClick ? 'group-hover:scale-105' : ''} ${chip}`}>{icon}</div>
    </>
  );
  return onClick
    ? <button type="button" onClick={onClick} className={`${cls} transition-colors duration-150 hover:bg-slate-50/80 motion-reduce:transition-none`}>{body}</button>
    : <div className={cls}>{body}</div>;
}

const svg = (d: string) => (
  <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d={d} /></svg>
);
const ICON = {
  users: svg('M17 21v-2a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4v2M10 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM21 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75'),
  check: svg('M20 6 9 17l-5-5'),
  clock: svg('M12 6v6l4 2M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20z'),
  alert: svg('M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0zM12 9v4M12 17h.01'),
};

export function CashierSummary({ list, error, onOpenTab }: { list: CashierOverview[] | null; error: string | null; onOpenTab: (tab: 'cashiers' | 'schedule') => void }) {
  const s = list ? summarize(list) : null;
  const v = (n: number | undefined) => (n === undefined ? '—' : String(n));
  return (
    <div className="overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-2xs sm:rounded-3xl">
      <div className="grid grid-cols-2 divide-x divide-y divide-slate-100 lg:grid-cols-4 lg:divide-y-0">
        <Tile label="Kasir aktif" value={v(s?.active)} hint={s ? `dari ${s.total} akun` : 'memuat…'} tone="emerald" icon={ICON.users} onClick={() => onOpenTab('cashiers')} />
        <Tile label="Hadir hari ini" value={v(s?.present)} hint={s ? `dari ${s.scheduledToday} dijadwalkan` : 'memuat…'} tone="blue" icon={ICON.check} onClick={() => onOpenTab('schedule')} />
        <Tile label="Telat / absen" value={v(s ? s.late + s.absent : undefined)} hint={s ? (s.waiting > 0 ? `${s.waiting} menunggu absen` : s.late + s.absent === 0 ? 'semua aman' : `${s.late} telat, ${s.absent} absen`) : 'memuat…'} tone="amber" icon={ICON.clock} onClick={() => onOpenTab('schedule')} />
        <Tile label="Selisih belum ditinjau" value={v(s?.pendingReview)} hint={s ? (s.pendingReview > 0 ? 'tinjau di Pusat Perhatian' : 'tidak ada') : 'memuat…'} tone="rose" icon={ICON.alert} />
      </div>
      {error && <p role="alert" className="border-t border-red-100 bg-red-50 px-4 py-2 text-xs text-red-700">{error}</p>}
    </div>
  );
}
