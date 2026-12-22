// Tes jadwal shift, absensi (bersamaan dengan buka shift), izin dadakan, dan tutup shift otomatis ke PostgreSQL sungguhan.
// Hanya berjalan bila TEST_DATABASE_URL diisi. Setiap tes memakai kasir baru agar saling terpisah.
import { randomBytes, randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import bcrypt from 'bcryptjs';
import pg from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { checkIntegrity } from '../scripts/check-integrity.js';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { grantNow } from './helpers/schedule.js';
import { openShift } from './helpers/open-shift.js';

import { deflateSync } from 'node:zlib';
const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc32 = (b: Buffer) => { let c = 0xffffffff; for (const x of b) c = crcTable[(c ^ x) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
const chunk = (type: string, data: Buffer) => { const t = Buffer.from(type, 'latin1'); const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(Buffer.concat([t, data]))); return Buffer.concat([len, t, data, crc]); };
/** PNG polos berukuran w x h (RGB), cukup untuk menguji pembacaan jenis dan dimensi. */
const makePng = (w: number, h: number) => {
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  const raw = Buffer.alloc((w * 3 + 1) * h, 0x7f); for (let y = 0; y < h; y++) raw[y * (w * 3 + 1)] = 0;
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
};
const dataUrl = (b: Buffer, mime = 'image/png') => `data:${mime};base64,${b.toString('base64')}`;


const url = process.env.TEST_DATABASE_URL;
const PASSWORD = 'PasswordUji-12345';
const rand = () => randomBytes(4).toString('hex');
const FAR = '2031-03-15'; // tanggal masa depan yang pasti belum lewat

describe.skipIf(!url)('Jadwal shift dan absensi (e2e)', () => {
  let app: INestApplication;
  let pool: pg.Pool;
  let businessId: string;
  let outletId: string;
  let ownerId: string;
  let owner: string;
  const http = () => app.getHttpServer();
  const as = (t: string) => ({ Authorization: `Bearer ${t}` });
  const ownerGet = (path: string) => request(http()).get(`/api/v1/owner/${path}`).set(as(owner));
  const ownerPost = (path: string, body: object) => request(http()).post(`/api/v1/owner/${path}`).set(as(owner)).send(body);

  async function loginAs(username: string) {
    return (await request(http()).post('/api/v1/auth/login').send({ username, password: PASSWORD })).body.accessToken as string;
  }
  async function newCashier() {
    const username = `k_${rand()}`;
    const res = await request(http()).post('/api/v1/settings/cashiers').set(as(owner)).send({ fullName: `Kasir ${username}`, username, openingCash: 500_000 }).expect(201);
    const id = res.body.cashier.id as string;
    await pool.query(`UPDATE users SET password_hash = $2, must_change_password = false WHERE id = $1`, [id, await bcrypt.hash(PASSWORD, 4)]);
    const drawerId = (await pool.query(`SELECT id FROM operational_accounts WHERE cashier_user_id = $1`, [id])).rows[0].id as string;
    const token = await loginAs(username);
    return {
      id, drawerId, token,
      open: () => openShift(http, token),
      shift: () => request(http()).get('/api/v1/cashier/shift').set(as(token)),
      schedule: () => request(http()).get('/api/v1/cashier/schedule').set(as(token)),
      calendar: (q = '') => request(http()).get(`/api/v1/cashier/calendar${q}`).set(as(token)),
      attendance: (q = '') => request(http()).get(`/api/v1/cashier/attendance${q}`).set(as(token)),
      trx: (body: object) => request(http()).post('/api/v1/cashier/transactions').set(as(token)).send({ idempotencyKey: randomUUID(), ...body }),
    };
  }
  async function newTemplate(startTime = '07:00', endTime = '14:00') {
    const res = await ownerPost('shift-templates', { name: `T${rand()}`, startTime, endTime }).expect(201);
    return res.body as { id: string; name: string; startTime: string; endTime: string; crossesMidnight: boolean; isActive: boolean };
  }
  /** Penugasan langsung lewat SQL pada waktu relatif terhadap sekarang (untuk batas waktu yang tidak bisa dibuat lewat API). */
  async function rawAssignment(cashierId: string, startOffset: string, endOffset: string) {
    return grantNow(pool, cashierId, { startOffset, endOffset });
  }
  const range = (from = '2020-01-01', to = '2020-02-01') => `from=${from}&to=${to}`;
  /** Tanggal Jakarta relatif terhadap hari ini (server uji berzona UTC, jadi jangan memakai toISOString mentah). */
  const jakartaDate = (offsetDays = 0) => new Date(Date.now() + 7 * 3_600_000 + offsetDays * 86_400_000).toISOString().slice(0, 10);

  beforeAll(async () => {
    Object.assign(process.env, { DATABASE_URL: url, JWT_ACCESS_SECRET: 'kunci-uji-operasional-minimal-32-karakter-12', BCRYPT_COST: '4' });
    pool = new pg.Pool({ connectionString: url, max: 3 });
    businessId = (await pool.query(`SELECT id FROM businesses LIMIT 1`)).rows[0].id;
    outletId = (await pool.query(`SELECT id FROM outlets LIMIT 1`)).rows[0].id;
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
    const username = `o_${rand()}`;
    ownerId = (await pool.query(
      `INSERT INTO users (business_id, username, full_name, role, password_hash, must_change_password, updated_at) VALUES ($1, $2, 'Owner Uji', 'OWNER', $3, false, now()) RETURNING id`,
      [businessId, username, await bcrypt.hash(PASSWORD, 4)],
    )).rows[0].id;
    owner = await loginAs(username);
  });
  afterAll(async () => {
    expect(await checkIntegrity(pool)).toEqual([]);
    await app?.close();
    await pool?.end();
  });

  it('hak akses: endpoint Owner menolak Kasir (403) dan tanpa token (401); endpoint kasir menolak Owner', async () => {
    const c = await newCashier();
    for (const p of [`shift-templates`, `schedule?${range()}`, `attendance?${range()}`]) {
      await request(http()).get(`/api/v1/owner/${p}`).set(as(c.token)).expect(403);
      await request(http()).get(`/api/v1/owner/${p}`).expect(401);
    }
    await request(http()).post('/api/v1/owner/schedule/ad-hoc').set(as(c.token)).send({ cashierUserId: c.id, note: 'coba' }).expect(403);
    await request(http()).get('/api/v1/cashier/schedule').set(as(owner)).expect(403);
    await request(http()).get('/api/v1/cashier/schedule').expect(401);
  });

  describe('template shift', () => {
    it('dibuat dengan validasi, nama unik per gerai, dan shift lewat tengah malam dikenali', async () => {
      const t = await newTemplate('07:00', '14:00');
      expect(t).toMatchObject({ startTime: '07:00', endTime: '14:00', crossesMidnight: false, isActive: true });
      const night = await newTemplate('22:00', '06:00');
      expect(night.crossesMidnight).toBe(true);
      await ownerPost('shift-templates', { name: t.name.toLowerCase(), startTime: '08:00', endTime: '09:00' }).expect(409);
      await ownerPost('shift-templates', { name: 'Sama', startTime: '08:00', endTime: '08:00' }).expect(400);
      await ownerPost('shift-templates', { name: 'Salah', startTime: '8:00', endTime: '09:00' }).expect(400);
      await ownerPost('shift-templates', { name: 'Salah', startTime: '24:00', endTime: '09:00' }).expect(400);
      await ownerPost('shift-templates', { name: '  ', startTime: '08:00', endTime: '09:00' }).expect(400);
      expect((await ownerGet('shift-templates').expect(200)).body.map((x: { id: string }) => x.id)).toContain(t.id);
    });

    it('diubah dan dinonaktifkan; template nonaktif tidak bisa dipakai menjadwalkan; id aneh = 404', async () => {
      const t = await newTemplate();
      const c = await newCashier();
      const upd = await request(http()).patch(`/api/v1/owner/shift-templates/${t.id}`).set(as(owner)).send({ endTime: '15:00' }).expect(200);
      expect(upd.body.endTime).toBe('15:00');
      await request(http()).patch(`/api/v1/owner/shift-templates/${t.id}`).set(as(owner)).send({ endTime: '07:00' }).expect(400); // sama dengan jam mulai
      await request(http()).patch(`/api/v1/owner/shift-templates/${t.id}`).set(as(owner)).send({}).expect(400);
      await request(http()).patch(`/api/v1/owner/shift-templates/${t.id}`).set(as(owner)).send({ isActive: false }).expect(200);
      expect((await ownerPost('schedule/assignments', { cashierUserId: c.id, templateId: t.id, dates: [FAR] }).expect(409)).body.code).toBe('TEMPLATE_INACTIVE');
      await request(http()).patch(`/api/v1/owner/shift-templates/bukan-uuid`).set(as(owner)).send({ isActive: true }).expect(404);
      await request(http()).patch(`/api/v1/owner/shift-templates/${randomUUID()}`).set(as(owner)).send({ isActive: true }).expect(404);
    });
  });

  describe('penugasan jadwal', () => {
    it('jam dihitung dalam waktu Jakarta, termasuk shift yang melewati tengah malam', async () => {
      const day = await newTemplate('07:00', '14:00');
      const night = await newTemplate('22:00', '06:00');
      const c = await newCashier();
      await ownerPost('schedule/assignments', { cashierUserId: c.id, templateId: day.id, dates: [FAR] }).expect(201);
      await ownerPost('schedule/assignments', { cashierUserId: c.id, templateId: night.id, dates: ['2031-03-16'] }).expect(201);
      const list = (await ownerGet(`schedule?from=${FAR}&to=2031-03-16&cashierUserId=${c.id}`).expect(200)).body.assignments as Array<{ name: string; startAt: string; endAt: string; status: string }>;
      const d = list.find((x) => x.name === day.name)!;
      expect([d.startAt, d.endAt]).toEqual(['2031-03-15T00:00:00.000Z', '2031-03-15T07:00:00.000Z']); // 07.00–14.00 WIB
      const n = list.find((x) => x.name === night.name)!;
      expect([n.startAt, n.endAt]).toEqual(['2031-03-16T15:00:00.000Z', '2031-03-16T23:00:00.000Z']); // 22.00 WIB s.d. 06.00 WIB hari berikutnya
      expect(d.status).toBe('UPCOMING');
    });

    it('tidak boleh tumpang tindih; berdampingan (07-14 lalu 14-21) boleh; kasir lain di slot sama boleh; duplikat ditolak', async () => {
      const a = await newTemplate('07:00', '14:00');
      const b = await newTemplate('14:00', '21:00');
      const overlap = await newTemplate('10:00', '16:00');
      const c1 = await newCashier();
      const c2 = await newCashier();
      await ownerPost('schedule/assignments', { cashierUserId: c1.id, templateId: a.id, dates: [FAR] }).expect(201);
      await ownerPost('schedule/assignments', { cashierUserId: c1.id, templateId: b.id, dates: [FAR] }).expect(201);
      expect((await ownerPost('schedule/assignments', { cashierUserId: c1.id, templateId: overlap.id, dates: [FAR] }).expect(409)).body.code).toBe('SCHEDULE_OVERLAP');
      await ownerPost('schedule/assignments', { cashierUserId: c2.id, templateId: a.id, dates: [FAR] }).expect(201);
      const dup = await ownerPost('schedule/assignments', { cashierUserId: c1.id, templateId: a.id, dates: [FAR] }).expect(409);
      expect(['SCHEDULE_OVERLAP', 'DUPLICATE_ASSIGNMENT']).toContain(dup.body.code);
    });

    it('banyak tanggal sekaligus atomik: satu tanggal lampau membatalkan semuanya; tanggal kembar dalam satu permintaan dilebur', async () => {
      const t = await newTemplate('07:00', '14:00');
      const c = await newCashier();
      const bad = await ownerPost('schedule/assignments', { cashierUserId: c.id, templateId: t.id, dates: ['2031-04-01', '2020-01-01'] }).expect(409);
      expect(bad.body.code).toBe('ASSIGNMENT_PAST');
      expect(((await ownerGet(`schedule?${range('2020-01-01', '2031-04-30')}&cashierUserId=${c.id}`).expect(400)).body.message)).toContain('93 hari'); // rentang terlalu lebar ditolak
      expect(((await ownerGet(`schedule?${range('2031-03-31', '2031-04-30')}&cashierUserId=${c.id}`).expect(200)).body.assignments as unknown[]).length).toBe(0);
      const ok = await ownerPost('schedule/assignments', { cashierUserId: c.id, templateId: t.id, dates: ['2031-04-01', '2031-04-02', '2031-04-02'] }).expect(201);
      expect(ok.body.created).toBe(2);
    });

    it('validasi: kasir harus ada dan aktif, tanggal valid, jumlah tanggal dibatasi', async () => {
      const t = await newTemplate();
      const c = await newCashier();
      await ownerPost('schedule/assignments', { cashierUserId: randomUUID(), templateId: t.id, dates: [FAR] }).expect(404);
      await ownerPost('schedule/assignments', { cashierUserId: ownerId, templateId: t.id, dates: [FAR] }).expect(404); // Owner bukan kasir
      await ownerPost('schedule/assignments', { cashierUserId: c.id, templateId: randomUUID(), dates: [FAR] }).expect(404);
      await ownerPost('schedule/assignments', { cashierUserId: c.id, templateId: t.id, dates: [] }).expect(400);
      await ownerPost('schedule/assignments', { cashierUserId: c.id, templateId: t.id, dates: ['2031-02-30'] }).expect(400);
      await ownerPost('schedule/assignments', { cashierUserId: c.id, templateId: t.id, dates: Array.from({ length: 32 }, (_, i) => `2032-01-${String((i % 28) + 1).padStart(2, '0')}`) }).expect(400);
      await pool.query(`UPDATE users SET account_status = 'INACTIVE' WHERE id = $1`, [c.id]);
      expect((await ownerPost('schedule/assignments', { cashierUserId: c.id, templateId: t.id, dates: [FAR] }).expect(409)).body.code).toBe('CASHIER_INACTIVE');
    });

    it('pembatalan: hanya yang belum dipakai dan belum lewat; tercatat di audit', async () => {
      const t = await newTemplate();
      const c = await newCashier();
      const made = (await ownerPost('schedule/assignments', { cashierUserId: c.id, templateId: t.id, dates: [FAR] }).expect(201)).body.assignmentIds[0] as string;
      const del = (id: string) => request(http()).delete(`/api/v1/owner/schedule/assignments/${id}`).set(as(owner));
      await del(made).expect(200);
      expect((await del(made).expect(409)).body.code).toBe('ALREADY_CANCELLED');
      expect(((await ownerGet(`schedule?${range(FAR, FAR)}&cashierUserId=${c.id}`).expect(200)).body.assignments as unknown[]).length).toBe(0);
      expect((await pool.query(`SELECT count(*)::int n FROM audit_logs WHERE action = 'schedule.cancel' AND entity_id = $1`, [made])).rows[0].n).toBe(1);
      // sudah lewat
      const past = await rawAssignment(c.id, '-3 hours', '-1 hour');
      expect((await del(past).expect(409)).body.code).toBe('ASSIGNMENT_PAST');
      // sudah dipakai absen
      await rawAssignment(c.id, '-1 hour', '2 hours');
      await c.open().expect(201);
      const used = (await pool.query(`SELECT assignment_id FROM shifts WHERE cashier_user_id = $1 AND status = 'OPEN'`, [c.id])).rows[0].assignment_id as string;
      expect((await del(used).expect(409)).body.code).toBe('ASSIGNMENT_USED');
      await del('bukan-uuid').expect(404);
      await del(randomUUID()).expect(404);
    });
  });

  describe('absen + buka shift (jendela waktu)', () => {
    it('tanpa jadwal: ditolak NOT_SCHEDULED, dan tidak ada shift terbentuk', async () => {
      const c = await newCashier();
      const r = await c.open().expect(409);
      expect(r.body.code).toBe('NOT_SCHEDULED');
      expect((await c.shift().expect(200)).body.shift).toBeNull();
      const s = (await c.schedule().expect(200)).body;
      expect(s).toMatchObject({ canOpen: false, assignment: null });
      expect(s.reason.code).toBe('NOT_SCHEDULED');
    });

    it('batas awal: 29 menit sebelum mulai boleh, 31 menit sebelum mulai ditolak TOO_EARLY dengan jadwal berikutnya', async () => {
      const early = await newCashier();
      await rawAssignment(early.id, '31 minutes', '4 hours');
      const r = await early.open().expect(409);
      expect(r.body.code).toBe('TOO_EARLY');
      expect(r.body.next.name).toBe('Uji');
      expect(new Date(r.body.next.opensAt).getTime()).toBeLessThan(new Date(r.body.next.startAt).getTime());
      const s = (await early.schedule().expect(200)).body;
      expect(s.canOpen).toBe(false);
      expect(s.next.startAt).toBeTruthy();

      const ok = await newCashier();
      await rawAssignment(ok.id, '29 minutes', '4 hours');
      await ok.open().expect(201);
      const att = (await pool.query(`SELECT late_minutes FROM attendances WHERE cashier_user_id = $1`, [ok.id])).rows[0];
      expect(att.late_minutes).toBe(0); // datang lebih awal bukan telat
    });

    it('batas akhir: jadwal yang sudah berakhir ditolak SCHEDULE_ENDED', async () => {
      const c = await newCashier();
      await rawAssignment(c.id, '-5 hours', '-1 minute');
      expect((await c.open().expect(409)).body.code).toBe('SCHEDULE_ENDED');
      await rawAssignment(c.id, '-5 hours', '30 seconds'); // masih berlaku sebentar lagi
      await c.open().expect(201);
    });

    it('terlambat dicatat (menit) tetapi tidak memblokir; absen dan shift terbentuk bersamaan dan saling terkait', async () => {
      const c = await newCashier();
      const aId = await rawAssignment(c.id, '-17 minutes', '5 hours');
      const res = await c.open().expect(201);
      expect(res.body.shift.assignment).toMatchObject({ name: 'Uji' });
      expect(new Date(res.body.shift.assignment.autoCloseAt).getTime() - new Date(res.body.shift.assignment.endAt).getTime()).toBe(8 * 3_600_000);
      const row = (await pool.query(
        `SELECT a.late_minutes, a.assignment_id, a.shift_id, s.assignment_id s_assignment, s.id s_id FROM attendances a JOIN shifts s ON s.id = a.shift_id WHERE a.cashier_user_id = $1`, [c.id],
      )).rows;
      expect(row).toHaveLength(1);
      expect(row[0]).toMatchObject({ late_minutes: 17, assignment_id: aId, s_assignment: aId });
      expect(row[0].shift_id).toBe(row[0].s_id);
      expect((await pool.query(`SELECT count(*)::int n FROM audit_logs WHERE action = 'shift.open' AND entity_id = $1`, [row[0].s_id])).rows[0].n).toBe(1);
    });

    it('satu jadwal hanya sekali pakai: setelah dipakai lalu ditutup, buka lagi ditolak ASSIGNMENT_USED; shift terbuka tetap SHIFT_ALREADY_OPEN', async () => {
      const c = await newCashier();
      await rawAssignment(c.id, '-1 hour', '3 hours');
      await c.open().expect(201);
      expect((await c.open().expect(409)).body.code).toBe('SHIFT_ALREADY_OPEN');
      const preview = (await request(http()).get('/api/v1/cashier/shift/closing-preview').set(as(c.token)).expect(200)).body.accounts as Array<{ accountId: string; expectedBalance: number }>;
      await request(http()).post('/api/v1/cashier/shift/close').set(as(c.token)).send({ closings: preview.map((p) => ({ accountId: p.accountId, actualBalance: p.expectedBalance })) }).expect(200);
      expect((await c.open().expect(409)).body.code).toBe('ASSIGNMENT_USED');
      // Owner memberi izin dadakan, kasir bisa lanjut
      await ownerPost('schedule/ad-hoc', { cashierUserId: c.id, durationMinutes: 30, note: 'Salah tutup shift' }).expect(409); // masih bertumpuk dengan jadwal lama
      await pool.query(`UPDATE shift_assignments SET cancelled_at = now(), cancelled_by_user_id = $2 WHERE cashier_user_id = $1`, [c.id, ownerId]);
      await ownerPost('schedule/ad-hoc', { cashierUserId: c.id, durationMinutes: 60, note: 'Salah tutup shift' }).expect(201);
      await c.open().expect(201);
    });

    it('jadwal yang dibatalkan tidak bisa dipakai absen', async () => {
      const c = await newCashier();
      const t = await newTemplate();
      const id = (await ownerPost('schedule/assignments', { cashierUserId: c.id, templateId: t.id, dates: ['2031-05-05'] }).expect(201)).body.assignmentIds[0] as string;
      await request(http()).delete(`/api/v1/owner/schedule/assignments/${id}`).set(as(owner)).expect(200);
      expect((await c.open().expect(409)).body.code).toBe('NOT_SCHEDULED');
    });

    it('buka shift bersamaan dari dua perangkat: hanya satu shift dan satu absen', async () => {
      const c = await newCashier();
      await rawAssignment(c.id, '-1 hour', '3 hours');
      const results = await Promise.all([c.open(), c.open(), c.open()]);
      expect(results.filter((r) => r.status === 201)).toHaveLength(1);
      expect(results.filter((r) => r.status === 409).every((r) => r.body.code === 'SHIFT_ALREADY_OPEN')).toBe(true);
      expect((await pool.query(`SELECT count(*)::int n FROM attendances WHERE cashier_user_id = $1`, [c.id])).rows[0].n).toBe(1);
    });
  });

  describe('izin dadakan', () => {
    it('Owner memberi izin: kasir bisa absen; alasan wajib; durasi dibatasi; tidak boleh bertumpuk jadwal aktif', async () => {
      const c = await newCashier();
      await ownerPost('schedule/ad-hoc', { cashierUserId: c.id, note: '' }).expect(400);
      await ownerPost('schedule/ad-hoc', { cashierUserId: c.id, note: 'gantikan teman', durationMinutes: 10 }).expect(400);
      await ownerPost('schedule/ad-hoc', { cashierUserId: c.id, note: 'gantikan teman', durationMinutes: 900 }).expect(400);
      await ownerPost('schedule/ad-hoc', { cashierUserId: randomUUID(), note: 'gantikan teman' }).expect(404);
      const made = (await ownerPost('schedule/ad-hoc', { cashierUserId: c.id, note: 'Menggantikan teman yang sakit' }).expect(201)).body as { id: string; startAt: string; endAt: string };
      expect(new Date(made.endAt).getTime() - new Date(made.startAt).getTime()).toBe(480 * 60_000); // bawaan 8 jam
      await ownerPost('schedule/ad-hoc', { cashierUserId: c.id, note: 'dobel' }).expect(409);
      await c.open().expect(201);
      expect((await pool.query(`SELECT count(*)::int n FROM audit_logs WHERE action = 'schedule.ad_hoc' AND entity_id = $1`, [made.id])).rows[0].n).toBe(1);
      expect((await pool.query(`SELECT late_minutes FROM attendances WHERE cashier_user_id = $1`, [c.id])).rows[0].late_minutes).toBe(0);
    });
  });

  describe('rekap absensi', () => {
    it('mengelompokkan hadir, telat, tidak hadir, dan jadwal yang belum berakhir tidak dihitung', async () => {
      const t = await newTemplate('07:00', '14:00');
      const c = await newCashier();
      // telat 20 menit
      await rawAssignment(c.id, '-20 minutes', '5 hours');
      await c.open().expect(201);
      // tidak hadir: jadwal lain yang sudah berakhir tanpa absen (dibuat setelahnya karena grantNow membatalkan jadwal aktif lain)
      await pool.query(
        `INSERT INTO shift_assignments (business_id, outlet_id, cashier_user_id, name, work_date, start_at, end_at, source, note, created_by_user_id)
         VALUES ($1, $2, $3, 'Lama', current_date, now() - interval '10 hours', now() - interval '5 hours', 'AD_HOC', 'uji', $4)`,
        [businessId, outletId, c.id, ownerId],
      );
      await ownerPost('schedule/assignments', { cashierUserId: c.id, templateId: t.id, dates: [jakartaDate(2)] }).expect(201); // mendatang
      const rec = (await ownerGet(`attendance?from=${jakartaDate(-2)}&to=${jakartaDate(3)}&cashierUserId=${c.id}`).expect(200)).body;
      const sum = rec.summary.find((s: { cashierUserId: string }) => s.cashierUserId === c.id);
      expect(sum).toMatchObject({ scheduled: 2, present: 0, late: 1, absent: 1, totalLateMinutes: 20 });
      const statuses = rec.items.map((i: { status: string }) => i.status).sort();
      expect(statuses).toEqual(['ABSENT', 'LATE', 'UPCOMING']);
    });

    it('rentang divalidasi', async () => {
      await ownerGet('attendance').expect(400);
      await ownerGet('attendance?from=2031-02-01&to=2031-01-01').expect(400);
      await ownerGet('attendance?from=2031-01-01&to=2031-12-31').expect(400); // lebih dari 93 hari
      await ownerGet('attendance?from=x&to=y').expect(400);
      await ownerGet(`attendance?${range('2031-01-01', '2031-01-10')}&cashierUserId=bukan-uuid`).expect(400);
    });
  });

  describe('tutup shift otomatis (kasir lupa menutup)', () => {
    /** Membuat shift yang dibuka sah lalu jadwalnya digeser ke masa lalu, seolah kasir lupa menutup. */
    async function forgottenShift(endedAgo: string) {
      const c = await newCashier();
      await rawAssignment(c.id, '-1 hour', '2 hours');
      await c.open().expect(201);
      await pool.query(
        `UPDATE shift_assignments SET start_at = now() - $2::interval - interval '7 hours', end_at = now() - $2::interval WHERE cashier_user_id = $1 AND cancelled_at IS NULL`,
        [c.id, endedAgo],
      );
      // Shift dibuka sebelum jadwal berakhir (seperti kenyataannya); geser waktu buka mengikuti jadwal yang digeser.
      await pool.query(`UPDATE shifts SET opened_at = a.start_at + interval '10 minutes' FROM shift_assignments a WHERE a.id = shifts.assignment_id AND shifts.cashier_user_id = $1`, [c.id]);
      return c;
    }
    const shiftRow = async (id: string) => (await pool.query(`SELECT s.id, s.status, s.close_type, s.closed_at, s.has_variance, a.end_at FROM shifts s JOIN shift_assignments a ON a.id = s.assignment_id WHERE s.cashier_user_id = $1 ORDER BY s.opened_at DESC LIMIT 1`, [id])).rows[0];

    it('belum melewati 8 jam: tetap terbuka dan kasir masih bisa mencatat transaksi', async () => {
      const c = await forgottenShift('7 hours 59 minutes');
      const cur = (await c.shift().expect(200)).body;
      expect(cur.shift).not.toBeNull();
      expect((await shiftRow(c.id)).status).toBe('OPEN');
    });

    it('lewat 8 jam: ditutup otomatis, waktu tutup = jam selesai + 8 jam, tanpa jurnal selisih, tercatat di audit, kasir diberi tahu', async () => {
      const c = await forgottenShift('8 hours 1 minute');
      const journalsBefore = (await pool.query(`SELECT count(*)::int n FROM journal_entries`)).rows[0].n;
      const cur = (await c.shift().expect(200)).body;
      expect(cur.shift).toBeNull();
      expect(cur.recentAutoClose).toMatchObject({ shiftId: expect.any(String) });
      const row = await shiftRow(c.id);
      expect(row).toMatchObject({ status: 'CLOSED', close_type: 'AUTO', has_variance: false });
      expect(new Date(row.closed_at).getTime()).toBe(new Date(row.end_at).getTime() + 8 * 3_600_000);
      expect((await pool.query(`SELECT count(*)::int n FROM journal_entries`)).rows[0].n).toBe(journalsBefore);
      expect((await pool.query(`SELECT count(*)::int n FROM shift_account_closings WHERE shift_id = $1`, [row.id])).rows[0].n).toBe(0);
      expect((await pool.query(`SELECT count(*)::int n FROM audit_logs WHERE action = 'shift.auto_close' AND entity_id = $1`, [row.id])).rows[0].n).toBe(1);
      // Riwayat Selisih mencatat kejadian "muncul" tanpa pelaku (sistem) dan tanpa nominal
      const ev = (await pool.query(`SELECT event_type, amount::int AS amount, actor_user_id, cashier_user_id FROM variance_events WHERE shift_id = $1`, [row.id])).rows;
      expect(ev).toEqual([{ event_type: 'DETECTED', amount: 0, actor_user_id: null, cashier_user_id: c.id }]);
      // transaksi sesudahnya ditolak dengan pesan khusus
      const t = await c.trx({ serviceId: randomUUID(), principalAccountId: randomUUID(), principalAmount: 1000 }).expect(409);
      expect(t.body.code).toBe('SHIFT_AUTO_CLOSED');
      // tutup shift manual juga tidak mungkin lagi
      await request(http()).get('/api/v1/cashier/shift/closing-preview').set(as(c.token)).expect(409);
    });

    it('transaksi langsung pada shift yang sudah melewati batas ditolak (tanpa menunggu penyapuan lain) dan shift tertutup otomatis', async () => {
      const c = await forgottenShift('8 hours 5 minutes');
      const t = await c.trx({ serviceId: randomUUID(), principalAccountId: randomUUID(), principalAmount: 1000 }).expect(409);
      expect(t.body.code).toBe('SHIFT_AUTO_CLOSED');
      expect((await shiftRow(c.id)).close_type).toBe('AUTO');
    });

    it('penyapuan bersamaan aman: hanya satu catatan audit dan satu penutupan', async () => {
      const c = await forgottenShift('9 hours');
      await Promise.all([c.shift(), c.shift(), ownerGet('attention'), ownerGet('shifts?period=today'), c.shift()]);
      const row = await shiftRow(c.id);
      expect((await pool.query(`SELECT count(*)::int n FROM audit_logs WHERE action = 'shift.auto_close' AND entity_id = $1`, [row.id])).rows[0].n).toBe(1);
    });

    it('Owner diberi tanda di "Perlu Tindakan" sampai ditandai selesai; daftar shift memuat closeType AUTO', async () => {
      // Daftar "Perlu Tindakan" dibatasi 50 item terbaru; bersihkan sisa dari tes lain agar tes ini tidak bergantung pada urutan.
      await pool.query(
        `UPDATE shifts SET owner_review_status = 'RESOLVED', reviewed_by_user_id = $1, reviewed_at = now() WHERE close_type = 'AUTO' AND owner_review_status <> 'RESOLVED'`,
        [ownerId],
      );
      const c = await forgottenShift('10 hours');
      const att = (await ownerGet('attention').expect(200)).body;
      expect(att.actionItems.some((a: { closeType?: string }) => a.closeType === 'AUTO')).toBe(true);
      const row = await shiftRow(c.id);
      const mine = att.actionItems.find((a: { id: string }) => a.id === `var-${row.id}`);
      expect(mine).toMatchObject({ closeType: 'AUTO', title: 'Kasir lupa menutup shift', severity: 'high', status: 'pending' });
      // Daftar shift dibatasi 500 baris terbaru; geser waktu buka ke beberapa hari lalu agar tes tidak bergantung pada banyaknya data uji lain.
      await pool.query(`UPDATE shifts SET opened_at = opened_at - interval '5 days' WHERE id = $1`, [row.id]);
      const shifts = (await ownerGet(`shifts?period=custom&from=${jakartaDate(-8)}&to=${jakartaDate(-4)}`).expect(200)).body as Array<{ id: string; closeType: string; reconciliationStatus: string }>;
      expect(shifts.find((s) => s.id === row.id)).toMatchObject({ closeType: 'AUTO', reconciliationStatus: 'pending' });
      await request(http()).patch(`/api/v1/owner/shifts/${row.id}/review`).set(as(owner)).send({ status: 'RESOLVED', outcome: 'CASHIER_FAULT', note: 'Kas sudah dihitung' }).expect(200);
      const after = (await ownerGet('attention').expect(200)).body;
      expect(after.actionItems.some((a: { id: string }) => a.id === `var-${row.id}`)).toBe(false);
    });

    it('setelah ditutup otomatis, kasir bisa absen dan buka shift baru; kas awal = saldo laci menurut sistem', async () => {
      const c = await forgottenShift('9 hours');
      const before = Number((await pool.query(`SELECT current_balance FROM operational_accounts WHERE id = $1`, [c.drawerId])).rows[0].current_balance);
      await c.shift().expect(200);
      await rawAssignment(c.id, '-10 minutes', '5 hours');
      const res = await c.open().expect(201);
      expect(res.body.shift.openingCash).toBe(before);
      expect(res.body.recentAutoClose).toBeNull();
    });
  });

  describe('hari libur (day off)', () => {
    const ownerDelete = (path: string) => request(http()).delete(`/api/v1/owner/${path}`).set(as(owner));
    const offBody = (cashierUserId: string, dates: string[], extra: object = {}) => ({ cashierUserId, dates, ...extra });

    it('menandai libur beberapa tanggal, tampil di daftar dan rekap, tercatat di audit', async () => {
      const c = await newCashier();
      const res = await ownerPost('day-offs', offBody(c.id, ['2031-05-10', '2031-05-11'], { kind: 'CUTI', note: 'Acara keluarga' })).expect(201);
      expect(res.body.created).toBe(2);
      const list = (await ownerGet(`day-offs?${range('2031-05-01', '2031-05-31')}&cashierUserId=${c.id}`).expect(200)).body;
      expect(list.dayOffs.map((d: { date: string; kind: string; note: string }) => [d.date, d.kind, d.note])).toEqual([
        ['2031-05-10', 'CUTI', 'Acara keluarga'], ['2031-05-11', 'CUTI', 'Acara keluarga'],
      ]);
      const rekap = (await ownerGet(`attendance?${range('2031-05-01', '2031-05-31')}`).expect(200)).body;
      expect(rekap.dayOffs.filter((d: { cashierUserId: string }) => d.cashierUserId === c.id)).toHaveLength(2);
      const audit = await pool.query(`SELECT 1 FROM audit_logs WHERE action = 'day_off.create' AND new_values->>'cashierName' = $1`, [`Kasir ${(await pool.query(`SELECT username FROM users WHERE id = $1`, [c.id])).rows[0].username}`]);
      expect(audit.rowCount).toBe(1);
    });

    it('jenis bawaan LIBUR; jenis tidak dikenal dan tanggal tidak valid ditolak', async () => {
      const c = await newCashier();
      await ownerPost('day-offs', offBody(c.id, ['2031-06-01'])).expect(201);
      const l = (await ownerGet(`day-offs?${range('2031-06-01', '2031-06-01')}&cashierUserId=${c.id}`).expect(200)).body;
      expect(l.dayOffs[0].kind).toBe('LIBUR');
      await ownerPost('day-offs', offBody(c.id, ['2031-06-02'], { kind: 'LIBURAN' })).expect(400);
      await ownerPost('day-offs', offBody(c.id, ['2031-02-30'])).expect(400);
      await ownerPost('day-offs', offBody(c.id, [])).expect(400);
    });

    it('shift biasa diblokir pada tanggal libur dan tidak ada yang tersimpan; setelah libur dihapus bisa dijadwalkan', async () => {
      const c = await newCashier(); const t = await newTemplate();
      const off = await ownerPost('day-offs', offBody(c.id, ['2031-07-04'])).expect(201);
      const res = await ownerPost('schedule/assignments', { cashierUserId: c.id, templateId: t.id, dates: ['2031-07-03', '2031-07-04'] }).expect(409);
      expect(res.body.error?.code ?? res.body.code).toBe('DAY_OFF');
      expect((await pool.query(`SELECT count(*)::int n FROM shift_assignments WHERE cashier_user_id = $1`, [c.id])).rows[0].n).toBe(0);
      await ownerDelete(`day-offs/${off.body.ids[0]}`).expect(200);
      await ownerPost('schedule/assignments', { cashierUserId: c.id, templateId: t.id, dates: ['2031-07-03', '2031-07-04'] }).expect(201);
    });

    it('libur kasir lain tidak memblokir kasir ini', async () => {
      const a = await newCashier(); const b = await newCashier(); const t = await newTemplate();
      await ownerPost('day-offs', offBody(a.id, ['2031-08-08'])).expect(201);
      await ownerPost('schedule/assignments', { cashierUserId: b.id, templateId: t.id, dates: ['2031-08-08'] }).expect(201);
    });

    it('tanggal yang sudah punya jadwal aktif tidak bisa ditandai libur; setelah dibatalkan bisa', async () => {
      const c = await newCashier(); const t = await newTemplate();
      const asg = await ownerPost('schedule/assignments', { cashierUserId: c.id, templateId: t.id, dates: ['2031-09-09'] }).expect(201);
      const res = await ownerPost('day-offs', offBody(c.id, ['2031-09-08', '2031-09-09'])).expect(409);
      expect(res.body.error?.code ?? res.body.code).toBe('DAY_OFF_HAS_SHIFT');
      expect((await pool.query(`SELECT count(*)::int n FROM day_offs WHERE cashier_user_id = $1`, [c.id])).rows[0].n).toBe(0);
      await request(http()).delete(`/api/v1/owner/schedule/assignments/${asg.body.assignmentIds[0]}`).set(as(owner)).expect(200);
      await ownerPost('day-offs', offBody(c.id, ['2031-09-08', '2031-09-09'])).expect(201);
    });

    it('libur ganda pada tanggal yang sama ditolak; tanggal lewat ditolak; hapus libur lewat ditolak', async () => {
      const c = await newCashier();
      await ownerPost('day-offs', offBody(c.id, ['2031-10-10'])).expect(201);
      const dup = await ownerPost('day-offs', offBody(c.id, ['2031-10-10'])).expect(409);
      expect(dup.body.error?.code ?? dup.body.code).toBe('DUPLICATE_DAY_OFF');
      const past = await ownerPost('day-offs', offBody(c.id, [jakartaDate(-1)])).expect(409);
      expect(past.body.error?.code ?? past.body.code).toBe('DAY_OFF_PAST');
      const old = (await pool.query(
        `INSERT INTO day_offs (business_id, outlet_id, cashier_user_id, off_date, created_by_user_id) VALUES ($1, $2, $3, $4::date, $5) RETURNING id`,
        [businessId, outletId, c.id, jakartaDate(-3), ownerId])).rows[0].id as string;
      await ownerDelete(`day-offs/${old}`).expect(409);
    });

    it('hari ini boleh ditandai libur bila belum ada jadwal', async () => {
      const c = await newCashier();
      await ownerPost('day-offs', offBody(c.id, [jakartaDate(0)])).expect(201);
    });

    it('izin dadakan tetap boleh di hari libur dan override-nya tercatat di audit', async () => {
      const c = await newCashier();
      await ownerPost('day-offs', offBody(c.id, [jakartaDate(0)], { kind: 'SAKIT' })).expect(201);
      const res = await ownerPost('schedule/ad-hoc', { cashierUserId: c.id, durationMinutes: 60, note: 'Darurat toko ramai' }).expect(201);
      const row = (await pool.query(`SELECT new_values FROM audit_logs WHERE action = 'schedule.ad_hoc' AND entity_id = $1`, [res.body.id])).rows[0];
      expect(row.new_values.overridesDayOff).toBe('SAKIT');
    });

    it('kasir tidak bisa memakai endpoint libur milik Owner; layar kasir menerima libur 7 hari ke depan', async () => {
      const c = await newCashier();
      await request(http()).post('/api/v1/owner/day-offs').set(as(c.token)).send(offBody(c.id, ['2031-11-11'])).expect(403);
      await ownerPost('day-offs', offBody(c.id, [jakartaDate(2)], { kind: 'IZIN', note: 'Urus surat' })).expect(201);
      await ownerPost('day-offs', offBody(c.id, [jakartaDate(30)])).expect(201);
      const s = (await c.schedule().expect(200)).body;
      expect(s.dayOffs).toEqual([{ date: jakartaDate(2), kind: 'IZIN', note: 'Urus surat' }]);
    });

    it('menghapus libur yang tidak ada atau milik id acak: 404', async () => {
      await ownerDelete(`day-offs/${randomUUID()}`).expect(404);
    });
  });

  describe('ringkasan kasir (tab Data Kasir)', () => {
    it('menampilkan jadwal berikutnya, status hari ini, shift terakhir, dan jumlah transaksi', async () => {
      const c = await newCashier(); const none = await newCashier(); const off = await newCashier();
      await rawAssignment(c.id, '-10 minutes', '5 hours');
      await ownerPost('day-offs', { cashierUserId: off.id, dates: [jakartaDate(0)], kind: 'CUTI' }).expect(201);
      const body = (await ownerGet('cashiers-overview').expect(200)).body as { cashiers: { id: string; todayStatus: string; todayDayOff: string | null; next: { name: string } | null; lastShift: unknown; pendingReview: number; transactionCount: number; phone: string | null }[] };
      const by = (id: string) => body.cashiers.find((x) => x.id === id)!;
      expect(by(c.id)).toMatchObject({ todayStatus: 'WAITING', next: { name: 'Uji' }, lastShift: null, pendingReview: 0, transactionCount: 0 });
      expect(by(none.id)).toMatchObject({ todayStatus: 'NO_SCHEDULE', next: null });
      expect(by(off.id)).toMatchObject({ todayStatus: 'DAY_OFF', todayDayOff: 'CUTI' });
      await c.open().expect(201);
      const after = (await ownerGet('cashiers-overview').expect(200)).body.cashiers.find((x: { id: string }) => x.id === c.id);
      expect(after.todayStatus).toBe('LATE');
      expect(after.lastShift).toMatchObject({ status: 'OPEN', closeType: 'MANUAL' });
    });

    it('permintaan lupa password kasir tampil di ringkasan sampai Owner mereset password-nya', async () => {
      const c = await newCashier();
      const find = async () => (await ownerGet('cashiers-overview').expect(200)).body.cashiers.find((x: { id: string }) => x.id === c.id);
      expect((await find()).resetRequestedAt).toBeNull();
      const uname = (await pool.query(`SELECT username FROM users WHERE id = $1`, [c.id])).rows[0].username as string;
      await request(http()).post('/api/v1/auth/forgot-password').send({ username: uname }).expect(202);
      expect((await find()).resetRequestedAt).not.toBeNull();
      await request(http()).post(`/api/v1/settings/cashiers/${c.id}/reset-password`).set(as(owner)).expect(200);
      expect((await find()).resetRequestedAt).toBeNull();
    });

    it('hanya Owner yang boleh melihat ringkasan kasir', async () => {
      const c = await newCashier();
      await request(http()).get('/api/v1/owner/cashiers-overview').set(as(c.token)).expect(403);
    });
  });

  describe('riwayat shift per kasir (detail kasir)', () => {
    it('mengembalikan shift terakhir kasir itu saja, terbaru lebih dulu, maksimal 10', async () => {
      const c = await newCashier(); const other = await newCashier();
      expect((await ownerGet(`cashiers/${c.id}/shifts`).expect(200)).body.shifts).toEqual([]);
      await rawAssignment(c.id, '-10 minutes', '5 hours');
      await c.open().expect(201);
      const body = (await ownerGet(`cashiers/${c.id}/shifts`).expect(200)).body as { shifts: { status: string; closeType: string; closedAt: string | null; hasVariance: boolean; variance: number | null; openingCash: number }[] };
      expect(body.shifts).toHaveLength(1);
      expect(body.shifts[0]).toMatchObject({ status: 'OPEN', closeType: 'MANUAL', closedAt: null, hasVariance: false, variance: null });
      expect(typeof body.shifts[0].openingCash).toBe('number');
      expect((await ownerGet(`cashiers/${other.id}/shifts`).expect(200)).body.shifts).toEqual([]);
    });

    it('hanya Owner; kasir lain atau id tidak dikenal ditolak', async () => {
      const c = await newCashier();
      await request(http()).get(`/api/v1/owner/cashiers/${c.id}/shifts`).set(as(c.token)).expect(403);
      await ownerGet(`cashiers/${randomUUID()}/shifts`).expect(404);
      await ownerGet('cashiers/bukan-uuid/shifts').expect(404);
    });
  });

  describe('foto profil kasir', () => {
    const putPhoto = (id: string, image: string, token = owner) => request(http()).put(`/api/v1/owner/cashiers/${id}/photo`).set(as(token)).send({ image });
    const code = (r: { body: { error?: { code?: string }; code?: string } }) => r.body.error?.code ?? r.body.code;

    it('menyimpan foto PNG valid, tampil di ringkasan kasir, tercatat di audit, bisa diganti dan dihapus', async () => {
      const c = await newCashier();
      await putPhoto(c.id, dataUrl(makePng(128, 128))).expect(200);
      const find = async () => (await ownerGet('cashiers-overview').expect(200)).body.cashiers.find((x: { id: string }) => x.id === c.id);
      expect((await find()).photo).toMatch(/^data:image\/png;base64,/);
      await putPhoto(c.id, dataUrl(makePng(96, 96))).expect(200);
      expect((await pool.query(`SELECT count(*)::int n FROM user_photos WHERE user_id = $1`, [c.id])).rows[0].n).toBe(1);
      expect((await pool.query(`SELECT count(*)::int n FROM audit_logs WHERE action = 'cashier.photo_set' AND entity_id = $1`, [c.id])).rows[0].n).toBe(2);
      await request(http()).delete(`/api/v1/owner/cashiers/${c.id}/photo`).set(as(owner)).expect(200);
      expect((await find()).photo).toBeNull();
      expect((await pool.query(`SELECT count(*)::int n FROM audit_logs WHERE action = 'cashier.photo_delete' AND entity_id = $1`, [c.id])).rows[0].n).toBe(1);
    });

    it('menolak SVG, GIF, dan teks yang menyamar sebagai gambar (isi diperiksa, bukan klaim klien)', async () => {
      const c = await newCashier();
      await putPhoto(c.id, `data:image/svg+xml;base64,${Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>1</script></svg>').toString('base64')}`).expect(400);
      const gif = await putPhoto(c.id, dataUrl(Buffer.from('GIF89a' + 'x'.repeat(200), 'latin1'), 'image/png')).expect(400);
      expect(code(gif)).toBe('PHOTO_INVALID');
      const fake = await putPhoto(c.id, dataUrl(Buffer.from('<script>alert(1)</script>'.repeat(10)), 'image/png')).expect(400);
      expect(code(fake)).toBe('PHOTO_INVALID');
      const lie = await putPhoto(c.id, dataUrl(makePng(128, 128), 'image/jpeg')).expect(400);
      expect(code(lie)).toBe('PHOTO_INVALID');
    });

    it('menolak foto terlalu besar atau dimensinya di luar 64-512 piksel', async () => {
      const c = await newCashier();
      const tiny = await putPhoto(c.id, dataUrl(makePng(32, 32))).expect(400);
      expect(code(tiny)).toBe('PHOTO_DIMENSION');
      const huge = await putPhoto(c.id, dataUrl(makePng(600, 600))).expect(400);
      expect(code(huge)).toBe('PHOTO_DIMENSION');
      const big = await putPhoto(c.id, dataUrl(Buffer.concat([makePng(128, 128), Buffer.alloc(70 * 1024)]))).expect(400);
      expect(JSON.stringify(big.body)).toMatch(/terlalu besar|PHOTO_TOO_LARGE/);
      expect((await pool.query(`SELECT count(*)::int n FROM user_photos WHERE user_id = $1`, [c.id])).rows[0].n).toBe(0);
    });

    it('kasir tidak boleh mengubah foto; kasir tidak ditemukan 404; hapus foto yang tidak ada tidak membuat audit', async () => {
      const a = await newCashier(); const b = await newCashier();
      await putPhoto(a.id, dataUrl(makePng(128, 128)), b.token).expect(403);
      await putPhoto(randomUUID(), dataUrl(makePng(128, 128))).expect(404);
      await request(http()).delete(`/api/v1/owner/cashiers/${a.id}/photo`).set(as(owner)).expect(200);
      expect((await pool.query(`SELECT count(*)::int n FROM audit_logs WHERE action = 'cashier.photo_delete' AND entity_id = $1`, [a.id])).rows[0].n).toBe(0);
    });
  });

  it('jadwal kasir: layar kasir menerima jadwal 7 hari ke depan dan status boleh-absen', async () => {
    const c = await newCashier();
    await rawAssignment(c.id, '-10 minutes', '5 hours');
    const s = (await c.schedule().expect(200)).body;
    expect(s.canOpen).toBe(true);
    expect(s.assignment).toMatchObject({ name: 'Uji', lateMinutes: 10 });
    expect(s.upcoming).toHaveLength(1);
    expect(s.upcoming[0].status).toBe('WAITING');
  });

  it('riwayat absensi kasir: hadir/terlambat/tidak hadir dihitung, hanya milik sendiri, Owner ditolak', async () => {
    const c = await newCashier();
    const other = await newCashier();
    await rawAssignment(c.id, '-5 hours', '-1 hour'); // lewat tanpa absen
    // rawAssignment membatalkan jadwal lama, jadi jadwal kedua disisipkan langsung (tanpa tumpang tindih dengan yang pertama).
    await pool.query(
      `INSERT INTO shift_assignments (business_id, outlet_id, cashier_user_id, name, work_date, start_at, end_at, source, note, created_by_user_id)
       SELECT business_id, outlet_id, id, 'Uji', current_date, now() - interval '10 minutes', now() + interval '5 hours', 'AD_HOC', 'uji', $2 FROM users WHERE id = $1`,
      [c.id, ownerId],
    );
    await c.open().expect(201); // absen terlambat 10 menit
    await rawAssignment(other.id, '-5 hours', '-1 hour');

    const a = (await c.attendance().expect(200)).body;
    expect(a.days).toBe(30);
    expect(a.summary).toEqual({ present: 0, late: 1, absent: 1 });
    expect(a.items).toHaveLength(2);
    expect(a.items[0]).toMatchObject({ status: 'LATE', lateMinutes: 10 });
    expect(a.items[1]).toMatchObject({ status: 'ABSENT' });
    expect(a.items.every((i: { cashierUserId: string }) => i.cashierUserId === c.id)).toBe(true);
    expect((await c.attendance('?days=1000').expect(200)).body.days).toBe(93);

    await request(http()).get('/api/v1/cashier/attendance').set(as(owner)).expect(403);
    await request(http()).get('/api/v1/cashier/attendance').expect(401);
  });

  it('kalender kasir: jadwal dan libur satu bulan, hanya milik sendiri, rentang dan format divalidasi', async () => {
    const c = await newCashier();
    const other = await newCashier();
    const today = jakartaDate(0);
    const month = today.slice(0, 7);
    await rawAssignment(c.id, '-5 hours', '-1 hour'); // hari ini, lewat tanpa absen
    await rawAssignment(other.id, '-5 hours', '-1 hour');
    const offDay = jakartaDate(3);
    await ownerPost('day-offs', { cashierUserId: c.id, dates: [offDay], kind: 'CUTI', note: 'Acara keluarga' }).expect(201);

    const cal = (await c.calendar(`?month=${month}`).expect(200)).body;
    expect(cal.month).toBe(month);
    expect(cal.assignments.length).toBeGreaterThanOrEqual(1);
    expect(cal.assignments.every((a: { cashierUserId: string }) => a.cashierUserId === c.id)).toBe(true);
    expect(cal.assignments.some((a: { status: string }) => a.status === 'ABSENT')).toBe(true);
    if (offDay.startsWith(month)) expect(cal.dayOffs).toEqual([{ date: offDay, kind: 'CUTI', note: 'Acara keluarga' }]);

    expect((await c.calendar('?month=2020-01').expect(400)).body.code).toBe('MONTH_OUT_OF_RANGE');
    expect((await c.calendar('?month=desember').expect(400)).body.code).toBe('INVALID_MONTH');
    expect((await c.calendar().expect(400)).body.code).toBe('INVALID_MONTH');
    await request(http()).get(`/api/v1/cashier/calendar?month=${month}`).set(as(owner)).expect(403);
    await request(http()).get(`/api/v1/cashier/calendar?month=${month}`).expect(401);
  });
});
