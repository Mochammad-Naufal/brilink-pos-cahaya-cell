import {
  type CanActivate,
  type ExecutionContext,
  HttpStatus,
  Inject,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import { APP_CONFIG, type AppConfig, inactivityMs } from '../config/app-config.js';
import { DatabaseService } from '../database/database.service.js';
import {
  ALLOW_PASSWORD_CHANGE,
  type AuthContext,
  IS_PUBLIC,
  ROLES,
  type Role,
} from './auth.decorators.js';
import { authError } from './auth.errors.js';
import { TokenService } from './token.service.js';

export type AuthedRequest = Request & { auth?: AuthContext };

/** Perbarui "aktivitas terakhir" paling cepat tiap 60 detik agar tidak menulis di setiap request. */
const TOUCH_INTERVAL_SECONDS = 60;

/**
 * Penjaga global. Setiap request WAJIB membawa access token yang sah, kecuali endpoint @Public().
 * Selain memeriksa tanda tangan token, penjaga ini mengecek ke database bahwa sesi masih hidup,
 * akun masih aktif, dan peran di token masih sama dengan di database. Jadi sesi yang dicabut atau
 * akun yang dinonaktifkan langsung tidak bisa dipakai, tanpa menunggu token kedaluwarsa.
 */
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    @Inject(Reflector) private readonly reflector: Reflector,
    @Inject(TokenService) private readonly tokens: TokenService,
    @Inject(DatabaseService) private readonly db: DatabaseService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const targets = [context.getHandler(), context.getClass()];
    if (this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, targets)) return true;

    const request = context.switchToHttp().getRequest<AuthedRequest>();
    const header = request.headers.authorization;
    const token = header?.startsWith('Bearer ') ? header.slice(7).trim() : undefined;
    if (!token) throw authError(HttpStatus.UNAUTHORIZED, 'TOKEN_INVALID', 'Login diperlukan');

    let claims;
    try {
      claims = await this.tokens.verifyAccess(token);
    } catch {
      throw authError(HttpStatus.UNAUTHORIZED, 'TOKEN_INVALID', 'Token tidak valid atau kedaluwarsa');
    }

    const { rows } = await this.db.query<{
      business_id: string;
      outlet_id: string | null;
      role: Role;
      account_status: string;
      must_change_password: boolean;
      revoked_at: Date | null;
      expires_at: Date;
      last_activity_at: Date;
    }>(
      `SELECT u.business_id, u.outlet_id, u.role, u.account_status, u.must_change_password,
              s.revoked_at, s.expires_at, s.last_activity_at
         FROM user_sessions s JOIN users u ON u.id = s.user_id
        WHERE s.id = $1 AND s.user_id = $2`,
      [claims.sessionId, claims.userId],
    );
    const row = rows[0];
    const now = Date.now();
    if (
      !row ||
      row.revoked_at ||
      row.expires_at.getTime() <= now ||
      now - row.last_activity_at.getTime() > inactivityMs(this.config, row.role) ||
      row.account_status === 'INACTIVE' ||
      row.role !== claims.role
    ) {
      throw authError(HttpStatus.UNAUTHORIZED, 'SESSION_INVALID', 'Sesi berakhir, silakan login kembali');
    }

    if (row.must_change_password && !this.reflector.getAllAndOverride<boolean>(ALLOW_PASSWORD_CHANGE, targets)) {
      throw authError(HttpStatus.FORBIDDEN, 'PASSWORD_CHANGE_REQUIRED', 'Anda wajib mengganti password terlebih dahulu');
    }

    const allowed = this.reflector.getAllAndOverride<Role[] | undefined>(ROLES, targets);
    if (allowed && !allowed.includes(row.role)) {
      throw authError(HttpStatus.FORBIDDEN, 'FORBIDDEN_ROLE', 'Anda tidak memiliki akses ke fitur ini');
    }

    void this.db
      .query(
        `UPDATE user_sessions SET last_activity_at = now()
          WHERE id = $1 AND last_activity_at < now() - make_interval(secs => $2)`,
        [claims.sessionId, TOUCH_INTERVAL_SECONDS],
      )
      .catch(() => undefined);

    request.auth = {
      userId: claims.userId,
      sessionId: claims.sessionId,
      businessId: row.business_id,
      outletId: row.outlet_id,
      role: row.role,
      mustChangePassword: row.must_change_password,
    };
    return true;
  }
}
