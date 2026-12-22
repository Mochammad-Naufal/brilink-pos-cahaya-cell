import { apiJson } from '../auth/api.ts';
import type {
  AccountMutationRecord, AttentionItem, DailyPerformancePoint, FinancialKPIs, OperationalAccount,
  Outlet, OwnerActionItem, OwnerMonitoringItem, ShiftAuditRecord, Transaction,
} from '../types/dashboard.ts';

export interface RangeParams { period: string; from?: string; to?: string; outletId?: string }
export interface Overview {
  range: { from: string; to: string };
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
};
