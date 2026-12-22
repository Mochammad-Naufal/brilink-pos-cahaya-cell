-- Permintaan "hitung ulang laci" dari Owner saat meninjau selisih buka/tutup shift. Aman dijalankan ulang.
ALTER TYPE "JournalSource" ADD VALUE IF NOT EXISTS 'DRAWER_RECOUNT';

CREATE TABLE IF NOT EXISTS "drawer_recounts" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "business_id" UUID NOT NULL,
  "outlet_id" UUID NOT NULL,
  "shift_id" UUID NOT NULL,
  "phase" TEXT NOT NULL,
  "cashier_user_id" UUID NOT NULL,
  "drawer_account_id" UUID NOT NULL,
  -- REQUESTED: menunggu kasir. PENDING_REVIEW: hasil beda, menunggu Owner. MATCHED: cocok. APPLIED: saldo disesuaikan.
  -- DISMISSED: hasil tidak dipakai. CANCELLED: dibatalkan sebelum dihitung.
  "status" TEXT NOT NULL DEFAULT 'REQUESTED',
  "message" TEXT,
  "requested_by_user_id" UUID NOT NULL,
  "requested_at" TIMESTAMPTZ(6) NOT NULL DEFAULT now(),
  "expected_balance" BIGINT,
  "actual_balance" BIGINT,
  "variance" BIGINT,
  "cashier_note" TEXT,
  "counted_at" TIMESTAMPTZ(6),
  "decided_by_user_id" UUID,
  "decided_at" TIMESTAMPTZ(6),
  "decision_note" TEXT,
  "adjustment_journal_id" UUID,
  CONSTRAINT "drawer_recounts_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "drawer_recounts_phase_chk" CHECK ("phase" IN ('OPENING', 'CLOSING')),
  CONSTRAINT "drawer_recounts_status_chk" CHECK ("status" IN ('REQUESTED', 'PENDING_REVIEW', 'MATCHED', 'APPLIED', 'DISMISSED', 'CANCELLED')),
  CONSTRAINT "drawer_recounts_counted_chk" CHECK (
    ("status" IN ('REQUESTED', 'CANCELLED') AND "counted_at" IS NULL AND "actual_balance" IS NULL AND "expected_balance" IS NULL AND "variance" IS NULL)
    OR ("status" IN ('PENDING_REVIEW', 'MATCHED', 'APPLIED', 'DISMISSED') AND "counted_at" IS NOT NULL AND "actual_balance" >= 0
        AND "variance" = "actual_balance" - "expected_balance" AND ("status" = 'MATCHED') = ("variance" = 0))
  ),
  CONSTRAINT "drawer_recounts_decided_chk" CHECK (("status" IN ('APPLIED', 'DISMISSED', 'CANCELLED')) = ("decided_at" IS NOT NULL AND "decided_by_user_id" IS NOT NULL)),
  CONSTRAINT "drawer_recounts_journal_chk" CHECK (("status" = 'APPLIED') = ("adjustment_journal_id" IS NOT NULL)),
  CONSTRAINT "drawer_recounts_business_fkey" FOREIGN KEY ("business_id") REFERENCES "businesses"("id"),
  CONSTRAINT "drawer_recounts_outlet_fkey" FOREIGN KEY ("outlet_id") REFERENCES "outlets"("id"),
  CONSTRAINT "drawer_recounts_shift_fkey" FOREIGN KEY ("shift_id") REFERENCES "shifts"("id"),
  CONSTRAINT "drawer_recounts_cashier_fkey" FOREIGN KEY ("cashier_user_id") REFERENCES "users"("id"),
  CONSTRAINT "drawer_recounts_drawer_fkey" FOREIGN KEY ("drawer_account_id") REFERENCES "operational_accounts"("id"),
  CONSTRAINT "drawer_recounts_requester_fkey" FOREIGN KEY ("requested_by_user_id") REFERENCES "users"("id"),
  CONSTRAINT "drawer_recounts_decider_fkey" FOREIGN KEY ("decided_by_user_id") REFERENCES "users"("id"),
  CONSTRAINT "drawer_recounts_journal_fkey" FOREIGN KEY ("adjustment_journal_id") REFERENCES "journal_entries"("id")
);
-- Satu permintaan yang belum selesai per laci.
CREATE UNIQUE INDEX IF NOT EXISTS "drawer_recounts_one_active_uq" ON "drawer_recounts"("drawer_account_id") WHERE "status" IN ('REQUESTED', 'PENDING_REVIEW');
CREATE INDEX IF NOT EXISTS "drawer_recounts_shift_idx" ON "drawer_recounts"("shift_id");

-- Tidak boleh dihapus; yang sudah selesai dan angka yang sudah dihitung tidak boleh diubah.
CREATE OR REPLACE FUNCTION "protect_drawer_recounts"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Hitung ulang laci tidak boleh dihapus' USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  IF OLD."status" NOT IN ('REQUESTED', 'PENDING_REVIEW')
     OR (OLD."counted_at" IS NOT NULL AND (NEW."actual_balance" IS DISTINCT FROM OLD."actual_balance" OR NEW."expected_balance" IS DISTINCT FROM OLD."expected_balance" OR NEW."counted_at" IS DISTINCT FROM OLD."counted_at")) THEN
    RAISE EXCEPTION 'Hasil hitung ulang laci tidak boleh diubah' USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS "drawer_recounts_protect" ON "drawer_recounts";
CREATE TRIGGER "drawer_recounts_protect" BEFORE UPDATE OR DELETE ON "drawer_recounts" FOR EACH ROW EXECUTE FUNCTION "protect_drawer_recounts"();

ALTER TABLE "variance_events" DROP CONSTRAINT IF EXISTS "variance_events_type_chk";
ALTER TABLE "variance_events" ADD CONSTRAINT "variance_events_type_chk" CHECK (
  ("source" IN ('SHIFT', 'SHIFT_OPENING') AND "event_type" IN ('DETECTED', 'MONITORING', 'CONFIRMED_CASHIER', 'NOT_CASHIER_FAULT', 'RESOLVED_LEGACY',
     'RECOUNT_REQUESTED', 'RECOUNT_CANCELLED', 'RECOUNT_MATCHED', 'RECOUNT_DIFFERENT', 'RECOUNT_APPLIED', 'RECOUNT_DISMISSED'))
  OR ("source" = 'RECONCILIATION' AND "event_type" IN ('DETECTED', 'APPROVED', 'DISMISSED'))
);
