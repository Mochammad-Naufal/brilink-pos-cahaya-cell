-- BRILink POS Cahaya Cell — migrasi awal (Tahap 1)
-- Bagian 1: tipe enum, tabel, index, foreign key (cerminan schema.prisma).
-- Bagian 2: CHECK constraint, partial unique index, trigger append-only (tidak bisa ditulis di Prisma).

-- ───────── Enum ─────────
CREATE TYPE "UserRole" AS ENUM ('OWNER', 'CASHIER');
CREATE TYPE "AccountStatus" AS ENUM ('ACTIVE', 'INACTIVE', 'LOCKED');
CREATE TYPE "AccountCategory" AS ENUM ('CASH_DRAWER', 'MAIN_CASH', 'BANK_ACCOUNT', 'DIGITAL_ACCOUNT');
CREATE TYPE "CoaType" AS ENUM ('ASSET', 'LIABILITY', 'EQUITY', 'REVENUE', 'EXPENSE');
CREATE TYPE "NormalBalance" AS ENUM ('DEBIT', 'CREDIT');
CREATE TYPE "FundFlow" AS ENUM ('CASH_IN_ACCOUNT_OUT', 'ACCOUNT_IN_CASH_OUT');
CREATE TYPE "ShiftStatus" AS ENUM ('OPEN', 'CLOSED');
CREATE TYPE "OwnerReviewStatus" AS ENUM ('NOT_REVIEWED', 'REVIEWED', 'RESOLVED');
CREATE TYPE "TransactionStatus" AS ENUM ('POSTED', 'REVERSED');
CREATE TYPE "FeePaymentMethod" AS ENUM ('CASH', 'TRANSFER');
CREATE TYPE "JournalKind" AS ENUM ('STANDARD', 'REVERSAL', 'ADJUSTMENT');
CREATE TYPE "JournalSource" AS ENUM ('OPENING_BALANCE', 'TRANSACTION', 'TRANSACTION_REVERSAL', 'ACCOUNT_TRANSFER', 'ACCOUNT_TRANSFER_REVERSAL', 'SHIFT_VARIANCE', 'MANUAL_ADJUSTMENT');
CREATE TYPE "EntrySide" AS ENUM ('DEBIT', 'CREDIT');
CREATE TYPE "TransferStatus" AS ENUM ('POSTED', 'REVERSED');

