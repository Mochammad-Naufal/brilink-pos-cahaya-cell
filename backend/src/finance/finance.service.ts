import { randomUUID } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import { appError, assertUuid, isUniqueViolation } from '../common/app-error.js';
import { writeAudit } from '../common/audit.js';
import { debtRemainingSql, salaryOverpaidSql } from '../common/cashier-debts.js';
import { defaultOutletId, LOCAL_DATE_SQL, nextCategoryCoaCode, postJournal, type JournalLine } from '../common/ledger.js';
import { DatabaseService, type Queryable } from '../database/database.service.js';
import type { Actor } from '../settings/services.service.js';
import type { CreateCategoryDto, CreateEntryDto, PeriodQuery, ReverseEntryDto, UpdateCategoryDto } from './finance.schemas.js';

type Kind = 'INCOME' | 'EXPENSE';

const DEFAULTS: Array<[Kind, string]> = [
  ['EXPENSE', 'Listrik dan air'], ['EXPENSE', 'Gaji dan honor'], ['EXPENSE', 'Sewa tempat'],
  ['EXPENSE', 'Perlengkapan dan alat tulis'], ['EXPENSE', 'Pengeluaran lain-lain'], ['INCOME', 'Pemasukan lain-lain'],
];
/** Rekening yang boleh dipakai: bukan laci kasir (saldonya dijaga lewat shift). */
const ALLOWED_ACCOUNTS = ['MAIN_CASH', 'SAFE', 'BANK_ACCOUNT', 'DIGITAL_ACCOUNT'];
const MAX_BACKDATE_DAYS = 62;
const MAX_REPORT_DAYS = 366;

const daysBetween = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);

@Injectable()
export class FinanceService {
  constructor(@Inject(DatabaseService) private readonly db: DatabaseService) {}

  private async createCategoryRow(db: Queryable, businessId: string, kind: Kind, name: string) {
    const code = await nextCategoryCoaCode(db, businessId, kind);
    const coa = await db.query<{ id: string }>(
      `INSERT INTO chart_of_accounts (business_id, code, name, account_type, normal_balance)
       VALUES ($1, $2, $3, $4::"CoaType", $5::"NormalBalance") RETURNING id`,
      [businessId, code, name, kind === 'INCOME' ? 'REVENUE' : 'EXPENSE', kind === 'INCOME' ? 'CREDIT' : 'DEBIT'],
    );
    const { rows } = await db.query<{ id: string }>(
      `INSERT INTO finance_categories (business_id, kind, name, coa_account_id) VALUES ($1, $2, $3, $4) RETURNING id`,
      [businessId, kind, name, coa.rows[0].id],
    );
    return rows[0].id;
  }

  private async ensureDefaults(db: Queryable, businessId: string) {
    await db.query(`SELECT pg_advisory_xact_lock(hashtext($1))`, [`fincat:${businessId}`]);
    const has = await db.query(`SELECT 1 FROM finance_categories WHERE business_id = $1 LIMIT 1`, [businessId]);
    if ((has.rowCount ?? 0) > 0) return;
    for (const [kind, name] of DEFAULTS) await this.createCategoryRow(db, businessId, kind, name);
  }

  private async categories(db: Queryable, businessId: string, id?: string) {
    const { rows } = await db.query<{ id: string; kind: Kind; name: string; is_active: boolean; entry_count: string }>(
      `SELECT c.id, c.kind, c.name, c.is_active, (SELECT count(*) FROM finance_entries e WHERE e.category_id = c.id) entry_count
         FROM finance_categories c WHERE c.business_id = $1 AND ($2::uuid IS NULL OR c.id = $2) ORDER BY c.kind DESC, lower(c.name)`,
      [businessId, id ?? null],
    );
    return rows.map((c) => ({ id: c.id, kind: c.kind, name: c.name, isActive: c.is_active, entryCount: Number(c.entry_count) }));
  }

