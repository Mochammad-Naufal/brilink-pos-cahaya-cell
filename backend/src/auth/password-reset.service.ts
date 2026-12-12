import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { writeAudit } from '../common/audit.js';
import { DatabaseService } from '../database/database.service.js';
import { authError } from './auth.errors.js';

const WINDOW_IP_MS = 15 * 60_000;
const MAX_PER_IP = 10;
const WINDOW_USER_MS = 60 * 60_000;
const MAX_PER_USER = 3;

/**
 * Lupa Password untuk kasir. Kasir tidak bisa mereset sendiri: sistem hanya mencatat permintaan dan memberi tahu Owner,
 * yang lalu menerbitkan password sementara. Jawaban selalu sama, ada atau tidaknya username, supaya username tidak bisa ditebak.
 */
@Injectable()
export class PasswordResetService {
  private readonly hits = new Map<string, number[]>();

  constructor(@Inject(DatabaseService) private readonly db: DatabaseService) {}

  private tooMany(key: string, windowMs: number, max: number): boolean {
    const now = Date.now();
    const recent = (this.hits.get(key) ?? []).filter((t) => now - t < windowMs);
    recent.push(now);
    this.hits.set(key, recent);
    if (this.hits.size > 5000) {
      for (const [k, v] of this.hits) if (v.every((t) => now - t >= WINDOW_USER_MS)) this.hits.delete(k);
    }
    return recent.length > max;
  }

  async requestForCashier(username: string, ip?: string): Promise<void> {
    if (this.tooMany(`ip:${ip ?? '-'}`, WINDOW_IP_MS, MAX_PER_IP) || this.tooMany(`u:${username.toLowerCase()}`, WINDOW_USER_MS, MAX_PER_USER)) {
      throw authError(HttpStatus.TOO_MANY_REQUESTS, 'TOO_MANY_REQUESTS', 'Terlalu banyak permintaan. Coba lagi nanti atau hubungi Owner langsung.');
    }
    const user = (await this.db.query<{ id: string; business_id: string }>(
      `SELECT id, business_id FROM users WHERE lower(username) = lower($1) AND role = 'CASHIER' AND account_status <> 'INACTIVE'`,
      [username],
    )).rows[0];
    if (!user) return;
    await this.db.transaction(async (tx) => {
      const { rowCount } = await tx.query(
        `INSERT INTO password_reset_requests (business_id, user_id) VALUES ($1, $2) ON CONFLICT (user_id) WHERE resolved_at IS NULL DO NOTHING`,
        [user.business_id, user.id],
      );
      if (rowCount) {
        await writeAudit(tx, { businessId: user.business_id, actorUserId: user.id, action: 'auth.password_reset_requested', entityType: 'user', entityId: user.id, ip });
      }
    });
  }
}
