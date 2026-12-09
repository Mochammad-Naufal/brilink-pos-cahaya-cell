-- Tahap 6: jadwal shift, absensi, dan tutup shift otomatis.
-- Keputusan pemilik (9-10 Des 2026): kasir hanya bisa absen + buka shift bila ada jadwalnya (toleransi 30 menit
-- sebelum mulai); izin dadakan dari Owner = penugasan AD_HOC; shift yang terlewat > 8 jam dari jam selesai ditutup
-- otomatis dan ditandai untuk Owner.

CREATE EXTENSION IF NOT EXISTS btree_gist;

CREATE TYPE "AssignmentSource" AS ENUM ('SCHEDULE', 'AD_HOC');
CREATE TYPE "ShiftCloseType" AS ENUM ('MANUAL', 'AUTO');

-- Definisi shift. Jam adalah jam dinding lokal gerai (outlets.timezone). end_time <= start_time berarti melewati tengah malam.
CREATE TABLE "shift_templates" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "business_id" UUID NOT NULL,
  "outlet_id" UUID NOT NULL,
  "name" TEXT NOT NULL,
  "start_time" TIME(0) NOT NULL,
  "end_time" TIME(0) NOT NULL,
  "is_active" BOOLEAN NOT NULL DEFAULT true,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL,
  CONSTRAINT "shift_templates_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "shift_templates_times_chk" CHECK ("start_time" <> "end_time"),
  CONSTRAINT "shift_templates_name_chk" CHECK (length(btrim("name")) > 0)
);
CREATE UNIQUE INDEX "shift_templates_outlet_name_uq" ON "shift_templates"("outlet_id", lower("name"));

-- Penugasan kasir ke satu shift pada satu tanggal. start_at/end_at disalin saat dibuat, sehingga mengubah template
-- tidak mengubah riwayat. Izin dadakan (AD_HOC) tidak punya template.
CREATE TABLE "shift_assignments" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "business_id" UUID NOT NULL,
  "outlet_id" UUID NOT NULL,
  "cashier_user_id" UUID NOT NULL,
  "template_id" UUID,
  "name" TEXT NOT NULL,
  "work_date" DATE NOT NULL,
  "start_at" TIMESTAMPTZ(6) NOT NULL,
  "end_at" TIMESTAMPTZ(6) NOT NULL,
  "source" "AssignmentSource" NOT NULL DEFAULT 'SCHEDULE',
  "note" TEXT,
  "created_by_user_id" UUID NOT NULL,
  "cancelled_at" TIMESTAMPTZ(6),
  "cancelled_by_user_id" UUID,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "shift_assignments_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "shift_assignments_range_chk" CHECK ("end_at" > "start_at"),
  CONSTRAINT "shift_assignments_source_chk" CHECK (
    ("source" = 'SCHEDULE' AND "template_id" IS NOT NULL)
    OR ("source" = 'AD_HOC' AND "template_id" IS NULL AND "note" IS NOT NULL AND length(btrim("note")) > 0)
  ),
  CONSTRAINT "shift_assignments_cancel_chk" CHECK (
    ("cancelled_at" IS NULL AND "cancelled_by_user_id" IS NULL)
    OR ("cancelled_at" IS NOT NULL AND "cancelled_by_user_id" IS NOT NULL)
  ),
  -- Satu kasir tidak boleh punya dua penugasan aktif yang waktunya tumpang tindih (berdampingan, mis. 07-14 dan 14-21, boleh).
  CONSTRAINT "shift_assignments_no_overlap" EXCLUDE USING gist (
    "cashier_user_id" WITH =, tstzrange("start_at", "end_at", '[)') WITH &&
  ) WHERE ("cancelled_at" IS NULL)
);
CREATE UNIQUE INDEX "shift_assignments_template_day_uq" ON "shift_assignments"("cashier_user_id", "template_id", "work_date")
  WHERE "cancelled_at" IS NULL AND "template_id" IS NOT NULL;
CREATE INDEX "shift_assignments_outlet_start_idx" ON "shift_assignments"("outlet_id", "start_at");
CREATE INDEX "shift_assignments_cashier_start_idx" ON "shift_assignments"("cashier_user_id", "start_at");

ALTER TABLE "shift_templates"
  ADD CONSTRAINT "shift_templates_business_id_fkey" FOREIGN KEY ("business_id") REFERENCES "businesses"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "shift_templates_outlet_id_fkey" FOREIGN KEY ("outlet_id") REFERENCES "outlets"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "shift_assignments"
  ADD CONSTRAINT "shift_assignments_business_id_fkey" FOREIGN KEY ("business_id") REFERENCES "businesses"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "shift_assignments_outlet_id_fkey" FOREIGN KEY ("outlet_id") REFERENCES "outlets"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "shift_assignments_cashier_user_id_fkey" FOREIGN KEY ("cashier_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "shift_assignments_template_id_fkey" FOREIGN KEY ("template_id") REFERENCES "shift_templates"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "shift_assignments_created_by_user_id_fkey" FOREIGN KEY ("created_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "shift_assignments_cancelled_by_user_id_fkey" FOREIGN KEY ("cancelled_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Shift mengacu ke penugasan yang dipakai; satu penugasan hanya bisa dipakai membuka satu shift.
ALTER TABLE "shifts"
  ADD COLUMN "assignment_id" UUID,
  ADD COLUMN "close_type" "ShiftCloseType" NOT NULL DEFAULT 'MANUAL',
  ADD CONSTRAINT "shifts_assignment_id_fkey" FOREIGN KEY ("assignment_id") REFERENCES "shift_assignments"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "shifts_close_type_chk" CHECK ("close_type" = 'MANUAL' OR "status" = 'CLOSED');
CREATE UNIQUE INDEX "shifts_assignment_id_uq" ON "shifts"("assignment_id") WHERE "assignment_id" IS NOT NULL;

-- Absensi: dicatat bersamaan dengan pembukaan shift (satu aksi). Hanya-tambah.
CREATE TABLE "attendances" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "business_id" UUID NOT NULL,
  "outlet_id" UUID NOT NULL,
  "cashier_user_id" UUID NOT NULL,
  "assignment_id" UUID NOT NULL,
  "shift_id" UUID NOT NULL,
  "checked_in_at" TIMESTAMPTZ(6) NOT NULL,
  "late_minutes" INTEGER NOT NULL DEFAULT 0,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "attendances_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "attendances_late_chk" CHECK ("late_minutes" >= 0)
);
CREATE UNIQUE INDEX "attendances_assignment_id_key" ON "attendances"("assignment_id");
CREATE UNIQUE INDEX "attendances_shift_id_key" ON "attendances"("shift_id");
CREATE INDEX "attendances_outlet_checked_in_idx" ON "attendances"("outlet_id", "checked_in_at");
ALTER TABLE "attendances"
  ADD CONSTRAINT "attendances_business_id_fkey" FOREIGN KEY ("business_id") REFERENCES "businesses"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "attendances_outlet_id_fkey" FOREIGN KEY ("outlet_id") REFERENCES "outlets"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "attendances_cashier_user_id_fkey" FOREIGN KEY ("cashier_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "attendances_assignment_id_fkey" FOREIGN KEY ("assignment_id") REFERENCES "shift_assignments"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "attendances_shift_id_fkey" FOREIGN KEY ("shift_id") REFERENCES "shifts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE TRIGGER "attendances_append_only" BEFORE UPDATE OR DELETE ON "attendances"
  FOR EACH ROW EXECUTE FUNCTION "forbid_modification"();
