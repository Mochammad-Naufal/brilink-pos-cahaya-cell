import { apiJson } from '../auth/api.ts';

export type SettleMethod = 'PAID' | 'SALARY' | 'WAIVED';
export interface Settlement {
  id: string; method: SettleMethod; amount: number; accountName: string | null; /** Dipotong lewat pembayaran gaji; dibatalkan dari sana. */ viaPayroll: boolean; note: string | null; at: string;
  reversedAt: string | null; reversalReason: string | null;
}
/** Tanggungan kasir atas satu selisih kurang yang dikonfirmasi Owner. */
export interface Debt {
  id: string; phase: 'OPENING' | 'CLOSING'; occurredAt: string; decidedAt: string; decisionNote: string | null; amount: number; remaining: number;
  /** Bagian dari sisa yang direncanakan dipotong dari gaji berikutnya. Belum mengurangi sisa. */
  salaryPlan: number;
  response: 'ACKNOWLEDGED' | 'OBJECTED' | null; responseNote: string | null; respondedAt: string | null; settlements: Settlement[];
}
export interface OwnerDebts {
  totalRemaining: number; debts: Debt[];
  accounts: { id: string; name: string; category: string }[];
}
export interface MyDebts {
  totalRemaining: number; needsResponse: number; debts: Debt[];
  /** Selisih lain yang tidak menjadi tanggungan (menunggu, bukan kesalahan kasir, lebih, atau sebelum aturan ini). */
  variances: {
    source: 'SHIFT' | 'SHIFT_OPENING' | 'RECONCILIATION'; autoClosed: boolean; occurredAt: string; amount: number;
    status: 'PENDING' | 'CONFIRMED_CASHIER' | 'NOT_CASHIER_FAULT' | 'RESOLVED_LEGACY' | 'APPROVED' | 'DISMISSED'; note: string | null;
  }[];
}

export const debtsApi = {
  forCashier: (cashierId: string) => apiJson<OwnerDebts>(`/owner/cashiers/${cashierId}/debts`),
  settle: (debtId: string, b: { idempotencyKey: string; method: Exclude<SettleMethod, 'SALARY'>; amount: number; accountId?: string; note?: string }) =>
    apiJson<OwnerDebts>(`/owner/debts/${debtId}/settlements`, { method: 'POST', body: b }),
  /** 0 membatalkan rencana. */
  planSalary: (debtId: string, amount: number) => apiJson<OwnerDebts>(`/owner/debts/${debtId}/salary-plan`, { method: 'POST', body: { amount } }),
  reverse: (settlementId: string, reason: string) => apiJson<OwnerDebts>(`/owner/debt-settlements/${settlementId}/reverse`, { method: 'POST', body: { reason } }),
  mine: () => apiJson<MyDebts>('/cashier/debts'),
  respond: (debtId: string, response: 'ACKNOWLEDGED' | 'OBJECTED', note?: string) =>
    apiJson<MyDebts>(`/cashier/debts/${debtId}/respond`, { method: 'POST', body: { response, ...(note ? { note } : {}) } }),
};

/** "Diganti ke Kas Induk", "Dipotong gaji", atau "Dibebaskan Owner". */
export const settlementText = (s: Settlement) =>
  s.method === 'PAID' ? `Diganti, masuk ke ${s.accountName ?? 'kas'}` : s.method === 'SALARY' ? 'Dipotong dari gaji' : 'Dibebaskan Owner';
export const phaseText = (p: Debt['phase']) => (p === 'OPENING' ? 'buka shift' : 'tutup shift');
/** Status akhir tanggungan yang sudah tidak bersisa. */
export const settledLabel = (amount: number, waived: number) => (waived === 0 ? 'Lunas' : waived >= amount ? 'Dibebaskan' : 'Selesai, sebagian dibebaskan');
