import { Inject, Injectable } from '@nestjs/common';
import { appError, isUniqueViolation } from '../common/app-error.js';
import { writeAudit } from '../common/audit.js';
import { postJournal, systemCoaId, type JournalLine } from '../common/ledger.js';
import { sweepOverdueShifts } from '../common/shift-sweep.js';
import { describeVariance, recordVarianceEvent } from '../common/variance-events.js';
import { DatabaseService, type Queryable } from '../database/database.service.js';
import { AUTO_CLOSE_AFTER_HOURS } from '../schedule/schedule.constants.js';
import { ScheduleService } from '../schedule/schedule.service.js';
import type { Actor } from '../settings/services.service.js';
import type { CloseShiftDto } from './operations.schemas.js';

interface ShiftRow {
  id: string;
  business_id: string;
  outlet_id: string;
  cash_drawer_account_id: string;
  status: 'OPEN' | 'CLOSED';
  opened_at: Date;
  closed_at: Date | null;
  opening_cash: string;
  has_variance: boolean;
}

export interface ClosingLine {
  accountId: string;
  name: string;
  category: string;
  expectedBalance: number;
}

@Injectable()
export class ShiftsService {
  constructor(
    @Inject(DatabaseService) private readonly db: DatabaseService,
    @Inject(ScheduleService) private readonly schedule: ScheduleService,
  ) {}

  /** Penutupan otomatis terakhir milik kasir (48 jam terakhir) bila belum ada shift baru sesudahnya, untuk pesan di layar kasir. */
  async recentAutoClose(db: Queryable, userId: string) {
    const { rows } = await db.query<{ id: string; closed_at: Date }>(
      `SELECT id, closed_at FROM shifts s
        WHERE s.cashier_user_id = $1 AND s.close_type = 'AUTO' AND s.closed_at > now() - interval '48 hours'
          AND NOT EXISTS (SELECT 1 FROM shifts n WHERE n.cashier_user_id = s.cashier_user_id AND n.opened_at > s.opened_at)
        ORDER BY s.closed_at DESC LIMIT 1`,
      [userId],
    );
    return rows[0] ? { shiftId: rows[0].id, closedAt: rows[0].closed_at } : null;
  }

  /** Shift terbuka milik kasir (atau null). `lock` dipakai saat menulis agar tidak berbenturan dengan penutupan shift. */
  async openShiftOf(db: Queryable, userId: string, lock: 'SHARE' | 'UPDATE' | null = null): Promise<ShiftRow | null> {
    const { rows } = await db.query<ShiftRow>(
      `SELECT id, business_id, outlet_id, cash_drawer_account_id, status, opened_at, closed_at, opening_cash, has_variance
         FROM shifts WHERE cashier_user_id = $1 AND status = 'OPEN' ${lock ? `FOR ${lock}` : ''}`,
      [userId],
    );
    return rows[0] ?? null;
  }

  private async drawerOf(db: Queryable, userId: string, forUpdate = false) {
    const { rows } = await db.query<{ id: string; name: string; current_balance: string }>(
      `SELECT id, name, current_balance FROM operational_accounts
        WHERE cashier_user_id = $1 AND category = 'CASH_DRAWER' AND is_active ${forUpdate ? 'FOR UPDATE' : ''}`,
      [userId],
    );
    if (!rows[0]) throw appError(409, 'NO_DRAWER', 'Laci kas untuk akun ini belum disiapkan. Hubungi Owner.');
    return rows[0];
  }

  /**
   * Saldo rekening bank dan digital gerai sejak shift ini dibuka, untuk kartu "Saldo rekening" di layar kasir.
   * Masuk dan keluar mencakup semua pergerakan rekening itu (rekening dipakai bersama, jadi termasuk kasir lain dan Owner),
   * kecuali jurnal yang dibatalkan beserta pembaliknya. Saldo awal = sisa saldo dikurangi (masuk - keluar), sehingga
   * awal + masuk - keluar = sisa selalu berlaku. Hanya baca.
   */
  async accountsFlow(actor: Actor) {
    const shift = await this.openShiftOf(this.db, actor.userId);
    if (!shift) return { shiftOpenedAt: null as Date | null, accounts: [] as never[] };
    const { rows } = await this.db.query<{ id: string; name: string; institution_name: string | null; category: string; balance: string; inflow: string; outflow: string }>(
      `SELECT a.id, a.name, a.institution_name, a.category, a.current_balance AS balance,
              COALESCE(sum(l.amount) FILTER (WHERE l.side = 'DEBIT'), 0) AS inflow,
              COALESCE(sum(l.amount) FILTER (WHERE l.side = 'CREDIT'), 0) AS outflow
         FROM operational_accounts a
         LEFT JOIN ledger_entries l ON l.operational_account_id = a.id AND l.occurred_at >= $2::timestamptz
              AND EXISTS (SELECT 1 FROM journal_entries j WHERE j.id = l.journal_entry_id AND j.kind <> 'REVERSAL'
                            AND NOT EXISTS (SELECT 1 FROM journal_entries rv WHERE rv.reverses_journal_id = j.id))
        WHERE a.business_id = $1 AND a.is_active AND a.category IN ('BANK_ACCOUNT', 'DIGITAL_ACCOUNT')
        GROUP BY a.id ORDER BY a.name`,
      [actor.businessId, shift.opened_at],
    );
    return {
      shiftOpenedAt: shift.opened_at,
      accounts: rows.map((r) => {
        const inflow = Number(r.inflow), outflow = Number(r.outflow), balance = Number(r.balance);
        return { id: r.id, name: r.name, institutionName: r.institution_name, opening: balance - (inflow - outflow), in: inflow, out: outflow, balance };
      }),
    };
  }

