// P-39: kasir menghitung sendiri laci dan rekening saat buka shift; selisihnya ditinjau Owner lewat Riwayat Selisih.
import { randomBytes, randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import bcrypt from 'bcryptjs';
import pg from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { checkIntegrity } from '../scripts/check-integrity.js';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { grantNow } from './helpers/schedule.js';

const url = process.env.TEST_DATABASE_URL;
const PASSWORD = 'PasswordUji-12345';
const rand = () => randomBytes(4).toString('hex');
type Line = { accountId: string; name: string; category: string; expectedBalance: number };

describe.skipIf(!url)('Buka shift dihitung kasir (e2e)', () => {
  let app: INestApplication; let pool: pg.Pool; let owner: string; let businessId: string; let bank: string;
  const http = () => app.getHttpServer();
  const call = (m: 'get' | 'post' | 'patch', path: string, token: string, body?: object) => {
    const r = request(http())[m](`/api/v1${path}`).set({ Authorization: `Bearer ${token}` });
    return body ? r.send(body) : r;
  };
  const login = async (username: string) => (await request(http()).post('/api/v1/auth/login').send({ username, password: PASSWORD })).body.accessToken as string;
  const bal = async (id: string) => Number((await pool.query(`SELECT current_balance FROM operational_accounts WHERE id = $1`, [id])).rows[0].current_balance);
  const events = async (shiftId: string) => (await pool.query(`SELECT source, event_type, amount::int, note FROM variance_events WHERE shift_id = $1 ORDER BY occurred_at, created_at`, [shiftId])).rows;

  async function newCashier(openingCash = 2_000_000) {
    const username = `b_${rand()}`;
    const id = (await call('post', '/settings/cashiers', owner, { fullName: `Kasir ${username}`, username, openingCash }).expect(201)).body.cashier.id as string;
    await pool.query(`UPDATE users SET password_hash = $2, must_change_password = false WHERE id = $1`, [id, await bcrypt.hash(PASSWORD, 4)]);
    const drawer = (await pool.query(`SELECT id FROM operational_accounts WHERE cashier_user_id = $1`, [id])).rows[0].id as string;
    await grantNow(pool, id);
    const token = await login(username);
    const preview = async () => (await call('get', '/cashier/shift/opening-preview', token).expect(200)).body as { othersActive: boolean; accounts: Line[] };
    return {
      id, drawer, token, preview,
      /** Hitungan sama dengan sistem, kecuali yang ditimpa. */
      counts: async (over: Record<string, { actualBalance?: number; note?: string }> = {}) =>
        (await preview()).accounts.map((l) => ({ accountId: l.accountId, actualBalance: l.expectedBalance, ...over[l.accountId] })),
      open: (counts: object[]) => call('post', '/cashier/shift/open', token, { counts }),
    };
  }

  beforeAll(async () => {
    Object.assign(process.env, { DATABASE_URL: url, JWT_ACCESS_SECRET: 'kunci-uji-bukashift-minimal-32-karakter-1', BCRYPT_COST: '4' });
    pool = new pg.Pool({ connectionString: url, max: 3 });
    businessId = (await pool.query(`SELECT id FROM businesses LIMIT 1`)).rows[0].id;
    const ref = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = ref.createNestApplication(); configureApp(app); await app.init();
    const username = `o_${rand()}`;
    await pool.query(`INSERT INTO users (business_id, username, full_name, role, password_hash, must_change_password, updated_at) VALUES ($1, $2, 'Owner Uji', 'OWNER', $3, false, now())`,
      [businessId, username, await bcrypt.hash(PASSWORD, 4)]);
    owner = await login(username);
    bank = (await call('post', '/settings/accounts', owner, { category: 'BANK_ACCOUNT', name: `Rek Buka ${rand()}`, openingBalance: 5_000_000 }).expect(201)).body.id;
  });
  // Tes di berkas ini bergantung pada "ada/tidak ada kasir lain yang aktif", jadi shift tersisa ditutup dulu.
  beforeEach(async () => { await pool.query(`UPDATE shifts SET status = 'CLOSED', closed_at = now(), updated_at = now() WHERE status = 'OPEN'`); });
  afterAll(async () => { await app?.close(); await pool?.end(); });

  it('hitungan cocok: laci di urutan pertama, semua rekening ikut dihitung, tanpa jurnal dan tanpa selisih', async () => {
    const c = await newCashier();
    const p = await c.preview();
    expect(p.othersActive).toBe(false);
    expect(p.accounts[0].accountId).toBe(c.drawer);
    expect(p.accounts.map((a) => a.accountId)).toContain(bank);
    expect(p.accounts.every((a) => ['CASH_DRAWER', 'BANK_ACCOUNT', 'DIGITAL_ACCOUNT'].includes(a.category))).toBe(true); // tanpa Kas Induk dan Brankas
    const s = (await c.open(await c.counts()).expect(201)).body.shift;
    expect(s.openingCash).toBe(2_000_000);
    expect(await events(s.id)).toEqual([]);
    expect((await pool.query(`SELECT count(*)::int n FROM journal_entries WHERE source_id = $1`, [s.id])).rows[0].n).toBe(0);
    expect((await call('get', '/cashier/shift/opening-preview', c.token)).body.code).toBe('SHIFT_ALREADY_OPEN');
  });

  it('selisih wajib catatan; saldo mengikuti hitungan; bukan kas masuk/keluar shift; Owner memutuskan sekali', async () => {
    const c = await newCashier();
    const short = { [c.drawer]: { actualBalance: 1_950_000 }, [bank]: { actualBalance: 5_010_000, note: 'Bunga bank' } };
    const e = (await c.open(await c.counts(short)).expect(400)).body;
    expect(e.code).toBe('VARIANCE_NOTE_REQUIRED');
    expect(await bal(c.drawer)).toBe(2_000_000);
    expect((await pool.query(`SELECT count(*)::int n FROM shifts WHERE cashier_user_id = $1`, [c.id])).rows[0].n).toBe(0);

    short[c.drawer] = { actualBalance: 1_950_000, note: 'Uang kurang sejak kemarin' } as never;
    const flow0 = (await call('get', '/owner/cashflow?period=today', owner).expect(200)).body.net;
    const s = (await c.open(await c.counts(short)).expect(201)).body.shift;
    expect(s.openingCash).toBe(1_950_000);
    expect([await bal(c.drawer), await bal(bank)]).toEqual([1_950_000, 5_010_000]);
    expect(await events(s.id)).toMatchObject([{ source: 'SHIFT_OPENING', event_type: 'DETECTED', amount: -40_000 }]);
    expect((await call('get', '/owner/cashflow?period=today', owner).expect(200)).body.net).toBe(flow0);
    // kartu Saldo rekening: selisih masuk ke saldo awal, bukan "masuk"
    const row = (await call('get', '/cashier/accounts-flow', c.token).expect(200)).body.accounts.find((a: { id: string }) => a.id === bank);
    expect(row).toMatchObject({ opening: 5_010_000, in: 0, out: 0, balance: 5_010_000 });
    // rekening yang tidak dipakai bertransaksi tidak ikut diminta saat tutup shift
    expect((await call('get', '/cashier/shift/closing-preview', c.token).expect(200)).body.accounts.map((a: Line) => a.accountId)).toEqual([c.drawer]);
    const list = (await call('get', '/owner/shifts?period=today', owner).expect(200)).body.find((x: { id: string }) => x.id === s.id);
    expect(list).toMatchObject({ startingCash: 1_950_000, cashIn: 0, cashOut: 0, hasOpeningVariance: true, openingReviewStatus: 'NOT_REVIEWED' });

    // Owner melihat dan memutuskan walau shift masih berjalan
    const att = async () => (await call('get', '/owner/attention', owner).expect(200)).body;
    const item = (await att()).actionItems.find((a: { id: string }) => a.id === `varo-${s.id}`);
    expect(item).toMatchObject({ phase: 'OPENING', variance: -40_000, systemCash: 2_000_000, actualCash: 1_950_000, status: 'pending' });
    expect(item.cashierNote).toContain('Uang kurang sejak kemarin');
    expect((await att()).attentionItems.some((a: { id: string }) => a.id === `att-varo-${s.id}`)).toBe(true);
    const review = (body: object, token = owner) => call('patch', `/owner/shifts/${s.id}/opening-review`, token, body);
    await review({ status: 'REVIEWED' }, c.token).expect(403);
    await review({ status: 'RESOLVED', outcome: 'NOT_CASHIER_FAULT' }).expect(400); // alasan wajib
    await review({ status: 'REVIEWED', note: 'Dicek dulu' }).expect(200);
    await review({ status: 'RESOLVED', outcome: 'NOT_CASHIER_FAULT', note: 'Diambil Owner tanpa dicatat' }).expect(200);
    expect((await review({ status: 'REVIEWED' }).expect(409)).body.code).toBe('ALREADY_RESOLVED');
    expect((await events(s.id)).map((x) => x.event_type)).toEqual(['DETECTED', 'MONITORING', 'NOT_CASHIER_FAULT']);
    expect((await att()).actionItems.some((a: { id: string }) => a.id === `varo-${s.id}`)).toBe(false);

    // selisih saat tutup berdiri sendiri: bisa muncul dan ditinjau terpisah pada shift yang sama
    await call('post', '/cashier/shift/close', c.token, { closings: [{ accountId: c.drawer, actualBalance: 1_940_000, note: 'Salah kembalian' }] }).expect(200);
    const items = (await att()).actionItems.filter((a: { shiftId: string }) => a.shiftId === s.id);
    expect(items).toMatchObject([{ id: `var-${s.id}`, phase: 'CLOSING', variance: -10_000 }]);
    expect(items[0].history).toHaveLength(1);
    expect(await bal(c.drawer)).toBe(1_940_000);
  });

  it('kasir kedua cukup menghitung laci; mengirim rekening atau daftar yang sudah berubah ditolak', async () => {
    const [a, b] = [await newCashier(), await newCashier()];
    const stale = await b.counts(); // diambil saat belum ada yang aktif: berisi rekening
    expect(stale.length).toBeGreaterThan(1);
    await a.open(await a.counts()).expect(201);
    expect((await b.open(stale).expect(409)).body.code).toBe('OPENING_ACCOUNTS_CHANGED');
    expect(await b.preview()).toMatchObject({ othersActive: true, accounts: [{ accountId: b.drawer }] });
    await b.open(await b.counts()).expect(201);
  });

  it('dua kasir membuka bersamaan: hanya satu yang menghitung rekening', async () => {
    const [a, b] = [await newCashier(), await newCashier()];
    const [ca, cb] = [await a.counts(), await b.counts()];
    const codes = (await Promise.all([a.open(ca), b.open(cb)])).map((r) => r.status).sort();
    expect(codes).toEqual([201, 409]);
  });

  it('laci tercatat minus tidak lagi menghalangi buka maupun tutup shift', async () => {
    const c = await newCashier(100_000);
    await c.open(await c.counts()).expect(201);
    const svc = (await call('post', '/settings/services', owner, { name: `Tarik ${rand()}`, fundFlow: 'ACCOUNT_IN_CASH_OUT', tiers: [{ minAmount: 0, maxAmount: null, feeAmount: 5_000 }] }).expect(201)).body;
    await call('post', '/cashier/transactions', c.token, { idempotencyKey: randomUUID(), serviceId: svc.id, principalAccountId: bank, principalAmount: 300_000, feePaymentMethod: 'CASH', customerName: 'Uji' }).expect(201);
    const minus = await bal(c.drawer);
    expect(minus).toBeLessThan(0);
    const lines = (await call('get', '/cashier/shift/closing-preview', c.token).expect(200)).body.accounts as Line[];
    await call('post', '/cashier/shift/close', c.token, { closings: lines.map((l) => ({ accountId: l.accountId, actualBalance: Math.max(0, l.expectedBalance), ...(l.expectedBalance < 0 ? { note: 'Pakai uang pribadi' } : {}) })) }).expect(200);
    expect(await bal(c.drawer)).toBe(0);
    await grantNow(pool, c.id);
    await c.open(await c.counts({ [c.drawer]: { actualBalance: 500_000, note: 'Modal dari Owner' } })).expect(201);
    expect(await bal(c.drawer)).toBe(500_000);
  });

  it('isian tidak sah ditolak; hitungan awal tidak bisa diubah di database; buku besar konsisten', async () => {
    const c = await newCashier();
    await call('post', '/cashier/shift/open', c.token).expect(400);
    await c.open([]).expect(400);
    await c.open([{ accountId: c.drawer, actualBalance: -1 }]).expect(400);
    const counts = await c.counts();
    expect((await c.open([...counts, counts[0]]).expect(400)).body.code).toBe('DUPLICATE_ACCOUNT');
    const s = (await c.open(counts).expect(201)).body.shift;
    await expect(pool.query(`UPDATE shift_account_openings SET actual_balance = 1 WHERE shift_id = $1`, [s.id])).rejects.toThrow();
    await expect(pool.query(`DELETE FROM shift_account_openings WHERE shift_id = $1`, [s.id])).rejects.toThrow();
    expect(await checkIntegrity(pool)).toEqual([]);
  });
});
