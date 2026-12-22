import { Inject, Injectable } from '@nestjs/common';
import { appError, assertUuid } from '../common/app-error.js';
import { writeAudit } from '../common/audit.js';
import { debtRemainingSql } from '../common/cashier-debts.js';
import { countedSince } from '../common/drawer-counts.js';
import { postJournal, systemCoaId, type JournalLine } from '../common/ledger.js';
import { recordVarianceEvent, type ShiftVarianceEvent } from '../common/variance-events.js';
import { DatabaseService, type Queryable } from '../database/database.service.js';
import type { Actor } from '../settings/services.service.js';
import type { RespondDto, ReverseSettlementDto, SalaryPlanDto, SettleDto } from './debts.schemas.js';

interface DebtRow {
  id: string; outlet_id: string; cashier_user_id: string; shift_id: string; phase: 'OPENING' | 'CLOSING'; amount: string; remaining: string;
  response: 'ACKNOWLEDGED' | 'OBJECTED' | null; cashier_name: string;
}
const METHOD_EVENT = { PAID: 'SETTLED_PAID', WAIVED: 'SETTLED_WAIVED' } as const;
const rp = (v: number) => `Rp${v.toLocaleString('id-ID')}`;

/** Tanggungan kasir atas selisih yang dikonfirmasi, dan penyelesaiannya: diganti, dipotong saat gaji dibayar (lihat SalaryService), atau dibebaskan. */
@Injectable()
export class DebtsService {
  constructor(@Inject(DatabaseService) private readonly db: DatabaseService) {}

  private async listFor(businessId: string, cashierId: string) {
    const { rows } = await this.db.query<{
      id: string; phase: 'OPENING' | 'CLOSING'; amount: string; remaining: string; plan: string | null; created_at: Date; opened_at: Date; closed_at: Date | null;
      response: string | null; response_note: string | null; responded_at: Date | null; decision_note: string | null;
    }>(
      `SELECT d.id, d.phase, d.amount, ${debtRemainingSql('d')} remaining, d.salary_plan_amount plan, d.created_at, s.opened_at, s.closed_at, d.response, d.response_note, d.responded_at,
              CASE d.phase WHEN 'OPENING' THEN s.opening_review_note ELSE s.owner_review_note END decision_note
         FROM cashier_debts d JOIN shifts s ON s.id = d.shift_id
        WHERE d.business_id = $1 AND d.cashier_user_id = $2 ORDER BY d.created_at DESC, d.id`,
      [businessId, cashierId],
    );
    const st = rows.length === 0 ? [] : (await this.db.query<{
      id: string; debt_id: string; method: 'PAID' | 'SALARY' | 'WAIVED'; amount: string; account_name: string | null; salary_payment_id: string | null; note: string | null;
      created_at: Date; reversed_at: Date | null; reversal_reason: string | null;
    }>(
      `SELECT x.id, x.debt_id, x.method, x.amount, a.name account_name, x.salary_payment_id, x.note, x.created_at, x.reversed_at, x.reversal_reason
         FROM cashier_debt_settlements x LEFT JOIN operational_accounts a ON a.id = x.account_id
        WHERE x.debt_id = ANY($1::uuid[]) ORDER BY x.created_at`,
      [rows.map((r) => r.id)],
    )).rows;
    return rows.map((r) => ({
      id: r.id, phase: r.phase, occurredAt: r.phase === 'OPENING' ? r.opened_at : (r.closed_at ?? r.opened_at), decidedAt: r.created_at, decisionNote: r.decision_note,
      amount: Number(r.amount), remaining: Number(r.remaining), salaryPlan: Math.min(Number(r.plan ?? 0), Number(r.remaining)), response: r.response, responseNote: r.response_note, respondedAt: r.responded_at,
      settlements: st.filter((x) => x.debt_id === r.id).map((x) => ({
        id: x.id, method: x.method, amount: Number(x.amount), accountName: x.account_name, viaPayroll: x.salary_payment_id !== null, note: x.note, at: x.created_at,
        reversedAt: x.reversed_at, reversalReason: x.reversal_reason,
      })),
    }));
  }

