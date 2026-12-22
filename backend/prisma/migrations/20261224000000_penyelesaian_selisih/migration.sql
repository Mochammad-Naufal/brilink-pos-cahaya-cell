-- Penyelesaian selisih: selisih kurang yang dikonfirmasi Owner menjadi tanggungan (piutang) kasir sampai diganti, dipotong gaji, atau dibebaskan.
-- Aman dijalankan ulang. Selisih yang dikonfirmasi SEBELUM migrasi ini tidak otomatis menjadi tanggungan, supaya laporan lama tidak berubah.
ALTER TYPE "JournalSource" ADD VALUE IF NOT EXISTS 'CASHIER_DEBT';
ALTER TYPE "JournalSource" ADD VALUE IF NOT EXISTS 'CASHIER_DEBT_SETTLEMENT';

CREATE TABLE IF NOT EXISTS "cashier_debts" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "business_id" UUID NOT NULL,
  "outlet_id" UUID NOT NULL,
  "cashier_user_id" UUID NOT NULL,
  "shift_id" UUID NOT NULL,
  -- OPENING atau CLOSING: selisih saat buka atau tutup shift itu.
  "phase" TEXT NOT NULL,
  "amount" BIGINT NOT NULL,
  "journal_id" UUID NOT NULL,
  "created_by_user_id" UUID NOT NULL,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT now(),
  -- Tanggapan kasir: ACKNOWLEDGED (mengerti) atau OBJECTED (keberatan, wajib beralasan). Sekali saja.
  "response" TEXT,
  "response_note" TEXT,
  "responded_at" TIMESTAMPTZ(6),
  CONSTRAINT "cashier_debts_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "cashier_debts_phase_chk" CHECK ("phase" IN ('OPENING', 'CLOSING')),
  CONSTRAINT "cashier_debts_amount_chk" CHECK ("amount" > 0),
  CONSTRAINT "cashier_debts_response_chk" CHECK (
    ("response" IS NULL AND "responded_at" IS NULL AND "response_note" IS NULL)
    OR ("response" = 'ACKNOWLEDGED' AND "responded_at" IS NOT NULL)
    OR ("response" = 'OBJECTED' AND "responded_at" IS NOT NULL AND "response_note" IS NOT NULL AND length(trim("response_note")) > 0)
  ),
  CONSTRAINT "cashier_debts_business_fkey" FOREIGN KEY ("business_id") REFERENCES "businesses"("id"),
  CONSTRAINT "cashier_debts_outlet_fkey" FOREIGN KEY ("outlet_id") REFERENCES "outlets"("id"),
  CONSTRAINT "cashier_debts_cashier_fkey" FOREIGN KEY ("cashier_user_id") REFERENCES "users"("id"),
  CONSTRAINT "cashier_debts_shift_fkey" FOREIGN KEY ("shift_id") REFERENCES "shifts"("id"),
  CONSTRAINT "cashier_debts_journal_fkey" FOREIGN KEY ("journal_id") REFERENCES "journal_entries"("id"),
  CONSTRAINT "cashier_debts_creator_fkey" FOREIGN KEY ("created_by_user_id") REFERENCES "users"("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "cashier_debts_shift_phase_uq" ON "cashier_debts"("shift_id", "phase");
CREATE INDEX IF NOT EXISTS "cashier_debts_cashier_idx" ON "cashier_debts"("cashier_user_id", "created_at");

CREATE TABLE IF NOT EXISTS "cashier_debt_settlements" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "debt_id" UUID NOT NULL,
  "idempotency_key" UUID NOT NULL,
  -- PAID: diganti kasir (uang masuk ke account_id). SALARY: dipotong gaji (biaya category_id). WAIVED: dibebaskan (menjadi kerugian toko).
  "method" TEXT NOT NULL,
  "amount" BIGINT NOT NULL,
  "account_id" UUID,
  "category_id" UUID,
  "note" TEXT,
  "journal_id" UUID NOT NULL,
  "created_by_user_id" UUID NOT NULL,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT now(),
  "reversed_at" TIMESTAMPTZ(6),
  "reversed_by_user_id" UUID,
  "reversal_reason" TEXT,
  "reversal_journal_id" UUID,
  CONSTRAINT "cashier_debt_settlements_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "cashier_debt_settlements_amount_chk" CHECK ("amount" > 0),
  CONSTRAINT "cashier_debt_settlements_method_chk" CHECK (
    ("method" = 'PAID' AND "account_id" IS NOT NULL AND "category_id" IS NULL)
    OR ("method" = 'SALARY' AND "category_id" IS NOT NULL AND "account_id" IS NULL)
    OR ("method" = 'WAIVED' AND "account_id" IS NULL AND "category_id" IS NULL AND "note" IS NOT NULL AND length(trim("note")) > 0)
  ),
  CONSTRAINT "cashier_debt_settlements_reversal_chk" CHECK (
    ("reversed_at" IS NULL AND "reversed_by_user_id" IS NULL AND "reversal_reason" IS NULL AND "reversal_journal_id" IS NULL)
    OR ("reversed_at" IS NOT NULL AND "reversed_by_user_id" IS NOT NULL AND length(trim("reversal_reason")) > 0 AND "reversal_journal_id" IS NOT NULL)
  ),
  CONSTRAINT "cashier_debt_settlements_debt_fkey" FOREIGN KEY ("debt_id") REFERENCES "cashier_debts"("id"),
  CONSTRAINT "cashier_debt_settlements_account_fkey" FOREIGN KEY ("account_id") REFERENCES "operational_accounts"("id"),
  CONSTRAINT "cashier_debt_settlements_category_fkey" FOREIGN KEY ("category_id") REFERENCES "finance_categories"("id"),
  CONSTRAINT "cashier_debt_settlements_journal_fkey" FOREIGN KEY ("journal_id") REFERENCES "journal_entries"("id"),
  CONSTRAINT "cashier_debt_settlements_rev_journal_fkey" FOREIGN KEY ("reversal_journal_id") REFERENCES "journal_entries"("id"),
  CONSTRAINT "cashier_debt_settlements_creator_fkey" FOREIGN KEY ("created_by_user_id") REFERENCES "users"("id"),
  CONSTRAINT "cashier_debt_settlements_reverser_fkey" FOREIGN KEY ("reversed_by_user_id") REFERENCES "users"("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "cashier_debt_settlements_key_uq" ON "cashier_debt_settlements"("idempotency_key");
CREATE INDEX IF NOT EXISTS "cashier_debt_settlements_debt_idx" ON "cashier_debt_settlements"("debt_id");

-- Tidak boleh dihapus. Yang boleh berubah hanya: tanggapan kasir (sekali) dan pembatalan penyelesaian (sekali).
CREATE OR REPLACE FUNCTION "protect_cashier_debts"() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE o JSONB; n JSONB; allowed TEXT[];
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Tanggungan kasir dan penyelesaiannya tidak boleh dihapus' USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  o := to_jsonb(OLD); n := to_jsonb(NEW);
  IF TG_TABLE_NAME = 'cashier_debts' THEN
    allowed := CASE WHEN o->>'responded_at' IS NULL THEN ARRAY['response', 'response_note', 'responded_at'] ELSE ARRAY[]::TEXT[] END;
  ELSE
    allowed := CASE WHEN o->>'reversed_at' IS NULL THEN ARRAY['reversed_at', 'reversed_by_user_id', 'reversal_reason', 'reversal_journal_id'] ELSE ARRAY[]::TEXT[] END;
  END IF;
  IF (o - allowed) IS DISTINCT FROM (n - allowed) THEN
    RAISE EXCEPTION 'Tanggungan kasir dan penyelesaiannya tidak boleh diubah' USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS "cashier_debts_protect" ON "cashier_debts";
CREATE TRIGGER "cashier_debts_protect" BEFORE UPDATE OR DELETE ON "cashier_debts" FOR EACH ROW EXECUTE FUNCTION "protect_cashier_debts"();
DROP TRIGGER IF EXISTS "cashier_debt_settlements_protect" ON "cashier_debt_settlements";
CREATE TRIGGER "cashier_debt_settlements_protect" BEFORE UPDATE OR DELETE ON "cashier_debt_settlements" FOR EACH ROW EXECUTE FUNCTION "protect_cashier_debts"();

ALTER TABLE "variance_events" DROP CONSTRAINT IF EXISTS "variance_events_type_chk";
ALTER TABLE "variance_events" ADD CONSTRAINT "variance_events_type_chk" CHECK (
  ("source" IN ('SHIFT', 'SHIFT_OPENING') AND "event_type" IN ('DETECTED', 'MONITORING', 'CONFIRMED_CASHIER', 'NOT_CASHIER_FAULT', 'RESOLVED_LEGACY',
     'RECOUNT_REQUESTED', 'RECOUNT_CANCELLED', 'RECOUNT_MATCHED', 'RECOUNT_DIFFERENT', 'RECOUNT_APPLIED', 'RECOUNT_DISMISSED',
     'CASHIER_ACKNOWLEDGED', 'CASHIER_OBJECTED', 'SETTLED_PAID', 'SETTLED_SALARY', 'SETTLED_WAIVED', 'SETTLEMENT_REVERSED'))
  OR ("source" = 'RECONCILIATION' AND "event_type" IN ('DETECTED', 'APPROVED', 'DISMISSED'))
);
