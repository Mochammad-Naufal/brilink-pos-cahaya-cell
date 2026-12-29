import { Inject, Injectable } from '@nestjs/common';
import { appError, assertUuid, isUniqueViolation } from '../common/app-error.js';
import { writeAudit } from '../common/audit.js';
import { bookVariance, COUNTS_SQL, countedSince } from '../common/drawer-counts.js';
import { recordVarianceEvent } from '../common/variance-events.js';
import { DatabaseService, type Queryable } from '../database/database.service.js';
import type { Actor } from '../settings/services.service.js';
import type { DecideRecountDto, Phase, RequestRecountDto, SubmitRecountDto } from './recount.schemas.js';

interface ShiftInfo {
  id: string; outlet_id: string; cashier_user_id: string; drawer_id: string; status: 'OPEN' | 'CLOSED'; close_type: 'MANUAL' | 'AUTO';
  opened_at: Date; closed_at: Date | null; opening_review: string; closing_review: string; opening_diff: string | null; closing_diff: string | null;
}
interface RecountRow {
  id: string; outlet_id: string; shift_id: string; phase: Phase; cashier_user_id: string; drawer_account_id: string; status: string;
  variance: string | null; counted_at: Date | null; drawer_name: string;
}

/** Tindak lanjut Owner atas selisih laci: jejak sejak hitungan terakhir, dan permintaan hitung ulang kepada kasir. */
@Injectable()
export class RecountService {
  constructor(@Inject(DatabaseService) private readonly db: DatabaseService) {}

  private async shiftOf(db: Queryable, businessId: string, shiftId: string, lock = false): Promise<ShiftInfo> {
    assertUuid(shiftId, 'Shift');
    const { rows } = await db.query<ShiftInfo>(
      `SELECT s.id, s.outlet_id, s.cashier_user_id, s.cash_drawer_account_id drawer_id, s.status, s.close_type, s.opened_at, s.closed_at,
              s.opening_review_status opening_review, s.owner_review_status closing_review,
              (SELECT o.variance FROM shift_account_openings o WHERE o.shift_id = s.id AND o.operational_account_id = s.cash_drawer_account_id) opening_diff,
              (SELECT c.variance FROM shift_account_closings c WHERE c.shift_id = s.id AND c.operational_account_id = s.cash_drawer_account_id) closing_diff
         FROM shifts s WHERE s.id = $1 AND s.business_id = $2 ${lock ? 'FOR UPDATE OF s' : ''}`,
      [shiftId, businessId],
    );
    if (!rows[0]) throw appError(404, 'SHIFT_NOT_FOUND', 'Shift tidak ditemukan.');
    return rows[0];
  }

  /** Alasan hitung ulang tidak bisa diminta, atau null bila bisa. */
  private blocked(s: ShiftInfo, phase: Phase): { code: string; message: string } | null {
    if ((phase === 'OPENING' ? s.opening_review : s.closing_review) === 'RESOLVED') return { code: 'ALREADY_RESOLVED', message: 'Selisih ini sudah diselesaikan.' };
    if (phase === 'CLOSING' && s.status !== 'CLOSED') return { code: 'SHIFT_NOT_CLOSED', message: 'Shift ini belum ditutup.' };
    if (phase === 'CLOSING' && s.close_type === 'AUTO') return null; // laci belum pernah dihitung: justru perlu dihitung
    const diff = phase === 'OPENING' ? s.opening_diff : s.closing_diff;
    if (diff === null || Number(diff) === 0) return { code: 'NO_DRAWER_VARIANCE', message: 'Selisihnya bukan di laci. Untuk rekening, cek mutasi di aplikasi bank atau jalankan Pencocokan saldo.' };
    return null;
  }