-- ───────── Tabel ─────────
CREATE TABLE "businesses" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "code" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "is_active" BOOLEAN NOT NULL DEFAULT true,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL,
  CONSTRAINT "businesses_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "outlets" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "business_id" UUID NOT NULL,
  "code" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "address" TEXT,
  "phone" TEXT,
  "timezone" TEXT NOT NULL DEFAULT 'Asia/Jakarta',
  "is_active" BOOLEAN NOT NULL DEFAULT true,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL,
  CONSTRAINT "outlets_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "users" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "business_id" UUID NOT NULL,
  "outlet_id" UUID,
  "username" TEXT NOT NULL,
  "full_name" TEXT NOT NULL,
  "phone" TEXT,
  "role" "UserRole" NOT NULL,
  "password_hash" TEXT NOT NULL,
  "pin_hash" TEXT,
  "must_change_password" BOOLEAN NOT NULL DEFAULT true,
  "account_status" "AccountStatus" NOT NULL DEFAULT 'ACTIVE',
  "failed_login_attempts" INTEGER NOT NULL DEFAULT 0,
  "locked_until" TIMESTAMPTZ(6),
  "last_login_at" TIMESTAMPTZ(6),
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL,
  CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "user_sessions" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "user_id" UUID NOT NULL,
  "refresh_token_hash" TEXT NOT NULL,
  "device_name" TEXT,
  "ip_address" TEXT,
  "user_agent" TEXT,
  "last_activity_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "expires_at" TIMESTAMPTZ(6) NOT NULL,
  "revoked_at" TIMESTAMPTZ(6),
  "revoke_reason" TEXT,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "user_sessions_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "chart_of_accounts" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "business_id" UUID NOT NULL,
  "code" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "account_type" "CoaType" NOT NULL,
  "normal_balance" "NormalBalance" NOT NULL,
  "is_system" BOOLEAN NOT NULL DEFAULT true,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "chart_of_accounts_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "operational_accounts" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "business_id" UUID NOT NULL,
  "outlet_id" UUID NOT NULL,
  "coa_account_id" UUID NOT NULL,
  "category" "AccountCategory" NOT NULL,
  "name" TEXT NOT NULL,
  "institution_name" TEXT,
  "account_number_masked" TEXT,
  "account_number_encrypted" TEXT,
  "cashier_user_id" UUID,
  "opening_balance" BIGINT NOT NULL DEFAULT 0,
  "current_balance" BIGINT NOT NULL DEFAULT 0,
  "version" INTEGER NOT NULL DEFAULT 0,
  "is_active" BOOLEAN NOT NULL DEFAULT true,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL,
  CONSTRAINT "operational_accounts_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "journal_entries" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "business_id" UUID NOT NULL,
  "outlet_id" UUID,
  "journal_number" TEXT NOT NULL,
  "entry_date" DATE NOT NULL,
  "kind" "JournalKind" NOT NULL,
  "source_type" "JournalSource" NOT NULL,
  "source_id" UUID,
  "reverses_journal_id" UUID,
  "description" TEXT NOT NULL,
  "total_amount" BIGINT NOT NULL,
  "created_by_user_id" UUID NOT NULL,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "journal_entries_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "service_types" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "business_id" UUID NOT NULL,
  "code" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "fund_flow" "FundFlow" NOT NULL,
  "fee_follows_principal_account" BOOLEAN NOT NULL DEFAULT false,
  "is_active" BOOLEAN NOT NULL DEFAULT true,
  "sort_order" INTEGER NOT NULL DEFAULT 0,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL,
  CONSTRAINT "service_types_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "service_fee_tiers" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "service_type_id" UUID NOT NULL,
  "min_amount" BIGINT NOT NULL,
  "max_amount" BIGINT,
  "fee_amount" BIGINT NOT NULL,
  "valid_from" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "valid_to" TIMESTAMPTZ(6),
  "created_by_user_id" UUID NOT NULL,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "service_fee_tiers_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "shifts" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "business_id" UUID NOT NULL,
  "outlet_id" UUID NOT NULL,
  "cashier_user_id" UUID NOT NULL,
  "cash_drawer_account_id" UUID NOT NULL,
  "status" "ShiftStatus" NOT NULL DEFAULT 'OPEN',
  "opened_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "closed_at" TIMESTAMPTZ(6),
  "opening_cash" BIGINT NOT NULL,
  "has_variance" BOOLEAN NOT NULL DEFAULT false,
  "owner_review_status" "OwnerReviewStatus" NOT NULL DEFAULT 'NOT_REVIEWED',
  "reviewed_by_user_id" UUID,
  "reviewed_at" TIMESTAMPTZ(6),
  "owner_review_note" TEXT,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL,
  CONSTRAINT "shifts_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "ledger_entries" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "business_id" UUID NOT NULL,
  "journal_entry_id" UUID NOT NULL,
  "coa_account_id" UUID NOT NULL,
  "operational_account_id" UUID,
  "shift_id" UUID,
  "side" "EntrySide" NOT NULL,
  "amount" BIGINT NOT NULL,
  "running_balance_after" BIGINT,
  "description" TEXT,
  "occurred_at" TIMESTAMPTZ(6) NOT NULL,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ledger_entries_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "shift_account_closings" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "shift_id" UUID NOT NULL,
  "operational_account_id" UUID NOT NULL,
  "expected_balance" BIGINT NOT NULL,
  "actual_balance" BIGINT NOT NULL,
  "variance" BIGINT NOT NULL,
  "note" TEXT,
  "adjustment_journal_id" UUID,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "shift_account_closings_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "transactions" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "business_id" UUID NOT NULL,
  "outlet_id" UUID NOT NULL,
  "shift_id" UUID NOT NULL,
  "cashier_user_id" UUID NOT NULL,
  "service_type_id" UUID NOT NULL,
  "transaction_code" TEXT NOT NULL,
  "idempotency_key" TEXT NOT NULL,
  "ref_number" TEXT,
  "customer_name" TEXT,
  "customer_phone" TEXT,
  "destination_account" TEXT,
  "notes" TEXT,
  "principal_amount" BIGINT NOT NULL,
  "standard_fee" BIGINT NOT NULL,
  "actual_fee" BIGINT NOT NULL,
  "is_special_fee" BOOLEAN NOT NULL DEFAULT false,
  "special_fee_note" TEXT,
  "fee_payment_method" "FeePaymentMethod",
  "principal_account_id" UUID NOT NULL,
  "cash_account_id" UUID NOT NULL,
  "fee_account_id" UUID,
  "status" "TransactionStatus" NOT NULL DEFAULT 'POSTED',
  "journal_entry_id" UUID NOT NULL,
  "reversal_journal_entry_id" UUID,
  "reversed_by_user_id" UUID,
  "reversed_at" TIMESTAMPTZ(6),
  "reversal_reason" TEXT,
  "replaces_transaction_id" UUID,
  "needs_review" BOOLEAN NOT NULL DEFAULT false,
  "review_reason" TEXT,
  "occurred_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL,
  CONSTRAINT "transactions_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "account_transfers" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "business_id" UUID NOT NULL,
  "outlet_id" UUID NOT NULL,
  "transfer_number" TEXT NOT NULL,
  "source_account_id" UUID NOT NULL,
  "destination_account_id" UUID NOT NULL,
  "amount" BIGINT NOT NULL,
  "notes" TEXT,
  "status" "TransferStatus" NOT NULL DEFAULT 'POSTED',
  "journal_entry_id" UUID NOT NULL,
  "reversal_journal_entry_id" UUID,
  "reversed_by_user_id" UUID,
  "reversed_at" TIMESTAMPTZ(6),
  "idempotency_key" TEXT NOT NULL,
  "created_by_user_id" UUID NOT NULL,
  "transferred_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "account_transfers_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "document_counters" (
  "business_id" UUID NOT NULL,
  "counter_key" TEXT NOT NULL,
  "last_value" INTEGER NOT NULL DEFAULT 0,
  "updated_at" TIMESTAMPTZ(6) NOT NULL,
  CONSTRAINT "document_counters_pkey" PRIMARY KEY ("business_id", "counter_key")
);

