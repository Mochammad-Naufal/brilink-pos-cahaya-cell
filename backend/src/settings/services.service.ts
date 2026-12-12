import { Inject, Injectable } from '@nestjs/common';
import { appError, assertUuid, isUniqueViolation } from '../common/app-error.js';
import { writeAudit } from '../common/audit.js';
import { DatabaseService, type Queryable } from '../database/database.service.js';
import type { CreateServiceDto, FeeTierDto, UpdateServiceDto } from './settings.schemas.js';

export interface Actor {
  userId: string;
  businessId: string;
  ip?: string;
}

interface ServiceRow {
  id: string;
  code: string;
  name: string;
  fund_flow: 'CASH_IN_ACCOUNT_OUT' | 'ACCOUNT_IN_CASH_OUT';
  fee_follows_principal_account: boolean;
  is_active: boolean;
  sort_order: number;
}
interface TierRow {
  id: string;
  service_type_id: string;
  min_amount: string;
  max_amount: string | null;
  fee_amount: string;
  system_fee: string;
  commission_percent: string;
}

const toTier = (t: TierRow) => ({
  id: t.id,
  minAmount: Number(t.min_amount),
  maxAmount: t.max_amount === null ? null : Number(t.max_amount),
  feeAmount: Number(t.fee_amount),
  systemFee: Number(t.system_fee),
  commissionPercent: Number(t.commission_percent),
});
const toService = (s: ServiceRow, tiers: TierRow[]) => ({
  id: s.id,
  code: s.code,
  name: s.name,
  fundFlow: s.fund_flow,
  feeFollowsPrincipalAccount: s.fee_follows_principal_account,
  isActive: s.is_active,
  sortOrder: s.sort_order,
  tiers: tiers.filter((t) => t.service_type_id === s.id).map(toTier),
});

/**
 * Jenjang fee harus menutup semua nominal tanpa celah dan tanpa tumpang tindih:
 * mulai dari Rp0, tiap jenjang berikutnya mulai tepat 1 rupiah setelah batas atas sebelumnya,
 * dan jenjang terakhir tanpa batas atas. Dengan begitu setiap nominal transaksi punya tepat satu fee standar.
 */
export function validateTiers(input: FeeTierDto[]): FeeTierDto[] {
  const fail = (message: string) => appError(400, 'INVALID_FEE_TIERS', message);
  const tiers = [...input].sort((a, b) => a.minAmount - b.minAmount);
  if (tiers[0].minAmount !== 0) throw fail('Jenjang pertama harus dimulai dari Rp0.');
  tiers.forEach((t, i) => {
    const last = i === tiers.length - 1;
    if (last) {
      if (t.maxAmount !== null) throw fail('Jenjang terakhir harus tanpa batas atas (kosongkan "sampai").');
      return;
    }
    if (t.maxAmount === null) throw fail('Hanya jenjang terakhir yang boleh tanpa batas atas.');
    if (t.maxAmount < t.minAmount) throw fail('Batas atas jenjang tidak boleh lebih kecil dari batas bawahnya.');
    if (tiers[i + 1].minAmount !== t.maxAmount + 1) {
      throw fail(`Jenjang harus berkesinambungan: setelah sampai Rp${t.maxAmount.toLocaleString('id-ID')}, jenjang berikutnya harus mulai Rp${(t.maxAmount + 1).toLocaleString('id-ID')}.`);
    }
  });
  return tiers;
}

