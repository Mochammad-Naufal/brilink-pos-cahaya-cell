import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { APP_CONFIG, type AppConfig, inactivityMs } from '../config/app-config.js';
import { DatabaseService, type Queryable } from '../database/database.service.js';
import type { Role } from './auth.decorators.js';
import { authError, invalidCredentials } from './auth.errors.js';
import { PasswordService } from './password.service.js';
import { TokenService } from './token.service.js';

export interface ClientMeta {
  ip?: string;
  userAgent?: string;
}

export interface PublicUser {
  id: string;
  username: string;
  fullName: string;
  role: Role;
  outletId: string | null;
  mustChangePassword: boolean;
}

export interface AuthResult {
  accessToken: string;
  expiresInSeconds: number;
  refreshToken: string;
  user: PublicUser;
}

interface UserRow {
  id: string;
  business_id: string;
  outlet_id: string | null;
  username: string;
  full_name: string;
  role: Role;
  password_hash: string;
  must_change_password: boolean;
  account_status: 'ACTIVE' | 'INACTIVE' | 'LOCKED';
  failed_login_attempts: number;
  locked_until: Date | null;
}

const USER_COLUMNS = `u.id, u.business_id, u.outlet_id, u.username, u.full_name, u.role, u.password_hash,
  u.must_change_password, u.account_status, u.failed_login_attempts, u.locked_until`;

/**
 * Token yang baru dirotasi masih diterima sebentar: di HP, jawaban berisi token baru bisa hilang karena halaman
 * dimuat ulang atau sinyal putus, dan browser hanya punya token lama. Lihat `successorAlive` untuk batasnya.
 */
const ROTATION_GRACE_SECONDS = 60;

const toPublicUser = (u: UserRow): PublicUser => ({
  id: u.id,
  username: u.username,
  fullName: u.full_name,
  role: u.role,
  outletId: u.outlet_id,
  mustChangePassword: u.must_change_password,
});

@Injectable()
export class AuthService {
  constructor(
    @Inject(DatabaseService) private readonly db: DatabaseService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    @Inject(PasswordService) private readonly passwords: PasswordService,
    @Inject(TokenService) private readonly tokens: TokenService,
  ) {}

  // ───────────── Login ─────────────

  async login(username: string, password: string, meta: ClientMeta): Promise<AuthResult> {
    const { rows } = await this.db.query<UserRow>(
      `SELECT ${USER_COLUMNS} FROM users u WHERE lower(u.username) = lower($1) LIMIT 2`,
      [username],
    );
    // Lebih dari satu baris = username ambigu (huruf besar/kecil). Tolak, jangan menebak.
    const user = rows.length === 1 ? rows[0] : undefined;

    if (!user || user.account_status === 'INACTIVE') {
      await this.passwords.verifyDummy(password);
      throw invalidCredentials();
    }

    if (user.locked_until && user.locked_until.getTime() > Date.now()) {
      const retryAfterSeconds = Math.ceil((user.locked_until.getTime() - Date.now()) / 1000);
      throw authError(
        HttpStatus.TOO_MANY_REQUESTS,
        'ACCOUNT_TEMPORARILY_LOCKED',
        `Terlalu banyak percobaan gagal. Coba lagi dalam ${Math.ceil(retryAfterSeconds / 60)} menit.`,
        { retryAfterSeconds },
      );
    }

    if (!(await this.passwords.verify(password, user.password_hash))) {
      await this.registerFailure(this.db, user, 'auth.login_failed', meta);
      throw invalidCredentials();
    }

    return this.db.transaction(async (tx) => {
      // Kunci baris pengguna agar dua login bersamaan tidak saling bentrok (satu sesi aktif per akun).
      await tx.query('SELECT id FROM users WHERE id = $1 FOR UPDATE', [user.id]);
      await tx.query(
        `UPDATE users SET failed_login_attempts = 0, account_status = 'ACTIVE', locked_until = NULL,
           last_login_at = now(), updated_at = now() WHERE id = $1`,
        [user.id],
      );
      await tx.query(
        `UPDATE user_sessions SET revoked_at = now(), revoke_reason = 'replaced_by_new_login'
          WHERE user_id = $1 AND revoked_at IS NULL`,
        [user.id],
      );
      const result = await this.openSession(tx, user, meta);
      await this.audit(tx, user, 'auth.login', { sessionId: result.sessionId }, meta);
      return result.auth;
    });
  }

  // ───────────── Refresh (rotasi token) ─────────────