  /** Kategori biaya untuk gaji kasir: yang namanya memuat "gaji" (yang aktif didahulukan), dibuat bila belum ada. */
  async salaryCategory(tx: Queryable, businessId: string): Promise<{ id: string; coaId: string }> {
    await this.ensureDefaults(tx, businessId);
    const find = async () => (await tx.query<{ id: string; coa_account_id: string }>(
      `SELECT id, coa_account_id FROM finance_categories WHERE business_id = $1 AND kind = 'EXPENSE' AND name ILIKE '%gaji%' ORDER BY is_active DESC, created_at, id LIMIT 1`, [businessId],
    )).rows[0];
    let c = await find();
    if (!c) { await this.createCategoryRow(tx, businessId, 'EXPENSE', 'Gaji dan honor'); c = await find(); }
    return { id: c.id, coaId: c.coa_account_id };
  }

  async listCategories(businessId: string) {
    return this.db.transaction(async (tx) => {
      await this.ensureDefaults(tx, businessId);
      return this.categories(tx, businessId);
    });
  }

  async createCategory(actor: Actor, dto: CreateCategoryDto) {
    return this.db.transaction(async (tx) => {
      await this.ensureDefaults(tx, actor.businessId);
      let id: string;
      try {
        id = await this.createCategoryRow(tx, actor.businessId, dto.kind, dto.name);
      } catch (e) {
        if (isUniqueViolation(e)) throw appError(409, 'CATEGORY_EXISTS', 'Nama kategori sudah dipakai.');
        throw e;
      }
      const [created] = await this.categories(tx, actor.businessId, id);
      await writeAudit(tx, { ...actor, actorUserId: actor.userId, action: 'finance.category.create', entityType: 'finance_category', entityId: id, newValues: created });
      return created;
    });
  }

  async updateCategory(actor: Actor, id: string, dto: UpdateCategoryDto) {
    assertUuid(id, 'Kategori');
    return this.db.transaction(async (tx) => {
      const [before] = await this.categories(tx, actor.businessId, id);
      if (!before) throw appError(404, 'NOT_FOUND', 'Kategori tidak ditemukan.');
      try {
        await tx.query(
          `UPDATE finance_categories SET name = COALESCE($2, name), is_active = COALESCE($3, is_active) WHERE id = $1`,
          [id, dto.name ?? null, dto.isActive ?? null],
        );
        if (dto.name) {
          const coa = await tx.query(`UPDATE chart_of_accounts SET name = $2 WHERE id = (SELECT coa_account_id FROM finance_categories WHERE id = $1)`, [id, dto.name]);
          void coa;
        }
      } catch (e) {
        if (isUniqueViolation(e)) throw appError(409, 'CATEGORY_EXISTS', 'Nama kategori sudah dipakai.');
        throw e;
      }
      const [after] = await this.categories(tx, actor.businessId, id);
      await writeAudit(tx, { ...actor, actorUserId: actor.userId, action: 'finance.category.update', entityType: 'finance_category', entityId: id, oldValues: before, newValues: after });
      return after;
    });
  }

  private checkPeriod(q: { from: string; to: string }, maxDays: number) {
    const span = daysBetween(q.from, q.to);
    if (span < 0) throw appError(400, 'INVALID_RANGE', 'Tanggal akhir tidak boleh sebelum tanggal awal.');
    if (span + 1 > maxDays) throw appError(400, 'RANGE_TOO_LONG', `Rentang maksimal ${maxDays} hari.`);
  }

