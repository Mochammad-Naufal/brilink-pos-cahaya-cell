-- Tahap 6 (lanjutan): hari libur per kasir. Keputusan pemilik (11 Des 2026): libur memblokir penjadwalan shift biasa
-- (izin dadakan tetap boleh dan tercatat di audit); tanggal yang sudah punya penugasan aktif tidak bisa ditandai libur.

CREATE TYPE "DayOffKind" AS ENUM ('LIBUR', 'CUTI', 'SAKIT', 'IZIN');

CREATE TABLE "day_offs" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "business_id" UUID NOT NULL,
  "outlet_id" UUID NOT NULL,
  "cashier_user_id" UUID NOT NULL,
  "off_date" DATE NOT NULL,
  "kind" "DayOffKind" NOT NULL DEFAULT 'LIBUR',
  "note" TEXT,
  "created_by_user_id" UUID NOT NULL,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "day_offs_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "day_offs_note_chk" CHECK ("note" IS NULL OR length("note") <= 200)
);

CREATE UNIQUE INDEX "day_offs_cashier_user_id_off_date_key" ON "day_offs"("cashier_user_id", "off_date");
CREATE INDEX "day_offs_outlet_id_off_date_idx" ON "day_offs"("outlet_id", "off_date");

ALTER TABLE "day_offs" ADD CONSTRAINT "day_offs_business_id_fkey" FOREIGN KEY ("business_id") REFERENCES "businesses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "day_offs" ADD CONSTRAINT "day_offs_outlet_id_fkey" FOREIGN KEY ("outlet_id") REFERENCES "outlets"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "day_offs" ADD CONSTRAINT "day_offs_cashier_user_id_fkey" FOREIGN KEY ("cashier_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "day_offs" ADD CONSTRAINT "day_offs_created_by_user_id_fkey" FOREIGN KEY ("created_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
