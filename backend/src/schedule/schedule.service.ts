import { Inject, Injectable } from '@nestjs/common';
import { appError, assertUuid, isUniqueViolation } from '../common/app-error.js';
import { writeAudit } from '../common/audit.js';
import { DatabaseService, type Queryable } from '../database/database.service.js';
import { APP_CONFIG, type AppConfig } from '../config/app-config.js';
import { fmtDateTimeShort } from '../owner/owner.dates.js';
import type { Actor } from '../settings/services.service.js';
import { EARLY_TOLERANCE_MINUTES } from './schedule.constants.js';
import { parsePhotoDataUrl } from '../common/photo.js';
import type { AdHocDto, CreateAssignmentsDto, CreateDayOffsDto, CreateTemplateDto, ScheduleRange, UpdateTemplateDto } from './schedule.schemas.js';

export type AssignmentStatus = 'PRESENT' | 'LATE' | 'ABSENT' | 'WAITING' | 'UPCOMING';

interface AssignmentRow {
  id: string; cashier_user_id: string; full_name: string; username: string; name: string; work_date: string; start_at: Date; end_at: Date;
  source: 'SCHEDULE' | 'AD_HOC'; note: string | null; checked_in_at: Date | null; late_minutes: number | null;
  shift_id: string | null; shift_status: 'OPEN' | 'CLOSED' | null; close_type: 'MANUAL' | 'AUTO' | null; now: Date;
}

const ASSIGNMENT_SELECT = `
  SELECT a.id, a.cashier_user_id, u.full_name, u.username, a.name, a.work_date::text work_date, a.start_at, a.end_at, a.source, a.note,
         at.checked_in_at, at.late_minutes, s.id shift_id, s.status shift_status, s.close_type, now() AS now
    FROM shift_assignments a
    JOIN users u ON u.id = a.cashier_user_id
    LEFT JOIN attendances at ON at.assignment_id = a.id
    LEFT JOIN shifts s ON s.assignment_id = a.id`;

const statusOf = (r: AssignmentRow): AssignmentStatus => {
  if (r.checked_in_at) return (r.late_minutes ?? 0) > 0 ? 'LATE' : 'PRESENT';
  if (r.now.getTime() > r.end_at.getTime()) return 'ABSENT';
  return r.now.getTime() >= r.start_at.getTime() - EARLY_TOLERANCE_MINUTES * 60_000 ? 'WAITING' : 'UPCOMING';
};

const present = (r: AssignmentRow) => ({
  id: r.id, cashierUserId: r.cashier_user_id, cashierName: r.full_name, username: r.username, name: r.name, workDate: r.work_date,
  startAt: r.start_at, endAt: r.end_at, source: r.source, note: r.note, status: statusOf(r),
  checkedInAt: r.checked_in_at, lateMinutes: r.late_minutes ?? 0, shiftId: r.shift_id, shiftStatus: r.shift_status, closeType: r.close_type,
});

interface DayOffRow { id: string; cashier_user_id: string; full_name: string; off_date: string; kind: 'LIBUR' | 'CUTI' | 'SAKIT' | 'IZIN'; note: string | null }
const dayOffOut = (r: DayOffRow) => ({ id: r.id, cashierUserId: r.cashier_user_id, cashierName: r.full_name, date: r.off_date, kind: r.kind, note: r.note });
const KIND_LABEL = { LIBUR: 'Libur', CUTI: 'Cuti', SAKIT: 'Sakit', IZIN: 'Izin' } as const;

const isExclusionViolation = (e: unknown) => typeof e === 'object' && e !== null && (e as { code?: string }).code === '23P01';

export type OpenWindow =
  | { allowed: true; assignment: { id: string; name: string; startAt: Date; endAt: Date; lateMinutes: number } }
  | { allowed: false; code: 'TOO_EARLY' | 'SCHEDULE_ENDED' | 'ASSIGNMENT_USED' | 'NOT_SCHEDULED'; message: string; next: { name: string; startAt: Date; endAt: Date; opensAt: Date } | null };

