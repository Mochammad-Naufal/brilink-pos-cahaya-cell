import { seedBase } from './base.js';
import { withTransaction } from './db.js';

await withTransaction(async (db) => {
  const ids = await seedBase(db);
  console.log('Seed dasar selesai.');
  console.log(`  Bisnis : ${ids.businessId}`);
  console.log(`  Outlet : ${ids.outletId}`);
  console.log(`  Owner  : ${process.env.SEED_OWNER_USERNAME} (wajib ganti sandi saat login pertama)`);
});
