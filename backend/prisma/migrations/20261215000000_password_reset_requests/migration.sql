-- Permintaan reset password dari kasir (halaman Lupa Password). Owner menyelesaikannya dengan mereset password kasir.
CREATE TABLE "password_reset_requests" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "business_id" UUID NOT NULL,
  "user_id" UUID NOT NULL,
  "requested_at" TIMESTAMPTZ(6) NOT NULL DEFAULT now(),
  "resolved_at" TIMESTAMPTZ(6),
  "resolved_by_user_id" UUID,
  CONSTRAINT "password_reset_requests_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "prr_business_fkey" FOREIGN KEY ("business_id") REFERENCES "businesses"("id"),
  CONSTRAINT "prr_user_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE,
  CONSTRAINT "prr_resolver_fkey" FOREIGN KEY ("resolved_by_user_id") REFERENCES "users"("id") ON DELETE SET NULL
);
-- Satu permintaan terbuka per kasir: meminta berulang tidak menumpuk.
CREATE UNIQUE INDEX "prr_one_open_per_user" ON "password_reset_requests"("user_id") WHERE "resolved_at" IS NULL;
