// Tes laporan dan pemantauan Owner ke PostgreSQL sungguhan. Hanya berjalan bila TEST_DATABASE_URL diisi.
// Database dipakai bersama tes lain, jadi angka agregat dibandingkan sebagai selisih sebelum/sesudah.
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
import { dataUrl, makePng } from './helpers/png.js';

const url = process.env.TEST_DATABASE_URL;
const PASSWORD = 'PasswordUji-12345';
const rand = () => randomBytes(4).toString('hex');
const TIERS = [
  { minAmount: 0, maxAmount: 499_999, feeAmount: 5_000 },
  { minAmount: 500_000, maxAmount: null, feeAmount: 10_000 },
];

describe.skipIf(!url)('Laporan dan pemantauan Owner (e2e)', () => {
  let app: INestApplication;
  let pool: pg.Pool;
  let businessId: string;
  let owner: string;
  let transferId: string;
  let tarikId: string;
  const http = () => app.getHttpServer();
  const as = (t: string) => ({ Authorization: `Bearer ${t}` });
  const get = (path: string, token = owner) => request(http()).get(`/api/v1/owner/${path}`).set(as(token));

  async function loginAs(username: string) {
    return (await request(http()).post('/api/v1/auth/login').send({ username, password: PASSWORD })).body.accessToken as string;
  }
  async function newBank(opening: number) {
    return (await request(http()).post('/api/v1/settings/accounts').set(as(owner)).send({ category: 'BANK_ACCOUNT', name: `Rek ${rand()}`, openingBalance: opening }).expect(201)).body.id as string;
  }
  async function newCashier(openingCash = 0) {
    const username = `k_${rand()}`;
    const res = await request(http()).post('/api/v1/settings/cashiers').set(as(owner)).send({ fullName: `Kasir ${username}`, username, openingCash }).expect(201);
    const id = res.body.cashier.id as string;
    await pool.query(`UPDATE users SET password_hash = $2, must_change_password = false WHERE id = $1`, [id, await bcrypt.hash(PASSWORD, 4)]);
    const drawerId = (await pool.query(`SELECT id FROM operational_accounts WHERE cashier_user_id = $1`, [id])).rows[0].id as string;
    await grantNow(pool, id);
    const token = await loginAs(username);
    return {
      id, drawerId, token, username,
      grant: () => grantNow(pool, id),
      open: () => openShift(http, token).expect(201),
      trx: (body: object) => request(http()).post('/api/v1/cashier/transactions').set(as(token)).send({ idempotencyKey: randomUUID(), customerName: 'Pelanggan Uji', customerPhone: '081234567890', destinationAccount: '1234567890', destinationName: 'Penerima Uji', ...body }),
      close: (closings: object[]) => request(http()).post('/api/v1/cashier/shift/close').set(as(token)).send({ closings }),
      preview: () => request(http()).get('/api/v1/cashier/shift/closing-preview').set(as(token)),
    };
  }

  beforeAll(async () => {
    Object.assign(process.env, { DATABASE_URL: url, JWT_ACCESS_SECRET: 'kunci-uji-operasional-minimal-32-karakter-12', BCRYPT_COST: '4' });
    pool = new pg.Pool({ connectionString: url, max: 3 });
    businessId = (await pool.query(`SELECT id FROM businesses LIMIT 1`)).rows[0].id;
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
    tarikId = (await request(http()).post('/api/v1/settings/services').set(as(owner)).send({ name: `Tarik Tunai ${rand()}`, fundFlow: 'ACCOUNT_IN_CASH_OUT', feeFollowsPrincipalAccount: true, tiers: TIERS }).expect(201)).body.id;
  });
  afterAll(async () => {
    await app.close();
    await pool.end();
  });

  it('hanya Owner: Kasir 403, tanpa token 401', async () => {
    const c = await newCashier();
    for (const p of ['overview', 'transactions', 'shifts', 'mutations', 'attention']) {
      await get(p, c.token).expect(403);
      await request(http()).get(`/api/v1/owner/${p}`).expect(401);
      await get(p).expect(200);
    }
    await request(http()).patch(`/api/v1/owner/shifts/${randomUUID()}/review`).set(as(c.token)).send({ status: 'REVIEWED' }).expect(403);
  });

  it('parameter rentang divalidasi', async () => {
    await get('overview?period=custom').expect(400);
    await get('overview?period=custom&from=2026-12-10&to=2026-12-01').expect(400);
    await get('overview?period=custom&from=2020-01-01&to=2026-12-01').expect(400); // lebih dari 1 tahun
    await get('overview?period=custom&from=bukan&to=tanggal').expect(400);
    await get('overview?period=kemarin').expect(400);
    await get('transactions?outletId=bukan-uuid').expect(400);
    const empty = await get('transactions?period=custom&from=2020-01-01&to=2020-01-02').expect(200);
    expect(empty.body).toEqual([]);
  });

  it('rekening di ringkasan: tiga mutasi terakhir bertanda, tidak terikat periode, dan rekening kosong tidak gagal', async () => {
    const [bank, empty] = [await newBank(1_000_000), await newBank(0)];
    const k = await newCashier(5_000_000);
    await k.open();
    for (const amount of [100_000, 200_000]) await k.trx({ serviceId: transferId, principalAccountId: bank, principalAmount: amount, feePaymentMethod: 'CASH' }).expect(201);
    await k.trx({ serviceId: tarikId, principalAccountId: bank, principalAmount: 50_000, feePaymentMethod: 'CASH' }).expect(201);
    const { accounts } = (await get('overview?period=custom&from=2026-01-01&to=2026-01-02').expect(200)).body;
    const a = accounts.find((x: { id: string }) => x.id === bank);
    expect(a.recent).toHaveLength(3); // saldo awal tidak ikut: hanya tiga terbaru
    expect(a.recent[0].amount).toBeGreaterThan(0);
    expect(a.recent[1].amount).toBe(-200_000);
    expect(a.recent[2].amount).toBe(-100_000);
    expect(a.recent[0].balance).toBe(a.balance);
    expect(a.recent[1].balance).toBe(a.recent[2].balance - 200_000);
    expect(a.lastAt).toBe(a.recent[0].at);
    expect(accounts.find((x: { id: string }) => x.id === empty)).toMatchObject({ balance: 0, lastAt: null, recent: [] });

    expect(a.recent[1].fee).toBe(0);

    // Fee dalam yang memotong rekening yang sama digabung ke transaksinya, jadi tetap tiga transaksi, bukan tiga baris buku.
    const bri = (await request(http()).post('/api/v1/settings/services').set(as(owner)).send({
      name: `Tarik BRI ${rand()}`, fundFlow: 'ACCOUNT_IN_CASH_OUT', tiers: [{ minAmount: 0, maxAmount: null, feeAmount: 0, systemFee: 5_000, commissionPercent: 0 }],
    }).expect(201)).body.id;
    await k.trx({ serviceId: bri, principalAccountId: bank, principalAmount: 150_000 }).expect(201);
    const after = (await get('overview').expect(200)).body.accounts.find((x: { id: string }) => x.id === bank);
    expect(after.recent).toHaveLength(3);
    expect(after.recent[0]).toMatchObject({ amount: 145_000, fee: 5_000, balance: after.balance });
    expect(after.recent[0].description).toMatch(/^Tarik BRI/);
    expect(after.recent[1]).toMatchObject({ amount: a.recent[0].amount, balance: a.balance });
  });

  it('ringkasan: KPI harian naik tepat sebesar transaksi baru; grafik dan rekening ikut', async () => {
    const before = (await get('overview?period=today').expect(200)).body;
    const c = await newCashier(0);
    const bank = await newBank(5_000_000);
    await c.open();
    await c.trx({ serviceId: transferId, principalAccountId: bank, principalAmount: 100_000, feePaymentMethod: 'CASH' }).expect(201); // fee 5.000
    await c.trx({ serviceId: tarikId, principalAccountId: bank, principalAmount: 600_000, feePaymentMethod: 'TRANSFER' }).expect(201); // fee 10.000
    const after = (await get('overview?period=today').expect(200)).body;

    expect(after.kpis.totalTransactions - before.kpis.totalTransactions).toBe(2);
    expect(after.kpis.totalVolume - before.kpis.totalVolume).toBe(700_000);
    expect(after.kpis.estimatedProfit - before.kpis.estimatedProfit).toBe(15_000);
    // saldo gabungan: laci 100k+5k (transfer) -600k (tarik) = -495k; rekening 5jt -100k +600k +10k(fee transfer ke rekening pokok)
    expect(after.kpis.cashBalance - before.kpis.cashBalance).toBe(-495_000);
    expect(after.kpis.digitalBalance - before.kpis.digitalBalance).toBe(5_510_000);

    // rincian harus berjumlah sama dengan angka besarnya
    const { cashDetail: cd, profitDetail: pd } = after.kpis;
    expect(cd.drawer + cd.main + cd.safe).toBe(after.kpis.cashBalance);
    expect(cd.drawer - before.kpis.cashDetail.drawer).toBe(-495_000);
    expect(pd.fee + pd.commission - pd.systemFee).toBe(after.kpis.estimatedProfit);
    expect(pd.fee - before.kpis.profitDetail.fee).toBe(15_000);
    expect(after.kpis.previous).toEqual({ transactions: expect.any(Number), volume: expect.any(Number), profit: expect.any(Number) });
    // periode 1 hari: grafik dilengkapi menjadi 7 hari; periode 30 hari mengikuti periodenya
    expect(after.chart).toMatchObject({ to: after.range.to, days: expect.any(Array) });
    expect(after.chart.days).toHaveLength(7);
    expect(after.chart.days.at(-1)).toMatchObject({ txCount: after.kpis.totalTransactions, volume: after.kpis.totalVolume, profit: after.kpis.estimatedProfit });
    const month = (await get('overview?period=30d').expect(200)).body;
    expect(month.chart.days).toHaveLength(30);
    expect(month.chart.days.reduce((a: number, d: { profit: number }) => a + d.profit, 0)).toBe(month.kpis.estimatedProfit);

    expect(after.performance7).toHaveLength(7);
    expect(after.performance30).toHaveLength(30);
    const todayPoint = after.performance7.at(-1);
    const beforePoint = before.performance7.at(-1);
    expect(todayPoint.txCount - beforePoint.txCount).toBe(2);
    expect(todayPoint.volume - beforePoint.volume).toBe(700_000);
    expect(todayPoint.cashVolume - beforePoint.cashVolume).toBe(600_000); // tarik tunai
    expect(todayPoint.digitalVolume - beforePoint.digitalVolume).toBe(100_000);
    const acc = after.accounts.find((a: { id: string }) => a.id === bank);
    expect(acc).toMatchObject({ balance: 5_510_000 });
    // hanya rekening bank/digital; laci kasir dan Kas Induk tidak ikut daftar rekening operasional
    expect(after.accounts.some((a: { id: string }) => a.id === c.drawerId)).toBe(false);
    expect(after.outlets[0].activeCashier).toContain(c.username);
    expect(['open', 'closed', 'overdue']).toContain(after.outlets[0].shiftStatus);
    // pertumbuhan: angka hingga, bukan NaN
    expect(Number.isFinite(after.kpis.growthTx)).toBe(true);
  });

  it('daftar transaksi: terbaru dulu, kategori, dampak pembukuan, tanda fee khusus', async () => {
    const c = await newCashier(0);
    const bank = await newBank(5_000_000);
    await c.open();
    const normal = (await c.trx({ serviceId: transferId, principalAccountId: bank, principalAmount: 100_000, feePaymentMethod: 'CASH', customerName: 'Pak Budi', refNumber: 'REF-9' }).expect(201)).body.transaction;
    const special = (await c.trx({ serviceId: tarikId, principalAccountId: bank, principalAmount: 200_000, feeMode: 'SPECIAL', specialFee: 0, specialFeeNote: 'langganan' }).expect(201)).body.transaction;

    const list = (await get('transactions?period=today').expect(200)).body as Array<Record<string, any>>;
    const iNormal = list.findIndex((t) => t.id === normal.id);
    const iSpecial = list.findIndex((t) => t.id === special.id);
    expect(iSpecial).toBeGreaterThanOrEqual(0);
    expect(iSpecial).toBeLessThan(iNormal); // yang lebih baru lebih dulu

    const n = list[iNormal];
    expect(n).toMatchObject({
      amount: 100_000, fee: 5_000, status: 'sukses', category: 'transfer', cashierName: expect.stringContaining(c.username),
      customerName: 'Pak Budi', operationalAccountId: bank, needsAudit: false,
    });
    expect(n.date).toMatch(/^\d{2} (Jan|Feb|Mar|Apr|Mei|Jun|Jul|Agu|Sep|Okt|Nov|Des) \d{4}$/);
    expect(n.timestamp).toMatch(/^\d{2}:\d{2} WIB$/);
    expect(n.timeExact).toMatch(/^\d{2}:\d{2}:\d{2} WIB$/);
    expect(n.notes).toContain('REF-9');
    expect(n.accountingImpact).toMatchObject({ cashDrawerDelta: 105_000, bankBalanceDelta: -100_000, feeIncome: 5_000 });

    const s = list[iSpecial];
    expect(s).toMatchObject({ category: 'tarik_tunai', fee: 0, needsAudit: true });
    expect(s.auditReason).toContain('langganan');
    expect(s.accountingImpact).toMatchObject({ cashDrawerDelta: -200_000, bankBalanceDelta: 200_000, feeIncome: 0 });

    // outletId lain tidak memunculkan transaksi ini
    const other = (await get(`transactions?period=today&outletId=${randomUUID()}`).expect(200)).body as Array<{ id: string }>;
    expect(other.find((t) => t.id === normal.id)).toBeUndefined();
  });

  it('shift: berjalan -> pending; tutup dengan selisih -> shortage, tercatat di notes; tinjau lewat Owner', async () => {
    const c = await newCashier(1_000_000);
    const bank = await newBank(5_000_000);
    await c.open();
    await c.trx({ serviceId: transferId, principalAccountId: bank, principalAmount: 100_000, feePaymentMethod: 'CASH' }).expect(201);

    let shift = ((await get('shifts?period=today').expect(200)).body as Array<Record<string, any>>).find((s) => s.cashierCode === c.username)!;
    expect(shift).toMatchObject({ status: 'open', reconciliationStatus: 'pending', startingCash: 1_000_000, cashIn: 105_000, cashOut: 0, systemCash: 1_105_000, actualCash: null, variance: null, endTime: 'Berjalan' });
    expect(shift.shiftName).toMatch(/^Shift (Pagi|Siang|Sore|Malam) \(\d{2}:\d{2} - berjalan\)$/);

    // Tinjau shift yang belum ditutup ditolak
    await request(http()).patch(`/api/v1/owner/shifts/${shift.id}/review`).set(as(owner)).send({ status: 'REVIEWED' }).expect(409);

    const rows = (await c.preview().expect(200)).body.accounts as Array<{ accountId: string; name: string; expectedBalance: number }>;
    const closings = rows.map((r) => ({ accountId: r.accountId, actualBalance: r.accountId === c.drawerId ? r.expectedBalance - 20_000 : r.expectedBalance, ...(r.accountId === c.drawerId ? { note: 'uang kembalian belum ketemu' } : {}) }));
    await c.close(closings).expect(200);

    shift = ((await get('shifts?period=today').expect(200)).body as Array<Record<string, any>>).find((s) => s.cashierCode === c.username)!;
    expect(shift).toMatchObject({ status: 'closed', reconciliationStatus: 'shortage', systemCash: 1_105_000, actualCash: 1_085_000, variance: -20_000, hasVariance: true, ownerReviewStatus: 'NOT_REVIEWED' });
    expect(shift.notes).toContain('kurang 20000');
    expect(shift.notes).toContain('uang kembalian belum ketemu');
    expect(shift.endTime).toMatch(/WIB$/);

    // Muncul di Pusat Perhatian sebagai selisih belum ditinjau
    const att = (await get('attention').expect(200)).body;
    const act = att.actionItems.find((a: { id: string }) => a.id === `var-${shift.id}`);
    expect(act).toMatchObject({ type: 'cash_variance', status: 'pending', variance: -20_000, systemCash: 1_105_000, actualCash: 1_085_000, cashierName: expect.stringContaining(c.username) });
    expect(att.attentionItems.find((a: { id: string }) => a.id === `att-var-${shift.id}`)).toMatchObject({
      type: 'reconciliation', amount: -20_000, cashierName: expect.stringContaining(c.username), occurredAt: expect.stringMatching(/^\d{4}-\d\d-\d\dT/),
    });
    expect(act).toMatchObject({ shiftId: shift.id, varianceDetail: expect.stringContaining('kurang 20000'), cashierNote: expect.stringContaining('uang kembalian belum ketemu') });
    expect(act.history).toEqual([{ eventType: 'DETECTED', occurredAt: expect.any(String), actorName: expect.stringContaining(c.username), note: expect.stringContaining('uang kembalian belum ketemu'), amount: act.variance }]);

    // Owner menandai "ditinjau": tetap dipantau (investigated), tidak lagi di lonceng
    await request(http()).patch(`/api/v1/owner/shifts/${shift.id}/review`).set(as(owner)).send({ status: 'REVIEWED', note: 'Cek CCTV' }).expect(200);
    const att2 = (await get('attention').expect(200)).body;
    expect(att2.actionItems.find((a: { id: string }) => a.id === `var-${shift.id}`)).toMatchObject({ status: 'investigated', reason: 'Cek CCTV' });
    expect(att2.attentionItems.some((a: { id: string }) => a.id === `att-var-${shift.id}`)).toBe(false);
    const db = (await pool.query(`SELECT owner_review_status, reviewed_by_user_id, reviewed_at, owner_review_note FROM shifts WHERE id = $1`, [shift.id])).rows[0];
    expect(db).toMatchObject({ owner_review_status: 'REVIEWED', owner_review_note: 'Cek CCTV' });
    expect(db.reviewed_by_user_id).not.toBeNull();
    expect(db.reviewed_at).not.toBeNull();

    // Selesai: hilang dari daftar. Pembukuan tidak berubah oleh peninjauan.
    const drawerBefore = Number((await pool.query(`SELECT current_balance FROM operational_accounts WHERE id = $1`, [c.drawerId])).rows[0].current_balance);
    // Selesai wajib menyebut hasilnya; "bukan kesalahan kasir" wajib beralasan
    await request(http()).patch(`/api/v1/owner/shifts/${shift.id}/review`).set(as(owner)).send({ status: 'RESOLVED' }).expect(400);
    await request(http()).patch(`/api/v1/owner/shifts/${shift.id}/review`).set(as(owner)).send({ status: 'REVIEWED', outcome: 'CASHIER_FAULT' }).expect(400);
    await request(http()).patch(`/api/v1/owner/shifts/${shift.id}/review`).set(as(owner)).send({ status: 'RESOLVED', outcome: 'NOT_CASHIER_FAULT' }).expect(400);
    await request(http()).patch(`/api/v1/owner/shifts/${shift.id}/review`).set(as(owner)).send({ status: 'RESOLVED', outcome: 'CASHIER_FAULT', note: 'Kasir mengakui salah kembalian' }).expect(200);
    const att3 = (await get('attention').expect(200)).body;
    expect(att3.actionItems.some((a: { id: string }) => a.id === `var-${shift.id}`)).toBe(false);
    expect(Number((await pool.query(`SELECT current_balance FROM operational_accounts WHERE id = $1`, [c.drawerId])).rows[0].current_balance)).toBe(drawerBefore);

    const audits = (await pool.query(`SELECT count(*)::int AS n FROM audit_logs WHERE action = 'shift.review' AND entity_id = $1`, [shift.id])).rows[0].n;
    expect(audits).toBe(2);

    // Riwayat Selisih: muncul -> dipantau -> dikonfirmasi sebagai selisih kasir, urut dan tidak saling menimpa
    const events = (await pool.query(`SELECT event_type, amount::int AS amount, note, actor_user_id, cashier_user_id, journal_id FROM variance_events WHERE shift_id = $1 ORDER BY occurred_at, created_at`, [shift.id])).rows;
    expect(events.map((e) => e.event_type)).toEqual(['DETECTED', 'MONITORING', 'CONFIRMED_CASHIER']);
    expect(events.every((e) => e.amount === -20_000 && e.cashier_user_id === c.id)).toBe(true);
    expect(events[0]).toMatchObject({ actor_user_id: c.id, note: expect.stringContaining('uang kembalian belum ketemu') });
    expect(events[0].journal_id).not.toBeNull();
    expect(events[1].note).toBe('Cek CCTV');
    expect(events[2].note).toBe('Kasir mengakui salah kembalian');
    // Sudah selesai = final: tidak bisa diubah lagi, dan riwayat hanya bisa ditambah
    await request(http()).patch(`/api/v1/owner/shifts/${shift.id}/review`).set(as(owner)).send({ status: 'REVIEWED' }).expect(409);
    await expect(pool.query(`UPDATE variance_events SET amount = 0 WHERE shift_id = $1`, [shift.id])).rejects.toThrow(/append-only/);
    await expect(pool.query(`DELETE FROM variance_events WHERE shift_id = $1`, [shift.id])).rejects.toThrow(/append-only/);

    await request(http()).patch(`/api/v1/owner/shifts/${randomUUID()}/review`).set(as(owner)).send({ status: 'REVIEWED' }).expect(404);
    await request(http()).patch(`/api/v1/owner/shifts/${shift.id}/review`).set(as(owner)).send({ status: 'APPROVED' }).expect(400);
  });

  it('arus kas: dua kantong, hanya uang yang benar-benar bergerak; saldo awal, jurnal batal, dan pembaliknya tidak dihitung', async () => {
    const flow = async (q = 'period=today') => (await get(`cashflow?${q}`).expect(200)).body;
    const before = await flow();
    const c = await newCashier(0);
    const bank = await newBank(5_000_000); // saldo awal tidak termasuk arus kas
    await c.open();
    await c.trx({ serviceId: transferId, principalAccountId: bank, principalAmount: 100_000, feePaymentMethod: 'CASH' }).expect(201); // laci +105k, rekening -100k
    await c.trx({ serviceId: tarikId, principalAccountId: bank, principalAmount: 600_000, feePaymentMethod: 'TRANSFER' }).expect(201); // laci -600k, rekening +610k

    const cats = (await request(http()).get('/api/v1/finance/categories').set(as(owner)).expect(200)).body as { id: string; kind: string }[];
    const income = cats.find((x) => x.kind === 'INCOME')!.id;
    const expense = cats.find((x) => x.kind === 'EXPENSE')!.id;
    const fin = (body: object) => request(http()).post('/api/v1/finance/entries').set(as(owner)).send(body);
    await fin({ kind: 'INCOME', categoryId: income, accountId: bank, amount: 300_000 }).expect(201);
    await fin({ kind: 'EXPENSE', categoryId: expense, accountId: bank, amount: 120_000 }).expect(201);
    const voided = (await fin({ kind: 'INCOME', categoryId: income, accountId: bank, amount: 50_000 }).expect(201)).body.id as string;
    await request(http()).post(`/api/v1/finance/entries/${voided}/reverse`).set(as(owner)).send({ reason: 'Salah catat' }).expect(200);

    const after = await flow();
    expect(after.cash.in - before.cash.in).toBe(105_000);
    expect(after.cash.out - before.cash.out).toBe(600_000);
    expect(after.accounts.in - before.accounts.in).toBe(610_000 + 300_000); // tarik tunai + fee, pemasukan lain (yang dibatalkan tidak ikut)
    expect(after.accounts.out - before.accounts.out).toBe(100_000 + 120_000);
    expect(after.cash.net).toBe(after.cash.in - after.cash.out);
    expect(after.accounts.net).toBe(after.accounts.in - after.accounts.out);
    expect(after.net).toBe(after.cash.net + after.accounts.net);
    expect(after.net - before.net).toBe(15_000 + 300_000 - 120_000); // fee transaksi + pemasukan lain - pengeluaran; uang pokok pelanggan saling meniadakan
    // grafik harian: 7 hari = 7 titik, hari ini memuat seluruh perubahan
    const week = await flow('period=7d');
    expect(week.daily).toHaveLength(7);
    expect(week.daily.reduce((a: number, d: { net: number }) => a + d.net, 0)).toBe(week.net);
    expect(await flow('period=30d').then((x) => x.daily.length)).toBe(30);
    // periode kosong: tanpa pergerakan, tidak ada pembanding
    const empty = await flow('period=custom&from=2020-01-01&to=2020-01-07');
    expect(empty).toMatchObject({ net: 0, previousNet: 0, growthPercent: null, cash: { in: 0, out: 0, net: 0 }, accounts: { in: 0, out: 0, net: 0 } });
    expect(empty.daily).toHaveLength(7);
    // hanya Owner
    await request(http()).get('/api/v1/owner/cashflow').set(as(c.token)).expect(403);
    await request(http()).get('/api/v1/owner/cashflow').expect(401);
    await get('cashflow?period=custom&from=2020-02-01&to=2020-01-01').expect(400);
  });

  it('shift tanpa selisih tidak masuk Pusat Perhatian; shift aktif dan fee khusus masuk pemantauan', async () => {
    const c = await newCashier(500_000);
    const bank = await newBank(5_000_000);
    await c.open();
    const sp = (await c.trx({ serviceId: transferId, principalAccountId: bank, principalAmount: 100_000, feeMode: 'SPECIAL', specialFee: 2_000, specialFeeNote: 'diskon', feePaymentMethod: 'CASH' }).expect(201)).body.transaction;

    const att = (await get('attention').expect(200)).body;
    const mon = att.monitoringItems.find((m: { id: string }) => m.id === 'mon-special-fee');
    expect(mon.type).toBe('special_fee_tx');
    const entry = mon.specialFeeList.find((x: { id: string }) => x.id === sp.id);
    expect(entry).toMatchObject({ txRef: sp.code, defaultFee: 5_000, customFee: 2_000, difference: -3_000, reason: 'diskon' });
    const active = att.monitoringItems.find((m: { type: string; cashierName?: string }) => m.type === 'shift_status' && m.cashierName?.includes(c.username));
    expect(active).toMatchObject({ amount: 602_000, severity: 'info' });

    const rows = (await c.preview().expect(200)).body.accounts as Array<{ accountId: string; expectedBalance: number }>;
    await c.close(rows.map((r) => ({ accountId: r.accountId, actualBalance: r.expectedBalance }))).expect(200);
    const after = (await get('attention').expect(200)).body;
    expect(after.monitoringItems.some((m: { type: string; cashierName?: string }) => m.type === 'shift_status' && m.cashierName?.includes(c.username))).toBe(false);
    expect(after.actionItems.some((a: { cashierName: string }) => a.cashierName.includes(c.username))).toBe(false);
  });

  it('mutasi rekening: arah masuk/keluar benar dan saldo berjalan cocok saldo akhir', async () => {
    const c = await newCashier(0);
    const bank = await newBank(1_000_000);
    await c.open();
    await c.trx({ serviceId: transferId, principalAccountId: bank, principalAmount: 100_000, feePaymentMethod: 'CASH' }).expect(201); // rekening -100k
    await c.trx({ serviceId: tarikId, principalAccountId: bank, principalAmount: 300_000, feePaymentMethod: 'CASH' }).expect(201); // rekening +300k

    const all = (await get('mutations?period=today').expect(200)).body as Array<Record<string, any>>;
    const mine = all.filter((m) => m.accountId === bank); // terbaru dulu
    expect(mine.map((m) => [m.type, m.amount])).toEqual([['credit', 300_000], ['debit', 100_000], ['credit', 1_000_000]]);
    expect(mine[0].runningBalance).toBe(1_200_000);
    expect(mine[1].runningBalance).toBe(900_000);
    expect(mine[2].channel).toBe('Saldo awal');
    expect(mine[0].channel).toBe('Transaksi kasir');
    expect(mine[0].refNumber).toMatch(/^JRN/);
    // laci kasir tidak ikut daftar mutasi rekening
    expect(all.some((m) => m.accountId === c.drawerId)).toBe(false);
  });

  it('profil Owner: foto bisa diunggah, diganti, dihapus; ditolak untuk kasir dan gambar palsu', async () => {
    const c = await newCashier();
    const put = (image: string, token = owner) => request(http()).put('/api/v1/owner/profile/photo').set(as(token)).send({ image });
    expect((await get('profile', c.token)).status).toBe(403);
    expect((await put(dataUrl(makePng(128, 128)), c.token)).status).toBe(403);
    expect((await request(http()).get('/api/v1/owner/profile')).status).toBe(401);

    const before = (await get('profile').expect(200)).body;
    expect(before).toMatchObject({ photo: null });
    expect(before.fullName).toBeTruthy();
    expect(before.username).toBeTruthy();
    expect(JSON.stringify(before)).not.toMatch(/password|hash/i);

    const set = (await put(dataUrl(makePng(128, 128))).expect(200)).body;
    expect(set.photo).toMatch(/^data:image\/png;base64,/);
    await put(dataUrl(makePng(96, 96))).expect(200); // ganti foto
    expect((await get('profile').expect(200)).body.photo).toMatch(/^data:image\/png;base64,/);

    expect((await put(dataUrl(makePng(32, 32))).expect(400)).body.code).toBe('PHOTO_DIMENSION');
    expect((await put(dataUrl(Buffer.from('GIF89a' + 'x'.repeat(200), 'latin1'))).expect(400)).body.code).toBe('PHOTO_INVALID');
    await put('data:text/html;base64,PGI+').expect(400);

    // foto milik kasir tidak ikut berubah
    expect((await pool.query(`SELECT count(*) n FROM user_photos WHERE user_id = $1`, [c.id])).rows[0].n).toBe('0');
    const audits = await pool.query(`SELECT action FROM audit_logs WHERE action LIKE 'owner.photo_%' ORDER BY created_at`);
    expect(audits.rows.length).toBeGreaterThanOrEqual(2);

    const del = (await request(http()).delete('/api/v1/owner/profile/photo').set(as(owner)).expect(200)).body;
    expect(del.photo).toBeNull();
    await request(http()).delete('/api/v1/owner/profile/photo').set(as(owner)).expect(200); // hapus ulang aman
  });

  it('lonceng Owner memuat permintaan reset password kasir sampai Owner meresetnya', async () => {
    const c = await newCashier();
    const ids = async () => ((await get('attention').expect(200)).body.attentionItems as { id: string; type: string; cashierId?: string; description: string }[]).filter((a) => a.type === 'password_reset');
    expect((await ids()).some((a) => a.cashierId === c.id)).toBe(false);
    await request(http()).post('/api/v1/auth/forgot-password').send({ username: c.username }).expect(202);
    const item = (await ids()).find((a) => a.cashierId === c.id);
    expect(item).toBeTruthy();
    expect(item!.description).toContain(c.username);
    await request(http()).post(`/api/v1/settings/cashiers/${c.id}/reset-password`).set(as(owner)).expect(200);
    expect((await ids()).some((a) => a.cashierId === c.id)).toBe(false);
  });

  it('pembukuan tetap utuh setelah seluruh pengujian laporan', async () => {
    expect(await checkIntegrity(pool)).toEqual([]);
  });
});