  /** Keadaan shift saat ini untuk layar kasir: shift terbuka (bila ada), kas laci, dan ringkasan transaksi shift. */
  async current(userId: string) {
    await sweepOverdueShifts(this.db, userId);
    const shift = await this.openShiftOf(this.db, userId);
    const drawer = await this.drawerOf(this.db, userId);
    let summary = null;
    if (shift) {
      const { rows } = await this.db.query<{ count: string; principal: string; fee: string; special: string }>(
        `SELECT count(*) AS count, COALESCE(sum(principal_amount), 0) AS principal, COALESCE(sum(actual_fee), 0) AS fee,
                count(*) FILTER (WHERE is_special_fee) AS special
           FROM transactions WHERE shift_id = $1 AND status = 'POSTED'`,
        [shift.id],
      );
      summary = {
        transactionCount: Number(rows[0].count),
        totalPrincipal: Number(rows[0].principal),
        totalFee: Number(rows[0].fee),
        specialFeeCount: Number(rows[0].special),
      };
    }
    let assignment: { name: string; startAt: Date; endAt: Date; autoCloseAt: Date } | null = null;
    if (shift) {
      const a = await this.db.query<{ name: string; start_at: Date; end_at: Date; auto_close_at: Date }>(
        `SELECT a.name, a.start_at, a.end_at, a.end_at + make_interval(hours => $2::int) auto_close_at
           FROM shifts s JOIN shift_assignments a ON a.id = s.assignment_id WHERE s.id = $1`,
        [shift.id, AUTO_CLOSE_AFTER_HOURS],
      );
      if (a.rows[0]) assignment = { name: a.rows[0].name, startAt: a.rows[0].start_at, endAt: a.rows[0].end_at, autoCloseAt: a.rows[0].auto_close_at };
    }
    const ph = await this.db.query<{ content_type: string; data: Buffer }>(`SELECT content_type, data FROM user_photos WHERE user_id = $1`, [userId]);
    const photo = ph.rows[0] ? `data:${ph.rows[0].content_type};base64,${ph.rows[0].data.toString('base64')}` : null;
    return {
      photo,
      shift: shift && { id: shift.id, openedAt: shift.opened_at, openingCash: Number(shift.opening_cash), assignment },
      drawer: { id: drawer.id, name: drawer.name, balance: Number(drawer.current_balance) },
      summary,
      recentAutoClose: shift ? null : await this.recentAutoClose(this.db, userId),
    };
  }

