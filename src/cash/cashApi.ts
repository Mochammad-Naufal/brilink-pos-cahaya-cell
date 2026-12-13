import { apiJson } from '../auth/api.ts';

export type CashCategory = 'CASH_DRAWER' | 'MAIN_CASH' | 'SAFE' | 'BANK_ACCOUNT' | 'DIGITAL_ACCOUNT';
export interface CashAccount { id: string; name: string; balance: number; cashierName: string | null; shiftOpen: boolean }
export type PermitStatus = 'ACTIVE' | 'USED' | 'REVOKED' | 'EXPIRED';
export interface PermitItem {
  id: string; cashierName: string; grantedBy: string; note: string | null; expiresAt: string; status: PermitStatus;
  usedAt: string | null; revokedAt: string | null; createdAt: string;
}
export interface CashOverview {
  safe: CashAccount | null;
  mainCash: CashAccount | null;
  drawers: CashAccount[];
  totalCash: number;
  bankAccounts: { count: number; total: number };
  cashiers: { id: string; name: string; shiftOpen: boolean; hasActivePermit: boolean }[];
  permits: PermitItem[];
  pendingReviewCount: number;
}
export interface TransferItem { id: string; number: string; fromName: string; toName: string; amount: number; notes: string | null; transferredAt: string; createdBy: string }

export type ReconStatus = 'NO_VARIANCE' | 'PENDING_REVIEW' | 'APPROVED' | 'DISMISSED';
export interface ReconSummary {
  id: string; status: ReconStatus; source: 'OWNER' | 'CASHIER_PERMIT'; hasVariance: boolean; totalExpected: number; totalActual: number;
  totalVariance: number; note: string | null; countedAt: string; performedBy: string; reviewedBy: string | null; reviewedAt: string | null; reviewNote: string | null;
}
export interface ReconLine { accountId: string; name: string; category: CashCategory; counted: boolean; expectedBalance: number; actualBalance: number; variance: number }
export interface ReconDetail extends ReconSummary { lines: ReconLine[] }
export interface CountLine { accountId: string; name: string; category: CashCategory; cashierName: string | null }
export interface CountPreview { lines: CountLine[]; bookOnlyCount: number }
export interface CountInput { accountId: string; actualBalance: number }

export const cashApi = {
  overview: () => apiJson<CashOverview>('/cash/overview'),
  createSafe: (openingBalance: number) => apiJson<{ id: string }>('/cash/safe', { method: 'POST', body: { openingBalance } }),
  transfers: () => apiJson<TransferItem[]>('/cash/transfers'),
  transfer: (b: { idempotencyKey: string; fromAccountId: string; toAccountId: string; amount: number; notes?: string }) =>
    apiJson<TransferItem>('/cash/transfers', { method: 'POST', body: b }),
  grantPermit: (b: { cashierUserId: string; note?: string; validHours?: number }) => apiJson<{ id: string; expiresAt: string }>('/cash/permits', { method: 'POST', body: b }),
  revokePermit: (id: string) => apiJson<{ id: string }>(`/cash/permits/${id}/revoke`, { method: 'POST', body: {} }),
  preview: () => apiJson<CountPreview>('/cash/reconciliation/preview'),
  reconciliations: () => apiJson<ReconSummary[]>('/cash/reconciliations'),
  reconciliation: (id: string) => apiJson<ReconDetail>(`/cash/reconciliations/${id}`),
  submit: (b: { idempotencyKey: string; counts: CountInput[]; note?: string }) => apiJson<ReconDetail>('/cash/reconciliations', { method: 'POST', body: b }),
  approve: (id: string, note?: string) => apiJson<ReconDetail>(`/cash/reconciliations/${id}/approve`, { method: 'POST', body: note ? { note } : {} }),
  dismiss: (id: string, note: string) => apiJson<ReconDetail>(`/cash/reconciliations/${id}/dismiss`, { method: 'POST', body: { note } }),
};

/** Sisi kasir: kartu izin, daftar hitung buta, dan pengiriman hasil. Tanpa saldo buku. */
export const cashierReconApi = {
  status: () => apiJson<{ permit: { id: string; note: string | null; expiresAt: string } | null }>('/cashier/reconciliation/status'),
  preview: () => apiJson<CountPreview>('/cashier/reconciliation/preview'),
  submit: (b: { idempotencyKey: string; counts: CountInput[]; note?: string }) =>
    apiJson<{ id: string; submitted: true }>('/cashier/reconciliation', { method: 'POST', body: b }),
};

/** "13 Des, 15.30" dalam zona waktu Jakarta. */
export const dateTime = (iso: string) =>
  new Date(iso).toLocaleString('id-ID', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: 'Asia/Jakarta' });
