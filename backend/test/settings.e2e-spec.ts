// Tes master data (layanan, fee berjenjang, rekening, kasir) ke PostgreSQL sungguhan.
// Hanya berjalan bila TEST_DATABASE_URL diisi. Data uji memakai nama acak dan tidak dihapus.
import { randomBytes } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import bcrypt from 'bcryptjs';
import pg from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';

const url = process.env.TEST_DATABASE_URL;
const PASSWORD = 'PasswordUji-12345';
const rand = () => randomBytes(4).toString('hex');

const tiers = [
  { minAmount: 0, maxAmount: 499_999, feeAmount: 5_000 },
  { minAmount: 500_000, maxAmount: 999_999, feeAmount: 7_500 },
  { minAmount: 1_000_000, maxAmount: null, feeAmount: 10_000 },
];

describe.skipIf(!url)('Pengaturan master data (e2e)', () => {
  let app: INestApplication;
  let pool: pg.Pool;
  let businessId: string;
  let outletId: string;
  let owner: string; // access token Owner
  let ownerId: string;
  let cashierToken: string;
  const http = () => app.getHttpServer();
  const as = (token: string) => ({ Authorization: `Bearer ${token}` });
  const get = (path: string) => request(http()).get(`/api/v1${path}`).set(as(owner));
  const post = (path: string, body?: object) => request(http()).post(`/api/v1${path}`).set(as(owner)).send(body);
  const patch = (path: string, body: object) => request(http()).patch(`/api/v1${path}`).set(as(owner)).send(body);
  const put = (path: string, body: object) => request(http()).put(`/api/v1${path}`).set(as(owner)).send(body);

  async function makeUser(role: 'OWNER' | 'CASHIER') {
    const username = `s_${rand()}`;
    const { rows } = await pool.query(
      `INSERT INTO users (business_id, outlet_id, username, full_name, role, password_hash, must_change_password, updated_at)
       VALUES ($1, $2, $3, 'Pengguna Uji', $4::"UserRole", $5, false, now()) RETURNING id`,
      [businessId, role === 'CASHIER' ? outletId : null, username, role, await bcrypt.hash(PASSWORD, 4)],
    );
    return { id: rows[0].id as string, username };
  }
  const loginAs = async (username: string, password = PASSWORD) =>
    (await request(http()).post('/api/v1/auth/login').send({ username, password })).body.accessToken as string;

  beforeAll(async () => {
    Object.assign(process.env, { DATABASE_URL: url, JWT_ACCESS_SECRET: 'kunci-uji-settings-minimal-32-karakter-1234', BCRYPT_COST: '4' });
    pool = new pg.Pool({ connectionString: url, max: 2 });
    businessId = (await pool.query(`SELECT id FROM businesses LIMIT 1`)).rows[0].id;
    outletId = (await pool.query(`SELECT id FROM outlets LIMIT 1`)).rows[0].id;
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
    const o = await makeUser('OWNER');
    ownerId = o.id;
    owner = await loginAs(o.username);
    cashierToken = await loginAs((await makeUser('CASHIER')).username);
  });
  afterAll(async () => {
    await app.close();
    await pool.end();
  });

  // ───────────── Akses ─────────────
  it('hanya Owner yang boleh: kasir 403, tanpa token 401', async () => {
    for (const path of ['/settings/services', '/settings/accounts', '/settings/cashiers']) {
      expect((await request(http()).get(`/api/v1${path}`).set(as(cashierToken))).status).toBe(403);
      expect((await request(http()).get(`/api/v1${path}`)).status).toBe(401);
    }
    const res = await request(http()).post('/api/v1/settings/cashiers').set(as(cashierToken)).send({ fullName: 'Aku Kasir', username: 'akukasir' });
    expect(res.status).toBe(403);
  });

  // ───────────── Layanan & fee ─────────────
  describe('layanan dan fee berjenjang', () => {
    it('membuat layanan dengan jenjang (urutan input bebas, hasil terurut)', async () => {
      const name = `Transfer ${rand()}`;
      const res = await post('/settings/services', { name, fundFlow: 'CASH_IN_ACCOUNT_OUT', tiers: [tiers[2], tiers[0], tiers[1]] }).expect(201);
      expect(res.body).toMatchObject({ name, fundFlow: 'CASH_IN_ACCOUNT_OUT', feeFollowsPrincipalAccount: false, isActive: true });
      expect(res.body.tiers.map((t: { minAmount: number }) => t.minAmount)).toEqual([0, 500_000, 1_000_000]);
      expect(res.body.tiers[2].maxAmount).toBeNull();
      const list = await get('/settings/services').expect(200);
      expect(list.body.some((s: { id: string }) => s.id === res.body.id)).toBe(true);
    });

    it('nama layanan yang sama ditolak (409)', async () => {
      const name = `Tarik Tunai ${rand()}`;
      await post('/settings/services', { name, fundFlow: 'ACCOUNT_IN_CASH_OUT', feeFollowsPrincipalAccount: true, tiers }).expect(201);
      const dup = await post('/settings/services', { name, fundFlow: 'ACCOUNT_IN_CASH_OUT', tiers }).expect(409);
      expect(dup.body.code).toBe('SERVICE_EXISTS');
    });

    it.each([
      ['jenjang pertama tidak mulai dari 0', [{ minAmount: 1000, maxAmount: null, feeAmount: 1 }]],
      ['ada celah antar jenjang', [{ minAmount: 0, maxAmount: 100, feeAmount: 1 }, { minAmount: 200, maxAmount: null, feeAmount: 2 }]],
      ['jenjang saling tumpang tindih', [{ minAmount: 0, maxAmount: 500, feeAmount: 1 }, { minAmount: 400, maxAmount: null, feeAmount: 2 }]],
      ['jenjang terakhir punya batas atas', [{ minAmount: 0, maxAmount: 100, feeAmount: 1 }]],
      ['jenjang tengah tanpa batas atas', [{ minAmount: 0, maxAmount: null, feeAmount: 1 }, { minAmount: 100, maxAmount: null, feeAmount: 2 }]],
      ['batas atas lebih kecil dari batas bawah', [{ minAmount: 0, maxAmount: 50, feeAmount: 1 }, { minAmount: 51, maxAmount: 10, feeAmount: 2 }, { minAmount: 11, maxAmount: null, feeAmount: 3 }]],
    ])('menolak: %s', async (_label, bad) => {
      const res = await post('/settings/services', { name: `Uji ${rand()}`, fundFlow: 'CASH_IN_ACCOUNT_OUT', tiers: bad }).expect(400);
      expect(res.body.code).toBe('INVALID_FEE_TIERS');
    });

    it('menolak nominal negatif, pecahan, atau field asing (400)', async () => {
      const base = { name: `Uji ${rand()}`, fundFlow: 'CASH_IN_ACCOUNT_OUT' };
      await post('/settings/services', { ...base, tiers: [{ minAmount: 0, maxAmount: null, feeAmount: -1 }] }).expect(400);
      await post('/settings/services', { ...base, tiers: [{ minAmount: 0, maxAmount: null, feeAmount: 1.5 }] }).expect(400);
      await post('/settings/services', { ...base, tiers, tipe: 'x' }).expect(400);
      await post('/settings/services', { ...base, fundFlow: 'LAIN', tiers }).expect(400);
    });

    it('mengganti jenjang: lama ditutup (riwayat tetap ada), baru berlaku; isi sama = tidak berubah', async () => {
      const svc = (await post('/settings/services', { name: `Top Up ${rand()}`, fundFlow: 'CASH_IN_ACCOUNT_OUT', tiers })).body;
      const count = async () => Number((await pool.query(`SELECT count(*) FROM service_fee_tiers WHERE service_type_id = $1`, [svc.id])).rows[0].count);
      expect(await count()).toBe(3);

      const same = await put(`/settings/services/${svc.id}/fee-tiers`, { tiers }).expect(200);
      expect(same.body.tiers).toHaveLength(3);
      expect(await count()).toBe(3);

      const next = [{ minAmount: 0, maxAmount: null, feeAmount: 2_500 }];
      const res = await put(`/settings/services/${svc.id}/fee-tiers`, { tiers: next }).expect(200);
      expect(res.body.tiers).toEqual([expect.objectContaining({ minAmount: 0, maxAmount: null, feeAmount: 2_500 })]);
      expect(await count()).toBe(4); // 3 lama tetap tersimpan, 1 baru
      const { rows } = await pool.query(`SELECT count(*) FILTER (WHERE valid_to IS NULL) AS aktif, count(*) FILTER (WHERE valid_to IS NOT NULL) AS tutup FROM service_fee_tiers WHERE service_type_id = $1`, [svc.id]);
      expect(rows[0]).toMatchObject({ aktif: '1', tutup: '3' });
    });

    it('fee dalam dan komisi persen tersimpan per jenjang; mengubahnya menutup jenjang lama; komisi di luar 0-100% ditolak', async () => {
      const svc = (await post('/settings/services', { name: `Fee Dalam ${rand()}`, fundFlow: 'CASH_IN_ACCOUNT_OUT', tiers: [{ minAmount: 0, maxAmount: null, feeAmount: 2_000 }] })).body;
      expect(svc.tiers[0]).toMatchObject({ feeAmount: 2_000, systemFee: 0, commissionPercent: 0 });
      const res = await put(`/settings/services/${svc.id}/fee-tiers`, { tiers: [{ minAmount: 0, maxAmount: null, feeAmount: 2_000, systemFee: 6_500, commissionPercent: 46.15 }] }).expect(200);
      expect(res.body.tiers[0]).toMatchObject({ feeAmount: 2_000, systemFee: 6_500, commissionPercent: 46.15 });
      await put(`/settings/services/${svc.id}/fee-tiers`, { tiers: [{ minAmount: 0, maxAmount: null, feeAmount: 2_000, systemFee: 1_000, commissionPercent: 100.01 }] }).expect(400);
      const { rows } = await pool.query(`SELECT count(*) FILTER (WHERE valid_to IS NULL) aktif, count(*) FILTER (WHERE valid_to IS NOT NULL) tutup FROM service_fee_tiers WHERE service_type_id = $1`, [svc.id]);
      expect(rows[0]).toMatchObject({ aktif: '1', tutup: '1' });
    });

    it('mengubah nama dan menonaktifkan layanan; id tidak dikenal = 404', async () => {
      const svc = (await post('/settings/services', { name: `Bayar ${rand()}`, fundFlow: 'CASH_IN_ACCOUNT_OUT', tiers })).body;
      const renamed = `Bayar Tagihan ${rand()}`;
      const res = await patch(`/settings/services/${svc.id}`, { name: renamed, isActive: false }).expect(200);
      expect(res.body).toMatchObject({ name: renamed, isActive: false, code: svc.code });
      await patch('/settings/services/00000000-0000-0000-0000-000000000000', { isActive: false }).expect(404);
      await patch('/settings/services/bukan-uuid', { isActive: false }).expect(404);
      await put('/settings/services/00000000-0000-0000-0000-000000000000/fee-tiers', { tiers }).expect(404);
    });
  });

  // ───────────── Rekening & kas ─────────────
  describe('rekening dan kas', () => {
    it('membuat rekening dengan saldo awal: jurnal saldo awal seimbang, akun pembukuan otomatis', async () => {
      const name = `BRI ${rand()}`;
      const res = await post('/settings/accounts', { category: 'BANK_ACCOUNT', name, institutionName: 'Bank BRI', openingBalance: 5_000_000 }).expect(201);
      expect(res.body).toMatchObject({ name, category: 'BANK_ACCOUNT', openingBalance: 5_000_000, currentBalance: 5_000_000, editable: true });

      const { rows: led } = await pool.query(
        `SELECT l.side, l.amount, l.running_balance_after, j.source_type, j.total_amount
           FROM ledger_entries l JOIN journal_entries j ON j.id = l.journal_entry_id
          WHERE j.source_id = $1 ORDER BY l.side`,
        [res.body.id],
      );
      expect(led).toHaveLength(2);
      expect(led.map((r) => r.side).sort((a, b) => a.localeCompare(b))).toEqual(['CREDIT', 'DEBIT']);
      expect(led.every((r) => r.amount === '5000000' && r.source_type === 'OPENING_BALANCE')).toBe(true);
      const { rows: coa } = await pool.query(
        `SELECT c.account_type, c.normal_balance FROM operational_accounts a JOIN chart_of_accounts c ON c.id = a.coa_account_id WHERE a.id = $1`, [res.body.id]);
      expect(coa[0]).toEqual({ account_type: 'ASSET', normal_balance: 'DEBIT' });
    });

    it('saldo awal 0 tidak membuat jurnal; kode akun pembukuan tidak bentrok saat dibuat bersamaan', async () => {
      const results = await Promise.all(
        Array.from({ length: 4 }, (_, i) => post('/settings/accounts', { category: 'DIGITAL_ACCOUNT', name: `Dompet ${i} ${rand()}`, openingBalance: i === 0 ? 0 : 100_000 })),
      );
      expect(results.map((r) => r.status)).toEqual([201, 201, 201, 201]);
      const zero = results[0].body;
      const { rowCount } = await pool.query(`SELECT 1 FROM journal_entries WHERE source_id = $1`, [zero.id]);
      expect(rowCount).toBe(0);
      expect(zero.currentBalance).toBe(0);
      const ids = results.map((r) => r.body.id);
      const { rows: codes } = await pool.query(
        `SELECT c.code FROM operational_accounts a JOIN chart_of_accounts c ON c.id = a.coa_account_id WHERE a.id = ANY($1::uuid[])`, [ids]);
      expect(new Set(codes.map((r) => r.code)).size).toBe(4); // tidak ada kode akun pembukuan kembar
      expect(codes.every((r) => /^\d{4,}$/.test(r.code))).toBe(true);
    });

    it('nama rekening kembar 409; saldo awal negatif/pecahan/kategori kas ditolak 400', async () => {
      const name = `Mandiri ${rand()}`;
      await post('/settings/accounts', { category: 'BANK_ACCOUNT', name }).expect(201);
      expect((await post('/settings/accounts', { category: 'BANK_ACCOUNT', name }).expect(409)).body.code).toBe('ACCOUNT_EXISTS');
      await post('/settings/accounts', { category: 'BANK_ACCOUNT', name: `X ${rand()}`, openingBalance: -5 }).expect(400);
      await post('/settings/accounts', { category: 'BANK_ACCOUNT', name: `X ${rand()}`, openingBalance: 10.5 }).expect(400);
      await post('/settings/accounts', { category: 'CASH_DRAWER', name: `X ${rand()}` }).expect(400);
      await post('/settings/accounts', { category: 'MAIN_CASH', name: `X ${rand()}` }).expect(400);
    });

    it('mengubah nama (akun pembukuan ikut berubah); menonaktifkan hanya bila saldo 0', async () => {
      const funded = (await post('/settings/accounts', { category: 'BANK_ACCOUNT', name: `BNI ${rand()}`, openingBalance: 1_000 })).body;
      const empty = (await post('/settings/accounts', { category: 'BANK_ACCOUNT', name: `BCA ${rand()}` })).body;

      const newName = `BNI Baru ${rand()}`;
      await patch(`/settings/accounts/${funded.id}`, { name: newName }).expect(200);
      const { rows } = await pool.query(`SELECT c.name FROM operational_accounts a JOIN chart_of_accounts c ON c.id = a.coa_account_id WHERE a.id = $1`, [funded.id]);
      expect(rows[0].name).toBe(newName);

      const blocked = await patch(`/settings/accounts/${funded.id}`, { isActive: false }).expect(409);
      expect(blocked.body.code).toBe('ACCOUNT_HAS_BALANCE');
      expect((await patch(`/settings/accounts/${empty.id}`, { isActive: false }).expect(200)).body.isActive).toBe(false);
    });

    it('laci kasir dan Kas Induk tidak bisa diubah dari sini', async () => {
      const list = (await get('/settings/accounts').expect(200)).body as { id: string; category: string; editable: boolean }[];
      const fixed = list.find((a) => a.category === 'MAIN_CASH' || a.category === 'CASH_DRAWER');
      if (!fixed) return; // database uji tanpa Kas Induk
      expect(fixed.editable).toBe(false);
      expect((await patch(`/settings/accounts/${fixed.id}`, { name: 'Diganti' }).expect(400)).body.code).toBe('ACCOUNT_NOT_EDITABLE');
    });
  });

  // ───────────── Kasir ─────────────
  describe('akun kasir', () => {
    async function newCashier(extra: object = {}) {
      const username = `kasir_${rand()}`;
      const res = await post('/settings/cashiers', { fullName: `Kasir ${username}`, username, ...extra }).expect(201);
      return { username, ...res.body } as { username: string; cashier: { id: string; username: string; mustChangePassword: boolean; drawerBalance: number }; temporaryPassword: string };
    }

    it('membuat kasir: password sementara sekali tampil, wajib diganti, laci dibuat dengan kas awal', async () => {
      const made = await newCashier({ openingCash: 300_000 });
      expect(made.temporaryPassword).toMatch(/^[A-Za-z0-9]{4}-[A-Za-z0-9]{4}-[A-Za-z0-9]{4}$/);
      expect(made.cashier).toMatchObject({ mustChangePassword: true, drawerBalance: 300_000 });
      expect(JSON.stringify(made.cashier)).not.toMatch(/hash|temporaryPassword/i);

      const login = await request(http()).post('/api/v1/auth/login').send({ username: made.username, password: made.temporaryPassword }).expect(200);
      expect(login.body.user).toMatchObject({ role: 'CASHIER', mustChangePassword: true });
      const list = (await get('/settings/cashiers').expect(200)).body as { id: string }[];
      expect(list.some((c) => c.id === made.cashier.id)).toBe(true);
      const drawer = await pool.query(`SELECT category, current_balance FROM operational_accounts WHERE cashier_user_id = $1`, [made.cashier.id]);
      expect(drawer.rows[0]).toEqual({ category: 'CASH_DRAWER', current_balance: '300000' });
    });

    it('username disimpan huruf kecil; kembar 409; format salah 400', async () => {
      const u = `Kasir_${rand()}`;
      const res = await post('/settings/cashiers', { fullName: 'Budi Santoso', username: u }).expect(201);
      expect(res.body.cashier.username).toBe(u.toLowerCase());
      expect((await post('/settings/cashiers', { fullName: 'Budi Lain', username: u.toUpperCase() }).expect(409)).body.code).toBe('USERNAME_TAKEN');
      await post('/settings/cashiers', { fullName: 'Budi', username: 'a b' }).expect(400);
      await post('/settings/cashiers', { fullName: 'Budi', username: 'ab' }).expect(400);
      await post('/settings/cashiers', { fullName: 'B', username: `ok_${rand()}` }).expect(400);
    });

    describe('hapus akun kasir (hanya yang belum punya riwayat)', () => {
      const del = (id: string, confirmUsername: string, token = owner) =>
        request(http()).delete(`/api/v1/settings/cashiers/${id}`).set(as(token)).send({ confirmUsername });

      it('menghapus kasir baru: saldo awal dibalik lewat jurnal pembalik, laci dinonaktifkan, tercatat di audit', async () => {
        const made = await newCashier({ openingCash: 250_000 });
        const id = made.cashier.id;
        await del(id, made.username).expect(200);
        expect((await pool.query(`SELECT 1 FROM users WHERE id = $1`, [id])).rowCount).toBe(0);
        const acc = (await pool.query(`SELECT id, current_balance, is_active, cashier_user_id FROM operational_accounts WHERE name LIKE $1`, [`Laci Kasir ${made.username}%`])).rows[0];
        expect(acc).toMatchObject({ current_balance: '0', is_active: false, cashier_user_id: null });
        const j = await pool.query(`SELECT kind, source_type, total_amount::text t FROM journal_entries WHERE source_id = $1 ORDER BY created_at`, [acc.id]);
        expect(j.rows.map((r: { kind: string }) => r.kind)).toEqual(['STANDARD', 'REVERSAL']);
        expect(j.rows[1].t).toBe('250000');
        const sum = await pool.query(`SELECT sum(CASE side WHEN 'DEBIT' THEN amount ELSE -amount END)::text s FROM ledger_entries WHERE operational_account_id = $1`, [acc.id]);
        expect(sum.rows[0].s).toBe('0');
        const audit = await pool.query(`SELECT old_values FROM audit_logs WHERE action = 'settings.cashier.delete' AND entity_id = $1`, [id]);
        expect(audit.rowCount).toBe(1);
        expect(audit.rows[0].old_values).toMatchObject({ username: made.username, openingCash: 250000 });
      });

      it('kasir tanpa kas awal: laci dan akun pembukuannya ikut terhapus; username bisa dipakai lagi', async () => {
        const made = await newCashier();
        await del(made.cashier.id, made.username.toUpperCase()).expect(200);
        expect((await pool.query(`SELECT 1 FROM operational_accounts WHERE name = $1`, [`Laci Kasir ${made.username}`])).rowCount).toBe(0);
        expect((await pool.query(`SELECT 1 FROM chart_of_accounts WHERE name = $1`, [`Laci Kasir ${made.username}`])).rowCount).toBe(0);
        await post('/settings/cashiers', { fullName: 'Pengganti', username: made.username }).expect(201);
      });

      it('username konfirmasi salah ditolak di server dan akun tetap ada', async () => {
        const made = await newCashier();
        expect((await del(made.cashier.id, 'salah').expect(400)).body.code).toBe('CONFIRM_MISMATCH');
        await request(http()).delete(`/api/v1/settings/cashiers/${made.cashier.id}`).set(as(owner)).send({}).expect(400);
        expect((await pool.query(`SELECT 1 FROM users WHERE id = $1`, [made.cashier.id])).rowCount).toBe(1);
      });

      it('kasir yang pernah login (punya riwayat) tidak bisa dihapus; sarannya Nonaktifkan', async () => {
        const made = await newCashier({ openingCash: 100_000 });
        await request(http()).post('/api/v1/auth/login').send({ username: made.username, password: made.temporaryPassword }).expect(200);
        const res = await del(made.cashier.id, made.username).expect(409);
        expect(res.body.code).toBe('CASHIER_HAS_HISTORY');
        expect((await pool.query(`SELECT 1 FROM users WHERE id = $1`, [made.cashier.id])).rowCount).toBe(1);
        expect((await pool.query(`SELECT current_balance FROM operational_accounts WHERE cashier_user_id = $1`, [made.cashier.id])).rows[0].current_balance).toBe('100000');
      });

      it('kasir yang sudah punya jadwal libur tidak bisa dihapus', async () => {
        const made = await newCashier();
        await pool.query(
          `INSERT INTO day_offs (business_id, outlet_id, cashier_user_id, off_date, kind, created_by_user_id)
           SELECT u.business_id, u.outlet_id, u.id, current_date + 30, 'LIBUR', (SELECT id FROM users WHERE role = 'OWNER' AND business_id = u.business_id LIMIT 1) FROM users u WHERE u.id = $1`,
          [made.cashier.id],
        );
        expect((await del(made.cashier.id, made.username).expect(409)).body.code).toBe('CASHIER_HAS_HISTORY');
      });

      it('hanya Owner yang boleh; id tidak dikenal atau bukan UUID 404', async () => {
        const other = await newCashier();
        await del(other.cashier.id, other.username, cashierToken).expect(403);
        await del('00000000-0000-4000-8000-000000000000', 'x').expect(404);
        await del('bukan-uuid', 'x').expect(404);
      });
    });

    it('dua kasir bernama sama tetap bisa dibuat (nama laci dibedakan)', async () => {
      const full = `Siti ${rand()}`;
      await post('/settings/cashiers', { fullName: full, username: `s1_${rand()}` }).expect(201);
      await post('/settings/cashiers', { fullName: full, username: `s2_${rand()}` }).expect(201);
    });

    it('menonaktifkan kasir: sesi langsung mati dan tidak bisa login; diaktifkan lagi bisa', async () => {
      const made = await newCashier();
      // ganti ke password pasti agar bisa dipakai tanpa wajib-ganti
      await pool.query(`UPDATE users SET password_hash = $2, must_change_password = false WHERE id = $1`, [made.cashier.id, await bcrypt.hash(PASSWORD, 4)]);
      const token = await loginAs(made.username);
      await request(http()).get('/api/v1/auth/me').set(as(token)).expect(200);

      await patch(`/settings/cashiers/${made.cashier.id}`, { accountStatus: 'INACTIVE' }).expect(200);
      const open = await pool.query(`SELECT 1 FROM user_sessions WHERE user_id = $1 AND revoked_at IS NULL`, [made.cashier.id]);
      expect(open.rowCount).toBe(0); // sesi benar-benar dicabut di database
      await request(http()).get('/api/v1/auth/me').set(as(token)).expect(401);
      await request(http()).post('/api/v1/auth/login').send({ username: made.username, password: PASSWORD }).expect(401);

      await patch(`/settings/cashiers/${made.cashier.id}`, { accountStatus: 'ACTIVE' }).expect(200);
      await request(http()).post('/api/v1/auth/login').send({ username: made.username, password: PASSWORD }).expect(200);
    });

    it('kasir dengan shift terbuka tidak bisa dinonaktifkan', async () => {
      const made = await newCashier();
      const drawer = (await pool.query(`SELECT id FROM operational_accounts WHERE cashier_user_id = $1`, [made.cashier.id])).rows[0].id;
      await pool.query(
        `INSERT INTO shifts (business_id, outlet_id, cashier_user_id, cash_drawer_account_id, opening_cash, updated_at) VALUES ($1, $2, $3, $4, 0, now())`,
        [businessId, outletId, made.cashier.id, drawer],
      );
      const res = await patch(`/settings/cashiers/${made.cashier.id}`, { accountStatus: 'INACTIVE' }).expect(409);
      expect(res.body.code).toBe('CASHIER_HAS_OPEN_SHIFT');
    });

    it('reset password: sandi lama mati, sesi dicabut, kunci akun dibuka, wajib ganti lagi', async () => {
      const made = await newCashier();
      await pool.query(`UPDATE users SET password_hash = $2, must_change_password = false WHERE id = $1`, [made.cashier.id, await bcrypt.hash(PASSWORD, 4)]);
      const token = await loginAs(made.username);
      await pool.query(`UPDATE users SET account_status = 'LOCKED', failed_login_attempts = 5, locked_until = now() + interval '10 minutes' WHERE id = $1`, [made.cashier.id]);

      const res = await post(`/settings/cashiers/${made.cashier.id}/reset-password`).expect(200);
      expect(res.body.temporaryPassword).toBeTruthy();
      expect(res.body.temporaryPassword).not.toBe(made.temporaryPassword);
      await request(http()).get('/api/v1/auth/me').set(as(token)).expect(401);
      await request(http()).post('/api/v1/auth/login').send({ username: made.username, password: PASSWORD }).expect(401);
      const again = await request(http()).post('/api/v1/auth/login').send({ username: made.username, password: res.body.temporaryPassword }).expect(200);
      expect(again.body.user.mustChangePassword).toBe(true);
    });

    it('tidak bisa mengelola Owner atau kasir yang tidak ada lewat endpoint kasir', async () => {
      await patch(`/settings/cashiers/${ownerId}`, { accountStatus: 'INACTIVE' }).expect(404);
      await post(`/settings/cashiers/${ownerId}/reset-password`).expect(404);
      await post('/settings/cashiers/00000000-0000-0000-0000-000000000000/reset-password').expect(404);
      const me = await request(http()).get('/api/v1/auth/me').set(as(owner)).expect(200);
      expect(me.body.user.role).toBe('OWNER');
    });
  });

  // ───────────── Audit & integritas ─────────────
  it('perubahan tercatat di audit log tanpa password; seluruh jurnal tetap seimbang', async () => {
    const { rows } = await pool.query(`SELECT action, old_values::text AS o, new_values::text AS n FROM audit_logs WHERE actor_user_id = $1`, [ownerId]);
    const actions = new Set(rows.map((r) => r.action));
    for (const a of ['settings.service.create', 'settings.service.update', 'settings.service.fee_tiers', 'settings.account.create',
      'settings.account.update', 'settings.cashier.create', 'settings.cashier.update', 'settings.cashier.reset_password']) {
      expect(actions.has(a), a).toBe(true);
    }
    expect(rows.some((r) => /temporaryPassword|password_hash|passwordHash|\$2[aby]\$|accessToken|refreshToken/i.test(`${r.o ?? ''}${r.n ?? ''}`))).toBe(false);

    const unbalanced = await pool.query(
      `SELECT journal_entry_id FROM ledger_entries GROUP BY journal_entry_id
        HAVING sum(amount) FILTER (WHERE side = 'DEBIT') <> sum(amount) FILTER (WHERE side = 'CREDIT')`,
    );
    expect(unbalanced.rowCount).toBe(0);
    const drift = await pool.query(
      `SELECT a.id FROM operational_accounts a
        WHERE a.current_balance <> COALESCE((SELECT sum(CASE WHEN l.side = 'DEBIT' THEN l.amount ELSE -l.amount END)
                                               FROM ledger_entries l WHERE l.operational_account_id = a.id), 0)`,
    );
    expect(drift.rowCount).toBe(0);
  });
});