@Injectable()
export class ScheduleService {
  constructor(
    @Inject(DatabaseService) private readonly db: DatabaseService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  /** MVP: satu gerai. Template dan penugasan melekat pada gerai pertama yang aktif. */
  private async outletOf(db: Queryable, businessId: string): Promise<string> {
    const { rows } = await db.query<{ id: string }>(`SELECT id FROM outlets WHERE business_id = $1 AND is_active ORDER BY created_at LIMIT 1`, [businessId]);
    if (!rows[0]) throw appError(409, 'NO_OUTLET', 'Gerai belum disiapkan.');
    return rows[0].id;
  }

  // ── Template shift (Owner) ─────────────────────────────────────────────

  private templateOut = (r: { id: string; name: string; start_time: string; end_time: string; is_active: boolean }) => ({
    id: r.id, name: r.name, startTime: r.start_time, endTime: r.end_time, crossesMidnight: r.end_time <= r.start_time, isActive: r.is_active,
  });
  private static readonly TEMPLATE_COLS = `id, name, to_char(start_time, 'HH24:MI') start_time, to_char(end_time, 'HH24:MI') end_time, is_active`;

  async listTemplates(actor: Actor) {
    const { rows } = await this.db.query<{ id: string; name: string; start_time: string; end_time: string; is_active: boolean }>(
      `SELECT ${ScheduleService.TEMPLATE_COLS} FROM shift_templates WHERE business_id = $1 ORDER BY is_active DESC, start_time, name`,
      [actor.businessId],
    );
    return rows.map(this.templateOut);
  }

  async createTemplate(actor: Actor, dto: CreateTemplateDto) {
    return this.db.transaction(async (tx) => {
      const outletId = await this.outletOf(tx, actor.businessId);
      try {
        const { rows } = await tx.query<{ id: string; name: string; start_time: string; end_time: string; is_active: boolean }>(
          `INSERT INTO shift_templates (business_id, outlet_id, name, start_time, end_time, updated_at) VALUES ($1, $2, $3, $4::time, $5::time, now())
           RETURNING ${ScheduleService.TEMPLATE_COLS}`,
          [actor.businessId, outletId, dto.name, dto.startTime, dto.endTime],
        );
        await writeAudit(tx, { ...actor, actorUserId: actor.userId, action: 'shift_template.create', entityType: 'shift_template', entityId: rows[0].id, newValues: dto });
        return this.templateOut(rows[0]);
      } catch (e) {
        if (isUniqueViolation(e)) throw appError(409, 'DUPLICATE_NAME', 'Nama shift sudah dipakai.');
        throw e;
      }
    });
  }

  /** Mengubah template tidak mengubah penugasan yang sudah dibuat (jam disalin saat penugasan dibuat). */
  async updateTemplate(actor: Actor, id: string, dto: UpdateTemplateDto) {
    assertUuid(id, 'Shift');
    return this.db.transaction(async (tx) => {
      const cur = await tx.query<{ id: string; name: string; start_time: string; end_time: string; is_active: boolean }>(
        `SELECT ${ScheduleService.TEMPLATE_COLS} FROM shift_templates WHERE id = $1 AND business_id = $2 FOR UPDATE`, [id, actor.businessId],
      );
      if (!cur.rows[0]) throw appError(404, 'NOT_FOUND', 'Shift tidak ditemukan');
      const next = {
        name: dto.name ?? cur.rows[0].name, startTime: dto.startTime ?? cur.rows[0].start_time, endTime: dto.endTime ?? cur.rows[0].end_time,
        isActive: dto.isActive ?? cur.rows[0].is_active,
      };
      if (next.startTime === next.endTime) throw appError(400, 'VALIDATION_ERROR', 'Jam selesai tidak boleh sama dengan jam mulai');
      try {
        const { rows } = await tx.query<{ id: string; name: string; start_time: string; end_time: string; is_active: boolean }>(
          `UPDATE shift_templates SET name = $2, start_time = $3::time, end_time = $4::time, is_active = $5, updated_at = now() WHERE id = $1
           RETURNING ${ScheduleService.TEMPLATE_COLS}`,
          [id, next.name, next.startTime, next.endTime, next.isActive],
        );
        await writeAudit(tx, {
          ...actor, actorUserId: actor.userId, action: 'shift_template.update', entityType: 'shift_template', entityId: id,
          oldValues: this.templateOut(cur.rows[0]), newValues: next,
        });
        return this.templateOut(rows[0]);
      } catch (e) {
        if (isUniqueViolation(e)) throw appError(409, 'DUPLICATE_NAME', 'Nama shift sudah dipakai.');
        throw e;
      }
    });
  }

  // ── Penugasan (Owner) ──────────────────────────────────────────────────

  private async cashierOf(db: Queryable, actor: Actor, cashierUserId: string) {
    const { rows } = await db.query<{ id: string; full_name: string; outlet_id: string; account_status: string }>(
      `SELECT id, full_name, outlet_id, account_status FROM users WHERE id = $1 AND business_id = $2 AND role = 'CASHIER'`,
      [cashierUserId, actor.businessId],
    );
    if (!rows[0]) throw appError(404, 'NOT_FOUND', 'Kasir tidak ditemukan');
    if (rows[0].account_status !== 'ACTIVE') throw appError(409, 'CASHIER_INACTIVE', `${rows[0].full_name} tidak aktif, tidak bisa dijadwalkan.`);
    return rows[0];
  }

  async schedule(actor: Actor, range: ScheduleRange) {
    const { rows } = await this.db.query<AssignmentRow>(
      `${ASSIGNMENT_SELECT}
        WHERE a.business_id = $1 AND a.cancelled_at IS NULL AND a.work_date BETWEEN $2::date AND $3::date AND ($4::uuid IS NULL OR a.cashier_user_id = $4)
        ORDER BY a.start_at, u.full_name, a.id`,
      [actor.businessId, range.from, range.to, range.cashierUserId ?? null],
    );
    return { assignments: rows.map(present) };
  }

  /** Penugasan satu kasir pada satu atau beberapa tanggal (semuanya berhasil atau semuanya batal). */
  async createAssignments(actor: Actor, dto: CreateAssignmentsDto) {
    return this.db.transaction(async (tx) => {
      const cashier = await this.cashierOf(tx, actor, dto.cashierUserId);
      const tpl = await tx.query<{ id: string; is_active: boolean; outlet_id: string }>(
        `SELECT id, is_active, outlet_id FROM shift_templates WHERE id = $1 AND business_id = $2`, [dto.templateId, actor.businessId],
      );
      if (!tpl.rows[0]) throw appError(404, 'NOT_FOUND', 'Shift tidak ditemukan');
      if (!tpl.rows[0].is_active) throw appError(409, 'TEMPLATE_INACTIVE', 'Shift ini sudah dinonaktifkan.');
      const dates = [...new Set(dto.dates)];
      // Kunci kasir agar tidak berpacu dengan penandaan libur pada tanggal yang sama.
      await tx.query(`SELECT 1 FROM users WHERE id = $1 FOR UPDATE`, [dto.cashierUserId]);
      const off = await tx.query<{ off_date: string; kind: DayOffRow['kind'] }>(
        `SELECT off_date::text off_date, kind FROM day_offs WHERE cashier_user_id = $1 AND off_date = ANY($2::date[]) ORDER BY off_date LIMIT 1`,
        [dto.cashierUserId, dates],
      );
      if (off.rows[0]) {
        throw appError(409, 'DAY_OFF', `${cashier.full_name} ${KIND_LABEL[off.rows[0].kind]} pada tanggal ${off.rows[0].off_date}. Hapus liburnya dulu bila ingin menjadwalkan shift.`);
      }
      try {
        const { rows } = await tx.query<{ id: string; work_date: string; start_at: Date; past: boolean }>(
          `INSERT INTO shift_assignments (business_id, outlet_id, cashier_user_id, template_id, name, work_date, start_at, end_at, source, created_by_user_id)
           SELECT $1, t.outlet_id, $2, t.id, t.name, d, ((d + t.start_time) AT TIME ZONE o.timezone),
                  ((d + t.start_time) AT TIME ZONE o.timezone)
                    + CASE WHEN t.end_time > t.start_time THEN t.end_time - t.start_time ELSE t.end_time - t.start_time + interval '24 hours' END,
                  'SCHEDULE', $3
             FROM shift_templates t JOIN outlets o ON o.id = t.outlet_id, unnest($4::date[]) AS d
            WHERE t.id = $5
            RETURNING id, work_date::text work_date, start_at, (end_at <= now()) AS past`,
          [actor.businessId, dto.cashierUserId, actor.userId, dates, dto.templateId],
        );
        const past = rows.find((r) => r.past);
        if (past) throw appError(409, 'ASSIGNMENT_PAST', `Tanggal ${past.work_date} sudah lewat. Jadwal hanya bisa dibuat untuk shift yang belum selesai.`);
        await writeAudit(tx, {
          ...actor, actorUserId: actor.userId, action: 'schedule.assign', entityType: 'shift_assignment', entityId: rows[0].id,
          newValues: { cashierUserId: dto.cashierUserId, cashierName: cashier.full_name, templateId: dto.templateId, dates },
        });
        return { created: rows.length, assignmentIds: rows.map((r) => r.id) };
      } catch (e) {
        if (isExclusionViolation(e)) throw appError(409, 'SCHEDULE_OVERLAP', `${cashier.full_name} sudah punya jadwal yang waktunya bertumpuk dengan salah satu tanggal itu.`);
        if (isUniqueViolation(e)) throw appError(409, 'DUPLICATE_ASSIGNMENT', `${cashier.full_name} sudah dijadwalkan di shift itu pada salah satu tanggal tersebut.`);
        throw e;
      }
    });
  }

  /** Izin dadakan: jendela kerja mulai sekarang. Sama seperti jadwal biasa, kasir tetap absen lewat "Absen & Buka Shift". */
  async createAdHoc(actor: Actor, dto: AdHocDto) {
    return this.db.transaction(async (tx) => {
      const cashier = await this.cashierOf(tx, actor, dto.cashierUserId);
      const offToday = await tx.query<{ kind: DayOffRow['kind'] }>(
        `SELECT d.kind FROM day_offs d JOIN outlets o ON o.id = d.outlet_id WHERE d.cashier_user_id = $1 AND d.off_date = (now() AT TIME ZONE o.timezone)::date`,
        [dto.cashierUserId],
      );
      try {
        const { rows } = await tx.query<{ id: string; start_at: Date; end_at: Date }>(
          `INSERT INTO shift_assignments (business_id, outlet_id, cashier_user_id, name, work_date, start_at, end_at, source, note, created_by_user_id)
           SELECT $1, $2, $3, 'Izin dadakan', (now() AT TIME ZONE o.timezone)::date, now(), now() + make_interval(mins => $4::int), 'AD_HOC', $5, $6
             FROM outlets o WHERE o.id = $2
           RETURNING id, start_at, end_at`,
          [actor.businessId, cashier.outlet_id, dto.cashierUserId, dto.durationMinutes, dto.note, actor.userId],
        );
        await writeAudit(tx, {
          ...actor, actorUserId: actor.userId, action: 'schedule.ad_hoc', entityType: 'shift_assignment', entityId: rows[0].id,
          newValues: { cashierUserId: dto.cashierUserId, cashierName: cashier.full_name, durationMinutes: dto.durationMinutes, note: dto.note, ...(offToday.rows[0] ? { overridesDayOff: offToday.rows[0].kind } : {}) },
        });
        return { id: rows[0].id, startAt: rows[0].start_at, endAt: rows[0].end_at };
      } catch (e) {
        if (isExclusionViolation(e)) {
          throw appError(409, 'SCHEDULE_OVERLAP', `${cashier.full_name} sudah punya jadwal yang berjalan atau segera mulai dalam rentang itu. Perpendek durasinya, atau minta kasir absen sesuai jadwalnya.`);
        }
        throw e;
      }
    });
  }

  /** Membatalkan penugasan yang belum dipakai dan belum lewat. Yang sudah ada absennya tidak bisa dibatalkan. */
  async cancelAssignment(actor: Actor, id: string) {
    assertUuid(id, 'Penugasan');
    return this.db.transaction(async (tx) => {
      const { rows } = await tx.query<{ id: string; cancelled_at: Date | null; used: boolean; past: boolean; name: string; cashier_user_id: string }>(
        `SELECT a.id, a.cancelled_at, a.name, a.cashier_user_id, (end_at <= now()) past,
                (EXISTS (SELECT 1 FROM attendances t WHERE t.assignment_id = a.id) OR EXISTS (SELECT 1 FROM shifts s WHERE s.assignment_id = a.id)) used
           FROM shift_assignments a WHERE a.id = $1 AND a.business_id = $2 FOR UPDATE`,
        [id, actor.businessId],
      );
      const a = rows[0];
      if (!a) throw appError(404, 'NOT_FOUND', 'Penugasan tidak ditemukan');
      if (a.cancelled_at) throw appError(409, 'ALREADY_CANCELLED', 'Penugasan ini sudah dibatalkan.');
      if (a.used) throw appError(409, 'ASSIGNMENT_USED', 'Kasir sudah absen/membuka shift pada penugasan ini, tidak bisa dibatalkan.');
      if (a.past) throw appError(409, 'ASSIGNMENT_PAST', 'Jadwal yang sudah lewat tidak bisa diubah.');
      await tx.query(`UPDATE shift_assignments SET cancelled_at = now(), cancelled_by_user_id = $2 WHERE id = $1`, [id, actor.userId]);
      await writeAudit(tx, { ...actor, actorUserId: actor.userId, action: 'schedule.cancel', entityType: 'shift_assignment', entityId: id, oldValues: { name: a.name, cashierUserId: a.cashier_user_id } });
      return { id };
    });
  }

  // ── Hari libur (Owner) ─────────────────────────────────────────────────

  private async dayOffsIn(db: Queryable, businessId: string, from: string, to: string, cashierUserId: string | null) {
    const { rows } = await db.query<DayOffRow>(
      `SELECT d.id, d.cashier_user_id, u.full_name, d.off_date::text off_date, d.kind, d.note
         FROM day_offs d JOIN users u ON u.id = d.cashier_user_id
        WHERE d.business_id = $1 AND d.off_date BETWEEN $2::date AND $3::date AND ($4::uuid IS NULL OR d.cashier_user_id = $4)
        ORDER BY d.off_date, u.full_name`,
      [businessId, from, to, cashierUserId],
    );
    return rows.map(dayOffOut);
  }

  async listDayOffs(actor: Actor, range: ScheduleRange) {
    return { dayOffs: await this.dayOffsIn(this.db, actor.businessId, range.from, range.to, range.cashierUserId ?? null) };
  }

  /** Menandai libur satu kasir pada beberapa tanggal (atomik). Tanggal lewat atau yang sudah punya penugasan aktif ditolak. */
  async createDayOffs(actor: Actor, dto: CreateDayOffsDto) {
    return this.db.transaction(async (tx) => {
      const cashier = await this.cashierOf(tx, actor, dto.cashierUserId);
      await tx.query(`SELECT 1 FROM users WHERE id = $1 FOR UPDATE`, [dto.cashierUserId]);
      const dates = [...new Set(dto.dates)].sort();
      const past = await tx.query<{ d: string }>(
        `SELECT d::text d FROM unnest($1::date[]) d, outlets o WHERE o.id = $2 AND d < (now() AT TIME ZONE o.timezone)::date ORDER BY d LIMIT 1`,
        [dates, cashier.outlet_id],
      );
      if (past.rows[0]) throw appError(409, 'DAY_OFF_PAST', `Tanggal ${past.rows[0].d} sudah lewat. Libur hanya bisa dibuat untuk hari ini atau berikutnya.`);
      const clash = await tx.query<{ work_date: string; name: string }>(
        `SELECT work_date::text work_date, name FROM shift_assignments
          WHERE cashier_user_id = $1 AND cancelled_at IS NULL AND work_date = ANY($2::date[]) ORDER BY work_date, start_at LIMIT 1`,
        [dto.cashierUserId, dates],
      );
      if (clash.rows[0]) {
        throw appError(409, 'DAY_OFF_HAS_SHIFT', `Tanggal ${clash.rows[0].work_date} sudah ada jadwal ${clash.rows[0].name} untuk ${cashier.full_name}. Batalkan jadwal itu dulu.`);
      }
      try {
        const { rows } = await tx.query<{ id: string }>(
          `INSERT INTO day_offs (business_id, outlet_id, cashier_user_id, off_date, kind, note, created_by_user_id)
           SELECT $1, $2, $3, d, $4::"DayOffKind", $5, $6 FROM unnest($7::date[]) d RETURNING id`,
          [actor.businessId, cashier.outlet_id, dto.cashierUserId, dto.kind, dto.note || null, actor.userId, dates],
        );
        await writeAudit(tx, {
          ...actor, actorUserId: actor.userId, action: 'day_off.create', entityType: 'day_off', entityId: rows[0].id,
          newValues: { cashierUserId: dto.cashierUserId, cashierName: cashier.full_name, dates, kind: dto.kind, note: dto.note ?? null },
        });
        return { created: rows.length, ids: rows.map((r) => r.id) };
      } catch (e) {
        if (isUniqueViolation(e)) throw appError(409, 'DUPLICATE_DAY_OFF', `${cashier.full_name} sudah punya libur pada salah satu tanggal itu.`);
        throw e;
      }
    });
  }

  async deleteDayOff(actor: Actor, id: string) {
    assertUuid(id, 'Libur');
    return this.db.transaction(async (tx) => {
      const { rows } = await tx.query<{ id: string; cashier_user_id: string; off_date: string; kind: string; note: string | null; past: boolean }>(
        `SELECT d.id, d.cashier_user_id, d.off_date::text off_date, d.kind, d.note, (d.off_date < (now() AT TIME ZONE o.timezone)::date) past
           FROM day_offs d JOIN outlets o ON o.id = d.outlet_id WHERE d.id = $1 AND d.business_id = $2 FOR UPDATE OF d`,
        [id, actor.businessId],
      );
      const d = rows[0];
      if (!d) throw appError(404, 'NOT_FOUND', 'Libur tidak ditemukan');
      if (d.past) throw appError(409, 'DAY_OFF_PAST', 'Libur yang sudah lewat tidak bisa dihapus.');
      await tx.query(`DELETE FROM day_offs WHERE id = $1`, [id]);
      await writeAudit(tx, {
        ...actor, actorUserId: actor.userId, action: 'day_off.delete', entityType: 'day_off', entityId: id,
        oldValues: { cashierUserId: d.cashier_user_id, date: d.off_date, kind: d.kind, note: d.note },
      });
      return { id };
    });
  }

  // ── Foto profil kasir (Owner) ──────────────────────────────────────────

  private async photoTarget(db: Queryable, actor: Actor, id: string) {
    assertUuid(id, 'Kasir');
    const { rows } = await db.query<{ id: string; full_name: string }>(
      `SELECT id, full_name FROM users WHERE id = $1 AND business_id = $2 AND role = 'CASHIER'`, [id, actor.businessId],
    );
    if (!rows[0]) throw appError(404, 'NOT_FOUND', 'Kasir tidak ditemukan');
    return rows[0];
  }

  /** 10 shift terakhir satu kasir untuk halaman detail kasir (hanya baca). */
  async cashierShifts(actor: Actor, id: string) {
    await this.photoTarget(this.db, actor, id);
    const { rows } = await this.db.query<{
      id: string; opened_at: Date; closed_at: Date | null; status: 'OPEN' | 'CLOSED'; close_type: 'MANUAL' | 'AUTO';
      has_variance: boolean; review: 'NOT_REVIEWED' | 'REVIEWED' | 'RESOLVED'; variance: string | null; opening_cash: string;
    }>(
      `SELECT s.id, s.opened_at, s.closed_at, s.status, s.close_type, s.has_variance, s.owner_review_status review, s.opening_cash::text,
              (SELECT sum(c.variance)::text FROM shift_account_closings c WHERE c.shift_id = s.id) variance
         FROM shifts s WHERE s.cashier_user_id = $1 AND s.business_id = $2
        ORDER BY s.opened_at DESC LIMIT 10`,
      [id, actor.businessId],
    );
    return {
      shifts: rows.map((r) => ({
        id: r.id, openedAt: r.opened_at, closedAt: r.closed_at, status: r.status, closeType: r.close_type,
        hasVariance: r.has_variance, reviewStatus: r.review, openingCash: Number(r.opening_cash), variance: r.variance === null ? null : Number(r.variance),
      })),
    };
  }

  /** Menyimpan foto (data URL base64). Jenis dan ukuran dibaca dari byte gambar, bukan dari yang diklaim klien. */
  async setCashierPhoto(actor: Actor, id: string, dataUrl: string) {
    const { buf, mime, width, height } = parsePhotoDataUrl(dataUrl);
    return this.db.transaction(async (tx) => {
      const c = await this.photoTarget(tx, actor, id);
      await tx.query(
        `INSERT INTO user_photos (user_id, content_type, data, updated_by_user_id) VALUES ($1, $2, $3, $4)
         ON CONFLICT (user_id) DO UPDATE SET content_type = EXCLUDED.content_type, data = EXCLUDED.data, updated_at = now(), updated_by_user_id = EXCLUDED.updated_by_user_id`,
        [id, mime, buf, actor.userId],
      );
      await writeAudit(tx, {
        ...actor, actorUserId: actor.userId, action: 'cashier.photo_set', entityType: 'user', entityId: id,
        newValues: { cashierName: c.full_name, bytes: buf.length, width, height, mime },
      });
      return { id };
    });
  }

  async deleteCashierPhoto(actor: Actor, id: string) {
    return this.db.transaction(async (tx) => {
      const c = await this.photoTarget(tx, actor, id);
      const del = await tx.query(`DELETE FROM user_photos WHERE user_id = $1`, [id]);
      if (del.rowCount) {
        await writeAudit(tx, { ...actor, actorUserId: actor.userId, action: 'cashier.photo_delete', entityType: 'user', entityId: id, oldValues: { cashierName: c.full_name } });
      }
      return { id };
    });
  }

  /** Ringkasan per kasir untuk tab Data Kasir: jadwal berikutnya, status hari ini, shift terakhir, selisih belum ditinjau, jumlah transaksi. */
  async cashiersOverview(actor: Actor) {
    const outletId = await this.outletOf(this.db, actor.businessId);
    const today = (await this.db.query<{ d: string }>(`SELECT (now() AT TIME ZONE timezone)::date::text d FROM outlets WHERE id = $1`, [outletId])).rows[0].d;
    const [cashiers, todays, offs] = await Promise.all([
      this.db.query<{
        id: string; username: string; full_name: string; phone: string | null; account_status: 'ACTIVE' | 'INACTIVE' | 'LOCKED'; created_at: Date;
        next_name: string | null; next_start: Date | null; next_end: Date | null;
        last_opened: Date | null; last_closed: Date | null; last_status: 'OPEN' | 'CLOSED' | null; last_close_type: 'MANUAL' | 'AUTO' | null;
        pending_review: number; tx_count: number; reset_requested_at: Date | null; photo_type: string | null; photo_data: Buffer | null;
      }>(
        `SELECT u.id, u.username, u.full_name, u.phone, u.account_status, u.created_at,
                nx.name next_name, nx.start_at next_start, nx.end_at next_end,
                ls.opened_at last_opened, ls.closed_at last_closed, ls.status last_status, ls.close_type last_close_type,
                (SELECT count(*)::int FROM shifts s WHERE s.cashier_user_id = u.id AND s.status = 'CLOSED'
                    AND (s.has_variance OR s.close_type = 'AUTO') AND s.owner_review_status <> 'RESOLVED') pending_review,
                (SELECT count(*)::int FROM transactions t WHERE t.cashier_user_id = u.id AND t.status = 'POSTED') tx_count,
                (SELECT r.requested_at FROM password_reset_requests r WHERE r.user_id = u.id AND r.resolved_at IS NULL) reset_requested_at,
                ph.content_type photo_type, ph.data photo_data
           FROM users u
           LEFT JOIN user_photos ph ON ph.user_id = u.id
           LEFT JOIN LATERAL (SELECT a.name, a.start_at, a.end_at FROM shift_assignments a
                               WHERE a.cashier_user_id = u.id AND a.cancelled_at IS NULL AND a.end_at > now() ORDER BY a.start_at LIMIT 1) nx ON true
           LEFT JOIN LATERAL (SELECT s.opened_at, s.closed_at, s.status, s.close_type FROM shifts s
                               WHERE s.cashier_user_id = u.id ORDER BY s.opened_at DESC LIMIT 1) ls ON true
          WHERE u.business_id = $1 AND u.role = 'CASHIER'
          ORDER BY (u.account_status = 'ACTIVE') DESC, u.full_name`,
        [actor.businessId],
      ),
      this.db.query<AssignmentRow>(`${ASSIGNMENT_SELECT} WHERE a.business_id = $1 AND a.cancelled_at IS NULL AND a.work_date = $2::date`, [actor.businessId, today]),
      this.db.query<{ cashier_user_id: string; kind: DayOffRow['kind'] }>(`SELECT cashier_user_id, kind FROM day_offs WHERE business_id = $1 AND off_date = $2::date`, [actor.businessId, today]),
    ]);
    const rank: Record<AssignmentStatus, number> = { LATE: 5, PRESENT: 5, WAITING: 4, UPCOMING: 3, ABSENT: 2 };
    const todayBy = new Map<string, AssignmentStatus>();
    for (const r of todays.rows) {
      const st = statusOf(r); const cur = todayBy.get(r.cashier_user_id);
      if (!cur || rank[st] > rank[cur]) todayBy.set(r.cashier_user_id, st);
    }
    const offBy = new Map(offs.rows.map((o) => [o.cashier_user_id, o.kind]));
    return {
      today,
      cashiers: cashiers.rows.map((c) => {
        const st = todayBy.get(c.id);
        const off = offBy.get(c.id);
        return {
          id: c.id, username: c.username, fullName: c.full_name, phone: c.phone, accountStatus: c.account_status, joinedAt: c.created_at,
          next: c.next_name ? { name: c.next_name, startAt: c.next_start, endAt: c.next_end } : null,
          todayStatus: st ?? (off ? 'DAY_OFF' : 'NO_SCHEDULE'), todayDayOff: off ?? null,
          lastShift: c.last_opened ? { openedAt: c.last_opened, closedAt: c.last_closed, status: c.last_status, closeType: c.last_close_type } : null,
          pendingReview: c.pending_review, transactionCount: c.tx_count, resetRequestedAt: c.reset_requested_at,
          photo: c.photo_data && c.photo_type ? `data:${c.photo_type};base64,${c.photo_data.toString('base64')}` : null,
        };
      }),
    };
  }

  /** Rekap absensi per kasir dan per penugasan pada rentang tanggal. Penugasan yang belum berakhir tidak dihitung "tidak hadir". */
  async attendance(actor: Actor, range: ScheduleRange) {
    const { assignments } = await this.schedule(actor, range);
    const byCashier = new Map<string, { cashierUserId: string; cashierName: string; scheduled: number; present: number; late: number; absent: number; totalLateMinutes: number }>();
    for (const a of assignments) {
      const s = byCashier.get(a.cashierUserId) ?? { cashierUserId: a.cashierUserId, cashierName: a.cashierName, scheduled: 0, present: 0, late: 0, absent: 0, totalLateMinutes: 0 };
      if (a.status === 'PRESENT' || a.status === 'LATE' || a.status === 'ABSENT') {
        s.scheduled += 1;
        if (a.status === 'PRESENT') s.present += 1;
        if (a.status === 'LATE') { s.late += 1; s.totalLateMinutes += a.lateMinutes; }
        if (a.status === 'ABSENT') s.absent += 1;
      }
      byCashier.set(a.cashierUserId, s);
    }
    const dayOffs = await this.dayOffsIn(this.db, actor.businessId, range.from, range.to, range.cashierUserId ?? null);
    return { items: assignments, dayOffs, summary: [...byCashier.values()].sort((x, y) => x.cashierName.localeCompare(y.cashierName)) };
  }

  // ── Sisi kasir ─────────────────────────────────────────────────────────

  /**
   * Menentukan apakah kasir boleh absen + buka shift sekarang: harus ada penugasan aktif yang belum dipakai,
   * dari EARLY_TOLERANCE_MINUTES sebelum jam mulai sampai jam selesai. Bila belum/tidak boleh, kembalikan alasan dan jadwal berikutnya.
   * `lock` mengunci baris penugasan yang dipilih saat dipakai membuka shift.
   */
  async resolveWindow(db: Queryable, userId: string, lock = false): Promise<OpenWindow> {
    const window = await this.resolveScheduledWindow(db, userId, lock);
    if (window.allowed || this.config.SCHEDULE_ENFORCED) return window;
    return this.relaxedWindow(db, userId, lock, window);
  }

  /**
   * Mode longgar (SCHEDULE_ENFORCED=false, hanya sementara): kasir tanpa jadwal aktif boleh absen dan buka shift.
   * Saat membuka shift dibuatkan jadwal dadakan sampai 8 jam (dipotong bila ada jadwal lain yang segera mulai),
   * karena absensi selalu terikat pada satu jadwal. Keterlambatan 0 menit. Bila waktunya sudah dipakai jadwal lain
   * (mis. shift pada jadwal itu sudah ditutup), penolakan semula tetap berlaku.
   */
  private async relaxedWindow(db: Queryable, userId: string, lock: boolean, denied: Extract<OpenWindow, { allowed: false }>): Promise<OpenWindow> {
    const { rows } = await db.query<{ business_id: string; outlet_id: string | null; now: Date; busy: boolean; next_start: Date | null }>(
      `SELECT u.business_id, u.outlet_id, now() AS now,
              EXISTS (SELECT 1 FROM shift_assignments a WHERE a.cashier_user_id = u.id AND a.cancelled_at IS NULL AND a.start_at <= now() AND now() < a.end_at) AS busy,
              (SELECT min(a.start_at) FROM shift_assignments a WHERE a.cashier_user_id = u.id AND a.cancelled_at IS NULL AND a.start_at > now()) AS next_start
         FROM users u WHERE u.id = $1`,
      [userId],
    );
    const u = rows[0];
    if (!u || !u.outlet_id || u.busy) return denied;
    const endAt = new Date(Math.min(u.now.getTime() + 8 * 3_600_000, u.next_start ? u.next_start.getTime() : Infinity));
    if (endAt.getTime() - u.now.getTime() < 60_000) return denied;
    if (!lock) return { allowed: true, assignment: { id: 'longgar', name: 'Tanpa jadwal', startAt: u.now, endAt, lateMinutes: 0 } };
    const ins = await db.query<{ id: string; start_at: Date; end_at: Date }>(
      `INSERT INTO shift_assignments (business_id, outlet_id, cashier_user_id, name, work_date, start_at, end_at, source, note, created_by_user_id)
       SELECT $1, $2, $3, 'Izin dadakan', (now() AT TIME ZONE o.timezone)::date, now(), $4, 'AD_HOC', $5, $3
         FROM outlets o WHERE o.id = $2
       RETURNING id, start_at, end_at`,
      [u.business_id, u.outlet_id, userId, endAt, 'Jadwal dilonggarkan sementara (SCHEDULE_ENFORCED=false)'],
    );
    await writeAudit(db, {
      businessId: u.business_id, actorUserId: userId, action: 'schedule.relaxed', entityType: 'shift_assignment', entityId: ins.rows[0].id,
      newValues: { reason: 'SCHEDULE_ENFORCED=false', deniedCode: denied.code, endAt },
    });
    return { allowed: true, assignment: { id: ins.rows[0].id, name: 'Izin dadakan', startAt: ins.rows[0].start_at, endAt: ins.rows[0].end_at, lateMinutes: 0 } };
  }

  private async resolveScheduledWindow(db: Queryable, userId: string, lock: boolean): Promise<OpenWindow> {
    const { rows } = await db.query<{ id: string; name: string; start_at: Date; end_at: Date; used: boolean; now: Date }>(
      `SELECT a.id, a.name, a.start_at, a.end_at, now() AS now,
              EXISTS (SELECT 1 FROM shifts s WHERE s.assignment_id = a.id) AS used
         FROM shift_assignments a
        WHERE a.cashier_user_id = $1 AND a.cancelled_at IS NULL
          AND a.end_at > now() - interval '24 hours' AND a.start_at < now() + interval '7 days'
        ORDER BY a.start_at`,
      [userId],
    );
    const tolerance = EARLY_TOLERANCE_MINUTES * 60_000;
    const now = rows[0]?.now ?? new Date();
    const nowMs = now.getTime();
    const open = rows.find((r) => !r.used && r.start_at.getTime() - tolerance <= nowMs && nowMs < r.end_at.getTime());
    if (open) {
      if (lock) await db.query(`SELECT 1 FROM shift_assignments WHERE id = $1 FOR UPDATE`, [open.id]);
      return { allowed: true, assignment: { id: open.id, name: open.name, startAt: open.start_at, endAt: open.end_at, lateMinutes: Math.max(0, Math.floor((nowMs - open.start_at.getTime()) / 60_000)) } };
    }
    const upcoming = rows.find((r) => !r.used && r.start_at.getTime() - tolerance > nowMs);
    const next = upcoming ? { name: upcoming.name, startAt: upcoming.start_at, endAt: upcoming.end_at, opensAt: new Date(upcoming.start_at.getTime() - tolerance) } : null;
    const usedNow = rows.find((r) => r.used && r.start_at.getTime() - tolerance <= nowMs && nowMs < r.end_at.getTime());
    if (usedNow) {
      return { allowed: false, code: 'ASSIGNMENT_USED', next, message: `Jadwal ${usedNow.name} Anda sudah dipakai untuk absen dan buka shift. Bila perlu membuka lagi, minta Owner membuat izin dadakan.` };
    }
    if (upcoming) {
      return {
        allowed: false, code: 'TOO_EARLY', next,
        message: `Belum waktunya. Jadwal berikutnya: ${upcoming.name}, mulai ${fmtDateTimeShort(upcoming.start_at)}. Anda bisa absen mulai ${fmtDateTimeShort(next!.opensAt)}.`,
      };
    }
    const ended = [...rows].reverse().find((r) => r.end_at.getTime() <= nowMs);
    if (ended) {
      return { allowed: false, code: 'SCHEDULE_ENDED', next: null, message: `Jadwal ${ended.name} Anda sudah berakhir pukul ${fmtDateTimeShort(ended.end_at)}. Hubungi Owner bila perlu bekerja di luar jadwal.` };
    }
    return { allowed: false, code: 'NOT_SCHEDULED', next: null, message: 'Anda tidak punya jadwal shift saat ini. Hubungi Owner untuk dijadwalkan atau diberi izin dadakan.' };
  }

  /** Jadwal kasir (sekarang sampai 7 hari ke depan) beserta status boleh-absen untuk layar kasir. */
  async mySchedule(userId: string) {
    const window = await this.resolveWindow(this.db, userId);
    const { rows } = await this.db.query<AssignmentRow>(
      `${ASSIGNMENT_SELECT}
        WHERE a.cashier_user_id = $1 AND a.cancelled_at IS NULL AND a.end_at > now() - interval '12 hours' AND a.start_at < now() + interval '8 days'
        ORDER BY a.start_at`,
      [userId],
    );
    return {
      canOpen: window.allowed,
      assignment: window.allowed ? window.assignment : null,
      reason: window.allowed ? null : { code: window.code, message: window.message },
      next: window.allowed ? null : window.next,
      upcoming: rows.map(present),
      dayOffs: (await this.db.query<{ off_date: string; kind: DayOffRow['kind']; note: string | null }>(
        `SELECT d.off_date::text off_date, d.kind, d.note FROM day_offs d JOIN outlets o ON o.id = d.outlet_id
          WHERE d.cashier_user_id = $1 AND d.off_date BETWEEN (now() AT TIME ZONE o.timezone)::date AND (now() AT TIME ZONE o.timezone)::date + 7 ORDER BY d.off_date`,
        [userId],
      )).rows.map((r) => ({ date: r.off_date, kind: r.kind, note: r.note })),
    };
  }

  /** Riwayat kehadiran kasir sendiri: jadwal yang sudah dipakai (hadir/terlambat) atau sudah lewat tanpa buka shift (tidak hadir). */
  async myAttendance(userId: string, days = 30) {
    const span = Math.min(Math.max(Math.trunc(days) || 30, 1), 93);
    const { rows } = await this.db.query<AssignmentRow>(
      `${ASSIGNMENT_SELECT}
        WHERE a.cashier_user_id = $1 AND a.cancelled_at IS NULL
          AND a.start_at >= now() - make_interval(days => $2::int) AND (at.checked_in_at IS NOT NULL OR a.end_at < now())
        ORDER BY a.start_at DESC`,
      [userId, span],
    );
    const items = rows.map(present);
    return {
      days: span,
      summary: {
        present: items.filter((i) => i.status === 'PRESENT').length,
        late: items.filter((i) => i.status === 'LATE').length,
        absent: items.filter((i) => i.status === 'ABSENT').length,
      },
      items,
    };
  }

  /** Kalender kasir sendiri untuk satu bulan (YYYY-MM): jadwal beserta statusnya dan hari libur. Rentang: 3 bulan ke belakang sampai 3 bulan ke depan. */
  async myCalendar(userId: string, month: string) {
    const m = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(month);
    if (!m) throw appError(400, 'INVALID_MONTH', 'Bulan tidak valid. Gunakan format TTTT-BB.');
    const nowJkt = new Date(Date.now() + 7 * 3_600_000);
    const idx = Number(m[1]) * 12 + Number(m[2]) - 1;
    const cur = nowJkt.getUTCFullYear() * 12 + nowJkt.getUTCMonth();
    if (idx < cur - 3 || idx > cur + 3) throw appError(400, 'MONTH_OUT_OF_RANGE', 'Kalender hanya tersedia 3 bulan ke belakang dan 3 bulan ke depan.');
    const first = `${month}-01`;
    const { rows } = await this.db.query<AssignmentRow>(
      `${ASSIGNMENT_SELECT}
        WHERE a.cashier_user_id = $1 AND a.cancelled_at IS NULL AND a.work_date >= $2::date AND a.work_date < ($2::date + interval '1 month')
        ORDER BY a.start_at`,
      [userId, first],
    );
    const offs = await this.db.query<{ off_date: string; kind: DayOffRow['kind']; note: string | null }>(
      `SELECT off_date::text off_date, kind, note FROM day_offs
        WHERE cashier_user_id = $1 AND off_date >= $2::date AND off_date < ($2::date + interval '1 month') ORDER BY off_date`,
      [userId, first],
    );
    return { month, assignments: rows.map(present), dayOffs: offs.rows.map((r) => ({ date: r.off_date, kind: r.kind, note: r.note })) };
  }
}
