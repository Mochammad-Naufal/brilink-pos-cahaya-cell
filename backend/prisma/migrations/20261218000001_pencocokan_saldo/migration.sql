-- Tahap 8 (bagian 2): Brankas (satu per outlet), izin pencocokan, dan hasil pencocokan saldo global.
-- Ditulis agar aman dijalankan ulang (IF NOT EXISTS / OR REPLACE / DROP ... IF EXISTS).

CREATE UNIQUE INDEX IF NOT EXISTS "opacc_one_safe_per_outlet_uq" ON "operational_accounts"("outlet_id") WHERE "category" = 'SAFE';

-- Izin sementara dari Owner agar satu kasir boleh melakukan pencocokan saldo global.
CREATE TABLE IF NOT EXISTS "cash_reconciliation_permits" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "business_id" UUID NOT NULL,
  "cashier_user_id" UUID NOT NULL,
  "granted_by_user_id" UUID NOT NULL,
  "note" TEXT,
  "expires_at" TIMESTAMPTZ(6) NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'ACTIVE',
  "used_at" TIMESTAMPTZ(6),
  "revoked_at" TIMESTAMPTZ(6),
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT now(),
  CONSTRAINT "cash_permits_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "cash_permits_status_chk" CHECK ("status" IN ('ACTIVE', 'USED', 'REVOKED', 'EXPIRED')),
  CONSTRAINT "cash_permits_used_chk" CHECK (("status" = 'USED') = ("used_at" IS NOT NULL)),
  CONSTRAINT "cash_permits_revoked_chk" CHECK (("status" = 'REVOKED') = ("revoked_at" IS NOT NULL)),
  CONSTRAINT "cash_permits_expiry_chk" CHECK ("expires_at" > "created_at"),
  CONSTRAINT "cash_permits_business_fkey" FOREIGN KEY ("business_id") REFERENCES "businesses"("id"),
  CONSTRAINT "cash_permits_cashier_fkey" FOREIGN KEY ("cashier_user_id") REFERENCES "users"("id"),
  CONSTRAINT "cash_permits_grantor_fkey" FOREIGN KEY ("granted_by_user_id") REFERENCES "users"("id")
);
-- Satu izin aktif per kasir pada satu waktu.
CREATE UNIQUE INDEX IF NOT EXISTS "cash_permits_one_active_per_cashier_uq" ON "cash_reconciliation_permits"("cashier_user_id") WHERE "status" = 'ACTIVE';
CREATE INDEX IF NOT EXISTS "cash_permits_business_created_idx" ON "cash_reconciliation_permits"("business_id", "created_at");