const slug = (name: string) =>
  name.toUpperCase().replace(/[^A-Z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 40) || 'LAYANAN';

@Injectable()
export class ServicesService {
  constructor(@Inject(DatabaseService) private readonly db: DatabaseService) {}

  private async insertTiers(db: Queryable, serviceId: string, tiers: FeeTierDto[], userId: string) {
    for (const t of tiers) {
      await db.query(
        `INSERT INTO service_fee_tiers (service_type_id, min_amount, max_amount, fee_amount, system_fee, commission_percent, created_by_user_id)
         VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [serviceId, t.minAmount, t.maxAmount, t.feeAmount, t.systemFee, t.commissionPercent, userId],
      );
    }
  }

  private async load(db: Queryable, businessId: string, id?: string) {
    const { rows: services } = await db.query<ServiceRow>(
      `SELECT id, code, name, fund_flow, fee_follows_principal_account, is_active, sort_order
         FROM service_types WHERE business_id = $1 AND ($2::uuid IS NULL OR id = $2) ORDER BY sort_order, name`,
      [businessId, id ?? null],
    );
    const { rows: tiers } = await db.query<TierRow>(
      `SELECT t.id, t.service_type_id, t.min_amount, t.max_amount, t.fee_amount, t.system_fee, t.commission_percent
         FROM service_fee_tiers t JOIN service_types s ON s.id = t.service_type_id
        WHERE s.business_id = $1 AND t.valid_to IS NULL ORDER BY t.min_amount`,
      [businessId],
    );
    return services.map((s) => toService(s, tiers));
  }

  list(businessId: string) {
    return this.load(this.db, businessId);
  }

  async create(actor: Actor, dto: CreateServiceDto) {
    const tiers = validateTiers(dto.tiers);
    return this.db.transaction(async (tx) => {
      let serviceId: string;
      try {
        const { rows } = await tx.query<{ id: string }>(
          `INSERT INTO service_types (business_id, code, name, fund_flow, fee_follows_principal_account, sort_order, updated_at)
           VALUES ($1, $2, $3, $4::"FundFlow", $5,
                   (SELECT COALESCE(max(sort_order), 0) + 1 FROM service_types WHERE business_id = $1), now())
           RETURNING id`,
          [actor.businessId, slug(dto.name), dto.name, dto.fundFlow, dto.feeFollowsPrincipalAccount],
        );
        serviceId = rows[0].id;
      } catch (e) {
        if (isUniqueViolation(e)) throw appError(409, 'SERVICE_EXISTS', 'Nama layanan sudah dipakai.');
        throw e;
      }
      await this.insertTiers(tx, serviceId, tiers, actor.userId);
      const [created] = await this.load(tx, actor.businessId, serviceId);
      await writeAudit(tx, { ...actor, actorUserId: actor.userId, action: 'settings.service.create', entityType: 'service_type', entityId: serviceId, newValues: created });
      return created;
    });
  }

  async update(actor: Actor, id: string, dto: UpdateServiceDto) {
    assertUuid(id, 'Layanan');
    return this.db.transaction(async (tx) => {
      const [before] = await this.load(tx, actor.businessId, id);
      if (!before) throw appError(404, 'NOT_FOUND', 'Layanan tidak ditemukan');
      try {
        await tx.query(
          `UPDATE service_types SET name = COALESCE($3, name),
             fee_follows_principal_account = COALESCE($4, fee_follows_principal_account),
             is_active = COALESCE($5, is_active), sort_order = COALESCE($6, sort_order), updated_at = now()
           WHERE id = $1 AND business_id = $2`,
          [id, actor.businessId, dto.name ?? null, dto.feeFollowsPrincipalAccount ?? null, dto.isActive ?? null, dto.sortOrder ?? null],
        );
      } catch (e) {
        if (isUniqueViolation(e)) throw appError(409, 'SERVICE_EXISTS', 'Nama layanan sudah dipakai.');
        throw e;
      }
      const [after] = await this.load(tx, actor.businessId, id);
      await writeAudit(tx, { ...actor, actorUserId: actor.userId, action: 'settings.service.update', entityType: 'service_type', entityId: id, oldValues: before, newValues: after });
      return after;
    });
  }

  /**
   * Mengganti seluruh jenjang fee. Jenjang lama tidak dihapus: ditutup (valid_to) agar riwayat tarif
   * tetap ada, lalu jenjang baru berlaku mulai sekarang. Bila isinya sama persis, tidak ada yang berubah.
   */
  async replaceTiers(actor: Actor, id: string, input: FeeTierDto[]) {
    assertUuid(id, 'Layanan');
    const tiers = validateTiers(input);
    return this.db.transaction(async (tx) => {
      const locked = await tx.query(`SELECT 1 FROM service_types WHERE id = $1 AND business_id = $2 FOR UPDATE`, [id, actor.businessId]);
      if (locked.rowCount === 0) throw appError(404, 'NOT_FOUND', 'Layanan tidak ditemukan');
      const [before] = await this.load(tx, actor.businessId, id);
      const same =
        before.tiers.length === tiers.length &&
        before.tiers.every((t, i) => t.minAmount === tiers[i].minAmount && t.maxAmount === tiers[i].maxAmount && t.feeAmount === tiers[i].feeAmount && t.systemFee === tiers[i].systemFee && t.commissionPercent === tiers[i].commissionPercent);
      if (same) return before;
      await tx.query(`UPDATE service_fee_tiers SET valid_to = now() WHERE service_type_id = $1 AND valid_to IS NULL`, [id]);
      await this.insertTiers(tx, id, tiers, actor.userId);
      const [after] = await this.load(tx, actor.businessId, id);
      await writeAudit(tx, { ...actor, actorUserId: actor.userId, action: 'settings.service.fee_tiers', entityType: 'service_type', entityId: id, oldValues: before.tiers, newValues: after.tiers });
      return after;
    });
  }
}