CREATE TABLE "audit_logs" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "business_id" UUID NOT NULL,
  "actor_user_id" UUID,
  "action" TEXT NOT NULL,
  "entity_type" TEXT NOT NULL,
  "entity_id" TEXT,
  "old_values" JSONB,
  "new_values" JSONB,
  "ip_address" TEXT,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "audit_logs_pkey" PRIMARY KEY ("id")
);

-- ───────── Index & unique ─────────
CREATE UNIQUE INDEX "businesses_code_key" ON "businesses"("code");
CREATE INDEX "outlets_business_id_is_active_idx" ON "outlets"("business_id", "is_active");
CREATE UNIQUE INDEX "outlets_business_id_code_key" ON "outlets"("business_id", "code");
CREATE UNIQUE INDEX "users_username_key" ON "users"("username");
CREATE INDEX "users_business_id_role_account_status_idx" ON "users"("business_id", "role", "account_status");
CREATE UNIQUE INDEX "user_sessions_refresh_token_hash_key" ON "user_sessions"("refresh_token_hash");
CREATE INDEX "user_sessions_user_id_revoked_at_idx" ON "user_sessions"("user_id", "revoked_at");
CREATE INDEX "user_sessions_last_activity_at_idx" ON "user_sessions"("last_activity_at");
CREATE UNIQUE INDEX "chart_of_accounts_business_id_code_key" ON "chart_of_accounts"("business_id", "code");
CREATE UNIQUE INDEX "operational_accounts_coa_account_id_key" ON "operational_accounts"("coa_account_id");
CREATE UNIQUE INDEX "operational_accounts_cashier_user_id_key" ON "operational_accounts"("cashier_user_id");
CREATE UNIQUE INDEX "operational_accounts_business_id_name_key" ON "operational_accounts"("business_id", "name");
CREATE INDEX "operational_accounts_business_id_category_is_active_idx" ON "operational_accounts"("business_id", "category", "is_active");
CREATE UNIQUE INDEX "journal_entries_reverses_journal_id_key" ON "journal_entries"("reverses_journal_id");
CREATE UNIQUE INDEX "journal_entries_business_id_journal_number_key" ON "journal_entries"("business_id", "journal_number");
CREATE INDEX "journal_entries_source_type_source_id_idx" ON "journal_entries"("source_type", "source_id");
CREATE INDEX "journal_entries_business_id_entry_date_idx" ON "journal_entries"("business_id", "entry_date");
CREATE UNIQUE INDEX "service_types_business_id_code_key" ON "service_types"("business_id", "code");
CREATE INDEX "service_fee_tiers_service_type_id_valid_to_idx" ON "service_fee_tiers"("service_type_id", "valid_to");
CREATE INDEX "shifts_business_id_outlet_id_opened_at_idx" ON "shifts"("business_id", "outlet_id", "opened_at");
CREATE INDEX "shifts_cashier_user_id_status_idx" ON "shifts"("cashier_user_id", "status");
CREATE INDEX "ledger_entries_journal_entry_id_idx" ON "ledger_entries"("journal_entry_id");
CREATE INDEX "ledger_entries_operational_account_id_occurred_at_idx" ON "ledger_entries"("operational_account_id", "occurred_at");
CREATE INDEX "ledger_entries_shift_id_idx" ON "ledger_entries"("shift_id");
CREATE INDEX "ledger_entries_business_id_occurred_at_idx" ON "ledger_entries"("business_id", "occurred_at");
CREATE UNIQUE INDEX "shift_account_closings_shift_id_operational_account_id_key" ON "shift_account_closings"("shift_id", "operational_account_id");
CREATE UNIQUE INDEX "transactions_business_id_transaction_code_key" ON "transactions"("business_id", "transaction_code");
CREATE UNIQUE INDEX "transactions_business_id_idempotency_key_key" ON "transactions"("business_id", "idempotency_key");
CREATE INDEX "transactions_shift_id_idx" ON "transactions"("shift_id");
CREATE INDEX "transactions_business_id_occurred_at_idx" ON "transactions"("business_id", "occurred_at");
CREATE INDEX "transactions_business_id_status_occurred_at_idx" ON "transactions"("business_id", "status", "occurred_at");
CREATE INDEX "transactions_service_type_id_idx" ON "transactions"("service_type_id");
CREATE INDEX "transactions_replaces_transaction_id_idx" ON "transactions"("replaces_transaction_id");
CREATE UNIQUE INDEX "account_transfers_business_id_transfer_number_key" ON "account_transfers"("business_id", "transfer_number");
CREATE UNIQUE INDEX "account_transfers_business_id_idempotency_key_key" ON "account_transfers"("business_id", "idempotency_key");
CREATE INDEX "account_transfers_business_id_transferred_at_idx" ON "account_transfers"("business_id", "transferred_at");
CREATE INDEX "audit_logs_business_id_created_at_idx" ON "audit_logs"("business_id", "created_at");
CREATE INDEX "audit_logs_entity_type_entity_id_idx" ON "audit_logs"("entity_type", "entity_id");

