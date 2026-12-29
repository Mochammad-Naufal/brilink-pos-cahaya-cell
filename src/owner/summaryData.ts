import { formatIDR, formatNumber } from '../utils/format.ts';
import { rangeLabel, todayIso } from '../utils/dates.ts';
import type { Overview } from './ownerApi.ts';

export type SummaryKey = 'cash' | 'accounts' | 'transactions' | 'profit';
export interface SummaryRow { label: string; value: string; amount: number }
export interface SummaryItem {
  key: SummaryKey;
  name: string;
  value: string;
  /** "Saat ini" untuk saldo; periode terpilih untuk transaksi dan laba. */
  when: string;
  /** Perubahan dibanding periode sebelumnya, mis. "Naik 18,3%". */
  change: { text: string; tone: 'up' | 'down' | 'flat' } | null;
  rows: SummaryRow[];
}

const row = (label: string, amount: number): SummaryRow => ({ label, amount, value: formatIDR(amount) });
const percent = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 1 });

/** Persentase hanya dipakai bila periode sebelumnya bernilai positif; selain itu tidak ada pembanding yang bermakna. */
function changeOf(now: number, before: number): SummaryItem['change'] {
  if (before <= 0) return null;
  const pct = ((now - before) / before) * 100;
  if (Math.abs(pct) < 0.05) return { text: 'Sama', tone: 'flat' };
  return { text: `${pct > 0 ? 'Naik' : 'Turun'} ${percent.format(Math.abs(pct))}%`, tone: pct > 0 ? 'up' : 'down' };
}

function periodName({ from, to }: Overview['range']): string {
  const days = Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000) + 1;
  if (to !== todayIso()) return rangeLabel(from, to);
  return days === 1 ? 'Hari ini' : `${days} hari terakhir`;
}

/** Empat angka utama Dashboard beserta rinciannya; dipakai kartu geser (HP) dan papan (desktop). */
export function buildSummary({ kpis, accounts, range }: Overview): SummaryItem[] {
  const period = periodName(range);
  // Saldo rekening yang sudah dinonaktifkan ikut dihitung di total, jadi ikut ditampilkan supaya rinciannya pas.
  const inactive = kpis.digitalBalance - accounts.reduce((a, x) => a + x.balance, 0);
  return [
    {
      key: 'cash', name: 'Uang tunai', value: formatIDR(kpis.cashBalance), when: 'Saat ini', change: null,
      rows: [row('Laci kasir', kpis.cashDetail.drawer), row('Kas Induk', kpis.cashDetail.main), row('Brankas', kpis.cashDetail.safe)],
    },
    {
      key: 'accounts', name: 'Saldo rekening', value: formatIDR(kpis.digitalBalance), when: 'Saat ini', change: null,
      rows: [...accounts.map((a) => row(a.accountType || a.bankName, a.balance)), ...(inactive !== 0 ? [row('Rekening nonaktif', inactive)] : [])],
    },
    {
      key: 'transactions', name: 'Transaksi', value: formatNumber(kpis.totalTransactions), when: period,
      change: changeOf(kpis.totalTransactions, kpis.previous.transactions),
      rows: [row('Volume', kpis.totalVolume), { label: 'Periode sebelumnya', amount: kpis.previous.transactions, value: `${formatNumber(kpis.previous.transactions)} transaksi` }],
    },
    {
      key: 'profit', name: 'Laba kotor', value: formatIDR(kpis.estimatedProfit), when: period,
      change: changeOf(kpis.estimatedProfit, kpis.previous.profit),
      rows: [row('Fee pelanggan', kpis.profitDetail.fee), row('Komisi BRI', kpis.profitDetail.commission), row('Fee dalam', 0 - kpis.profitDetail.systemFee)],
    },
  ];
}
