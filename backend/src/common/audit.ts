import type { Queryable } from '../database/database.service.js';

export interface AuditInput {
  businessId: string;
  actorUserId: string;
  action: string;
  entityType: string;
  entityId: string;
  oldValues?: unknown;
  newValues?: unknown;
  ip?: string;
}

/** Catatan audit. Jangan pernah memasukkan password, hash, atau token ke old/newValues. */
export async function writeAudit(db: Queryable, a: AuditInput): Promise<void> {
  await db.query(
    `INSERT INTO audit_logs (business_id, actor_user_id, action, entity_type, entity_id, old_values, new_values, ip_address)
     VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7::jsonb, $8)`,
    [
      a.businessId,
      a.actorUserId,
      a.action,
      a.entityType,
      a.entityId,
      a.oldValues === undefined ? null : JSON.stringify(a.oldValues),
      a.newValues === undefined ? null : JSON.stringify(a.newValues),
      a.ip ?? null,
    ],
  );
}
