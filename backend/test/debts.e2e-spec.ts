// Penyelesaian selisih: tanggungan kasir, penggantian, potong gaji, pembebasan, dan dampaknya di laporan keuangan.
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

describe.skipIf(!url)('Penyelesaian selisih kasir (e2e)', () => {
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
    Object.assign(process.env, { DATABASE_URL: url, JWT_ACCESS_SECRET: 'kunci-uji-penyelesaian-minimal-32-karakter', BCRYPT_COST: '4' });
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

  // Laporan memakai database bersama, jadi yang dibandingkan selalu perubahannya.
  const today = async () => (await pool.query(`SELECT to_char(now() AT TIME ZONE 'Asia/Jakarta', 'YYYY-MM-DD') d`)).rows[0].d as string;
  const report = async () => { const d = await today(); return (await call('get', `/finance/report?from=${d}&to=${d}`, owner).expect(200)).body; };
  const zero = { short: 0, over: 0, claimed: 0, waived: 0 };
  const delta = (a: { net: number; totalRevenue: number; totalExpense: number; variance: typeof zero | null }, b: typeof a) => {
    const [x, y] = [a.variance ?? zero, b.variance ?? zero];
    return { net: b.net - a.net, revenue: b.totalRevenue - a.totalRevenue, short: y.short - x.short, over: y.over - x.over, claimed: y.claimed - x.claimed, waived: y.waived - x.waived };
  };
  const debts = async (c: C) => (await call('get', `/owner/cashiers/${c.id}/debts`, owner).expect(200)).body;
  const settle = (id: string, body: object) => call('post', `/owner/debts/${id}/settlements`, owner, { idempotencyKey: randomUUID(), ...body });
  const confirm = (s: string, phase: 'opening-review' | 'review' = 'opening-review') => review(s, phase, { status: 'RESOLVED', outcome: 'CASHIER_FAULT' }).expect(200);
  const mainCash = async () => (await pool.query(`SELECT id FROM operational_accounts WHERE category = 'MAIN_CASH' AND business_id = $1`, [businessId])).rows[0].id as string;

  it('dikonfirmasi -> piutang; diganti sebagian + dibebaskan; laba hanya turun sebesar yang ditanggung toko', async () => {
    const r0 = await report();
    const flow0 = (await call('get', '/owner/cashflow?period=today', owner)).body.net;
    const c = await newCashier();
    const s = await openWith(c, -50_000);
    expect(delta(r0, await report())).toEqual({ net: -50_000, revenue: 0, short: 50_000, over: 0, claimed: 0, waived: 0 });
    expect((await debts(c)).debts).toEqual([]);
    await confirm(s);
    expect(delta(r0, await report())).toEqual({ net: 0, revenue: 0, short: 50_000, over: 0, claimed: 50_000, waived: 0 });
    const d0 = await debts(c);
    expect(d0).toMatchObject({ totalRemaining: 50_000, debts: [{ phase: 'OPENING', amount: 50_000, remaining: 50_000, settlements: [] }] });
    const id = d0.debts[0].id;
    const main = await mainCash();
    const main0 = await bal(main);

    expect((await settle(id, { method: 'PAID', amount: 60_000, accountId: main }).expect(409)).body.code).toBe('EXCEEDS_REMAINING');
    const key = randomUUID();
    await call('post', `/owner/debts/${id}/settlements`, owner, { idempotencyKey: key, method: 'PAID', amount: 30_000, accountId: main }).expect(201);
    await call('post', `/owner/debts/${id}/settlements`, owner, { idempotencyKey: key, method: 'PAID', amount: 30_000, accountId: main }).expect(201); // kirim ulang tidak menggandakan
    expect(await bal(main)).toBe(main0 + 30_000);
    expect((await debts(c)).totalRemaining).toBe(20_000);
    expect((await report()).receivables.find((x: { cashierId: string }) => x.cashierId === c.id).remaining).toBe(20_000);

    await settle(id, { method: 'WAIVED', amount: 20_000 }).expect(400); // alasan wajib
    const done = (await settle(id, { method: 'WAIVED', amount: 20_000, note: 'Kasir baru' }).expect(201)).body;
    expect(done).toMatchObject({ totalRemaining: 0 });
    expect((await settle(id, { method: 'WAIVED', amount: 1, note: 'x' }).expect(409)).body.code).toBe('EXCEEDS_REMAINING');
    expect(delta(r0, await report())).toEqual({ net: -20_000, revenue: 0, short: 50_000, over: 0, claimed: 50_000, waived: 20_000 });
    expect((await report()).receivables.some((x: { cashierId: string }) => x.cashierId === c.id)).toBe(false);
    expect((await call('get', '/owner/cashflow?period=today', owner)).body.net).toBe(flow0); // penggantian bukan arus kas usaha
    // riwayat tetap ada setelah lunas
    const v = (await call('get', `/owner/cashiers/${c.id}/variances`, owner).expect(200)).body.items[0];
    expect(v).toMatchObject({ status: 'CONFIRMED_CASHIER', debt: { amount: 50_000, remaining: 0, waived: 20_000 } });
    expect(v.history.map((e: { eventType: string }) => e.eventType)).toEqual(['DETECTED', 'CONFIRMED_CASHIER', 'SETTLED_PAID', 'SETTLED_WAIVED']);
    expect((await record(c)).confirmed).toEqual({ count: 1, short: 50_000, over: 0 });
    expect(await checkIntegrity(pool)).toEqual([]);
  });

  it('potong gaji menjadi biaya gaji; pembatalan mengembalikan sisa; jurnal pembalik, bukan hapus', async () => {
    const c = await newCashier();
    await confirm(await openWith(c, -40_000));
    const id = (await debts(c)).debts[0].id;
    const cat = ((await call('get', '/finance/categories', owner)).body as { id: string; kind: string; name: string }[]).find((x) => x.kind === 'EXPENSE')!;
    const line = async () => ((await report()).expense as { name: string; amount: number }[]).find((x) => x.name === cat.name)?.amount ?? 0;
    const [r0, e0] = [await report(), await line()];
    await settle(id, { method: 'SALARY', amount: 40_000 }).expect(400);
    const st = (await settle(id, { method: 'SALARY', amount: 40_000, categoryId: cat.id }).expect(201)).body.debts[0].settlements[0];
    expect((await line()) - e0).toBe(40_000);
    expect((await report()).net - r0.net).toBe(-40_000);
    await call('post', `/owner/debt-settlements/${st.id}/reverse`, owner, { reason: '' }).expect(400);
    const two = await Promise.all([1, 2].map(() => call('post', `/owner/debt-settlements/${st.id}/reverse`, owner, { reason: 'Salah kasir' })));
    expect(two.map((x) => x.status).sort()).toEqual([200, 409]);
    expect((await debts(c)).totalRemaining).toBe(40_000);
    expect((await report()).net).toBe(r0.net);
    await expect(pool.query(`UPDATE cashier_debts SET amount = 1 WHERE id = $1`, [id])).rejects.toThrow();
    await expect(pool.query(`DELETE FROM cashier_debt_settlements WHERE id = $1`, [st.id])).rejects.toThrow();
    await expect(pool.query(`UPDATE cashier_debt_settlements SET reversal_reason = 'x' WHERE id = $1`, [st.id])).rejects.toThrow();
  });

  it('uang pengganti ke laci saat shift berjalan: hitungan tutup shift cocok, dan tidak bisa dibatalkan setelah laci dihitung', async () => {
    const c = await newCashier();
    await confirm(await openWith(c, -50_000));
    const d = await debts(c);
    const other = await newCashier();
    expect((await settle(d.debts[0].id, { method: 'PAID', amount: 10_000, accountId: other.drawer }).expect(400)).body.code).toBe('INVALID_ACCOUNT'); // laci kasir lain
    const st = (await settle(d.debts[0].id, { method: 'PAID', amount: 50_000, accountId: c.drawer }).expect(201)).body.debts[0].settlements[0];
    expect(await bal(c.drawer)).toBe(2_000_000);
    const lines = (await call('get', '/cashier/shift/closing-preview', c.token).expect(200)).body.accounts as Line[];
    expect(lines).toMatchObject([{ accountId: c.drawer, expectedBalance: 2_000_000 }]);
    await closeWith(c, 2_000_000);
    expect((await call('post', `/owner/debt-settlements/${st.id}/reverse`, owner, { reason: 'Coba' }).expect(409)).body.code).toBe('COUNT_STALE');
  });

  it('selisih lebih, bukan kesalahan kasir, dan lupa tutup shift tidak menimbulkan tanggungan; kurang dan lebih tampil terpisah', async () => {
    const r0 = await report();
    const a = await newCashier();
    const sa = await openWith(a, 25_000);
    await confirm(sa);
    await closeWith(a, 2_000_000, 'Kurang 25 ribu');
    await review(sa, 'review', { status: 'RESOLVED', outcome: 'NOT_CASHIER_FAULT', note: 'Diambil Owner' }).expect(200);
    expect((await debts(a)).debts).toEqual([]);
    const r1 = await report();
    expect(delta(r0, r1)).toEqual({ net: 0, revenue: 0, short: 25_000, over: 25_000, claimed: 0, waived: 0 });
    expect((r1.expense as { code: string }[]).some((x) => x.code === '5101')).toBe(true);

    // hitung ulang mengurangi selisih asalnya, bukan menjadi selisih "lebih" baru; tanggungan memakai selisih bersih
    const b = await newCashier();
    const sb = await openWith(b, -50_000);
    const rid = (await ask(sb).expect(201)).body.recount.id;
    await call('post', `/cashier/recount/${rid}`, b.token, { actualBalance: 1_980_000 }).expect(200);
    await call('post', `/owner/recounts/${rid}/decide`, owner, { apply: true }).expect(200);
    await confirm(sb);
    expect((await debts(b)).totalRemaining).toBe(20_000);
    expect(delta(r1, await report())).toEqual({ net: 0, revenue: 0, short: 20_000, over: 0, claimed: 20_000, waived: 0 });
  });

  it('kasir melihat tanggungannya sendiri dan menanggapi sekali; keberatan sampai ke Owner', async () => {
    const [c, x] = [await newCashier(), await newCashier()];
    await pool.query(`UPDATE shifts SET status = 'CLOSED', closed_at = now() WHERE status = 'OPEN'`);
    const s = await openWith(c, -15_000);
    await review(s, 'opening-review', { status: 'REVIEWED', note: 'RAHASIA OWNER' }).expect(200);
    expect(JSON.stringify((await call('get', '/cashier/debts', c.token).expect(200)).body)).not.toContain('RAHASIA');
    await review(s, 'opening-review', { status: 'RESOLVED', outcome: 'CASHIER_FAULT', note: 'Diakui' }).expect(200);
    const mine = (await call('get', '/cashier/debts', c.token).expect(200)).body;
    expect(mine).toMatchObject({ totalRemaining: 15_000, needsResponse: 1, debts: [{ amount: 15_000, decisionNote: 'Diakui' }] });
    const id = mine.debts[0].id;
    await call('post', `/cashier/debts/${id}/respond`, x.token, { response: 'ACKNOWLEDGED' }).expect(404);
    await call('post', `/cashier/debts/${id}/respond`, c.token, { response: 'OBJECTED' }).expect(400);
    await call('post', `/cashier/debts/${id}/respond`, c.token, { response: 'OBJECTED', note: 'Uang diambil Owner' }).expect(200);
    await call('post', `/cashier/debts/${id}/respond`, c.token, { response: 'ACKNOWLEDGED' }).expect(409);
    const bell = async () => (await call('get', '/owner/attention', owner)).body.attentionItems.find((i: { id: string }) => i.id === `att-debt-${id}`);
    expect(await bell()).toMatchObject({ type: 'cashier_objection', cashierId: c.id });
    const ov = (await call('get', '/owner/cashiers-overview', owner)).body.cashiers.find((k: { id: string }) => k.id === c.id);
    expect(ov.debtRemaining).toBe(15_000);
    await settle(id, { method: 'WAIVED', amount: 15_000, note: 'Benar, diambil Owner' }).expect(201);
    expect(await bell()).toBeUndefined();
    await call('get', '/cashier/debts', owner).expect(403);
    await call('get', `/owner/cashiers/${c.id}/debts`, c.token).expect(403);
    await call('post', `/owner/debts/${id}/settlements`, c.token, { idempotencyKey: randomUUID(), method: 'WAIVED', amount: 1, note: 'x' }).expect(403);
  });

  it('akun piutang tidak pernah bercampur dengan akun rekening, dan laba kotor sama dengan Dashboard', async () => {
    await call('post', '/settings/accounts', owner, { category: 'BANK_ACCOUNT', name: `Rek ${rand()}`, openingBalance: 0 }).expect(201);
    const mixed = await pool.query(`SELECT 1 FROM operational_accounts a JOIN chart_of_accounts c ON c.id = a.coa_account_id WHERE c.code = '1301-K' OR c.name = 'Piutang Kasir'`);
    expect(mixed.rowCount).toBe(0);
    // saldo akun piutang di buku besar = jumlah sisa semua tanggungan
    const led = Number((await pool.query(`SELECT COALESCE(sum(CASE l.side WHEN 'DEBIT' THEN l.amount ELSE -l.amount END), 0) v FROM ledger_entries l JOIN chart_of_accounts c ON c.id = l.coa_account_id WHERE c.code = '1301-K'`)).rows[0].v);
    expect(led).toBe((await report()).receivables.reduce((a: number, r: { remaining: number }) => a + r.remaining, 0));
    const c = await newCashier();
    await openWith(c, 0);
    const [r0, k0] = [(await report()).grossProfit, (await call('get', '/owner/overview?period=today', owner)).body.kpis.estimatedProfit];
    const svc = (await call('post', '/settings/services', owner, { name: `Transfer ${rand()}`, fundFlow: 'CASH_IN_ACCOUNT_OUT', tiers: [{ minAmount: 0, maxAmount: null, feeAmount: 5_000, systemFee: 4_000, commissionPercent: 50 }] }).expect(201)).body.id;
    await call('post', '/cashier/transactions', c.token, { idempotencyKey: randomUUID(), serviceId: svc, principalAccountId: bank, principalAmount: 100_000, feePaymentMethod: 'CASH', customerName: 'Uji', destinationAccount: '123', destinationName: 'Uji' }).expect(201);
    expect((await report()).grossProfit - r0).toBe(3_000); // 5.000 + 2.000 - 4.000
    expect((await call('get', '/owner/overview?period=today', owner)).body.kpis.estimatedProfit - k0).toBe(3_000);
  });
});
