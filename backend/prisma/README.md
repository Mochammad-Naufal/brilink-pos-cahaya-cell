# Database BRILink POS

Skema: `schema.prisma` (model Prisma) + `migrations/*/migration.sql` (SQL sebenarnya, termasuk
CHECK constraint, partial unique index, dan trigger append-only yang tidak bisa ditulis di Prisma).

## Perintah (jalankan dari folder `backend/`)

| Perintah | Fungsi |
|---|---|
| `npm run db:generate` | Membuat Prisma Client di `src/generated/prisma` (dipakai mulai Tahap 2) |
| `npm run db:migrate` | Menerapkan migrasi ke database (`prisma migrate deploy`) |
| `npm run db:seed` | Data dasar: bisnis, outlet, Owner pertama, akun COA sistem, Kas Induk. Aman dijalankan ulang |
| `npm run seed:demo` | Data contoh (kasir, rekening, layanan + fee). Menolak jalan bila `NODE_ENV=production` |
| `npm run db:check` | Memeriksa konsistensi: saldo = buku besar, jurnal seimbang |
| `npm run db:reset -- --yes` | MENGHAPUS SEMUA DATA lalu mengosongkan schema (hanya dev). Lanjutkan `db:migrate` dan `db:seed` |
| `npm test` | Tes unit; tes skema database ikut berjalan bila `TEST_DATABASE_URL` diisi |

## Aturan penting

- Gunakan `prisma migrate deploy`, **jangan** `prisma migrate dev`: objek SQL manual (CHECK, trigger, partial index)
  akan dianggap "drift" oleh `migrate dev`.
- Mengubah skema = menambah folder migrasi baru (SQL). Jangan mengedit migrasi yang sudah diterapkan.
- Uang selalu `BIGINT` Rupiah utuh. Tidak ada penghapusan data keuangan; koreksi lewat jurnal pembalik.
