import { hm, KIND_LABEL, STATUS_CLS, type CashierOverview } from '../schedule/scheduleApi.ts';
import { Badge, rupiah } from '../settings/ui.tsx';

export const dayShort = (iso: string) => new Date(iso).toLocaleDateString('id-ID', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'Asia/Jakarta' });
export const dateLong = (iso: string) => new Date(iso).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Jakarta' });
export const accountTone: Record<CashierOverview['accountStatus'], 'green' | 'slate' | 'amber'> = { ACTIVE: 'green', INACTIVE: 'slate', LOCKED: 'amber' };
export const accountLabel = { ACTIVE: 'Aktif', INACTIVE: 'Nonaktif', LOCKED: 'Terkunci' } as const;
const TODAY_LABEL = { PRESENT: 'Hadir', LATE: 'Telat', WAITING: 'Menunggu absen', UPCOMING: 'Belum mulai', ABSENT: 'Tidak hadir' } as const;

export function TodayBadge({ c }: { c: CashierOverview }) {
  const cls = 'inline-block whitespace-nowrap rounded-full border px-2 py-0.5 text-[11px] font-bold';
  if (c.todayStatus === 'DAY_OFF') return <span className={`${cls} border-amber-300 bg-amber-100 text-amber-800`}>{c.todayDayOff ? KIND_LABEL[c.todayDayOff] : 'Libur'}</span>;
  if (c.todayStatus === 'NO_SCHEDULE') return <span className={`${cls} border-slate-200 bg-slate-50 text-slate-500`}>Tidak ada jadwal</span>;
  return <span className={`${cls} ${STATUS_CLS[c.todayStatus]}`}>{TODAY_LABEL[c.todayStatus]}</span>;
}
export const nextText = (c: CashierOverview) => (c.next ? `${c.next.name} · ${dayShort(c.next.startAt)} ${hm(c.next.startAt)}–${hm(c.next.endAt)}` : '—');
export function LastShift({ c }: { c: CashierOverview }) {
  const l = c.lastShift;
  if (!l) return <>—</>;
  if (l.status === 'OPEN') return <>Berjalan sejak {hm(l.openedAt)}</>;
  return <>{dayShort(l.openedAt)}{l.closeType === 'AUTO' && <> <Badge tone="amber">tutup otomatis</Badge></>}</>;
}
export const Pending = ({ n }: { n: number }) => (n > 0 ? <span className="inline-block rounded-full bg-rose-100 px-2 py-0.5 text-[11px] font-bold text-rose-700">{n}</span> : <span className="text-slate-400">—</span>);

/** Kasir masih punya tanggungan selisih yang belum diselesaikan. */
export const DebtTag = ({ n }: { n: number }) => (n > 0 ? <span className="inline-block whitespace-nowrap rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-bold text-amber-800">Tanggungan {rupiah(n)}</span> : null);

/** Kasir menekan Lupa Password di halaman login; hilang setelah Owner mereset password-nya. */
export const ResetRequested = ({ c }: { c: { resetRequestedAt: string | null } }) =>
  c.resetRequestedAt ? <Badge tone="amber">Minta reset password</Badge> : null;
