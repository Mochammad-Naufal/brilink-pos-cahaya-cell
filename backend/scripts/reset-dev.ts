// Menghapus SELURUH isi database lalu membuat schema kosong. HANYA untuk pengembangan/uji coba.
import pg from 'pg';
import { connectionString } from '../prisma/seed/db.js';

if (process.env.NODE_ENV === 'production') {
  console.error('DITOLAK: reset database tidak boleh dijalankan di produksi.');
  process.exit(1);
}
if (process.argv[2] !== '--yes') {
  console.error('Perintah ini MENGHAPUS SEMUA DATA. Jalankan dengan: npm run db:reset -- --yes');
  process.exit(1);
}
const pool = new pg.Pool({ connectionString: connectionString(), max: 1 });
await pool.query('DROP SCHEMA IF EXISTS public CASCADE');
await pool.query('DROP SCHEMA IF EXISTS drizzle CASCADE');
await pool.query('CREATE SCHEMA public');
await pool.end();
console.log('Database dikosongkan. Lanjutkan: npm run db:migrate lalu npm run db:seed');