-- Hasil satu kali pencocokan saldo global (oleh Owner sendiri atau kasir berizin).
CREATE TABLE IF NOT EXISTS "cash_reconciliations" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "business_id" UUID NOT NULL,
  "outlet_id" UUID NOT NULL,
  "idempotency_key" TEXT NOT NULL,
  "performed_by_user_id" UUID NOT NULL,
  "source" TEXT NOT NULL,
  "permit_id" UUID,
  "status" TEXT NOT NULL,
  "has_variance" BOOLEAN NOT NULL,
  "total_expected" BIGINT NOT NULL,
  "total_actual" BIGINT NOT NULL,
  "total_variance" BIGINT NOT NULL,
  "note" TEXT,
  "counted_at" TIMESTAMPTZ(6) NOT NULL DEFAULT now(),
  "reviewed_by_user_id" UUID,
  "reviewed_at" TIMESTAMPTZ(6),
  "review_note" TEXT,
  "adjustment_journal_id" UUID,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT now(),
  CONSTRAINT "cash_recon_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "cash_recon_source_chk" CHECK ("source" IN ('OWNER', 'CASHIER_PERMIT') AND (("source" = 'CASHIER_PERMIT') = ("permit_id" IS NOT NULL))),
  CONSTRAINT "cash_recon_status_chk" CHECK ("status" IN ('NO_VARIANCE', 'PENDING_REVIEW', 'APPROVED', 'DISMISSED')),
  CONSTRAINT "cash_recon_total_chk" CHECK ("total_variance" = "total_actual" - "total_expected"),
  CONSTRAINT "cash_recon_variance_flag_chk" CHECK (("status" = 'NO_VARIANCE') = (NOT "has_variance")),
  CONSTRAINT "cash_recon_review_chk" CHECK (
    ("status" IN ('NO_VARIANCE', 'PENDING_REVIEW') AND "reviewed_by_user_id" IS NULL AND "reviewed_at" IS NULL AND "adjustment_journal_id" IS NULL)
    OR ("status" = 'APPROVED' AND "reviewed_by_user_id" IS NOT NULL AND "reviewed_at" IS NOT NULL AND "adjustment_journal_id" IS NOT NULL)
    OR ("status" = 'DISMISSED' AND "reviewed_by_user_id" IS NOT NULL AND "reviewed_at" IS NOT NULL AND "adjustment_journal_id" IS NULL
        AND "review_note" IS NOT NULL AND length(trim("review_note")) > 0)
  ),
  CONSTRAINT "cash_recon_business_fkey" FOREIGN KEY ("business_id") REFERENCES "businesses"("id"),
  CONSTRAINT "cash_recon_outlet_fkey" FOREIGN KEY ("outlet_id") REFERENCES "outlets"("id"),
  CONSTRAINT "cash_recon_performer_fkey" FOREIGN KEY ("performed_by_user_id") REFERENCES "users"("id"),
  CONSTRAINT "cash_recon_permit_fkey" FOREIGN KEY ("permit_id") REFERENCES "cash_reconciliation_permits"("id"),
  CONSTRAINT "cash_recon_reviewer_fkey" FOREIGN KEY ("reviewed_by_user_id") REFERENCES "users"("id"),
  CONSTRAINT "cash_recon_journal_fkey" FOREIGN KEY ("adjustment_journal_id") REFERENCES "journal_entries"("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "cash_recon_idem_uq" ON "cash_reconciliations"("business_id", "idempotency_key");
CREATE UNIQUE INDEX IF NOT EXISTS "cash_recon_permit_uq" ON "cash_reconciliations"("permit_id") WHERE "permit_id" IS NOT NULL;
CREATE INDEX IF NOT EXISTS "cash_recon_business_counted_idx" ON "cash_reconciliations"("business_id", "counted_at");

-- Rincian per kas. counted=false: kas tidak dihitung fisik kali ini, memakai saldo buku (selisih selalu 0).
CREATE TABLE IF NOT EXISTS "cash_reconciliation_lines" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "reconciliation_id" UUID NOT NULL,
  "operational_account_id" UUID NOT NULL,
  "account_name" TEXT NOT NULL,
  "category" TEXT NOT NULL,
  "counted" BOOLEAN NOT NULL,
  "expected_balance" BIGINT NOT NULL,
  "actual_balance" BIGINT NOT NULL,
  "variance" BIGINT NOT NULL,
  CONSTRAINT "cash_recon_lines_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "cash_recon_lines_actual_chk" CHECK (NOT "counted" OR "actual_balance" >= 0),
  CONSTRAINT "cash_recon_lines_variance_chk" CHECK ("variance" = "actual_balance" - "expected_balance" AND ("counted" OR "variance" = 0)),
  CONSTRAINT "cash_recon_lines_recon_fkey" FOREIGN KEY ("reconciliation_id") REFERENCES "cash_reconciliations"("id"),
  CONSTRAINT "cash_recon_lines_account_fkey" FOREIGN KEY ("operational_account_id") REFERENCES "operational_accounts"("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "cash_recon_lines_uq" ON "cash_reconciliation_lines"("reconciliation_id", "operational_account_id");

-- Rincian tidak boleh diubah atau dihapus. Hasil pencocokan dan izin tidak boleh dihapus;
-- hasil hanya boleh berpindah dari PENDING_REVIEW ke APPROVED/DISMISSED tanpa mengubah angka hitungannya.
CREATE OR REPLACE FUNCTION "protect_cash_reconciliations"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Hasil pencocokan saldo tidak boleh dihapus' USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  IF OLD.status <> 'PENDING_REVIEW' THEN
    RAISE EXCEPTION 'Hasil pencocokan saldo yang sudah final tidak boleh diubah' USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  IF NEW.total_expected <> OLD.total_expected OR NEW.total_actual <> OLD.total_actual OR NEW.total_variance <> OLD.total_variance
     OR NEW.has_variance <> OLD.has_variance OR NEW.performed_by_user_id <> OLD.performed_by_user_id
     OR NEW.counted_at <> OLD.counted_at OR NEW.business_id <> OLD.business_id THEN
    RAISE EXCEPTION 'Angka hasil pencocokan saldo tidak boleh diubah' USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS "cash_reconciliations_protect" ON "cash_reconciliations";
CREATE TRIGGER "cash_reconciliations_protect" BEFORE UPDATE OR DELETE ON "cash_reconciliations"
  FOR EACH ROW EXECUTE FUNCTION "protect_cash_reconciliations"();

DROP TRIGGER IF EXISTS "cash_reconciliation_lines_append_only" ON "cash_reconciliation_lines";
CREATE TRIGGER "cash_reconciliation_lines_append_only" BEFORE UPDATE OR DELETE ON "cash_reconciliation_lines"
  FOR EACH ROW EXECUTE FUNCTION "forbid_modification"();

CREATE OR REPLACE FUNCTION "forbid_delete"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Tabel % tidak boleh dihapus', TG_TABLE_NAME USING ERRCODE = 'integrity_constraint_violation';
END;
$$;
DROP TRIGGER IF EXISTS "cash_permits_no_delete" ON "cash_reconciliation_permits";
CREATE TRIGGER "cash_permits_no_delete" BEFORE DELETE ON "cash_reconciliation_permits"
  FOR EACH ROW EXECUTE FUNCTION "forbid_delete"();
