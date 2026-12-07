# BRILink POS — Backend

API untuk BRILink POS Cahaya Cell. NestJS 12 (ESM) + Prisma + PostgreSQL.

## Status

Tahap 0: kerangka dan endpoint pengecekan saja. Database dan Prisma ditambahkan pada Tahap 1.

## Menjalankan

```powershell
npm install
copy .env.example .env
npm run start:dev
```

Cek: http://localhost:3001/api/v1/health

## Perintah

| Perintah | Fungsi |
|---|---|
| `npm run start:dev` | Jalankan server dengan reload otomatis |
| `npm run build` | Build ke folder `dist/` |
| `npm test` | Uji unit (Vitest) |
| `npm run test:e2e` | Uji e2e (Vitest + Supertest) |
| `npm run lint` | Pemeriksaan kode (oxlint) |

## Catatan

- Project ini ESM: impor relatif harus berakhiran `.js`.
- Aturan bisnis dan keputusan rancangan ada di `docs/architecture/` dan di dokumen rencana pengerjaan.
