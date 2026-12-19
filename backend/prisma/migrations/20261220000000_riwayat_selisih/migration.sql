-- Tahap S1: Riwayat Selisih. Satu baris = satu kejadian (muncul, ditinjau, dikonfirmasi, dst), hanya bisa ditambah.
-- Ditulis agar aman dijalankan ulang (IF NOT EXISTS / OR REPLACE / DROP ... IF EXISTS / NOT EXISTS pada pengisian data lama).

CREATE TABLE IF NOT EXISTS "variance_events" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "business_id" UUID NOT NULL,
  "outlet_id" UUID NOT NULL,
  -- SHIFT = selisih saat tutup shift; RECONCILIATION = selisih pada pencocokan saldo.
  "source" TEXT NOT NULL,
  "shift_id" UUID,
  "reconciliation_id" UUID,
  "event_type" TEXT NOT NULL,
  -- Kasir yang terkait selisih (null bila pencocokan dilakukan Owner sendiri).
  "cashier_user_id" UUID,
  -- Pelaku kejadian; null bila dilakukan sistem (shift ditutup otomatis).
  "actor_user_id" UUID,
  -- Total selisih bertanda (negatif = kurang). 0 untuk shift yang ditutup otomatis tanpa hitung kas.
  "amount" BIGINT NOT NULL DEFAULT 0,
  "detail" TEXT,
  "note" TEXT,
  "journal_id" UUID,
  "occurred_at" TIMESTAMPTZ(6) NOT NULL DEFAULT now(),
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT now(),
  CONSTRAINT "variance_events_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "variance_events_source_chk" CHECK (
    ("source" = 'SHIFT' AND "shift_id" IS NOT NULL AND "reconciliation_id" IS NULL)
    OR ("source" = 'RECONCILIATION' AND "reconciliation_id" IS NOT NULL AND "shift_id" IS NULL)
  ),
  CONSTRAINT "variance_events_type_chk" CHECK (
    ("source" = 'SHIFT' AND "event_type" IN ('DETECTED', 'MONITORING', 'CONFIRMED_CASHIER', 'NOT_CASHIER_FAULT', 'RESOLVED_LEGACY'))
    OR ("source" = 'RECONCILIATION' AND "event_type" IN ('DETECTED', 'APPROVED', 'DISMISSED'))
  ),
  CONSTRAINT "variance_events_reason_chk" CHECK (
    "event_type" NOT IN ('NOT_CASHIER_FAULT', 'DISMISSED') OR ("note" IS NOT NULL AND length(trim("note")) > 0)
  ),
  CONSTRAINT "variance_events_business_fkey" FOREIGN KEY ("business_id") REFERENCES "businesses"("id"),
  CONSTRAINT "variance_events_outlet_fkey" FOREIGN KEY ("outlet_id") REFERENCES "outlets"("id"),
  CONSTRAINT "variance_events_shift_fkey" FOREIGN KEY ("shift_id") REFERENCES "shifts"("id"),
  CONSTRAINT "variance_events_recon_fkey" FOREIGN KEY ("reconciliation_id") REFERENCES "cash_reconciliations"("id"),
  CONSTRAINT "variance_events_cashier_fkey" FOREIGN KEY ("cashier_user_id") REFERENCES "users"("id"),
  CONSTRAINT "variance_events_actor_fkey" FOREIGN KEY ("actor_user_id") REFERENCES "users"("id"),
  CONSTRAINT "variance_events_journal_fkey" FOREIGN KEY ("journal_id") REFERENCES "journal_entries"("id")
);
CREATE INDEX IF NOT EXISTS "variance_events_business_time_idx" ON "variance_events"("business_id", "occurred_at");
CREATE INDEX IF NOT EXISTS "variance_events_cashier_time_idx" ON "variance_events"("cashier_user_id", "occurred_at");
CREATE INDEX IF NOT EXISTS "variance_events_shift_idx" ON "variance_events"("shift_id") WHERE "shift_id" IS NOT NULL;
CREATE INDEX IF NOT EXISTS "variance_events_recon_idx" ON "variance_events"("reconciliation_id") WHERE "reconciliation_id" IS NOT NULL;
-- Satu kejadian "muncul" per shift / per pencocokan.
CREATE UNIQUE INDEX IF NOT EXISTS "variance_events_detected_shift_uq" ON "variance_events"("shift_id") WHERE "event_type" = 'DETECTED' AND "shift_id" IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS "variance_events_detected_recon_uq" ON "variance_events"("reconciliation_id") WHERE "event_type" = 'DETECTED' AND "reconciliation_id" IS NOT NULL;

DROP TRIGGER IF EXISTS "variance_events_append_only" ON "variance_events";
CREATE TRIGGER "variance_events_append_only" BEFORE UPDATE OR DELETE ON "variance_events"
  FOR EACH ROW EXECUTE FUNCTION "forbid_modification"();

