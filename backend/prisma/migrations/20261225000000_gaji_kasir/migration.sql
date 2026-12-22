-- Gaji kasir: nominal per bulan, pembayaran gaji, dan rencana potongan tanggungan dari gaji berikutnya.
-- Aman dijalankan ulang. "Potong gaji" yang sudah tercatat sebelum migrasi ini tetap berlaku apa adanya.
ALTER TYPE "JournalSource" ADD VALUE IF NOT EXISTS 'SALARY_PAYMENT';

-- Riwayat nominal gaji. Perubahan selalu berupa baris baru; yang berlaku untuk satu bulan adalah effective_month terbesar yang <= bulan itu, lalu yang terakhir dibuat.
CREATE TABLE IF NOT EXISTS "salary_rates" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "business_id" UUID NOT NULL,
  "cashier_user_id" UUID NOT NULL,
  "amount" BIGINT NOT NULL,
  "effective_month" DATE NOT NULL,
  "created_by_user_id" UUID NOT NULL,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT clock_timestamp(),
  CONSTRAINT "salary_rates_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "salary_rates_amount_chk" CHECK ("amount" > 0),
  CONSTRAINT "salary_rates_month_chk" CHECK (EXTRACT(DAY FROM "effective_month") = 1),
  CONSTRAINT "salary_rates_business_fkey" FOREIGN KEY ("business_id") REFERENCES "businesses"("id"),
  CONSTRAINT "salary_rates_cashier_fkey" FOREIGN KEY ("cashier_user_id") REFERENCES "users"("id"),
  CONSTRAINT "salary_rates_creator_fkey" FOREIGN KEY ("created_by_user_id") REFERENCES "users"("id")
);
CREATE INDEX IF NOT EXISTS "salary_rates_cashier_idx" ON "salary_rates"("cashier_user_id", "effective_month", "created_at");

