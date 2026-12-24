import { Inject, Injectable } from '@nestjs/common';
import { appError, assertUuid } from '../common/app-error.js';
import { writeAudit } from '../common/audit.js';
import { debtRemainingSql, salaryOverpaidSql } from '../common/cashier-debts.js';
import { COUNTS_SQL, countedSince } from '../common/drawer-counts.js';
import { defaultOutletId, localPeriod, postJournal, systemCoaId, type JournalLine } from '../common/ledger.js';
import { DatabaseService, type Queryable } from '../database/database.service.js';
import { DebtsService } from '../debts/debts.service.js';
import { FinanceService } from '../finance/finance.service.js';
import type { Actor } from '../settings/services.service.js';
import type { CorrectSalaryDto, PaySalaryDto, ReverseSalaryDto, SetRateDto } from './salary.schemas.js';

/** Total potongan paling banyak separuh gaji (PP 36/2021 pasal 65). */
export const maxDeduction = (gross: number) => Math.floor(gross / 2);
/** Bulan yang boleh diatur atau dibayar: 2 bulan ke belakang; nominal baru boleh berlaku sampai 3 bulan ke depan. */
const MONTHS_BACK = 2;
const MONTHS_AHEAD = 3;
const PAY_ACCOUNTS = ['MAIN_CASH', 'SAFE', 'BANK_ACCOUNT', 'DIGITAL_ACCOUNT'];
const rp = (v: number) => `Rp${v.toLocaleString('id-ID')}`;

