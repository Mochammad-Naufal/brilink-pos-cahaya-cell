// Tes operasional kasir (shift, transaksi, tutup shift) ke PostgreSQL sungguhan.
// Hanya berjalan bila TEST_DATABASE_URL diisi. Setiap tes memakai kasir dan rekening baru agar saling terpisah.
import { randomBytes, randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import bcrypt from 'bcryptjs';
import pg from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { checkIntegrity } from '../scripts/check-integrity.js';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { grantNow } from './helpers/schedule.js';
import { openShift } from './helpers/open-shift.js';

const url = process.env.TEST_DATABASE_URL;
const PASSWORD = 'PasswordUji-12345';
const rand = () => randomBytes(4).toString('hex');
const TIERS = [
  { minAmount: 0, maxAmount: 499_999, feeAmount: 5_000 },
  { minAmount: 500_000, maxAmount: 999_999, feeAmount: 7_500 },
  { minAmount: 1_000_000, maxAmount: null, feeAmount: 10_000 },
];

describe.skipIf(!url)('Operasional kasir (e2e)', () => {
  let app: INestApplication;
  let pool: pg.Pool;
  let businessId: string;
  let outletId: string;
  let owner: string;
  let transferId: string; // CASH_IN_ACCOUNT_OUT
  let tarikId: string; // ACCOUNT_IN_CASH_OUT, fee ikut rekening pokok
  let mainCashId: string;
  const http = () => app.getHttpServer();
  const as = (t: string) => ({ Authorization: `Bearer ${t}` });
  const bal = async (id: string) => Number((await pool.query(`SELECT current_balance FROM operational_accounts WHERE id = $1`, [id])).rows[0].current_balance);

  async function loginAs(username: string) {
    return (await request(http()).post('/api/v1/auth/login').send({ username, password: PASSWORD })).body.accessToken as string;
  }
  async function newBank(opening: number, category: 'BANK_ACCOUNT' | 'DIGITAL_ACCOUNT' = 'BANK_ACCOUNT') {
    const res = await request(http()).post('/api/v1/settings/accounts').set(as(owner)).send({ category, name: `Rek ${rand()}`, openingBalance: opening }).expect(201);
    return res.body.id as string;
  }
  async function newCashier(openingCash = 1_000_000) {
    const username = `k_${rand()}`;
    const res = await request(http()).post('/api/v1/settings/cashiers').set(as(owner)).send({ fullName: `Kasir ${username}`, username, openingCash }).expect(201);
    const id = res.body.cashier.id as string;
    await pool.query(`UPDATE users SET password_hash = $2, must_change_password = false WHERE id = $1`, [id, await bcrypt.hash(PASSWORD, 4)]);
    const drawerId = (await pool.query(`SELECT id FROM operational_accounts WHERE cashier_user_id = $1`, [id])).rows[0].id as string;
    await grantNow(pool, id);
    const token = await loginAs(username);
    const c = {
      id, drawerId, token,
      grant: () => grantNow(pool, id),
      open: () => openShift(http, token),
      shift: () => request(http()).get('/api/v1/cashier/shift').set(as(token)),
      preview: () => request(http()).get('/api/v1/cashier/shift/closing-preview').set(as(token)),
      close: (closings: object[]) => request(http()).post('/api/v1/cashier/shift/close').set(as(token)).send({ closings }),
      trx: (body: object) => request(http()).post('/api/v1/cashier/transactions').set(as(token)).send({ idempotencyKey: randomUUID(), customerName: 'Pelanggan Uji', customerPhone: '081234567890', destinationAccount: '1234567890', destinationName: 'Penerima Uji', ...body }),
      mine: () => request(http()).get('/api/v1/cashier/transactions').set(as(token)),
      history: (q = '') => request(http()).get(`/api/v1/cashier/history${q}`).set(as(token)),
    };
    return c;
  }
  const transfer = (bankId: string, extra: object = {}) => ({ serviceId: transferId, principalAccountId: bankId, principalAmount: 100_000, feePaymentMethod: 'CASH', ...extra });
  const tarik = (bankId: string, extra: object = {}) => ({ serviceId: tarikId, principalAccountId: bankId, principalAmount: 200_000, feePaymentMethod: 'CASH', ...extra });

  beforeAll(async () => {
    Object.assign(process.env, { DATABASE_URL: url, JWT_ACCESS_SECRET: 'kunci-uji-operasional-minimal-32-karakter-12', BCRYPT_COST: '4' });
    pool = new pg.Pool({ connectionString: url, max: 3 });
    businessId = (await pool.query(`SELECT id FROM businesses LIMIT 1`)).rows[0].id;
    outletId = (await pool.query(`SELECT id FROM outlets LIMIT 1`)).rows[0].id;
    mainCashId = (await pool.query(`SELECT id FROM operational_accounts WHERE category = 'MAIN_CASH' AND outlet_id = $1`, [outletId])).rows[0].id;
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();

    const username = `o_${rand()}`;
    await pool.query(
      `INSERT INTO users (business_id, username, full_name, role, password_hash, must_change_password, updated_at) VALUES ($1, $2, 'Owner Uji', 'OWNER', $3, false, now())`,
      [businessId, username, await bcrypt.hash(PASSWORD, 4)],
    );
    owner = await loginAs(username);
    transferId = (await request(http()).post('/api/v1/settings/services').set(as(owner)).send({ name: `Transfer ${rand()}`, fundFlow: 'CASH_IN_ACCOUNT_OUT', tiers: TIERS }).expect(201)).body.id;
    tarikId = (await request(http()).post('/api/v1/settings/services').set(as(owner)).send({ name: `Tarik ${rand()}`, fundFlow: 'ACCOUNT_IN_CASH_OUT', feeFollowsPrincipalAccount: true, tiers: TIERS }).expect(201)).body.id;
  });
  afterAll(async () => {
    await app.close();
    await pool.end();
  });

  // ───────────── Akses ─────────────
  it('hanya Kasir: Owner 403, tanpa token 401', async () => {
    await request(http()).get('/api/v1/cashier/shift').set(as(owner)).expect(403);
    await request(http()).post('/api/v1/cashier/shift/open').set(as(owner)).expect(403);
    await request(http()).get('/api/v1/cashier/shift').expect(401);
    await request(http()).post('/api/v1/cashier/transactions').expect(401);
  });

  // ───────────── Shift ─────────────
  describe('buka shift', () => {
    it('kas awal = saldo laci; buka dua kali ditolak; transaksi tanpa shift ditolak', async () => {
      const c = await newCashier(750_000);
      const bank = await newBank(10_000_000);
      expect((await c.trx(transfer(bank)).expect(409)).body.code).toBe('NO_OPEN_SHIFT');
      const idle = (await c.shift().expect(200)).body;
      expect(idle.shift).toBeNull();
      expect(idle.photo).toBeNull(); // belum ada foto profil

      const opened = await c.open().expect(201);
      expect(opened.body.shift.openingCash).toBe(750_000);
      expect(opened.body.drawer.balance).toBe(750_000);
      expect((await c.open().expect(409)).body.code).toBe('SHIFT_ALREADY_OPEN');
      expect((await c.shift().expect(200)).body.shift).not.toBeNull();
    });
  });

  // ───────────── Saldo rekening di layar kasir ─────────────
  describe('saldo rekening sejak shift dibuka', () => {
    it('tanpa shift kosong; saldo awal + masuk - keluar = sisa; kejadian sebelum shift tidak dihitung; wajib kasir', async () => {
      const c = await newCashier(1_000_000);
      const bank = await newBank(5_000_000);
      const flow = async () => (await request(http()).get('/api/v1/cashier/accounts-flow').set(as(c.token)).expect(200)).body;
      type Flow = { id: string; opening: number; in: number; out: number; balance: number };
      const row = async () => ((await flow()).accounts as Flow[]).find((a) => a.id === bank) as Flow;

      expect(await flow()).toMatchObject({ shiftOpenedAt: null, accounts: [] });
      await c.open().expect(201);
      expect(await row()).toMatchObject({ opening: 5_000_000, in: 0, out: 0, balance: 5_000_000 });

      await c.trx(transfer(bank, { principalAmount: 100_000 })).expect(201); // rekening keluar 100.000
      await c.trx(tarik(bank, { principalAmount: 300_000 })).expect(201); // rekening masuk 300.000 (+fee bila ikut rekening)
      const r = await row();
      expect(r.opening).toBe(5_000_000);
      expect(r.out).toBe(100_000);
      expect(r.in).toBeGreaterThanOrEqual(300_000);
      expect(r.opening + r.in - r.out).toBe(r.balance);
      expect(r.balance).toBe(5_000_000 - 100_000 + r.in);

      const cats = (await request(http()).get('/api/v1/finance/categories').set(as(owner)).expect(200)).body as { id: string; kind: string }[];
      const income = cats.find((x) => x.kind === 'INCOME')!.id;
      const fin = (amount: number) => request(http()).post('/api/v1/finance/entries').set(as(owner)).send({ kind: 'INCOME', categoryId: income, accountId: bank, amount });
      const settled = await row();

      // pencatatan yang dibatalkan beserta pembaliknya tidak dihitung
      const voided = (await fin(70_000).expect(201)).body.id as string;
      await request(http()).post(`/api/v1/finance/entries/${voided}/reverse`).set(as(owner)).send({ reason: 'Salah catat' }).expect(200);
      const afterVoid = await row();
      expect(afterVoid).toMatchObject({ opening: settled.opening, in: settled.in, out: settled.out, balance: settled.balance });
      expect(afterVoid.opening + afterVoid.in - afterVoid.out).toBe(afterVoid.balance);

      // pemakaian oleh pihak lain (Owner mencatat pemasukan) ikut sebagai masuk karena rekening dipakai bersama
      await fin(50_000).expect(201);
      const shared = await row();
      expect(shared.in - settled.in).toBe(50_000);
      expect(shared.opening).toBe(5_000_000);
      expect(shared.opening + shared.in - shared.out).toBe(shared.balance);

      await request(http()).get('/api/v1/cashier/accounts-flow').set(as(owner)).expect(403);
      await request(http()).get('/api/v1/cashier/accounts-flow').expect(401);
    });
  });

  // ───────────── Fee dalam, komisi BRI, fee luar ─────────────
  describe('fee dalam, komisi BRI, dan fee luar', () => {
    const pending = async () => (await request(http()).get('/api/v1/settings/commission').set(as(owner)).expect(200)).body.pending as number;
    const mkService = async (fundFlow: 'CASH_IN_ACCOUNT_OUT' | 'ACCOUNT_IN_CASH_OUT', tier: object) =>
      (await request(http()).post('/api/v1/settings/services').set(as(owner)).send({ name: `Layanan BRI ${rand()}`, fundFlow, tiers: [{ minAmount: 0, maxAmount: null, ...tier }] }).expect(201)).body;
    const codes = async (txId: string) =>
      (await pool.query(
        `SELECT c.code, l.side, l.amount::int amount FROM transactions t JOIN ledger_entries l ON l.journal_entry_id = t.journal_entry_id
           JOIN chart_of_accounts c ON c.id = l.coa_account_id WHERE t.id = $1 AND c.code IN ('1301', '4101', '4102', '5201') ORDER BY c.code`,
        [txId],
      )).rows;

    it('transfer: fee dalam memotong rekening, komisi menunggu cair, fee luar masuk laci (contoh Rp2.500 bersih)', async () => {
      const svc = await mkService('CASH_IN_ACCOUNT_OUT', { feeAmount: 5_000, systemFee: 5_000, commissionPercent: 50 });
      expect(svc.tiers[0]).toMatchObject({ feeAmount: 5_000, systemFee: 5_000, commissionPercent: 50 });
      const before = await pending();
      const c = await newCashier(0);
      const bank = await newBank(5_000_000);
      await c.open().expect(201);
      const res = await c.trx({ serviceId: svc.id, principalAccountId: bank, principalAmount: 300_000, feePaymentMethod: 'CASH' }).expect(201);
      expect(res.body.transaction).toMatchObject({ actualFee: 5_000, mode: 'HANDOVER' });
      expect(res.body.transaction.systemFee).toBeUndefined(); // kasir tidak melihat fee dalam dan komisi
      expect(await bal(c.drawerId)).toBe(305_000); // pokok + fee luar tunai
      expect(await bal(bank)).toBe(4_695_000); // pokok + fee dalam
      expect(await pending()).toBe(before + 2_500);
      expect(await codes(res.body.transaction.id)).toEqual([
        { code: '1301', side: 'DEBIT', amount: 2_500 },
        { code: '4101', side: 'CREDIT', amount: 5_000 },
        { code: '4102', side: 'CREDIT', amount: 2_500 },
        { code: '5201', side: 'DEBIT', amount: 5_000 },
      ]);
      const row = (await pool.query(`SELECT system_fee::int sf, commission_percent::float cp, commission_amount::int ca FROM transactions WHERE id = $1`, [res.body.transaction.id])).rows[0];
      expect(row).toEqual({ sf: 5_000, cp: 50, ca: 2_500 });
    });

    it('komisi dibulatkan ke bawah', async () => {
      const svc = await mkService('CASH_IN_ACCOUNT_OUT', { feeAmount: 0, systemFee: 6_500, commissionPercent: 33.33 });
      const c = await newCashier(0);
      const bank = await newBank(1_000_000);
      await c.open().expect(201);
      const res = await c.trx({ serviceId: svc.id, principalAccountId: bank, principalAmount: 100_000, feeMode: 'STANDARD' }).expect(201);
      const ca = (await pool.query(`SELECT commission_amount::int ca FROM transactions WHERE id = $1`, [res.body.transaction.id])).rows[0].ca;
      expect(ca).toBe(2_166); // 6.500 x 33,33% = 2.166,45
    });

    it('tarik tunai: fee dalam juga dipotong dari rekening yang dipilih', async () => {
      const svc = await mkService('ACCOUNT_IN_CASH_OUT', { feeAmount: 3_000, systemFee: 4_000, commissionPercent: 25 });
      const c = await newCashier(1_000_000);
      const bank = await newBank(1_000_000);
      await c.open().expect(201);
      await c.trx({ serviceId: svc.id, principalAccountId: bank, principalAmount: 200_000, feePaymentMethod: 'CASH' }).expect(201);
      expect(await bal(bank)).toBe(1_000_000 + 200_000 - 4_000);
      expect(await bal(c.drawerId)).toBe(1_000_000 - 200_000 + 3_000);
    });

    it('layanan tanpa fee dalam tidak membuat komisi menunggu cair', async () => {
      const before = await pending();
      const c = await newCashier(0);
      const bank = await newBank(1_000_000);
      await c.open().expect(201);
      await c.trx(transfer(bank)).expect(201);
      expect(await pending()).toBe(before);
    });

    it('pelanggan transfer sendiri: hanya fee luar tercatat; tanpa rekening, fee dalam, atau komisi', async () => {
      const svc = await mkService('CASH_IN_ACCOUNT_OUT', { feeAmount: 5_000, systemFee: 5_000, commissionPercent: 50 });
      const before = await pending();
      const c = await newCashier(0);
      await c.open().expect(201);
      const res = await c.trx({ serviceId: svc.id, mode: 'SELF_TRANSFER', principalAmount: 400_000, feePaymentMethod: 'CASH' }).expect(201);
      expect(res.body.transaction).toMatchObject({ mode: 'SELF_TRANSFER', principalAccountName: null, actualFee: 5_000 });
      expect(await bal(c.drawerId)).toBe(5_000);
      expect(await pending()).toBe(before);
      expect(await codes(res.body.transaction.id)).toEqual([{ code: '4101', side: 'CREDIT', amount: 5_000 }]);
      // tidak boleh memilih rekening, fee harus > 0, dan hanya untuk layanan setor tunai
      const bank = await newBank(0);
      expect((await c.trx({ serviceId: svc.id, mode: 'SELF_TRANSFER', principalAccountId: bank, principalAmount: 1_000, feePaymentMethod: 'CASH' }).expect(400)).body.code).toBe('ACCOUNT_NOT_ALLOWED');
      expect((await c.trx({ serviceId: svc.id, mode: 'SELF_TRANSFER', principalAmount: 1_000, feeMode: 'SPECIAL', specialFee: 0, specialFeeNote: 'x' }).expect(400)).body.code).toBe('FEE_REQUIRED');
      expect((await c.trx({ serviceId: tarikId, mode: 'SELF_TRANSFER', principalAmount: 1_000, feePaymentMethod: 'CASH' }).expect(400)).body.code).toBe('MODE_NOT_ALLOWED');
    });

    it('nama pelanggan wajib, HP opsional; transfer juga butuh rekening tujuan dan nama penerima; layanan setor tunai tidak memakai Kas Induk', async () => {
      const c = await newCashier(0);
      const bank = await newBank(1_000_000);
      await c.open().expect(201);
      expect((await c.trx(transfer(bank, { customerName: '' })).expect(400)).body.code).toBe('CUSTOMER_NAME_REQUIRED');
      expect((await c.trx(transfer(bank, { customerPhone: '12' })).expect(400)).body.code).toBe('CUSTOMER_PHONE_INVALID');
      expect((await c.trx(transfer(bank, { destinationAccount: '' })).expect(400)).body.code).toBe('DESTINATION_REQUIRED');
      expect((await c.trx(transfer(bank, { destinationName: '' })).expect(400)).body.code).toBe('DESTINATION_NAME_REQUIRED');
      expect((await c.trx(transfer(bank, { cashSource: 'MAIN_CASH' })).expect(400)).body.code).toBe('CASH_SOURCE_NOT_ALLOWED');
    });

    it('nomor HP pelanggan boleh kosong dan tersimpan sebagai kosong', async () => {
      const c = await newCashier(0);
      const bank = await newBank(1_000_000);
      await c.open().expect(201);
      const res = await c.trx(transfer(bank, { customerPhone: '' })).expect(201);
      const row = await pool.query(`SELECT customer_phone FROM transactions WHERE id = $1`, [res.body.transaction.id]);
      expect(row.rows[0].customer_phone).toBeNull();
      const noField = { ...transfer(bank, {}), customerPhone: undefined };
      await c.trx(noField).expect(201);
    });

    it('pengaturan: komisi 0-100% maks. 2 desimal; Owner mencatat pencairan; tidak boleh melebihi yang menunggu', async () => {
      for (const commissionPercent of [101, -1, 12.345]) {
        const bad = await request(http()).post('/api/v1/settings/services').set(as(owner)).send({
          name: `Salah ${rand()}`, fundFlow: 'CASH_IN_ACCOUNT_OUT', tiers: [{ minAmount: 0, maxAmount: null, feeAmount: 1_000, systemFee: 1_000, commissionPercent }],
        });
        expect(bad.status).toBe(400);
      }
      const svc = await mkService('CASH_IN_ACCOUNT_OUT', { feeAmount: 5_000, systemFee: 5_000, commissionPercent: 50 });
      const cc = await newCashier(0);
      const bk = await newBank(1_000_000);
      await cc.open().expect(201);
      await cc.trx({ serviceId: svc.id, principalAccountId: bk, principalAmount: 100_000, feePaymentMethod: 'CASH' }).expect(201);

      const p = await pending();
      expect(p).toBeGreaterThan(0);
      const bank = await newBank(0);
      const settle = (amount: number, accountId = bank) => request(http()).post('/api/v1/settings/commission/settle').set(as(owner)).send({ amount, accountId, note: 'Cair Desember' });
      expect((await settle(p + 1).expect(409)).body.code).toBe('EXCEEDS_PENDING');
      await settle(1_000).expect(201);
      expect(await bal(bank)).toBe(1_000);
      expect(await pending()).toBe(p - 1_000);
      const ov = (await request(http()).get('/api/v1/settings/commission').set(as(owner)).expect(200)).body;
      expect(ov.settlements[0]).toMatchObject({ amount: 1_000, note: 'Cair Desember' });
      const drawer = (await pool.query(`SELECT id FROM operational_accounts WHERE category = 'CASH_DRAWER' LIMIT 1`)).rows[0].id;
      expect((await settle(100, drawer).expect(400)).body.code).toBe('INVALID_ACCOUNT');
      const cashierTok = (await newCashier(0)).token;
      await request(http()).get('/api/v1/settings/commission').set(as(cashierTok)).expect(403);
    });
  });

  // ───────────── Transaksi ─────────────
  describe('mencatat transaksi', () => {
    it('transfer, fee tunai: kas +pokok +fee, rekening -pokok, pendapatan fee, jurnal seimbang', async () => {
      const c = await newCashier(0);
      const bank = await newBank(10_000_000);
      await c.open().expect(201);
      const res = await c.trx(transfer(bank, { principalAmount: 100_000, refNumber: 'REF123', customerName: 'Pak Budi' })).expect(201);
      expect(res.body.transaction).toMatchObject({ principalAmount: 100_000, actualFee: 5_000, standardFee: 5_000, isSpecialFee: false, feePaymentMethod: 'CASH', status: 'POSTED', refNumber: 'REF123' });
      expect(res.body.warnings).toEqual([]);
      expect(await bal(c.drawerId)).toBe(105_000);
      expect(await bal(bank)).toBe(9_900_000);

      const { rows } = await pool.query(
        `SELECT j.kind, j.source_type, j.total_amount::int AS total, l.side, l.amount::int AS amount, l.shift_id, c.code
           FROM transactions t JOIN journal_entries j ON j.id = t.journal_entry_id JOIN ledger_entries l ON l.journal_entry_id = j.id
           JOIN chart_of_accounts c ON c.id = l.coa_account_id WHERE t.id = $1 ORDER BY l.side, l.amount`,
        [res.body.transaction.id],
      );
      expect(rows).toHaveLength(4); // kas D, rekening K, laci D (fee), pendapatan K
      expect(rows[0]).toMatchObject({ kind: 'STANDARD', source_type: 'TRANSACTION', total: 105_000 });
      const debit = rows.filter((r) => r.side === 'DEBIT').reduce((a, r) => a + r.amount, 0);
      const credit = rows.filter((r) => r.side === 'CREDIT').reduce((a, r) => a + r.amount, 0);
      expect(debit).toBe(credit);
      expect(rows.find((r) => r.code === '4101' && r.side === 'CREDIT')?.amount).toBe(5_000);
      expect(rows.find((r) => r.code === '4101')?.shift_id).toBeNull(); // baris pendapatan tidak terkait rekening
      expect(rows.filter((r) => r.code !== '4101').every((r) => r.shift_id !== null)).toBe(true);
    });

    it('transfer, fee transfer ke rekening pilihan kasir; tanpa rekening penerima ditolak', async () => {
      const c = await newCashier(0);
      const bank = await newBank(10_000_000);
      const feeBank = await newBank(0, 'DIGITAL_ACCOUNT');
      await c.open().expect(201);
      expect((await c.trx(transfer(bank, { feePaymentMethod: 'TRANSFER' })).expect(400)).body.code).toBe('FEE_ACCOUNT_REQUIRED');
      await c.trx(transfer(bank, { feePaymentMethod: 'TRANSFER', feeAccountId: feeBank })).expect(201);
      expect(await bal(c.drawerId)).toBe(100_000); // hanya pokok; fee tidak lewat laci
      expect(await bal(feeBank)).toBe(5_000);
      expect(await bal(bank)).toBe(9_900_000);
      expect((await c.trx(transfer(bank, { feePaymentMethod: 'CASH', feeAccountId: feeBank })).expect(400)).body.code).toBe('FEE_ACCOUNT_NOT_ALLOWED');
    });

    it('tarik tunai, fee ikut rekening pokok: rekening +pokok +fee, laci -pokok; rekening fee lain ditolak', async () => {
      const c = await newCashier(1_000_000);
      const bank = await newBank(0);
      const other = await newBank(0);
      await c.open().expect(201);
      expect((await c.trx(tarik(bank, { feePaymentMethod: 'TRANSFER', feeAccountId: other })).expect(400)).body.code).toBe('FEE_ACCOUNT_LOCKED');
      await c.trx(tarik(bank, { principalAmount: 200_000, feePaymentMethod: 'TRANSFER' })).expect(201);
      expect(await bal(bank)).toBe(205_000);
      expect(await bal(c.drawerId)).toBe(800_000);
    });

    it('fee standar mengikuti jenjang tepat di batas', async () => {
      const c = await newCashier(0);
      const bank = await newBank(100_000_000);
      await c.open().expect(201);
      for (const [amount, fee] of [[1, 5_000], [499_999, 5_000], [500_000, 7_500], [999_999, 7_500], [1_000_000, 10_000], [50_000_000, 10_000]] as const) {
        const r = await c.trx(transfer(bank, { principalAmount: amount })).expect(201);
        expect(r.body.transaction.standardFee, `nominal ${amount}`).toBe(fee);
        expect(r.body.transaction.actualFee).toBe(fee);
      }
    });

    it('fee khusus: wajib catatan; boleh beda dari standar; fee Rp0 tanpa cara terima', async () => {
      const c = await newCashier(0);
      const bank = await newBank(10_000_000);
      await c.open().expect(201);
      await c.trx(transfer(bank, { feeMode: 'SPECIAL', specialFee: 2_000 })).expect(400); // tanpa catatan
      await c.trx(transfer(bank, { feeMode: 'SPECIAL', specialFeeNote: 'langganan' })).expect(400); // tanpa nominal
      const special = await c.trx(transfer(bank, { feeMode: 'SPECIAL', specialFee: 2_000, specialFeeNote: 'pelanggan lama' })).expect(201);
      expect(special.body.transaction).toMatchObject({ actualFee: 2_000, standardFee: 5_000, isSpecialFee: true, specialFeeNote: 'pelanggan lama' });

      expect((await c.trx(transfer(bank, { feeMode: 'SPECIAL', specialFee: 0, specialFeeNote: 'gratis', feePaymentMethod: 'CASH' })).expect(400)).body.code).toBe('FEE_NOT_APPLICABLE');
      const free = await c.trx({ serviceId: transferId, principalAccountId: bank, principalAmount: 100_000, feeMode: 'SPECIAL', specialFee: 0, specialFeeNote: 'gratis teman' }).expect(201);
      expect(free.body.transaction).toMatchObject({ actualFee: 0, feePaymentMethod: null, isSpecialFee: true });
      const { rowCount } = await pool.query(`SELECT 1 FROM ledger_entries l JOIN chart_of_accounts c ON c.id = l.coa_account_id WHERE l.journal_entry_id = (SELECT journal_entry_id FROM transactions WHERE id = $1) AND c.code = '4101'`, [free.body.transaction.id]);
      expect(rowCount).toBe(0); // tidak ada baris pendapatan untuk fee Rp0
    });

    it('fee > 0 wajib memilih cara terima', async () => {
      const c = await newCashier(0);
      const bank = await newBank(1_000_000);
      await c.open().expect(201);
      const body = { serviceId: transferId, principalAccountId: bank, principalAmount: 100_000 };
      expect((await c.trx(body).expect(400)).body.code).toBe('FEE_METHOD_REQUIRED');
    });

    it('kunci idempotensi: kirim ulang tidak menggandakan; kasir lain tidak bisa memakai kunci itu', async () => {
      const c = await newCashier(0);
      const c2 = await newCashier(0);
      const bank = await newBank(10_000_000);
      await c.open().expect(201);
      await c2.open().expect(201);
      const key = randomUUID();
      const first = await c.trx({ ...transfer(bank), idempotencyKey: key }).expect(201);
      const again = await c.trx({ ...transfer(bank), idempotencyKey: key }).expect(201);
      expect(again.body.duplicate).toBe(true);
      expect(again.body.transaction.id).toBe(first.body.transaction.id);
      expect(await bal(bank)).toBe(9_900_000); // hanya sekali
      expect((await c2.trx({ ...transfer(bank), idempotencyKey: key }).expect(409)).body.code).toBe('IDEMPOTENCY_CONFLICT');
      expect((await c.mine().expect(200)).body).toHaveLength(1);
    });

    it('sumber Kas Induk: kas induk berubah, laci tidak (selain fee tunai), baris buku besar terkait shift', async () => {
      const c = await newCashier(500_000);
      const bank = await newBank(0);
      await c.open().expect(201);
      const mainBefore = await bal(mainCashId);
      const res = await c.trx(tarik(bank, { principalAmount: 300_000, cashSource: 'MAIN_CASH' })).expect(201);
      expect(await bal(mainCashId)).toBe(mainBefore - 300_000);
      expect(await bal(c.drawerId)).toBe(500_000 + 5_000 + 0 + 0 - 0); // hanya fee tunai masuk laci
      expect(await bal(bank)).toBe(300_000);
      const { rows } = await pool.query(
        `SELECT l.shift_id FROM ledger_entries l JOIN transactions t ON t.journal_entry_id = l.journal_entry_id WHERE t.id = $1 AND l.operational_account_id = $2`,
        [res.body.transaction.id, mainCashId],
      );
      expect(rows[0].shift_id).not.toBeNull();
      const options = (await request(http()).get('/api/v1/cashier/options').set(as(c.token)).expect(200)).body;
      expect(options.cashSources.map((s: { source: string }) => s.source).sort((a: string, b: string) => a.localeCompare(b))).toEqual(['MAIN_CASH', 'OWN_DRAWER']);
    });

    it('laci tidak cukup tetap tercatat tetapi diberi peringatan (saldo boleh negatif)', async () => {
      const c = await newCashier(10_000);
      const bank = await newBank(0);
      await c.open().expect(201);
      const res = await c.trx(tarik(bank, { principalAmount: 100_000, feePaymentMethod: 'TRANSFER' })).expect(201);
      expect(res.body.warnings).toContain('CASH_BALANCE_NEGATIVE');
      expect(await bal(c.drawerId)).toBe(10_000 - 100_000);
    });

    it('validasi: nominal 0/negatif/pecahan, layanan atau rekening tidak valid, field asing', async () => {
      const c = await newCashier(0);
      const bank = await newBank(1_000_000);
      await c.open().expect(201);
      for (const principalAmount of [0, -5, 1000.5]) await c.trx(transfer(bank, { principalAmount })).expect(400);
      await c.trx(transfer(bank, { serviceId: 'bukan-uuid' })).expect(400);
      expect((await c.trx(transfer(bank, { serviceId: randomUUID() })).expect(400)).body.code).toBe('INVALID_SERVICE');
      expect((await c.trx(transfer(bank, { principalAccountId: randomUUID() })).expect(400)).body.code).toBe('INVALID_ACCOUNT');
      expect((await c.trx(transfer(bank, { principalAccountId: c.drawerId })).expect(400)).body.code).toBe('INVALID_ACCOUNT'); // laci bukan rekening
      await c.trx(transfer(bank, { cashAccountId: mainCashId })).expect(400); // tidak boleh memilih akun kas bebas
      await request(http()).patch(`/api/v1/settings/services/${transferId}`).set(as(owner)).send({ isActive: false }).expect(200);
      expect((await c.trx(transfer(bank)).expect(400)).body.code).toBe('INVALID_SERVICE');
      await request(http()).patch(`/api/v1/settings/services/${transferId}`).set(as(owner)).send({ isActive: true }).expect(200);
    });

    it('transaksi bersamaan pada rekening yang sama: semua tercatat, saldo akhir tepat, tidak ada deadlock', async () => {
      const [c1, c2] = [await newCashier(0), await newCashier(5_000_000)];
      const shared = await newBank(50_000_000);
      await Promise.all([c1.open().expect(201), c2.open().expect(201)]);
      const jobs = [
        ...Array.from({ length: 6 }, () => c1.trx(transfer(shared, { principalAmount: 100_000 }))),
        ...Array.from({ length: 6 }, () => c2.trx(tarik(shared, { principalAmount: 200_000, feePaymentMethod: 'TRANSFER' }))),
      ];
      const results = await Promise.all(jobs);
      expect(results.map((r) => r.status)).toEqual(Array(12).fill(201));
      // rekening bersama: -6 x 100.000 (transfer) + 6 x (200.000 + 5.000) (tarik, fee ikut rekening)
      expect(await bal(shared)).toBe(50_000_000 - 600_000 + 1_230_000);
      expect(await bal(c1.drawerId)).toBe(6 * (100_000 + 5_000));
      expect(await bal(c2.drawerId)).toBe(5_000_000 - 6 * 200_000);
      expect(await checkIntegrity(pool)).toEqual([]);
    });

    it('daftar transaksi saya hanya milik sendiri', async () => {
      const [a, b] = [await newCashier(0), await newCashier(0)];
      const bank = await newBank(1_000_000);
      await Promise.all([a.open(), b.open()]);
      await a.trx(transfer(bank)).expect(201);
      await a.trx(transfer(bank)).expect(201);
      await b.trx(transfer(bank)).expect(201);
      expect((await a.mine().expect(200)).body).toHaveLength(2);
      expect((await b.mine().expect(200)).body).toHaveLength(1);
      expect((await a.shift().expect(200)).body.summary).toMatchObject({ transactionCount: 2, totalPrincipal: 200_000, totalFee: 10_000 });
    });
  });

  describe('riwayat per tanggal', () => {
    it('ringkasan: jumlah, fee, fee khusus, dan arus tunai laci; hanya milik kasir sendiri; tanggal divalidasi', async () => {
      const a = await newCashier(0);
      const b = await newCashier(0);
      const bank = await newBank(10_000_000);
      await a.open().expect(201);
      await b.open().expect(201);
      await a.trx(transfer(bank, { principalAmount: 100_000, customerName: 'Pak Budi' })).expect(201); // laci +105.000
      await a.trx(transfer(bank, { principalAmount: 200_000, feeMode: 'SPECIAL', specialFee: 2_000, specialFeeNote: 'langganan' })).expect(201); // laci +202.000, fee khusus
      await b.trx(transfer(bank)).expect(201);

      const all = (await a.history().expect(200)).body;
      expect(all.date).toBeNull();
      expect(all.transactions).toHaveLength(2);
      expect(all.summary).toMatchObject({ transactionCount: 2, reversedCount: 0, specialFeeCount: 1, drawerNet: 307_000 });
      expect(all.summary.totalFee).toBe(7_000);
      expect(all.transactions[0]).toMatchObject({ fundFlow: 'CASH_IN_ACCOUNT_OUT', cashFromMain: false });

      const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Jakarta' });
      expect((await a.history(`?date=${today}`).expect(200)).body.summary.transactionCount).toBe(2);
      const past = (await a.history('?date=2020-01-01').expect(200)).body;
      expect(past.transactions).toHaveLength(0);
      expect(past.summary).toMatchObject({ transactionCount: 0, totalFee: 0, drawerNet: 0 });

      expect((await a.history('?date=2026-13-45').expect(400)).body.code).toBe('INVALID_DATE');
      expect((await a.history('?date=besok').expect(400)).body.code).toBe('INVALID_DATE');
      await request(http()).get('/api/v1/cashier/history').set(as(owner)).expect(403);
      await request(http()).get('/api/v1/cashier/history').expect(401);
    });
  });

  // ───────────── Tutup shift ─────────────
  describe('tutup shift', () => {
    it('hanya laci dan rekening yang dipakai di shift itu yang wajib diisi', async () => {
      const c = await newCashier(500_000);
      const used = await newBank(1_000_000);
      const unused = await newBank(1_000_000);
      await c.open().expect(201);
      await c.trx(transfer(used)).expect(201);
      const ids = (await c.preview().expect(200)).body.accounts.map((a: { accountId: string }) => a.accountId);
      expect(ids).toContain(c.drawerId);
      expect(ids).toContain(used);
      expect(ids).not.toContain(unused);
    });

    it('menolak bila ada rekening yang belum diisi, ganda, atau tidak dipakai', async () => {
      const c = await newCashier(500_000);
      const used = await newBank(1_000_000);
      const unused = await newBank(1_000_000);
      await c.open().expect(201);
      await c.trx(transfer(used)).expect(201);
      const drawerBal = await bal(c.drawerId);
      expect((await c.close([{ accountId: c.drawerId, actualBalance: drawerBal }]).expect(400)).body.code).toBe('CLOSING_ACCOUNTS_MISMATCH');
      const full = [{ accountId: c.drawerId, actualBalance: drawerBal }, { accountId: used, actualBalance: await bal(used) }];
      expect((await c.close([...full, { accountId: unused, actualBalance: 1_000_000 }]).expect(400)).body.code).toBe('CLOSING_ACCOUNTS_MISMATCH');
      expect((await c.close([...full, full[0]]).expect(400)).body.code).toBe('DUPLICATE_ACCOUNT');
      expect((await c.shift().expect(200)).body.shift).not.toBeNull(); // shift tetap terbuka setelah semua penolakan
    });

    it('tanpa selisih: shift tertutup, tidak ada jurnal penyesuaian, kas awal shift berikutnya = saldo laci', async () => {
      const c = await newCashier(500_000);
      const bank = await newBank(1_000_000);
      await c.open().expect(201);
      await c.trx(transfer(bank)).expect(201);
      const res = await c.close([{ accountId: c.drawerId, actualBalance: 605_000 }, { accountId: bank, actualBalance: 900_000 }]).expect(200);
      expect(res.body.hasVariance).toBe(false);
      const { rows } = await pool.query(`SELECT status, has_variance, closed_at FROM shifts WHERE id = $1`, [res.body.shiftId]);
      expect(rows[0]).toMatchObject({ status: 'CLOSED', has_variance: false });
      expect(rows[0].closed_at).not.toBeNull();
      expect((await pool.query(`SELECT 1 FROM journal_entries WHERE source_type = 'SHIFT_VARIANCE' AND source_id = $1`, [res.body.shiftId])).rowCount).toBe(0);
      expect((await c.trx(transfer(bank)).expect(409)).body.code).toBe('NO_OPEN_SHIFT');
      expect((await c.close([{ accountId: c.drawerId, actualBalance: 1 }]).expect(409)).body.code).toBe('NO_OPEN_SHIFT');
      await c.grant(); // satu jadwal hanya bisa dipakai membuka satu shift
      expect((await c.open().expect(201)).body.shift.openingCash).toBe(605_000);
    });

    it('selisih tanpa catatan ditolak (shift tetap terbuka); dengan catatan: dibukukan ke 5101 dan saldo = aktual', async () => {
      const c = await newCashier(500_000);
      const bank = await newBank(1_000_000);
      await c.open().expect(201);
      await c.trx(transfer(bank)).expect(201); // laci 605.000, rekening 900.000

      const noNote = await c.close([{ accountId: c.drawerId, actualBalance: 595_000 }, { accountId: bank, actualBalance: 900_000 }]).expect(400);
      expect(noNote.body.code).toBe('VARIANCE_NOTE_REQUIRED');
      expect(noNote.body.accounts[0]).toMatchObject({ accountId: c.drawerId, variance: -10_000 });
      await c.close([{ accountId: c.drawerId, actualBalance: 595_000, note: '   ' }, { accountId: bank, actualBalance: 900_000 }]).expect(400); // catatan kosong spasi
      expect((await c.shift().expect(200)).body.shift).not.toBeNull();
      expect(await bal(c.drawerId)).toBe(605_000); // tidak ada yang berubah setelah penolakan

      // kurang Rp10.000 di laci, lebih Rp2.500 di rekening
      const res = await c.close([
        { accountId: c.drawerId, actualBalance: 595_000, note: 'salah kembalian' },
        { accountId: bank, actualBalance: 902_500, note: 'fee transfer belum tercatat' },
      ]).expect(200);
      expect(res.body.hasVariance).toBe(true);
      expect(await bal(c.drawerId)).toBe(595_000);
      expect(await bal(bank)).toBe(902_500);

      const { rows } = await pool.query(
        `SELECT j.kind, j.total_amount::int AS total, l.side, l.amount::int AS amount, c.code
           FROM journal_entries j JOIN ledger_entries l ON l.journal_entry_id = j.id JOIN chart_of_accounts c ON c.id = l.coa_account_id
          WHERE j.source_type = 'SHIFT_VARIANCE' AND j.source_id = $1`,
        [res.body.shiftId],
      );
      expect(rows).toHaveLength(4);
      expect(rows.every((r) => r.kind === 'ADJUSTMENT')).toBe(true);
      expect(rows.find((r) => r.code === '5101' && r.side === 'DEBIT')?.amount).toBe(10_000); // kekurangan = beban
      expect(rows.find((r) => r.code === '5101' && r.side === 'CREDIT')?.amount).toBe(2_500); // kelebihan = pengurang beban
      const closings = await pool.query(`SELECT expected_balance::int AS e, actual_balance::int AS a, variance::int AS v, note FROM shift_account_closings WHERE shift_id = $1 ORDER BY variance`, [res.body.shiftId]);
      expect(closings.rows).toEqual([
        { e: 605_000, a: 595_000, v: -10_000, note: 'salah kembalian' },
        { e: 900_000, a: 902_500, v: 2_500, note: 'fee transfer belum tercatat' },
      ]);
      await c.grant();
      expect((await c.open().expect(201)).body.shift.openingCash).toBe(595_000); // saldo awal = saldo aktual
      expect(await checkIntegrity(pool)).toEqual([]);
    });

    it('shift dan penutupan tercatat di audit log', async () => {
      const c = await newCashier(0);
      const bank = await newBank(1_000_000);
      await c.open().expect(201);
      await c.trx(transfer(bank)).expect(201);
      await c.close([{ accountId: c.drawerId, actualBalance: 105_000 }, { accountId: bank, actualBalance: 900_000 }]).expect(200);
      const { rows } = await pool.query(`SELECT action FROM audit_logs WHERE actor_user_id = $1 AND action LIKE 'shift.%' ORDER BY created_at`, [c.id]);
      expect(rows.map((r) => r.action)).toEqual(['shift.open', 'shift.close']);
    });
  });

  it('seluruh data keuangan tetap konsisten (saldo = buku besar, jurnal seimbang)', async () => {
    expect(await checkIntegrity(pool)).toEqual([]);
  });
});
