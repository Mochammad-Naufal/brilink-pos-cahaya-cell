// Pemulihan password Owner yang lupa. Dijalankan manual di komputer yang punya akses ke backend/.env.
// Cara pakai (PowerShell):
//   $env:NEW_OWNER_PASSWORD = "password-sementara-min-10-karakter"
//   npm run owner:reset-password
//   Remove-Item Env:NEW_OWNER_PASSWORD
// Password sementara ini wajib diganti Owner saat login berikutnya. Semua sesi lama dicabut.
import bcrypt from 'bcryptjs';
import pg from 'pg';
import { connectionString } from '../prisma/seed/db.js';

const username = (process.env.OWNER_USERNAME || process.env.SEED_OWNER_USERNAME || 'owner').trim().toLowerCase();
const password = process.env.NEW_OWNER_PASSWORD ?? '';

if (password.length < 10) {
  console.error('NEW_OWNER_PASSWORD wajib diisi (minimal 10 karakter). Lihat petunjuk di bagian atas scripts/reset-owner-password.ts');
  process.exit(1);
}

const pool = new pg.Pool({ connectionString: connectionString(), max: 1 });
try {
  const hash = await bcrypt.hash(password, 12);
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const { rows } = await client.query<{ id: string; business_id: string }>(
      `UPDATE users SET password_hash = $2, must_change_password = true, failed_login_attempts = 0, locked_until = NULL,
              account_status = 'ACTIVE', updated_at = now()
        WHERE username = $1 AND role = 'OWNER' RETURNING id, business_id`,
      [username, hash],
    );
    if (!rows[0]) throw new Error(`Akun Owner dengan username "${username}" tidak ditemukan.`);
    await client.query(`UPDATE user_sessions SET revoked_at = now(), revoke_reason = 'password_reset' WHERE user_id = $1 AND revoked_at IS NULL`, [rows[0].id]);
    await client.query(
      `INSERT INTO audit_logs (business_id, actor_user_id, action, entity_type, entity_id, ip_address)
       VALUES ($1, $2, 'auth.owner_password_recovered', 'user', $3, 'local-script')`,
      [rows[0].business_id, rows[0].id, rows[0].id],
    );
    await client.query('COMMIT');
    console.log(`Password Owner "${username}" sudah direset. Login dengan password sementara tadi, lalu Anda akan diminta menggantinya.`);
  } catch (e) {
    await client.query('ROLLBACK');
    throw e;
  } finally {
    client.release();
  }
} finally {
  await pool.end();
}
