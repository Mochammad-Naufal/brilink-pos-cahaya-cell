import type pg from 'pg';

/**
 * Memberi kasir jendela kerja yang sedang berlaku (jadwal lama dibatalkan dulu), supaya "Absen & Buka Shift" boleh.
 * Dipakai tes yang bukan tentang jadwal. Panggil lagi sebelum membuka shift untuk kedua kalinya, karena satu penugasan
 * hanya bisa dipakai membuka satu shift.
 */
export async function grantNow(pool: pg.Pool, cashierId: string, opts: { startOffset?: string; endOffset?: string } = {}): Promise<string> {
  const { rows: ref } = await pool.query<{ business_id: string; outlet_id: string; owner_id: string }>(
    `SELECT u.business_id, u.outlet_id, (SELECT id FROM users WHERE role = 'OWNER' ORDER BY created_at LIMIT 1) owner_id FROM users u WHERE u.id = $1`,
    [cashierId],
  );
  await pool.query(`UPDATE shift_assignments SET cancelled_at = now(), cancelled_by_user_id = $2 WHERE cashier_user_id = $1 AND cancelled_at IS NULL`, [cashierId, ref[0].owner_id]);
  const { rows } = await pool.query<{ id: string }>(
    `INSERT INTO shift_assignments (business_id, outlet_id, cashier_user_id, name, work_date, start_at, end_at, source, note, created_by_user_id)
     VALUES ($1, $2, $3, 'Uji', current_date, now() + $5::interval, now() + $6::interval, 'AD_HOC', 'uji', $4) RETURNING id`,
    [ref[0].business_id, ref[0].outlet_id, cashierId, ref[0].owner_id, opts.startOffset ?? '-1 hour', opts.endOffset ?? '2 hours'],
  );
  return rows[0].id;
}