const thisMonth = () => { const p = localPeriod(); return `${p.slice(0, 4)}-${p.slice(4)}`; };
const addMonths = (m: string, n: number) => {
  const t = Number(m.slice(0, 4)) * 12 + Number(m.slice(5)) - 1 + n;
  return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, '0')}`;
};
const monthName = (m: string) => new Date(`${m}-01T00:00:00Z`).toLocaleDateString('id-ID', { month: 'long', year: 'numeric', timeZone: 'UTC' });

export interface Correction {
  id: string; seq: number; number: string; at: string; by: string; reason: string; seenAt: string | null;
  grossBefore: number; deductionBefore: number; handedBefore: number; grossAfter: number; deductionAfter: number; handedActual: number; handedAfter: number;
  settlement: 'NONE' | 'PAID_NOW' | 'RETURNED_NOW' | 'NEXT_SALARY'; cashAmount: number; overpayDelta: number; accountName: string | null;
}

interface PlannedDebt { id: string; remaining: number; planned: number }

/** Gaji bulanan kasir. Potongan tanggungan baru dianggap lunas saat gajinya benar-benar dibayar. */
@Injectable()
export class SalaryService {
  constructor(
    @Inject(DatabaseService) private readonly db: DatabaseService,
    @Inject(DebtsService) private readonly debts: DebtsService,
    @Inject(FinanceService) private readonly finance: FinanceService,
  ) {}

  private async cashier(db: Queryable, businessId: string, id: string): Promise<string> {
    assertUuid(id, 'Kasir');
    const { rows } = await db.query<{ full_name: string }>(`SELECT full_name FROM users WHERE id = $1 AND business_id = $2 AND role = 'CASHIER'`, [id, businessId]);
    if (!rows[0]) throw appError(404, 'NOT_FOUND', 'Kasir tidak ditemukan.');
    return rows[0].full_name;
  }

  /** Perubahan gaji dan pembayaran satu kasir berjalan bergantian. */
  private lock(tx: Queryable, cashierId: string) {
    return tx.query(`SELECT pg_advisory_xact_lock(hashtext($1))`, [`salary:${cashierId}`]);
  }

  private async rateFor(db: Queryable, cashierId: string, month: string): Promise<number | null> {
    const { rows } = await db.query<{ amount: string }>(
      `SELECT amount FROM salary_rates WHERE cashier_user_id = $1 AND effective_month <= $2::date ORDER BY effective_month DESC, created_at DESC LIMIT 1`, [cashierId, `${month}-01`],
    );
    return rows[0] ? Number(rows[0].amount) : null;
  }

  private async openDebts(db: Queryable, businessId: string, cashierId: string): Promise<PlannedDebt[]> {
    const { rows } = await db.query<{ id: string; remaining: string; plan: string | null }>(
      `SELECT d.id, ${debtRemainingSql('d')} remaining, d.salary_plan_amount plan FROM cashier_debts d
        WHERE d.business_id = $1 AND d.cashier_user_id = $2 AND ${debtRemainingSql('d')} > 0 ORDER BY d.created_at, d.id`, [businessId, cashierId],
    );
    return rows.map((r) => ({ id: r.id, remaining: Number(r.remaining), planned: Math.min(Number(r.plan ?? 0), Number(r.remaining)) }));
  }

  private async overpaid(db: Queryable, cashierId: string): Promise<number> {
    const { rows } = await db.query<{ v: string }>(`SELECT ${salaryOverpaidSql('$1::uuid')} v`, [cashierId]);
    return Number(rows[0].v);
  }

  /** Pembayaran beserta semua koreksi dan pembatalannya, terbaru dulu. Tidak ada yang disaring: yang batal pun tetap tampil. */
  private async payments(businessId: string, cashierId: string) {
    const { rows } = await this.db.query<{
      id: string; period: string; gross_amount: string; deduction_amount: string; overpay_deduction: string; net_amount: string; account_id: string; account_name: string; note: string | null;
      created_at: Date; paid_by: string; number: string; reversed_at: Date | null; reversal_reason: string | null; reversed_by: string | null; reversal_number: string | null; reversal_seen_at: Date | null;
      cuts: { phase: 'OPENING' | 'CLOSING'; occurredAt: string; amount: number }[]; corrections: Correction[];
    }>(
      `SELECT p.id, to_char(p.period, 'YYYY-MM') period, p.gross_amount, p.deduction_amount, p.overpay_deduction, p.net_amount, p.account_id, a.name account_name, p.note,
              p.created_at, pu.full_name paid_by, pj.journal_number number, p.reversed_at, p.reversal_reason, ru.full_name reversed_by, rj.journal_number reversal_number, p.reversal_seen_at,
              COALESCE((SELECT json_agg(json_build_object('phase', y.phase, 'occurredAt', y.at, 'amount', y.amount) ORDER BY y.at) FROM (
                 SELECT d.phase, CASE d.phase WHEN 'OPENING' THEN s.opened_at ELSE COALESCE(s.closed_at, s.opened_at) END at, sum(x.amount) amount
                   FROM cashier_debt_settlements x JOIN cashier_debts d ON d.id = x.debt_id JOIN shifts s ON s.id = d.shift_id
                  WHERE x.salary_payment_id = p.id AND (x.reversed_at IS NULL OR p.reversed_at IS NOT NULL) GROUP BY d.id, d.phase, s.opened_at, s.closed_at) y), '[]'::json) cuts,
              COALESCE((SELECT json_agg(json_build_object(
                  'id', c.id, 'seq', c.seq, 'number', j.journal_number, 'at', c.created_at, 'by', u.full_name, 'reason', c.reason, 'seenAt', c.seen_at,
                  'grossBefore', c.gross_before, 'deductionBefore', c.deduction_before, 'handedBefore', c.handed_before, 'grossAfter', c.gross_after, 'deductionAfter', c.deduction_after,
                  'handedActual', c.handed_actual, 'handedAfter', c.handed_after, 'settlement', c.settlement, 'cashAmount', c.cash_amount, 'overpayDelta', c.overpay_delta, 'accountName', ca.name) ORDER BY c.seq)
                FROM salary_corrections c JOIN users u ON u.id = c.created_by_user_id JOIN journal_entries j ON j.id = c.journal_id LEFT JOIN operational_accounts ca ON ca.id = c.account_id
               WHERE c.payment_id = p.id), '[]'::json) corrections
         FROM salary_payments p JOIN operational_accounts a ON a.id = p.account_id JOIN users pu ON pu.id = p.created_by_user_id JOIN journal_entries pj ON pj.id = p.journal_id
         LEFT JOIN users ru ON ru.id = p.reversed_by_user_id LEFT JOIN journal_entries rj ON rj.id = p.reversal_journal_id
        WHERE p.business_id = $1 AND p.cashier_user_id = $2 ORDER BY p.period DESC, p.created_at DESC`,
      [businessId, cashierId],
    );
    return rows.map((p) => {
      const last = p.corrections.at(-1);
      const original = { grossAmount: Number(p.gross_amount), deduction: Number(p.deduction_amount), netAmount: Number(p.net_amount) };
      const overpayDeduction = Number(p.overpay_deduction);
      const now = last ? { grossAmount: last.grossAfter, deduction: last.deductionAfter, netAmount: last.grossAfter - last.deductionAfter - overpayDeduction } : original;
      return {
        id: p.id, period: p.period, number: p.number, ...now, overpayDeduction, original, handed: last ? last.handedAfter : original.netAmount,
        accountId: p.account_id, accountName: p.account_name, note: p.note, paidAt: p.created_at, paidBy: p.paid_by, corrections: p.corrections,
        reversedAt: p.reversed_at, reversedBy: p.reversed_by, reversalReason: p.reversal_reason, reversalNumber: p.reversal_number, reversalSeenAt: p.reversal_seen_at, cuts: p.cuts,
      };
    });
  }

  async forOwner(actor: Actor, cashierId: string) {
    await this.cashier(this.db, actor.businessId, cashierId);
    const month = thisMonth();
    const [rates, paid, open, accounts, overpaid] = await Promise.all([
      this.db.query<{ amount: string; month: string; created_at: Date }>(
        `SELECT amount, to_char(effective_month, 'YYYY-MM') AS month, created_at FROM salary_rates WHERE cashier_user_id = $1 ORDER BY effective_month DESC, created_at DESC`, [cashierId]),
      this.payments(actor.businessId, cashierId),
      this.openDebts(this.db, actor.businessId, cashierId),
      this.db.query<{ id: string; name: string; balance: string }>(
        `SELECT id, name, current_balance balance FROM operational_accounts WHERE business_id = $1 AND is_active AND category::text = ANY($2::text[])
          ORDER BY CASE category WHEN 'MAIN_CASH' THEN 0 WHEN 'SAFE' THEN 1 ELSE 2 END, name`, [actor.businessId, PAY_ACCOUNTS]),
      this.overpaid(this.db, cashierId),
    ]);
    // Terkunci = kasnya sudah dihitung setelah gaji dibayar. Yang terkunci dikoreksi, yang belum dibatalkan lalu dibayar ulang.
    const counted = new Map((await this.db.query<{ account_id: string; at: Date }>(
      `SELECT x.account_id, max(x.applied_at) at FROM (${COUNTS_SQL}) x WHERE x.account_id = ANY($1::uuid[]) GROUP BY x.account_id`, [[...new Set(paid.map((p) => p.accountId))]],
    )).rows.map((r) => [r.account_id, r.at.getTime()]));
    const payments = paid.map(({ accountId, ...p }) => ({ ...p, locked: (counted.get(accountId) ?? 0) > p.paidAt.getTime() }));
    const list = rates.rows.map((r) => ({ amount: Number(r.amount), effectiveMonth: r.month, createdAt: r.created_at }));
    const rateAt = (m: string) => list.find((r) => r.effectiveMonth <= m) ?? null;
    const months = Array.from({ length: MONTHS_BACK + 1 }, (_, i) => addMonths(month, i - MONTHS_BACK));
    return {
      month, current: rateAt(month),
      /** Nominal yang sudah dijadwalkan untuk bulan depan dan seterusnya. */
      upcoming: list.filter((r, i) => r.effectiveMonth > month && list.findIndex((x) => x.effectiveMonth === r.effectiveMonth) === i),
      rates: list,
      rateMonths: Array.from({ length: MONTHS_BACK + MONTHS_AHEAD + 1 }, (_, i) => addMonths(month, i - MONTHS_BACK)),
      unpaid: months.flatMap((m) => { const r = rateAt(m); return r && !payments.some((p) => p.period === m && !p.reversedAt) ? [{ period: m, amount: r.amount }] : []; }),
      payments,
      debtRemaining: open.reduce((a, d) => a + d.remaining, 0), debtPlanned: open.reduce((a, d) => a + d.planned, 0),
      /** Kelebihan gaji yang menunggu dipotong. */
      overpaid,
      accounts: accounts.rows.map((a) => ({ id: a.id, name: a.name, balance: Number(a.balance) })),
    };
  }

  async setRate(actor: Actor, cashierId: string, dto: SetRateDto) {
    await this.db.transaction(async (tx) => {
      await this.cashier(tx, actor.businessId, cashierId);
      await this.lock(tx, cashierId);
      const month = thisMonth();
      if (dto.effectiveMonth < addMonths(month, -MONTHS_BACK) || dto.effectiveMonth > addMonths(month, MONTHS_AHEAD)) {
        throw appError(400, 'INVALID_MONTH', `Bulan mulai berlaku paling lama ${MONTHS_BACK} bulan ke belakang dan ${MONTHS_AHEAD} bulan ke depan.`);
      }
      const before = await this.rateFor(tx, cashierId, dto.effectiveMonth);
      if (before === dto.amount) throw appError(409, 'SAME_AMOUNT', `Gaji ${monthName(dto.effectiveMonth)} sudah ${rp(dto.amount)}.`);
      await tx.query(`INSERT INTO salary_rates (business_id, cashier_user_id, amount, effective_month, created_by_user_id) VALUES ($1, $2, $3, $4::date, $5)`,
        [actor.businessId, cashierId, dto.amount, `${dto.effectiveMonth}-01`, actor.userId]);
      await writeAudit(tx, { ...actor, actorUserId: actor.userId, action: 'salary.rate.set', entityType: 'user', entityId: cashierId, oldValues: { amount: before }, newValues: dto });
    });
    return this.forOwner(actor, cashierId);
  }

  async pay(actor: Actor, cashierId: string, dto: PaySalaryDto) {
    await this.db.transaction(async (tx) => {
      const name = await this.cashier(tx, actor.businessId, cashierId);
      await this.lock(tx, cashierId);
      const dup = await tx.query<{ cashier_user_id: string }>(`SELECT cashier_user_id FROM salary_payments WHERE idempotency_key = $1`, [dto.idempotencyKey]);
      if (dup.rows[0]) {
        if (dup.rows[0].cashier_user_id !== cashierId) throw appError(409, 'KEY_REUSED', 'Kunci pembayaran sudah dipakai.');
        return; // kirim ulang karena sinyal putus: tidak dibayar dua kali
      }
      const month = thisMonth();
      if (dto.period > month) throw appError(400, 'INVALID_MONTH', 'Gaji bulan depan belum bisa dibayar.');
      if (dto.period < addMonths(month, -MONTHS_BACK)) throw appError(400, 'INVALID_MONTH', `Gaji paling lama ${MONTHS_BACK} bulan ke belakang.`);
      const rate = await this.rateFor(tx, cashierId, dto.period);
      if (rate === null) throw appError(409, 'NO_RATE', `Nominal gaji ${monthName(dto.period)} belum diisi.`);
      if (dto.grossAmount !== rate && !dto.note) throw appError(400, 'NOTE_REQUIRED', `Gaji yang ditetapkan ${rp(rate)}. Isi catatan bila gaji bulan ini berbeda.`);
      const paid = await tx.query(`SELECT 1 FROM salary_payments WHERE cashier_user_id = $1 AND period = $2::date AND reversed_at IS NULL`, [cashierId, `${dto.period}-01`]);
      if (paid.rows[0]) throw appError(409, 'ALREADY_PAID', `Gaji ${monthName(dto.period)} sudah dibayar.`);

      // Kunci tanggungan dulu, baru kas: urutan yang sama dengan penyelesaian tanggungan, supaya tidak saling tunggu.
      await tx.query(`SELECT 1 FROM cashier_debts WHERE business_id = $1 AND cashier_user_id = $2 ORDER BY id FOR UPDATE`, [actor.businessId, cashierId]);
      const open = await this.openDebts(tx, actor.businessId, cashierId);
      const remaining = open.reduce((a, d) => a + d.remaining, 0);
      if (dto.deduction > remaining) throw appError(409, 'EXCEEDS_REMAINING', remaining === 0 ? 'Kasir ini tidak punya tanggungan untuk dipotong.' : `Potongan melebihi sisa tanggungan ${rp(remaining)}.`);
      const overpaid = await this.overpaid(tx, cashierId);
      if (dto.overpayDeduction > overpaid) throw appError(409, 'EXCEEDS_REMAINING', `Kelebihan gaji yang belum dipotong hanya ${rp(overpaid)}.`);
      const max = maxDeduction(dto.grossAmount);
      if (dto.deduction + dto.overpayDeduction > max) throw appError(409, 'DEDUCTION_TOO_BIG', `Semua potongan paling banyak setengah gaji, yaitu ${rp(max)}. Sisanya dipotong dari gaji berikutnya.`);

      const acc = (await tx.query<{ id: string; name: string; coa_account_id: string; category: string; current_balance: string }>(
        `SELECT id, name, coa_account_id, category::text, current_balance FROM operational_accounts WHERE id = $1 AND business_id = $2 AND is_active FOR UPDATE`, [dto.accountId, actor.businessId],
      )).rows[0];
      if (!acc || !PAY_ACCOUNTS.includes(acc.category)) throw appError(400, 'INVALID_ACCOUNT', 'Pilih Kas Induk, Brankas, atau rekening yang aktif.');
      const net = dto.grossAmount - dto.deduction - dto.overpayDeduction;
      if (Number(acc.current_balance) < net) throw appError(409, 'INSUFFICIENT_BALANCE', `Saldo ${acc.name} kurang ${rp(net - Number(acc.current_balance))} untuk membayar gaji ini.`);

      const category = await this.finance.salaryCategory(tx, actor.businessId);
      const id = (await tx.query<{ id: string }>(`SELECT gen_random_uuid() id`)).rows[0].id;
      const outletId = await defaultOutletId(tx, actor.businessId);
      const description = `Gaji ${name} ${monthName(dto.period)}`;
      const lines: JournalLine[] = [
        { coaId: category.coaId, side: 'DEBIT', amount: dto.grossAmount, description },
        { coaId: acc.coa_account_id, accountId: acc.id, side: 'CREDIT', amount: net, description },
      ];
      if (dto.deduction > 0) lines.push({ coaId: await systemCoaId(tx, actor.businessId, 'CASHIER_RECEIVABLE'), side: 'CREDIT', amount: dto.deduction, description: `Potongan tanggungan, ${description}` });
      if (dto.overpayDeduction > 0) lines.push({ coaId: await systemCoaId(tx, actor.businessId, 'SALARY_OVERPAID'), side: 'CREDIT', amount: dto.overpayDeduction, description: `Potongan kelebihan gaji, ${description}` });
      const { journalId } = await postJournal(tx, { businessId: actor.businessId, outletId, kind: 'STANDARD', source: 'SALARY_PAYMENT', sourceId: id, description, actorUserId: actor.userId, lines });
      await tx.query(
        `INSERT INTO salary_payments (id, business_id, outlet_id, cashier_user_id, idempotency_key, period, gross_amount, deduction_amount, net_amount, account_id, category_id, note, journal_id, created_by_user_id, overpay_deduction)
         VALUES ($1, $2, $3, $4, $5, $6::date, $7, $8, $9, $10, $11, $12, $13, $14, $15)`,
        [id, actor.businessId, outletId, cashierId, dto.idempotencyKey, `${dto.period}-01`, dto.grossAmount, dto.deduction, net, acc.id, category.id, dto.note || null, journalId, actor.userId, dto.overpayDeduction],
      );

      await this.cutDebts(tx, actor, { paymentId: id, categoryId: category.id, period: dto.period, journalId }, open, dto.deduction);
      await writeAudit(tx, { ...actor, actorUserId: actor.userId, action: 'salary.pay', entityType: 'salary_payment', entityId: id,
        newValues: { cashierId, period: dto.period, grossAmount: dto.grossAmount, deduction: dto.deduction, overpayDeduction: dto.overpayDeduction, netAmount: net, accountId: acc.id, note: dto.note || null } });
    });
    return this.forOwner(actor, cashierId);
  }

  /** Mencatat potongan ke tanggungan: yang direncanakan dulu, lalu yang terlama. */
  private async cutDebts(tx: Queryable, actor: Actor, p: { paymentId: string; categoryId: string; period: string; journalId: string }, open: PlannedDebt[], total: number) {
    let left = total;
    const cut = new Map<string, number>();
    for (const room of [(d: PlannedDebt) => d.planned, (d: PlannedDebt) => d.remaining]) {
      for (const d of open) {
        const take = Math.min(left, room(d) - (cut.get(d.id) ?? 0));
        if (take > 0) { cut.set(d.id, (cut.get(d.id) ?? 0) + take); left -= take; }
      }
    }
    for (const [debtId, amount] of cut) {
      await this.addCut(tx, actor, p, debtId, amount);
      await tx.query(`UPDATE cashier_debts SET salary_plan_amount = NULLIF(GREATEST(COALESCE(salary_plan_amount, 0) - $2::bigint, 0), 0) WHERE id = $1`, [debtId, amount]);
      await this.debts.log(tx, actor, await this.debts.lockDebt(tx, actor.businessId, debtId), 'SETTLED_SALARY', amount, `Gaji ${monthName(p.period)}`, p.journalId);
    }
  }

  private addCut(tx: Queryable, actor: Actor, p: { paymentId: string; categoryId: string; period: string; journalId: string }, debtId: string, amount: number) {
    return tx.query(
      `INSERT INTO cashier_debt_settlements (debt_id, idempotency_key, method, amount, category_id, note, journal_id, created_by_user_id, salary_payment_id)
       VALUES ($1, gen_random_uuid(), 'SALARY', $2, $3, $4, $5, $6, $7)`,
      [debtId, amount, p.categoryId, `Gaji ${monthName(p.period)}`, p.journalId, actor.userId, p.paymentId],
    );
  }

  /**
   * Membetulkan pembayaran yang kasnya sudah dihitung. Catatan lama tidak disentuh; yang dibukukan hanya bedanya, di tanggal hari ini.
   * Uang yang ternyata diserahkan tidak sama dengan catatan sudah muncul sebagai selisih saat kas dihitung, jadi bedanya diambil dari akun selisih, bukan dari kas.
   */
  async correct(actor: Actor, id: string, dto: CorrectSalaryDto) {
    assertUuid(id, 'Pembayaran gaji');
    const cashierId = await this.db.transaction(async (tx) => {
      const ref = (await tx.query<{ cashier_user_id: string }>(`SELECT cashier_user_id FROM salary_payments WHERE id = $1 AND business_id = $2`, [id, actor.businessId])).rows[0];
      if (!ref) throw appError(404, 'NOT_FOUND', 'Pembayaran gaji tidak ditemukan.');
      const who = ref.cashier_user_id;
      await this.lock(tx, who);
      const dup = (await tx.query<{ payment_id: string }>(`SELECT payment_id FROM salary_corrections WHERE idempotency_key = $1`, [dto.idempotencyKey])).rows[0];
      if (dup) {
        if (dup.payment_id !== id) throw appError(409, 'KEY_REUSED', 'Kunci koreksi sudah dipakai.');
        return who; // kirim ulang karena sinyal putus: tidak dikoreksi dua kali
      }
      const p = (await tx.query<{ outlet_id: string; account_id: string; category_id: string; created_at: Date; reversed_at: Date | null; period: string; gross: string; deduction: string; overpay: string; net: string }>(
        `SELECT outlet_id, account_id, category_id, created_at, reversed_at, to_char(period, 'YYYY-MM') period, gross_amount gross, deduction_amount deduction, overpay_deduction overpay, net_amount net FROM salary_payments WHERE id = $1`, [id],
      )).rows[0];
      if (p.reversed_at) throw appError(409, 'ALREADY_REVERSED', 'Pembayaran gaji ini sudah dibatalkan, jadi tidak bisa dikoreksi.');
      const done = (await tx.query<{ gross_after: string; deduction_after: string; handed_after: string; overpay_delta: string; account_id: string | null; created_at: Date }>(
        `SELECT gross_after, deduction_after, handed_after, overpay_delta, account_id, created_at FROM salary_corrections WHERE payment_id = $1 ORDER BY seq`, [id],
      )).rows;
      if (done.length !== dto.expectedCorrections) throw appError(409, 'STALE', 'Gaji ini baru saja dikoreksi. Tutup form lalu buka lagi untuk melihat angka terbaru.');
      if (done.length === 0 && (await countedSince(tx, [p.account_id], p.created_at)).length === 0) {
        throw appError(409, 'USE_CANCEL', 'Kasnya belum dihitung sejak gaji ini dibayar. Batalkan pembayarannya, lalu bayar ulang dengan angka yang benar.');
      }
      const last = done.at(-1);
      const before = { gross: Number(last?.gross_after ?? p.gross), deduction: Number(last?.deduction_after ?? p.deduction), handed: Number(last?.handed_after ?? p.net) };
      const fixedCut = Number(p.overpay); // potongan kelebihan bulan lalu tidak ikut dikoreksi
      const max = maxDeduction(dto.grossAmount) - fixedCut;
      if (dto.deduction > max) throw appError(409, 'DEDUCTION_TOO_BIG', `Semua potongan paling banyak setengah gaji. Potongan tanggungan untuk gaji ini paling banyak ${rp(Math.max(max, 0))}.`);
      const misrecorded = dto.handedAmount - before.handed;
      // Kas yang bergerak pada koreksi sebelumnya harus sudah dihitung dulu, kalau tidak belum ada selisih yang bisa dibetulkan.
      const cashFix = [...done].reverse().find((c) => c.account_id);
      if (misrecorded !== 0 && cashFix) {
        const [{ name: accName }] = (await tx.query<{ name: string }>(`SELECT name FROM operational_accounts WHERE id = $1`, [cashFix.account_id])).rows;
        if ((await countedSince(tx, [cashFix.account_id!], cashFix.created_at)).length === 0) throw appError(409, 'COUNT_FIRST', `${accName} belum dihitung sejak koreksi terakhir. Hitung dulu lewat Pencocokan saldo, lalu koreksi lagi.`);
      }

      await tx.query(`SELECT 1 FROM cashier_debts WHERE business_id = $1 AND cashier_user_id = $2 ORDER BY id FOR UPDATE`, [actor.businessId, who]);
      const moreCut = dto.deduction - before.deduction;
      const open = await this.openDebts(tx, actor.businessId, who);
      const remaining = open.reduce((a, d) => a + d.remaining, 0);
      if (moreCut > remaining) throw appError(409, 'EXCEEDS_REMAINING', `Potongan hanya bisa ditambah ${rp(remaining)}, sesuai sisa tanggungan kasir.`);

      const net = dto.grossAmount - dto.deduction - fixedCut;
      const claimed = done.reduce((a, c) => a + Number(c.overpay_delta), 0);
      const extra = dto.handedAmount - net - claimed; // positif: kasir menerima lebih dan belum dicatat; negatif: kurang
      let cash = 0; let overpayDelta = 0; let settlement: Correction['settlement'] = 'NONE';
      if (extra > 0) {
        if (!dto.overpaid) throw appError(400, 'CHOOSE_OVERPAID', `Kasir menerima lebih ${rp(extra)}. Pilih dikembalikan sekarang atau dipotong dari gaji berikutnya.`);
        settlement = dto.overpaid;
        if (settlement === 'NEXT_SALARY') overpayDelta = extra; else cash = extra;
      } else if (extra < 0) {
        // Kelebihan yang dulu dicatat dan belum dipotong dihapus dulu, sisanya baru dibayar.
        overpayDelta = -Math.min(-extra, claimed, Math.max(await this.overpaid(tx, who), 0));
        cash = -extra + overpayDelta;
        if (cash > 0) settlement = 'PAID_NOW';
      }
      if (dto.grossAmount === before.gross && moreCut === 0 && misrecorded === 0) throw appError(409, 'NO_CHANGE', 'Tidak ada angka yang berubah.');
      let acc: { id: string; name: string; coa_account_id: string; category: string; current_balance: string } | undefined;
      if (cash > 0) {
        acc = dto.accountId ? (await tx.query<NonNullable<typeof acc>>(
          `SELECT id, name, coa_account_id, category::text, current_balance FROM operational_accounts WHERE id = $1 AND business_id = $2 AND is_active FOR UPDATE`, [dto.accountId, actor.businessId])).rows[0] : undefined;
        if (!acc || !PAY_ACCOUNTS.includes(acc.category)) throw appError(400, 'INVALID_ACCOUNT', 'Pilih Kas Induk, Brankas, atau rekening yang aktif.');
        if (settlement === 'PAID_NOW' && Number(acc.current_balance) < cash) throw appError(409, 'INSUFFICIENT_BALANCE', `Saldo ${acc.name} kurang ${rp(cash - Number(acc.current_balance))} untuk membayar kekurangan gaji ini.`);
      }

      const description = `Koreksi gaji ${await this.cashier(tx, actor.businessId, who)} ${monthName(p.period)}`;
      const lines: JournalLine[] = [];
      /** v positif = debit. */
      const add = (coaId: string, v: number, accountId: string | null = null) => { if (v !== 0) lines.push({ coaId, accountId, side: v > 0 ? 'DEBIT' : 'CREDIT', amount: Math.abs(v), description }); };
      const wageCoa = (await tx.query<{ coa_account_id: string }>(`SELECT coa_account_id FROM finance_categories WHERE id = $1`, [p.category_id])).rows[0].coa_account_id;
      add(wageCoa, dto.grossAmount - before.gross);
      add(await systemCoaId(tx, actor.businessId, 'CASHIER_RECEIVABLE'), -moreCut);
      add(await systemCoaId(tx, actor.businessId, 'VARIANCE'), -misrecorded);
      add(await systemCoaId(tx, actor.businessId, 'SALARY_OVERPAID'), overpayDelta);
      if (acc) add(acc.coa_account_id, settlement === 'RETURNED_NOW' ? cash : -cash, acc.id);
      const cid = (await tx.query<{ id: string }>(`SELECT gen_random_uuid() id`)).rows[0].id;
      const { journalId } = await postJournal(tx, { businessId: actor.businessId, outletId: p.outlet_id, kind: 'STANDARD', source: 'SALARY_CORRECTION', sourceId: cid, description, actorUserId: actor.userId, lines });

      const ref2 = { paymentId: id, categoryId: p.category_id, period: p.period, journalId };
      if (moreCut > 0) await this.cutDebts(tx, actor, ref2, open, moreCut);
      if (moreCut < 0) await this.uncutDebts(tx, actor, ref2, -moreCut, dto.reason);
      const handedAfter = dto.handedAmount + (settlement === 'PAID_NOW' ? cash : settlement === 'RETURNED_NOW' ? -cash : 0);
      await tx.query(
        `INSERT INTO salary_corrections (id, payment_id, seq, idempotency_key, gross_before, deduction_before, handed_before, gross_after, deduction_after, handed_actual, handed_after,
                                         settlement, cash_amount, account_id, overpay_delta, reason, journal_id, created_by_user_id)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18)`,
        [cid, id, done.length + 1, dto.idempotencyKey, before.gross, before.deduction, before.handed, dto.grossAmount, dto.deduction, dto.handedAmount, handedAfter,
          settlement, cash, acc?.id ?? null, overpayDelta, dto.reason, journalId, actor.userId],
      );
      await writeAudit(tx, { ...actor, actorUserId: actor.userId, action: 'salary.correct', entityType: 'salary_payment', entityId: id, oldValues: before,
        newValues: { gross: dto.grossAmount, deduction: dto.deduction, handedActual: dto.handedAmount, handed: handedAfter, settlement, cash, accountId: acc?.id ?? null, overpayDelta, reason: dto.reason } });
      return who;
    });
    return this.forOwner(actor, cashierId);
  }

  /** Mengurangi potongan: penyelesaian lama dibatalkan (tidak dihapus), lalu yang masih berlaku dicatat ulang. Potongan terakhir dikembalikan lebih dulu. */
  private async uncutDebts(tx: Queryable, actor: Actor, p: { paymentId: string; categoryId: string; period: string; journalId: string }, total: number, reason: string) {
    let left = total;
    const { rows } = await tx.query<{ id: string; debt_id: string; amount: string }>(
      `SELECT id, debt_id, amount FROM cashier_debt_settlements WHERE salary_payment_id = $1 AND reversed_at IS NULL ORDER BY created_at DESC, id DESC`, [p.paymentId],
    );
    for (const x of rows) {
      const back = Math.min(left, Number(x.amount));
      if (back <= 0) break;
      left -= back;
      await tx.query(`UPDATE cashier_debt_settlements SET reversed_at = now(), reversed_by_user_id = $2, reversal_reason = $3, reversal_journal_id = $4 WHERE id = $1`, [x.id, actor.userId, reason, p.journalId]);
      if (Number(x.amount) > back) await this.addCut(tx, actor, p, x.debt_id, Number(x.amount) - back);
      await this.debts.log(tx, actor, await this.debts.lockDebt(tx, actor.businessId, x.debt_id), 'SETTLEMENT_REVERSED', back, reason, p.journalId);
    }
    if (left > 0) throw appError(409, 'DEDUCTION_MISMATCH', 'Potongan yang tercatat tidak cukup untuk dikurangi. Muat ulang halaman lalu coba lagi.');
  }

  /** Membatalkan pembayaran yang salah catat: uang kembali ke kas, tanggungan yang dipotong terbuka lagi dan kembali direncanakan. */
  async reverse(actor: Actor, id: string, dto: ReverseSalaryDto) {
    assertUuid(id, 'Pembayaran gaji');
    const cashierId = await this.db.transaction(async (tx) => {
      const ref = (await tx.query<{ cashier_user_id: string }>(`SELECT cashier_user_id FROM salary_payments WHERE id = $1 AND business_id = $2`, [id, actor.businessId])).rows[0];
      if (!ref) throw appError(404, 'NOT_FOUND', 'Pembayaran gaji tidak ditemukan.');
      await this.lock(tx, ref.cashier_user_id);
      const p = (await tx.query<{ outlet_id: string; account_id: string; journal_id: string; created_at: Date; reversed_at: Date | null; period: string }>(
        `SELECT outlet_id, account_id, journal_id, created_at, reversed_at, to_char(period, 'YYYY-MM') period FROM salary_payments WHERE id = $1`, [id],
      )).rows[0];
      if (p.reversed_at) throw appError(409, 'ALREADY_REVERSED', 'Pembayaran gaji ini sudah dibatalkan.');
      await tx.query(`SELECT 1 FROM cashier_debts WHERE business_id = $1 AND cashier_user_id = $2 ORDER BY id FOR UPDATE`, [actor.businessId, ref.cashier_user_id]);
      const acc = (await tx.query<{ name: string }>(`SELECT name FROM operational_accounts WHERE id = $1 FOR UPDATE`, [p.account_id])).rows[0];
      if ((await countedSince(tx, [p.account_id], p.created_at)).length > 0) {
        throw appError(409, 'COUNT_STALE', `${acc.name} sudah dihitung setelah gaji ini dibayar, jadi pembayaran ini tidak bisa dibatalkan lagi. Pakai Koreksi untuk membetulkannya.`);
      }
      const lines = (await tx.query<{ coa_account_id: string; operational_account_id: string | null; side: 'DEBIT' | 'CREDIT'; amount: string }>(
        `SELECT coa_account_id, operational_account_id, side, amount FROM ledger_entries WHERE journal_entry_id = $1`, [p.journal_id],
      )).rows;
      const description = `Pembatalan gaji ${await this.cashier(tx, actor.businessId, ref.cashier_user_id)} ${monthName(p.period)}`;
      const { journalId } = await postJournal(tx, {
        businessId: actor.businessId, outletId: p.outlet_id, kind: 'REVERSAL', source: 'SALARY_PAYMENT', sourceId: id, reversesJournalId: p.journal_id, description, actorUserId: actor.userId,
        lines: lines.map((l) => ({ coaId: l.coa_account_id, accountId: l.operational_account_id, side: l.side === 'DEBIT' ? 'CREDIT' : 'DEBIT', amount: Number(l.amount), description })),
      });
      const cuts = (await tx.query<{ debt_id: string; amount: string }>(
        `UPDATE cashier_debt_settlements SET reversed_at = now(), reversed_by_user_id = $2, reversal_reason = $3, reversal_journal_id = $4 WHERE salary_payment_id = $1 RETURNING debt_id, amount`,
        [id, actor.userId, dto.reason, journalId],
      )).rows;
      for (const c of cuts) {
        await tx.query(`UPDATE cashier_debts SET salary_plan_amount = LEAST(COALESCE(salary_plan_amount, 0) + $2::bigint, amount) WHERE id = $1`, [c.debt_id, c.amount]);
        await this.debts.log(tx, actor, await this.debts.lockDebt(tx, actor.businessId, c.debt_id), 'SETTLEMENT_REVERSED', Number(c.amount), dto.reason, journalId);
      }
      await tx.query(`UPDATE salary_payments SET reversed_at = now(), reversed_by_user_id = $2, reversal_reason = $3, reversal_journal_id = $4 WHERE id = $1`, [id, actor.userId, dto.reason, journalId]);
      await writeAudit(tx, { ...actor, actorUserId: actor.userId, action: 'salary.reverse', entityType: 'salary_payment', entityId: id, newValues: { reason: dto.reason } });
      return ref.cashier_user_id;
    });
    return this.forOwner(actor, cashierId);
  }

  /** Slip milik kasir yang login: yang dibatalkan dan dikoreksi tetap tampil. Sumber kas, pelaku, dan nominal yang ditetapkan tidak dikirim. */
  async mine(actor: Actor) {
    const rows = await this.payments(actor.businessId, actor.userId);
    return {
      slips: rows.map((p) => ({
        id: p.id, period: p.period, number: p.number, grossAmount: p.grossAmount, deduction: p.deduction, overpayDeduction: p.overpayDeduction, netAmount: p.netAmount, original: p.original,
        note: p.note, paidAt: p.paidAt, cuts: p.cuts, reversedAt: p.reversedAt, reversalReason: p.reversalReason, reversalSeenAt: p.reversalSeenAt,
        corrections: p.corrections.map(({ by: _by, accountName: _account, ...c }) => c),
      })),
    };
  }

  /** Perubahan slip yang belum dilihat kasir. Tanpa nominal, karena tampil di halaman Transaksi. */
  async changes(actor: Actor) {
    const { rows } = await this.db.query<{ id: string; kind: 'CORRECTED' | 'CANCELLED'; period: string }>(
      `SELECT c.id, 'CORRECTED' kind, to_char(p.period, 'YYYY-MM') period, c.created_at at FROM salary_corrections c JOIN salary_payments p ON p.id = c.payment_id
        WHERE p.business_id = $1 AND p.cashier_user_id = $2 AND c.seen_at IS NULL
       UNION ALL
       SELECT p.id, 'CANCELLED', to_char(p.period, 'YYYY-MM'), p.reversed_at FROM salary_payments p
        WHERE p.business_id = $1 AND p.cashier_user_id = $2 AND p.reversed_at IS NOT NULL AND p.reversal_seen_at IS NULL
       ORDER BY at DESC`, [actor.businessId, actor.userId],
    );
    return { changes: rows.map((r) => ({ id: r.id, kind: r.kind, period: r.period })) };
  }

  /** Dipanggil saat kasir menampilkan nominal slipnya. Id milik kasir lain diabaikan. */
  async markSeen(actor: Actor, ids: string[]) {
    await this.db.transaction(async (tx) => {
      await tx.query(`UPDATE salary_corrections c SET seen_at = now() FROM salary_payments p WHERE p.id = c.payment_id AND p.cashier_user_id = $1 AND c.id = ANY($2::uuid[]) AND c.seen_at IS NULL`, [actor.userId, ids]);
      await tx.query(`UPDATE salary_payments SET reversal_seen_at = now() WHERE cashier_user_id = $1 AND id = ANY($2::uuid[]) AND reversed_at IS NOT NULL AND reversal_seen_at IS NULL`, [actor.userId, ids]);
    });
    return this.changes(actor);
  }
}
