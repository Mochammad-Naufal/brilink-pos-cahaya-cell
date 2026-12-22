import { randomUUID } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import { appError, assertUuid, isUniqueViolation } from '../common/app-error.js';
import { writeAudit } from '../common/audit.js';
import { describeVariance, recordVarianceEvent } from '../common/variance-events.js';
import { countedSince } from '../common/drawer-counts.js';
import { createFundAccount, defaultOutletId, nextNumber, localPeriod, postJournal, systemCoaId, type JournalLine } from '../common/ledger.js';
import { DatabaseService, type Queryable } from '../database/database.service.js';
import type { Actor } from '../settings/services.service.js';
import type { CreateSafeDto, CreateTransferDto, GrantPermitDto, ReviewDto, SubmitReconciliationDto } from './cash.schemas.js';

export type CashRole = 'OWNER' | 'CASHIER';
type CashCategory = 'CASH_DRAWER' | 'MAIN_CASH' | 'SAFE' | 'BANK_ACCOUNT' | 'DIGITAL_ACCOUNT';

/** Satu kas pada daftar pencocokan. counted=true: dihitung fisik; false: memakai saldo buku. */
export interface ReconLine {
  accountId: string;
  name: string;
  category: CashCategory;
  cashierName: string | null;
  counted: boolean;
  balance: number;
}

/** Kas yang boleh saling dipindah dananya: hanya Kas Induk dan Brankas. */
const TRANSFER_CATEGORIES = ['MAIN_CASH', 'SAFE'];

@Injectable()
export class CashService {
  constructor(@Inject(DatabaseService) private readonly db: DatabaseService) {}

  // ───────────────────────── Ringkasan Owner ─────────────────────────

  async overview(businessId: string) {
    const accounts = await this.db.query<{
      id: string; name: string; category: CashCategory; current_balance: string; cashier_name: string | null; shift_open: boolean;
    }>(
      `SELECT a.id, a.name, a.category, a.current_balance, u.full_name cashier_name,
              EXISTS (SELECT 1 FROM shifts s WHERE s.cash_drawer_account_id = a.id AND s.status = 'OPEN') shift_open
         FROM operational_accounts a LEFT JOIN users u ON u.id = a.cashier_user_id
        WHERE a.business_id = $1 AND a.is_active AND a.category IN ('CASH_DRAWER', 'MAIN_CASH', 'SAFE')
        ORDER BY CASE a.category WHEN 'SAFE' THEN 0 WHEN 'MAIN_CASH' THEN 1 ELSE 2 END, a.name`,
      [businessId],
    );
    const toAcc = (a: (typeof accounts.rows)[number]) => ({ id: a.id, name: a.name, balance: Number(a.current_balance), cashierName: a.cashier_name, shiftOpen: a.shift_open });
    const cashiers = await this.db.query<{ id: string; full_name: string; shift_open: boolean; permit_id: string | null }>(
      `SELECT u.id, u.full_name,
              EXISTS (SELECT 1 FROM shifts s WHERE s.cashier_user_id = u.id AND s.status = 'OPEN') shift_open,
              (SELECT p.id FROM cash_reconciliation_permits p WHERE p.cashier_user_id = u.id AND p.status = 'ACTIVE' AND p.expires_at > now()) permit_id
         FROM users u WHERE u.business_id = $1 AND u.role = 'CASHIER' AND u.account_status = 'ACTIVE' ORDER BY u.full_name`,
      [businessId],
    );
    const permits = await this.db.query<{
      id: string; cashier_name: string; granted_by: string; note: string | null; expires_at: Date; status: string; used_at: Date | null;
      revoked_at: Date | null; created_at: Date; expired: boolean;
    }>(
      `SELECT p.id, c.full_name cashier_name, g.full_name granted_by, p.note, p.expires_at, p.status, p.used_at, p.revoked_at, p.created_at,
              (p.status = 'ACTIVE' AND p.expires_at <= now()) expired
         FROM cash_reconciliation_permits p JOIN users c ON c.id = p.cashier_user_id JOIN users g ON g.id = p.granted_by_user_id
        WHERE p.business_id = $1 ORDER BY p.created_at DESC LIMIT 10`,
      [businessId],
    );
    const pending = await this.db.query<{ n: string }>(
      `SELECT count(*) n FROM cash_reconciliations WHERE business_id = $1 AND status = 'PENDING_REVIEW'`,
      [businessId],
    );
    const bank = await this.db.query<{ n: string; total: string }>(
      `SELECT count(*) n, COALESCE(sum(current_balance), 0) total FROM operational_accounts
        WHERE business_id = $1 AND is_active AND category IN ('BANK_ACCOUNT', 'DIGITAL_ACCOUNT')`,
      [businessId],
    );
    const safe = accounts.rows.find((a) => a.category === 'SAFE');
    const main = accounts.rows.find((a) => a.category === 'MAIN_CASH');
    const drawers = accounts.rows.filter((a) => a.category === 'CASH_DRAWER');
    return {
      safe: safe ? toAcc(safe) : null,
      mainCash: main ? toAcc(main) : null,
      drawers: drawers.map(toAcc),
      totalCash: accounts.rows.reduce((n, a) => n + Number(a.current_balance), 0),
      bankAccounts: { count: Number(bank.rows[0].n), total: Number(bank.rows[0].total) },
      cashiers: cashiers.rows.map((c) => ({ id: c.id, name: c.full_name, shiftOpen: c.shift_open, hasActivePermit: c.permit_id !== null })),
      permits: permits.rows.map((p) => ({
        id: p.id, cashierName: p.cashier_name, grantedBy: p.granted_by, note: p.note, expiresAt: p.expires_at,
        status: p.expired ? 'EXPIRED' : p.status, usedAt: p.used_at, revokedAt: p.revoked_at, createdAt: p.created_at,
      })),
      pendingReviewCount: Number(pending.rows[0].n),
    };
  }

