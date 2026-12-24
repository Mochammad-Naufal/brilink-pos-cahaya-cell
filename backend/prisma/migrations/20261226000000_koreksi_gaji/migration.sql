-- Koreksi gaji: pembayaran yang kasnya sudah dihitung dibetulkan dengan catatan baru, tanpa mengubah atau menghapus catatan lama.
-- Aman dijalankan ulang.
ALTER TYPE "JournalSource" ADD VALUE IF NOT EXISTS 'SALARY_CORRECTION';

-- Kelebihan gaji bulan lalu yang dipotong dari pembayaran ini (terpisah dari tanggungan selisih).
ALTER TABLE "salary_payments" ADD COLUMN IF NOT EXISTS "overpay_deduction" BIGINT NOT NULL DEFAULT 0;
-- Kapan kasir melihat pembatalan pembayaran ini.
ALTER TABLE "salary_payments" ADD COLUMN IF NOT EXISTS "reversal_seen_at" TIMESTAMPTZ(6);
ALTER TABLE "salary_payments" DROP CONSTRAINT IF EXISTS "salary_payments_amount_chk";
ALTER TABLE "salary_payments" ADD CONSTRAINT "salary_payments_amount_chk" CHECK (
  "gross_amount" > 0 AND "deduction_amount" >= 0 AND "overpay_deduction" >= 0 AND ("deduction_amount" + "overpay_deduction") * 2 <= "gross_amount"
  AND "net_amount" = "gross_amount" - "deduction_amount" - "overpay_deduction");

CREATE TABLE IF NOT EXISTS "salary_corrections" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "payment_id" UUID NOT NULL,
  "seq" INTEGER NOT NULL,
  "idempotency_key" UUID NOT NULL,
  "gross_before" BIGINT NOT NULL,
  "deduction_before" BIGINT NOT NULL,
  -- Uang yang menurut catatan sudah di tangan kasir, sebelum dan sesudah koreksi.
  "handed_before" BIGINT NOT NULL,
  "gross_after" BIGINT NOT NULL,
  "deduction_after" BIGINT NOT NULL,
  -- Uang yang menurut Owner benar-benar diserahkan sebelum koreksi ini.
  "handed_actual" BIGINT NOT NULL,
  "handed_after" BIGINT NOT NULL,
  -- NONE = tidak ada uang yang berpindah; PAID_NOW = kekurangan dibayar; RETURNED_NOW = kelebihan dikembalikan; NEXT_SALARY = kelebihan dipotong gaji berikutnya.
  "settlement" TEXT NOT NULL,
  "cash_amount" BIGINT NOT NULL DEFAULT 0,
  "account_id" UUID,
  -- Perubahan kelebihan gaji yang masih harus dikembalikan kasir (positif = bertambah).
  "overpay_delta" BIGINT NOT NULL DEFAULT 0,
  "reason" TEXT NOT NULL,
  "journal_id" UUID NOT NULL,
  "created_by_user_id" UUID NOT NULL,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT now(),
  "seen_at" TIMESTAMPTZ(6),
  CONSTRAINT "salary_corrections_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "salary_corrections_amount_chk" CHECK ("gross_after" > 0 AND "deduction_after" >= 0 AND "deduction_after" * 2 <= "gross_after" AND "handed_actual" >= 0 AND "handed_after" >= 0),
  CONSTRAINT "salary_corrections_settlement_chk" CHECK (
    ("settlement" IN ('NONE', 'NEXT_SALARY') AND "cash_amount" = 0 AND "account_id" IS NULL)
    OR ("settlement" IN ('PAID_NOW', 'RETURNED_NOW') AND "cash_amount" > 0 AND "account_id" IS NOT NULL)),
  CONSTRAINT "salary_corrections_reason_chk" CHECK (length(trim("reason")) >= 10),
  CONSTRAINT "salary_corrections_payment_fkey" FOREIGN KEY ("payment_id") REFERENCES "salary_payments"("id"),
  CONSTRAINT "salary_corrections_account_fkey" FOREIGN KEY ("account_id") REFERENCES "operational_accounts"("id"),
  CONSTRAINT "salary_corrections_journal_fkey" FOREIGN KEY ("journal_id") REFERENCES "journal_entries"("id"),
  CONSTRAINT "salary_corrections_creator_fkey" FOREIGN KEY ("created_by_user_id") REFERENCES "users"("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "salary_corrections_key_uq" ON "salary_corrections"("idempotency_key");
CREATE UNIQUE INDEX IF NOT EXISTS "salary_corrections_seq_uq" ON "salary_corrections"("payment_id", "seq");

-- Sama seperti sebelumnya, ditambah: tanda "sudah dilihat kasir" boleh diisi satu kali.
CREATE OR REPLACE FUNCTION "protect_salary"() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE o JSONB; n JSONB; allowed TEXT[] := ARRAY[]::TEXT[];
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Catatan gaji tidak boleh dihapus' USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  o := to_jsonb(OLD); n := to_jsonb(NEW);
  IF TG_TABLE_NAME = 'salary_payments' THEN
    IF o->>'reversed_at' IS NULL THEN
      allowed := ARRAY['reversed_at', 'reversed_by_user_id', 'reversal_reason', 'reversal_journal_id'];
    ELSIF o->>'reversal_seen_at' IS NULL THEN
      allowed := ARRAY['reversal_seen_at'];
    END IF;
  ELSIF TG_TABLE_NAME = 'salary_corrections' AND o->>'seen_at' IS NULL THEN
    allowed := ARRAY['seen_at'];
  END IF;
  IF (o - allowed) IS DISTINCT FROM (n - allowed) THEN
    RAISE EXCEPTION 'Catatan gaji tidak boleh diubah' USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS "salary_corrections_protect" ON "salary_corrections";
CREATE TRIGGER "salary_corrections_protect" BEFORE UPDATE OR DELETE ON "salary_corrections" FOR EACH ROW EXECUTE FUNCTION "protect_salary"();
