import type { Queryable } from '../database/database.service.js';
import { appError } from './app-error.js';

export type FundCategory = 'CASH_DRAWER' | 'MAIN_CASH' | 'BANK_ACCOUNT' | 'DIGITAL_ACCOUNT';

/** Outlet aktif milik bisnis. MVP hanya punya satu outlet, jadi dipilih yang tertua. */
export async function defaultOutletId(db: Queryable, businessId: string): Promise<string> {
  const { rows } = await db.query<{ id: string }>(
    `SELECT id FROM outlets WHERE business_id = $1 AND is_active ORDER BY created_at LIMIT 1`,
    [businessId],
  );
  if (!rows[0]) throw appError(409, 'NO_OUTLET', 'Belum ada outlet aktif. Jalankan seed dasar terlebih dahulu.');
  return rows[0].id;
}

/** Nomor dokumen berurutan per bisnis dan periode, mis. JRN-202612-0001. */
export async function nextNumber(db: Queryable, businessId: string, prefix: string, period: string): Promise<string> {
  const key = `${prefix}-${period}`;
  const { rows } = await db.query<{ last_value: number }>(
    `INSERT INTO document_counters (business_id, counter_key, last_value, updated_at)
     VALUES ($1, $2, 1, now())
     ON CONFLICT (business_id, counter_key)
     DO UPDATE SET last_value = document_counters.last_value + 1, updated_at = now()
     RETURNING last_value`,
    [businessId, key],
  );
  return `${key}-${String(rows[0].last_value).padStart(4, '0')}`;
}

/** Akun pembukuan sistem (ekuitas) dibuat bila belum ada. Namanya sama dengan seed dasar. */
export async function ensureEquityCoa(db: Queryable, businessId: string): Promise<string> {
  const { rows } = await db.query<{ id: string }>(
    `INSERT INTO chart_of_accounts (business_id, code, name, account_type, normal_balance)
     VALUES ($1, '3101', 'Saldo Awal / Modal', 'EQUITY', 'CREDIT')
     ON CONFLICT (business_id, code) DO UPDATE SET code = EXCLUDED.code
     RETURNING id`,
    [businessId],
  );
  return rows[0].id;
}

export interface CreateFundAccountInput {
  businessId: string;
  outletId: string;
  category: FundCategory;
  name: string;
  institutionName?: string | null;
  cashierUserId?: string;
  openingBalance: number;
  actorUserId: string;
}

/**
 * Membuat rekening/kas beserta akun pembukuannya (1:1, otomatis dan tersembunyi dari pengguna).
 * Bila saldo awal > 0, membukukan jurnal saldo awal (debit rekening, kredit ekuitas) sehingga
 * angka awal bisa ditelusuri di buku besar. Harus dipanggil di dalam transaksi database.
 */
export async function createFundAccount(db: Queryable, input: CreateFundAccountInput): Promise<string> {
  // Kunci per bisnis agar dua pembuatan bersamaan tidak mendapat kode akun yang sama.
  await db.query(`SELECT pg_advisory_xact_lock(hashtext($1))`, [`coa:${input.businessId}`]);
  // Kode aset berawalan 11 dan terus bertambah (1101, 1102, ... 1199, 1200, ...) tanpa batas atas.
  const { rows: maxRows } = await db.query<{ max: string | null }>(
    `SELECT max(code::bigint) AS max FROM chart_of_accounts WHERE business_id = $1 AND code ~ '^11[0-9]{2,}$'`,
    [input.businessId],
  );
  const code = String((maxRows[0].max ? Number(maxRows[0].max) : 1100) + 1);
  const coa = await db.query<{ id: string }>(
    `INSERT INTO chart_of_accounts (business_id, code, name, account_type, normal_balance)
     VALUES ($1, $2, $3, 'ASSET', 'DEBIT') RETURNING id`,
    [input.businessId, code, input.name],
  );
  const coaId = coa.rows[0].id;
  const account = await db.query<{ id: string }>(
    `INSERT INTO operational_accounts
       (business_id, outlet_id, coa_account_id, category, name, institution_name, cashier_user_id,
        opening_balance, current_balance, updated_at)
     VALUES ($1, $2, $3, $4::"AccountCategory", $5, $6, $7, 0, 0, now())
     RETURNING id`,
    [input.businessId, input.outletId, coaId, input.category, input.name, input.institutionName ?? null, input.cashierUserId ?? null],
  );
  const accountId = account.rows[0].id;

  if (input.openingBalance > 0) {
    const equityCoaId = await ensureEquityCoa(db, input.businessId);
    const amount = String(input.openingBalance);
    const number = await nextNumber(db, input.businessId, 'JRN', new Date().toISOString().slice(0, 7).replace('-', ''));
    const journal = await db.query<{ id: string }>(
      `INSERT INTO journal_entries
         (business_id, outlet_id, journal_number, entry_date, kind, source_type, source_id, description, total_amount, created_by_user_id)
       VALUES ($1, $2, $3, CURRENT_DATE, 'STANDARD', 'OPENING_BALANCE', $4, $5, $6, $7)
       RETURNING id`,
      [input.businessId, input.outletId, number, accountId, `Saldo awal ${input.name}`, amount, input.actorUserId],
    );
    const bal = await db.query<{ current_balance: string }>(
      `UPDATE operational_accounts SET current_balance = current_balance + $2, opening_balance = opening_balance + $2,
         version = version + 1, updated_at = now() WHERE id = $1 RETURNING current_balance`,
      [accountId, amount],
    );
    await db.query(
      `INSERT INTO ledger_entries
         (business_id, journal_entry_id, coa_account_id, operational_account_id, side, amount, running_balance_after, description, occurred_at)
       VALUES ($1, $2, $3, $4, 'DEBIT', $5, $6, $7, now()),
              ($1, $2, $8, NULL, 'CREDIT', $5, NULL, $7, now())`,
      [input.businessId, journal.rows[0].id, coaId, accountId, amount, bal.rows[0].current_balance, `Saldo awal ${input.name}`, equityCoaId],
    );
  }
  return accountId;
}
