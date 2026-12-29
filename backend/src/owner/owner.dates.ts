import { OUTLET_TIME_ZONE } from '../common/ledger.js';
import { appError } from '../common/app-error.js';
import type { RangeQuery } from './owner.schemas.js';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
const DAYS = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];

interface Parts { y: number; m: number; d: number; hh: number; mm: number; ss: number }
const fmt = new Intl.DateTimeFormat('en-GB', {
  timeZone: OUTLET_TIME_ZONE, year: 'numeric', month: 'numeric', day: 'numeric',
  hour: 'numeric', minute: 'numeric', second: 'numeric', hourCycle: 'h23',
});
export function parts(date: Date): Parts {
  const p = Object.fromEntries(fmt.formatToParts(date).map((x) => [x.type, Number(x.value)]));
  return { y: p.year, m: p.month, d: p.day, hh: p.hour, mm: p.minute, ss: p.second };
}
const two = (n: number) => String(n).padStart(2, '0');

/** "11 Okt 2026" (waktu Jakarta). */
export const fmtDate = (date: Date) => { const p = parts(date); return `${two(p.d)} ${MONTHS[p.m - 1]} ${p.y}`; };
/** "14:48 WIB" atau "14:48:15 WIB". */
export const fmtTime = (date: Date, seconds = false) => { const p = parts(date); return `${two(p.hh)}:${two(p.mm)}${seconds ? `:${two(p.ss)}` : ''} WIB`; };
/** "11 Okt 14:32 WIB". */
export const fmtDateTimeShort = (date: Date) => { const p = parts(date); return `${two(p.d)} ${MONTHS[p.m - 1]} ${two(p.hh)}:${two(p.mm)} WIB`; };
/** Tanggal ISO (YYYY-MM-DD) di Jakarta. */
export const isoDate = (date: Date) => { const p = parts(date); return `${p.y}-${two(p.m)}-${two(p.d)}`; };
export const shortDay = (iso: string) => { const [, m, d] = iso.split('-').map(Number); return `${two(d)} ${MONTHS[m - 1]}`; };
export const dayName = (iso: string) => DAYS[new Date(`${iso}T00:00:00Z`).getUTCDay()];
export const addDays = (iso: string, n: number) => {
  const x = new Date(`${iso}T00:00:00Z`);
  x.setUTCDate(x.getUTCDate() + n);
  return x.toISOString().slice(0, 10);
};
export const diffDays = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);

export interface DateRange { from: string; to: string }

/** Mengubah pilihan periode menjadi rentang tanggal Jakarta (inklusif). */
export function resolveRange(q: Pick<RangeQuery, 'period' | 'from' | 'to'>, now = new Date()): DateRange {
  const today = isoDate(now);
  switch (q.period) {
    case 'today': return { from: today, to: today };
    case '7d': return { from: addDays(today, -6), to: today };
    case '30d': return { from: addDays(today, -29), to: today };
    case 'month': return { from: `${today.slice(0, 8)}01`, to: today };
    case 'custom': {
      if (!q.from || !q.to) throw appError(400, 'RANGE_REQUIRED', 'Rentang kustom membutuhkan tanggal mulai dan selesai.');
      if (q.from > q.to) throw appError(400, 'RANGE_INVALID', 'Tanggal mulai tidak boleh setelah tanggal selesai.');
      if (diffDays(q.from, q.to) > 366) throw appError(400, 'RANGE_TOO_LONG', 'Rentang maksimal 1 tahun.');
      return { from: q.from, to: q.to };
    }
  }
}

/** Rentang sebelumnya dengan panjang sama (untuk persentase pertumbuhan). */
export function previousRange(r: DateRange): DateRange {
  const len = diffDays(r.from, r.to) + 1;
  return { from: addDays(r.from, -len), to: addDays(r.from, -1) };
}

/** Potongan SQL: kolom waktu berada di dalam rentang tanggal Jakarta [from, to]. */
export const inRangeSql = (col: string, fromParam: number, toParam: number) =>
  `${col} >= ($${fromParam}::date)::timestamp AT TIME ZONE '${OUTLET_TIME_ZONE}' AND ${col} < (($${toParam}::date + 1))::timestamp AT TIME ZONE '${OUTLET_TIME_ZONE}'`;