-- ───────── Foreign key ─────────
ALTER TABLE "outlets" ADD CONSTRAINT "outlets_business_id_fkey" FOREIGN KEY ("business_id") REFERENCES "businesses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "users" ADD CONSTRAINT "users_business_id_fkey" FOREIGN KEY ("business_id") REFERENCES "businesses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "users" ADD CONSTRAINT "users_outlet_id_fkey" FOREIGN KEY ("outlet_id") REFERENCES "outlets"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "user_sessions" ADD CONSTRAINT "user_sessions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "chart_of_accounts" ADD CONSTRAINT "chart_of_accounts_business_id_fkey" FOREIGN KEY ("business_id") REFERENCES "businesses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "operational_accounts" ADD CONSTRAINT "operational_accounts_business_id_fkey" FOREIGN KEY ("business_id") REFERENCES "businesses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "operational_accounts" ADD CONSTRAINT "operational_accounts_outlet_id_fkey" FOREIGN KEY ("outlet_id") REFERENCES "outlets"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "operational_accounts" ADD CONSTRAINT "operational_accounts_coa_account_id_fkey" FOREIGN KEY ("coa_account_id") REFERENCES "chart_of_accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "operational_accounts" ADD CONSTRAINT "operational_accounts_cashier_user_id_fkey" FOREIGN KEY ("cashier_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "journal_entries" ADD CONSTRAINT "journal_entries_business_id_fkey" FOREIGN KEY ("business_id") REFERENCES "businesses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "journal_entries" ADD CONSTRAINT "journal_entries_outlet_id_fkey" FOREIGN KEY ("outlet_id") REFERENCES "outlets"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "journal_entries" ADD CONSTRAINT "journal_entries_created_by_user_id_fkey" FOREIGN KEY ("created_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "journal_entries" ADD CONSTRAINT "journal_entries_reverses_journal_id_fkey" FOREIGN KEY ("reverses_journal_id") REFERENCES "journal_entries"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "service_types" ADD CONSTRAINT "service_types_business_id_fkey" FOREIGN KEY ("business_id") REFERENCES "businesses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "service_fee_tiers" ADD CONSTRAINT "service_fee_tiers_service_type_id_fkey" FOREIGN KEY ("service_type_id") REFERENCES "service_types"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "service_fee_tiers" ADD CONSTRAINT "service_fee_tiers_created_by_user_id_fkey" FOREIGN KEY ("created_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "shifts" ADD CONSTRAINT "shifts_business_id_fkey" FOREIGN KEY ("business_id") REFERENCES "businesses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "shifts" ADD CONSTRAINT "shifts_outlet_id_fkey" FOREIGN KEY ("outlet_id") REFERENCES "outlets"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "shifts" ADD CONSTRAINT "shifts_cashier_user_id_fkey" FOREIGN KEY ("cashier_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "shifts" ADD CONSTRAINT "shifts_cash_drawer_account_id_fkey" FOREIGN KEY ("cash_drawer_account_id") REFERENCES "operational_accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "shifts" ADD CONSTRAINT "shifts_reviewed_by_user_id_fkey" FOREIGN KEY ("reviewed_by_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "ledger_entries" ADD CONSTRAINT "ledger_entries_business_id_fkey" FOREIGN KEY ("business_id") REFERENCES "businesses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ledger_entries" ADD CONSTRAINT "ledger_entries_journal_entry_id_fkey" FOREIGN KEY ("journal_entry_id") REFERENCES "journal_entries"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ledger_entries" ADD CONSTRAINT "ledger_entries_coa_account_id_fkey" FOREIGN KEY ("coa_account_id") REFERENCES "chart_of_accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ledger_entries" ADD CONSTRAINT "ledger_entries_operational_account_id_fkey" FOREIGN KEY ("operational_account_id") REFERENCES "operational_accounts"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "ledger_entries" ADD CONSTRAINT "ledger_entries_shift_id_fkey" FOREIGN KEY ("shift_id") REFERENCES "shifts"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "shift_account_closings" ADD CONSTRAINT "shift_account_closings_shift_id_fkey" FOREIGN KEY ("shift_id") REFERENCES "shifts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "shift_account_closings" ADD CONSTRAINT "shift_account_closings_operational_account_id_fkey" FOREIGN KEY ("operational_account_id") REFERENCES "operational_accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "shift_account_closings" ADD CONSTRAINT "shift_account_closings_adjustment_journal_id_fkey" FOREIGN KEY ("adjustment_journal_id") REFERENCES "journal_entries"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_business_id_fkey" FOREIGN KEY ("business_id") REFERENCES "businesses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_outlet_id_fkey" FOREIGN KEY ("outlet_id") REFERENCES "outlets"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_shift_id_fkey" FOREIGN KEY ("shift_id") REFERENCES "shifts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_cashier_user_id_fkey" FOREIGN KEY ("cashier_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_service_type_id_fkey" FOREIGN KEY ("service_type_id") REFERENCES "service_types"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_principal_account_id_fkey" FOREIGN KEY ("principal_account_id") REFERENCES "operational_accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_cash_account_id_fkey" FOREIGN KEY ("cash_account_id") REFERENCES "operational_accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_fee_account_id_fkey" FOREIGN KEY ("fee_account_id") REFERENCES "operational_accounts"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_journal_entry_id_fkey" FOREIGN KEY ("journal_entry_id") REFERENCES "journal_entries"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_reversal_journal_entry_id_fkey" FOREIGN KEY ("reversal_journal_entry_id") REFERENCES "journal_entries"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_reversed_by_user_id_fkey" FOREIGN KEY ("reversed_by_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_replaces_transaction_id_fkey" FOREIGN KEY ("replaces_transaction_id") REFERENCES "transactions"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "account_transfers" ADD CONSTRAINT "account_transfers_business_id_fkey" FOREIGN KEY ("business_id") REFERENCES "businesses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "account_transfers" ADD CONSTRAINT "account_transfers_outlet_id_fkey" FOREIGN KEY ("outlet_id") REFERENCES "outlets"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "account_transfers" ADD CONSTRAINT "account_transfers_source_account_id_fkey" FOREIGN KEY ("source_account_id") REFERENCES "operational_accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "account_transfers" ADD CONSTRAINT "account_transfers_destination_account_id_fkey" FOREIGN KEY ("destination_account_id") REFERENCES "operational_accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "account_transfers" ADD CONSTRAINT "account_transfers_journal_entry_id_fkey" FOREIGN KEY ("journal_entry_id") REFERENCES "journal_entries"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "account_transfers" ADD CONSTRAINT "account_transfers_reversal_journal_entry_id_fkey" FOREIGN KEY ("reversal_journal_entry_id") REFERENCES "journal_entries"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "account_transfers" ADD CONSTRAINT "account_transfers_created_by_user_id_fkey" FOREIGN KEY ("created_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "account_transfers" ADD CONSTRAINT "account_transfers_reversed_by_user_id_fkey" FOREIGN KEY ("reversed_by_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "document_counters" ADD CONSTRAINT "document_counters_business_id_fkey" FOREIGN KEY ("business_id") REFERENCES "businesses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_business_id_fkey" FOREIGN KEY ("business_id") REFERENCES "businesses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_actor_user_id_fkey" FOREIGN KEY ("actor_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- ═════════ Bagian 2: pengaman integritas (di luar kemampuan Prisma) ═════════

-- Pengguna: Kasir wajib punya outlet; sesi 1 perangkat aktif; hitungan gagal login tidak negatif
ALTER TABLE "users"
  ADD CONSTRAINT "users_cashier_requires_outlet_chk" CHECK ("role" <> 'CASHIER' OR "outlet_id" IS NOT NULL),
  ADD CONSTRAINT "users_failed_login_attempts_chk" CHECK ("failed_login_attempts" >= 0),
  ADD CONSTRAINT "users_locked_requires_until_chk" CHECK ("account_status" <> 'LOCKED' OR "locked_until" IS NOT NULL);

ALTER TABLE "user_sessions"
  ADD CONSTRAINT "user_sessions_expiry_chk" CHECK ("expires_at" > "created_at"),
  ADD CONSTRAINT "user_sessions_revoke_chk" CHECK (("revoked_at" IS NULL) = ("revoke_reason" IS NULL));
CREATE UNIQUE INDEX "user_sessions_one_active_per_user_uq" ON "user_sessions"("user_id") WHERE "revoked_at" IS NULL;

-- COA: akun aset bersaldo normal debit (rekening/kas), pendapatan & ekuitas bersaldo normal kredit
ALTER TABLE "chart_of_accounts"
  ADD CONSTRAINT "coa_type_normal_balance_chk" CHECK (
    ("account_type" IN ('ASSET', 'EXPENSE') AND "normal_balance" = 'DEBIT')
    OR ("account_type" IN ('LIABILITY', 'EQUITY', 'REVENUE') AND "normal_balance" = 'CREDIT')
  );

-- Rekening/kas
ALTER TABLE "operational_accounts"
  ADD CONSTRAINT "opacc_opening_balance_chk" CHECK ("opening_balance" >= 0),
  ADD CONSTRAINT "opacc_drawer_owner_chk" CHECK (
    ("category" = 'CASH_DRAWER' AND "cashier_user_id" IS NOT NULL)
    OR ("category" <> 'CASH_DRAWER' AND "cashier_user_id" IS NULL)
  );
-- Hanya satu Kas Induk per outlet
CREATE UNIQUE INDEX "opacc_one_main_cash_per_outlet_uq" ON "operational_accounts"("outlet_id") WHERE "category" = 'MAIN_CASH';

-- Layanan & fee berjenjang
ALTER TABLE "service_fee_tiers"
  ADD CONSTRAINT "fee_tier_amounts_chk" CHECK ("min_amount" >= 0 AND "fee_amount" >= 0 AND ("max_amount" IS NULL OR "max_amount" >= "min_amount")),
  ADD CONSTRAINT "fee_tier_validity_chk" CHECK ("valid_to" IS NULL OR "valid_to" >= "valid_from");

-- Shift: satu shift terbuka per kasir dan per laci; shift tertutup wajib punya waktu tutup; review Owner konsisten
ALTER TABLE "shifts"
  ADD CONSTRAINT "shifts_opening_cash_chk" CHECK ("opening_cash" >= 0),
  ADD CONSTRAINT "shifts_closed_chk" CHECK (
    ("status" = 'OPEN' AND "closed_at" IS NULL)
    OR ("status" = 'CLOSED' AND "closed_at" IS NOT NULL AND "closed_at" >= "opened_at")
  ),
  ADD CONSTRAINT "shifts_review_chk" CHECK (
    ("owner_review_status" = 'NOT_REVIEWED' AND "reviewed_by_user_id" IS NULL AND "reviewed_at" IS NULL)
    OR ("owner_review_status" <> 'NOT_REVIEWED' AND "reviewed_by_user_id" IS NOT NULL AND "reviewed_at" IS NOT NULL)
  );
CREATE UNIQUE INDEX "shifts_one_open_per_cashier_uq" ON "shifts"("cashier_user_id") WHERE "status" = 'OPEN';
CREATE UNIQUE INDEX "shifts_one_open_per_drawer_uq" ON "shifts"("cash_drawer_account_id") WHERE "status" = 'OPEN';

ALTER TABLE "shift_account_closings"
  ADD CONSTRAINT "shift_closing_balances_chk" CHECK ("expected_balance" >= 0 AND "actual_balance" >= 0),
  ADD CONSTRAINT "shift_closing_variance_chk" CHECK ("variance" = "actual_balance" - "expected_balance"),
  ADD CONSTRAINT "shift_closing_note_chk" CHECK ("variance" = 0 OR ("note" IS NOT NULL AND length(trim("note")) > 0));

-- Jurnal & buku besar
ALTER TABLE "journal_entries"
  ADD CONSTRAINT "journal_total_chk" CHECK ("total_amount" > 0),
  ADD CONSTRAINT "journal_reversal_chk" CHECK (
    ("kind" = 'REVERSAL' AND "reverses_journal_id" IS NOT NULL AND "reverses_journal_id" <> "id")
    OR ("kind" <> 'REVERSAL' AND "reverses_journal_id" IS NULL)
  );

ALTER TABLE "ledger_entries"
  ADD CONSTRAINT "ledger_amount_chk" CHECK ("amount" > 0),
  ADD CONSTRAINT "ledger_running_balance_chk" CHECK (
    ("operational_account_id" IS NOT NULL AND "running_balance_after" IS NOT NULL)
    OR ("operational_account_id" IS NULL AND "running_balance_after" IS NULL AND "shift_id" IS NULL)
  );

-- Transaksi
ALTER TABLE "transactions"
  ADD CONSTRAINT "tx_amounts_chk" CHECK ("principal_amount" > 0 AND "standard_fee" >= 0 AND "actual_fee" >= 0),
  ADD CONSTRAINT "tx_special_fee_chk" CHECK (
    ("is_special_fee" = false AND "actual_fee" = "standard_fee")
    OR ("is_special_fee" = true AND "special_fee_note" IS NOT NULL AND length(trim("special_fee_note")) > 0)
  ),
  ADD CONSTRAINT "tx_fee_payment_chk" CHECK (
    ("actual_fee" > 0 AND "fee_payment_method" IS NOT NULL AND "fee_account_id" IS NOT NULL)
    OR ("actual_fee" = 0 AND "fee_payment_method" IS NULL AND "fee_account_id" IS NULL)
  ),
  ADD CONSTRAINT "tx_status_chk" CHECK (
    ("status" = 'POSTED' AND "reversal_journal_entry_id" IS NULL AND "reversed_at" IS NULL AND "reversed_by_user_id" IS NULL)
    OR ("status" = 'REVERSED' AND "reversal_journal_entry_id" IS NOT NULL AND "reversed_at" IS NOT NULL
        AND "reversed_by_user_id" IS NOT NULL AND "reversal_journal_entry_id" <> "journal_entry_id"
        AND "reversal_reason" IS NOT NULL AND length(trim("reversal_reason")) > 0)
  ),
  ADD CONSTRAINT "tx_replaces_not_self_chk" CHECK ("replaces_transaction_id" IS NULL OR "replaces_transaction_id" <> "id");

-- Transfer internal
ALTER TABLE "account_transfers"
  ADD CONSTRAINT "transfer_amount_chk" CHECK ("amount" > 0 AND "source_account_id" <> "destination_account_id"),
  ADD CONSTRAINT "transfer_status_chk" CHECK (
    ("status" = 'POSTED' AND "reversal_journal_entry_id" IS NULL AND "reversed_by_user_id" IS NULL AND "reversed_at" IS NULL)
    OR ("status" = 'REVERSED' AND "reversal_journal_entry_id" IS NOT NULL AND "reversed_by_user_id" IS NOT NULL
        AND "reversed_at" IS NOT NULL AND "reversal_journal_entry_id" <> "journal_entry_id")
  );

ALTER TABLE "document_counters" ADD CONSTRAINT "doc_counter_chk" CHECK ("last_value" >= 0);

-- Append-only: buku besar, jurnal, audit tidak boleh diubah/dihapus sama sekali
CREATE FUNCTION "forbid_modification"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Tabel % bersifat append-only: % ditolak', TG_TABLE_NAME, TG_OP USING ERRCODE = 'integrity_constraint_violation';
END;
$$;

CREATE TRIGGER "ledger_entries_append_only" BEFORE UPDATE OR DELETE ON "ledger_entries"
  FOR EACH ROW EXECUTE FUNCTION "forbid_modification"();
CREATE TRIGGER "journal_entries_append_only" BEFORE UPDATE OR DELETE ON "journal_entries"
  FOR EACH ROW EXECUTE FUNCTION "forbid_modification"();
CREATE TRIGGER "audit_logs_append_only" BEFORE UPDATE OR DELETE ON "audit_logs"
  FOR EACH ROW EXECUTE FUNCTION "forbid_modification"();

-- Transaksi yang sudah diposting tidak boleh dihapus; kolom finansial tidak boleh diubah
CREATE FUNCTION "protect_transactions"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Transaksi tidak boleh dihapus; gunakan pembalikan (reversal)' USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  IF NEW.principal_amount <> OLD.principal_amount OR NEW.standard_fee <> OLD.standard_fee
     OR NEW.actual_fee <> OLD.actual_fee OR NEW.service_type_id <> OLD.service_type_id
     OR NEW.principal_account_id <> OLD.principal_account_id OR NEW.cash_account_id <> OLD.cash_account_id
     OR NEW.shift_id <> OLD.shift_id OR NEW.journal_entry_id <> OLD.journal_entry_id
     OR NEW.cashier_user_id <> OLD.cashier_user_id THEN
    RAISE EXCEPTION 'Kolom finansial transaksi tidak boleh diubah' USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  IF OLD.status = 'REVERSED' AND NEW.status <> 'REVERSED' THEN
    RAISE EXCEPTION 'Transaksi yang sudah dibalik tidak boleh diaktifkan kembali' USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER "transactions_protect" BEFORE UPDATE OR DELETE ON "transactions"
  FOR EACH ROW EXECUTE FUNCTION "protect_transactions"();
