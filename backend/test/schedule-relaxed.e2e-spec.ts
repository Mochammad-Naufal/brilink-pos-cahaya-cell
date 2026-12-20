// Tes sakelar SCHEDULE_ENFORCED=false: kasir tanpa jadwal tetap bisa absen dan buka shift (masa uji).
// Berkas terpisah karena konfigurasi dibaca saat aplikasi dibuat.
import { randomBytes } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import bcrypt from 'bcryptjs';
import pg from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';

const url = process.env.TEST_DATABASE_URL;
const PASSWORD = 'PasswordUji-12345';
const rand = () => randomBytes(4).toString('hex');

describe.skipIf(!url)('Jadwal dilonggarkan (SCHEDULE_ENFORCED=false)', () => {
  let app: INestApplication;
  let pool: pg.Pool;
  let owner: string;
  const http = () => app.getHttpServer();
  const as = (t: string) => ({ Authorization: `Bearer ${t}` });
  const loginAs = async (username: string) => (await request(http()).post('/api/v1/auth/login').send({ username, password: PASSWORD })).body.accessToken as string;

  beforeAll(async () => {
    Object.assign(process.env, { DATABASE_URL: url, JWT_ACCESS_SECRET: 'kunci-uji-operasional-minimal-32-karakter-12', BCRYPT_COST: '4', SCHEDULE_ENFORCED: 'false' });
    pool = new pg.Pool({ connectionString: url, max: 3 });
    const businessId = (await pool.query(`SELECT id FROM businesses LIMIT 1`)).rows[0].id;
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
    const username = `o_${rand()}`;
    await pool.query(
      `INSERT INTO users (business_id, username, full_name, role, password_hash, must_change_password, updated_at) VALUES ($1, $2, 'Owner Uji', 'OWNER', $3, false, now())`,
      [businessId, username, await bcrypt.hash(PASSWORD, 4)],
    );
    owner = await loginAs(username);
  });
  afterAll(async () => {
    delete process.env.SCHEDULE_ENFORCED;
    await app?.close();
    await pool?.end();
  });

  it('kasir tanpa jadwal boleh buka shift: jadwal dadakan 8 jam dibuat, kehadiran tercatat tepat waktu, jejak audit ada', async () => {
    const username = `k_${rand()}`;
    const created = await request(http()).post('/api/v1/settings/cashiers').set(as(owner)).send({ fullName: `Kasir ${username}`, username, openingCash: 500_000 }).expect(201);
    const id = created.body.cashier.id as string;
    await pool.query(`UPDATE users SET password_hash = $2, must_change_password = false WHERE id = $1`, [id, await bcrypt.hash(PASSWORD, 4)]);
    const token = await loginAs(username);

    const sched = await request(http()).get('/api/v1/cashier/schedule').set(as(token)).expect(200);
    expect(sched.body.canOpen).toBe(true);
    await request(http()).post('/api/v1/cashier/shift/open').set(as(token)).expect(201);

    const a = (await pool.query(`SELECT source, start_at, end_at, name FROM shift_assignments WHERE cashier_user_id = $1`, [id])).rows;
    expect(a).toHaveLength(1);
    expect(a[0].source).toBe('AD_HOC');
    expect((a[0].end_at.getTime() - a[0].start_at.getTime()) / 3_600_000).toBeCloseTo(8, 1);
    const att = (await pool.query(`SELECT late_minutes FROM attendances WHERE cashier_user_id = $1`, [id])).rows;
    expect(att).toEqual([{ late_minutes: 0 }]);
    expect((await pool.query(`SELECT 1 FROM audit_logs WHERE actor_user_id = $1 AND action = 'schedule.relaxed'`, [id])).rowCount).toBe(1);
    // shift sudah berjalan: tidak bisa dibuka dua kali
    await request(http()).post('/api/v1/cashier/shift/open').set(as(token)).expect(409);
  });
});
