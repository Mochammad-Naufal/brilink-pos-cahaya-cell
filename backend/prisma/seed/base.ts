import bcrypt from 'bcryptjs';
import { type Db, nextNumber } from './db.js';

export interface BaseIds {
  businessId: string;
  outletId: string;
  ownerId: string;
  equityCoaId: string;
  feeRevenueCoaId: string;
  varianceCoaId: string;
  mainCashAccountId: string;
}

async function one<T>(db: Db, sql: string, params: unknown[]): Promise<T> {
  const { rows } = await db.query(sql, params);
  return rows[0] as T;
}

/** Membuat akun COA sistem bila belum ada, mengembalikan id-nya. */
export async function ensureCoa(
  db: Db,
  businessId: string,
  code: string,
  name: string,
  type: 'ASSET' | 'LIABILITY' | 'EQUITY' | 'REVENUE' | 'EXPENSE',
): Promise<string> {
  const normal = type === 'ASSET' || type === 'EXPENSE' ? 'DEBIT' : 'CREDIT';
  const row = await one<{ id: string }>(
    db,
    `INSERT INTO chart_of_accounts (business_id, code, name, account_type, normal_balance)
     VALUES ($1, $2, $3, $4::"CoaType", $5::"NormalBalance")
     ON CONFLICT (business_id, code) DO UPDATE SET name = EXCLUDED.name
     RETURNING id`,
    [businessId, code, name, type, normal],
  );
  return row.id;
}

async function nextAssetCode(db: Db, businessId: string): Promise<string> {
  const row = await one<{ max: string | null }>(
    db,
    `SELECT max(code::bigint) AS max FROM chart_of_accounts WHERE business_id = $1 AND account_type = 'ASSET' AND code ~ '^[0-9]+$'`,
    [businessId],
  );
  return String((row.max ? Number(row.max) : 1100) + 1);
}


export interface OpeningBalanceInput {
  businessId: string;
  outletId: string;
  accountId: string;
  coaId: string;
  name: string;
  amount: bigint;
  actorUserId: string;
  equityCoaId: string;
}

/** Jurnal saldo awal: debit rekening, kredit ekuitas; memperbarui saldo rekening. */
export async function postOpeningBalance(db: Db, input: OpeningBalanceInput): Promise<void> {
  const number = await nextNumber(db, input.businessId, 'JRN', new Date().toISOString().slice(0, 7).replace('-', ''));
  const journal = await one<{ id: string }>(
    db,
    `INSERT INTO journal_entries
       (business_id, outlet_id, journal_number, entry_date, kind, source_type, source_id, description, total_amount, created_by_user_id)
     VALUES ($1, $2, $3, CURRENT_DATE, 'STANDARD', 'OPENING_BALANCE', $4, $5, $6, $7)
     RETURNING id`,
    [input.businessId, input.outletId, number, input.accountId, `Saldo awal ${input.name}`, input.amount.toString(), input.actorUserId],
  );
  const { rows } = await db.query<{ current_balance: string }>(
    `UPDATE operational_accounts SET current_balance = current_balance + $2, opening_balance = opening_balance + $2,
       version = version + 1, updated_at = now() WHERE id = $1 RETURNING current_balance`,
    [input.accountId, input.amount.toString()],
  );
  await db.query(
    `INSERT INTO ledger_entries
       (business_id, journal_entry_id, coa_account_id, operational_account_id, side, amount, running_balance_after, description, occurred_at)
     VALUES ($1, $2, $3, $4, 'DEBIT', $5, $6, $7, now()),
            ($1, $2, $8, NULL, 'CREDIT', $5, NULL, $7, now())`,
    [input.businessId, journal.id, input.coaId, input.accountId, input.amount.toString(), rows[0].current_balance, `Saldo awal ${input.name}`, input.equityCoaId],
  );
}

export interface FundAccountInput {
  businessId: string;
  outletId: string;
  category: 'CASH_DRAWER' | 'MAIN_CASH' | 'BANK_ACCOUNT' | 'DIGITAL_ACCOUNT';
  name: string;
  institutionName?: string;
  cashierUserId?: string;
  openingBalance?: bigint;
  actorUserId: string;
  equityCoaId: string;
}

/**
 * Membuat rekening/kas + akun COA 1:1 (otomatis, tersembunyi), dan bila saldo awal > 0
 * membukukan jurnal saldo awal (debit rekening, kredit ekuitas) lengkap dengan buku besar.
 */