  async refresh(refreshToken: string, meta: ClientMeta): Promise<AuthResult> {
    const hash = this.tokens.hashRefreshToken(refreshToken);

    type Outcome = { ok: AuthResult } | { fail: string };
    const outcome = await this.db.transaction<Outcome>(async (tx) => {
      // Kunci akunnya dulu, seperti saat login, supaya dua permintaan bersamaan tidak menghasilkan dua sesi aktif.
      await tx.query('SELECT id FROM users WHERE id = (SELECT user_id FROM user_sessions WHERE refresh_token_hash = $1) FOR UPDATE', [hash]);
      const { rows } = await tx.query<
        UserRow & {
          session_id: string;
          revoked_at: Date | null;
          revoke_reason: string | null;
          expires_at: Date;
          last_activity_at: Date;
          revoked_age_seconds: number | null;
        }
      >(
        `SELECT ${USER_COLUMNS}, s.id AS session_id, s.revoked_at, s.revoke_reason, s.expires_at, s.last_activity_at,
                EXTRACT(EPOCH FROM (now() - s.revoked_at))::float AS revoked_age_seconds
           FROM user_sessions s JOIN users u ON u.id = s.user_id
          WHERE s.refresh_token_hash = $1
          FOR UPDATE OF s`,
        [hash],
      );
      const row = rows[0];
      if (!row) return { fail: 'unknown' };

      if (row.revoked_at) {
        const rotated = row.revoke_reason === 'rotated';
        const recent = (row.revoked_age_seconds ?? 0) <= ROTATION_GRACE_SECONDS;
        if (rotated && recent && row.account_status !== 'INACTIVE' && (await this.successorAlive(tx, row.session_id))) {
          // Sesi penerusnya digantikan, jadi tetap satu sesi aktif per akun.
          await tx.query(
            `UPDATE user_sessions SET revoked_at = clock_timestamp(), revoke_reason = 'rotated' WHERE user_id = $1 AND revoked_at IS NULL`,
            [row.id],
          );
          return { ok: (await this.openSession(tx, row, meta)).auth };
        }
        if (rotated && !recent) {
          // Token lama dipakai lagi setelah dirotasi: kemungkinan dicuri. Matikan semua sesi akun ini.
          await tx.query(
            `UPDATE user_sessions SET revoked_at = now(), revoke_reason = 'reuse_detected'
              WHERE user_id = $1 AND revoked_at IS NULL`,
            [row.id],
          );
          await this.audit(tx, row, 'auth.refresh_reuse_detected', { sessionId: row.session_id }, meta);
        }
        return { fail: 'revoked' };
      }

      const now = Date.now();
      const idleMs = now - row.last_activity_at.getTime();
      const dead =
        row.account_status === 'INACTIVE'
          ? 'user_inactive'
          : row.expires_at.getTime() <= now
            ? 'expired'
            : idleMs > inactivityMs(this.config, row.role)
              ? 'inactivity_timeout'
              : null;
      if (dead) {
        await tx.query(
          `UPDATE user_sessions SET revoked_at = now(), revoke_reason = $2 WHERE id = $1`,
          [row.session_id, dead],
        );
        return { fail: dead };
      }

      await tx.query(
        `UPDATE user_sessions SET revoked_at = clock_timestamp(), revoke_reason = 'rotated' WHERE id = $1`,
        [row.session_id],
      );
      const result = await this.openSession(tx, row, meta);
      return { ok: result.auth };
    });

    if ('fail' in outcome) {
      throw authError(HttpStatus.UNAUTHORIZED, 'SESSION_INVALID', 'Sesi berakhir, silakan login kembali');
    }
    return outcome.ok;
  }

  // ───────────── Logout ─────────────

  /** Mengakhiri sesi milik refresh token ini. Selalu aman dipanggil; tidak error bila sesi tidak ada. */
  async logout(refreshToken: string | undefined, meta: ClientMeta): Promise<void> {
    if (!refreshToken) return;
    const hash = this.tokens.hashRefreshToken(refreshToken);
    await this.db.transaction(async (tx) => {
      const { rows } = await tx.query<UserRow & { session_id: string }>(
        `UPDATE user_sessions s SET revoked_at = now(), revoke_reason = 'logout'
           FROM users u
          WHERE s.refresh_token_hash = $1 AND s.revoked_at IS NULL AND u.id = s.user_id
          RETURNING ${USER_COLUMNS}, s.id AS session_id`,
        [hash],
      );
      if (rows[0]) await this.audit(tx, rows[0], 'auth.logout', { sessionId: rows[0].session_id }, meta);
    });
  }

  // ───────────── Profil & ganti password ─────────────

  async me(userId: string): Promise<PublicUser> {
    const { rows } = await this.db.query<UserRow>(`SELECT ${USER_COLUMNS} FROM users u WHERE u.id = $1`, [userId]);
    if (!rows[0]) throw authError(HttpStatus.UNAUTHORIZED, 'SESSION_INVALID', 'Sesi berakhir, silakan login kembali');
    return toPublicUser(rows[0]);
  }