  // ───────────────────────── Brankas dan pemindahan dana ─────────────────────────

  /** Membuat Brankas (satu per outlet) dengan saldo awal yang dicatat sebagai modal awal. */
  async createSafe(actor: Actor, dto: CreateSafeDto) {
    return this.db.transaction(async (tx) => {
      const outletId = await defaultOutletId(tx, actor.businessId);
      const exists = await tx.query(`SELECT 1 FROM operational_accounts WHERE outlet_id = $1 AND category = 'SAFE'`, [outletId]);
      if ((exists.rowCount ?? 0) > 0) throw appError(409, 'SAFE_EXISTS', 'Brankas sudah ada.');
      let id: string;
      try {
        id = await createFundAccount(tx, {
          businessId: actor.businessId, outletId, category: 'SAFE', name: 'Brankas', openingBalance: dto.openingBalance, actorUserId: actor.userId,
        });
      } catch (e) {
        if (isUniqueViolation(e)) throw appError(409, 'SAFE_EXISTS', 'Brankas sudah ada.');
        throw e;
      }
      await writeAudit(tx, {
        ...actor, actorUserId: actor.userId, action: 'cash.safe.create', entityType: 'operational_account', entityId: id,
        newValues: { openingBalance: dto.openingBalance },
      });
      return { id, name: 'Brankas', balance: dto.openingBalance };
    });
  }

