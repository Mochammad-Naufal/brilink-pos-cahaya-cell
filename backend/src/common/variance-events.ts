import type { Queryable } from '../database/database.service.js';

export type ShiftVarianceEvent =
  | 'DETECTED' | 'MONITORING' | 'CONFIRMED_CASHIER' | 'NOT_CASHIER_FAULT'
  | 'RECOUNT_REQUESTED' | 'RECOUNT_CANCELLED' | 'RECOUNT_MATCHED' | 'RECOUNT_DIFFERENT' | 'RECOUNT_APPLIED' | 'RECOUNT_DISMISSED'
  | 'CASHIER_ACKNOWLEDGED' | 'CASHIER_OBJECTED' | 'SETTLED_PAID' | 'SETTLED_SALARY' | 'SETTLED_WAIVED' | 'SETTLEMENT_REVERSED'
  | 'SALARY_PLANNED' | 'SALARY_PLAN_CANCELLED';
export type ReconVarianceEvent = 'DETECTED' | 'APPROVED' | 'DISMISSED';

export interface VarianceEventInput {
  businessId: string;
  outletId: string;
  /** Satu dari dua: kejadian milik shift atau milik pencocokan saldo. */
  shiftId?: string;
  /** Untuk kejadian milik shift: selisih saat buka atau saat tutup (bawaan CLOSING). */
  phase?: 'OPENING' | 'CLOSING';
  reconciliationId?: string;
  eventType: ShiftVarianceEvent | ReconVarianceEvent;
  cashierUserId?: string | null;
  /** Null bila dilakukan sistem (shift ditutup otomatis). */
  actorUserId?: string | null;
  /** Total selisih bertanda (negatif = kurang). */
  amount: number;
  detail?: string | null;
  note?: string | null;
  journalId?: string | null;
  occurredAt?: Date;
}

/**
 * Menambah satu baris Riwayat Selisih. Wajib dipanggil di dalam transaksi database yang sama dengan kejadiannya
 * (tutup shift, tinjauan Owner, setuju/abaikan pencocokan) supaya tidak ada kejadian tanpa riwayat. Tabelnya append-only.
 */
export async function recordVarianceEvent(db: Queryable, e: VarianceEventInput): Promise<void> {
  const source = !e.shiftId ? 'RECONCILIATION' : e.phase === 'OPENING' ? 'SHIFT_OPENING' : 'SHIFT';
  await db.query(
    `INSERT INTO variance_events
       (business_id, outlet_id, source, shift_id, reconciliation_id, event_type, cashier_user_id, actor_user_id, amount, detail, note, journal_id, occurred_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, COALESCE($13, now()))`,
    [
      e.businessId, e.outletId, source, e.shiftId ?? null, e.reconciliationId ?? null, e.eventType, e.cashierUserId ?? null, e.actorUserId ?? null,
      e.amount, e.detail ?? null, e.note?.trim() || null, e.journalId ?? null, e.occurredAt ?? null,
    ],
  );
}

/** Teks ringkas "Laci kurang 20000, BRI lebih 5000" dari daftar selisih per rekening. */
export function describeVariance(lines: Array<{ name: string; variance: number }>): string | null {
  const parts = lines.filter((l) => l.variance !== 0).map((l) => `${l.name} ${l.variance < 0 ? 'kurang' : 'lebih'} ${Math.abs(l.variance)}`);
  return parts.length > 0 ? parts.join(', ') : null;
}
