// DATA CONTOH — HANYA UNTUK PENGEMBANGAN/UJI COBA. Menolak berjalan di produksi.
import bcrypt from 'bcryptjs';
import { createFundAccount, postOpeningBalance, seedBase } from './base.js';
import { type Db, withTransaction } from './db.js';

if (process.env.NODE_ENV === 'production') {
  console.error('DITOLAK: seed demo tidak boleh dijalankan di produksi.');
  process.exit(1);
}

const DEMO_PASSWORD = process.env.SEED_DEMO_PASSWORD ?? 'DemoKasir#2026';

async function upsertCashier(db: Db, businessId: string, outletId: string, username: string, fullName: string): Promise<string> {
  const hash = await bcrypt.hash(DEMO_PASSWORD, 12);
  const { rows } = await db.query<{ id: string }>(
    `INSERT INTO users (business_id, outlet_id, username, full_name, role, password_hash, must_change_password, updated_at)
     VALUES ($1, $2, $3, $4, 'CASHIER', $5, false, now())
     ON CONFLICT (username) DO UPDATE SET full_name = EXCLUDED.full_name RETURNING id`,
    [businessId, outletId, username, fullName, hash],
  );
  return rows[0].id;
}

async function accountExists(db: Db, businessId: string, name: string): Promise<boolean> {
  const { rowCount } = await db.query('SELECT 1 FROM operational_accounts WHERE business_id = $1 AND name = $2', [businessId, name]);
  return (rowCount ?? 0) > 0;
}

