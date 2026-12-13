import { Inject, Injectable } from '@nestjs/common';
import { appError, assertUuid, isUniqueViolation } from '../common/app-error.js';
import { writeAudit } from '../common/audit.js';
import { createFundAccount, defaultOutletId } from '../common/ledger.js';
import { DatabaseService, type Queryable } from '../database/database.service.js';
import type { Actor } from './services.service.js';
import type { CreateAccountDto, UpdateAccountDto } from './settings.schemas.js';

interface AccountRow {
  id: string;
  category: 'CASH_DRAWER' | 'MAIN_CASH' | 'SAFE' | 'BANK_ACCOUNT' | 'DIGITAL_ACCOUNT';
  name: string;
  institution_name: string | null;
  opening_balance: string;
  current_balance: string;
  is_active: boolean;
  cashier_name: string | null;
}

const toAccount = (a: AccountRow) => ({
  id: a.id,
  category: a.category,
  name: a.name,
  institutionName: a.institution_name,
  openingBalance: Number(a.opening_balance),
  currentBalance: Number(a.current_balance),
  isActive: a.is_active,
  cashierName: a.cashier_name,
  // Laci kasir dikelola lewat akun kasir; Kas Induk dibuat sistem; Brankas diatur dari Keuangan. Ketiganya tidak diubah dari sini.
  editable: a.category === 'BANK_ACCOUNT' || a.category === 'DIGITAL_ACCOUNT',
});

const LIST_SQL = `
  SELECT a.id, a.category, a.name, a.institution_name, a.opening_balance, a.current_balance, a.is_active,
         u.full_name AS cashier_name
    FROM operational_accounts a LEFT JOIN users u ON u.id = a.cashier_user_id
   WHERE a.business_id = $1 AND ($2::uuid IS NULL OR a.id = $2)
   ORDER BY CASE a.category WHEN 'MAIN_CASH' THEN 0 WHEN 'SAFE' THEN 1 WHEN 'BANK_ACCOUNT' THEN 2 WHEN 'DIGITAL_ACCOUNT' THEN 3 ELSE 4 END, a.name`;

@Injectable()
export class AccountsService {
  constructor(@Inject(DatabaseService) private readonly db: DatabaseService) {}

  private async load(db: Queryable, businessId: string, id?: string) {
    const { rows } = await db.query<AccountRow>(LIST_SQL, [businessId, id ?? null]);
    return rows.map(toAccount);
  }

  list(businessId: string) {
    return this.load(this.db, businessId);
  }

  async create(actor: Actor, dto: CreateAccountDto) {
    return this.db.transaction(async (tx) => {
      const outletId = await defaultOutletId(tx, actor.businessId);
      let id: string;
      try {
        id = await createFundAccount(tx, {
          businessId: actor.businessId,
          outletId,
          category: dto.category,
          name: dto.name,
          institutionName: dto.institutionName || null,
          openingBalance: dto.openingBalance,
          actorUserId: actor.userId,
        });
      } catch (e) {
        if (isUniqueViolation(e)) throw appError(409, 'ACCOUNT_EXISTS', 'Nama rekening sudah dipakai.');
        throw e;
      }
      const [created] = await this.load(tx, actor.businessId, id);
      await writeAudit(tx, { ...actor, actorUserId: actor.userId, action: 'settings.account.create', entityType: 'operational_account', entityId: id, newValues: created });
      return created;
    });
  }

  async update(actor: Actor, id: string, dto: UpdateAccountDto) {
    assertUuid(id, 'Rekening');
    return this.db.transaction(async (tx) => {
      const locked = await tx.query<{ category: string; current_balance: string; coa_account_id: string }>(
        `SELECT category, current_balance, coa_account_id FROM operational_accounts WHERE id = $1 AND business_id = $2 FOR UPDATE`,
        [id, actor.businessId],
      );
      const row = locked.rows[0];
      if (!row) throw appError(404, 'NOT_FOUND', 'Rekening tidak ditemukan');
      if (row.category === 'CASH_DRAWER' || row.category === 'MAIN_CASH' || row.category === 'SAFE') {
        throw appError(400, 'ACCOUNT_NOT_EDITABLE', 'Laci kasir, Kas Induk, dan Brankas tidak diubah dari sini.');
      }
      if (dto.isActive === false && Number(row.current_balance) !== 0) {
        throw appError(409, 'ACCOUNT_HAS_BALANCE', 'Rekening yang masih memiliki saldo tidak bisa dinonaktifkan. Kosongkan atau pindahkan saldonya terlebih dahulu.');
      }
      const [before] = await this.load(tx, actor.businessId, id);
      try {
        await tx.query(
          `UPDATE operational_accounts SET name = COALESCE($3, name),
             institution_name = CASE WHEN $4::boolean THEN $5 ELSE institution_name END,
             is_active = COALESCE($6, is_active), updated_at = now()
           WHERE id = $1 AND business_id = $2`,
          [id, actor.businessId, dto.name ?? null, dto.institutionName !== undefined, dto.institutionName ?? null, dto.isActive ?? null],
        );
        if (dto.name) await tx.query(`UPDATE chart_of_accounts SET name = $2 WHERE id = $1`, [row.coa_account_id, dto.name]);
      } catch (e) {
        if (isUniqueViolation(e)) throw appError(409, 'ACCOUNT_EXISTS', 'Nama rekening sudah dipakai.');
        throw e;
      }
      const [after] = await this.load(tx, actor.businessId, id);
      await writeAudit(tx, { ...actor, actorUserId: actor.userId, action: 'settings.account.update', entityType: 'operational_account', entityId: id, oldValues: before, newValues: after });
      return after;
    });
  }
}
