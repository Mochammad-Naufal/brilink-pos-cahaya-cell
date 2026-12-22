import { randomInt } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import { appError, assertUuid, isUniqueViolation } from '../common/app-error.js';
import { writeAudit } from '../common/audit.js';
import { createFundAccount, defaultOutletId, ensureEquityCoa, localPeriod, LOCAL_DATE_SQL, nextNumber } from '../common/ledger.js';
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
      await tx.query(`UPDATE password_reset_requests SET resolved_at = now(), resolved_by_user_id = $2 WHERE user_id = $1 AND resolved_at IS NULL`, [id, actor.userId]);
      const [cashier] = await this.load(tx, actor.businessId, id);
      await writeAudit(tx, { ...actor, actorUserId: actor.userId, action: 'settings.cashier.reset_password', entityType: 'user', entityId: id });
      return { cashier, temporaryPassword };
    });
  }

  /**
   * Menghapus permanen akun kasir yang belum pernah dipakai (salah buat). Akun yang sudah punya riwayat apa pun
   * (shift, transaksi, jadwal, absensi, libur, pernah login, mutasi laci selain saldo awal) ditolak: gunakan Nonaktifkan.
   * Saldo awal laci dibalik lewat jurnal pembalik (buku besar tidak pernah dihapus atau diubah).
   */
  async remove(actor: Actor, id: string, confirmUsername: string) {
    assertUuid(id, 'Kasir');
    return this.db.transaction(async (tx) => {
      const { rows } = await tx.query<{ id: string; username: string; full_name: string }>(
        `SELECT id, username, full_name FROM users WHERE id = $1 AND business_id = $2 AND role = 'CASHIER' FOR UPDATE`, [id, actor.businessId],
      );
      const user = rows[0];
      if (!user) throw appError(404, 'NOT_FOUND', 'Kasir tidak ditemukan');
      if (confirmUsername.trim().toLowerCase() !== user.username.toLowerCase()) {
        throw appError(400, 'CONFIRM_MISMATCH', 'Username yang diketik tidak sama. Akun tidak dihapus.');
      }
      const used = await tx.query<{ n: number }>(
        `SELECT (SELECT count(*) FROM shifts WHERE cashier_user_id = $1)
              + (SELECT count(*) FROM transactions WHERE cashier_user_id = $1)
              + (SELECT count(*) FROM shift_assignments WHERE cashier_user_id = $1)
              + (SELECT count(*) FROM attendances WHERE cashier_user_id = $1)
              + (SELECT count(*) FROM day_offs WHERE cashier_user_id = $1)
              + (SELECT count(*) FROM salary_rates WHERE cashier_user_id = $1)
              + (SELECT count(*) FROM user_sessions WHERE user_id = $1)
              + (SELECT count(*) FROM audit_logs WHERE actor_user_id = $1) AS n`,
        [id],
      );
      const refuse = () => appError(409, 'CASHIER_HAS_HISTORY', 'Kasir ini sudah punya riwayat (pernah login, shift, transaksi, jadwal, gaji, atau mutasi laci), jadi tidak bisa dihapus agar laporan tetap utuh. Gunakan Nonaktifkan.');
      if (Number(used.rows[0].n) > 0) throw refuse();

      const drawer = (await tx.query<{ id: string; coa_account_id: string; outlet_id: string; name: string; current_balance: string }>(
        `SELECT id, coa_account_id, outlet_id, name, current_balance::text FROM operational_accounts WHERE cashier_user_id = $1 FOR UPDATE`, [id],
      )).rows[0];
      let openingCash = 0;
      if (drawer) {
        const ledger = await tx.query<{ journal_entry_id: string; source_type: string; total_amount: string; reversed: boolean }>(
          `SELECT DISTINCT l.journal_entry_id, j.source_type::text, j.total_amount::text,
                  EXISTS (SELECT 1 FROM journal_entries r WHERE r.reverses_journal_id = j.id) AS reversed
             FROM ledger_entries l JOIN journal_entries j ON j.id = l.journal_entry_id WHERE l.operational_account_id = $1`, [drawer.id],
        );
        if (ledger.rows.some((r) => r.source_type !== 'OPENING_BALANCE')) throw refuse();
        const opening = ledger.rows[0];
        if (opening && !opening.reversed) {
          openingCash = Number(opening.total_amount);
          const equity = await ensureEquityCoa(tx, actor.businessId);
          const number = await nextNumber(tx, actor.businessId, 'JRN', localPeriod());
          const j = await tx.query<{ id: string }>(
            `INSERT INTO journal_entries
               (business_id, outlet_id, journal_number, entry_date, kind, source_type, source_id, reverses_journal_id, description, total_amount, created_by_user_id)
             VALUES ($1, $2, $3, ${LOCAL_DATE_SQL}, 'REVERSAL', 'MANUAL_ADJUSTMENT', $4, $5, $6, $7, $8) RETURNING id`,
            [actor.businessId, drawer.outlet_id, number, drawer.id, opening.journal_entry_id, `Pembatalan saldo awal ${drawer.name} (akun kasir dihapus)`, String(openingCash), actor.userId],
          );
          await tx.query(
            `INSERT INTO ledger_entries (business_id, journal_entry_id, coa_account_id, operational_account_id, side, amount, running_balance_after, description, occurred_at)
             VALUES ($1, $2, $3, $4, 'CREDIT', $5, 0, $6, now()), ($1, $2, $7, NULL, 'DEBIT', $5, NULL, $6, now())`,
            [actor.businessId, j.rows[0].id, drawer.coa_account_id, drawer.id, String(openingCash), `Pembatalan saldo awal ${drawer.name}`, equity],
          );
          await tx.query(`UPDATE operational_accounts SET current_balance = 0, version = version + 1, updated_at = now() WHERE id = $1`, [drawer.id]);
        }
        if (ledger.rows.length === 0) {
          await tx.query(`DELETE FROM operational_accounts WHERE id = $1`, [drawer.id]);
          await tx.query(`DELETE FROM chart_of_accounts WHERE id = $1`, [drawer.coa_account_id]);
        } else {
          await tx.query(`UPDATE operational_accounts SET cashier_user_id = NULL, is_active = false, updated_at = now() WHERE id = $1`, [drawer.id]);
        }
      }
      await tx.query(`DELETE FROM user_photos WHERE user_id = $1`, [id]);
      await tx.query(`DELETE FROM users WHERE id = $1`, [id]);
      await writeAudit(tx, {
        ...actor, actorUserId: actor.userId, action: 'settings.cashier.delete', entityType: 'user', entityId: id,
        oldValues: { username: user.username, fullName: user.full_name, openingCash },
      });
      return { id };
    });
  }
}