  /** Bahan pemeriksaan Owner: kapan laci terakhir dihitung sebelum selisih ini, dan apa saja yang tercatat bergerak setelahnya. */
  async investigate(actor: Actor, shiftId: string, phase: Phase) {
    const s = await this.shiftOf(this.db, actor.businessId, shiftId);
    const at = phase === 'OPENING' ? s.opened_at : (s.closed_at ?? new Date());
    const last = (await this.db.query<{ counted_at: Date; actual_balance: string; kind: string; counter: string }>(
      `SELECT x.counted_at, x.actual_balance, x.kind, x.counter FROM (${COUNTS_SQL}) x WHERE x.account_id = $1 AND x.applied_at < $2 ORDER BY x.applied_at DESC LIMIT 1`,
      [s.drawer_id, at],
    )).rows[0];
    // Satu baris per jurnal (pokok dan fee digabung). Jurnal selisih adalah akibat dari hitungan, bukan pergerakan uang, jadi tidak ditampilkan.
    const { rows: moves } = await this.db.query<{ occurred_at: Date; description: string; delta: string; actor: string | null; total: string; net: string }>(
      `SELECT m.*, count(*) OVER () total, sum(m.delta) OVER () net FROM (
         SELECT min(l.occurred_at) occurred_at, j.description, sum(CASE l.side WHEN 'DEBIT' THEN l.amount ELSE -l.amount END) delta, u.full_name actor
           FROM ledger_entries l JOIN journal_entries j ON j.id = l.journal_entry_id LEFT JOIN users u ON u.id = j.created_by_user_id
          WHERE l.operational_account_id = $1 AND l.occurred_at < $2 AND ($3::timestamptz IS NULL OR l.occurred_at > $3)
            AND j.source_type::text NOT IN ('SHIFT_VARIANCE', 'SHIFT_OPENING_VARIANCE', 'CASH_RECONCILIATION', 'DRAWER_RECOUNT')
          GROUP BY j.id, j.description, u.full_name) m
        ORDER BY m.occurred_at DESC LIMIT 5`,
      [s.drawer_id, at, last?.counted_at ?? null],
    );
    const { rows: rc } = await this.db.query<{
      id: string; status: string; message: string | null; requested_at: Date; expected_balance: string | null; actual_balance: string | null; variance: string | null; cashier_note: string | null; counted_at: Date | null;
    }>(
      `SELECT id, status, message, requested_at, expected_balance, actual_balance, variance, cashier_note, counted_at
         FROM drawer_recounts WHERE shift_id = $1 AND phase = $2 ORDER BY requested_at DESC LIMIT 1`,
      [s.id, phase],
    );
    // Rekening yang selisih (dan lacinya), penjelasan kasir per rekening, koreksi dari hitung ulang yang sudah dipakai, dan riwayat kejadiannya.
    const lines = (await this.db.query<{ name: string; is_drawer: boolean; expected_balance: string; actual_balance: string; variance: string; note: string | null }>(
      `SELECT a.name, a.id = $2 is_drawer, c.expected_balance, c.actual_balance, c.variance, c.note
         FROM ${phase === 'OPENING' ? 'shift_account_openings' : 'shift_account_closings'} c JOIN operational_accounts a ON a.id = c.operational_account_id
        WHERE c.shift_id = $1 AND c.variance <> 0 ORDER BY a.id = $2 DESC, a.name`,
      [s.id, s.drawer_id],
    )).rows;
    const applied = (await this.db.query<{ total: string }>(
      `SELECT COALESCE(sum(variance), 0) total FROM drawer_recounts WHERE shift_id = $1 AND phase = $2 AND status = 'APPLIED'`, [s.id, phase],
    )).rows[0];
    const history = (await this.db.query<{ event_type: string; occurred_at: Date; actor: string | null; note: string | null; amount: string }>(
      `SELECT e.event_type, e.occurred_at, u.full_name actor, e.note, e.amount FROM variance_events e LEFT JOIN users u ON u.id = e.actor_user_id
        WHERE e.business_id = $1 AND e.shift_id = $2 AND e.source::text = $3 ORDER BY e.occurred_at, e.created_at`,
      [actor.businessId, s.id, phase === 'OPENING' ? 'SHIFT_OPENING' : 'SHIFT'],
    )).rows;
    const r = rc[0];
    const active = !!r && ['REQUESTED', 'PENDING_REVIEW'].includes(r.status);
    const block = active ? null : this.blocked(s, phase);
    return {
      lastCount: last ? { at: last.counted_at, amount: Number(last.actual_balance), kind: last.kind, by: last.counter } : null,
      movements: { total: Number(moves[0]?.total ?? 0), net: Number(moves[0]?.net ?? 0), recent: moves.map((m) => ({ at: m.occurred_at, description: m.description, amount: Number(m.delta), by: m.actor })) },
      recount: r ? {
        id: r.id, status: r.status, message: r.message, requestedAt: r.requested_at, cashierNote: r.cashier_note, countedAt: r.counted_at,
        expected: r.expected_balance === null ? null : Number(r.expected_balance), actual: r.actual_balance === null ? null : Number(r.actual_balance), variance: r.variance === null ? null : Number(r.variance),
        /** Laci sudah dihitung lagi setelah hasil ini, jadi hasilnya tidak boleh dibukukan. */
        stale: r.status === 'PENDING_REVIEW' && (await countedSince(this.db, [s.drawer_id], r.counted_at!)).length > 0,
      } : null,
      lines: lines.map((l) => ({ name: l.name, isDrawer: l.is_drawer, expected: Number(l.expected_balance), actual: Number(l.actual_balance), variance: Number(l.variance), note: l.note })),
      adjusted: Number(applied.total),
      history: history.map((h) => ({ eventType: h.event_type, occurredAt: h.occurred_at, actorName: h.actor, note: h.note, amount: Number(h.amount) })),
      canRequest: !active && !block,
      blockedReason: block?.message ?? null,
    };
  }

