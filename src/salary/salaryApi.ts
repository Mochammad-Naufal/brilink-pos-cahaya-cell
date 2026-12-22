import { apiJson } from '../auth/api.ts';

export interface SalaryCut { phase: 'OPENING' | 'CLOSING'; occurredAt: string; amount: number }
export interface SalarySlip { id: string; /** YYYY-MM */ period: string; grossAmount: number; deduction: number; netAmount: number; note: string | null; paidAt: string; cuts: SalaryCut[] }
export interface SalaryPayment extends SalarySlip { accountName: string; reversedAt: string | null; reversalReason: string | null }
export interface SalaryRate { amount: number; effectiveMonth: string; createdAt: string }
export interface OwnerSalary {
  month: string; current: SalaryRate | null; upcoming: SalaryRate[]; rates: SalaryRate[]; rateMonths: string[];
  unpaid: { period: string; amount: number }[]; payments: SalaryPayment[]; debtRemaining: number; debtPlanned: number;
  accounts: { id: string; name: string; balance: number }[];
}

export const salaryApi = {
  forCashier: (id: string) => apiJson<OwnerSalary>(`/owner/cashiers/${id}/salary`),
  setRate: (id: string, amount: number, effectiveMonth: string) => apiJson<OwnerSalary>(`/owner/cashiers/${id}/salary/rates`, { method: 'POST', body: { amount, effectiveMonth } }),
  pay: (id: string, b: { idempotencyKey: string; period: string; grossAmount: number; deduction: number; accountId: string; note?: string }) =>
    apiJson<OwnerSalary>(`/owner/cashiers/${id}/salary/payments`, { method: 'POST', body: b }),
  reverse: (paymentId: string, reason: string) => apiJson<OwnerSalary>(`/owner/salary-payments/${paymentId}/reverse`, { method: 'POST', body: { reason } }),
  mine: () => apiJson<{ slips: SalarySlip[] }>('/cashier/salary'),
};

/** "2026-12" menjadi "Desember 2026". */
export const monthLabel = (m: string) => new Date(`${m}-01T00:00:00Z`).toLocaleDateString('id-ID', { month: 'long', year: 'numeric', timeZone: 'UTC' });
/** Sama dengan batas di server: potongan paling banyak setengah gaji. */
export const maxDeduction = (gross: number) => Math.floor(gross / 2);
const day = (iso: string) => new Date(iso).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', timeZone: 'Asia/Jakarta' });
export const cutText = (c: SalaryCut) => `Selisih ${c.phase === 'OPENING' ? 'buka' : 'tutup'} shift ${day(c.occurredAt)}`;
