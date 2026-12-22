import type { Queryable } from '../database/database.service.js';
import { postJournal, systemCoaId, type JournalLine, type PostJournalInput } from './ledger.js';

/**
 * Membukukan selisih hitungan ke akun 5101 sehingga saldo buku mengikuti hitungan. Mengembalikan id jurnal, atau null bila tidak ada selisih.
 * `shiftId` hanya diisi bila pergerakannya memang bagian dari shift berjalan (selisih tutup shift).
 */
export async function bookVariance(
  tx: Queryable,
  actor: { userId: string; businessId: string },
  o: {
    outletId: string; source: PostJournalInput['source']; sourceId: string; shiftId?: string | null;
    /** Mis. "pembukaan shift", "hitung ulang laci". */
    label: string;
    lines: Array<{ accountId: string; name: string; variance: number }>;
  },
): Promise<string | null> {
  const diffs = o.lines.filter((l) => l.variance !== 0);
  if (diffs.length === 0) return null;
  const varianceCoa = await systemCoaId(tx, actor.businessId, 'VARIANCE');
  const { rows } = await tx.query<{ id: string; coa_account_id: string }>(`SELECT id, coa_account_id FROM operational_accounts WHERE id = ANY($1::uuid[])`, [diffs.map((l) => l.accountId)]);
  const coaOf = new Map(rows.map((r) => [r.id, r.coa_account_id]));
  const lines = diffs.flatMap((l): JournalLine[] => {
    const amount = Math.abs(l.variance);
    const description = `Selisih ${o.label}: ${l.name}`;
    const account = { coaId: coaOf.get(l.accountId)!, accountId: l.accountId, shiftId: o.shiftId ?? null, amount, description };
    // Kurang (hitungan < buku): beban selisih bertambah, saldo turun. Lebih: sebaliknya.
    return l.variance < 0
      ? [{ coaId: varianceCoa, side: 'DEBIT', amount, description }, { ...account, side: 'CREDIT' }]
      : [{ ...account, side: 'DEBIT' }, { coaId: varianceCoa, side: 'CREDIT', amount, description }];
  });
  return (await postJournal(tx, {
    businessId: actor.businessId, outletId: o.outletId, kind: 'ADJUSTMENT', source: o.source, sourceId: o.sourceId,
    description: `Penyesuaian selisih ${o.label}`, actorUserId: actor.userId, lines,
  })).journalId;
}

/** Setiap kali saldo sebuah kas/rekening disamakan dengan hitungan: buka shift, tutup shift, pencocokan yang disetujui, hitung ulang. */
export const COUNTS_SQL = `
  SELECT o.operational_account_id account_id, s.opened_at counted_at, s.opened_at applied_at, o.actual_balance, 'OPENING' kind, u.full_name counter
    FROM shift_account_openings o JOIN shifts s ON s.id = o.shift_id JOIN users u ON u.id = s.cashier_user_id
  UNION ALL
  SELECT c.operational_account_id, s.closed_at, s.closed_at, c.actual_balance, 'CLOSING', u.full_name
    FROM shift_account_closings c JOIN shifts s ON s.id = c.shift_id JOIN users u ON u.id = s.cashier_user_id
  UNION ALL
  SELECT l.operational_account_id, r.counted_at, CASE WHEN l.variance = 0 THEN r.counted_at ELSE r.reviewed_at END, l.actual_balance, 'RECONCILIATION', u.full_name
    FROM cash_reconciliation_lines l JOIN cash_reconciliations r ON r.id = l.reconciliation_id JOIN users u ON u.id = r.performed_by_user_id
   WHERE l.counted AND (r.status = 'APPROVED' OR l.variance = 0)
  UNION ALL
  SELECT d.drawer_account_id, d.counted_at, COALESCE(d.decided_at, d.counted_at), d.actual_balance, 'RECOUNT', u.full_name
    FROM drawer_recounts d JOIN users u ON u.id = d.cashier_user_id WHERE d.status IN ('MATCHED', 'APPLIED')`;

/**
 * Nama kas/rekening yang saldonya sudah disamakan dengan hitungan LAIN sesudah `since`. Bila ada, selisih dari hitungan lama tidak boleh
 * lagi dibukukan: saldo sudah benar menurut hitungan yang lebih baru, dan membukukannya akan menghitung selisih yang sama dua kali.
 */
export async function countedSince(db: Queryable, accountIds: string[], since: Date): Promise<string[]> {
  const { rows } = await db.query<{ name: string }>(
    `SELECT DISTINCT a.name FROM (${COUNTS_SQL}) x JOIN operational_accounts a ON a.id = x.account_id WHERE x.account_id = ANY($1::uuid[]) AND x.applied_at > $2`,
    [accountIds, since],
  );
  return rows.map((r) => r.name);
}
