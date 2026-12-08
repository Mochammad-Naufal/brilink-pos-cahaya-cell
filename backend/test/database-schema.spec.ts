// Tes pengaman integritas database. Hanya berjalan bila TEST_DATABASE_URL diisi,
// ke database yang sudah dimigrasi + di-seed demo (npm run db:migrate && npm run seed:demo).
// Setiap tes berjalan di dalam transaksi yang selalu di-ROLLBACK, jadi data tidak berubah.
import pg from 'pg';
import { afterAll, beforeAll, beforeEach, afterEach, describe, expect, it } from 'vitest';
import { checkIntegrity } from '../scripts/check-integrity.js';

const url = process.env.TEST_DATABASE_URL;

describe.skipIf(!url)('Skema database: pengaman integritas', () => {
  let pool: pg.Pool;
  let db: pg.PoolClient;
  const f = {} as Record<string, string>;

  beforeAll(async () => {
    pool = new pg.Pool({ connectionString: url, max: 2 });
    const q = async (sql: string) => (await pool.query(sql)).rows[0] as Record<string, string>;
    f.businessId = (await q(`SELECT id FROM businesses LIMIT 1`)).id;
    f.outletId = (await q(`SELECT id FROM outlets LIMIT 1`)).id;
    f.ownerId = (await q(`SELECT id FROM users WHERE role='OWNER' LIMIT 1`)).id;
    f.kasirId = (await q(`SELECT id FROM users WHERE username='kasir_demo_1'`)).id;
    f.kasir2Id = (await q(`SELECT id FROM users WHERE username='kasir_demo_2'`)).id;
    f.drawerId = (await q(`SELECT id FROM operational_accounts WHERE name='Laci Kasir Demo Satu'`)).id;
    f.drawer2Id = (await q(`SELECT id FROM operational_accounts WHERE name='Laci Kasir Demo Dua'`)).id;
    f.briId = (await q(`SELECT id FROM operational_accounts WHERE name='BRI Agen 1'`)).id;
    f.mainId = (await q(`SELECT id FROM operational_accounts WHERE category='MAIN_CASH'`)).id;
    f.serviceId = (await q(`SELECT id FROM service_types WHERE code='TARIK_TUNAI'`)).id;
    f.feeCoaId = (await q(`SELECT id FROM chart_of_accounts WHERE code='4101'`)).id;
    f.briCoaId = (await q(`SELECT coa_account_id AS id FROM operational_accounts WHERE name='BRI Agen 1'`)).id;
  });
  afterAll(async () => pool.end());
  beforeEach(async () => {
    db = await pool.connect();
    await db.query('BEGIN');
  });
  afterEach(async () => {
    await db.query('ROLLBACK');
    db.release();
  });

  /** Menjalankan aksi yang HARUS ditolak oleh aturan integritas (kode error 23xxx), lalu memulihkan transaksi. */
  async function mustBeRejected(action: () => Promise<unknown>): Promise<void> {
    await db.query('SAVEPOINT uji');
    try {
      await action();
    } catch (error) {
      await db.query('ROLLBACK TO SAVEPOINT uji');
      const code = (error as { code?: string }).code ?? '';
      expect(code, `ditolak tapi bukan oleh aturan integritas: ${(error as Error).message}`).toMatch(/^23/);
      return;
    }
    throw new Error('Seharusnya ditolak database, tetapi berhasil disimpan');
  }
  const rejects = (sql: string, params: unknown[] = []) => mustBeRejected(() => db.query(sql, params));

  async function newJournal(total = 100000): Promise<string> {
    const { rows } = await db.query(
      `INSERT INTO journal_entries (business_id, outlet_id, journal_number, entry_date, kind, source_type, description, total_amount, created_by_user_id)
       VALUES ($1,$2,'JRN-TEST-' || gen_random_uuid(), CURRENT_DATE,'STANDARD','TRANSACTION','tes',$3,$4) RETURNING id`,
      [f.businessId, f.outletId, total, f.ownerId],
    );
    return rows[0].id;
  }
  async function newShift(cashier = f.kasirId, drawer = f.drawerId, status = 'OPEN'): Promise<string> {
    const closed = status === 'CLOSED' ? 'now()' : 'NULL';
    const { rows } = await db.query(
      `INSERT INTO shifts (business_id, outlet_id, cashier_user_id, cash_drawer_account_id, status, closed_at, opening_cash, updated_at)
       VALUES ($1,$2,$3,$4,$5::"ShiftStatus",${closed},0,now()) RETURNING id`,
      [f.businessId, f.outletId, cashier, drawer, status],
    );
    return rows[0].id;
  }
  async function newTx(shiftId: string, journalId: string, o: Record<string, unknown> = {}): Promise<string> {
    const v = { principal: 100000, std: 5000, actual: 5000, special: false, note: null, method: 'TRANSFER', feeAcc: f.briId, ...o };
    const { rows } = await db.query(
      `INSERT INTO transactions (business_id, outlet_id, shift_id, cashier_user_id, service_type_id, transaction_code, idempotency_key,
         principal_amount, standard_fee, actual_fee, is_special_fee, special_fee_note, fee_payment_method,
         principal_account_id, cash_account_id, fee_account_id, journal_entry_id, updated_at)
       VALUES ($1,$2,$3,$4,$5,'TRX-' || gen_random_uuid(),'k-' || gen_random_uuid(),$6,$7,$8,$9,$10,$11::"FeePaymentMethod",$12,$13,$14,$15,now())
       RETURNING id`,
      [f.businessId, f.outletId, shiftId, f.kasirId, f.serviceId, v.principal, v.std, v.actual, v.special, v.note, v.method, f.briId, f.drawerId, v.feeAcc, journalId],
    );
    return rows[0].id;
  }

  it('transaksi yang sah bisa disimpan (kontrol positif)', async () => {
    const tx = await newTx(await newShift(), await newJournal());
    expect(tx).toBeTruthy();
  });

  it('buku besar, jurnal, dan audit log tidak bisa diubah atau dihapus', async () => {
    await rejects(`UPDATE ledger_entries SET amount = amount + 1`);
    await rejects(`DELETE FROM ledger_entries`);
    await rejects(`UPDATE journal_entries SET description = 'x'`);
    await rejects(`DELETE FROM journal_entries`);
    await db.query(`INSERT INTO audit_logs (business_id, action, entity_type) VALUES ($1,'tes','tes')`, [f.businessId]);
    await rejects(`UPDATE audit_logs SET action = 'x'`);
    await rejects(`DELETE FROM audit_logs`);
  });

  it('kasir wajib punya outlet', async () => {
    await rejects(
      `INSERT INTO users (business_id, username, full_name, role, password_hash, updated_at) VALUES ($1,'kasir_tanpa_outlet','x','CASHIER','h',now())`,
      [f.businessId],
    );
  });

  it('username unik secara global', async () => {
    await rejects(`INSERT INTO users (business_id, username, full_name, role, password_hash, updated_at) VALUES ($1,'owner','x','OWNER','h',now())`, [f.businessId]);
  });

  it('hanya satu sesi aktif per pengguna', async () => {
    const ins = `INSERT INTO user_sessions (user_id, refresh_token_hash, expires_at) VALUES ($1, $2, now() + interval '1 day')`;
    await db.query(ins, [f.kasirId, 'h1']);
    await rejects(ins, [f.kasirId, 'h2']);
  });

  it('hanya satu Kas Induk per outlet', async () => {
    await db.query(`INSERT INTO chart_of_accounts (business_id, code, name, account_type, normal_balance) VALUES ($1,'1999','x','ASSET','DEBIT')`, [f.businessId]);
    const coa = (await db.query(`SELECT id FROM chart_of_accounts WHERE code='1999'`)).rows[0].id;
    await rejects(
      `INSERT INTO operational_accounts (business_id, outlet_id, coa_account_id, category, name, updated_at) VALUES ($1,$2,$3,'MAIN_CASH','Kas Induk 2',now())`,
      [f.businessId, f.outletId, coa],
    );
  });

  it('laci kasir wajib punya pemilik; rekening bank tidak boleh punya pemilik', async () => {
    await db.query(`INSERT INTO chart_of_accounts (business_id, code, name, account_type, normal_balance) VALUES ($1,'1998','x','ASSET','DEBIT')`, [f.businessId]);
    const coa = (await db.query(`SELECT id FROM chart_of_accounts WHERE code='1998'`)).rows[0].id;
    await rejects(
      `INSERT INTO operational_accounts (business_id, outlet_id, coa_account_id, category, name, updated_at) VALUES ($1,$2,$3,'CASH_DRAWER','Laci Yatim',now())`,
      [f.businessId, f.outletId, coa],
    );
  });

  it('akun COA: tipe dan saldo normal harus cocok', async () => {
    await rejects(`INSERT INTO chart_of_accounts (business_id, code, name, account_type, normal_balance) VALUES ($1,'9001','x','ASSET','CREDIT')`, [f.businessId]);
  });

  it('satu shift terbuka per kasir dan per laci', async () => {
    await newShift(f.kasirId, f.drawerId);
    await rejects(
      `INSERT INTO shifts (business_id, outlet_id, cashier_user_id, cash_drawer_account_id, opening_cash, updated_at) VALUES ($1,$2,$3,$4,0,now())`,
      [f.businessId, f.outletId, f.kasirId, f.drawer2Id],
    );
    await rejects(
      `INSERT INTO shifts (business_id, outlet_id, cashier_user_id, cash_drawer_account_id, opening_cash, updated_at) VALUES ($1,$2,$3,$4,0,now())`,
      [f.businessId, f.outletId, f.kasir2Id, f.drawerId],
    );
  });

  it('shift tertutup wajib punya waktu tutup', async () => {
    await rejects(
      `INSERT INTO shifts (business_id, outlet_id, cashier_user_id, cash_drawer_account_id, status, opening_cash, updated_at) VALUES ($1,$2,$3,$4,'CLOSED',0,now())`,
      [f.businessId, f.outletId, f.kasirId, f.drawerId],
    );
  });

  it('selisih penutupan wajib bernilai benar dan berkatatan', async () => {
    const shift = await newShift(f.kasirId, f.drawerId, 'CLOSED');
    const ins = `INSERT INTO shift_account_closings (shift_id, operational_account_id, expected_balance, actual_balance, variance, note) VALUES ($1,$2,$3,$4,$5,$6)`;
    await rejects(ins, [shift, f.drawerId, 1000, 900, -50, 'salah hitung']);
    await rejects(ins, [shift, f.drawerId, 1000, 900, -100, null]);
    await db.query(ins, [shift, f.drawerId, 1000, 900, -100, 'uang kembalian kurang']);
  });

  it('aturan fee transaksi dijaga database', async () => {
    const shift = await newShift();
    const journal = await newJournal();
    await mustBeRejected(() => newTx(shift, journal, { method: null })); // fee > 0 tanpa metode bayar
    await mustBeRejected(() => newTx(shift, journal, { actual: 0, method: null, feeAcc: null })); // fee beda dari standar tanpa tanda khusus
    await mustBeRejected(() => newTx(shift, journal, { actual: 0, special: true, note: '  ', method: null, feeAcc: null })); // catatan kosong
    await mustBeRejected(() => newTx(shift, journal, { actual: 4000, special: false })); // fee beda dari standar tanpa tanda khusus
    await expect(newTx(shift, journal, { actual: 0, special: true, note: 'gratis untuk keluarga', method: null, feeAcc: null })).resolves.toBeTruthy();
  });

  it('transaksi tidak bisa dihapus dan kolom finansialnya tidak bisa diubah', async () => {
    const tx = await newTx(await newShift(), await newJournal());
    await rejects(`DELETE FROM transactions WHERE id = $1`, [tx]);
    await rejects(`UPDATE transactions SET principal_amount = 1 WHERE id = $1`, [tx]);
    await rejects(`UPDATE transactions SET actual_fee = 0 WHERE id = $1`, [tx]);
  });

  it('transaksi yang dibalik wajib punya jurnal pembalik, alasan, dan pelaku', async () => {
    const tx = await newTx(await newShift(), await newJournal());
    await rejects(`UPDATE transactions SET status = 'REVERSED' WHERE id = $1`, [tx]);
  });

  it('jurnal: total harus > 0, dan pembalik wajib menunjuk jurnal asal', async () => {
    await rejects(
      `INSERT INTO journal_entries (business_id, journal_number, entry_date, kind, source_type, description, total_amount, created_by_user_id)
       VALUES ($1,'JRN-X1',CURRENT_DATE,'STANDARD','TRANSACTION','x',0,$2)`, [f.businessId, f.ownerId]);
    await rejects(
      `INSERT INTO journal_entries (business_id, journal_number, entry_date, kind, source_type, description, total_amount, created_by_user_id)
       VALUES ($1,'JRN-X2',CURRENT_DATE,'REVERSAL','TRANSACTION_REVERSAL','x',10,$2)`, [f.businessId, f.ownerId]);
  });

  it('satu jurnal hanya boleh dibalik satu kali', async () => {
    const original = await newJournal();
    const ins = `INSERT INTO journal_entries (business_id, journal_number, entry_date, kind, source_type, reverses_journal_id, description, total_amount, created_by_user_id)
                 VALUES ($1,$2,CURRENT_DATE,'REVERSAL','TRANSACTION_REVERSAL',$3,'balik',100000,$4)`;
    await db.query(ins, [f.businessId, 'JRN-R1', original, f.ownerId]);
    await rejects(ins, [f.businessId, 'JRN-R2', original, f.ownerId]);
  });

  it('buku besar: nominal > 0 dan saldo berjalan wajib untuk baris rekening', async () => {
    const j = await newJournal();
    const ins = `INSERT INTO ledger_entries (business_id, journal_entry_id, coa_account_id, operational_account_id, side, amount, running_balance_after, occurred_at)
                 VALUES ($1,$2,$3,$4,'DEBIT',$5,$6,now())`;
    await rejects(ins, [f.businessId, j, f.briCoaId, f.briId, 0, 0]);
    await rejects(ins, [f.businessId, j, f.briCoaId, f.briId, 100, null]);
  });

  it('transfer internal: sumber dan tujuan tidak boleh sama', async () => {
    const j = await newJournal();
    await rejects(
      `INSERT INTO account_transfers (business_id, outlet_id, transfer_number, source_account_id, destination_account_id, amount, journal_entry_id, idempotency_key, created_by_user_id)
       VALUES ($1,$2,'TRF-X',$3,$3,1000,$4,'k1',$5)`, [f.businessId, f.outletId, f.mainId, j, f.ownerId]);
  });

  it('kunci idempotensi unik per bisnis (cegah transaksi ganda)', async () => {
    const shift = await newShift();
    const j1 = await newJournal();
    const j2 = await newJournal();
    const ins = (j: string) => db.query(
      `INSERT INTO transactions (business_id, outlet_id, shift_id, cashier_user_id, service_type_id, transaction_code, idempotency_key,
         principal_amount, standard_fee, actual_fee, fee_payment_method, principal_account_id, cash_account_id, fee_account_id, journal_entry_id, updated_at)
       VALUES ($1,$2,$3,$4,$5,'TRX-' || gen_random_uuid(),'kunci-sama',1000,5000,5000,'CASH',$6,$7,$7,$8,now())`,
      [f.businessId, f.outletId, shift, f.kasirId, f.serviceId, f.briId, f.drawerId, j]);
    await ins(j1);
    await mustBeRejected(() => ins(j2));
  });

  it('pengecek integritas mendeteksi saldo yang diubah diam-diam', async () => {
    expect(await checkIntegrity(db)).toEqual([]);
    await db.query(`UPDATE operational_accounts SET current_balance = current_balance + 500 WHERE id = $1`, [f.briId]);
    const violations = await checkIntegrity(db);
    expect(violations.map((x) => x.rule)).toContain('SALDO_SAMA_BUKU_BESAR');
  });
});
