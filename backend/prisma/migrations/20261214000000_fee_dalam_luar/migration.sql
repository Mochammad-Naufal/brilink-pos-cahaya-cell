-- Fee dalam (admin sistem BRI, dibagi BRI dan agen) dan fee luar (jasa agen, tunai dari nasabah).
-- Kolom lama fee_amount / standard_fee / actual_fee kini berarti FEE LUAR. Fee dalam dan bagian agen berisi 0
-- untuk data lama, jadi perilaku lama tidak berubah sampai Owner mengisi pengaturan baru.
ALTER TABLE "service_fee_tiers"
  ADD COLUMN "system_fee" BIGINT NOT NULL DEFAULT 0,
  ADD COLUMN "agent_share" BIGINT NOT NULL DEFAULT 0,
  ADD CONSTRAINT "fee_tier_share_chk" CHECK ("system_fee" >= 0 AND "agent_share" >= 0 AND "agent_share" <= "system_fee");

ALTER TABLE "transactions"
  ADD COLUMN "system_fee" BIGINT NOT NULL DEFAULT 0,
  ADD COLUMN "agent_share" BIGINT NOT NULL DEFAULT 0,
  ADD CONSTRAINT "tx_agent_share_chk" CHECK ("system_fee" >= 0 AND "agent_share" >= 0 AND "agent_share" <= "system_fee");

ALTER TYPE "JournalSource" ADD VALUE IF NOT EXISTS 'COMMISSION_SETTLEMENT';

-- Pencairan komisi fee dalam dari BRI (diakumulasi lalu cair berkala).
CREATE TABLE "commission_settlements" (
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
CREATE INDEX "commission_settlements_business_idx" ON "commission_settlements"("business_id", "settled_on");