  /** Memindahkan uang tunai antara Kas Induk dan Brankas. Saldo asal harus cukup. */
  async transfer(actor: Actor, dto: CreateTransferDto) {
    if (dto.fromAccountId === dto.toAccountId) throw appError(400, 'SAME_ACCOUNT', 'Kas asal dan tujuan harus berbeda.');
    return this.db.transaction(async (tx) => {
      const dup = await tx.query<{ id: string }>(
        `SELECT id FROM account_transfers WHERE business_id = $1 AND idempotency_key = $2`,
        [actor.businessId, dto.idempotencyKey],
      );
      if (dup.rows[0]) return this.transferView(tx, actor.businessId, dup.rows[0].id);

      const { rows } = await tx.query<{ id: string; name: string; category: string; coa_account_id: string; current_balance: string; outlet_id: string }>(
        `SELECT id, name, category, coa_account_id, current_balance, outlet_id FROM operational_accounts
          WHERE id = ANY($1::uuid[]) AND business_id = $2 AND is_active ORDER BY id FOR UPDATE`,
        [[dto.fromAccountId, dto.toAccountId], actor.businessId],
      );
      const from = rows.find((r) => r.id === dto.fromAccountId);
      const to = rows.find((r) => r.id === dto.toAccountId);
      if (!from || !to || !TRANSFER_CATEGORIES.includes(from.category) || !TRANSFER_CATEGORIES.includes(to.category)) {
        throw appError(400, 'INVALID_ACCOUNT', 'Pemindahan hanya antara Kas Induk dan Brankas.');
      }
      if (Number(from.current_balance) < dto.amount) {
        throw appError(409, 'INSUFFICIENT_BALANCE', `Saldo ${from.name} tidak cukup untuk dipindahkan.`);
      }
      const transferId = randomUUID();
      const { journalId } = await postJournal(tx, {
        businessId: actor.businessId, outletId: from.outlet_id, kind: 'STANDARD', source: 'ACCOUNT_TRANSFER', sourceId: transferId,
        description: `Pindah dana ${from.name} ke ${to.name}`, actorUserId: actor.userId,
        lines: [
          { coaId: to.coa_account_id, accountId: to.id, side: 'DEBIT', amount: dto.amount, description: `Dana masuk dari ${from.name}` },
          { coaId: from.coa_account_id, accountId: from.id, side: 'CREDIT', amount: dto.amount, description: `Dana keluar ke ${to.name}` },
        ],
      });
      const number = await nextNumber(tx, actor.businessId, 'TRF', localPeriod());
      await tx.query(
        `INSERT INTO account_transfers
           (id, business_id, outlet_id, transfer_number, source_account_id, destination_account_id, amount, notes, journal_entry_id, idempotency_key, created_by_user_id)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
        [transferId, actor.businessId, from.outlet_id, number, from.id, to.id, dto.amount, dto.notes?.trim() || null, journalId, dto.idempotencyKey, actor.userId],
      );
      await writeAudit(tx, {
        ...actor, actorUserId: actor.userId, action: 'cash.transfer.create', entityType: 'account_transfer', entityId: transferId,
        newValues: { from: from.name, to: to.name, amount: dto.amount },
      });
      return this.transferView(tx, actor.businessId, transferId);
    });
  }

  private async transferView(db: Queryable, businessId: string, id: string) {
    const [t] = await this.transferRows(db, businessId, id);
    return t;
  }

  private async transferRows(db: Queryable, businessId: string, id: string | null, limit = 20) {
    const { rows } = await db.query<{
      id: string; transfer_number: string; from_name: string; to_name: string; amount: string; notes: string | null; transferred_at: Date; created_by: string;
    }>(
      `SELECT t.id, t.transfer_number, s.name from_name, d.name to_name, t.amount, t.notes, t.transferred_at, u.full_name created_by
         FROM account_transfers t JOIN operational_accounts s ON s.id = t.source_account_id JOIN operational_accounts d ON d.id = t.destination_account_id
         JOIN users u ON u.id = t.created_by_user_id
        WHERE t.business_id = $1 AND ($2::uuid IS NULL OR t.id = $2) ORDER BY t.transferred_at DESC LIMIT $3`,
      [businessId, id, limit],
    );
    return rows.map((t) => ({
      id: t.id, number: t.transfer_number, fromName: t.from_name, toName: t.to_name, amount: Number(t.amount), notes: t.notes,
      transferredAt: t.transferred_at, createdBy: t.created_by,
    }));
  }

  listTransfers(businessId: string) {
    return this.transferRows(this.db, businessId, null, 20);
  }

  // ───────────────────────── Izin pencocokan oleh Owner ─────────────────────────

  async grantPermit(actor: Actor, dto: GrantPermitDto) {
    return this.db.transaction(async (tx) => {
      const cashier = await tx.query<{ id: string; full_name: string }>(
        `SELECT id, full_name FROM users WHERE id = $1 AND business_id = $2 AND role = 'CASHIER' AND account_status = 'ACTIVE'`,
        [dto.cashierUserId, actor.businessId],
      );
      if (!cashier.rows[0]) throw appError(404, 'CASHIER_NOT_FOUND', 'Kasir tidak ditemukan atau tidak aktif.');
      await tx.query(
        `UPDATE cash_reconciliation_permits SET status = 'EXPIRED' WHERE cashier_user_id = $1 AND status = 'ACTIVE' AND expires_at <= now()`,
        [dto.cashierUserId],
      );
      const active = await tx.query(`SELECT 1 FROM cash_reconciliation_permits WHERE cashier_user_id = $1 AND status = 'ACTIVE'`, [dto.cashierUserId]);
      if ((active.rowCount ?? 0) > 0) throw appError(409, 'PERMIT_EXISTS', `${cashier.rows[0].full_name} masih punya izin yang aktif. Cabut dulu bila ingin memberi izin baru.`);
      const { rows } = await tx.query<{ id: string; expires_at: Date }>(
        `INSERT INTO cash_reconciliation_permits (business_id, cashier_user_id, granted_by_user_id, note, expires_at)
         VALUES ($1, $2, $3, $4, now() + make_interval(hours => $5::int)) RETURNING id, expires_at`,
        [actor.businessId, dto.cashierUserId, actor.userId, dto.note?.trim() || null, dto.validHours],
      );
      await writeAudit(tx, {
        ...actor, actorUserId: actor.userId, action: 'cash.permit.grant', entityType: 'cash_reconciliation_permit', entityId: rows[0].id,
        newValues: { cashier: cashier.rows[0].full_name, validHours: dto.validHours },
      });
      return { id: rows[0].id, expiresAt: rows[0].expires_at };
    });
  }

  async revokePermit(actor: Actor, id: string) {
    assertUuid(id, 'Izin');
    return this.db.transaction(async (tx) => {
      const { rows } = await tx.query<{ id: string }>(
        `UPDATE cash_reconciliation_permits SET status = 'REVOKED', revoked_at = now()
          WHERE id = $1 AND business_id = $2 AND status = 'ACTIVE' RETURNING id`,
        [id, actor.businessId],
      );
      if (!rows[0]) throw appError(404, 'PERMIT_NOT_ACTIVE', 'Izin tidak ditemukan atau sudah tidak aktif.');
      await writeAudit(tx, { ...actor, actorUserId: actor.userId, action: 'cash.permit.revoke', entityType: 'cash_reconciliation_permit', entityId: id });
      return { id, status: 'REVOKED' };
    });
  }

  /** Izin yang masih berlaku milik kasir, untuk kartu di layar kasir. */
  async activePermitOf(db: Queryable, cashierUserId: string) {
    const { rows } = await db.query<{ id: string; note: string | null; expires_at: Date }>(
      `SELECT id, note, expires_at FROM cash_reconciliation_permits WHERE cashier_user_id = $1 AND status = 'ACTIVE' AND expires_at > now()`,
      [cashierUserId],
    );
    return rows[0] ? { id: rows[0].id, note: rows[0].note, expiresAt: rows[0].expires_at } : null;
  }

  /** Untuk kartu izin di layar kasir. */
  activePermit(cashierUserId: string) {
    return this.activePermitOf(this.db, cashierUserId);
  }

  // ───────────────────────── Pencocokan saldo global ─────────────────────────

  /**
   * Daftar saldo pada pencocokan. Kas Induk dan semua rekening bank/digital selalu dihitung. Laci: kasir menghitung
   * lacinya sendiri; Owner menghitung laci yang shift-nya sedang berjalan. Laci lainnya memakai saldo buku (saldo
   * penutupan shift). Brankas TIDAK dihitung siapa pun: ikut terhitung otomatis dari saldo buku (selisih selalu nol),
   * dan tidak pernah dikirim ke kasir, sehingga karyawan tidak tahu saldonya.
   * Penguncian per id agar urutan kunci sama dengan postJournal (tidak saling kunci).
   */
  private async lineSet(db: Queryable, businessId: string, performer: { userId: string; role: CashRole }, lock: boolean): Promise<ReconLine[]> {
    const { rows } = await db.query<{
      id: string; name: string; category: CashCategory; current_balance: string; cashier_user_id: string | null; cashier_name: string | null; shift_open: boolean;
    }>(
      `SELECT a.id, a.name, a.category, a.current_balance, a.cashier_user_id, u.full_name cashier_name,
              EXISTS (SELECT 1 FROM shifts s WHERE s.cash_drawer_account_id = a.id AND s.status = 'OPEN') shift_open
         FROM operational_accounts a LEFT JOIN users u ON u.id = a.cashier_user_id
        WHERE a.business_id = $1 AND a.is_active AND a.category IN ('CASH_DRAWER', 'MAIN_CASH', 'SAFE', 'BANK_ACCOUNT', 'DIGITAL_ACCOUNT')
        ORDER BY a.id ${lock ? 'FOR UPDATE OF a' : ''}`,
      [businessId],
    );
    const order = { MAIN_CASH: 0, CASH_DRAWER: 1, BANK_ACCOUNT: 2, DIGITAL_ACCOUNT: 3, SAFE: 4 } as const;
    return rows
      .map((r): ReconLine => ({
        accountId: r.id,
        name: r.name,
        category: r.category,
        cashierName: r.cashier_name,
        balance: Number(r.current_balance),
        counted:
          r.category === 'SAFE' ? false
          : r.category !== 'CASH_DRAWER' ? true
          : performer.role === 'CASHIER' ? r.cashier_user_id === performer.userId : r.shift_open,
      }))
      .sort((a, b) => order[a.category] - order[b.category] || a.name.localeCompare(b.name));
  }

  /** Daftar yang harus dihitung. Saldo buku sengaja tidak ikut dikirim (hitung buta). */
  async preview(actor: Actor, role: CashRole) {
    if (role === 'CASHIER' && !(await this.activePermitOf(this.db, actor.userId))) {
      throw appError(403, 'NO_PERMIT', 'Anda belum mendapat izin pencocokan saldo dari Owner.');
    }
    const lines = await this.lineSet(this.db, actor.businessId, { userId: actor.userId, role }, false);
    return {
      lines: lines.filter((l) => l.counted).map((l) => ({ accountId: l.accountId, name: l.name, category: l.category, cashierName: l.cashierName })),
      bookOnlyCount: lines.filter((l) => !l.counted && l.category === 'CASH_DRAWER').length, // Brankas sengaja tidak dihitung di sini
    };
  }

  /** Menyimpan hasil hitung. Kasir memakai izin (sekali pakai); Owner tidak perlu izin. Selisih belum dibukukan di sini. */
  async submit(actor: Actor, role: CashRole, dto: SubmitReconciliationDto): Promise<string> {
    return this.db.transaction(async (tx) => {
      const dup = await tx.query<{ id: string }>(
        `SELECT id FROM cash_reconciliations WHERE business_id = $1 AND idempotency_key = $2`,
        [actor.businessId, dto.idempotencyKey],
      );
      if (dup.rows[0]) return dup.rows[0].id;

      let permitId: string | null = null;
      if (role === 'CASHIER') {
        const p = await tx.query<{ id: string; valid: boolean }>(
          `SELECT id, expires_at > now() AS valid FROM cash_reconciliation_permits WHERE cashier_user_id = $1 AND status = 'ACTIVE' FOR UPDATE`,
          [actor.userId],
        );
        if (!p.rows[0]) throw appError(403, 'NO_PERMIT', 'Anda belum mendapat izin pencocokan saldo dari Owner.');
        if (!p.rows[0].valid) throw appError(403, 'PERMIT_EXPIRED', 'Izin pencocokan saldo sudah kedaluwarsa. Minta Owner memberi izin lagi.');
        permitId = p.rows[0].id;
      }

      const outletId = await defaultOutletId(tx, actor.businessId);
      const lines = await this.lineSet(tx, actor.businessId, { userId: actor.userId, role }, true);
      const given = new Map(dto.counts.map((c) => [c.accountId, c.actualBalance]));
      if (given.size !== dto.counts.length) throw appError(400, 'DUPLICATE_ACCOUNT', 'Satu kas diisi lebih dari sekali.');
      const toCount = lines.filter((l) => l.counted);
      const missing = toCount.filter((l) => !given.has(l.accountId)).map((l) => l.name);
      const unexpected = dto.counts.filter((c) => !toCount.some((l) => l.accountId === c.accountId)).length;
      if (missing.length > 0 || unexpected > 0) {
        throw appError(
          400, 'COUNT_ACCOUNTS_MISMATCH',
          missing.length ? `Hasil hitung belum diisi untuk: ${missing.join(', ')}.` : 'Ada kas yang tidak termasuk dalam pencocokan ini.',
          { missing },
        );
      }

      const rows = lines.map((l) => {
        const actual = l.counted ? given.get(l.accountId)! : l.balance;
        return { ...l, actual, variance: l.counted ? actual - l.balance : 0 };
      });
      const totalExpected = rows.reduce((n, r) => n + r.balance, 0);
      const totalActual = rows.reduce((n, r) => n + r.actual, 0);
      const hasVariance = rows.some((r) => r.variance !== 0);

      let id: string;
      try {
        const ins = await tx.query<{ id: string }>(
          `INSERT INTO cash_reconciliations
             (business_id, outlet_id, idempotency_key, performed_by_user_id, source, permit_id, status, has_variance,
              total_expected, total_actual, total_variance, note)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12) RETURNING id`,
          [
            actor.businessId, outletId, dto.idempotencyKey, actor.userId, role === 'OWNER' ? 'OWNER' : 'CASHIER_PERMIT', permitId,
            hasVariance ? 'PENDING_REVIEW' : 'NO_VARIANCE', hasVariance, totalExpected, totalActual, totalActual - totalExpected, dto.note?.trim() || null,
          ],
        );
        id = ins.rows[0].id;
      } catch (e) {
        if (isUniqueViolation(e)) throw appError(409, 'DUPLICATE_SUBMISSION', 'Hasil hitung ini sudah terkirim.');
        throw e;
      }
      for (const r of rows) {
        await tx.query(
          `INSERT INTO cash_reconciliation_lines (reconciliation_id, operational_account_id, account_name, category, counted, expected_balance, actual_balance, variance)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
          [id, r.accountId, r.name, r.category, r.counted, r.balance, r.actual, r.variance],
        );
      }
      if (permitId) await tx.query(`UPDATE cash_reconciliation_permits SET status = 'USED', used_at = now() WHERE id = $1`, [permitId]);
      await writeAudit(tx, {
        ...actor, actorUserId: actor.userId, action: 'cash.reconciliation.submit', entityType: 'cash_reconciliation', entityId: id,
        newValues: { source: role, hasVariance, totalVariance: totalActual - totalExpected },
      });
      if (hasVariance) {
        await recordVarianceEvent(tx, {
          businessId: actor.businessId, outletId, reconciliationId: id, eventType: 'DETECTED',
          cashierUserId: role === 'OWNER' ? null : actor.userId, actorUserId: actor.userId, amount: totalActual - totalExpected,
          detail: describeVariance(rows.map((r) => ({ name: r.name, variance: r.variance }))), note: dto.note,
        });
      }
      return id;
    });
  }

  async list(businessId: string, limit = 30) {
    const { rows } = await this.db.query<ReconRow>(`${RECON_SQL} WHERE r.business_id = $1 ORDER BY r.counted_at DESC LIMIT $2`, [businessId, limit]);
    return rows.map(toRecon);
  }

  async detail(businessId: string, id: string) {
    assertUuid(id, 'Pencocokan');
    const { rows } = await this.db.query<ReconRow>(`${RECON_SQL} WHERE r.business_id = $1 AND r.id = $2`, [businessId, id]);
    if (!rows[0]) throw appError(404, 'NOT_FOUND', 'Pencocokan tidak ditemukan');
    const lines = await this.db.query<{
      operational_account_id: string; account_name: string; category: string; counted: boolean; expected_balance: string; actual_balance: string; variance: string;
    }>(
      `SELECT operational_account_id, account_name, category, counted, expected_balance, actual_balance, variance
         FROM cash_reconciliation_lines WHERE reconciliation_id = $1
        ORDER BY CASE category WHEN 'MAIN_CASH' THEN 0 WHEN 'CASH_DRAWER' THEN 1 WHEN 'BANK_ACCOUNT' THEN 2 WHEN 'DIGITAL_ACCOUNT' THEN 3 ELSE 4 END, account_name`,
      [id],
    );
    return {
      ...toRecon(rows[0]),
      lines: lines.rows.map((l) => ({
        accountId: l.operational_account_id, name: l.account_name, category: l.category, counted: l.counted,
        expectedBalance: Number(l.expected_balance), actualBalance: Number(l.actual_balance), variance: Number(l.variance),
      })),
    };
  }

  /** Owner menyetujui: selisih dibukukan ke akun Selisih Kas dan Saldo (sama seperti selisih tutup shift). */
  async approve(actor: Actor, id: string, dto: ReviewDto) {
    assertUuid(id, 'Pencocokan');
    await this.db.transaction(async (tx) => {
      const r = await tx.query<{ status: string; outlet_id: string; counted_at: Date; cashier_user_id: string | null }>(
        `SELECT status, outlet_id, counted_at, CASE WHEN source = 'CASHIER_PERMIT' THEN performed_by_user_id END cashier_user_id FROM cash_reconciliations WHERE id = $1 AND business_id = $2 FOR UPDATE`,
        [id, actor.businessId],
      );
      if (!r.rows[0]) throw appError(404, 'NOT_FOUND', 'Pencocokan tidak ditemukan');
      if (r.rows[0].status !== 'PENDING_REVIEW') throw appError(409, 'NOT_PENDING', 'Pencocokan ini sudah ditinjau atau tidak memiliki selisih.');
      const diffs = await tx.query<{ operational_account_id: string; account_name: string; variance: string; coa_account_id: string }>(
        `SELECT l.operational_account_id, l.account_name, l.variance, a.coa_account_id
           FROM cash_reconciliation_lines l JOIN operational_accounts a ON a.id = l.operational_account_id
          WHERE l.reconciliation_id = $1 AND l.variance <> 0 ORDER BY l.operational_account_id`,
        [id],
      );
      const ids = diffs.rows.map((d) => d.operational_account_id);
      await tx.query(`SELECT 1 FROM operational_accounts WHERE id = ANY($1::uuid[]) ORDER BY id FOR UPDATE`, [ids]);
      const newer = await countedSince(tx, ids, r.rows[0].counted_at);
      if (newer.length > 0) {
        throw appError(409, 'COUNT_STALE', `${newer.join(', ')} sudah dihitung lagi setelah pencocokan ini, jadi saldonya sudah mengikuti hitungan yang lebih baru. Tolak hasil ini, lalu cocokkan ulang bila perlu.`);
      }
      const varianceCoa = await systemCoaId(tx, actor.businessId, 'VARIANCE');
      const journalLines = diffs.rows.flatMap((d): JournalLine[] => {
        const v = Number(d.variance);
        const amount = Math.abs(v);
        const desc = `Selisih pencocokan saldo: ${d.account_name}`;
        // Kurang (hitungan < buku): beban selisih bertambah, saldo kas turun. Lebih: sebaliknya.
        return v < 0
          ? [{ coaId: varianceCoa, side: 'DEBIT', amount, description: desc }, { coaId: d.coa_account_id, accountId: d.operational_account_id, side: 'CREDIT', amount, description: desc }]
          : [{ coaId: d.coa_account_id, accountId: d.operational_account_id, side: 'DEBIT', amount, description: desc }, { coaId: varianceCoa, side: 'CREDIT', amount, description: desc }];
      });
      const { journalId } = await postJournal(tx, {
        businessId: actor.businessId, outletId: r.rows[0].outlet_id, kind: 'ADJUSTMENT', source: 'CASH_RECONCILIATION', sourceId: id,
        description: 'Penyesuaian selisih pencocokan saldo global', actorUserId: actor.userId, lines: journalLines,
      });
      await tx.query(
        `UPDATE cash_reconciliations SET status = 'APPROVED', reviewed_by_user_id = $2, reviewed_at = now(), review_note = $3, adjustment_journal_id = $4 WHERE id = $1`,
        [id, actor.userId, dto.note?.trim() || null, journalId],
      );
      await writeAudit(tx, {
        ...actor, actorUserId: actor.userId, action: 'cash.reconciliation.approve', entityType: 'cash_reconciliation', entityId: id,
        newValues: { adjusted: diffs.rows.map((d) => ({ name: d.account_name, variance: Number(d.variance) })) },
      });
      await recordVarianceEvent(tx, {
        businessId: actor.businessId, outletId: r.rows[0].outlet_id, reconciliationId: id, eventType: 'APPROVED', cashierUserId: r.rows[0].cashier_user_id,
        actorUserId: actor.userId, amount: diffs.rows.reduce((a, d) => a + Number(d.variance), 0), note: dto.note, journalId,
      });
    });
    return this.detail(actor.businessId, id);
  }

  /** Owner tidak membukukan selisih (mis. hitungan keliru). Catatan wajib; kas tidak diubah. */
  async dismiss(actor: Actor, id: string, dto: ReviewDto) {
    assertUuid(id, 'Pencocokan');
    const note = dto.note?.trim();
    if (!note) throw appError(400, 'NOTE_REQUIRED', 'Isi alasan tidak membukukan selisih.');
    await this.db.transaction(async (tx) => {
      const r = await tx.query<{ status: string; outlet_id: string; cashier_user_id: string | null; total_variance: string }>(
        `SELECT status, outlet_id, total_variance, CASE WHEN source = 'CASHIER_PERMIT' THEN performed_by_user_id END cashier_user_id
           FROM cash_reconciliations WHERE id = $1 AND business_id = $2 FOR UPDATE`,
        [id, actor.businessId],
      );
      if (!r.rows[0]) throw appError(404, 'NOT_FOUND', 'Pencocokan tidak ditemukan');
      if (r.rows[0].status !== 'PENDING_REVIEW') throw appError(409, 'NOT_PENDING', 'Pencocokan ini sudah ditinjau atau tidak memiliki selisih.');
      await tx.query(`UPDATE cash_reconciliations SET status = 'DISMISSED', reviewed_by_user_id = $2, reviewed_at = now(), review_note = $3 WHERE id = $1`, [id, actor.userId, note]);
      await writeAudit(tx, { ...actor, actorUserId: actor.userId, action: 'cash.reconciliation.dismiss', entityType: 'cash_reconciliation', entityId: id, newValues: { reason: note } });
      await recordVarianceEvent(tx, {
        businessId: actor.businessId, outletId: r.rows[0].outlet_id, reconciliationId: id, eventType: 'DISMISSED', cashierUserId: r.rows[0].cashier_user_id,
        actorUserId: actor.userId, amount: Number(r.rows[0].total_variance), note,
      });
    });
    return this.detail(actor.businessId, id);
  }
}

interface ReconRow {
  id: string; status: string; source: string; has_variance: boolean; total_expected: string; total_actual: string; total_variance: string;
  note: string | null; counted_at: Date; performer: string; reviewer: string | null; reviewed_at: Date | null; review_note: string | null;
}
const RECON_SQL = `
  SELECT r.id, r.status, r.source, r.has_variance, r.total_expected, r.total_actual, r.total_variance, r.note, r.counted_at,
         p.full_name performer, v.full_name reviewer, r.reviewed_at, r.review_note
    FROM cash_reconciliations r JOIN users p ON p.id = r.performed_by_user_id LEFT JOIN users v ON v.id = r.reviewed_by_user_id`;
const toRecon = (r: ReconRow) => ({
  id: r.id, status: r.status, source: r.source, hasVariance: r.has_variance, totalExpected: Number(r.total_expected),
  totalActual: Number(r.total_actual), totalVariance: Number(r.total_variance), note: r.note, countedAt: r.counted_at,
  performedBy: r.performer, reviewedBy: r.reviewer, reviewedAt: r.reviewed_at, reviewNote: r.review_note,
});
