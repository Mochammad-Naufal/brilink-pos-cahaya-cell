// Tindak lanjut selisih oleh Owner: jejak hitungan terakhir, hitung ulang laci, serta riwayat dan performa di detail kasir.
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

describe.skipIf(!url)('Detail kasir dan hitung ulang laci (e2e)', () => {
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

  type C = Awaited<ReturnType<typeof newCashier>>;
  /** Buka shift dengan laci berbeda `diff` dari sistem. */
  const openWith = async (c: C, diff: number) => {
    const sys = await bal(c.drawer);
    return (await c.open(await c.counts(diff ? { [c.drawer]: { actualBalance: sys + diff, note: 'Beda dari kemarin' } } : {})).expect(201)).body.shift.id as string;
  };
  const closeWith = (c: C, actual: number, note?: string) => call('post', '/cashier/shift/close', c.token, { closings: [{ accountId: c.drawer, actualBalance: actual, ...(note ? { note } : {}) }] }).expect(200);
  const review = (shift: string, phase: 'opening-review' | 'review', body: object) => call('patch', `/owner/shifts/${shift}/${phase}`, owner, body);
  const info = async (shift: string, phase = 'OPENING') => (await call('get', `/owner/shifts/${shift}/variance?phase=${phase}`, owner).expect(200)).body;
  const ask = (shift: string, phase = 'OPENING', message?: string) => call('post', `/owner/shifts/${shift}/recount`, owner, { phase, ...(message ? { message } : {}) });
  const record = async (c: C, q = 'period=today') => (await call('get', `/owner/cashiers/${c.id}/record?${q}`, owner).expect(200)).body;

  beforeAll(async () => {
    Object.assign(process.env, { DATABASE_URL: url, JWT_ACCESS_SECRET: 'kunci-uji-hitungulang-minimal-32-karakter', BCRYPT_COST: '4' });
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

  it('jejak: hitungan terakhir dan pergerakan sesudahnya, tanpa jurnal selisih', async () => {
    const c = await newCashier();
    const s1 = await openWith(c, -10_000);
    const svc = (await call('post', '/settings/services', owner, { name: `Transfer ${rand()}`, fundFlow: 'CASH_IN_ACCOUNT_OUT', tiers: [{ minAmount: 0, maxAmount: null, feeAmount: 5_000 }] }).expect(201)).body.id;
    await call('post', '/cashier/transactions', c.token, { idempotencyKey: randomUUID(), serviceId: svc, principalAccountId: bank, principalAmount: 100_000, feePaymentMethod: 'CASH', customerName: 'Uji', destinationAccount: '123', destinationName: 'Uji' }).expect(201);
    const lines = (await call('get', '/cashier/shift/closing-preview', c.token).expect(200)).body.accounts as Line[];
    await call('post', '/cashier/shift/close', c.token, { closings: lines.map((l) => (l.accountId === c.drawer ? { accountId: l.accountId, actualBalance: 2_090_000, note: 'Salah kembalian' } : { accountId: l.accountId, actualBalance: l.expectedBalance })) }).expect(200);
    const closing = await info(s1, 'CLOSING');
    expect(closing.lastCount).toMatchObject({ kind: 'OPENING', amount: 1_990_000 });
    expect(closing.movements).toMatchObject({ total: 1, net: 105_000 }); // jurnal selisih tidak ikut
    expect(closing.lines).toEqual([expect.objectContaining({ isDrawer: true, expected: 2_095_000, actual: 2_090_000, variance: -5_000, note: 'Salah kembalian' })]);
    expect(closing).toMatchObject({ adjusted: 0, history: [{ eventType: 'DETECTED', amount: -5_000 }] });
    await grantNow(pool, c.id);
    const s2 = await openWith(c, -50_000);
    expect(await info(s2)).toMatchObject({ lastCount: { kind: 'CLOSING', amount: 2_090_000 }, movements: { total: 0, net: 0, recent: [] }, recount: null, canRequest: true });
    await call('get', `/owner/shifts/${s2}/variance?phase=ANEH`, owner).expect(400);
    await call('get', `/owner/shifts/${s2}/variance?phase=OPENING`, c.token).expect(403);
  });

  it('hitung ulang: kasir tidak melihat saldo, hasil beda menunggu Owner, dipakai sekali, lalu keputusan akhir memakai selisih bersih', async () => {
    const c = await newCashier();
    const s = await openWith(c, -50_000);
    expect((await ask(s, 'OPENING', 'Hitung lagi ya').expect(201)).body).toMatchObject({ recount: { status: 'REQUESTED' }, canRequest: false });
    expect((await ask(s).expect(409)).body.code).toBe('RECOUNT_ACTIVE');
    expect((await review(s, 'opening-review', { status: 'RESOLVED', outcome: 'CASHIER_FAULT' }).expect(409)).body.code).toBe('RECOUNT_ACTIVE');
    await review(s, 'opening-review', { status: 'REVIEWED', note: 'Tunggu hitung ulang' }).expect(200);

    // kasir: saldo laci disembunyikan sampai hasil terkirim
    const req = (await call('get', '/cashier/recount', c.token).expect(200)).body.request;
    expect(req).toMatchObject({ message: 'Hitung lagi ya' });
    expect(Object.keys(req).sort()).toEqual(['id', 'message', 'requestedAt']);
    expect((await call('get', '/cashier/shift', c.token)).body.drawer.balance).toBeNull();
    expect((await call('get', '/cashier/options', c.token)).body.cashSources.find((x: { source: string }) => x.source === 'OWN_DRAWER').balance).toBeNull();
    const other = await newCashier();
    await call('post', `/cashier/recount/${req.id}`, other.token, { actualBalance: 1 }).expect(404);
    await call('post', `/cashier/recount/${req.id}`, c.token, { actualBalance: -5 }).expect(400);
    expect((await call('post', `/cashier/recount/${req.id}`, c.token, { actualBalance: 1_980_000, note: 'Ada yang terselip' }).expect(200)).body).toEqual({ sent: true });
    await call('post', `/cashier/recount/${req.id}`, c.token, { actualBalance: 1 }).expect(409);
    expect((await call('get', '/cashier/shift', c.token)).body.drawer.balance).toBe(1_950_000);
    expect(await bal(c.drawer)).toBe(1_950_000); // belum berubah sebelum Owner memutuskan

    expect((await info(s)).recount).toMatchObject({ status: 'PENDING_REVIEW', expected: 1_950_000, actual: 1_980_000, variance: 30_000, stale: false });
    const att = (await call('get', '/owner/attention', owner).expect(200)).body;
    expect(att.actionItems.find((a: { id: string }) => a.id === `varo-${s}`)).toMatchObject({ status: 'pending', recountStatus: 'PENDING_REVIEW' });
    expect(att.attentionItems.find((a: { id: string }) => a.id === `att-varo-${s}`).title).toContain('Hasil hitung ulang');
    await call('post', `/owner/recounts/${req.id}/decide`, owner, { apply: false }).expect(400); // alasan wajib
    expect((await call('post', `/owner/recounts/${req.id}/cancel`, owner).expect(409)).body.code).toBe('NOT_CANCELLABLE');
    const both = await Promise.all([1, 2].map(() => call('post', `/owner/recounts/${req.id}/decide`, owner, { apply: true })));
    expect(both.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(await bal(c.drawer)).toBe(1_980_000);
    const seen = await info(s);
    expect(seen).toMatchObject({ adjusted: 30_000, lines: [{ variance: -50_000 }] }); // selisih akhir yang ditampilkan ke Owner = -20.000
    expect(seen.history.map((h: { eventType: string }) => h.eventType)).toEqual(['DETECTED', 'RECOUNT_REQUESTED', 'MONITORING', 'RECOUNT_DIFFERENT', 'RECOUNT_APPLIED']);

    await review(s, 'opening-review', { status: 'RESOLVED', outcome: 'CASHIER_FAULT', note: 'Diakui kasir' }).expect(200);
    expect((await events(s)).map((e) => [e.event_type, e.amount])).toEqual([
      ['DETECTED', -50_000], ['RECOUNT_REQUESTED', 0], ['MONITORING', -50_000], ['RECOUNT_DIFFERENT', 30_000], ['RECOUNT_APPLIED', 30_000], ['CONFIRMED_CASHIER', -20_000],
    ]);
    expect((await record(c)).confirmed).toEqual({ count: 1, short: 20_000, over: 0 });
    expect((await ask(s).expect(409)).body.code).toBe('ALREADY_RESOLVED');
    await expect(pool.query(`UPDATE drawer_recounts SET actual_balance = 1 WHERE id = $1`, [req.id])).rejects.toThrow();
    await expect(pool.query(`DELETE FROM drawer_recounts WHERE id = $1`, [req.id])).rejects.toThrow();
  });

  it('hasil cocok langsung selesai; permintaan bisa dibatalkan; selisih rekening tidak memakai hitung ulang laci', async () => {
    const c = await newCashier();
    const s = await openWith(c, -10_000);
    let id = (await ask(s).expect(201)).body.recount.id;
    expect((await call('post', `/owner/recounts/${id}/cancel`, owner).expect(200)).body).toMatchObject({ recount: { status: 'CANCELLED' }, canRequest: true });
    expect((await call('get', '/cashier/recount', c.token)).body.request).toBeNull();
    id = (await ask(s).expect(201)).body.recount.id;
    await call('post', `/cashier/recount/${id}`, c.token, { actualBalance: 1_990_000 }).expect(200);
    expect((await info(s)).recount).toMatchObject({ status: 'MATCHED', variance: 0 });
    await review(s, 'opening-review', { status: 'RESOLVED', outcome: 'NOT_CASHIER_FAULT', note: 'Diambil Owner' }).expect(200);
    expect((await record(c)).confirmed.count).toBe(0);

    await pool.query(`UPDATE shifts SET status = 'CLOSED', closed_at = now() WHERE status = 'OPEN'`);
    const b = await newCashier();
    const sb = (await b.open(await b.counts({ [bank]: { actualBalance: (await bal(bank)) + 1_000, note: 'Bunga' } })).expect(201)).body.shift.id;
    expect(await info(sb)).toMatchObject({ canRequest: false, lines: [{ isDrawer: false, variance: 1_000, note: 'Bunga' }] });
    expect((await ask(sb).expect(409)).body.code).toBe('NO_DRAWER_VARIANCE');
  });

  it('hasil lama tidak dibukukan bila laci sudah dihitung lagi, untuk hitung ulang maupun pencocokan saldo', async () => {
    const c = await newCashier();
    const s = await openWith(c, -50_000);
    const id = (await ask(s).expect(201)).body.recount.id;
    await call('post', `/cashier/recount/${id}`, c.token, { actualBalance: 2_000_000 }).expect(200); // +50.000, menunggu Owner
    // pencocokan saldo oleh Owner juga menemukan +50.000 dan ikut menunggu
    const prev = (await call('get', '/cash/reconciliation/preview', owner).expect(200)).body.lines as { accountId: string }[];
    const counts = await Promise.all(prev.map(async (l) => ({ accountId: l.accountId, actualBalance: l.accountId === c.drawer ? 2_000_000 : Math.max(0, await bal(l.accountId)) })));
    const rec = (await call('post', '/cash/reconciliations', owner, { idempotencyKey: randomUUID(), counts }).expect(201)).body;
    expect(rec.status).toBe('PENDING_REVIEW');
    await closeWith(c, 2_000_000, 'Uangnya ketemu'); // tutup shift sudah menyamakan saldo
    expect(await bal(c.drawer)).toBe(2_000_000);

    expect((await info(s)).recount.stale).toBe(true);
    expect((await call('post', `/owner/recounts/${id}/decide`, owner, { apply: true }).expect(409)).body.code).toBe('COUNT_STALE');
    expect((await call('post', `/cash/reconciliations/${rec.id}/approve`, owner, {}).expect(409)).body.code).toBe('COUNT_STALE');
    await call('post', `/owner/recounts/${id}/decide`, owner, { apply: false, note: 'Sudah dihitung lagi' }).expect(200);
    await call('post', `/cash/reconciliations/${rec.id}/dismiss`, owner, { note: 'Sudah dihitung lagi' }).expect(200);
    expect(await bal(c.drawer)).toBe(2_000_000);
    expect(await checkIntegrity(pool)).toEqual([]);
  });

  it('detail kasir: selisih buka shift terlihat, riwayat dan performa benar, hanya Owner', async () => {
    const c = await newCashier();
    const s1 = await openWith(c, 0);
    await closeWith(c, 2_000_000);
    await grantNow(pool, c.id);
    const s2 = await openWith(c, -50_000);
    const overview = async () => (await call('get', '/owner/cashiers-overview', owner).expect(200)).body.cashiers.find((x: { id: string }) => x.id === c.id);
    expect((await overview()).pendingReview).toBe(1);
    let r = await record(c);
    expect(r.pending).toMatchObject([{ id: `varo-${s2}`, phase: 'OPENING', variance: -50_000 }]);
    expect(r.shifts).toEqual({ closed: 1, neat: 1, autoClosed: 0 }); // shift berjalan belum dihitung
    expect(r.confirmed.count).toBe(0); // belum diputuskan = belum masuk performa
    await closeWith(c, 1_945_000, 'Kembalian');

    const sh = (await call('get', `/owner/cashiers/${c.id}/shifts`, owner).expect(200)).body;
    expect(sh.hasMore).toBe(false);
    expect(sh.shifts[0]).toMatchObject({ id: s2, hasOpeningVariance: true, openingVariance: -50_000, openingReviewStatus: 'NOT_REVIEWED', hasVariance: true, variance: -5_000 });
    expect(sh.shifts[0].opening[0]).toMatchObject({ expected: 2_000_000, actual: 1_950_000, note: 'Beda dari kemarin' });
    expect(sh.shifts[1]).toMatchObject({ id: s1, hasOpeningVariance: false, openingVariance: 0, variance: 0 });

    await review(s2, 'opening-review', { status: 'RESOLVED', outcome: 'NOT_CASHIER_FAULT', note: 'Diambil Owner' }).expect(200);
    await review(s2, 'review', { status: 'RESOLVED', outcome: 'CASHIER_FAULT' }).expect(200);
    r = await record(c);
    expect(r).toMatchObject({ pending: [], confirmed: { count: 1, short: 5_000, over: 0 }, shifts: { closed: 2, neat: 1 }, transactions: { count: 0, fee: 0 } });
    expect((await overview()).pendingReview).toBe(0);
    expect((await record(c, 'period=custom&from=2020-01-01&to=2020-01-31')).shifts.closed).toBe(0);
    const v = (await call('get', `/owner/cashiers/${c.id}/variances`, owner).expect(200)).body;
    expect(v.items).toMatchObject([
      { source: 'SHIFT', amount: -5_000, status: 'CONFIRMED_CASHIER', finalAmount: -5_000 },
      { source: 'SHIFT_OPENING', amount: -50_000, status: 'NOT_CASHIER_FAULT' },
    ]);
    expect(v.items[0].history).toHaveLength(2);
    expect((await call('get', `/owner/cashiers/${c.id}/variances?offset=2`, owner).expect(200)).body).toEqual({ hasMore: false, items: [] });
    for (const p of ['record', 'variances', 'shifts']) await call('get', `/owner/cashiers/${c.id}/${p}`, c.token).expect(403);
    await call('get', `/owner/cashiers/${randomUUID()}/record`, owner).expect(404);
  });
});
