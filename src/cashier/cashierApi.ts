import { apiJson } from '../auth/api.ts';
import type { Assignment, DayOffKind } from '../schedule/scheduleApi.ts';
import type { FeeTier, FundFlow } from '../settings/settingsApi.ts';

export interface ShiftState {
  /** Foto profil kasir (data URL) atau null bila Owner belum mengunggah. */
  photo: string | null;
  shift: {
    id: string; openedAt: string; openingCash: number;
    /** Jadwal yang dipakai membuka shift; autoCloseAt = batas penutupan otomatis bila kasir lupa menutup. */
    assignment: { name: string; startAt: string; endAt: string; autoCloseAt: string } | null;
  } | null;
  /** balance null = disembunyikan karena Owner meminta hitung ulang. */
  drawer: { id: string; name: string; balance: number | null };
  summary: { transactionCount: number; totalPrincipal: number; totalFee: number; specialFeeCount: number } | null;
  /** Shift sebelumnya ditutup otomatis oleh sistem (kasir lupa menutup) dan belum ada shift baru. */
  recentAutoClose: { shiftId: string; closedAt: string } | null;
}
export interface MySchedule {
  canOpen: boolean;
  assignment: { id: string; name: string; startAt: string; endAt: string; lateMinutes: number } | null;
  reason: { code: string; message: string } | null;
  next: { name: string; startAt: string; endAt: string; opensAt: string } | null;
  upcoming: Assignment[];
  /** Libur, cuti, sakit, atau izin dari hari ini sampai 7 hari ke depan. */
  dayOffs: { date: string; kind: DayOffKind; note: string | null }[];
}
export interface MyCalendar {
  month: string;
  assignments: Assignment[];
  dayOffs: { date: string; kind: DayOffKind; note: string | null }[];
}
export interface MyAttendance {
  days: number;
  summary: { present: number; late: number; absent: number };
  items: Assignment[];
}
/** Saldo satu rekening bank/digital sejak shift dibuka: awal + masuk - keluar = sisa (balance). */
export interface AccountFlow { id: string; name: string; institutionName: string | null; opening: number; in: number; out: number; balance: number }
export interface AccountsFlow { shiftOpenedAt: string | null; accounts: AccountFlow[] }
export interface CashierOptions {
  services: { id: string; name: string; fundFlow: FundFlow; feeFollowsPrincipalAccount: boolean; tiers: FeeTier[] }[];
  accounts: { id: string; name: string; category: string; institutionName: string | null }[];
  cashSources: { source: 'OWN_DRAWER' | 'MAIN_CASH'; accountId: string; name: string; balance: number | null }[];
}
export interface TransactionView {
  id: string; code: string; serviceName: string; principalAmount: number; actualFee: number; standardFee: number;
  isSpecialFee: boolean; specialFeeNote: string | null; feePaymentMethod: 'CASH' | 'TRANSFER' | null;
  principalAccountName: string | null; mode: 'HANDOVER' | 'SELF_TRANSFER'; customerName: string | null; refNumber: string | null;
  status: 'POSTED' | 'REVERSED'; occurredAt: string;
}
export interface HistoryItem extends TransactionView {
  fundFlow: FundFlow; cashAccountName: string; cashFromMain: boolean;
  customerPhone: string | null; destinationAccount: string | null; destinationName: string | null; notes: string | null;
  reversedAt: string | null; reversalReason: string | null;
}
export interface HistoryResult {
  /** Tanggal yang diminta (YYYY-MM-DD) atau null bila memuat 200 transaksi terakhir. */
  date: string | null; truncated: boolean;
  summary: { transactionCount: number; reversedCount: number; totalFee: number; specialFeeCount: number; drawerNet: number };
  transactions: HistoryItem[];
}
export interface CreateTransactionBody {
  idempotencyKey: string; serviceId: string; mode: 'HANDOVER' | 'SELF_TRANSFER'; principalAccountId?: string; principalAmount: number;
  cashSource: 'OWN_DRAWER' | 'MAIN_CASH'; feeMode: 'STANDARD' | 'SPECIAL';
  specialFee?: number; specialFeeNote?: string; feePaymentMethod?: 'CASH' | 'TRANSFER'; feeAccountId?: string;
  refNumber?: string; customerName: string; customerPhone: string; destinationAccount?: string; destinationName?: string; notes?: string;
}
export interface ClosingLine { accountId: string; name: string; category: string; expectedBalance: number }
/** Kas/rekening yang dihitung kasir sebelum buka shift. Laci selalu yang pertama. */
export type OpeningLine = ClosingLine;
export interface OpeningPreview { othersActive: boolean; accounts: OpeningLine[] }
export interface CloseResult {
  shiftId: string; hasVariance: boolean;
  closings: { accountId: string; name: string; expectedBalance: number; actualBalance: number; variance: number; note: string | null }[];
}

export const cashierApi = {
  shift: () => apiJson<ShiftState>('/cashier/shift'),
  schedule: () => apiJson<MySchedule>('/cashier/schedule'),
  recount: () => apiJson<{ request: { id: string; message: string | null; requestedAt: string } | null }>('/cashier/recount'),
  submitRecount: (id: string, actualBalance: number, note?: string) =>
    apiJson<{ sent: boolean }>(`/cashier/recount/${id}`, { method: 'POST', body: { actualBalance, ...(note ? { note } : {}) } }),
  accountsFlow: () => apiJson<AccountsFlow>('/cashier/accounts-flow'),
  calendar: (month: string) => apiJson<MyCalendar>(`/cashier/calendar?month=${month}`),
  attendance: (days = 30) => apiJson<MyAttendance>(`/cashier/attendance?days=${days}`),
  openingPreview: () => apiJson<OpeningPreview>('/cashier/shift/opening-preview'),
  openShift: (counts: { accountId: string; actualBalance: number; note?: string }[]) =>
    apiJson<ShiftState>('/cashier/shift/open', { method: 'POST', body: { counts } }),
  options: () => apiJson<CashierOptions>('/cashier/options'),
  create: (b: CreateTransactionBody) =>
    apiJson<{ transaction: TransactionView; duplicate: boolean; warnings: string[] }>('/cashier/transactions', { method: 'POST', body: b }),
  history: (date: string | null) => apiJson<HistoryResult>(`/cashier/history${date ? `?date=${date}` : ''}`),
  mine: () => apiJson<TransactionView[]>('/cashier/transactions'),
  closingPreview: () => apiJson<{ shiftId: string; accounts: ClosingLine[] }>('/cashier/shift/closing-preview'),
  close: (closings: { accountId: string; actualBalance: number; note?: string }[]) =>
    apiJson<CloseResult>('/cashier/shift/close', { method: 'POST', body: { closings } }),
};

/** Fee standar menurut jenjang (hanya untuk tampilan; angka resmi dihitung server). */
export function standardFeeFor(tiers: FeeTier[], amount: number): number | null {
  const t = tiers.find((x) => x.minAmount <= amount && (x.maxAmount === null || x.maxAmount >= amount));
  return t ? t.feeAmount : null;
}