CREATE TABLE IF NOT EXISTS "salary_payments" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "business_id" UUID NOT NULL,
  "outlet_id" UUID NOT NULL,
  "cashier_user_id" UUID NOT NULL,
  "idempotency_key" UUID NOT NULL,
  -- Tanggal 1 dari bulan gaji.
  "period" DATE NOT NULL,
  "gross_amount" BIGINT NOT NULL,
  "deduction_amount" BIGINT NOT NULL,
  "net_amount" BIGINT NOT NULL,
  "account_id" UUID NOT NULL,
  "category_id" UUID NOT NULL,
  "note" TEXT,
  "journal_id" UUID NOT NULL,
  "created_by_user_id" UUID NOT NULL,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT now(),
  "reversed_at" TIMESTAMPTZ(6),
  "reversed_by_user_id" UUID,
  "reversal_reason" TEXT,
  "reversal_journal_id" UUID,
  CONSTRAINT "salary_payments_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "salary_payments_period_chk" CHECK (EXTRACT(DAY FROM "period") = 1),
  -- Batas potongan 50% dari gaji (PP 36/2021 pasal 65).
  CONSTRAINT "salary_payments_amount_chk" CHECK ("gross_amount" > 0 AND "deduction_amount" >= 0 AND "deduction_amount" * 2 <= "gross_amount" AND "net_amount" = "gross_amount" - "deduction_amount"),
  CONSTRAINT "salary_payments_reversal_chk" CHECK (
    ("reversed_at" IS NULL AND "reversed_by_user_id" IS NULL AND "reversal_reason" IS NULL AND "reversal_journal_id" IS NULL)
    OR ("reversed_at" IS NOT NULL AND "reversed_by_user_id" IS NOT NULL AND length(trim("reversal_reason")) > 0 AND "reversal_journal_id" IS NOT NULL)
  ),
  CONSTRAINT "salary_payments_business_fkey" FOREIGN KEY ("business_id") REFERENCES "businesses"("id"),
  CONSTRAINT "salary_payments_outlet_fkey" FOREIGN KEY ("outlet_id") REFERENCES "outlets"("id"),
  CONSTRAINT "salary_payments_cashier_fkey" FOREIGN KEY ("cashier_user_id") REFERENCES "users"("id"),
  CONSTRAINT "salary_payments_account_fkey" FOREIGN KEY ("account_id") REFERENCES "operational_accounts"("id"),
  CONSTRAINT "salary_payments_category_fkey" FOREIGN KEY ("category_id") REFERENCES "finance_categories"("id"),
  CONSTRAINT "salary_payments_journal_fkey" FOREIGN KEY ("journal_id") REFERENCES "journal_entries"("id"),
  CONSTRAINT "salary_payments_rev_journal_fkey" FOREIGN KEY ("reversal_journal_id") REFERENCES "journal_entries"("id"),
  CONSTRAINT "salary_payments_creator_fkey" FOREIGN KEY ("created_by_user_id") REFERENCES "users"("id"),
  CONSTRAINT "salary_payments_reverser_fkey" FOREIGN KEY ("reversed_by_user_id") REFERENCES "users"("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "salary_payments_key_uq" ON "salary_payments"("idempotency_key");
-- Satu bulan hanya bisa dibayar sekali, kecuali pembayaran sebelumnya dibatalkan.
CREATE UNIQUE INDEX IF NOT EXISTS "salary_payments_period_uq" ON "salary_payments"("cashier_user_id", "period") WHERE "reversed_at" IS NULL;

CREATE OR REPLACE FUNCTION "protect_salary"() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE o JSONB; n JSONB; allowed TEXT[] := ARRAY[]::TEXT[];
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Catatan gaji tidak boleh dihapus' USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  o := to_jsonb(OLD); n := to_jsonb(NEW);
  IF TG_TABLE_NAME = 'salary_payments' AND o->>'reversed_at' IS NULL THEN
    allowed := ARRAY['reversed_at', 'reversed_by_user_id', 'reversal_reason', 'reversal_journal_id'];
  END IF;
  IF (o - allowed) IS DISTINCT FROM (n - allowed) THEN
    RAISE EXCEPTION 'Catatan gaji tidak boleh diubah' USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS "salary_rates_protect" ON "salary_rates";
CREATE TRIGGER "salary_rates_protect" BEFORE UPDATE OR DELETE ON "salary_rates" FOR EACH ROW EXECUTE FUNCTION "protect_salary"();
DROP TRIGGER IF EXISTS "salary_payments_protect" ON "salary_payments";
CREATE TRIGGER "salary_payments_protect" BEFORE UPDATE OR DELETE ON "salary_payments" FOR EACH ROW EXECUTE FUNCTION "protect_salary"();

-- Rencana potongan: tanggungan belum lunas sampai gajinya benar-benar dibayar.
ALTER TABLE "cashier_debts" ADD COLUMN IF NOT EXISTS "salary_plan_amount" BIGINT;
ALTER TABLE "cashier_debts" DROP CONSTRAINT IF EXISTS "cashier_debts_plan_chk";
ALTER TABLE "cashier_debts" ADD CONSTRAINT "cashier_debts_plan_chk" CHECK ("salary_plan_amount" IS NULL OR ("salary_plan_amount" > 0 AND "salary_plan_amount" <= "amount"));
ALTER TABLE "cashier_debt_settlements" ADD COLUMN IF NOT EXISTS "salary_payment_id" UUID;
ALTER TABLE "cashier_debt_settlements" DROP CONSTRAINT IF EXISTS "cashier_debt_settlements_salary_fkey";
ALTER TABLE "cashier_debt_settlements" ADD CONSTRAINT "cashier_debt_settlements_salary_fkey" FOREIGN KEY ("salary_payment_id") REFERENCES "salary_payments"("id");
CREATE INDEX IF NOT EXISTS "cashier_debt_settlements_salary_idx" ON "cashier_debt_settlements"("salary_payment_id");

-- Sama seperti sebelumnya, ditambah: rencana potongan boleh diubah.
CREATE OR REPLACE FUNCTION "protect_cashier_debts"() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE o JSONB; n JSONB; allowed TEXT[];
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Tanggungan kasir dan penyelesaiannya tidak boleh dihapus' USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  o := to_jsonb(OLD); n := to_jsonb(NEW);
  IF TG_TABLE_NAME = 'cashier_debts' THEN
    allowed := CASE WHEN o->>'responded_at' IS NULL THEN ARRAY['salary_plan_amount', 'response', 'response_note', 'responded_at'] ELSE ARRAY['salary_plan_amount'] END;
  ELSE
    allowed := CASE WHEN o->>'reversed_at' IS NULL THEN ARRAY['reversed_at', 'reversed_by_user_id', 'reversal_reason', 'reversal_journal_id'] ELSE ARRAY[]::TEXT[] END;
  END IF;
  IF (o - allowed) IS DISTINCT FROM (n - allowed) THEN
    RAISE EXCEPTION 'Tanggungan kasir dan penyelesaiannya tidak boleh diubah' USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NEW;
END $$;

ALTER TABLE "variance_events" DROP CONSTRAINT IF EXISTS "variance_events_type_chk";
ALTER TABLE "variance_events" ADD CONSTRAINT "variance_events_type_chk" CHECK (
  ("source" IN ('SHIFT', 'SHIFT_OPENING') AND "event_type" IN ('DETECTED', 'MONITORING', 'CONFIRMED_CASHIER', 'NOT_CASHIER_FAULT', 'RESOLVED_LEGACY',
     'RECOUNT_REQUESTED', 'RECOUNT_CANCELLED', 'RECOUNT_MATCHED', 'RECOUNT_DIFFERENT', 'RECOUNT_APPLIED', 'RECOUNT_DISMISSED',
     'CASHIER_ACKNOWLEDGED', 'CASHIER_OBJECTED', 'SETTLED_PAID', 'SETTLED_SALARY', 'SETTLED_WAIVED', 'SETTLEMENT_REVERSED',
     'SALARY_PLANNED', 'SALARY_PLAN_CANCELLED'))
  OR ("source" = 'RECONCILIATION' AND "event_type" IN ('DETECTED', 'APPROVED', 'DISMISSED'))
);
CREATE INDEX IF NOT EXISTS "salary_payments_cashier_idx" ON "salary_payments"("cashier_user_id", "period");
