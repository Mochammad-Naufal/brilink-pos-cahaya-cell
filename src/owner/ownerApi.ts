import { apiJson } from '../auth/api.ts';
import type {
  AccountMutationRecord, AttentionItem, DailyPerformancePoint, FinancialKPIs, OperationalAccount,
  Outlet, OwnerActionItem, OwnerMonitoringItem, ShiftAuditRecord, Transaction, VarianceHistoryEntry,
} from '../types/dashboard.ts';

export interface RangeParams { period: string; from?: string; to?: string; outletId?: string }
export interface Overview {
  range: { from: string; to: string };
  /** Angka harian untuk papan ringkasan desktop; minimal 7 hari. */
  chart: { from: string; to: string; days: DailyPerformancePoint[] };
  outlets: Outlet[];
  kpis: FinancialKPIs;
  performance7: DailyPerformancePoint[];
  performance30: DailyPerformancePoint[];
  accounts: OperationalAccount[];
}
export interface Attention {
  attentionItems: AttentionItem[];
  actionItems: OwnerActionItem[];
  monitoringItems: OwnerMonitoringItem[];
}

const qs = (p: RangeParams) => {
  const u = new URLSearchParams({ period: p.period });
  if (p.period === 'custom' && p.from && p.to) { u.set('from', p.from); u.set('to', p.to); }
  if (p.outletId && p.outletId !== 'all') u.set('outletId', p.outletId);
  return u.toString();
};

/** Keputusan Owner atas selisih shift. RESOLVED wajib menyertakan hasil; NOT_CASHIER_FAULT wajib beralasan. */
export interface ReviewDecision {
  status: 'REVIEWED' | 'RESOLVED';
  outcome?: 'CASHIER_FAULT' | 'NOT_CASHIER_FAULT';
  note?: string;
}

/** Arus kas dua kantong (kas tunai dan rekening) pada satu periode, dibanding periode sebelumnya. */
export interface Cashflow {
  range: { from: string; to: string };
  cash: { in: number; out: number; net: number };
  accounts: { in: number; out: number; net: number };
  net: number;
  previousNet: number;
  /** Null bila periode sebelumnya nol (tidak ada pembanding). */
  growthPercent: number | null;
  daily: Array<{ date: string; dayLabel: string; net: number }>;
}

type Phase = 'OPENING' | 'CLOSING';
/** Bahan pemeriksaan satu selisih: hitungan laci terakhir sebelumnya, pergerakan sesudahnya, dan hitung ulang (bila ada). */
export interface VarianceInfo {
  lastCount: { at: string; amount: number; kind: 'OPENING' | 'CLOSING' | 'RECONCILIATION' | 'RECOUNT'; by: string } | null;
  movements: { total: number; net: number; recent: { at: string; description: string; amount: number; by: string | null }[] };
  recount: {
    id: string; status: 'REQUESTED' | 'PENDING_REVIEW' | 'MATCHED' | 'APPLIED' | 'DISMISSED' | 'CANCELLED'; message: string | null; requestedAt: string;
    cashierNote: string | null; countedAt: string | null; expected: number | null; actual: number | null; variance: number | null; stale: boolean;
  } | null;
  /** Rekening yang selisih, laci lebih dulu. Kosong bila kasir lupa menutup shift (tidak ada hitungan). */
  lines: { name: string; isDrawer: boolean; expected: number; actual: number; variance: number; note: string | null }[];
  /** Koreksi dari hitung ulang yang sudah dipakai; selisih akhir = selisih semula + ini. */
  adjusted: number;
  /** `occurredAt` berupa waktu ISO. */
  history: VarianceHistoryEntry[];
  canRequest: boolean;
  blockedReason: string | null;
}
export interface CashierRecord {
  range: { from: string; to: string };
  shifts: { closed: number; neat: number; autoClosed: number };
  confirmed: { count: number; short: number; over: number };
  transactions: { count: number; fee: number };
  pending: OwnerActionItem[];
}
export interface CashierVariance {
  id: string; source: 'SHIFT' | 'SHIFT_OPENING' | 'RECONCILIATION'; autoClosed: boolean; occurredAt: string; detail: string | null; amount: number; finalAmount: number | null;
  status: 'PENDING' | 'MONITORING' | 'CONFIRMED_CASHIER' | 'NOT_CASHIER_FAULT' | 'RESOLVED_LEGACY' | 'APPROVED' | 'DISMISSED';
  /** Tanggungan yang timbul dari selisih ini; null bila tidak ada. */
  debt: { amount: number; remaining: number; waived: number } | null;
  history: VarianceHistoryEntry[];
}

export const ownerApi = {
  overview: (p: RangeParams) => apiJson<Overview>(`/owner/overview?${qs(p)}`),
  transactions: (p: RangeParams) => apiJson<Transaction[]>(`/owner/transactions?${qs(p)}`),
  shifts: (p: RangeParams) => apiJson<ShiftAuditRecord[]>(`/owner/shifts?${qs(p)}`),
  mutations: (p: RangeParams) => apiJson<AccountMutationRecord[]>(`/owner/mutations?${qs(p)}`),
  cashflow: (p: RangeParams) => apiJson<Cashflow>(`/owner/cashflow?${qs(p)}`),
  attention: (p: RangeParams) => apiJson<Attention>(`/owner/attention?${qs(p)}`),
  reviewShift: (shiftId: string, d: ReviewDecision, phase: 'OPENING' | 'CLOSING' = 'CLOSING') =>
    apiJson<{ id: string; ownerReviewStatus: string; outcome: string | null }>(`/owner/shifts/${shiftId}/${phase === 'OPENING' ? 'opening-review' : 'review'}`, {
      method: 'PATCH',
      body: { status: d.status, ...(d.outcome ? { outcome: d.outcome } : {}), ...(d.note ? { note: d.note } : {}) },
    }),
  varianceInfo: (shiftId: string, phase: Phase) => apiJson<VarianceInfo>(`/owner/shifts/${shiftId}/variance?phase=${phase}`),
  requestRecount: (shiftId: string, phase: Phase, message?: string) =>
    apiJson<VarianceInfo>(`/owner/shifts/${shiftId}/recount`, { method: 'POST', body: { phase, ...(message ? { message } : {}) } }),
  cancelRecount: (id: string) => apiJson<VarianceInfo>(`/owner/recounts/${id}/cancel`, { method: 'POST' }),
  decideRecount: (id: string, apply: boolean, note?: string) =>
    apiJson<VarianceInfo>(`/owner/recounts/${id}/decide`, { method: 'POST', body: { apply, ...(note ? { note } : {}) } }),
  cashierRecord: (id: string, from: string, to: string) => apiJson<CashierRecord>(`/owner/cashiers/${id}/record?period=custom&from=${from}&to=${to}`),
  cashierVariances: (id: string, offset = 0) => apiJson<{ hasMore: boolean; items: CashierVariance[] }>(`/owner/cashiers/${id}/variances?offset=${offset}`),
};
