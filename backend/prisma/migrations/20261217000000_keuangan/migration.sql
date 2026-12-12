-- Tahap 7a: kategori dan catatan pemasukan/pengeluaran Owner. Uangnya tetap lewat jurnal buku besar.
ALTER TYPE "JournalSource" ADD VALUE IF NOT EXISTS 'FINANCE_ENTRY';
ALTER TYPE "JournalSource" ADD VALUE IF NOT EXISTS 'FINANCE_ENTRY_REVERSAL';

CREATE TABLE "finance_categories" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "business_id" UUID NOT NULL,
  "kind" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "coa_account_id" UUID NOT NULL,
  "is_active" BOOLEAN NOT NULL DEFAULT true,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT now(),
  CONSTRAINT "finance_categories_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "finance_categories_kind_chk" CHECK ("kind" IN ('INCOME', 'EXPENSE')),
  CONSTRAINT "finance_categories_business_fkey" FOREIGN KEY ("business_id") REFERENCES "businesses"("id"),
  CONSTRAINT "finance_categories_coa_fkey" FOREIGN KEY ("coa_account_id") REFERENCES "chart_of_accounts"("id")
);
CREATE UNIQUE INDEX "finance_categories_name_uq" ON "finance_categories"("business_id", "kind", lower("name"));

CREATE TABLE "finance_entries" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "business_id" UUID NOT NULL,
  "outlet_id" UUID NOT NULL,
  "kind" TEXT NOT NULL,
  "category_id" UUID NOT NULL,
  "account_id" UUID NOT NULL,
  "amount" BIGINT NOT NULL,
  "entry_date" DATE NOT NULL,
  "note" TEXT,
  "journal_entry_id" UUID NOT NULL,
  "reversal_journal_entry_id" UUID,
  "status" TEXT NOT NULL DEFAULT 'POSTED',
  "reversed_at" TIMESTAMPTZ(6),
  "reversal_reason" TEXT,
  "created_by_user_id" UUID NOT NULL,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT now(),
  CONSTRAINT "finance_entries_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "finance_entries_kind_chk" CHECK ("kind" IN ('INCOME', 'EXPENSE')),
  CONSTRAINT "finance_entries_amount_chk" CHECK ("amount" > 0),
  CONSTRAINT "finance_entries_status_chk" CHECK (
    ("status" = 'POSTED' AND "reversal_journal_entry_id" IS NULL) OR
    ("status" = 'REVERSED' AND "reversal_journal_entry_id" IS NOT NULL AND "reversal_reason" IS NOT NULL)
  ),
  CONSTRAINT "finance_entries_business_fkey" FOREIGN KEY ("business_id") REFERENCES "businesses"("id"),
  CONSTRAINT "finance_entries_outlet_fkey" FOREIGN KEY ("outlet_id") REFERENCES "outlets"("id"),
  CONSTRAINT "finance_entries_category_fkey" FOREIGN KEY ("category_id") REFERENCES "finance_categories"("id"),
  CONSTRAINT "finance_entries_account_fkey" FOREIGN KEY ("account_id") REFERENCES "operational_accounts"("id"),
  CONSTRAINT "finance_entries_journal_fkey" FOREIGN KEY ("journal_entry_id") REFERENCES "journal_entries"("id"),
  CONSTRAINT "finance_entries_reversal_fkey" FOREIGN KEY ("reversal_journal_entry_id") REFERENCES "journal_entries"("id"),
  CONSTRAINT "finance_entries_user_fkey" FOREIGN KEY ("created_by_user_id") REFERENCES "users"("id")
);
CREATE INDEX "finance_entries_business_date_idx" ON "finance_entries"("business_id", "entry_date");