  async listEntries(businessId: string, q: PeriodQuery) {
    this.checkPeriod(q, MAX_REPORT_DAYS);
    const { rows } = await this.db.query<{
      id: string; kind: Kind; category_name: string; account_name: string; amount: string; entry_date: string; note: string | null;
      status: 'POSTED' | 'REVERSED'; reversed_at: Date | null; reversal_reason: string | null; created_at: Date; created_by: string;
    }>(
      `SELECT e.id, e.kind, c.name category_name, a.name account_name, e.amount, to_char(e.entry_date, 'YYYY-MM-DD') entry_date, e.note,
              e.status, e.reversed_at, e.reversal_reason, e.created_at, u.full_name created_by
         FROM finance_entries e JOIN finance_categories c ON c.id = e.category_id JOIN operational_accounts a ON a.id = e.account_id
         JOIN users u ON u.id = e.created_by_user_id
        WHERE e.business_id = $1 AND e.entry_date BETWEEN $2::date AND $3::date AND ($4::text IS NULL OR e.kind = $4)
        ORDER BY e.entry_date DESC, e.created_at DESC LIMIT 500`,
      [businessId, q.from, q.to, q.kind ?? null],
    );
    return rows.map((e) => ({
      id: e.id, kind: e.kind, categoryName: e.category_name, accountName: e.account_name, amount: Number(e.amount), entryDate: e.entry_date,
      note: e.note, status: e.status, reversedAt: e.reversed_at, reversalReason: e.reversal_reason, createdAt: e.created_at, createdBy: e.created_by,
    }));
  }

