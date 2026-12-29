// Gaji kasir: nominal per bulan, pembayaran dengan potongan tanggungan, pembatalan, slip kasir, dan dampaknya di laporan.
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

describe.skipIf(!url)('Gaji kasir (e2e)', () => {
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

  beforeAll(async () => {
    Object.assign(process.env, { DATABASE_URL: url, JWT_ACCESS_SECRET: 'kunci-uji-gaji-kasir-xx-minimal-32-karakter', BCRYPT_COST: '4' });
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
  const debts = async (c: C) => (await call('get', `/owner/cashiers/${c.id}/debts`, owner).expect(200)).body;
  const settle = (id: string, body: object) => call('post', `/owner/debts/${id}/settlements`, owner, { idempotencyKey: randomUUID(), ...body });
  const confirm = (s: string, phase: 'opening-review' | 'review' = 'opening-review') => review(s, phase, { status: 'RESOLVED', outcome: 'CASHIER_FAULT' }).expect(200);
  const mainCash = async () => (await pool.query(`SELECT id FROM operational_accounts WHERE category = 'MAIN_CASH' AND business_id = $1`, [businessId])).rows[0].id as string;

  const month = async (n = 0) => (await pool.query(`SELECT to_char(date_trunc('month', now() AT TIME ZONE 'Asia/Jakarta') + make_interval(months => $1), 'YYYY-MM') m`, [n])).rows[0].m as string;
  const salary = async (c: C) => (await call('get', `/owner/cashiers/${c.id}/salary`, owner).expect(200)).body;
  const setRate = (c: C, amount: number, effectiveMonth: string) => call('post', `/owner/cashiers/${c.id}/salary/rates`, owner, { amount, effectiveMonth });
  const pay = (c: C, body: object) => call('post', `/owner/cashiers/${c.id}/salary/payments`, owner, { idempotencyKey: randomUUID(), deduction: 0, ...body });
  const plan = (id: string, amount: number) => call('post', `/owner/debts/${id}/salary-plan`, owner, { amount });
  const debtOf = async (c: C, diff: number) => { await confirm(await openWith(c, diff)); return (await debts(c)).debts[0].id as string; };
  const wage = async () => ((await report()).expense as { name: string; amount: number }[]).filter((x) => /gaji/i.test(x.name)).reduce((a, x) => a + x.amount, 0);

  it('rencana potong belum melunasi; saat gaji dibayar kas turun bersih, biaya gaji penuh, tanggungan lunas; pembatalan mengembalikan semuanya', async () => {
    const c = await newCashier(); const m = await month(); const main = await mainCash();
    const id = await debtOf(c, -50_000);
    expect((await plan(id, 60_000).expect(409)).body.code).toBe('EXCEEDS_REMAINING');
    expect((await plan(id, 50_000).expect(200)).body).toMatchObject({ totalRemaining: 50_000, debts: [{ salaryPlan: 50_000, remaining: 50_000 }] });
    expect((await pay(c, { period: m, grossAmount: 1_500_000, accountId: main }).expect(409)).body.code).toBe('NO_RATE');
    await setRate(c, 1_500_000, m).expect(201);
    expect(await salary(c)).toMatchObject({ month: m, current: { amount: 1_500_000 }, unpaid: [{ period: m, amount: 1_500_000 }], debtPlanned: 50_000, debtRemaining: 50_000 });
    expect((await call('get', '/cashier/salary', c.token).expect(200)).body.slips).toEqual([]); // nominal tidak terlihat sebelum dibayar

    const [b0, w0, r0, f0] = [await bal(main), await wage(), await report(), (await call('get', '/owner/cashflow?period=today', owner)).body.net];
    const key = randomUUID();
    const body = { idempotencyKey: key, period: m, grossAmount: 1_500_000, deduction: 50_000, accountId: main, note: 'Terima kasih' };
    const paid = (await pay(c, body).expect(201)).body;
    await pay(c, body).expect(201); // kirim ulang tidak membayar dua kali
    expect(await bal(main)).toBe(b0 - 1_450_000);
    expect((await wage()) - w0).toBe(1_500_000);
    expect((await report()).net - r0.net).toBe(-1_500_000);
    expect((await call('get', '/owner/cashflow?period=today', owner)).body.net - f0).toBe(-1_450_000);
    expect(paid).toMatchObject({ unpaid: [], debtRemaining: 0, payments: [{ period: m, grossAmount: 1_500_000, deduction: 50_000, netAmount: 1_450_000 }] });
    expect((await pay(c, { period: m, grossAmount: 1_500_000, accountId: main }).expect(409)).body.code).toBe('ALREADY_PAID');
    const d = (await debts(c)).debts[0];
    expect(d).toMatchObject({ remaining: 0, salaryPlan: 0, settlements: [{ method: 'SALARY', amount: 50_000, viaPayroll: true }] });
    expect((await call('post', `/owner/debt-settlements/${d.settlements[0].id}/reverse`, owner, { reason: 'x' }).expect(409)).body.code).toBe('VIA_PAYROLL');

    const slip = (await call('get', '/cashier/salary', c.token).expect(200)).body;
    expect(slip.slips).toMatchObject([{ period: m, grossAmount: 1_500_000, deduction: 50_000, netAmount: 1_450_000, cuts: [{ phase: 'OPENING', amount: 50_000 }] }]);
    expect(JSON.stringify(slip)).not.toContain('accountName');
    expect((await call('get', '/cashier/salary', (await newCashier()).token).expect(200)).body.slips).toEqual([]);

    const pid = paid.payments[0].id;
    await call('post', `/owner/salary-payments/${pid}/reverse`, owner, { reason: 'salah' }).expect(400); // alasan harus jelas
    const two = await Promise.all([1, 2].map(() => call('post', `/owner/salary-payments/${pid}/reverse`, owner, { reason: 'Salah pilih kas' })));
    expect(two.map((x) => x.status).sort()).toEqual([200, 409]);
    expect(await bal(main)).toBe(b0);
    expect(await wage()).toBe(w0);
    expect((await debts(c)).debts[0]).toMatchObject({ remaining: 50_000, salaryPlan: 50_000 });
    const gone = (await call('get', '/cashier/salary', c.token)).body.slips; // slip yang batal tidak hilang dari layar kasir
    expect(gone).toMatchObject([{ id: pid, reversalReason: 'Salah pilih kas', reversalSeenAt: null }]);
    expect((await call('get', '/cashier/salary/changes', c.token)).body.changes).toEqual([{ id: pid, kind: 'CANCELLED', period: m }]);
    const history = (await salary(c)).payments[0];
    expect(history).toMatchObject({ paidBy: 'Owner Uji', reversedBy: 'Owner Uji', number: expect.any(String), reversalNumber: expect.any(String) });
    expect((await call('post', '/cashier/salary/seen', c.token, { ids: [pid] }).expect(200)).body.changes).toEqual([]);
    expect((await salary(c)).payments[0].reversalSeenAt).not.toBeNull();
    await pay(c, { period: m, grossAmount: 1_500_000, deduction: 50_000, accountId: main }).expect(201); // boleh dibayar lagi setelah dibatalkan
    expect((await events((await pool.query(`SELECT shift_id FROM cashier_debts WHERE id = $1`, [id])).rows[0].shift_id)).map((e) => e.event_type))
      .toEqual(['DETECTED', 'CONFIRMED_CASHIER', 'SALARY_PLANNED', 'SETTLED_SALARY', 'SETTLEMENT_REVERSED', 'SETTLED_SALARY']);
    expect(await checkIntegrity(pool)).toEqual([]);
    await expect(pool.query(`UPDATE salary_payments SET net_amount = 1 WHERE id = $1`, [pid])).rejects.toThrow();
    await expect(pool.query(`DELETE FROM salary_rates WHERE cashier_user_id = $1`, [c.id])).rejects.toThrow();
  });

  it('potongan paling banyak setengah gaji; sisa rencana dibawa ke bulan berikutnya; dua tanggungan dipotong sesuai rencana', async () => {
    const c = await newCashier(); const [m0, m1] = [await month(-1), await month()]; const main = await mainCash();
    await setRate(c, 200_001, m0).expect(201);
    const a = await debtOf(c, -120_000);
    await closeWith(c, 1_880_000 - 30_000, 'Kurang lagi');
    const s = (await pool.query(`SELECT shift_id FROM cashier_debts WHERE id = $1`, [a])).rows[0].shift_id;
    await confirm(s, 'review');
    const b = (await debts(c)).debts.find((d: { id: string }) => d.id !== a).id;
    await plan(b, 30_000).expect(200); await plan(a, 100_000).expect(200);
    expect((await pay(c, { period: m0, grossAmount: 200_001, deduction: 100_001, accountId: main }).expect(409)).body.code).toBe('DEDUCTION_TOO_BIG');
    await pay(c, { period: m0, grossAmount: 200_001, deduction: 100_000, accountId: main }).expect(201);
    const by = async () => Object.fromEntries((await debts(c)).debts.map((d: { id: string; remaining: number; salaryPlan: number }) => [d.id, [d.remaining, d.salaryPlan]]));
    expect(await by()).toEqual({ [a]: [20_000, 0], [b]: [30_000, 30_000] });
    expect((await pay(c, { period: m1, grossAmount: 200_001, deduction: 50_001, accountId: main }).expect(409)).body.code).toBe('EXCEEDS_REMAINING');
    await pay(c, { period: m1, grossAmount: 200_001, deduction: 40_000, accountId: main }).expect(201); // melebihi rencana: sisanya dari tanggungan terlama
    expect(await by()).toEqual({ [a]: [10_000, 0], [b]: [0, 0] });
    await plan(a, 10_000).expect(200);
    await settle(a, { method: 'WAIVED', amount: 8_000, note: 'x' }).expect(201);
    expect((await debts(c)).debts.find((d: { id: string }) => d.id === a)).toMatchObject({ remaining: 2_000, salaryPlan: 2_000 }); // rencana tidak melebihi sisa
    expect(await checkIntegrity(pool)).toEqual([]);
  });

  it('kenaikan gaji berlaku mulai bulannya; aturan bulan, catatan, saldo, dan hak akses', async () => {
    const c = await newCashier(); const main = await mainCash(); const [p, m, n] = [await month(-1), await month(), await month(1)];
    await setRate(c, 1_000_000, p).expect(201);
    await setRate(c, 1_200_000, m).expect(201);
    await setRate(c, 1_300_000, n).expect(201);
    expect((await setRate(c, 1_300_000, n).expect(409)).body.code).toBe('SAME_AMOUNT');
    await setRate(c, 1_250_000, m).expect(201); // salah ketik diperbaiki: yang terakhir berlaku
    const st = await salary(c);
    expect(st).toMatchObject({ current: { amount: 1_250_000 }, upcoming: [{ amount: 1_300_000, effectiveMonth: n }], unpaid: [{ period: p, amount: 1_000_000 }, { period: m, amount: 1_250_000 }] });
    expect(st.rates).toHaveLength(4);
    await setRate(c, 1, await month(-3)).expect(400); await setRate(c, 1, await month(4)).expect(400); await setRate(c, 0, m).expect(400);
    await pay(c, { period: n, grossAmount: 1_300_000, accountId: main }).expect(400);
    expect((await pay(c, { period: p, grossAmount: 500_000, accountId: main }).expect(400)).body.code).toBe('NOTE_REQUIRED');
    expect((await pay(c, { period: p, grossAmount: 1_000_000, deduction: 1, accountId: main }).expect(409)).body.code).toBe('EXCEEDS_REMAINING');
    expect((await pay(c, { period: p, grossAmount: 1_000_000, accountId: c.drawer }).expect(400)).body.code).toBe('INVALID_ACCOUNT');
    const poor = (await call('post', '/settings/accounts', owner, { category: 'BANK_ACCOUNT', name: `Rek ${rand()}`, openingBalance: 400_000 }).expect(201)).body.id;
    expect((await pay(c, { period: p, grossAmount: 500_000, accountId: poor, note: 'Masuk tengah bulan' }).expect(409)).body.code).toBe('INSUFFICIENT_BALANCE');
    const race = await Promise.all([1, 2].map(() => pay(c, { period: p, grossAmount: 500_000, accountId: main, note: 'Masuk tengah bulan' })));
    expect(race.map((x) => x.status).sort()).toEqual([201, 409]);
    for (const [method, path, body] of [['get', `/owner/cashiers/${c.id}/salary`], ['post', `/owner/cashiers/${c.id}/salary/rates`, { amount: 9, effectiveMonth: m }], ['post', `/owner/cashiers/${c.id}/salary/payments`, { idempotencyKey: randomUUID(), period: m, grossAmount: 1, deduction: 0, accountId: main }]] as const) {
      await call(method, path, c.token, body).expect(403);
    }
    await call('get', '/cashier/salary', owner).expect(403);
    const logs = (await pool.query(`SELECT action FROM audit_logs WHERE entity_id = $1 AND action = 'salary.rate.set'`, [c.id])).rowCount;
    expect(logs).toBe(4);
  });

  it('tidak bisa dibatalkan setelah kasnya dihitung', async () => {
    const c = await newCashier(); const m = await month();
    await setRate(c, 100_000, m).expect(201);
    const pid = (await pay(c, { period: m, grossAmount: 100_000, accountId: bank }).expect(201)).body.payments[0].id;
    await openWith(c, 0); // tidak ada kasir lain aktif, jadi semua rekening ikut dihitung
    expect((await call('post', `/owner/salary-payments/${pid}/reverse`, owner, { reason: 'Salah pilih rekening' }).expect(409)).body.code).toBe('COUNT_STALE');
  });

  const correct = (id: string, body: object) => call('post', `/owner/salary-payments/${id}/corrections`, owner, { idempotencyKey: randomUUID(), expectedCorrections: 0, reason: 'Salah mengetik nominal', ...body });
  /** Gaji dibayar dari rekening baru, lalu rekening dihitung lewat buka shift (selisih `diff` dari catatan) sehingga pembayarannya terkunci. */
  async function paidAndLocked(c: C, body: { grossAmount: number; deduction?: number }, diff = 0) {
    const acc = (await call('post', '/settings/accounts', owner, { category: 'BANK_ACCOUNT', name: `Rek ${rand()}`, openingBalance: 5_000_000 }).expect(201)).body.id as string;
    const m = await month();
    await setRate(c, body.grossAmount, m).expect(201);
    const id = (await pay(c, { period: m, accountId: acc, ...body }).expect(201)).body.payments[0].id as string;
    await pool.query(`UPDATE shifts SET status = 'CLOSED', closed_at = now(), updated_at = now() WHERE status = 'OPEN'`);
    const x = await newCashier();
    await x.open(await x.counts(diff ? { [acc]: { actualBalance: (await bal(acc)) + diff, note: 'Beda' } } : {})).expect(201);
    return { id, acc, m };
  }
  const coa = async (code: string) => Number((await pool.query(`SELECT COALESCE(sum(CASE l.side WHEN 'DEBIT' THEN l.amount ELSE -l.amount END), 0) v FROM ledger_entries l JOIN chart_of_accounts c ON c.id = l.coa_account_id WHERE c.code = $1`, [code])).rows[0].v);
  const one = async (c: C, id: string) => (await salary(c)).payments.find((p: { id: string }) => p.id === id);

  it('koreksi: kelebihan dipotong dari gaji berikutnya, dikoreksi balik, dan semuanya tetap tercatat', async () => {
    const c = await newCashier();
    const open = await month(); await setRate(c, 1_500_000, await month(-1)).expect(201);
    const fresh = (await pay(c, { period: await month(-1), grossAmount: 1_500_000, accountId: await mainCash() }).expect(201)).body.payments[0].id;
    expect((await correct(fresh, { grossAmount: 1, deduction: 0, handedAmount: 1 }).expect(409)).body.code).toBe('USE_CANCEL'); // belum terkunci: batalkan saja
    const { id, acc, m } = await paidAndLocked(c, { grossAmount: 1_600_000 }); expect(m).toBe(open);
    expect(await one(c, id)).toMatchObject({ locked: true, corrections: [] });
    const [w0, b0, v0] = [await wage(), await bal(acc), await coa('5101')];
    await correct(id, { grossAmount: 1_400_000, deduction: 0, handedAmount: 1_600_000, reason: 'salah' }).expect(400);
    expect((await correct(id, { grossAmount: 1_400_000, deduction: 0, handedAmount: 1_600_000 }).expect(400)).body.code).toBe('CHOOSE_OVERPAID');
    expect((await correct(id, { grossAmount: 1_600_000, deduction: 0, handedAmount: 1_600_000 }).expect(409)).body.code).toBe('NO_CHANGE');
    expect((await correct(id, { grossAmount: 1_600_000, deduction: 1, handedAmount: 1_600_000 }).expect(409)).body.code).toBe('EXCEEDS_REMAINING');
    const key = randomUUID(); const body = { idempotencyKey: key, grossAmount: 1_400_000, deduction: 0, handedAmount: 1_600_000, overpaid: 'NEXT_SALARY' };
    await correct(id, body).expect(201); await correct(id, body).expect(201); // tombol tertekan dua kali
    expect([(await wage()) - w0, (await bal(acc)) - b0, (await coa('5101')) - v0]).toEqual([-200_000, 0, 0]);
    expect(await salary(c)).toMatchObject({ overpaid: 200_000, debtRemaining: 0 });
    expect((await report()).receivables.find((r: { cashierId: string }) => r.cashierId === c.id)).toMatchObject({ remaining: 0, overpaid: 200_000 });
    expect(await one(c, id)).toMatchObject({ grossAmount: 1_400_000, netAmount: 1_400_000, original: { grossAmount: 1_600_000 }, corrections: [{ seq: 1, grossBefore: 1_600_000, grossAfter: 1_400_000, settlement: 'NEXT_SALARY', by: 'Owner Uji', seenAt: null }] });

    // gaji berikutnya memotong sebagian; batas setengah gaji berlaku untuk semua potongan
    const main = await mainCash(); const p2 = await month(-2); await setRate(c, 300_000, p2).expect(201);
    expect((await pay(c, { period: p2, grossAmount: 300_000, overpayDeduction: 150_001, accountId: main }).expect(409)).body.code).toBe('DEDUCTION_TOO_BIG');
    const mb = await bal(main);
    const later = (await pay(c, { period: p2, grossAmount: 300_000, overpayDeduction: 50_000, accountId: main }).expect(201)).body.payments.find((p: { period: string }) => p.period === p2);
    expect(later).toMatchObject({ netAmount: 250_000, overpayDeduction: 50_000 }); expect(await bal(main)).toBe(mb - 250_000);
    expect((await salary(c)).overpaid).toBe(150_000);

    // ternyata angka pertama benar: sisa kelebihan dihapus, yang terlanjur dipotong dibayarkan
    expect((await correct(id, { grossAmount: 1_600_000, deduction: 0, handedAmount: 1_600_000, accountId: acc }).expect(409)).body.code).toBe('STALE');
    const last = (await correct(id, { expectedCorrections: 1, grossAmount: 1_600_000, deduction: 0, handedAmount: 1_600_000, accountId: acc, reason: 'Angka awal ternyata benar' }).expect(201)).body;
    expect(last.overpaid).toBe(0);
    expect(await bal(acc)).toBe(b0 - 50_000);
    expect(await one(c, id)).toMatchObject({ grossAmount: 1_600_000, handed: 1_650_000, corrections: [{ seq: 1 }, { seq: 2, settlement: 'PAID_NOW', cashAmount: 50_000, overpayDelta: -150_000 }] });
    expect(await coa('1302-K')).toBe((await report()).receivables.reduce((a: number, r: { overpaid: number }) => a + r.overpaid, 0));

    // kasir melihat semuanya, tanpa nama akun atau pelaku; tanda "sudah dilihat" hanya miliknya
    const mine = (await call('get', '/cashier/salary', c.token).expect(200)).body.slips.find((x: { id: string }) => x.id === id);
    expect(mine.corrections).toHaveLength(2); expect(JSON.stringify(mine)).not.toMatch(/accountName|Owner Uji/);
    const ch = (await call('get', '/cashier/salary/changes', c.token).expect(200)).body.changes; expect(ch).toHaveLength(2); expect(JSON.stringify(ch.map((x: object) => ({ ...x, id: '' })))).not.toContain('000'); // tanpa nominal; id acak bisa kebetulan memuat 000
    const ids = ch.map((x: { id: string }) => x.id);
    await call('post', '/cashier/salary/seen', (await newCashier()).token, { ids }).expect(200);
    expect((await call('get', '/cashier/salary/changes', c.token)).body.changes).toHaveLength(2);
    expect((await call('post', '/cashier/salary/seen', c.token, { ids }).expect(200)).body.changes).toEqual([]);
    await call('post', `/owner/salary-payments/${id}/corrections`, c.token, {}).expect(403);
    await expect(pool.query(`UPDATE salary_corrections SET reason = 'diubah diam-diam' WHERE payment_id = $1`, [id])).rejects.toThrow();
    await expect(pool.query(`UPDATE salary_corrections SET seen_at = now() WHERE payment_id = $1`, [id])).rejects.toThrow();
    await expect(pool.query(`DELETE FROM salary_corrections WHERE payment_id = $1`, [id])).rejects.toThrow();
    expect((await pool.query(`SELECT 1 FROM audit_logs WHERE entity_id = $1 AND action = 'salary.correct'`, [id])).rowCount).toBe(2);
    expect(await checkIntegrity(pool)).toEqual([]);
  });

  it('koreksi salah ketik: kas tidak bergerak dan selisih yang muncul saat dihitung tertutup; dikembalikan dan dibayar menggerakkan kas', async () => {
    const c = await newCashier(); const r0 = await report(); const v0 = await coa('5101');
    // tercatat 1.500.000, yang diserahkan 1.400.000, jadi rekening lebih 100.000 saat dihitung
    const { id, acc } = await paidAndLocked(c, { grossAmount: 1_500_000 }, 100_000);
    expect((await coa('5101')) - v0).toBe(-100_000);
    const b = await bal(acc);
    await correct(id, { grossAmount: 1_400_000, deduction: 0, handedAmount: 1_400_000 }).expect(201);
    expect([await bal(acc), (await coa('5101')) - v0]).toEqual([b, 0]);
    const r1 = await report(); expect(r1.net - r0.net).toBe(-1_400_000);
    expect(r1.variance.short - r1.variance.over - r1.variance.claimed + r1.variance.waived + r1.variance.salaryFix).toBe(r1.expense.find((x: { code: string }) => x.code === '5101').amount);

    const d = await newCashier(); const over = await paidAndLocked(d, { grossAmount: 1_000_000 });
    await correct(over.id, { grossAmount: 900_000, deduction: 0, handedAmount: 1_000_000, overpaid: 'RETURNED_NOW' }).expect(400); // kas belum dipilih
    const b1 = await bal(over.acc);
    await correct(over.id, { grossAmount: 900_000, deduction: 0, handedAmount: 1_000_000, overpaid: 'RETURNED_NOW', accountId: over.acc }).expect(201);
    expect(await bal(over.acc)).toBe(b1 + 100_000);
    expect((await correct(over.id, { expectedCorrections: 1, grossAmount: 900_000, deduction: 0, handedAmount: 950_000, overpaid: 'NEXT_SALARY' }).expect(409)).body.code).toBe('COUNT_FIRST');
    await correct(over.id, { expectedCorrections: 1, grossAmount: 1_100_000, deduction: 0, handedAmount: 900_000, accountId: over.acc }).expect(201); // kurang 200.000, dibayar
    expect(await bal(over.acc)).toBe(b1 - 100_000);
    expect(await checkIntegrity(pool)).toEqual([]);
  });

  it('koreksi potongan membuka atau menutup tanggungan kasir', async () => {
    const c = await newCashier();
    const debt = await debtOf(c, -50_000); await plan(debt, 50_000).expect(200);
    const { id, acc } = await paidAndLocked(c, { grossAmount: 1_000_000, deduction: 50_000 });
    const b = await bal(acc); const w = await wage();
    await correct(id, { grossAmount: 1_000_000, deduction: 30_000, handedAmount: 950_000, accountId: acc }).expect(201);
    expect([await bal(acc), await wage()]).toEqual([b - 20_000, w]);
    const d = (await debts(c)).debts[0];
    expect(d.remaining).toBe(20_000);
    expect(d.settlements.map((s: { amount: number; reversedAt: string | null }) => [s.amount, !!s.reversedAt]).sort()).toEqual([[30_000, false], [50_000, true]]);
    expect((await one(c, id)).cuts).toMatchObject([{ amount: 30_000 }]);
    await correct(id, { expectedCorrections: 1, grossAmount: 1_000_000, deduction: 50_000, handedAmount: 970_000, overpaid: 'NEXT_SALARY' }).expect(201);
    expect((await debts(c)).debts[0].remaining).toBe(0);
    expect((await salary(c)).overpaid).toBe(20_000);
    expect((await correct(id, { expectedCorrections: 2, grossAmount: 90_000, deduction: 50_000, handedAmount: 970_000, overpaid: 'NEXT_SALARY' }).expect(409)).body.code).toBe('DEDUCTION_TOO_BIG');
    const led = await coa('1301-K'); expect(led).toBe((await report()).receivables.reduce((a: number, r: { remaining: number }) => a + r.remaining, 0));
    expect(await checkIntegrity(pool)).toEqual([]);
  });
});