-- Pengisian data lama (shift dengan selisih atau ditutup otomatis).
INSERT INTO "variance_events" ("business_id", "outlet_id", "source", "shift_id", "event_type", "cashier_user_id", "actor_user_id", "amount", "detail", "note", "journal_id", "occurred_at")
SELECT s.business_id, s.outlet_id, 'SHIFT', s.id, 'DETECTED', s.cashier_user_id, CASE WHEN s.close_type = 'AUTO' THEN NULL ELSE s.cashier_user_id END,
       COALESCE((SELECT sum(c.variance) FROM shift_account_closings c WHERE c.shift_id = s.id), 0),
       CASE WHEN s.close_type = 'AUTO' THEN 'Ditutup otomatis oleh sistem: kasir tidak menutup shift' ELSE
         (SELECT string_agg(a.name || ' ' || CASE WHEN c.variance < 0 THEN 'kurang ' ELSE 'lebih ' END || abs(c.variance)::text, ', ' ORDER BY a.name)
            FROM shift_account_closings c JOIN operational_accounts a ON a.id = c.operational_account_id WHERE c.shift_id = s.id AND c.variance <> 0) END,
       (SELECT string_agg(a.name || ': ' || c.note, '; ' ORDER BY a.name)
          FROM shift_account_closings c JOIN operational_accounts a ON a.id = c.operational_account_id WHERE c.shift_id = s.id AND c.variance <> 0 AND c.note IS NOT NULL),
       (SELECT c.adjustment_journal_id FROM shift_account_closings c WHERE c.shift_id = s.id AND c.adjustment_journal_id IS NOT NULL LIMIT 1),
       COALESCE(s.closed_at, s.updated_at)
  FROM shifts s
 WHERE s.status = 'CLOSED' AND (s.has_variance OR s.close_type = 'AUTO')
   AND NOT EXISTS (SELECT 1 FROM variance_events e WHERE e.shift_id = s.id AND e.event_type = 'DETECTED');

INSERT INTO "variance_events" ("business_id", "outlet_id", "source", "shift_id", "event_type", "cashier_user_id", "actor_user_id", "amount", "note", "occurred_at")
SELECT s.business_id, s.outlet_id, 'SHIFT', s.id, CASE WHEN s.owner_review_status = 'REVIEWED' THEN 'MONITORING' ELSE 'RESOLVED_LEGACY' END,
       s.cashier_user_id, s.reviewed_by_user_id, COALESCE((SELECT sum(c.variance) FROM shift_account_closings c WHERE c.shift_id = s.id), 0), s.owner_review_note, COALESCE(s.reviewed_at, s.updated_at)
  FROM shifts s
 WHERE s.status = 'CLOSED' AND (s.has_variance OR s.close_type = 'AUTO') AND s.owner_review_status IN ('REVIEWED', 'RESOLVED')
   AND NOT EXISTS (SELECT 1 FROM variance_events e WHERE e.shift_id = s.id AND e.event_type IN ('MONITORING', 'RESOLVED_LEGACY'));

-- Pengisian data lama: pencocokan saldo dengan selisih.
INSERT INTO "variance_events" ("business_id", "outlet_id", "source", "reconciliation_id", "event_type", "cashier_user_id", "actor_user_id", "amount", "detail", "note", "occurred_at")
SELECT r.business_id, r.outlet_id, 'RECONCILIATION', r.id, 'DETECTED', CASE WHEN r.source = 'CASHIER_PERMIT' THEN r.performed_by_user_id END, r.performed_by_user_id, r.total_variance,
       (SELECT string_agg(l.account_name || ' ' || CASE WHEN l.variance < 0 THEN 'kurang ' ELSE 'lebih ' END || abs(l.variance)::text, ', ' ORDER BY l.account_name)
          FROM cash_reconciliation_lines l WHERE l.reconciliation_id = r.id AND l.variance <> 0),
       r.note, r.counted_at
  FROM cash_reconciliations r
 WHERE r.has_variance AND NOT EXISTS (SELECT 1 FROM variance_events e WHERE e.reconciliation_id = r.id AND e.event_type = 'DETECTED');

INSERT INTO "variance_events" ("business_id", "outlet_id", "source", "reconciliation_id", "event_type", "cashier_user_id", "actor_user_id", "amount", "note", "journal_id", "occurred_at")
SELECT r.business_id, r.outlet_id, 'RECONCILIATION', r.id, r.status, CASE WHEN r.source = 'CASHIER_PERMIT' THEN r.performed_by_user_id END, r.reviewed_by_user_id, r.total_variance,
       r.review_note, r.adjustment_journal_id, r.reviewed_at
  FROM cash_reconciliations r
 WHERE r.status IN ('APPROVED', 'DISMISSED')
   AND NOT EXISTS (SELECT 1 FROM variance_events e WHERE e.reconciliation_id = r.id AND e.event_type IN ('APPROVED', 'DISMISSED'));
