-- Fee dalam (admin sistem BRI, dipotong dari rekening agen) dan komisi BRI (persen dari fee dalam), serta fee luar (jasa agen).
-- Kolom lama fee_amount / standard_fee / actual_fee kini berarti FEE LUAR. Data lama berisi fee dalam 0 dan komisi 0,
-- jadi perilaku lama tidak berubah sampai Owner mengisi pengaturan baru.
-- Skrip ini aman dijalankan ulang (IF EXISTS / IF NOT EXISTS), termasuk di database yang pernah memakai model 7b lama (agent_share).
ALTER TABLE "service_fee_tiers" DROP COLUMN IF EXISTS "agent_share";
ALTER TABLE "service_fee_tiers" DROP CONSTRAINT IF EXISTS "fee_tier_commission_chk";
ALTER TABLE "service_fee_tiers"
  ADD COLUMN IF NOT EXISTS "system_fee" BIGINT NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "commission_percent" NUMERIC(5,2) NOT NULL DEFAULT 0;
ALTER TABLE "service_fee_tiers"
  ADD CONSTRAINT "fee_tier_commission_chk" CHECK ("system_fee" >= 0 AND "commission_percent" >= 0 AND "commission_percent" <= 100);

-- Snapshot saat transaksi dibuat: fee dalam, persen komisi, dan komisi (dibulatkan ke bawah ke Rupiah).
ALTER TABLE "transactions" DROP COLUMN IF EXISTS "agent_share";
ALTER TABLE "transactions" DROP CONSTRAINT IF EXISTS "tx_commission_chk";
ALTER TABLE "transactions"
  ADD COLUMN IF NOT EXISTS "system_fee" BIGINT NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "commission_percent" NUMERIC(5,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "commission_amount" BIGINT NOT NULL DEFAULT 0;
ALTER TABLE "transactions"
  ADD CONSTRAINT "tx_commission_chk" CHECK ("system_fee" >= 0 AND "commission_amount" >= 0 AND "commission_amount" <= "system_fee");

ALTER TYPE "JournalSource" ADD VALUE IF NOT EXISTS 'COMMISSION_SETTLEMENT';

-- Pencairan komisi dari BRI (diakumulasi lalu cair berkala).
CREATE TABLE IF NOT EXISTS "commission_settlements" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "business_id" UUID NOT NULL,
  "account_id" UUID NOT NULL,
  "amount" BIGINT NOT NULL,
  "settled_on" DATE NOT NULL,
  "note" TEXT,
  "journal_entry_id" UUID NOT NULL,
  "created_by_user_id" UUID NOT NULL,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT now(),
  CONSTRAINT "commission_settlements_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "commission_amount_chk" CHECK ("amount" > 0),
  CONSTRAINT "commission_settlements_business_fkey" FOREIGN KEY ("business_id") REFERENCES "businesses"("id"),
  CONSTRAINT "commission_settlements_account_fkey" FOREIGN KEY ("account_id") REFERENCES "operational_accounts"("id"),
  CONSTRAINT "commission_settlements_journal_fkey" FOREIGN KEY ("journal_entry_id") REFERENCES "journal_entries"("id"),
  CONSTRAINT "commission_settlements_user_fkey" FOREIGN KEY ("created_by_user_id") REFERENCES "users"("id")
);
CREATE INDEX IF NOT EXISTS "commission_settlements_business_idx" ON "commission_settlements"("business_id", "settled_on");

-- Mode transaksi: HANDOVER = pelanggan menyerahkan uang tunai ke agen (alur biasa);
-- SELF_TRANSFER = pelanggan mentransfer sendiri, agen hanya mencatat fee luar (tanpa rekening pokok).
ALTER TABLE "transactions" DROP CONSTRAINT IF EXISTS "tx_mode_chk";
ALTER TABLE "transactions"
  ALTER COLUMN "principal_account_id" DROP NOT NULL,
  ADD COLUMN IF NOT EXISTS "mode" TEXT NOT NULL DEFAULT 'HANDOVER',
  ADD COLUMN IF NOT EXISTS "destination_name" TEXT;
ALTER TABLE "transactions"
  ADD CONSTRAINT "tx_mode_chk" CHECK (
    ("mode" = 'HANDOVER' AND "principal_account_id" IS NOT NULL) OR
    ("mode" = 'SELF_TRANSFER' AND "principal_account_id" IS NULL AND "system_fee" = 0 AND "commission_amount" = 0)
  );
