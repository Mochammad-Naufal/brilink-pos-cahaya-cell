import { AUTO_CLOSE_AFTER_HOURS } from '../schedule/schedule.constants.js';
import type { DatabaseService } from '../database/database.service.js';
import { writeAudit } from './audit.js';
import { recordVarianceEvent } from './variance-events.js';

/**
 * Menutup otomatis shift yang masih terbuka lebih dari AUTO_CLOSE_AFTER_HOURS jam setelah jam selesai jadwalnya.
 * Tidak ada hitung kas dan tidak ada jurnal selisih: saldo laci tetap menurut pembukuan, dan shift ditandai (close_type = AUTO)
 * agar muncul di lonceng dan pop-up Dashboard Owner. Waktu tutup dicatat sebagai batasnya (jam selesai + 8 jam), bukan waktu sapuan.
 *
 * Dipanggil secara malas (sebelum kasir membuka/menutup shift atau mencatat transaksi, dan saat Owner membuka pemantauan)
 * serta berkala oleh ShiftSweeper. Aman dipanggil berulang dan bersamaan.
 */
export async function sweepOverdueShifts(db: DatabaseService, cashierUserId?: string): Promise<number> {
  return db.transaction(async (tx) => {
    const { rows } = await tx.query<{ id: string; business_id: string; outlet_id: string; cashier_user_id: string; assignment_id: string; closed_at: Date }>(
      `UPDATE shifts s
          SET status = 'CLOSED', close_type = 'AUTO', closed_at = GREATEST(a.end_at + make_interval(hours => $1::int), s.opened_at), updated_at = now()
         FROM shift_assignments a
        WHERE s.assignment_id = a.id AND s.status = 'OPEN'
          AND a.end_at + make_interval(hours => $1::int) <= now()
          AND ($2::uuid IS NULL OR s.cashier_user_id = $2)
        RETURNING s.id, s.business_id, s.outlet_id, s.cashier_user_id, s.assignment_id, s.closed_at`,
      [AUTO_CLOSE_AFTER_HOURS, cashierUserId ?? null],
    );
    for (const r of rows) {
      await writeAudit(tx, {
        businessId: r.business_id, actorUserId: r.cashier_user_id, action: 'shift.auto_close', entityType: 'shift', entityId: r.id,
        newValues: { reason: 'Tidak ditutup lebih dari batas setelah jam selesai jadwal', closedAt: r.closed_at, assignmentId: r.assignment_id },
      });
      await recordVarianceEvent(tx, {
        businessId: r.business_id, outletId: r.outlet_id, shiftId: r.id, eventType: 'DETECTED', cashierUserId: r.cashier_user_id, actorUserId: null,
        amount: 0, detail: 'Ditutup otomatis oleh sistem: kasir tidak menutup shift', occurredAt: r.closed_at,
      });
    }
    return rows.length;
  });
}