  /** Semua tanggungan satu kasir untuk Owner, beserta pilihan kas tujuan untuk form penyelesaian. */
  async forOwner(actor: Actor, cashierId: string) {
    assertUuid(cashierId, 'Kasir');
    const c = await this.db.query(`SELECT 1 FROM users WHERE id = $1 AND business_id = $2 AND role = 'CASHIER'`, [cashierId, actor.businessId]);
    if (!c.rows[0]) throw appError(404, 'NOT_FOUND', 'Kasir tidak ditemukan.');
    const [debts, accounts] = await Promise.all([
      this.listFor(actor.businessId, cashierId),
      this.db.query<{ id: string; name: string; category: string }>(
        `SELECT id, name, category::text FROM operational_accounts
          WHERE business_id = $1 AND is_active AND (category IN ('MAIN_CASH', 'BANK_ACCOUNT', 'DIGITAL_ACCOUNT') OR (category = 'CASH_DRAWER' AND cashier_user_id = $2))
          ORDER BY CASE category WHEN 'MAIN_CASH' THEN 0 WHEN 'CASH_DRAWER' THEN 1 ELSE 2 END, name`,
        [actor.businessId, cashierId],
      ),
    ]);
    return { totalRemaining: debts.reduce((a, d) => a + d.remaining, 0), debts, accounts: accounts.rows };
  }

  async lockDebt(tx: Queryable, businessId: string, id: string, cashierId: string | null = null): Promise<DebtRow> {
    assertUuid(id, 'Tanggungan');
    await tx.query(`SELECT 1 FROM cashier_debts WHERE id = $1 AND business_id = $2 FOR UPDATE`, [id, businessId]);
    // Dibaca setelah terkunci, supaya sisa sudah memuat penyelesaian yang baru saja disimpan permintaan lain.
    const { rows } = await tx.query<DebtRow>(
      `SELECT d.id, d.outlet_id, d.cashier_user_id, d.shift_id, d.phase, d.amount, ${debtRemainingSql('d')} remaining, d.response, u.full_name cashier_name
         FROM cashier_debts d JOIN users u ON u.id = d.cashier_user_id WHERE d.id = $1 AND d.business_id = $2 AND ($3::uuid IS NULL OR d.cashier_user_id = $3)`,
      [id, businessId, cashierId],
    );
    if (!rows[0]) throw appError(404, 'NOT_FOUND', 'Tanggungan tidak ditemukan.');
    return rows[0];
  }

  async log(tx: Queryable, actor: Actor, d: DebtRow, eventType: ShiftVarianceEvent, amount: number, note?: string | null, journalId?: string | null) {
    await recordVarianceEvent(tx, {
      businessId: actor.businessId, outletId: d.outlet_id, shiftId: d.shift_id, phase: d.phase, eventType, cashierUserId: d.cashier_user_id, actorUserId: actor.userId, amount, note, journalId,
    });
    await writeAudit(tx, { ...actor, actorUserId: actor.userId, action: `cashier_debt.${eventType.toLowerCase()}`, entityType: 'cashier_debt', entityId: d.id, newValues: { amount, note: note || null } });
  }