  async request(actor: Actor, shiftId: string, dto: RequestRecountDto) {
    await this.db.transaction(async (tx) => {
      const s = await this.shiftOf(tx, actor.businessId, shiftId, true);
      const block = this.blocked(s, dto.phase);
      if (block) throw appError(409, block.code, block.message);
      try {
        const { rows } = await tx.query<{ id: string }>(
          `INSERT INTO drawer_recounts (business_id, outlet_id, shift_id, phase, cashier_user_id, drawer_account_id, message, requested_by_user_id)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id`,
          [actor.businessId, s.outlet_id, s.id, dto.phase, s.cashier_user_id, s.drawer_id, dto.message || null, actor.userId],
        );
        await this.log(tx, actor, { id: rows[0].id, outlet_id: s.outlet_id, shift_id: s.id, phase: dto.phase, cashier_user_id: s.cashier_user_id }, 'RECOUNT_REQUESTED', 0, dto.message);
      } catch (e) {
        if (isUniqueViolation(e)) throw appError(409, 'RECOUNT_ACTIVE', 'Laci kasir ini masih punya permintaan hitung ulang yang belum selesai.');
        throw e;
      }
    });
    return this.investigate(actor, shiftId, dto.phase);
  }

  private async lockRecount(tx: Queryable, id: string, by: { businessId: string; cashierUserId?: string }): Promise<RecountRow> {
    assertUuid(id, 'Hitung ulang');
    const { rows } = await tx.query<RecountRow>(
      `SELECT d.id, d.outlet_id, d.shift_id, d.phase, d.cashier_user_id, d.drawer_account_id, d.status, d.variance, d.counted_at, a.name drawer_name
         FROM drawer_recounts d JOIN operational_accounts a ON a.id = d.drawer_account_id
        WHERE d.id = $1 AND d.business_id = $2 AND ($3::uuid IS NULL OR d.cashier_user_id = $3) FOR UPDATE OF d`,
      [id, by.businessId, by.cashierUserId ?? null],
    );
    if (!rows[0]) throw appError(404, 'NOT_FOUND', 'Permintaan hitung ulang tidak ditemukan.');
    return rows[0];
  }

  private async log(
    tx: Queryable, actor: Actor, r: Pick<RecountRow, 'id' | 'outlet_id' | 'shift_id' | 'phase' | 'cashier_user_id'>,
    eventType: 'RECOUNT_REQUESTED' | 'RECOUNT_CANCELLED' | 'RECOUNT_MATCHED' | 'RECOUNT_DIFFERENT' | 'RECOUNT_APPLIED' | 'RECOUNT_DISMISSED',
    amount: number, note?: string | null, journalId?: string | null,
  ) {
    await recordVarianceEvent(tx, { businessId: actor.businessId, outletId: r.outlet_id, shiftId: r.shift_id, phase: r.phase, eventType, cashierUserId: r.cashier_user_id, actorUserId: actor.userId, amount, note, journalId });
    await writeAudit(tx, { ...actor, actorUserId: actor.userId, action: `drawer.${eventType.toLowerCase()}`, entityType: 'drawer_recount', entityId: r.id, newValues: { shiftId: r.shift_id, phase: r.phase, amount, note: note || null } });
  }

