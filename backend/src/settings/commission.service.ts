import { randomUUID } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import { appError } from '../common/app-error.js';
import { writeAudit } from '../common/audit.js';
import { LOCAL_DATE_SQL, postJournal, systemCoaId } from '../common/ledger.js';
import { DatabaseService, type Queryable } from '../database/database.service.js';
import type { Actor } from './services.service.js';
import type { SettleCommissionDto } from './settings.schemas.js';

/**
 * Komisi fee dalam dari BRI diakumulasi lalu cair berkala. Saat transaksi, bagian agen diakui sebagai
 * pendapatan dan dicatat di akun "Komisi BRI Menunggu Cair" (1301). Saat BRI mencairkan, Owner mencatat
 * pencairan: saldo rekening bertambah dan akun 1301 berkurang.
 */
@Injectable()
export class CommissionService {
  constructor(@Inject(DatabaseService) private readonly db: DatabaseService) {}

  private async totals(db: Queryable, businessId: string) {
    const { rows } = await db.query<{ accrued: string; settled: string }>(
      `SELECT COALESCE(sum(l.amount) FILTER (WHERE l.side = 'DEBIT'), 0) accrued,
              COALESCE(sum(l.amount) FILTER (WHERE l.side = 'CREDIT'), 0) settled
         FROM ledger_entries l JOIN chart_of_accounts c ON c.id = l.coa_account_id
        WHERE c.business_id = $1 AND c.code = '1301'`,
      [businessId],
    );
    const accrued = Number(rows[0].accrued);
    const settled = Number(rows[0].settled);
    return { accrued, settled, pending: accrued - settled };
  }

  async overview(businessId: string) {
    const totals = await this.totals(this.db, businessId);
    const { rows } = await this.db.query<{ id: string; amount: string; settled_on: string; note: string | null; account_name: string; created_at: Date }>(
      `SELECT s.id, s.amount, to_char(s.settled_on, 'YYYY-MM-DD') settled_on, s.note, a.name account_name, s.created_at
         FROM commission_settlements s JOIN operational_accounts a ON a.id = s.account_id
        WHERE s.business_id = $1 ORDER BY s.created_at DESC LIMIT 20`,
      [businessId],
    );
    return {
      ...totals,
      settlements: rows.map((r) => ({ id: r.id, amount: Number(r.amount), settledOn: r.settled_on, note: r.note, accountName: r.account_name, createdAt: r.created_at })),
    };
  }

  async settle(actor: Actor, dto: SettleCommissionDto) {
    return this.db.transaction(async (tx) => {
      const acc = (await tx.query<{ id: string; coa_account_id: string; outlet_id: string }>(
        `SELECT id, coa_account_id, outlet_id FROM operational_accounts
          WHERE id = $1 AND business_id = $2 AND is_active AND category IN ('BANK_ACCOUNT', 'DIGITAL_ACCOUNT')`,
        [dto.accountId, actor.businessId],
      )).rows[0];
      if (!acc) throw appError(400, 'INVALID_ACCOUNT', 'Rekening tujuan tidak valid atau sudah nonaktif.');

      const receivableId = await systemCoaId(tx, actor.businessId, 'COMMISSION_RECEIVABLE');
      // Kunci akun komisi supaya dua pencairan bersamaan tidak sama-sama lolos dari batas saldo menunggu.
      await tx.query(`SELECT 1 FROM chart_of_accounts WHERE id = $1 FOR UPDATE`, [receivableId]);
      const { pending } = await this.totals(tx, actor.businessId);
      if (dto.amount > pending) {
        throw appError(409, 'EXCEEDS_PENDING', `Nominal melebihi komisi yang menunggu cair (Rp${pending.toLocaleString('id-ID')}).`);
      }

      const settlementId = randomUUID();
      const posted = await postJournal(tx, {
        businessId: actor.businessId, outletId: acc.outlet_id, kind: 'STANDARD', source: 'COMMISSION_SETTLEMENT',
        sourceId: settlementId, description: `Pencairan komisi fee dalam BRI${dto.note ? ` (${dto.note})` : ''}`, actorUserId: actor.userId,
        lines: [
          { coaId: acc.coa_account_id, accountId: acc.id, side: 'DEBIT', amount: dto.amount, description: 'Komisi BRI cair' },
          { coaId: receivableId, side: 'CREDIT', amount: dto.amount, description: 'Komisi BRI cair' },
        ],
      });
      const date = dto.settledOn ?? (await tx.query<{ d: string }>(`SELECT to_char(${LOCAL_DATE_SQL}, 'YYYY-MM-DD') d`)).rows[0].d;
      await tx.query(
        `INSERT INTO commission_settlements (id, business_id, account_id, amount, settled_on, note, journal_entry_id, created_by_user_id)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
        [settlementId, actor.businessId, acc.id, dto.amount, date, dto.note || null, posted.journalId, actor.userId],
      );
      await writeAudit(tx, {
        ...actor, actorUserId: actor.userId, action: 'settings.commission.settle', entityType: 'commission_settlement', entityId: settlementId,
        newValues: { amount: dto.amount, accountId: acc.id, settledOn: date },
      });
      return { id: settlementId, pendingAfter: pending - dto.amount };
    });
  }
}
