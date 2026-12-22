-- P-39: kasir menghitung sendiri laci (dan rekening, bila tidak ada kasir lain yang aktif) saat buka shift.
-- Aman dijalankan ulang. Data lama tidak berubah: shift lama tidak punya hitungan awal.

ALTER TYPE "JournalSource" ADD VALUE IF NOT EXISTS 'SHIFT_OPENING_VARIANCE';

CREATE TABLE IF NOT EXISTS "shift_account_openings" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "shift_id" UUID NOT NULL,
  "operational_account_id" UUID NOT NULL,
  -- Saldo menurut sistem sesaat sebelum shift dibuka. Boleh minus (laci bisa tercatat minus).
  "expected_balance" BIGINT NOT NULL,
  "actual_balance" BIGINT NOT NULL,
  "variance" BIGINT NOT NULL,
  "note" TEXT,
  "adjustment_journal_id" UUID,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT now(),
  CONSTRAINT "shift_account_openings_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "shift_opening_actual_chk" CHECK ("actual_balance" >= 0),
  CONSTRAINT "shift_opening_variance_chk" CHECK ("variance" = "actual_balance" - "expected_balance"),
  CONSTRAINT "shift_opening_note_chk" CHECK ("variance" = 0 OR ("note" IS NOT NULL AND length(trim("note")) > 0)),
  CONSTRAINT "shift_account_openings_shift_id_fkey" FOREIGN KEY ("shift_id") REFERENCES "shifts"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "shift_account_openings_operational_account_id_fkey" FOREIGN KEY ("operational_account_id") REFERENCES "operational_accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "shift_account_openings_adjustment_journal_id_fkey" FOREIGN KEY ("adjustment_journal_id") REFERENCES "journal_entries"("id") ON DELETE SET NULL ON UPDATE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS "shift_account_openings_shift_id_operational_account_id_key" ON "shift_account_openings"("shift_id", "operational_account_id");
DROP TRIGGER IF EXISTS "shift_account_openings_append_only" ON "shift_account_openings";
CREATE TRIGGER "shift_account_openings_append_only" BEFORE UPDATE OR DELETE ON "shift_account_openings"
  FOR EACH ROW EXECUTE FUNCTION "forbid_modification"();

-- Tinjauan Owner untuk selisih saat BUKA shift, terpisah dari tinjauan selisih saat tutup shift.
ALTER TABLE "shifts" ADD COLUMN IF NOT EXISTS "has_opening_variance" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "shifts" ADD COLUMN IF NOT EXISTS "opening_review_status" "OwnerReviewStatus" NOT NULL DEFAULT 'NOT_REVIEWED';
ALTER TABLE "shifts" ADD COLUMN IF NOT EXISTS "opening_review_note" TEXT;

-- Riwayat Selisih: sumber baru SHIFT_OPENING.
ALTER TABLE "variance_events" DROP CONSTRAINT IF EXISTS "variance_events_source_chk";
ALTER TABLE "variance_events" ADD CONSTRAINT "variance_events_source_chk" CHECK (
  ("source" IN ('SHIFT', 'SHIFT_OPENING') AND "shift_id" IS NOT NULL AND "reconciliation_id" IS NULL)
  OR ("source" = 'RECONCILIATION' AND "reconciliation_id" IS NOT NULL AND "shift_id" IS NULL)
);
ALTER TABLE "variance_events" DROP CONSTRAINT IF EXISTS "variance_events_type_chk";
ALTER TABLE "variance_events" ADD CONSTRAINT "variance_events_type_chk" CHECK (
  ("source" = 'SHIFT' AND "event_type" IN ('DETECTED', 'MONITORING', 'CONFIRMED_CASHIER', 'NOT_CASHIER_FAULT', 'RESOLVED_LEGACY'))
  OR ("source" = 'SHIFT_OPENING' AND "event_type" IN ('DETECTED', 'MONITORING', 'CONFIRMED_CASHIER', 'NOT_CASHIER_FAULT'))
  OR ("source" = 'RECONCILIATION' AND "event_type" IN ('DETECTED', 'APPROVED', 'DISMISSED'))
);
-- Satu shift boleh punya satu selisih "muncul" saat buka dan satu saat tutup.
DROP INDEX IF EXISTS "variance_events_detected_shift_uq";
CREATE UNIQUE INDEX "variance_events_detected_shift_uq" ON "variance_events"("shift_id", "source") WHERE "event_type" = 'DETECTED' AND "shift_id" IS NOT NULL;

-- Laci boleh tercatat minus, jadi tutup shift tidak boleh ditolak karena saldo sistemnya minus. Hitungan fisik tetap tidak boleh minus.
ALTER TABLE "shift_account_closings" DROP CONSTRAINT IF EXISTS "shift_closing_balances_chk";
ALTER TABLE "shift_account_closings" ADD CONSTRAINT "shift_closing_balances_chk" CHECK ("actual_balance" >= 0);
