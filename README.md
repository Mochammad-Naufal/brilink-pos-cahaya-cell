# BRILink POS — Cahaya Cell

Sistem operasional dan pengelolaan keuangan untuk agen BRILink Cahaya Cell: pencatatan transaksi, shift kasir, saldo kas dan rekening, serta pemantauan oleh Owner.

Sistem hanya **mencatat** transaksi yang sudah dilakukan. Sistem tidak mengeksekusi transaksi perbankan.

## Struktur

| Folder | Isi |
|---|---|
| `src/` | Frontend web: React 19 + Vite + TypeScript + Tailwind |
| `backend/` | Backend: NestJS + Prisma + PostgreSQL |
| `docs/architecture/` | Spesifikasi database |
| `PRD v.2.docx` | Dokumen kebutuhan produk (PRD) versi 0.2 |

## Status

Tahap 0 (persiapan). Frontend saat ini masih prototipe **Owner Portal** dengan data contoh (`src/data/mockData.ts`). Backend baru berupa kerangka dengan endpoint pengecekan. Belum ada login maupun database.

## Online untuk pengujian (Render)

`render.yaml` memasang tampilan dan API sebagai satu layanan dari branch `siap-online`. Setiap push ke branch itu memasang ulang otomatis dan menjalankan migrasi. `DATABASE_URL` dan `DIRECT_URL` diisi langsung di Render, `JWT_ACCESS_SECRET` dibuat oleh Render. Pakai database uji coba, bukan data toko.

## Menjalankan di komputer sendiri

Prasyarat: Node.js 22 atau lebih baru.

**Backend** (terminal pertama):

```powershell
cd backend
npm install
copy .env.example .env
npm run start:dev
```

Cek di browser: http://localhost:3001/api/v1/health

**Frontend** (terminal kedua, dari folder utama):

```powershell
npm install
npm run dev
```

Buka http://localhost:3000

## Pengecekan sebelum commit

```powershell
npm run lint     # pemeriksaan tipe frontend
npm run build    # build frontend
cd backend
npm run build    # build backend
```

## Keamanan

- File `.env` tidak boleh di-commit. Hanya `.env.example` yang masuk ke Git.
- Kunci rahasia hanya boleh berada di backend, tidak pernah di frontend.