  async cancel(actor: Actor, id: string) {
    const r = await this.db.transaction(async (tx) => {
      const row = await this.lockRecount(tx, id, actor);
      if (row.status !== 'REQUESTED') throw appError(409, 'NOT_CANCELLABLE', 'Kasir sudah mengirim hasilnya, jadi permintaan ini tidak bisa dibatalkan.');
      await tx.query(`UPDATE drawer_recounts SET status = 'CANCELLED', decided_by_user_id = $2, decided_at = now() WHERE id = $1`, [id, actor.userId]);
      await this.log(tx, actor, row, 'RECOUNT_CANCELLED', 0);
      return row;
    });
    return this.investigate(actor, r.shift_id, r.phase);
  }

  /** Owner memakai hasil hitung ulang (saldo laci disesuaikan) atau tidak memakainya. */
  async decide(actor: Actor, id: string, dto: DecideRecountDto) {
    const r = await this.db.transaction(async (tx) => {
      const row = await this.lockRecount(tx, id, actor);
      if (row.status !== 'PENDING_REVIEW') throw appError(409, 'NOT_PENDING', 'Hitung ulang ini tidak sedang menunggu keputusan.');
      const variance = Number(row.variance);
      let journalId: string | null = null;
      if (dto.apply) {
        await tx.query(`SELECT 1 FROM operational_accounts WHERE id = $1 FOR UPDATE`, [row.drawer_account_id]);
        if ((await countedSince(tx, [row.drawer_account_id], row.counted_at!)).length > 0) {
          throw appError(409, 'COUNT_STALE', 'Laci sudah dihitung lagi setelah hasil ini, jadi saldonya sudah mengikuti hitungan yang lebih baru. Pilih tidak memakai hasil ini.');
        }
        journalId = await bookVariance(tx, actor, {
          outletId: row.outlet_id, source: 'DRAWER_RECOUNT', sourceId: row.id, label: 'hitung ulang laci',
          lines: [{ accountId: row.drawer_account_id, name: row.drawer_name, variance }],
        });
      }
      await tx.query(
        `UPDATE drawer_recounts SET status = $2, decided_by_user_id = $3, decided_at = clock_timestamp(), decision_note = $4, adjustment_journal_id = $5 WHERE id = $1`,
        [id, dto.apply ? 'APPLIED' : 'DISMISSED', actor.userId, dto.note || null, journalId],
      );
      await this.log(tx, actor, row, dto.apply ? 'RECOUNT_APPLIED' : 'RECOUNT_DISMISSED', variance, dto.note, journalId);
      return row;
    });
    return this.investigate(actor, r.shift_id, r.phase);
  }

  // ── Sisi kasir ─────────────────────────────────────────────────────────

  /** Permintaan yang menunggu kasir ini. Tanpa saldo sistem, supaya hitungannya tidak menyalin angka. */
  async mine(actor: Actor) {
    const { rows } = await this.db.query<{ id: string; message: string | null; requested_at: Date }>(
      `SELECT id, message, requested_at FROM drawer_recounts WHERE cashier_user_id = $1 AND business_id = $2 AND status = 'REQUESTED'`, [actor.userId, actor.businessId],
    );
    return { request: rows[0] ? { id: rows[0].id, message: rows[0].message, requestedAt: rows[0].requested_at } : null };
  }

  async submit(actor: Actor, id: string, dto: SubmitRecountDto) {
    await this.db.transaction(async (tx) => {
      const row = await this.lockRecount(tx, id, { businessId: actor.businessId, cashierUserId: actor.userId });
      if (row.status !== 'REQUESTED') throw appError(409, 'NOT_REQUESTED', 'Permintaan hitung ulang ini sudah dikirim atau dibatalkan.');
      const acc = await tx.query<{ current_balance: string }>(`SELECT current_balance FROM operational_accounts WHERE id = $1 FOR UPDATE`, [row.drawer_account_id]);
      const expected = Number(acc.rows[0].current_balance);
      const variance = dto.actualBalance - expected;
      await tx.query(
        `UPDATE drawer_recounts SET status = $2, expected_balance = $3, actual_balance = $4, variance = $5, cashier_note = $6, counted_at = clock_timestamp() WHERE id = $1`,
        [id, variance === 0 ? 'MATCHED' : 'PENDING_REVIEW', expected, dto.actualBalance, variance, dto.note || null],
      );
      await this.log(tx, actor, row, variance === 0 ? 'RECOUNT_MATCHED' : 'RECOUNT_DIFFERENT', variance, dto.note);
    });
    return { sent: true }; // selisihnya sengaja tidak diberitahukan ke kasir di sini
  }
}