  async createEntry(actor: Actor, dto: CreateEntryDto) {
    return this.db.transaction(async (tx) => {
      const today = (await tx.query<{ d: string }>(`SELECT to_char(${LOCAL_DATE_SQL}, 'YYYY-MM-DD') d`)).rows[0].d;
      const entryDate = dto.entryDate ?? today;
      if (entryDate > today) throw appError(400, 'FUTURE_DATE', 'Tanggal tidak boleh di masa depan.');
      if (daysBetween(entryDate, today) > MAX_BACKDATE_DAYS) throw appError(400, 'DATE_TOO_OLD', `Tanggal paling lama ${MAX_BACKDATE_DAYS} hari ke belakang.`);

      const cat = (await tx.query<{ id: string; kind: Kind; name: string; coa_account_id: string; is_active: boolean }>(
        `SELECT id, kind, name, coa_account_id, is_active FROM finance_categories WHERE id = $1 AND business_id = $2`, [dto.categoryId, actor.businessId],
      )).rows[0];
      if (!cat) throw appError(400, 'INVALID_CATEGORY', 'Kategori tidak ditemukan.');
      if (cat.kind !== dto.kind) throw appError(400, 'CATEGORY_KIND_MISMATCH', 'Jenis kategori tidak sesuai.');
      if (!cat.is_active) throw appError(400, 'CATEGORY_INACTIVE', 'Kategori ini sudah dinonaktifkan.');

      // Kunci rekening dulu agar dua pengeluaran bersamaan tidak sama-sama lolos dari pengecekan saldo.
      const acc = (await tx.query<{ id: string; name: string; coa_account_id: string; outlet_id: string; category: string; current_balance: string }>(
        `SELECT id, name, coa_account_id, outlet_id, category::text, current_balance FROM operational_accounts
          WHERE id = $1 AND business_id = $2 AND is_active FOR UPDATE`, [dto.accountId, actor.businessId],
      )).rows[0];
      if (!acc || !ALLOWED_ACCOUNTS.includes(acc.category)) throw appError(400, 'INVALID_ACCOUNT', 'Pilih Kas Induk, Brankas, atau rekening bank/digital yang aktif.');
      if (dto.kind === 'EXPENSE' && Number(acc.current_balance) < dto.amount) {
        throw appError(409, 'INSUFFICIENT_BALANCE', `Saldo ${acc.name} kurang Rp${(dto.amount - Number(acc.current_balance)).toLocaleString('id-ID')} dari pengeluaran ini.`);
      }

      const id = randomUUID();
      const desc = `${dto.kind === 'EXPENSE' ? 'Pengeluaran' : 'Pemasukan'}: ${cat.name}${dto.note ? ` (${dto.note})` : ''}`;
      const accountLine: JournalLine = { coaId: acc.coa_account_id, accountId: acc.id, side: dto.kind === 'EXPENSE' ? 'CREDIT' : 'DEBIT', amount: dto.amount, description: desc };
      const categoryLine: JournalLine = { coaId: cat.coa_account_id, side: dto.kind === 'EXPENSE' ? 'DEBIT' : 'CREDIT', amount: dto.amount, description: desc };
      const posted = await postJournal(tx, {
        businessId: actor.businessId, outletId: acc.outlet_id, kind: 'STANDARD', source: 'FINANCE_ENTRY', sourceId: id,
        entryDate, description: desc, actorUserId: actor.userId, lines: [accountLine, categoryLine],
      });
      await tx.query(
        `INSERT INTO finance_entries (id, business_id, outlet_id, kind, category_id, account_id, amount, entry_date, note, journal_entry_id, created_by_user_id)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
        [id, actor.businessId, acc.outlet_id, dto.kind, cat.id, acc.id, dto.amount, entryDate, dto.note || null, posted.journalId, actor.userId],
      );
      await writeAudit(tx, {
        ...actor, actorUserId: actor.userId, action: 'finance.entry.create', entityType: 'finance_entry', entityId: id,
        newValues: { kind: dto.kind, categoryId: cat.id, accountId: acc.id, amount: dto.amount, entryDate },
      });
      return { id, balanceAfter: posted.balances.get(acc.id)! };
    });
  }

  async reverseEntry(actor: Actor, id: string, dto: ReverseEntryDto) {
    assertUuid(id, 'Catatan');
    return this.db.transaction(async (tx) => {
      const e = (await tx.query<{ id: string; kind: Kind; amount: string; entry_date: string; account_id: string; journal_entry_id: string; status: string; category_name: string }>(
        `SELECT e.id, e.kind, e.amount, to_char(e.entry_date, 'YYYY-MM-DD') entry_date, e.account_id, e.journal_entry_id, e.status, c.name category_name
           FROM finance_entries e JOIN finance_categories c ON c.id = e.category_id WHERE e.id = $1 AND e.business_id = $2 FOR UPDATE OF e`, [id, actor.businessId],
      )).rows[0];
      if (!e) throw appError(404, 'NOT_FOUND', 'Catatan tidak ditemukan.');
      if (e.status === 'REVERSED') throw appError(409, 'ALREADY_REVERSED', 'Catatan ini sudah dibatalkan.');

      // Pembalikan = baris jurnal asal dengan sisi dibalik, supaya akun dan nominalnya selalu sama persis.
      const lines = (await tx.query<{ coa_account_id: string; operational_account_id: string | null; side: 'DEBIT' | 'CREDIT'; amount: string; outlet_id: string }>(
        `SELECT l.coa_account_id, l.operational_account_id, l.side, l.amount, j.outlet_id FROM ledger_entries l JOIN journal_entries j ON j.id = l.journal_entry_id
          WHERE l.journal_entry_id = $1`, [e.journal_entry_id],
      )).rows;
      const outletId = lines[0]?.outlet_id ?? (await defaultOutletId(tx, actor.businessId));
      if (e.kind === 'INCOME') {
        // Membatalkan pemasukan mengurangi saldo rekening; periksa dulu agar tidak minus.
        const acc = (await tx.query<{ name: string; current_balance: string }>(`SELECT name, current_balance FROM operational_accounts WHERE id = $1 FOR UPDATE`, [e.account_id])).rows[0];
        if (Number(acc.current_balance) < Number(e.amount)) {
          throw appError(409, 'INSUFFICIENT_BALANCE', `Saldo ${acc.name} kurang Rp${(Number(e.amount) - Number(acc.current_balance)).toLocaleString('id-ID')} untuk membatalkan pemasukan ini.`);
        }
      }
      const desc = `Pembatalan ${e.kind === 'EXPENSE' ? 'pengeluaran' : 'pemasukan'}: ${e.category_name} (${dto.reason})`;
      const posted = await postJournal(tx, {
        businessId: actor.businessId, outletId, kind: 'REVERSAL', source: 'FINANCE_ENTRY_REVERSAL', sourceId: id,
        entryDate: e.entry_date, reversesJournalId: e.journal_entry_id, description: desc, actorUserId: actor.userId,
        lines: lines.map((l) => ({ coaId: l.coa_account_id, accountId: l.operational_account_id, side: l.side === 'DEBIT' ? 'CREDIT' : 'DEBIT', amount: Number(l.amount), description: desc })),
      });
      await tx.query(
        `UPDATE finance_entries SET status = 'REVERSED', reversed_at = now(), reversal_reason = $2, reversal_journal_entry_id = $3 WHERE id = $1`,
        [id, dto.reason, posted.journalId],
      );
      await writeAudit(tx, { ...actor, actorUserId: actor.userId, action: 'finance.entry.reverse', entityType: 'finance_entry', entityId: id, newValues: { reason: dto.reason } });
      return { id };
    });
  }

  /**
   * Laporan laba rugi sederhana langsung dari buku besar (sumber kebenaran tunggal): pendapatan = kredit - debit akun pendapatan,
   * biaya = debit - kredit akun biaya, per tanggal jurnal. Pembalikan otomatis mengurangi pada tanggal jurnal asalnya.
   */
  async report(businessId: string, q: { from: string; to: string }) {
    this.checkPeriod(q, MAX_REPORT_DAYS);
    const { rows } = await this.db.query<{ code: string; name: string; account_type: 'REVENUE' | 'EXPENSE'; amount: string }>(
      `SELECT c.code, c.name, c.account_type::text account_type,
              CASE WHEN c.account_type = 'REVENUE'
                   THEN COALESCE(sum(CASE WHEN l.side = 'CREDIT' THEN l.amount ELSE -l.amount END), 0)
                   ELSE COALESCE(sum(CASE WHEN l.side = 'DEBIT' THEN l.amount ELSE -l.amount END), 0) END AS amount
         FROM ledger_entries l JOIN journal_entries j ON j.id = l.journal_entry_id JOIN chart_of_accounts c ON c.id = l.coa_account_id
        WHERE l.business_id = $1 AND c.account_type IN ('REVENUE', 'EXPENSE') AND j.entry_date BETWEEN $2::date AND $3::date
        GROUP BY c.code, c.name, c.account_type HAVING sum(l.amount) > 0 ORDER BY c.code`,
      [businessId, q.from, q.to],
    );
    const items = rows.map((r) => ({ code: r.code, name: r.name, type: r.account_type, amount: Number(r.amount) }));
    const variance = await this.varianceBreakdown(businessId, q);
    const revenue = items.filter((i) => i.type === 'REVENUE' && i.amount !== 0);
    // Baris selisih tetap tampil walau hasil bersihnya nol, supaya kurang dan lebih yang saling menutup tidak tersembunyi.
    const expense = items.filter((i) => i.type === 'EXPENSE' && (i.amount !== 0 || (i.code === '5101' && variance !== null)));
    const totalRevenue = revenue.reduce((n, i) => n + i.amount, 0);
    const totalExpense = expense.reduce((n, i) => n + i.amount, 0);
    const of = (code: string) => items.find((i) => i.code === code)?.amount ?? 0;
    const receivables = await this.db.query<{ cashier_user_id: string; full_name: string; remaining: string; overpaid: string }>(
      `SELECT u.id cashier_user_id, u.full_name, x.remaining, x.overpaid
         FROM users u CROSS JOIN LATERAL (SELECT COALESCE((SELECT sum(${debtRemainingSql('d')}) FROM cashier_debts d WHERE d.cashier_user_id = u.id), 0) remaining, ${salaryOverpaidSql('u.id')} overpaid) x
        WHERE u.business_id = $1 AND u.role = 'CASHIER' AND x.remaining + x.overpaid > 0 ORDER BY x.remaining + x.overpaid DESC, u.full_name`,
      [businessId],
    );
    return {
      from: q.from, to: q.to, revenue, expense, totalRevenue, totalExpense, net: totalRevenue - totalExpense,
      /** Fee luar + komisi BRI - fee dalam; rumusnya sama dengan "Laba kotor" di Dashboard. */
      grossProfit: of('4101') + of('4102') - of('5201'),
      variance,
      /** Sisa tanggungan selisih dan kelebihan gaji saat laporan dibuka, bukan per periode. */
      receivables: receivables.rows.map((r) => ({ cashierId: r.cashier_user_id, name: r.full_name, remaining: Number(r.remaining), overpaid: Number(r.overpaid) })),
    };
  }

  /**
   * Isi akun 5101 pada satu periode: selisih kurang, selisih lebih, yang dipindah menjadi tanggungan kasir, dan yang dibebaskan.
   * short - over - claimed + waived + salaryFix = biaya selisih yang ditanggung toko. Koreksi hitung ulang dihitung ke selisih asalnya, bukan sebagai selisih baru.
   */
  private async varianceBreakdown(businessId: string, q: { from: string; to: string }) {
    const { rows } = await this.db.query<{ short: string; surplus: string; claimed: string; waived: string; salary_fix: string; cnt: string }>(
      `WITH x AS (
         SELECT j.source_type::text src, CASE l.side WHEN 'DEBIT' THEN l.amount ELSE -l.amount END cost,
                CASE WHEN j.source_type::text = 'DRAWER_RECOUNT' THEN (
                  SELECT COALESCE(
                    CASE r.phase WHEN 'OPENING' THEN (SELECT o.variance FROM shift_account_openings o WHERE o.shift_id = r.shift_id AND o.operational_account_id = r.drawer_account_id)
                                 ELSE (SELECT c.variance FROM shift_account_closings c WHERE c.shift_id = r.shift_id AND c.operational_account_id = r.drawer_account_id) END, r.variance)
                    FROM drawer_recounts r WHERE r.id = j.source_id) END origin
           FROM ledger_entries l JOIN journal_entries j ON j.id = l.journal_entry_id JOIN chart_of_accounts c ON c.id = l.coa_account_id
          WHERE l.business_id = $1 AND c.code = '5101' AND j.entry_date BETWEEN $2::date AND $3::date)
       SELECT count(*) cnt,
              COALESCE(sum(cost) FILTER (WHERE src NOT IN ('CASHIER_DEBT', 'CASHIER_DEBT_SETTLEMENT', 'SALARY_CORRECTION') AND CASE WHEN origin IS NOT NULL THEN origin < 0 ELSE cost > 0 END), 0) short,
              COALESCE(-sum(cost) FILTER (WHERE src NOT IN ('CASHIER_DEBT', 'CASHIER_DEBT_SETTLEMENT', 'SALARY_CORRECTION') AND CASE WHEN origin IS NOT NULL THEN origin >= 0 ELSE cost < 0 END), 0) surplus,
              COALESCE(-sum(cost) FILTER (WHERE src = 'CASHIER_DEBT'), 0) claimed, COALESCE(sum(cost) FILTER (WHERE src = 'CASHIER_DEBT_SETTLEMENT'), 0) waived, COALESCE(sum(cost) FILTER (WHERE src = 'SALARY_CORRECTION'), 0) salary_fix
         FROM x`,
      [businessId, q.from, q.to],
    );
    const r = rows[0];
    return Number(r.cnt) === 0 ? null : { short: Number(r.short), over: Number(r.surplus), claimed: Number(r.claimed), waived: Number(r.waived), salaryFix: Number(r.salary_fix) };
  }
}