async function upsertService(
  db: Db,
  businessId: string,
  ownerId: string,
  svc: { code: string; name: string; flow: string; feeFollows: boolean; sort: number; tiers: Array<[number, number | null, number, number?, number?]> },
): Promise<void> {
  const { rows } = await db.query<{ id: string }>(
    `INSERT INTO service_types (business_id, code, name, fund_flow, fee_follows_principal_account, sort_order, updated_at)
     VALUES ($1, $2, $3, $4::"FundFlow", $5, $6, now())
     ON CONFLICT (business_id, code) DO UPDATE SET name = EXCLUDED.name RETURNING id`,
    [businessId, svc.code, svc.name, svc.flow, svc.feeFollows, svc.sort],
  );
  const serviceId = rows[0].id;
  const has = await db.query('SELECT 1 FROM service_fee_tiers WHERE service_type_id = $1', [serviceId]);
  if ((has.rowCount ?? 0) > 0) return;
  for (const [min, max, fee, sysFee = 0, share = 0] of svc.tiers) {
    await db.query(
      `INSERT INTO service_fee_tiers (service_type_id, min_amount, max_amount, fee_amount, system_fee, agent_share, created_by_user_id)
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [serviceId, min, max, fee, sysFee, share, ownerId],
    );
  }
}

await withTransaction(async (db) => {
  const base = await seedBase(db);
  const { businessId, outletId, ownerId, equityCoaId } = base;

  const kasirA = await upsertCashier(db, businessId, outletId, 'kasir_demo_1', 'Kasir Demo Satu');
  const kasirB = await upsertCashier(db, businessId, outletId, 'kasir_demo_2', 'Kasir Demo Dua');

  const funds: Array<{ name: string; category: 'CASH_DRAWER' | 'BANK_ACCOUNT' | 'DIGITAL_ACCOUNT'; institution?: string; cashier?: string; opening: bigint }> = [
    { name: 'Laci Kasir Demo Satu', category: 'CASH_DRAWER', cashier: kasirA, opening: 2_000_000n },
    { name: 'Laci Kasir Demo Dua', category: 'CASH_DRAWER', cashier: kasirB, opening: 2_000_000n },
    { name: 'BRI Agen 1', category: 'BANK_ACCOUNT', institution: 'BRI', opening: 20_000_000n },
    { name: 'BRI Agen 2', category: 'BANK_ACCOUNT', institution: 'BRI', opening: 10_000_000n },
    { name: 'DANA', category: 'DIGITAL_ACCOUNT', institution: 'DANA', opening: 3_000_000n },
  ];
  for (const f of funds) {
    if (await accountExists(db, businessId, f.name)) continue;
    await createFundAccount(db, {
      businessId,
      outletId,
      category: f.category,
      name: f.name,
      institutionName: f.institution,
      cashierUserId: f.cashier,
      openingBalance: f.opening,
      actorUserId: ownerId,
      equityCoaId,
    });
  }
  // Modal awal Kas Induk (hanya bila belum pernah ada saldo)
  const main = await db.query<{ current_balance: string; coa_account_id: string }>(
    'SELECT current_balance, coa_account_id FROM operational_accounts WHERE id = $1',
    [base.mainCashAccountId],
  );
  if (main.rows[0].current_balance === '0') {
    await postOpeningBalance(db, {
      businessId, outletId, accountId: base.mainCashAccountId, coaId: main.rows[0].coa_account_id,
      name: 'Kas Induk', amount: 10_000_000n, actorUserId: ownerId, equityCoaId,
    });
  }

  await upsertService(db, businessId, ownerId, {
    code: 'TARIK_TUNAI', name: 'Tarik Tunai', flow: 'ACCOUNT_IN_CASH_OUT', feeFollows: true, sort: 1,
    tiers: [[0, 500_000, 2_000, 3_000, 1_500], [500_001, 1_000_000, 3_000, 5_000, 2_500], [1_000_001, null, 5_000, 5_000, 2_500]],
  });
  await upsertService(db, businessId, ownerId, {
    code: 'TRANSFER', name: 'Transfer Antar Bank', flow: 'CASH_IN_ACCOUNT_OUT', feeFollows: false, sort: 2,
    tiers: [[0, 500_000, 2_000, 6_500, 3_250], [500_001, 1_000_000, 3_000, 6_500, 3_250], [1_000_001, null, 5_000, 6_500, 3_250]],
  });
  await upsertService(db, businessId, ownerId, {
    code: 'TOPUP_EWALLET', name: 'Top Up E-Wallet', flow: 'CASH_IN_ACCOUNT_OUT', feeFollows: false, sort: 3,
    tiers: [[0, null, 2_500, 0, 0]],
  });
  // Template shift sesuai jam kerja Cahaya Cell (di produksi Owner membuatnya sendiri lewat halaman Jadwal & Absensi)
  for (const [name, start, end] of [['Shift 1', '07:00', '14:00'], ['Shift 2', '14:00', '21:00']] as const) {
    await db.query(
      `INSERT INTO shift_templates (business_id, outlet_id, name, start_time, end_time, updated_at) VALUES ($1, $2, $3, $4::time, $5::time, now())
       ON CONFLICT (outlet_id, lower(name)) DO NOTHING`,
      [businessId, outletId, name, start, end],
    );
  }
  // Jadwal contoh: kedua kasir demo di kedua shift, hari ini sampai 7 hari ke depan (hanya yang belum berakhir) (supaya mudah diuji kapan saja)
  await db.query(
    `INSERT INTO shift_assignments (business_id, outlet_id, cashier_user_id, template_id, name, work_date, start_at, end_at, source, created_by_user_id)
     SELECT $1, t.outlet_id, u.id, t.id, t.name, d, ((d + t.start_time) AT TIME ZONE o.timezone),
            ((d + t.start_time) AT TIME ZONE o.timezone) + (t.end_time - t.start_time), 'SCHEDULE', $2
       FROM shift_templates t JOIN outlets o ON o.id = t.outlet_id
       CROSS JOIN users u
       CROSS JOIN LATERAL generate_series(((now() AT TIME ZONE o.timezone)::date), ((now() AT TIME ZONE o.timezone)::date + 7), interval '1 day') AS g(d)
      WHERE t.outlet_id = $3 AND t.end_time > t.start_time AND u.username IN ('kasir_demo_1', 'kasir_demo_2')
        AND ((d + t.end_time) AT TIME ZONE o.timezone) > now()
     ON CONFLICT DO NOTHING`,
    [businessId, ownerId, outletId],
  );
  console.log('Seed demo selesai. Kasir demo: kasir_demo_1 / kasir_demo_2.');
});