  async settle(actor: Actor, id: string, dto: SettleDto) {
    const cashierId = await this.db.transaction(async (tx) => {
      const d = await this.lockDebt(tx, actor.businessId, id);
      const dup = await tx.query<{ debt_id: string }>(`SELECT debt_id FROM cashier_debt_settlements WHERE idempotency_key = $1`, [dto.idempotencyKey]);
      if (dup.rows[0]) {
        if (dup.rows[0].debt_id !== id) throw appError(409, 'KEY_REUSED', 'Kunci penyelesaian sudah dipakai.');
        return d.cashier_user_id; // kirim ulang karena sinyal putus: tidak digandakan
      }
      const remaining = Number(d.remaining);
      if (dto.amount > remaining) throw appError(409, 'EXCEEDS_REMAINING', remaining === 0 ? 'Tanggungan ini sudah lunas.' : `Nominal melebihi sisa tanggungan ${rp(remaining)}.`);

      const { rows } = await tx.query<{ id: string }>(`SELECT gen_random_uuid() id`);
      const settlementId = rows[0].id;
      const note = dto.note || null;
      let debit: JournalLine;
      if (dto.method === 'PAID') {
        const acc = (await tx.query<{ id: string; coa_account_id: string; category: string }>(
          `SELECT id, coa_account_id, category::text FROM operational_accounts
            WHERE id = $1 AND business_id = $2 AND is_active AND (category IN ('MAIN_CASH', 'BANK_ACCOUNT', 'DIGITAL_ACCOUNT') OR (category = 'CASH_DRAWER' AND cashier_user_id = $3)) FOR UPDATE`,
          [dto.accountId, actor.businessId, d.cashier_user_id],
        )).rows[0];
        if (!acc) throw appError(400, 'INVALID_ACCOUNT', 'Pilih Kas Induk, laci kasir ini, atau rekening yang aktif.');
        // Uang yang masuk ke laci saat shift berjalan adalah kas masuk shift itu, supaya hitungan tutup shiftnya cocok.
        const shift = acc.category === 'CASH_DRAWER' ? (await tx.query<{ id: string }>(`SELECT id FROM shifts WHERE cash_drawer_account_id = $1 AND status = 'OPEN'`, [acc.id])).rows[0] : undefined;
        debit = { coaId: acc.coa_account_id, accountId: acc.id, shiftId: shift?.id ?? null, side: 'DEBIT', amount: dto.amount };
      } else {
        debit = { coaId: await systemCoaId(tx, actor.businessId, 'VARIANCE'), side: 'DEBIT', amount: dto.amount };
      }
      const label = { PAID: 'Penggantian selisih oleh', WAIVED: 'Pembebasan tanggungan selisih' }[dto.method];
      const description = `${label} ${d.cashier_name}`;
      const { journalId } = await postJournal(tx, {
        businessId: actor.businessId, outletId: d.outlet_id, kind: 'STANDARD', source: 'CASHIER_DEBT_SETTLEMENT', sourceId: settlementId, description, actorUserId: actor.userId,
        lines: [{ ...debit, description }, { coaId: await systemCoaId(tx, actor.businessId, 'CASHIER_RECEIVABLE'), side: 'CREDIT', amount: dto.amount, description }],
      });
      await tx.query(
        `INSERT INTO cashier_debt_settlements (id, debt_id, idempotency_key, method, amount, account_id, note, journal_id, created_by_user_id)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
        [settlementId, id, dto.idempotencyKey, dto.method, dto.amount, dto.accountId ?? null, note, journalId, actor.userId],
      );
      await this.log(tx, actor, d, METHOD_EVENT[dto.method], dto.amount, note, journalId);
      return d.cashier_user_id;
    });
    return this.forOwner(actor, cashierId);
  }

  /** Merencanakan potongan dari gaji berikutnya. Sisa tanggungan tidak berubah sampai gajinya dibayar. */
  async planSalary(actor: Actor, id: string, dto: SalaryPlanDto) {
    const cashierId = await this.db.transaction(async (tx) => {
      const d = await this.lockDebt(tx, actor.businessId, id);
      const remaining = Number(d.remaining);
      if (dto.amount > remaining) throw appError(409, 'EXCEEDS_REMAINING', remaining === 0 ? 'Tanggungan ini sudah lunas.' : `Nominal melebihi sisa tanggungan ${rp(remaining)}.`);
      const before = Number((await tx.query<{ v: string | null }>(`SELECT salary_plan_amount v FROM cashier_debts WHERE id = $1`, [id])).rows[0].v ?? 0);
      if (before === dto.amount) return d.cashier_user_id;
      await tx.query(`UPDATE cashier_debts SET salary_plan_amount = NULLIF($2::bigint, 0) WHERE id = $1`, [id, dto.amount]);
      await this.log(tx, actor, d, dto.amount > 0 ? 'SALARY_PLANNED' : 'SALARY_PLAN_CANCELLED', dto.amount || before);
      return d.cashier_user_id;
    });
    return this.forOwner(actor, cashierId);
  }

  /** Membatalkan penyelesaian yang salah catat dengan jurnal pembalik; sisa tanggungan bertambah lagi. */
  async reverse(actor: Actor, settlementId: string, dto: ReverseSettlementDto) {
    assertUuid(settlementId, 'Penyelesaian');
    const cashierId = await this.db.transaction(async (tx) => {
      const ref = (await tx.query<{ debt_id: string }>(
        `SELECT x.debt_id FROM cashier_debt_settlements x JOIN cashier_debts d ON d.id = x.debt_id WHERE x.id = $1 AND d.business_id = $2`, [settlementId, actor.businessId],
      )).rows[0];
      if (!ref) throw appError(404, 'NOT_FOUND', 'Penyelesaian tidak ditemukan.');
      const d = await this.lockDebt(tx, actor.businessId, ref.debt_id);
      const x = (await tx.query<{ amount: string; account_id: string | null; journal_id: string; salary_payment_id: string | null; created_at: Date; reversed_at: Date | null }>(
        `SELECT amount, account_id, journal_id, salary_payment_id, created_at, reversed_at FROM cashier_debt_settlements WHERE id = $1`, [settlementId],
      )).rows[0];
      if (x.reversed_at) throw appError(409, 'ALREADY_REVERSED', 'Penyelesaian ini sudah dibatalkan.');
      if (x.salary_payment_id) throw appError(409, 'VIA_PAYROLL', 'Potongan ini bagian dari pembayaran gaji. Batalkan pembayaran gajinya di bagian Gaji.');
      const amount = Number(x.amount);
      if (x.account_id) {
        const acc = (await tx.query<{ name: string; current_balance: string }>(`SELECT name, current_balance FROM operational_accounts WHERE id = $1 FOR UPDATE`, [x.account_id])).rows[0];
        if ((await countedSince(tx, [x.account_id], x.created_at)).length > 0) {
          throw appError(409, 'COUNT_STALE', `${acc.name} sudah dihitung setelah uang ini dicatat, jadi saldonya sudah mengikuti uang yang ada. Penyelesaian ini tidak bisa dibatalkan lagi.`);
        }
        if (Number(acc.current_balance) < amount) throw appError(409, 'INSUFFICIENT_BALANCE', `Saldo ${acc.name} tidak cukup untuk membatalkan penyelesaian ini.`);
      }
      const lines = (await tx.query<{ coa_account_id: string; operational_account_id: string | null; shift_id: string | null; side: 'DEBIT' | 'CREDIT'; amount: string }>(
        `SELECT coa_account_id, operational_account_id, shift_id, side, amount FROM ledger_entries WHERE journal_entry_id = $1`, [x.journal_id],
      )).rows;
      const description = `Pembatalan penyelesaian selisih ${d.cashier_name}`;
      const { journalId } = await postJournal(tx, {
        businessId: actor.businessId, outletId: d.outlet_id, kind: 'REVERSAL', source: 'CASHIER_DEBT_SETTLEMENT', sourceId: settlementId, reversesJournalId: x.journal_id, description, actorUserId: actor.userId,
        lines: lines.map((l) => ({ coaId: l.coa_account_id, accountId: l.operational_account_id, shiftId: l.shift_id, side: l.side === 'DEBIT' ? 'CREDIT' : 'DEBIT', amount: Number(l.amount), description })),
      });
      await tx.query(
        `UPDATE cashier_debt_settlements SET reversed_at = now(), reversed_by_user_id = $2, reversal_reason = $3, reversal_journal_id = $4 WHERE id = $1`,
        [settlementId, actor.userId, dto.reason, journalId],
      );
      await this.log(tx, actor, d, 'SETTLEMENT_REVERSED', amount, dto.reason, journalId);
      return d.cashier_user_id;
    });
    return this.forOwner(actor, cashierId);
  }

  // ── Sisi kasir ─────────────────────────────────────────────────────────

  /** Selisih milik kasir yang login beserta keputusan Owner. Catatan tinjauan sementara Owner tidak ditampilkan. */
  async mine(actor: Actor) {
    const debts = await this.listFor(actor.businessId, actor.userId);
    const { rows } = await this.db.query<{ source: string; amount: string; occurred_at: Date; auto: boolean; final: string | null; final_amount: string | null; note: string | null; debt_id: string | null }>(
      `SELECT e.source, e.amount, e.occurred_at, COALESCE(e.source = 'SHIFT' AND s.close_type = 'AUTO', false) auto, f.event_type final, f.amount final_amount, f.note, d.id debt_id
         FROM variance_events e LEFT JOIN shifts s ON s.id = e.shift_id
         LEFT JOIN LATERAL (SELECT x.event_type, x.amount, x.note FROM variance_events x
                             WHERE x.source = e.source AND x.shift_id IS NOT DISTINCT FROM e.shift_id AND x.reconciliation_id IS NOT DISTINCT FROM e.reconciliation_id
                               AND x.event_type IN ('CONFIRMED_CASHIER', 'NOT_CASHIER_FAULT', 'RESOLVED_LEGACY', 'APPROVED', 'DISMISSED')
                             ORDER BY x.occurred_at DESC LIMIT 1) f ON true
         LEFT JOIN cashier_debts d ON d.shift_id = e.shift_id AND d.phase = CASE e.source WHEN 'SHIFT_OPENING' THEN 'OPENING' ELSE 'CLOSING' END
        WHERE e.business_id = $1 AND e.cashier_user_id = $2 AND e.event_type = 'DETECTED' ORDER BY e.occurred_at DESC LIMIT 30`,
      [actor.businessId, actor.userId],
    );
    return {
      totalRemaining: debts.reduce((a, d) => a + d.remaining, 0),
      needsResponse: debts.filter((d) => !d.response && d.remaining > 0).length,
      debts,
      variances: rows.filter((r) => !r.debt_id).map((r) => ({
        source: r.source, autoClosed: r.auto, occurredAt: r.occurred_at, amount: Number(r.final_amount ?? r.amount), status: r.final ?? 'PENDING', note: r.note,
      })),
    };
  }

  async respond(actor: Actor, id: string, dto: RespondDto) {
    await this.db.transaction(async (tx) => {
      const d = await this.lockDebt(tx, actor.businessId, id, actor.userId);
      if (d.response) throw appError(409, 'ALREADY_RESPONDED', 'Anda sudah menanggapi selisih ini.');
      await tx.query(`UPDATE cashier_debts SET response = $2, response_note = $3, responded_at = now() WHERE id = $1`, [id, dto.response, dto.note || null]);
      await this.log(tx, actor, d, dto.response === 'ACKNOWLEDGED' ? 'CASHIER_ACKNOWLEDGED' : 'CASHIER_OBJECTED', 0, dto.note);
    });
    return this.mine(actor);
  }
}