  /**
   * Absen + buka shift (satu aksi). Hanya bila ada jadwal aktif yang belum dipakai: dari 30 menit sebelum jam mulai sampai jam selesai.
   * Kas awal = saldo laci sekarang (hasil hitung aktual shift sebelumnya, OD-SHIFT-02). Keterlambatan dicatat, tidak memblokir.
   */
  async open(actor: Actor & { outletId: string | null }) {
    await sweepOverdueShifts(this.db, actor.userId);
    await this.db.transaction(async (tx) => {
      // Satu pembukaan shift per kasir pada satu waktu: permintaan ganda (dua perangkat/klik dua kali) menunggu, lalu melihat hasilnya.
      await tx.query(`SELECT pg_advisory_xact_lock(hashtextextended($1, 0))`, [`shift-open:${actor.userId}`]);
      if (await this.openShiftOf(tx, actor.userId, 'UPDATE')) throw appError(409, 'SHIFT_ALREADY_OPEN', 'Anda sudah memiliki shift yang terbuka.');
      const window = await this.schedule.resolveWindow(tx, actor.userId, true);
      if (!window.allowed) throw appError(409, window.code, window.message, { next: window.next });
      const drawer = await this.drawerOf(tx, actor.userId, true);
      const opening = Number(drawer.current_balance);
      if (opening < 0) throw appError(409, 'DRAWER_NEGATIVE', 'Saldo laci tercatat negatif. Hubungi Owner sebelum membuka shift.');
      const { rows: outletRows } = await tx.query<{ outlet_id: string }>(`SELECT outlet_id FROM users WHERE id = $1`, [actor.userId]);
      try {
        const { rows } = await tx.query<{ id: string }>(
          `INSERT INTO shifts (business_id, outlet_id, cashier_user_id, cash_drawer_account_id, opening_cash, assignment_id, updated_at)
           VALUES ($1, $2, $3, $4, $5, $6, now()) RETURNING id`,
          [actor.businessId, outletRows[0].outlet_id, actor.userId, drawer.id, opening, window.assignment.id],
        );
        await tx.query(
          `INSERT INTO attendances (business_id, outlet_id, cashier_user_id, assignment_id, shift_id, checked_in_at, late_minutes)
           VALUES ($1, $2, $3, $4, $5, now(), $6)`,
          [actor.businessId, outletRows[0].outlet_id, actor.userId, window.assignment.id, rows[0].id, window.assignment.lateMinutes],
        );
        await writeAudit(tx, {
          ...actor, actorUserId: actor.userId, action: 'shift.open', entityType: 'shift', entityId: rows[0].id,
          newValues: { openingCash: opening, assignmentId: window.assignment.id, lateMinutes: window.assignment.lateMinutes },
        });
      } catch (e) {
        if (isUniqueViolation(e)) throw appError(409, 'SHIFT_ALREADY_OPEN', 'Anda sudah memiliki shift yang terbuka.');
        throw e;
      }
    });
    return this.current(actor.userId); // dibaca setelah commit
  }

  /** Rekening yang wajib dihitung saat tutup shift: laci sendiri + semua rekening/kas yang tersentuh transaksi shift ini. */
  private async requiredAccounts(db: Queryable, shift: ShiftRow, lock: boolean): Promise<ClosingLine[]> {
    const { rows } = await db.query<{ id: string; name: string; category: string; current_balance: string }>(
      `SELECT a.id, a.name, a.category, a.current_balance
         FROM operational_accounts a
        WHERE a.id = $2 OR a.id IN (SELECT operational_account_id FROM ledger_entries WHERE shift_id = $1 AND operational_account_id IS NOT NULL)
        ORDER BY CASE a.category WHEN 'CASH_DRAWER' THEN 0 WHEN 'MAIN_CASH' THEN 1 ELSE 2 END, a.name
        ${lock ? 'FOR UPDATE OF a' : ''}`,
      [shift.id, shift.cash_drawer_account_id],
    );
    return rows.map((r) => ({ accountId: r.id, name: r.name, category: r.category, expectedBalance: Number(r.current_balance) }));
  }

  /** Daftar yang harus diisi kasir saat tutup shift, beserta saldo menurut pembukuan. */
  async closingPreview(userId: string) {
    await sweepOverdueShifts(this.db, userId);
    const shift = await this.openShiftOf(this.db, userId);
    if (!shift) throw appError(409, 'NO_OPEN_SHIFT', 'Tidak ada shift yang terbuka.');
    return { shiftId: shift.id, accounts: await this.requiredAccounts(this.db, shift, false) };
  }

