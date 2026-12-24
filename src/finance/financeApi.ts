import { apiJson } from '../auth/api.ts';

export type Kind = 'INCOME' | 'EXPENSE';
export interface FinanceCategory { id: string; kind: Kind; name: string; isActive: boolean; entryCount: number }
export interface FinanceEntry {
  id: string; kind: Kind; categoryName: string; accountName: string; amount: number; entryDate: string; note: string | null;
  status: 'POSTED' | 'REVERSED'; reversedAt: string | null; reversalReason: string | null; createdAt: string; createdBy: string;
}
export interface ReportLine { code: string; name: string; type: 'REVENUE' | 'EXPENSE'; amount: number }
export interface FinanceReport {
  from: string; to: string; revenue: ReportLine[]; expense: ReportLine[]; totalRevenue: number; totalExpense: number; net: number;
  /** Fee luar + komisi BRI - fee dalam. */
  grossProfit: number;
  /** Rincian baris selisih: short - over - claimed + waived + salaryFix = yang ditanggung toko. Null bila tidak ada selisih di periode ini. */
  variance: { short: number; over: number; claimed: number; waived: number; /** Pembetulan dari koreksi gaji yang salah ketik. */ salaryFix: number } | null;
  /** Sisa tanggungan kasir saat ini (bukan per periode). */
  receivables: { cashierId: string; name: string; remaining: number; /** Kelebihan gaji yang belum dipotong. */ overpaid: number }[];
}

export const financeApi = {
  categories: () => apiJson<FinanceCategory[]>('/finance/categories'),
  createCategory: (b: { kind: Kind; name: string }) => apiJson<FinanceCategory>('/finance/categories', { method: 'POST', body: b }),
  updateCategory: (id: string, b: Partial<{ name: string; isActive: boolean }>) =>
    apiJson<FinanceCategory>(`/finance/categories/${id}`, { method: 'PATCH', body: b }),
  entries: (from: string, to: string, kind?: Kind) =>
    apiJson<FinanceEntry[]>(`/finance/entries?from=${from}&to=${to}${kind ? `&kind=${kind}` : ''}`),
  createEntry: (b: { kind: Kind; categoryId: string; accountId: string; amount: number; entryDate?: string; note?: string }) =>
    apiJson<{ id: string; balanceAfter: number }>('/finance/entries', { method: 'POST', body: b }),
  reverseEntry: (id: string, reason: string) => apiJson<{ id: string }>(`/finance/entries/${id}/reverse`, { method: 'POST', body: { reason } }),
  report: (from: string, to: string) => apiJson<FinanceReport>(`/finance/report?from=${from}&to=${to}`),
};
