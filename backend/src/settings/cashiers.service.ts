import { randomInt } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import { appError, assertUuid, isUniqueViolation } from '../common/app-error.js';
import { writeAudit } from '../common/audit.js';
import { createFundAccount, defaultOutletId } from '../common/ledger.js';
import { PasswordService } from '../auth/password.service.js';
import { DatabaseService, type Queryable } from '../database/database.service.js';
import type { Actor } from './services.service.js';
import type { CreateCashierDto, UpdateCashierDto } from './settings.schemas.js';

interface CashierRow {
  id: string;
  username: string;
  full_name: string;
  phone: string | null;
  account_status: 'ACTIVE' | 'INACTIVE' | 'LOCKED';
  must_change_password: boolean;
  last_login_at: Date | null;
  locked_until: Date | null;
  drawer_balance: string | null;
  has_open_shift: boolean;
}

const toCashier = (c: CashierRow) => ({
  id: c.id,
  username: c.username,
  fullName: c.full_name,
  phone: c.phone,
  accountStatus: c.account_status,
  mustChangePassword: c.must_change_password,
  lastLoginAt: c.last_login_at,
  lockedUntil: c.locked_until && c.locked_until > new Date() ? c.locked_until : null,
  drawerBalance: c.drawer_balance === null ? null : Number(c.drawer_balance),
  hasOpenShift: c.has_open_shift,
});

/** Tanpa huruf/angka yang mudah tertukar (0/O, 1/l/I). Panjang 12 + 2 tanda hubung, jauh di atas minimal 10. */
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789';
export function generateTemporaryPassword(): string {
  const pick = () => Array.from({ length: 4 }, () => ALPHABET[randomInt(ALPHABET.length)]).join('');
  return `${pick()}-${pick()}-${pick()}`;
}

const LIST_SQL = `
  SELECT u.id, u.username, u.full_name, u.phone, u.account_status, u.must_change_password, u.last_login_at, u.locked_until,
         d.current_balance AS drawer_balance,
         EXISTS (SELECT 1 FROM shifts s WHERE s.cashier_user_id = u.id AND s.status = 'OPEN') AS has_open_shift
    FROM users u LEFT JOIN operational_accounts d ON d.cashier_user_id = u.id
   WHERE u.business_id = $1 AND u.role = 'CASHIER' AND ($2::uuid IS NULL OR u.id = $2)
   ORDER BY u.full_name`;

@Injectable()
export class CashiersService {
  constructor(
    @Inject(DatabaseService) private readonly db: DatabaseService,
    @Inject(PasswordService) private readonly passwords: PasswordService,
  ) {}

  private async load(db: Queryable, businessId: string, id?: string) {
    const { rows } = await db.query<CashierRow>(LIST_SQL, [businessId, id ?? null]);
    return rows.map(toCashier);
  }

  list(businessId: string) {
    return this.load(this.db, businessId);
  }

  private revokeSessions(db: Queryable, userId: string, reason: string) {
    return db.query(
      `UPDATE user_sessions SET revoked_at = now(), revoke_reason = $2 WHERE user_id = $1 AND revoked_at IS NULL`,
      [userId, reason],
    );
  }

