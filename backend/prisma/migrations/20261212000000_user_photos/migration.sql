-- Foto profil kasir: satu gambar kecil per pengguna (maks 60 KB, sisi maks 512 px), terpisah dari tabel users agar kueri users tetap ringan.
CREATE TABLE "user_photos" (
  "user_id" UUID NOT NULL,
  "content_type" TEXT NOT NULL,
  "data" BYTEA NOT NULL,
  "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_by_user_id" UUID NOT NULL,
  CONSTRAINT "user_photos_pkey" PRIMARY KEY ("user_id"),
  CONSTRAINT "user_photos_type_chk" CHECK ("content_type" IN ('image/png', 'image/jpeg', 'image/webp')),
  CONSTRAINT "user_photos_size_chk" CHECK (octet_length("data") BETWEEN 1 AND 61440)
);
ALTER TABLE "user_photos" ADD CONSTRAINT "user_photos_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "user_photos" ADD CONSTRAINT "user_photos_updated_by_user_id_fkey" FOREIGN KEY ("updated_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
