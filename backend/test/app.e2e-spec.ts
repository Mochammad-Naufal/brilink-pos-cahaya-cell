import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { App } from 'supertest/types.js';
import { AppModule } from './../src/app.module.js';
import { configureApp } from './../src/app.setup.js';

describe('Health (e2e)', () => {
  let app: INestApplication<App>;

  beforeAll(() => {
    // Konfigurasi minimal agar aplikasi bisa dibuat; health tidak menyentuh database.
    process.env.DATABASE_URL ??= 'postgresql://tidak-dipakai@localhost:1/x';
    process.env.JWT_ACCESS_SECRET ??= 'kunci-uji-health-minimal-32-karakter-xxxx';
  });

  beforeEach(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    configureApp(app);
    await app.init();
  });

  it('GET /api/v1/health mengembalikan status ok', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/v1/health')
      .expect(200);

    expect(res.body.status).toBe('ok');
    expect(res.body.service).toBe('brilink-pos-api');
  });

  it('GET / (tanpa awalan api/v1) tidak ada', () => {
    return request(app.getHttpServer()).get('/').expect(404);
  });

  afterEach(async () => {
    await app.close();
  });
});
