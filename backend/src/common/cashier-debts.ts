import type { Queryable } from '../database/database.service.js';
import { postJournal, systemCoaId } from './ledger.js';

/** Sisa tanggungan = nominal dikurangi penyelesaian yang tidak dibatalkan. Dipakai dengan alias tabel cashier_debts. */
export const debtRemainingSql = (alias: string) =>
  `(${alias}.amount - COALESCE((SELECT sum(x.amount) FROM cashier_debt_settlements x WHERE x.debt_id = ${alias}.id AND x.reversed_at IS NULL), 0))`;

/**
 * Selisih kurang yang dikonfirmasi sebagai selisih kasir berpindah dari biaya toko (5101) menjadi piutang kasir (1301-K).
 * Dipanggil di transaksi yang sama dengan keputusan Owner. Selisih lebih atau nol tidak menimbulkan tanggungan.
 */
export async function openCashierDebt(
  tx: Queryable,
  actor: { userId: string; businessId: string },
  o: { outletId: string; cashierUserId: string; shiftId: string; phase: 'OPENING' | 'CLOSING'; variance: number },
): Promise<void> {
  if (o.variance >= 0) return;
  const amount = -o.variance;
  const { rows } = await tx.query<{ id: string }>(`SELECT gen_random_uuid() id`);
  const id = rows[0].id;
  const [receivable, variance] = [await systemCoaId(tx, actor.businessId, 'CASHIER_RECEIVABLE'), await systemCoaId(tx, actor.businessId, 'VARIANCE')];
  const description = `Selisih ${o.phase === 'OPENING' ? 'buka' : 'tutup'} shift menjadi tanggungan kasir`;
  const { journalId } = await postJournal(tx, {
    businessId: actor.businessId, outletId: o.outletId, kind: 'ADJUSTMENT', source: 'CASHIER_DEBT', sourceId: id, description, actorUserId: actor.userId,
    lines: [{ coaId: receivable, side: 'DEBIT', amount, description }, { coaId: variance, side: 'CREDIT', amount, description }],
  });
  await tx.query(
    `INSERT INTO cashier_debts (id, business_id, outlet_id, cashier_user_id, shift_id, phase, amount, journal_id, created_by_user_id) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
    [id, actor.businessId, o.outletId, o.cashierUserId, o.shiftId, o.phase, amount, journalId, actor.userId],
  );
}

/** Kelebihan gaji yang masih harus dipotong dari gaji berikutnya: dari koreksi gaji, dikurangi yang sudah dipotong. */
export const salaryOverpaidSql = (cashier: string) =>
  `(COALESCE((SELECT sum(sc.overpay_delta) FROM salary_corrections sc JOIN salary_payments sp ON sp.id = sc.payment_id WHERE sp.cashier_user_id = ${cashier}), 0)
    - COALESCE((SELECT sum(sp.overpay_deduction) FROM salary_payments sp WHERE sp.cashier_user_id = ${cashier} AND sp.reversed_at IS NULL), 0))`;
