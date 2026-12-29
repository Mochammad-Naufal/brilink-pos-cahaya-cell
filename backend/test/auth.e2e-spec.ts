// Tes alur auth ke database PostgreSQL sungguhan. Hanya berjalan bila TEST_DATABASE_URL diisi
// (database uji yang sudah dimigrasi dan di-seed demo). Database uji boleh dikotori; user uji
// dibuat dengan nama acak dan tidak dihapus (jejak audit sengaja tidak bisa dihapus).
import { randomBytes } from 'node:crypto';
import { Controller, Get, type INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import bcrypt from 'bcryptjs';
import { SignJWT } from 'jose';
import pg from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { Roles } from '../src/auth/auth.decorators.js';
import { AppModule } from '../src/app.module.js';
import { DatabaseService } from '../src/database/database.service.js';
import { configureApp } from '../src/app.setup.js';

const url = process.env.TEST_DATABASE_URL;
const SECRET = 'kunci-uji-auth-minimal-32-karakter-aman-1234';
const PASSWORD = 'PasswordUji-12345';

@Controller('probe')
class ProbeController {
  @Get('any') any() {
    return { ok: true };
  }
  @Roles('OWNER') @Get('owner') owner() {
    return { ok: true };
  }
  @Roles('CASHIER') @Get('cashier') cashier() {
    return { ok: true };
  }
}

describe.skipIf(!url)('Auth (e2e)', () => {
  let app: INestApplication;
  let pool: pg.Pool;
  let businessId: string;
  let outletId: string;
  const server = () => app.getHttpServer();

  beforeAll(async () => {
    Object.assign(process.env, {
      DATABASE_URL: url,
      JWT_ACCESS_SECRET: SECRET,
      BCRYPT_COST: '4',
      LOGIN_MAX_ATTEMPTS: '3',
      LOGIN_LOCK_SECONDS: '900',
      SESSION_INACTIVITY_SECONDS: '28800',
    });
    pool = new pg.Pool({ connectionString: url, max: 2 });
    businessId = (await pool.query(`SELECT id FROM businesses LIMIT 1`)).rows[0].id;
    outletId = (await pool.query(`SELECT id FROM outlets LIMIT 1`)).rows[0].id;
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
      controllers: [ProbeController],
    }).compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
  });
  afterAll(async () => {
    await app.close();
    await pool.end();
  });

  async function makeUser(opts: { role?: 'OWNER' | 'CASHIER'; mustChange?: boolean } = {}) {
    const role = opts.role ?? 'CASHIER';
    const username = `t_${randomBytes(5).toString('hex')}`;
    const { rows } = await pool.query(
      `INSERT INTO users (business_id, outlet_id, username, full_name, role, password_hash, must_change_password, updated_at)
       VALUES ($1, $2, $3, 'Pengguna Uji', $4::"UserRole", $5, $6, now()) RETURNING id`,
      [businessId, role === 'CASHIER' ? outletId : null, username, role, await bcrypt.hash(PASSWORD, 4), opts.mustChange ?? false],
    );
    return { id: rows[0].id as string, username };
  }

  const login = (agent: ReturnType<typeof request.agent> | typeof request, username: string, password = PASSWORD) =>
    (agent === request ? request(server()) : (agent as ReturnType<typeof request.agent>))
      .post('/api/v1/auth/login')
      .send({ username, password });

  const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });
  const cookieOf = (res: request.Response) => (res.headers['set-cookie'] as unknown as string[] | undefined)?.[0] ?? '';

  it('login sukses: token, data pengguna, cookie refresh aman, tanpa hash password', async () => {
    const u = await makeUser();
    const res = await login(request, u.username).expect(200);
    expect(res.body.accessToken).toBeTruthy();
    expect(res.body.user).toMatchObject({ id: u.id, username: u.username, role: 'CASHIER', mustChangePassword: false });
    expect(JSON.stringify(res.body)).not.toMatch(/hash|\$2[aby]\$/);
    expect(res.body.refreshToken).toBeUndefined();
    const cookie = cookieOf(res);
    expect(cookie).toMatch(/brilink_refresh=/);
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toMatch(/SameSite=Strict/i);
    expect(cookie).toMatch(/Path=\/api\/v1\/auth/);
    expect(res.headers['cache-control']).toMatch(/no-store/);
  });

  it('refresh token mentah tidak pernah disimpan di database (hanya hash)', async () => {
    const u = await makeUser();
    const res = await login(request, u.username).expect(200);
    const raw = /brilink_refresh=([^;]+)/.exec(cookieOf(res))![1];
    const { rows } = await pool.query(`SELECT refresh_token_hash FROM user_sessions WHERE user_id = $1`, [u.id]);
    expect(rows[0].refresh_token_hash).not.toContain(raw);
    expect(rows[0].refresh_token_hash).toMatch(/^[0-9a-f]{64}$/);
  });

  it('username tidak peka huruf besar/kecil', async () => {
    const u = await makeUser();
    await login(request, u.username.toUpperCase()).expect(200);
  });

  it('password salah dan username tidak ada memberi jawaban yang sama persis', async () => {
    const u = await makeUser();
    const wrong = await login(request, u.username, 'salah-banget').expect(401);
    const unknown = await login(request, 'tidak_ada_user_ini').expect(401);
    expect(wrong.body).toEqual(unknown.body);
    expect(wrong.body.code).toBe('INVALID_CREDENTIALS');
  });

  it('akun nonaktif tidak bisa login dan token lamanya langsung mati', async () => {
    const u = await makeUser();
    const res = await login(request, u.username).expect(200);
    await request(server()).get('/api/v1/probe/any').set(bearer(res.body.accessToken)).expect(200);
    await pool.query(`UPDATE users SET account_status = 'INACTIVE' WHERE id = $1`, [u.id]);
    await request(server()).get('/api/v1/probe/any').set(bearer(res.body.accessToken)).expect(401);
    await login(request, u.username).expect(401);
  });

  it('akun terkunci setelah gagal berturut-turut, lalu pulih setelah masa kunci lewat', async () => {
    const u = await makeUser();
    for (let i = 0; i < 3; i++) await login(request, u.username, 'salah').expect(401);
    const locked = await login(request, u.username).expect(429); // password benar pun ditolak
    expect(locked.body.code).toBe('ACCOUNT_TEMPORARILY_LOCKED');
    expect(locked.body.retryAfterSeconds).toBeGreaterThan(0);
    await pool.query(`UPDATE users SET locked_until = now() - interval '1 second' WHERE id = $1`, [u.id]);
    await login(request, u.username).expect(200);
    const { rows } = await pool.query(`SELECT failed_login_attempts, account_status, locked_until FROM users WHERE id = $1`, [u.id]);
    expect(rows[0]).toMatchObject({ failed_login_attempts: 0, account_status: 'ACTIVE', locked_until: null });
  });

  it('endpoint terlindungi menolak request tanpa token, token rusak, dan token palsu', async () => {
    await request(server()).get('/api/v1/auth/me').expect(401);
    await request(server()).get('/api/v1/auth/me').set(bearer('bukan.token.sah')).expect(401);
    const forged = await new SignJWT({ sid: '00000000-0000-0000-0000-000000000000', role: 'OWNER' })
      .setProtectedHeader({ alg: 'HS256' })
      .setSubject('00000000-0000-0000-0000-000000000000')
      .setIssuer('brilink-pos-api')
      .setAudience('brilink-pos-web')
      .setExpirationTime('5m')
      .sign(new TextEncoder().encode('kunci-yang-salah-kunci-yang-salah-kunci-salah'));
    const res = await request(server()).get('/api/v1/probe/any').set(bearer(forged)).expect(401);
    expect(res.body.code).toBe('TOKEN_INVALID');
  });

  it('token dengan peran yang sudah tidak cocok di database ditolak', async () => {
    const u = await makeUser({ role: 'CASHIER' });
    const res = await login(request, u.username).expect(200);
    // Token ditandatangani benar tetapi mengaku OWNER, padahal sesinya milik KASIR.
    const session = (await pool.query(`SELECT id FROM user_sessions WHERE user_id = $1 AND revoked_at IS NULL`, [u.id])).rows[0].id;
    const upgraded = await new SignJWT({ sid: session, role: 'OWNER' })
      .setProtectedHeader({ alg: 'HS256' })
      .setSubject(u.id)
      .setIssuer('brilink-pos-api')
      .setAudience('brilink-pos-web')
      .setExpirationTime('5m')
      .sign(new TextEncoder().encode(SECRET));
    await request(server()).get('/api/v1/probe/owner').set(bearer(upgraded)).expect(401);
    expect(res.body.accessToken).toBeTruthy();
  });

  it('pembatasan peran: kasir tidak boleh masuk endpoint Owner, dan sebaliknya', async () => {
    const cashier = await makeUser({ role: 'CASHIER' });
    const owner = await makeUser({ role: 'OWNER' });
    const c = (await login(request, cashier.username).expect(200)).body.accessToken;
    const o = (await login(request, owner.username).expect(200)).body.accessToken;
    const denied = await request(server()).get('/api/v1/probe/owner').set(bearer(c)).expect(403);
    expect(denied.body.code).toBe('FORBIDDEN_ROLE');
    await request(server()).get('/api/v1/probe/owner').set(bearer(o)).expect(200);
    await request(server()).get('/api/v1/probe/cashier').set(bearer(c)).expect(200);
    await request(server()).get('/api/v1/probe/cashier').set(bearer(o)).expect(403);
    await request(server()).get('/api/v1/probe/any').set(bearer(c)).expect(200);
  });

  it('wajib ganti password: endpoint lain terkunci sampai password diganti', async () => {
    const u = await makeUser({ role: 'OWNER', mustChange: true });
    const t = (await login(request, u.username).expect(200)).body;
    expect(t.user.mustChangePassword).toBe(true);
    const blocked = await request(server()).get('/api/v1/probe/any').set(bearer(t.accessToken)).expect(403);
    expect(blocked.body.code).toBe('PASSWORD_CHANGE_REQUIRED');
    await request(server()).get('/api/v1/auth/me').set(bearer(t.accessToken)).expect(200);

    const wrong = await request(server())
      .post('/api/v1/auth/change-password').set(bearer(t.accessToken))
      .send({ currentPassword: 'bukan-yang-benar', newPassword: 'PasswordBaru-98765' }).expect(400);
    expect(wrong.body.code).toBe('WRONG_CURRENT_PASSWORD');

    await request(server()).post('/api/v1/auth/change-password').set(bearer(t.accessToken))
      .send({ currentPassword: PASSWORD, newPassword: 'pendek' }).expect(400);
    await request(server()).post('/api/v1/auth/change-password').set(bearer(t.accessToken))
      .send({ currentPassword: PASSWORD, newPassword: PASSWORD }).expect(400);

    const ok = await request(server()).post('/api/v1/auth/change-password').set(bearer(t.accessToken))
      .send({ currentPassword: PASSWORD, newPassword: 'PasswordBaru-98765' }).expect(200);
    expect(ok.body.user.mustChangePassword).toBe(false);
    await request(server()).get('/api/v1/probe/any').set(bearer(t.accessToken)).expect(200);
    await login(request, u.username, PASSWORD).expect(401);
    await login(request, u.username, 'PasswordBaru-98765').expect(200);
  });

  it('validasi input: field kurang atau berlebih ditolak', async () => {
    await request(server()).post('/api/v1/auth/login').send({}).expect(400);
    await request(server()).post('/api/v1/auth/login').send({ username: 'a', password: 'b', role: 'OWNER' }).expect(400);
  });

  it('satu sesi aktif per akun: login baru mematikan sesi lama', async () => {
    const u = await makeUser();
    const a = request.agent(server());
    const b = request.agent(server());
    const first = (await login(a, u.username).expect(200)).body.accessToken;
    const second = (await login(b, u.username).expect(200)).body.accessToken;
    const old = await request(server()).get('/api/v1/probe/any').set(bearer(first)).expect(401);
    expect(old.body.code).toBe('SESSION_INVALID');
    await request(server()).get('/api/v1/probe/any').set(bearer(second)).expect(200);
    await a.post('/api/v1/auth/refresh').expect(401); // refresh sesi lama juga gagal
  });

  it('refresh: memberi access token baru dan merotasi refresh token', async () => {
    const u = await makeUser();
    const agent = request.agent(server());
    await login(agent, u.username).expect(200);
    const r = await agent.post('/api/v1/auth/refresh').expect(200);
    expect(r.body.accessToken).toBeTruthy();
    expect(cookieOf(r)).toMatch(/brilink_refresh=/);
    await request(server()).get('/api/v1/probe/any').set(bearer(r.body.accessToken)).expect(200);
    const active = await pool.query(`SELECT count(*)::int AS n FROM user_sessions WHERE user_id = $1 AND revoked_at IS NULL`, [u.id]);
    expect(active.rows[0].n).toBe(1);
  });

  it('refresh tanpa cookie ditolak', async () => {
    await request(server()).post('/api/v1/auth/refresh').expect(401);
  });

  it('token refresh lama dipakai ulang setelah dirotasi: seluruh sesi dimatikan (kemungkinan dicuri)', async () => {
    const u = await makeUser();
    const agent = request.agent(server());
    const loginRes = await login(agent, u.username).expect(200);
    const stolen = cookieOf(loginRes).split(';')[0];
    const rotated = await agent.post('/api/v1/auth/refresh').expect(200);

    // Di luar masa toleransi: dianggap pencurian, semua sesi mati.
    await pool.query(`UPDATE user_sessions SET revoked_at = now() - interval '61 seconds' WHERE user_id = $1 AND revoke_reason = 'rotated'`, [u.id]);
    await request(server()).post('/api/v1/auth/refresh').set('Cookie', stolen).expect(401);
    await request(server()).get('/api/v1/probe/any').set(bearer(rotated.body.accessToken)).expect(401);
    const { rows } = await pool.query(`SELECT revoke_reason FROM user_sessions WHERE user_id = $1 AND revoke_reason = 'reuse_detected'`, [u.id]);
    expect(rows).toHaveLength(1);
  });

  describe('token lama dalam masa toleransi (jawaban token baru hilang di HP)', () => {
    const refreshWith = (cookie: string) => request(server()).post('/api/v1/auth/refresh').set('Cookie', cookie);
    const rotatedOnce = async () => {
      const u = await makeUser();
      const agent = request.agent(server());
      const old = cookieOf(await login(agent, u.username).expect(200)).split(';')[0];
      const next = await agent.post('/api/v1/auth/refresh').expect(200);
      return { u, agent, old, next: next.body.accessToken as string };
    };

    it('diterima, dan tetap hanya satu sesi yang aktif', async () => {
      const { u, old, next } = await rotatedOnce();
      const again = await refreshWith(old).expect(200);
      await request(server()).get('/api/v1/probe/any').set(bearer(again.body.accessToken)).expect(200);
      await request(server()).get('/api/v1/probe/any').set(bearer(next)).expect(401);
      const { rows } = await pool.query(`SELECT count(*)::int n FROM user_sessions WHERE user_id = $1 AND revoked_at IS NULL`, [u.id]);
      expect(rows[0].n).toBe(1);
    });

    it('beberapa permintaan bersamaan: semua diterima, satu sesi aktif', async () => {
      const u = await makeUser();
      const old = cookieOf(await login(request, u.username).expect(200)).split(';')[0];
      const res = await Promise.all([1, 2, 3, 4].map(() => refreshWith(old)));
      expect(res.map((r) => r.status)).toEqual([200, 200, 200, 200]);
      const { rows } = await pool.query(`SELECT count(*)::int n FROM user_sessions WHERE user_id = $1 AND revoked_at IS NULL`, [u.id]);
      expect(rows[0].n).toBe(1);
    });

    it('ditolak setelah logout, login di perangkat lain, atau ganti password', async () => {
      const a = await rotatedOnce();
      await a.agent.post('/api/v1/auth/logout').expect(204);
      await refreshWith(a.old).expect(401);

      const b = await rotatedOnce();
      const other = (await login(request, b.u.username).expect(200)).body.accessToken;
      await refreshWith(b.old).expect(401);
      await request(server()).get('/api/v1/probe/any').set(bearer(other)).expect(200); // perangkat baru tidak terganggu

      const c = await rotatedOnce();
      await request(server()).post('/api/v1/auth/change-password').set(bearer(c.next))
        .send({ currentPassword: PASSWORD, newPassword: 'PasswordBaru-98765' }).expect(200);
      await refreshWith(c.old).expect(401);
      await request(server()).get('/api/v1/probe/any').set(bearer(c.next)).expect(200);
    });
  });

  it('gangguan database saat refresh tidak menghapus tanda login', async () => {
    const u = await makeUser();
    const cookie = cookieOf(await login(request, u.username).expect(200)).split(';')[0];
    const db = app.get(DatabaseService);
    const spy = vi.spyOn(db, 'transaction').mockRejectedValueOnce(new Error('database belum bangun'));
    const down = await request(server()).post('/api/v1/auth/refresh').set('Cookie', cookie).expect(500);
    expect(cookieOf(down)).toBe('');
    spy.mockRestore();
    await request(server()).post('/api/v1/auth/refresh').set('Cookie', cookie).expect(200);
    const gone = await request(server()).post('/api/v1/auth/refresh').set('Cookie', 'brilink_refresh=tidak-dikenal').expect(401);
    expect(cookieOf(gone)).toMatch(/brilink_refresh=;/);
  });

  it('Owner tetap masuk selama belum 7 hari tidak dibuka', async () => {
    const u = await makeUser({ role: 'OWNER' });
    const agent = request.agent(server());
    const t = (await login(agent, u.username).expect(200)).body.accessToken;
    const idle = (span: string) => pool.query(`UPDATE user_sessions SET last_activity_at = now() - $2::interval WHERE user_id = $1 AND revoked_at IS NULL`, [u.id, span]);
    await idle('6 days');
    await request(server()).get('/api/v1/probe/owner').set(bearer(t)).expect(200);
    await idle('6 days');
    await agent.post('/api/v1/auth/refresh').expect(200);
    await idle('8 days');
    await agent.post('/api/v1/auth/refresh').expect(401);
  });

  it('sesi kasir mati bila tidak aktif melewati batas (8 jam)', async () => {
    const u = await makeUser();
    const agent = request.agent(server());
    const t = (await login(agent, u.username).expect(200)).body.accessToken;
    await pool.query(`UPDATE user_sessions SET last_activity_at = now() - interval '9 hours' WHERE user_id = $1`, [u.id]);
    await request(server()).get('/api/v1/probe/any').set(bearer(t)).expect(401);
    await agent.post('/api/v1/auth/refresh').expect(401);
  });

  it('logout: sesi dicabut, cookie dihapus, token tidak berlaku lagi', async () => {
    const u = await makeUser();
    const agent = request.agent(server());
    const t = (await login(agent, u.username).expect(200)).body.accessToken;
    const out = await agent.post('/api/v1/auth/logout').expect(204);
    expect(cookieOf(out)).toMatch(/brilink_refresh=;/);
    await request(server()).get('/api/v1/probe/any').set(bearer(t)).expect(401);
    await agent.post('/api/v1/auth/refresh').expect(401);
    await request(server()).post('/api/v1/auth/logout').expect(204); // aman dipanggil tanpa sesi
  });

  it('kejadian penting tercatat di audit log', async () => {
    const u = await makeUser();
    await login(request, u.username, 'salah').expect(401);
    const agent = request.agent(server());
    await login(agent, u.username).expect(200);
    await agent.post('/api/v1/auth/logout').expect(204);
    const { rows } = await pool.query(`SELECT action FROM audit_logs WHERE actor_user_id = $1 ORDER BY created_at`, [u.id]);
    expect(rows.map((r) => r.action)).toEqual(['auth.login_failed', 'auth.login', 'auth.logout']);
    const sensitive = await pool.query(`SELECT 1 FROM audit_logs WHERE actor_user_id = $1 AND new_values::text ILIKE ANY (ARRAY['%password%', '%token%'])`, [u.id]);
    expect(sensitive.rowCount).toBe(0);
  });

  describe('lupa password kasir', () => {
    const forgot = (username: string) => request(server()).post('/api/v1/auth/forgot-password').send({ username });
    const open = async (id: string) => (await pool.query(`SELECT count(*)::int n FROM password_reset_requests WHERE user_id = $1 AND resolved_at IS NULL`, [id])).rows[0].n as number;

    it('mencatat satu permintaan terbuka per kasir dan menjawab sama untuk username tak dikenal', async () => {
      const u = await makeUser();
      const a = await forgot(u.username).expect(202);
      await forgot(u.username.toUpperCase()).expect(202); // huruf besar/kecil tidak dibedakan, tidak menumpuk
      expect(await open(u.id)).toBe(1);
      const unknown = await forgot(`tidak_ada_${randomBytes(4).toString('hex')}`).expect(202);
      expect(unknown.body).toEqual(a.body);
      const audit = await pool.query(`SELECT action FROM audit_logs WHERE actor_user_id = $1 AND action = 'auth.password_reset_requested'`, [u.id]);
      expect(audit.rowCount).toBe(1);
    });

    it('akun Owner tidak bisa meminta lewat jalur ini, tetapi jawabannya sama', async () => {
      const o = await makeUser({ role: 'OWNER' });
      await forgot(o.username).expect(202);
      expect(await open(o.id)).toBe(0);
    });

    it('dibatasi per username', async () => {
      const u = await makeUser();
      await forgot(u.username).expect(202);
      await forgot(u.username).expect(202);
      await forgot(u.username).expect(202);
      expect((await forgot(u.username).expect(429)).body.code).toBe('TOO_MANY_REQUESTS');
    });
  });
});