export async function createFundAccount(db: Db, input: FundAccountInput): Promise<string> {
  const opening = input.openingBalance ?? 0n;
  const coaId = await ensureCoa(db, input.businessId, await nextAssetCode(db, input.businessId), input.name, 'ASSET');
  const account = await one<{ id: string }>(
    db,
    `INSERT INTO operational_accounts
       (business_id, outlet_id, coa_account_id, category, name, institution_name, cashier_user_id,
        opening_balance, current_balance, updated_at)
     VALUES ($1, $2, $3, $4::"AccountCategory", $5, $6, $7, 0, 0, now())
     RETURNING id`,
    [input.businessId, input.outletId, coaId, input.category, input.name, input.institutionName ?? null, input.cashierUserId ?? null],
  );

  if (opening > 0n) {
    await postOpeningBalance(db, {
      businessId: input.businessId,
      outletId: input.outletId,
      accountId: account.id,
      coaId,
      name: input.name,
      amount: opening,
      actorUserId: input.actorUserId,
      equityCoaId: input.equityCoaId,
    });
  }
  return account.id;
}

/**
 * Seed minimum (aman untuk produksi): bisnis, outlet, Owner pertama, akun COA sistem, Kas Induk.
 * Idempotent: aman dijalankan ulang.
 */
export async function seedBase(db: Db): Promise<BaseIds> {
  const username = process.env.SEED_OWNER_USERNAME?.trim().toLowerCase();
  const password = process.env.SEED_OWNER_PASSWORD;
  if (!username || !password) {
    throw new Error('SEED_OWNER_USERNAME dan SEED_OWNER_PASSWORD wajib diisi di backend/.env');
  }
  if (password.length < 10) throw new Error('SEED_OWNER_PASSWORD minimal 10 karakter');

  const business = await one<{ id: string }>(
    db,
    `INSERT INTO businesses (code, name, updated_at) VALUES ($1, $2, now())
     ON CONFLICT (code) DO UPDATE SET name = EXCLUDED.name RETURNING id`,
    [process.env.SEED_BUSINESS_CODE ?? 'CAHAYA', process.env.SEED_BUSINESS_NAME ?? 'Cahaya Cell'],
  );
  const outlet = await one<{ id: string }>(
    db,
    `INSERT INTO outlets (business_id, code, name, updated_at) VALUES ($1, 'UTAMA', $2, now())
     ON CONFLICT (business_id, code) DO UPDATE SET name = EXCLUDED.name RETURNING id`,
    [business.id, process.env.SEED_OUTLET_NAME ?? 'Cahaya Cell (Outlet Utama)'],
  );

  const passwordHash = await bcrypt.hash(password, 12);
  const owner = await one<{ id: string }>(
    db,
    `INSERT INTO users (business_id, username, full_name, role, password_hash, must_change_password, updated_at)
     VALUES ($1, $2, $3, 'OWNER', $4, true, now())
     ON CONFLICT (username) DO UPDATE SET full_name = EXCLUDED.full_name RETURNING id`,
    [business.id, username, process.env.SEED_OWNER_FULL_NAME ?? 'Owner', passwordHash],
  );

  const equityCoaId = await ensureCoa(db, business.id, '3101', 'Saldo Awal / Modal', 'EQUITY');
  const feeRevenueCoaId = await ensureCoa(db, business.id, '4101', 'Pendapatan Fee Layanan', 'REVENUE');
  const varianceCoaId = await ensureCoa(db, business.id, '5101', 'Selisih Kas dan Saldo', 'EXPENSE');

  const existingMain = await db.query<{ id: string }>(
    `SELECT id FROM operational_accounts WHERE outlet_id = $1 AND category = 'MAIN_CASH'`,
    [outlet.id],
  );
  const mainCashAccountId =
    existingMain.rows[0]?.id ??
    (await createFundAccount(db, {
      businessId: business.id,
      outletId: outlet.id,
      category: 'MAIN_CASH',
      name: 'Kas Induk',
      actorUserId: owner.id,
      equityCoaId,
    }));

  return { businessId: business.id, outletId: outlet.id, ownerId: owner.id, equityCoaId, feeRevenueCoaId, varianceCoaId, mainCashAccountId };
}