  /**
   * Tutup shift. Kasir mengisi saldo aktual untuk laci dan rekening yang dipakai di shiftnya (OD-SHIFT-02).
   * Selisih dibukukan ke akun 5101 sehingga saldo buku = saldo aktual, dan catatan wajib bila ada selisih.
   */
  async close(actor: Actor, dto: CloseShiftDto) {
    await sweepOverdueShifts(this.db, actor.userId);
    return this.db.transaction(async (tx) => {
      const shift = await this.openShiftOf(tx, actor.userId, 'UPDATE');
      if (!shift) throw appError(409, 'NO_OPEN_SHIFT', 'Tidak ada shift yang terbuka.');
      const required = await this.requiredAccounts(tx, shift, true);

      const given = new Map(dto.closings.map((c) => [c.accountId, c]));
      if (given.size !== dto.closings.length) throw appError(400, 'DUPLICATE_ACCOUNT', 'Satu rekening diisi lebih dari sekali.');
      const missing = required.filter((r) => !given.has(r.accountId)).map((r) => r.name);
      const unexpected = dto.closings.filter((c) => !required.some((r) => r.accountId === c.accountId)).length;
      if (missing.length > 0 || unexpected > 0) {
        throw appError(400, 'CLOSING_ACCOUNTS_MISMATCH', missing.length ? `Saldo akhir belum diisi untuk: ${missing.join(', ')}.` : 'Ada rekening yang tidak dipakai di shift ini.', { missing });
      }

      const results = required.map((r) => {
        const c = given.get(r.accountId)!;
        return { ...r, actual: c.actualBalance, variance: c.actualBalance - r.expectedBalance, note: c.note?.trim() || null };
      });
      const needNote = results.filter((r) => r.variance !== 0 && !r.note);
      if (needNote.length > 0) {
        throw appError(400, 'VARIANCE_NOTE_REQUIRED', `Ada selisih pada ${needNote.map((r) => r.name).join(', ')}. Periksa ulang dulu; bila belum ketemu, isi catatan.`, {
          accounts: needNote.map((r) => ({ accountId: r.accountId, name: r.name, variance: r.variance })),
        });
      }

      const withVariance = results.filter((r) => r.variance !== 0);
      let journalId: string | null = null;
      if (withVariance.length > 0) {
        const varianceCoa = await systemCoaId(tx, actor.businessId, 'VARIANCE');
        const coaOf = new Map(
          (await tx.query<{ id: string; coa_account_id: string }>(`SELECT id, coa_account_id FROM operational_accounts WHERE id = ANY($1::uuid[])`, [withVariance.map((r) => r.accountId)]))
            .rows.map((r) => [r.id, r.coa_account_id]),
        );
        const lines: JournalLine[] = withVariance.flatMap((r): JournalLine[] => {
          const amount = Math.abs(r.variance);
          const desc = `Selisih penutupan shift: ${r.name}`;
          // Kurang (aktual < buku): beban selisih bertambah, saldo rekening turun. Lebih: sebaliknya.
          return r.variance < 0
            ? [{ coaId: varianceCoa, side: 'DEBIT', amount, description: desc }, { coaId: coaOf.get(r.accountId)!, accountId: r.accountId, shiftId: shift.id, side: 'CREDIT', amount, description: desc }]
            : [{ coaId: coaOf.get(r.accountId)!, accountId: r.accountId, shiftId: shift.id, side: 'DEBIT', amount, description: desc }, { coaId: varianceCoa, side: 'CREDIT', amount, description: desc }];
        });
        journalId = (await postJournal(tx, {
          businessId: actor.businessId, outletId: shift.outlet_id, kind: 'ADJUSTMENT', source: 'SHIFT_VARIANCE',
          sourceId: shift.id, description: 'Penyesuaian selisih penutupan shift', actorUserId: actor.userId, lines,
        })).journalId;
      }

      for (const r of results) {
        await tx.query(
          `INSERT INTO shift_account_closings (shift_id, operational_account_id, expected_balance, actual_balance, variance, note, adjustment_journal_id)
           VALUES ($1, $2, $3, $4, $5, $6, $7)`,
          [shift.id, r.accountId, r.expectedBalance, r.actual, r.variance, r.note, r.variance !== 0 ? journalId : null],
        );
      }
      await tx.query(`UPDATE shifts SET status = 'CLOSED', closed_at = now(), has_variance = $2, updated_at = now() WHERE id = $1`, [shift.id, withVariance.length > 0]);
      if (withVariance.length > 0) {
        // Riwayat Selisih: kejadian "muncul" ditulis dalam transaksi yang sama dengan penutupan shift.
        await recordVarianceEvent(tx, {
          businessId: actor.businessId, outletId: shift.outlet_id, shiftId: shift.id, eventType: 'DETECTED',
          cashierUserId: actor.userId, actorUserId: actor.userId, amount: withVariance.reduce((a, r) => a + r.variance, 0),
          detail: describeVariance(withVariance.map((r) => ({ name: r.name, variance: r.variance }))),
          note: withVariance.map((r) => `${r.name}: ${r.note}`).join('; '), journalId,
        });
      }
      await writeAudit(tx, {
        ...actor, actorUserId: actor.userId, action: 'shift.close', entityType: 'shift', entityId: shift.id,
        newValues: { hasVariance: withVariance.length > 0, accounts: results.map((r) => ({ name: r.name, expected: r.expectedBalance, actual: r.actual, variance: r.variance })) },
      });
      return {
        shiftId: shift.id,
        hasVariance: withVariance.length > 0,
        closings: results.map((r) => ({ accountId: r.accountId, name: r.name, expectedBalance: r.expectedBalance, actualBalance: r.actual, variance: r.variance, note: r.note })),
      };
    });
  }
}
