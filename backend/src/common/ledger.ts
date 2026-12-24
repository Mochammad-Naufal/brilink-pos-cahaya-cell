import type { Queryable } from '../database/database.service.js';
import { appError } from './app-error.js';

export type FundCategory = 'CASH_DRAWER' | 'MAIN_CASH' | 'SAFE' | 'BANK_ACCOUNT' | 'DIGITAL_ACCOUNT';

/** Zona waktu operasional outlet (MVP: satu zona). Dipakai untuk tanggal jurnal dan periode nomor dokumen. */
export const OUTLET_TIME_ZONE = 'Asia/Jakarta';
export const LOCAL_DATE_SQL = `(now() AT TIME ZONE '${OUTLET_TIME_ZONE}')::date`;
/** Periode YYYYMM menurut zona waktu outlet, mis. 202612. */
export function localPeriod(date = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: OUTLET_TIME_ZONE, year: 'numeric', month: '2-digit' }).formatToParts(date);
  return parts.find((p) => p.type === 'year')!.value + parts.find((p) => p.type === 'month')!.value;
}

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
  // Kode akun aset (rekening/kas) berurutan tanpa batas atas: 1101, 1102, ... 1199, 1200, ...
  const { rows: maxRows } = await db.query<{ max: string | null }>(
    `SELECT max(code::bigint) AS max FROM chart_of_accounts WHERE business_id = $1 AND account_type = 'ASSET' AND code ~ '^[0-9]+$'`,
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
    const number = await nextNumber(db, input.businessId, 'JRN', localPeriod());
    const journal = await db.query<{ id: string }>(
      `INSERT INTO journal_entries
         (business_id, outlet_id, journal_number, entry_date, kind, source_type, source_id, description, total_amount, created_by_user_id)
       VALUES ($1, $2, $3, ${LOCAL_DATE_SQL}, 'STANDARD', 'OPENING_BALANCE', $4, $5, $6, $7)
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

export type EntrySide = 'DEBIT' | 'CREDIT';
export interface JournalLine {
  coaId: string;
  /** Rekening/kas yang saldonya ikut berubah; kosong untuk akun pendapatan/beban/ekuitas. */
  accountId?: string | null;
  side: EntrySide;
  amount: number;
  description?: string;
  /** Hanya berlaku untuk baris rekening/kas (CHECK di database). */
  shiftId?: string | null;
}
export interface PostJournalInput {
  businessId: string;
  outletId: string;
  kind: 'STANDARD' | 'ADJUSTMENT' | 'REVERSAL';
  source: 'TRANSACTION' | 'SHIFT_VARIANCE' | 'SHIFT_OPENING_VARIANCE' | 'DRAWER_RECOUNT' | 'CASHIER_DEBT' | 'CASHIER_DEBT_SETTLEMENT' | 'SALARY_PAYMENT' | 'SALARY_CORRECTION' | 'COMMISSION_SETTLEMENT' | 'FINANCE_ENTRY' | 'FINANCE_ENTRY_REVERSAL' | 'ACCOUNT_TRANSFER' | 'CASH_RECONCILIATION';
  sourceId: string;
  /** Tanggal jurnal (YYYY-MM-DD, zona outlet). Kosong = hari ini. */
  entryDate?: string;
  /** Wajib untuk kind REVERSAL: jurnal asal yang dibalik (maksimal satu pembalik per jurnal). */
  reversesJournalId?: string;
  description: string;
  actorUserId: string;
  lines: JournalLine[];
}

/** Kode akun pembukuan kategori Keuangan: pemasukan lain 4201+, pengeluaran 6001+. */
export async function nextCategoryCoaCode(db: Queryable, businessId: string, kind: 'INCOME' | 'EXPENSE'): Promise<string> {
  await db.query(`SELECT pg_advisory_xact_lock(hashtext($1))`, [`coa:${businessId}`]);
  const [lo, hi, start] = kind === 'INCOME' ? [4200, 4999, 4200] : [6000, 6999, 6000];
  const { rows } = await db.query<{ max: string | null }>(
    `SELECT max(code::int) AS max FROM chart_of_accounts WHERE business_id = $1 AND code ~ '^[0-9]{4}$' AND code::int BETWEEN $2 AND $3`,
    [businessId, lo, hi],
  );
  const next = (rows[0].max ? Number(rows[0].max) : start) + 1;
  if (next > hi) throw appError(409, 'TOO_MANY_CATEGORIES', 'Jumlah kategori sudah mencapai batas.');
  return String(next);
}

export type SystemCoa = 'FEE_REVENUE' | 'FEE_IN_REVENUE' | 'COMMISSION_RECEIVABLE' | 'ADMIN_FEE_EXPENSE' | 'VARIANCE' | 'CASHIER_RECEIVABLE' | 'SALARY_OVERPAID';
const SYSTEM_COA: Record<SystemCoa, { code: string; name: string; type: 'REVENUE' | 'EXPENSE' | 'ASSET'; normal: 'CREDIT' | 'DEBIT' }> = {
  // 4101 = fee luar (jasa agen). Namanya dipertahankan agar data lama tetap cocok.
  FEE_REVENUE: { code: '4101', name: 'Pendapatan Fee Layanan', type: 'REVENUE', normal: 'CREDIT' },
  FEE_IN_REVENUE: { code: '4102', name: 'Pendapatan Komisi BRI', type: 'REVENUE', normal: 'CREDIT' },
  COMMISSION_RECEIVABLE: { code: '1301', name: 'Komisi BRI Menunggu Cair', type: 'ASSET', normal: 'DEBIT' },
  ADMIN_FEE_EXPENSE: { code: '5201', name: 'Biaya Admin BRI (Fee Dalam)', type: 'EXPENSE', normal: 'DEBIT' },
  // Bukan angka murni dengan sengaja: createFundAccount memberi rekening baru kode angka tertinggi + 1, jadi 1302 dst. bisa sudah milik rekening atau laci.
  CASHIER_RECEIVABLE: { code: '1301-K', name: 'Piutang Kasir', type: 'ASSET', normal: 'DEBIT' },
  SALARY_OVERPAID: { code: '1302-K', name: 'Kelebihan Gaji Kasir', type: 'ASSET', normal: 'DEBIT' },
  VARIANCE: { code: '5101', name: 'Selisih Kas dan Saldo', type: 'EXPENSE', normal: 'DEBIT' },
};

/** Akun pembukuan sistem (pendapatan fee, selisih). Dibuat bila belum ada; namanya sama dengan seed dasar. */
export async function systemCoaId(db: Queryable, businessId: string, which: SystemCoa): Promise<string> {
  const c = SYSTEM_COA[which];
  const { rows } = await db.query<{ id: string }>(
    `INSERT INTO chart_of_accounts (business_id, code, name, account_type, normal_balance)
     VALUES ($1, $2, $3, $4::"CoaType", $5::"NormalBalance")
     ON CONFLICT (business_id, code) DO UPDATE SET code = EXCLUDED.code
     RETURNING id`,
    [businessId, c.code, c.name, c.type, c.normal],
  );
  return rows[0].id;
}

/**
 * Satu-satunya jalan untuk menulis jurnal operasional. Harus dipanggil di dalam transaksi database.
 * Mengunci semua rekening yang tersentuh (urut id agar tidak saling kunci/deadlock), menolak jurnal tidak
 * seimbang, lalu menulis jurnal, baris buku besar beserta saldo berjalan, dan memperbarui saldo rekening.
 * Rekening bersaldo normal debit: DEBIT menambah, CREDIT mengurangi. Saldo boleh negatif (lihat keputusan
 * "tarik tunai besar"); pemanggil yang memutuskan perlu memberi peringatan.
 */
export async function postJournal(db: Queryable, input: PostJournalInput) {
  const debit = input.lines.filter((l) => l.side === 'DEBIT').reduce((a, l) => a + l.amount, 0);
  const credit = input.lines.filter((l) => l.side === 'CREDIT').reduce((a, l) => a + l.amount, 0);
  if (debit <= 0 || debit !== credit || input.lines.some((l) => !Number.isSafeInteger(l.amount) || l.amount <= 0)) {
    throw new Error(`Jurnal tidak seimbang atau tidak valid (debit ${debit}, kredit ${credit})`);
  }

  const accountIds = [...new Set(input.lines.map((l) => l.accountId).filter((id): id is string => !!id))].sort();
  const balances = new Map<string, number>();
  if (accountIds.length > 0) {
    const { rows } = await db.query<{ id: string; current_balance: string }>(
      `SELECT id, current_balance FROM operational_accounts
        WHERE id = ANY($1::uuid[]) AND business_id = $2 ORDER BY id FOR UPDATE`,
      [accountIds, input.businessId],
    );
    if (rows.length !== accountIds.length) throw appError(400, 'INVALID_ACCOUNT', 'Rekening tidak ditemukan.');
    for (const r of rows) balances.set(r.id, Number(r.current_balance));
  }

  const number = await nextNumber(db, input.businessId, 'JRN', localPeriod());
  const journal = await db.query<{ id: string }>(
    `INSERT INTO journal_entries
       (business_id, outlet_id, journal_number, entry_date, kind, source_type, source_id, reverses_journal_id, description, total_amount, created_by_user_id)
     VALUES ($1, $2, $3, COALESCE($10::date, ${LOCAL_DATE_SQL}), $4::"JournalKind", $5::"JournalSource", $6, $11, $7, $8, $9) RETURNING id`,
    [input.businessId, input.outletId, number, input.kind, input.source, input.sourceId, input.description, debit, input.actorUserId, input.entryDate ?? null, input.reversesJournalId ?? null],
  );
  const journalId = journal.rows[0].id;

  for (const l of input.lines) {
    let running: number | null = null;
    if (l.accountId) {
      running = balances.get(l.accountId)! + (l.side === 'DEBIT' ? l.amount : -l.amount);
      if (!Number.isSafeInteger(running)) throw new Error('Saldo di luar batas aman');
      balances.set(l.accountId, running);
    }
    await db.query(
      `INSERT INTO ledger_entries
         (business_id, journal_entry_id, coa_account_id, operational_account_id, shift_id, side, amount, running_balance_after, description, occurred_at)
       VALUES ($1, $2, $3, $4, $5, $6::"EntrySide", $7, $8, $9, now())`,
      [input.businessId, journalId, l.coaId, l.accountId ?? null, l.accountId ? (l.shiftId ?? null) : null, l.side, l.amount, running, l.description ?? null],
    );
  }
  for (const [id, balance] of balances) {
    await db.query(`UPDATE operational_accounts SET current_balance = $2, version = version + 1, updated_at = now() WHERE id = $1`, [id, balance]);
  }
  return { journalId, journalNumber: number, balances };
}
