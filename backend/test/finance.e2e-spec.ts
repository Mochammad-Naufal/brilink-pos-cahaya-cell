// Tes Keuangan Owner (kategori, pemasukan/pengeluaran, pembatalan, laporan) ke PostgreSQL sungguhan.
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

describe.skipIf(!url)('Keuangan Owner (e2e)', () => {
  let app: INestApplication;
  let pool: pg.Pool;
  let businessId: string;
  let owner: string;
  let cashierToken: string;
  const http = () => app.getHttpServer();
  const as = (t: string) => ({ Authorization: `Bearer ${t}` });
  const get = (path: string, token = owner) => request(http()).get(`/api/v1${path}`).set(as(token));
  const post = (path: string, body?: object, token = owner) => request(http()).post(`/api/v1${path}`).set(as(token)).send(body);
  const bal = async (id: string) => Number((await pool.query(`SELECT current_balance FROM operational_accounts WHERE id = $1`, [id])).rows[0].current_balance);
  const today = () => new Date(Date.now() + 7 * 3_600_000).toISOString().slice(0, 10);
  const ago = (days: number) => new Date(Date.now() + 7 * 3_600_000 - days * 86_400_000).toISOString().slice(0, 10);

  async function makeUser(role: 'OWNER' | 'CASHIER') {
    const username = `f_${rand()}`;
    const outletId = (await pool.query(`SELECT id FROM outlets LIMIT 1`)).rows[0].id;
    await pool.query(
      `INSERT INTO users (business_id, outlet_id, username, full_name, role, password_hash, must_change_password, updated_at)
       VALUES ($1, $2, $3, 'Pengguna Uji', $4::"UserRole", $5, false, now())`,
      [businessId, role === 'CASHIER' ? outletId : null, username, role, await bcrypt.hash(PASSWORD, 4)],
    );
    return (await request(http()).post('/api/v1/auth/login').send({ username, password: PASSWORD })).body.accessToken as string;
  }
  async function newBank(opening: number) {
    return (await post('/settings/accounts', { category: 'BANK_ACCOUNT', name: `Rek ${rand()}`, openingBalance: opening }).expect(201)).body.id as string;
  }
  async function category(kind: 'INCOME' | 'EXPENSE') {
    const list = (await get('/finance/categories').expect(200)).body as { id: string; kind: string; isActive: boolean }[];
    return list.find((c) => c.kind === kind && c.isActive)!.id;
  }

  beforeAll(async () => {
    Object.assign(process.env, { DATABASE_URL: url, JWT_ACCESS_SECRET: 'kunci-uji-keuangan-minimal-32-karakter-1234', BCRYPT_COST: '4' });
    pool = new pg.Pool({ connectionString: url, max: 2 });
    businessId = (await pool.query(`SELECT id FROM businesses LIMIT 1`)).rows[0].id;
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
    owner = await makeUser('OWNER');
    cashierToken = await makeUser('CASHIER');
  });
  afterAll(async () => {
    await app.close();
    await pool.end();
  });

  it('hanya Owner: kasir 403, tanpa token 401', async () => {
    for (const path of ['/finance/categories', '/finance/entries?from=2026-01-01&to=2026-01-02', '/finance/report?from=2026-01-01&to=2026-01-02']) {
      expect((await get(path, cashierToken)).status).toBe(403);
      expect((await request(http()).get(`/api/v1${path}`)).status).toBe(401);
    }
  });

  it('kategori awal dibuat otomatis; Owner menambah, mengganti nama, dan menonaktifkan; nama ganda ditolak', async () => {
    const list = (await get('/finance/categories').expect(200)).body as { name: string; kind: string }[];
    expect(list.filter((c) => c.kind === 'EXPENSE').length).toBeGreaterThanOrEqual(5);
    expect(list.some((c) => c.kind === 'INCOME')).toBe(true);
    const name = `Internet ${rand()}`;
    const c = (await post('/finance/categories', { kind: 'EXPENSE', name }).expect(201)).body;
    expect(c).toMatchObject({ name, kind: 'EXPENSE', isActive: true, entryCount: 0 });
    expect((await post('/finance/categories', { kind: 'EXPENSE', name: name.toUpperCase() })).status).toBe(409);
    const renamed = (await request(http()).patch(`/api/v1/finance/categories/${c.id}`).set(as(owner)).send({ name: `${name} baru` }).expect(200)).body;
    expect(renamed.name).toBe(`${name} baru`);
    await request(http()).patch(`/api/v1/finance/categories/${c.id}`).set(as(owner)).send({ isActive: false }).expect(200);
    const acc = await newBank(100_000);
    const r = await post('/finance/entries', { kind: 'EXPENSE', categoryId: c.id, accountId: acc, amount: 1_000 });
    expect(r.status).toBe(400);
    expect(r.body.code).toBe('CATEGORY_INACTIVE');
  });

  it('pengeluaran: saldo rekening berkurang, jurnal seimbang; saldo kurang ditolak; laci kasir tidak boleh dipakai', async () => {
    const acc = await newBank(500_000);
    const cat = await category('EXPENSE');
    const res = await post('/finance/entries', { kind: 'EXPENSE', categoryId: cat, accountId: acc, amount: 120_000, note: 'Token listrik' }).expect(201);
    expect(res.body.balanceAfter).toBe(380_000);
    expect(await bal(acc)).toBe(380_000);
    const j = (await pool.query(
      `SELECT j.source_type, j.total_amount::int total, c.account_type::text t, l.side::text side, l.amount::int amount
         FROM finance_entries e JOIN journal_entries j ON j.id = e.journal_entry_id JOIN ledger_entries l ON l.journal_entry_id = j.id
         JOIN chart_of_accounts c ON c.id = l.coa_account_id WHERE e.id = $1 ORDER BY l.side`, [res.body.id],
    )).rows;
    expect(j).toEqual([
      { source_type: 'FINANCE_ENTRY', total: 120_000, t: 'EXPENSE', side: 'DEBIT', amount: 120_000 },
      { source_type: 'FINANCE_ENTRY', total: 120_000, t: 'ASSET', side: 'CREDIT', amount: 120_000 },
    ]);
    const over = await post('/finance/entries', { kind: 'EXPENSE', categoryId: cat, accountId: acc, amount: 380_001 });
    expect(over.status).toBe(409);
    expect(over.body.code).toBe('INSUFFICIENT_BALANCE');
    expect(over.body.message).toContain('Rp1');
    expect(await bal(acc)).toBe(380_000);
    await post('/finance/entries', { kind: 'EXPENSE', categoryId: cat, accountId: acc, amount: 380_000 }).expect(201);
    expect(await bal(acc)).toBe(0);
    const drawer = (await pool.query(`SELECT id FROM operational_accounts WHERE category = 'CASH_DRAWER' LIMIT 1`)).rows[0]?.id;
    if (drawer) expect((await post('/finance/entries', { kind: 'EXPENSE', categoryId: cat, accountId: drawer, amount: 1 })).body.code).toBe('INVALID_ACCOUNT');
  });

  it('pemasukan menambah saldo; jenis kategori harus sesuai; tanggal masa depan dan terlalu lama ditolak', async () => {
    const acc = await newBank(0);
    const inc = await category('INCOME');
    const exp = await category('EXPENSE');
    await post('/finance/entries', { kind: 'INCOME', categoryId: inc, accountId: acc, amount: 75_000 }).expect(201);
    expect(await bal(acc)).toBe(75_000);
    expect((await post('/finance/entries', { kind: 'INCOME', categoryId: exp, accountId: acc, amount: 1_000 })).body.code).toBe('CATEGORY_KIND_MISMATCH');
    expect((await post('/finance/entries', { kind: 'INCOME', categoryId: inc, accountId: acc, amount: 1_000, entryDate: ago(-3) })).body.code).toBe('FUTURE_DATE');
    expect((await post('/finance/entries', { kind: 'INCOME', categoryId: inc, accountId: acc, amount: 1_000, entryDate: ago(100) })).body.code).toBe('DATE_TOO_OLD');
    expect((await post('/finance/entries', { kind: 'INCOME', categoryId: inc, accountId: acc, amount: 0 })).status).toBe(400);
    expect((await post('/finance/entries', { kind: 'INCOME', categoryId: inc, accountId: acc, amount: 1.5 })).status).toBe(400);
  });

  it('pembatalan: jurnal pembalik, saldo kembali, tidak bisa dibatalkan dua kali; pembatalan pemasukan dicek saldonya', async () => {
    const acc = await newBank(200_000);
    const exp = await category('EXPENSE');
    const inc = await category('INCOME');
    const e = (await post('/finance/entries', { kind: 'EXPENSE', categoryId: exp, accountId: acc, amount: 50_000 }).expect(201)).body.id;
    expect((await post(`/finance/entries/${e}/reverse`, { reason: 'x' })).status).toBe(400);
    await post(`/finance/entries/${e}/reverse`, { reason: 'Salah kategori' }).expect(200);
    expect(await bal(acc)).toBe(200_000);
    const row = (await pool.query(
      `SELECT e.status, e.reversal_reason, r.kind::text rkind, r.source_type::text rsrc, r.reverses_journal_id = e.journal_entry_id AS links
         FROM finance_entries e JOIN journal_entries r ON r.id = e.reversal_journal_entry_id WHERE e.id = $1`, [e],
    )).rows[0];
    expect(row).toEqual({ status: 'REVERSED', reversal_reason: 'Salah kategori', rkind: 'REVERSAL', rsrc: 'FINANCE_ENTRY_REVERSAL', links: true });
    expect((await post(`/finance/entries/${e}/reverse`, { reason: 'Coba lagi' })).body.code).toBe('ALREADY_REVERSED');
    expect((await post(`/finance/entries/${randomUuid()}/reverse`, { reason: 'Tidak ada' })).status).toBe(404);

    const i = (await post('/finance/entries', { kind: 'INCOME', categoryId: inc, accountId: acc, amount: 100_000 }).expect(201)).body.id;
    await post('/finance/entries', { kind: 'EXPENSE', categoryId: exp, accountId: acc, amount: 250_000 }).expect(201); // saldo tersisa 50.000
    const blocked = await post(`/finance/entries/${i}/reverse`, { reason: 'Salah catat' });
    expect(blocked.status).toBe(409);
    expect(blocked.body.code).toBe('INSUFFICIENT_BALANCE');
  });

  it('daftar catatan per periode dan jenis; rentang tidak valid ditolak', async () => {
    const acc = await newBank(100_000);
    const exp = await category('EXPENSE');
    await post('/finance/entries', { kind: 'EXPENSE', categoryId: exp, accountId: acc, amount: 10_000, note: 'uji daftar', entryDate: ago(2) }).expect(201);
    const list = (await get(`/finance/entries?from=${ago(3)}&to=${today()}&kind=EXPENSE`).expect(200)).body as { note: string; amount: number; status: string; entryDate: string }[];
    const mine = list.find((x) => x.note === 'uji daftar')!;
    expect(mine).toMatchObject({ amount: 10_000, status: 'POSTED', entryDate: ago(2) });
    expect((await get(`/finance/entries?from=${today()}&to=${ago(3)}`)).body.code).toBe('INVALID_RANGE');
    expect((await get(`/finance/entries?from=2020-01-01&to=2026-01-01`)).body.code).toBe('RANGE_TOO_LONG');
    expect((await get(`/finance/entries?from=bukan&to=${today()}`)).status).toBe(400);
  });

  it('laporan: pendapatan, biaya per kategori, laba bersih; pembatalan tidak dihitung', async () => {
    // Periode tunggal yang unik supaya angka tidak tercampur data lain: pakai tanggal 40 hari lalu.
    const day = ago(40);
    const acc = await newBank(1_000_000);
    const name = `Laporan ${rand()}`;
    const expCat = (await post('/finance/categories', { kind: 'EXPENSE', name }).expect(201)).body.id;
    const incCat = (await post('/finance/categories', { kind: 'INCOME', name: `Pem ${name}` }).expect(201)).body.id;
    await post('/finance/entries', { kind: 'INCOME', categoryId: incCat, accountId: acc, amount: 300_000, entryDate: day }).expect(201);
    await post('/finance/entries', { kind: 'EXPENSE', categoryId: expCat, accountId: acc, amount: 100_000, entryDate: day }).expect(201);
    const gone = (await post('/finance/entries', { kind: 'EXPENSE', categoryId: expCat, accountId: acc, amount: 40_000, entryDate: day }).expect(201)).body.id;
    await post(`/finance/entries/${gone}/reverse`, { reason: 'Salah catat' }).expect(200);
    const rep = (await get(`/finance/report?from=${day}&to=${day}`).expect(200)).body;
    const find = (arr: { name: string; amount: number }[], n: string) => arr.find((i) => i.name === n)?.amount;
    expect(find(rep.expense, name)).toBe(100_000);
    expect(find(rep.revenue, `Pem ${name}`)).toBe(300_000);
    expect(rep.net).toBe(rep.totalRevenue - rep.totalExpense);
  });
});

function randomUuid() {
  return '00000000-0000-4000-8000-000000000000';
}
