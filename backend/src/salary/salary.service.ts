import { Inject, Injectable } from '@nestjs/common';
import { appError, assertUuid } from '../common/app-error.js';
import { writeAudit } from '../common/audit.js';
import { debtRemainingSql } from '../common/cashier-debts.js';
import { countedSince } from '../common/drawer-counts.js';
import { defaultOutletId, localPeriod, postJournal, systemCoaId, type JournalLine } from '../common/ledger.js';
import { DatabaseService, type Queryable } from '../database/database.service.js';
import { DebtsService } from '../debts/debts.service.js';
import { FinanceService } from '../finance/finance.service.js';
import type { Actor } from '../settings/services.service.js';
import type { PaySalaryDto, ReverseSalaryDto, SetRateDto } from './salary.schemas.js';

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

  private async payments(businessId: string, cashierId: string) {
    const { rows } = await this.db.query<{
      id: string; period: string; gross_amount: string; deduction_amount: string; net_amount: string; account_name: string; note: string | null; created_at: Date;
      reversed_at: Date | null; reversal_reason: string | null; cuts: { phase: 'OPENING' | 'CLOSING'; occurredAt: string; amount: number }[];
    }>(
      `SELECT p.id, to_char(p.period, 'YYYY-MM') period, p.gross_amount, p.deduction_amount, p.net_amount, a.name account_name, p.note, p.created_at, p.reversed_at, p.reversal_reason,
              COALESCE((SELECT json_agg(json_build_object('phase', d.phase, 'occurredAt', CASE d.phase WHEN 'OPENING' THEN s.opened_at ELSE COALESCE(s.closed_at, s.opened_at) END, 'amount', x.amount) ORDER BY d.created_at)
                          FROM cashier_debt_settlements x JOIN cashier_debts d ON d.id = x.debt_id JOIN shifts s ON s.id = d.shift_id WHERE x.salary_payment_id = p.id), '[]'::json) cuts
         FROM salary_payments p JOIN operational_accounts a ON a.id = p.account_id
        WHERE p.business_id = $1 AND p.cashier_user_id = $2 ORDER BY p.period DESC, p.created_at DESC LIMIT 60`,
      [businessId, cashierId],
    );
    return rows.map((p) => ({
      id: p.id, period: p.period, grossAmount: Number(p.gross_amount), deduction: Number(p.deduction_amount), netAmount: Number(p.net_amount), accountName: p.account_name,
      note: p.note, paidAt: p.created_at, reversedAt: p.reversed_at, reversalReason: p.reversal_reason, cuts: p.cuts,
    }));
  }

  async forOwner(actor: Actor, cashierId: string) {
    await this.cashier(this.db, actor.businessId, cashierId);
    const month = thisMonth();
    const [rates, payments, open, accounts] = await Promise.all([
      this.db.query<{ amount: string; month: string; created_at: Date }>(
        `SELECT amount, to_char(effective_month, 'YYYY-MM') AS month, created_at FROM salary_rates WHERE cashier_user_id = $1 ORDER BY effective_month DESC, created_at DESC`, [cashierId]),
      this.payments(actor.businessId, cashierId),
      this.openDebts(this.db, actor.businessId, cashierId),
      this.db.query<{ id: string; name: string; balance: string }>(
        `SELECT id, name, current_balance balance FROM operational_accounts WHERE business_id = $1 AND is_active AND category::text = ANY($2::text[])
          ORDER BY CASE category WHEN 'MAIN_CASH' THEN 0 WHEN 'SAFE' THEN 1 ELSE 2 END, name`, [actor.businessId, PAY_ACCOUNTS]),
    ]);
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
      const max = maxDeduction(dto.grossAmount);
      if (dto.deduction > max) throw appError(409, 'DEDUCTION_TOO_BIG', `Potongan paling banyak setengah gaji, yaitu ${rp(max)}. Sisanya dipotong dari gaji berikutnya.`);

      const acc = (await tx.query<{ id: string; name: string; coa_account_id: string; category: string; current_balance: string }>(
        `SELECT id, name, coa_account_id, category::text, current_balance FROM operational_accounts WHERE id = $1 AND business_id = $2 AND is_active FOR UPDATE`, [dto.accountId, actor.businessId],
      )).rows[0];
      if (!acc || !PAY_ACCOUNTS.includes(acc.category)) throw appError(400, 'INVALID_ACCOUNT', 'Pilih Kas Induk, Brankas, atau rekening yang aktif.');
      const net = dto.grossAmount - dto.deduction;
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
      const { journalId } = await postJournal(tx, { businessId: actor.businessId, outletId, kind: 'STANDARD', source: 'SALARY_PAYMENT', sourceId: id, description, actorUserId: actor.userId, lines });
      await tx.query(
        `INSERT INTO salary_payments (id, business_id, outlet_id, cashier_user_id, idempotency_key, period, gross_amount, deduction_amount, net_amount, account_id, category_id, note, journal_id, created_by_user_id)
         VALUES ($1, $2, $3, $4, $5, $6::date, $7, $8, $9, $10, $11, $12, $13, $14)`,
        [id, actor.businessId, outletId, cashierId, dto.idempotencyKey, `${dto.period}-01`, dto.grossAmount, dto.deduction, net, acc.id, category.id, dto.note || null, journalId, actor.userId],
      );

      // Potongan dipakai untuk yang direncanakan dulu, lalu tanggungan terlama.
      let left = dto.deduction;
      const cut = new Map<string, number>();
      for (const room of [(d: PlannedDebt) => d.planned, (d: PlannedDebt) => d.remaining]) {
        for (const d of open) {
          const take = Math.min(left, room(d) - (cut.get(d.id) ?? 0));
          if (take > 0) { cut.set(d.id, (cut.get(d.id) ?? 0) + take); left -= take; }
        }
      }
      for (const [debtId, amount] of cut) {
        await tx.query(
          `INSERT INTO cashier_debt_settlements (debt_id, idempotency_key, method, amount, category_id, note, journal_id, created_by_user_id, salary_payment_id)
           VALUES ($1, gen_random_uuid(), 'SALARY', $2, $3, $4, $5, $6, $7)`,
          [debtId, amount, category.id, `Gaji ${monthName(dto.period)}`, journalId, actor.userId, id],
        );
        await tx.query(`UPDATE cashier_debts SET salary_plan_amount = NULLIF(GREATEST(COALESCE(salary_plan_amount, 0) - $2::bigint, 0), 0) WHERE id = $1`, [debtId, amount]);
        await this.debts.log(tx, actor, await this.debts.lockDebt(tx, actor.businessId, debtId), 'SETTLED_SALARY', amount, `Gaji ${monthName(dto.period)}`, journalId);
      }
      await writeAudit(tx, { ...actor, actorUserId: actor.userId, action: 'salary.pay', entityType: 'salary_payment', entityId: id,
        newValues: { cashierId, period: dto.period, grossAmount: dto.grossAmount, deduction: dto.deduction, netAmount: net, accountId: acc.id, note: dto.note || null } });
    });
    return this.forOwner(actor, cashierId);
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
        throw appError(409, 'COUNT_STALE', `${acc.name} sudah dihitung setelah gaji ini dibayar, jadi saldonya sudah mengikuti uang yang ada. Pembayaran ini tidak bisa dibatalkan lagi.`);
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

  /** Slip milik kasir yang login. Hanya gaji yang sudah dibayar; sumber kas dan nominal yang ditetapkan tidak dikirim. */
  async mine(actor: Actor) {
    const rows = await this.payments(actor.businessId, actor.userId);
    return {
      slips: rows.filter((p) => !p.reversedAt).map((p) => ({ id: p.id, period: p.period, grossAmount: p.grossAmount, deduction: p.deduction, netAmount: p.netAmount, note: p.note, paidAt: p.paidAt, cuts: p.cuts })),
    };
  }
}