  /** Membuat akun kasir + laci kasirnya sekaligus. Password sementara hanya ditampilkan satu kali. */
  async create(actor: Actor, dto: CreateCashierDto) {
    const temporaryPassword = generateTemporaryPassword();
    const hash = await this.passwords.hash(temporaryPassword);
    return this.db.transaction(async (tx) => {
      const outletId = await defaultOutletId(tx, actor.businessId);
      let userId: string;
      try {
        const { rows } = await tx.query<{ id: string }>(
          `INSERT INTO users (business_id, outlet_id, username, full_name, phone, role, password_hash, must_change_password, updated_at)
           VALUES ($1, $2, $3, $4, $5, 'CASHIER', $6, true, now()) RETURNING id`,
          [actor.businessId, outletId, dto.username, dto.fullName, dto.phone || null, hash],
        );
        userId = rows[0].id;
      } catch (e) {
        if (isUniqueViolation(e)) throw appError(409, 'USERNAME_TAKEN', 'Username sudah dipakai. Pilih yang lain.');
        throw e;
      }
      const taken = await tx.query(`SELECT 1 FROM operational_accounts WHERE business_id = $1 AND name = $2`, [actor.businessId, `Laci ${dto.fullName}`]);
      const drawerName = taken.rowCount ? `Laci ${dto.fullName} (${dto.username})` : `Laci ${dto.fullName}`;
      await createFundAccount(tx, {
        businessId: actor.businessId,
        outletId,
        category: 'CASH_DRAWER',
        name: drawerName,
        cashierUserId: userId,
        openingBalance: dto.openingCash,
        actorUserId: actor.userId,
      });
      const [created] = await this.load(tx, actor.businessId, userId);
      await writeAudit(tx, { ...actor, actorUserId: actor.userId, action: 'settings.cashier.create', entityType: 'user', entityId: userId, newValues: { ...created, openingCash: dto.openingCash } });
      return { cashier: created, temporaryPassword };
    });
  }

  async update(actor: Actor, id: string, dto: UpdateCashierDto) {
    assertUuid(id, 'Kasir');
    return this.db.transaction(async (tx) => {
      const locked = await tx.query(`SELECT 1 FROM users WHERE id = $1 AND business_id = $2 AND role = 'CASHIER' FOR UPDATE`, [id, actor.businessId]);
      if (locked.rowCount === 0) throw appError(404, 'NOT_FOUND', 'Kasir tidak ditemukan');
      const [before] = await this.load(tx, actor.businessId, id);
      if (dto.accountStatus === 'INACTIVE') {
        if (before.hasOpenShift) {
          throw appError(409, 'CASHIER_HAS_OPEN_SHIFT', 'Kasir ini masih punya shift yang terbuka. Tutup shift terlebih dahulu.');
        }
        await this.revokeSessions(tx, id, 'account_deactivated');
      }
      await tx.query(
        `UPDATE users SET full_name = COALESCE($3, full_name),
           phone = CASE WHEN $4::boolean THEN $5 ELSE phone END,
           account_status = COALESCE($6::text::"AccountStatus", account_status),
           failed_login_attempts = CASE WHEN $6::text = 'ACTIVE' THEN 0 ELSE failed_login_attempts END,
           locked_until = CASE WHEN $6::text = 'ACTIVE' THEN NULL ELSE locked_until END,
           updated_at = now()
         WHERE id = $1 AND business_id = $2`,
        [id, actor.businessId, dto.fullName ?? null, dto.phone !== undefined, dto.phone ?? null, dto.accountStatus ?? null],
      );
      const [after] = await this.load(tx, actor.businessId, id);
      await writeAudit(tx, { ...actor, actorUserId: actor.userId, action: 'settings.cashier.update', entityType: 'user', entityId: id, oldValues: before, newValues: after });
      return after;
    });
  }

  /** Lupa password: Owner membuat password sementara baru. Sesi lama dicabut dan kasir wajib menggantinya. */
  async resetPassword(actor: Actor, id: string) {
    assertUuid(id, 'Kasir');
    const temporaryPassword = generateTemporaryPassword();
    const hash = await this.passwords.hash(temporaryPassword);
    return this.db.transaction(async (tx) => {
      const { rowCount } = await tx.query(
        `UPDATE users SET password_hash = $3, must_change_password = true, failed_login_attempts = 0, locked_until = NULL,
           account_status = CASE WHEN account_status = 'LOCKED' THEN 'ACTIVE'::"AccountStatus" ELSE account_status END,
           updated_at = now()
         WHERE id = $1 AND business_id = $2 AND role = 'CASHIER'`,
        [id, actor.businessId, hash],
      );
      if (rowCount === 0) throw appError(404, 'NOT_FOUND', 'Kasir tidak ditemukan');
      await this.revokeSessions(tx, id, 'password_reset');
      const [cashier] = await this.load(tx, actor.businessId, id);
      await writeAudit(tx, { ...actor, actorUserId: actor.userId, action: 'settings.cashier.reset_password', entityType: 'user', entityId: id });
      return { cashier, temporaryPassword };
    });
  }
}
