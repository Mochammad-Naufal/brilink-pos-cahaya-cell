// Penolong seed memakai driver `pg` langsung (tanpa Prisma Client) agar bisa dijalankan
// sebelum/tanpa `prisma generate`. Logika posting jurnal produksi ada di layanan NestJS (Tahap 4).
import pg from 'pg';

try {
  process.loadEnvFile();
} catch {
  // .env tidak wajib; variabel bisa datang dari lingkungan
}

export type Db = pg.PoolClient;

export function connectionString(): string {
  const url = process.env.DIRECT_URL || process.env.DATABASE_URL;
  if (!url) throw new Error('DIRECT_URL atau DATABASE_URL belum diisi di backend/.env');
  return url;
}

export async function withTransaction<T>(fn: (db: Db) => Promise<T>): Promise<T> {
  const pool = new pg.Pool({ connectionString: connectionString(), max: 1 });
  const db = await pool.connect();
  try {
    await db.query('BEGIN');
    const result = await fn(db);
    await db.query('COMMIT');
    return result;
  } catch (error) {
    await db.query('ROLLBACK');
    throw error;
  } finally {
    db.release();
    await pool.end();
  }
}

/** Nomor dokumen berurutan per bisnis, aman terhadap proses bersamaan (row lock). */
export async function nextNumber(db: Db, businessId: string, prefix: string, period: string): Promise<string> {
  const key = `${prefix}-${period}`;
  const { rows } = await db.query<{ last_value: number }>(
    `INSERT INTO document_counters (business_id, counter_key, last_value, updated_at)
     VALUES ($1, $2, 1, now())
     ON CONFLICT (business_id, counter_key)
     DO UPDATE SET last_value = document_counters.last_value + 1, updated_at = now()
     RETURNING last_value`,
    [businessId, key],
  );
  return `${key}-${String(rows[0].last_value).padStart(4, '0')}`;
}
