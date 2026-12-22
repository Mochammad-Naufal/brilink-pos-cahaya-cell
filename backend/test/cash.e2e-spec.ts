// Tes Tahap 8: Brankas, pemindahan dana, izin pencocokan, dan pencocokan saldo global ke PostgreSQL sungguhan.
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

describe.skipIf(!url)('Brankas dan pencocokan saldo global (e2e)', () => {
  let app: INestApplication;
  let pool: pg.Pool;
  let businessId: string;
  let outletId: string;
  let owner: string;
  let mainCashId: string;
  let safeId: string;
  let bankId: string;
  const http = () => app.getHttpServer();
  const as = (t: string) => ({ Authorization: `Bearer ${t}` });
  const get = (path: string, token = owner) => request(http()).get(`/api/v1${path}`).set(as(token));
  const post = (path: string, body: object = {}, token = owner) => request(http()).post(`/api/v1${path}`).set(as(token)).send(body);
  const bal = async (id: string) => Number((await pool.query(`SELECT current_balance FROM operational_accounts WHERE id = $1`, [id])).rows[0].current_balance);

  async function loginAs(username: string) {
    return (await request(http()).post('/api/v1/auth/login').send({ username, password: PASSWORD })).body.accessToken as string;
  }
  async function newCashier() {
    const username = `k_${rand()}`;
    const res = await post('/settings/cashiers', { fullName: `Kasir ${username}`, username, openingCash: 400_000 }).expect(201);
    const id = res.body.cashier.id as string;
    await pool.query(`UPDATE users SET password_hash = $2, must_change_password = false WHERE id = $1`, [id, await bcrypt.hash(PASSWORD, 4)]);
    const drawerId = (await pool.query(`SELECT id FROM operational_accounts WHERE cashier_user_id = $1`, [id])).rows[0].id as string;
    await grantNow(pool, id);
    const token = await loginAs(username);
    return {
      id, drawerId, token,
      status: () => get('/cashier/reconciliation/status', token),
      preview: () => get('/cashier/reconciliation/preview', token),
      submit: (counts: object[], extra: object = {}) => post('/cashier/reconciliation', { idempotencyKey: randomUUID(), counts, ...extra }, token),
      openShift: () => openShift(http, token),
    };
  }
  const grant = (cashierUserId: string, extra: object = {}) => post('/cash/permits', { cashierUserId, ...extra });
  const ownerCounts = (rows: Array<[string, number]>) => rows.map(([accountId, actualBalance]) => ({ accountId, actualBalance }));

  beforeAll(async () => {
    Object.assign(process.env, { DATABASE_URL: url, JWT_ACCESS_SECRET: 'kunci-uji-kas-minimal-32-karakter-1234567', BCRYPT_COST: '4' });
    pool = new pg.Pool({ connectionString: url, max: 3 });
    businessId = (await pool.query(`SELECT id FROM businesses LIMIT 1`)).rows[0].id;
    // Berkas tes lain sengaja meninggalkan laci bersaldo minus di database yang sama. Uang fisik tidak bisa minus (ditolak 400),
    // jadi laci itu dinonaktifkan agar hasil tes ini tidak bergantung pada urutan berkas.
    await pool.query(`UPDATE operational_accounts SET is_active = false WHERE current_balance < 0`);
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
    bankId = (await post('/settings/accounts', { category: 'BANK_ACCOUNT', name: `BRI Uji ${rand()}`, openingBalance: 5_000_000 }).expect(201)).body.id;
    // Modal Kas Induk lewat pemasukan Owner agar ada uang untuk dipindahkan.
    const cats = (await get('/finance/categories').expect(200)).body as { id: string; kind: string }[];
    await post('/finance/entries', { kind: 'INCOME', categoryId: cats.find((c) => c.kind === 'INCOME')!.id, accountId: mainCashId, amount: 3_000_000 }).expect(201);
  });
  afterAll(async () => {
    await app.close();
    await pool.end();
  });

  it('hak akses: /cash hanya Owner, /cashier/reconciliation hanya Kasir, tanpa token 401', async () => {
    const c = await newCashier();
    for (const path of ['/cash/overview', '/cash/transfers', '/cash/reconciliations', '/cash/reconciliation/preview']) {
      expect((await get(path, c.token)).status).toBe(403);
      expect((await request(http()).get(`/api/v1${path}`)).status).toBe(401);
    }
    for (const path of ['/cashier/reconciliation/status', '/cashier/reconciliation/preview']) {
      expect((await get(path)).status).toBe(403);
      expect((await request(http()).get(`/api/v1${path}`)).status).toBe(401);
    }
    expect((await post('/cash/safe', { openingBalance: 1 }, c.token)).status).toBe(403);
    expect((await post('/cash/permits', { cashierUserId: c.id }, c.token)).status).toBe(403);
    expect((await post('/cashier/reconciliation', { idempotencyKey: randomUUID(), counts: [{ accountId: randomUUID(), actualBalance: 0 }] })).status).toBe(403);
  });

  describe('Brankas dan pemindahan dana', () => {
    it('Brankas dibuat sekali dengan saldo awal, tampil di ringkasan, dan tidak bisa diubah dari Pengaturan', async () => {
      expect((await get('/cash/overview').expect(200)).body.safe).toBeNull();
      expect((await post('/cash/safe', { openingBalance: -5 })).status).toBe(400);
      const res = await post('/cash/safe', { openingBalance: 2_000_000 }).expect(201);
      safeId = res.body.id;
      expect(await bal(safeId)).toBe(2_000_000);
      expect((await post('/cash/safe', { openingBalance: 1 })).body.code).toBe('SAFE_EXISTS');
      const ov = (await get('/cash/overview').expect(200)).body;
      expect(ov.safe).toMatchObject({ id: safeId, name: 'Brankas', balance: 2_000_000 });
      expect(ov.bankAccounts.count).toBeGreaterThanOrEqual(1);
      expect(ov.totalCash).toBe(ov.safe.balance + ov.mainCash.balance + ov.drawers.reduce((n: number, d: { balance: number }) => n + d.balance, 0));
      const r = await request(http()).patch(`/api/v1/settings/accounts/${safeId}`).set(as(owner)).send({ name: 'Brankas Baru' });
      expect(r.status).toBe(400);
      expect(r.body.code).toBe('ACCOUNT_NOT_EDITABLE');
    });

    it('pindah dana Kas Induk ke Brankas: saldo bergerak, kunci ulang tidak menggandakan, saldo kurang dan kas lain ditolak', async () => {
      const main0 = await bal(mainCashId);
      const flow0 = (await get('/owner/cashflow?period=today').expect(200)).body;
      const key = randomUUID();
      const body = { idempotencyKey: key, fromAccountId: mainCashId, toAccountId: safeId, amount: 500_000, notes: 'Setoran ke brankas' };
      const first = await post('/cash/transfers', body).expect(201);
      // pindah dana antar kas sendiri bukan uang masuk/keluar bisnis: arus kas tidak berubah
      const flow1 = (await get('/owner/cashflow?period=today').expect(200)).body;
      expect(flow1.cash).toEqual(flow0.cash);
      expect(flow1.net).toBe(flow0.net);
      expect(first.body).toMatchObject({ fromName: 'Kas Induk', toName: 'Brankas', amount: 500_000 });
      const again = await post('/cash/transfers', body).expect(201);
      expect(again.body.id).toBe(first.body.id);
      expect(await bal(mainCashId)).toBe(main0 - 500_000);
      expect(await bal(safeId)).toBe(2_500_000);
      expect((await get('/cash/transfers').expect(200)).body[0].id).toBe(first.body.id);

      const tooMuch = await post('/cash/transfers', { idempotencyKey: randomUUID(), fromAccountId: safeId, toAccountId: mainCashId, amount: 9_000_000 });
      expect(tooMuch.status).toBe(409);
      expect(tooMuch.body.code).toBe('INSUFFICIENT_BALANCE');
      const bank = (await post('/settings/accounts', { category: 'BANK_ACCOUNT', name: `Rek ${rand()}`, openingBalance: 100_000 }).expect(201)).body.id;
      expect((await post('/cash/transfers', { idempotencyKey: randomUUID(), fromAccountId: mainCashId, toAccountId: bank, amount: 1_000 })).body.code).toBe('INVALID_ACCOUNT');
      expect((await post('/cash/transfers', { idempotencyKey: randomUUID(), fromAccountId: safeId, toAccountId: safeId, amount: 1_000 })).body.code).toBe('SAME_ACCOUNT');
      expect((await post('/cash/transfers', { idempotencyKey: randomUUID(), fromAccountId: safeId, toAccountId: mainCashId, amount: 0 })).status).toBe(400);
      // kembali ke Kas Induk
      await post('/cash/transfers', { idempotencyKey: randomUUID(), fromAccountId: safeId, toAccountId: mainCashId, amount: 500_000 }).expect(201);
      expect(await bal(safeId)).toBe(2_000_000);
      expect(await bal(mainCashId)).toBe(main0);
    });

    it('pengeluaran Owner boleh memakai Brankas sebagai sumber dana', async () => {
      const cats = (await get('/finance/categories').expect(200)).body as { id: string; kind: string }[];
      await post('/finance/entries', { kind: 'EXPENSE', categoryId: cats.find((c) => c.kind === 'EXPENSE')!.id, accountId: safeId, amount: 20_000 }).expect(201);
      expect(await bal(safeId)).toBe(1_980_000);
      await post('/cash/transfers', { idempotencyKey: randomUUID(), fromAccountId: mainCashId, toAccountId: safeId, amount: 20_000 }).expect(201);
      expect(await bal(safeId)).toBe(2_000_000);
    });
  });

  describe('izin pencocokan untuk kasir', () => {
    it('Owner memberi izin sekali per kasir, bisa dicabut, dan kasir melihat statusnya', async () => {
      const c = await newCashier();
      expect((await c.status().expect(200)).body.permit).toBeNull();
      expect((await c.preview()).body.code).toBe('NO_PERMIT');
      expect((await c.submit([{ accountId: safeId, actualBalance: 1 }])).body.code).toBe('NO_PERMIT');

      expect((await grant(randomUUID())).status).toBe(404);
      expect((await grant(c.id, { validHours: 100 })).status).toBe(400);
      const g = await grant(c.id, { note: 'Owner sedang di luar kota' }).expect(201);
      expect((await grant(c.id)).body.code).toBe('PERMIT_EXISTS');
      const st = (await c.status().expect(200)).body.permit;
      expect(st).toMatchObject({ id: g.body.id, note: 'Owner sedang di luar kota' });
      expect(new Date(st.expiresAt).getTime()).toBeGreaterThan(Date.now() + 23 * 3_600_000);

      const ov = (await get('/cash/overview').expect(200)).body;
      expect(ov.cashiers.find((x: { id: string }) => x.id === c.id).hasActivePermit).toBe(true);
      await post(`/cash/permits/${g.body.id}/revoke`).expect(200);
      expect((await post(`/cash/permits/${g.body.id}/revoke`)).status).toBe(404);
      expect((await c.status().expect(200)).body.permit).toBeNull();
      expect((await c.preview()).status).toBe(403);
      await grant(c.id).expect(201); // setelah dicabut, boleh diberi lagi
    });

    it('izin kedaluwarsa tidak bisa dipakai dan digantikan saat Owner memberi izin baru', async () => {
      const c = await newCashier();
      const g = await grant(c.id).expect(201);
      await pool.query(`UPDATE cash_reconciliation_permits SET created_at = now() - interval '2 hours', expires_at = now() - interval '1 hour' WHERE id = $1`, [g.body.id]);
      expect((await c.status().expect(200)).body.permit).toBeNull();
      expect((await c.preview()).status).toBe(403);
      expect((await c.submit([{ accountId: safeId, actualBalance: 1 }])).body.code).toBe('PERMIT_EXPIRED');
      const ov = (await get('/cash/overview').expect(200)).body;
      expect(ov.permits.find((p: { id: string }) => p.id === g.body.id).status).toBe('EXPIRED');
      await grant(c.id).expect(201);
      expect((await pool.query(`SELECT status FROM cash_reconciliation_permits WHERE id = $1`, [g.body.id])).rows[0].status).toBe('EXPIRED');
    });
  });

  describe('pencocokan oleh kasir berizin', () => {
    it('hitung buta: tanpa saldo buku dan tanpa Brankas; hanya Kas Induk, laci sendiri, dan rekening; kirim sekali pakai', async () => {
      const c = await newCashier();
      const other = await newCashier(); // laci kasir lain tidak ikut dihitung
      await grant(c.id).expect(201);
      const prev = (await c.preview().expect(200)).body;
      const cats = prev.lines.map((l: { category: string }) => l.category) as string[];
      expect(cats.slice(0, 2)).toEqual(['MAIN_CASH', 'CASH_DRAWER']);
      expect(cats.slice(2).every((x) => x === 'BANK_ACCOUNT' || x === 'DIGITAL_ACCOUNT')).toBe(true);
      expect(prev.lines[1].accountId).toBe(c.drawerId);
      // semua rekening bank/digital aktif ikut dihitung
      const accIds = (await pool.query(`SELECT id FROM operational_accounts WHERE category IN ('BANK_ACCOUNT','DIGITAL_ACCOUNT') AND is_active`)).rows.map((r) => r.id as string);
      expect(prev.lines.slice(2).map((l: { accountId: string }) => l.accountId).sort()).toEqual(accIds.sort());
      expect(accIds).toContain(bankId);
      // Brankas tidak ada di daftar, juga tidak ikut jumlah "tidak dihitung" (karyawan tidak boleh tahu Brankas ada isinya).
      const otherDrawers = Number((await pool.query(`SELECT count(*) n FROM operational_accounts WHERE category = 'CASH_DRAWER' AND is_active AND id <> $1`, [c.drawerId])).rows[0].n);
      expect(prev.bookOnlyCount).toBe(otherDrawers);
      expect(JSON.stringify(prev)).not.toContain(safeId);
      expect(JSON.stringify(prev)).not.toMatch(/balance|expected|brankas|SAFE/i);
      expect(prev.lines.some((l: { accountId: string }) => l.accountId === other.drawerId)).toBe(false);

      const safe0 = await bal(safeId);
      const main0 = await bal(mainCashId);
      expect(main0).toBeGreaterThan(0);
      const drawer0 = await bal(c.drawerId);
      const bank0 = await bal(bankId);
      const key = randomUUID();
      const counts = await Promise.all((prev.lines as { accountId: string }[]).map(async ({ accountId }) => ({
        accountId,
        actualBalance: accountId === bankId ? bank0 - 50_000 : accountId === c.drawerId ? drawer0 + 10_000 : await bal(accountId),
      })));
      const sent = await post('/cashier/reconciliation', { idempotencyKey: key, counts, note: 'Dihitung ulang dua kali' }, c.token).expect(201);
      expect(sent.body).toEqual({ id: expect.any(String), submitted: true }); // tanpa angka selisih
      expect((await c.status().expect(200)).body.permit).toBeNull(); // izin habis
      // kirim ulang dengan kunci sama = hasil sama, tanpa menggandakan
      expect((await post('/cashier/reconciliation', { idempotencyKey: key, counts }, c.token).expect(201)).body.id).toBe(sent.body.id);
      // kunci baru tanpa izin ditolak
      expect((await c.submit(counts)).body.code).toBe('NO_PERMIT');
      // kas tidak berubah sebelum Owner menyetujui
      expect(await bal(bankId)).toBe(bank0);
      expect(await bal(c.drawerId)).toBe(drawer0);

      const list = (await get('/cash/reconciliations').expect(200)).body;
      const row = list.find((r: { id: string }) => r.id === sent.body.id);
      expect(row).toMatchObject({ status: 'PENDING_REVIEW', source: 'CASHIER_PERMIT', hasVariance: true, totalVariance: -40_000, note: 'Dihitung ulang dua kali' });
      const detail = (await get(`/cash/reconciliations/${sent.body.id}`).expect(200)).body;
      const lineOf = (id: string) => detail.lines.find((l: { accountId: string }) => l.accountId === id);
      expect(lineOf(bankId)).toMatchObject({ counted: true, expectedBalance: bank0, actualBalance: bank0 - 50_000, variance: -50_000 });
      expect(lineOf(safeId)).toMatchObject({ counted: false, expectedBalance: safe0, actualBalance: safe0, variance: 0 }); // Brankas otomatis dari catatan
      expect(lineOf(mainCashId).variance).toBe(0);
      expect(lineOf(c.drawerId).variance).toBe(10_000);
      expect(lineOf(other.drawerId)).toMatchObject({ counted: false, variance: 0 }); // memakai saldo buku
      expect((await get('/cash/overview').expect(200)).body.pendingReviewCount).toBeGreaterThanOrEqual(1);

      // Owner menyetujui: selisih dibukukan, tepat satu kali.
      const approved = (await post(`/cash/reconciliations/${sent.body.id}/approve`, { note: 'Sesuai catatan setoran' }).expect(200)).body;
      expect(approved).toMatchObject({ status: 'APPROVED', reviewNote: 'Sesuai catatan setoran' });
      expect(await bal(bankId)).toBe(bank0 - 50_000);
      expect(await bal(safeId)).toBe(safe0); // Brankas tidak tersentuh
      expect(await bal(c.drawerId)).toBe(drawer0 + 10_000);
      expect(await bal(mainCashId)).toBe(main0);
      expect((await post(`/cash/reconciliations/${sent.body.id}/approve`)).body.code).toBe('NOT_PENDING');
      expect((await post(`/cash/reconciliations/${sent.body.id}/dismiss`, { note: 'x' })).body.code).toBe('NOT_PENDING');
      const j = await pool.query(`SELECT count(*) n, sum(total_amount) t FROM journal_entries WHERE source_type = 'CASH_RECONCILIATION' AND source_id = $1`, [sent.body.id]);
      expect(Number(j.rows[0].n)).toBe(1);
      expect(Number(j.rows[0].t)).toBe(60_000);
      // Riwayat Selisih: muncul (oleh kasir berizin) lalu disetujui Owner; keduanya terkait kasir itu
      const ev = (await pool.query(`SELECT event_type, amount::int AS amount, cashier_user_id, note, journal_id FROM variance_events WHERE reconciliation_id = $1 ORDER BY occurred_at, created_at`, [sent.body.id])).rows;
      expect(ev.map((e) => e.event_type)).toEqual(['DETECTED', 'APPROVED']);
      expect(ev.every((e) => e.amount === -40_000 && e.cashier_user_id === c.id)).toBe(true);
      expect(ev[0].note).toBe('Dihitung ulang dua kali');
      expect(ev[1]).toMatchObject({ note: 'Sesuai catatan setoran' });
      expect(ev[1].journal_id).not.toBeNull();
      expect(await checkIntegrity(pool)).toEqual([]);
    });

    it('isian tidak lengkap, ganda, atau memuat kas lain ditolak dan izin tidak terpakai', async () => {
      const c = await newCashier();
      const g = await grant(c.id).expect(201);
      const ok = ((await c.preview().expect(200)).body.lines as { accountId: string }[]).map(({ accountId }) => ({ accountId, actualBalance: 1 }));
      expect(ok.length).toBeGreaterThanOrEqual(3);
      const bad = async (counts: object[]) => (await c.submit(counts)).body.code as string;
      expect(await bad(ok.slice(1))).toBe('COUNT_ACCOUNTS_MISMATCH');
      expect(await bad([...ok, ok[0]])).toBe('DUPLICATE_ACCOUNT');
      const other = await newCashier();
      expect(await bad([...ok, { accountId: other.drawerId, actualBalance: 1 }])).toBe('COUNT_ACCOUNTS_MISMATCH');
      expect(await bad([...ok, { accountId: safeId, actualBalance: 1 }])).toBe('COUNT_ACCOUNTS_MISMATCH'); // Brankas tidak boleh dikirim kasir
      expect((await c.submit([{ ...ok[0], actualBalance: -1 }, ...ok.slice(1)])).status).toBe(400);
      expect((await c.submit([{ ...ok[0], actualBalance: 1.5 }, ...ok.slice(1)])).status).toBe(400);
      expect((await pool.query(`SELECT status FROM cash_reconciliation_permits WHERE id = $1`, [g.body.id])).rows[0].status).toBe('ACTIVE');
    });
  });

  describe('pencocokan oleh Owner', () => {
    it('tanpa izin; laci dengan shift berjalan ikut dihitung; hasil tanpa selisih langsung final', async () => {
      const c = await newCashier();
      await c.openShift().expect(201);
      const prev = (await get('/cash/reconciliation/preview').expect(200)).body;
      expect(prev.lines.some((l: { accountId: string }) => l.accountId === c.drawerId)).toBe(true);
      expect(prev.lines.some((l: { accountId: string }) => l.accountId === safeId)).toBe(false); // Brankas tidak dihitung, juga oleh Owner
      expect(prev.lines.some((l: { accountId: string }) => l.accountId === bankId)).toBe(true);
      expect(prev.lines[0].category).toBe('MAIN_CASH');

      const counts = ownerCounts(await Promise.all(prev.lines.map(async (l: { accountId: string }) => [l.accountId, await bal(l.accountId)] as [string, number])));
      const res = (await post('/cash/reconciliations', { idempotencyKey: randomUUID(), counts }).expect(201)).body;
      expect(res).toMatchObject({ status: 'NO_VARIANCE', source: 'OWNER', hasVariance: false, totalVariance: 0 });
      expect((await post(`/cash/reconciliations/${res.id}/approve`)).body.code).toBe('NOT_PENDING');
      expect((await pool.query(`SELECT count(*) n FROM journal_entries WHERE source_id = $1`, [res.id])).rows[0].n).toBe('0');
      // Brankas ikut terhitung otomatis di tampilan Owner: ada di rincian, selisih nol, ikut total.
      const detail = (await get(`/cash/reconciliations/${res.id}`).expect(200)).body;
      const safeLine = detail.lines.find((l: { accountId: string }) => l.accountId === safeId);
      expect(safeLine).toMatchObject({ counted: false, variance: 0 });
      expect(safeLine.expectedBalance).toBe(safeLine.actualBalance);
      expect(detail.totalExpected).toBe(detail.lines.reduce((n: number, l: { expectedBalance: number }) => n + l.expectedBalance, 0));
    });

    it('selisih bisa tidak dibukukan dengan alasan; angka hitungan dan kas tidak berubah', async () => {
      const c = await newCashier();
      await c.openShift().expect(201);
      const prev = (await get('/cash/reconciliation/preview').expect(200)).body;
      const before = new Map<string, number>();
      for (const l of prev.lines as { accountId: string }[]) before.set(l.accountId, await bal(l.accountId));
      const counts = [...before].map(([accountId, b]) => ({ accountId, actualBalance: accountId === mainCashId ? b + 7_000 : b }));
      const res = (await post('/cash/reconciliations', { idempotencyKey: randomUUID(), counts }).expect(201)).body;
      expect(res).toMatchObject({ status: 'PENDING_REVIEW', totalVariance: 7_000 });
      expect((await post(`/cash/reconciliations/${res.id}/dismiss`, {})).body.code).toBe('NOTE_REQUIRED');
      const dismissed = (await post(`/cash/reconciliations/${res.id}/dismiss`, { note: 'Hitungan pertama keliru, dihitung ulang' }).expect(200)).body;
      expect(dismissed).toMatchObject({ status: 'DISMISSED', reviewNote: 'Hitungan pertama keliru, dihitung ulang' });
      const dev = (await pool.query(`SELECT event_type, cashier_user_id, note, journal_id FROM variance_events WHERE reconciliation_id = $1 ORDER BY occurred_at, created_at`, [res.id])).rows;
      expect(dev.map((e) => e.event_type)).toEqual(['DETECTED', 'DISMISSED']); // pencocokan Owner sendiri: tanpa kasir terkait
      expect(dev.every((e) => e.cashier_user_id === null && e.journal_id === null)).toBe(true);
      expect(dev[1].note).toBe('Hitungan pertama keliru, dihitung ulang');
      for (const [id, b] of before) expect(await bal(id)).toBe(b);
      expect((await pool.query(`SELECT count(*) n FROM journal_entries WHERE source_id = $1`, [res.id])).rows[0].n).toBe('0');
    });

    it('selisih kurang dan lebih pada kas berbeda dibukukan seimbang dan buku besar tetap konsisten', async () => {
      const prev = (await get('/cash/reconciliation/preview').expect(200)).body;
      const before = new Map<string, number>();
      for (const l of prev.lines as { accountId: string }[]) before.set(l.accountId, await bal(l.accountId));
      const counts = [...before].map(([accountId, b]) => ({ accountId, actualBalance: accountId === bankId ? b - 3_000 : accountId === mainCashId ? b + 1_000 : b }));
      const res = (await post('/cash/reconciliations', { idempotencyKey: randomUUID(), counts }).expect(201)).body;
      expect(res.totalVariance).toBe(-2_000);
      await post(`/cash/reconciliations/${res.id}/approve`).expect(200);
      expect(await bal(bankId)).toBe(before.get(bankId)! - 3_000);
      expect(await bal(mainCashId)).toBe(before.get(mainCashId)! + 1_000);
      expect(await checkIntegrity(pool)).toEqual([]);
    });

    it('kunci pengiriman ulang tidak menggandakan hasil', async () => {
      const prev = (await get('/cash/reconciliation/preview').expect(200)).body;
      const counts = ownerCounts(await Promise.all(prev.lines.map(async (l: { accountId: string }) => [l.accountId, await bal(l.accountId)] as [string, number])));
      const key = randomUUID();
      const a = (await post('/cash/reconciliations', { idempotencyKey: key, counts }).expect(201)).body;
      const b = (await post('/cash/reconciliations', { idempotencyKey: key, counts }).expect(201)).body;
      expect(b.id).toBe(a.id);
      expect((await pool.query(`SELECT count(*) n FROM cash_reconciliations WHERE idempotency_key = $1`, [key])).rows[0].n).toBe('1');
    });
  });

  describe('perlindungan di database', () => {
    it('hasil pencocokan dan rincian tidak bisa dihapus atau diubah angkanya', async () => {
      const r = (await pool.query(`SELECT id FROM cash_reconciliations ORDER BY created_at LIMIT 1`)).rows[0].id as string;
      await expect(pool.query(`DELETE FROM cash_reconciliations WHERE id = $1`, [r])).rejects.toThrow();
      await expect(pool.query(`UPDATE cash_reconciliation_lines SET actual_balance = 1 WHERE reconciliation_id = $1`, [r])).rejects.toThrow();
      await expect(pool.query(`DELETE FROM cash_reconciliation_lines WHERE reconciliation_id = $1`, [r])).rejects.toThrow();
      await expect(pool.query(`UPDATE cash_reconciliations SET total_actual = total_actual + 1, total_variance = total_variance + 1 WHERE id = $1`, [r])).rejects.toThrow();
      await expect(pool.query(`DELETE FROM cash_reconciliation_permits`)).rejects.toThrow();
    });

    it('hanya satu Brankas per outlet', async () => {
      const coa = (await pool.query(`INSERT INTO chart_of_accounts (business_id, code, name, account_type, normal_balance) VALUES ($1, '9999', 'Uji', 'ASSET', 'DEBIT') RETURNING id`, [businessId])).rows[0].id;
      await expect(
        pool.query(
          `INSERT INTO operational_accounts (business_id, outlet_id, coa_account_id, category, name, updated_at) VALUES ($1, $2, $3, 'SAFE', 'Brankas 2', now())`,
          [businessId, outletId, coa],
        ),
      ).rejects.toThrow();
    });
  });
});