  async changePassword(
    userId: string,
    sessionId: string,
    currentPassword: string,
    newPassword: string,
    meta: ClientMeta,
  ): Promise<PublicUser> {
    const { rows } = await this.db.query<UserRow>(`SELECT ${USER_COLUMNS} FROM users u WHERE u.id = $1`, [userId]);
    const user = rows[0];
    if (!user) throw authError(HttpStatus.UNAUTHORIZED, 'SESSION_INVALID', 'Sesi berakhir, silakan login kembali');

    if (!(await this.passwords.verify(currentPassword, user.password_hash))) {
      // Percobaan salah di sini ikut dihitung, supaya token curian tidak bisa dipakai menebak password.
      await this.registerFailure(this.db, user, 'auth.change_password_failed', meta);
      throw authError(HttpStatus.BAD_REQUEST, 'WRONG_CURRENT_PASSWORD', 'Password saat ini salah');
    }

    const newHash = await this.passwords.hash(newPassword);
    return this.db.transaction(async (tx) => {
      const updated = await tx.query<UserRow>(
        `UPDATE users u SET password_hash = $2, must_change_password = false, failed_login_attempts = 0,
           updated_at = now() WHERE u.id = $1 RETURNING ${USER_COLUMNS}`,
        [userId, newHash],
      );
      // Sesi lain (bila ada) diakhiri; sesi yang sedang dipakai tetap berjalan.
      await tx.query(
        `UPDATE user_sessions SET revoked_at = now(), revoke_reason = 'password_changed'
          WHERE user_id = $1 AND revoked_at IS NULL AND id <> $2`,
        [userId, sessionId],
      );
      // Token lama yang masih dalam masa toleransi ikut hangus.
      await tx.query(
        `UPDATE user_sessions SET revoke_reason = 'password_changed'
          WHERE user_id = $1 AND revoke_reason = 'rotated' AND revoked_at > now() - make_interval(secs => $2)`,
        [userId, ROTATION_GRACE_SECONDS],
      );
      await this.audit(tx, user, 'auth.password_changed', {}, meta);
      return toPublicUser(updated.rows[0]);
    });
  }

  // ───────────── Internal ─────────────

  /**
   * Token lama hanya boleh dipakai bila rantai sesinya masih hidup: ada penerus yang aktif, dan tidak satu pun
   * penerus yang diakhiri karena logout, login di perangkat lain, ganti atau reset password. Urutan waktunya
   * memakai clock_timestamp(), karena now() adalah waktu mulai transaksi dan bisa terbalik saat antre kunci.
   */
  private async successorAlive(tx: Queryable, sessionId: string): Promise<boolean> {
    const { rows } = await tx.query<{ alive: boolean | null }>(
      `SELECT bool_or(n.revoked_at IS NULL) AND bool_and(n.revoked_at IS NULL OR n.revoke_reason = 'rotated') alive
         FROM user_sessions s JOIN user_sessions n ON n.user_id = s.user_id AND n.id <> s.id AND n.created_at >= s.revoked_at
        WHERE s.id = $1`,
      [sessionId],
    );
    return rows[0]?.alive === true;
  }

  private async openSession(tx: Queryable, user: UserRow, meta: ClientMeta) {
    const refreshToken = this.tokens.newRefreshToken();
    const { rows } = await tx.query<{ id: string }>(
      `INSERT INTO user_sessions (user_id, refresh_token_hash, ip_address, user_agent, expires_at, created_at)
       VALUES ($1, $2, $3, $4, now() + make_interval(secs => $5), clock_timestamp())
       RETURNING id`,
      [
        user.id,
        this.tokens.hashRefreshToken(refreshToken),
        meta.ip ?? null,
        meta.userAgent?.slice(0, 255) ?? null,
        this.config.SESSION_MAX_AGE_SECONDS,
      ],
    );
    const sessionId = rows[0].id;
    const accessToken = await this.tokens.signAccess({ userId: user.id, sessionId, role: user.role });
    return {
      sessionId,
      auth: {
        accessToken,
        expiresInSeconds: this.config.ACCESS_TOKEN_TTL_SECONDS,
        refreshToken,
        user: toPublicUser(user),
      } satisfies AuthResult,
    };
  }

  /** Menambah hitungan gagal secara atomik dan mengunci akun bila batas tercapai. */
  private async registerFailure(db: Queryable, user: UserRow, action: string, meta: ClientMeta): Promise<void> {
    const { rows } = await db.query<{ failed_login_attempts: number; account_status: string }>(
      `UPDATE users SET
         failed_login_attempts = failed_login_attempts + 1,
         account_status = CASE WHEN failed_login_attempts + 1 >= $2 THEN 'LOCKED'::"AccountStatus" ELSE account_status END,
         locked_until = CASE WHEN failed_login_attempts + 1 >= $2 THEN now() + make_interval(secs => $3) ELSE locked_until END,
         updated_at = now()
       WHERE id = $1
       RETURNING failed_login_attempts, account_status`,
      [user.id, this.config.LOGIN_MAX_ATTEMPTS, this.config.LOGIN_LOCK_SECONDS],
    );
    const locked = rows[0]?.account_status === 'LOCKED';
    await this.audit(db, user, action, { attempts: rows[0]?.failed_login_attempts, locked }, meta);
  }

  private audit(db: Queryable, user: UserRow, action: string, detail: object, meta: ClientMeta) {
    return db.query(
      `INSERT INTO audit_logs (business_id, actor_user_id, action, entity_type, entity_id, new_values, ip_address)
       VALUES ($1, $2, $3, 'user', $4, $5::jsonb, $6)`,
      [user.business_id, user.id, action, user.id, JSON.stringify(detail), meta.ip ?? null],
    );
  }
}
