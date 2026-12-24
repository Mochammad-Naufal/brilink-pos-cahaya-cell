import { apiJson } from '../auth/api.ts';

export interface SalaryCut { phase: 'OPENING' | 'CLOSING'; occurredAt: string; amount: number }
export interface SalaryCorrectionBase {
  id: string; seq: number; number: string; at: string; reason: string; seenAt: string | null;
  grossBefore: number; deductionBefore: number; handedBefore: number; grossAfter: number; deductionAfter: number;
  /** Uang yang ternyata diserahkan sebelum koreksi ini. */
  handedActual: number; handedAfter: number;
  settlement: 'NONE' | 'PAID_NOW' | 'RETURNED_NOW' | 'NEXT_SALARY'; cashAmount: number; overpayDelta: number;
}
export interface SalaryCorrection extends SalaryCorrectionBase { by: string; accountName: string | null }
export interface SalarySlip {
  id: string; /** YYYY-MM */ period: string; number: string;
  /** Angka yang berlaku sekarang; angka pertama ada di `original`. */
  grossAmount: number; deduction: number; overpayDeduction: number; netAmount: number;
  original: { grossAmount: number; deduction: number; netAmount: number };
  note: string | null; paidAt: string; cuts: SalaryCut[]; corrections: SalaryCorrectionBase[];
  reversedAt: string | null; reversalReason: string | null; reversalSeenAt: string | null;
}
export interface SalaryPayment extends SalarySlip {
  corrections: SalaryCorrection[]; accountName: string; paidBy: string; reversedBy: string | null; reversalNumber: string | null;
  /** Uang yang menurut catatan sudah di tangan kasir. */
  handed: number;
  /** Kasnya sudah dihitung sejak gaji dibayar: dikoreksi, tidak bisa dibatalkan. */
  locked: boolean;
}
export interface SalaryRate { amount: number; effectiveMonth: string; createdAt: string }
export interface OwnerSalary {
  month: string; current: SalaryRate | null; upcoming: SalaryRate[]; rates: SalaryRate[]; rateMonths: string[];
  unpaid: { period: string; amount: number }[]; payments: SalaryPayment[]; debtRemaining: number; debtPlanned: number; overpaid: number;
  accounts: { id: string; name: string; balance: number }[];
}
export interface CorrectionInput {
  idempotencyKey: string; expectedCorrections: number; grossAmount: number; deduction: number; handedAmount: number;
  overpaid?: 'RETURNED_NOW' | 'NEXT_SALARY'; accountId?: string; reason: string;
}
export interface SalaryChange { id: string; kind: 'CORRECTED' | 'CANCELLED'; period: string }

export const salaryApi = {
  forCashier: (id: string) => apiJson<OwnerSalary>(`/owner/cashiers/${id}/salary`),
  setRate: (id: string, amount: number, effectiveMonth: string) => apiJson<OwnerSalary>(`/owner/cashiers/${id}/salary/rates`, { method: 'POST', body: { amount, effectiveMonth } }),
  pay: (id: string, b: { idempotencyKey: string; period: string; grossAmount: number; deduction: number; overpayDeduction: number; accountId: string; note?: string }) =>
    apiJson<OwnerSalary>(`/owner/cashiers/${id}/salary/payments`, { method: 'POST', body: b }),
  reverse: (paymentId: string, reason: string) => apiJson<OwnerSalary>(`/owner/salary-payments/${paymentId}/reverse`, { method: 'POST', body: { reason } }),
  correct: (paymentId: string, b: CorrectionInput) => apiJson<OwnerSalary>(`/owner/salary-payments/${paymentId}/corrections`, { method: 'POST', body: b }),
  mine: () => apiJson<{ slips: SalarySlip[] }>('/cashier/salary'),
  changes: () => apiJson<{ changes: SalaryChange[] }>('/cashier/salary/changes'),
  markSeen: (ids: string[]) => apiJson<{ changes: SalaryChange[] }>('/cashier/salary/seen', { method: 'POST', body: { ids } }),
};

/** Sama dengan batas di server. */
export const MIN_REASON = 10;
/** "2026-12" menjadi "Desember 2026". */
export const monthLabel = (m: string) => new Date(`${m}-01T00:00:00Z`).toLocaleDateString('id-ID', { month: 'long', year: 'numeric', timeZone: 'UTC' });
/** Sama dengan batas di server: semua potongan paling banyak setengah gaji. */
export const maxDeduction = (gross: number) => Math.floor(gross / 2);
const day = (iso: string) => new Date(iso).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', timeZone: 'Asia/Jakarta' });
export const cutText = (c: SalaryCut) => `Selisih ${c.phase === 'OPENING' ? 'buka' : 'tutup'} shift ${day(c.occurredAt)}`;
/** "25 Des 2026, 09.00" */
export const stampText = (iso: string) => new Date(iso).toLocaleString('id-ID', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Jakarta' });
const rp = (n: number) => `Rp${n.toLocaleString('id-ID')}`;

/** Apa saja yang berubah pada satu koreksi, dalam kalimat biasa. `accountName` hanya ada di sisi Owner. */
export function correctionLines(c: SalaryCorrectionBase & { accountName?: string | null }): string[] {
  const out: string[] = [];
  if (c.grossBefore !== c.grossAfter) out.push(`Gaji ${rp(c.grossBefore)} menjadi ${rp(c.grossAfter)}`);
  if (c.deductionBefore !== c.deductionAfter) out.push(`Potongan tanggungan ${rp(c.deductionBefore)} menjadi ${rp(c.deductionAfter)}`);
  if (c.handedBefore !== c.handedActual) out.push(`Uang yang diserahkan tercatat ${rp(c.handedBefore)}, sebenarnya ${rp(c.handedActual)}`);
  if (c.settlement === 'PAID_NOW') out.push(`Kekurangan ${rp(c.cashAmount)} dibayarkan ke kasir${c.accountName ? ` dari ${c.accountName}` : ''}`);
  if (c.settlement === 'RETURNED_NOW') out.push(`Kelebihan ${rp(c.cashAmount)} dikembalikan kasir${c.accountName ? ` ke ${c.accountName}` : ''}`);
  if (c.overpayDelta > 0) out.push(`Kelebihan ${rp(c.overpayDelta)} dipotong dari gaji berikutnya`);
  if (c.overpayDelta < 0) out.push(`Kelebihan yang akan dipotong berkurang ${rp(-c.overpayDelta)}`);
  return out;
}
