-- Laci kasir yang akunnya dihapus tetap menyimpan riwayat buku besar (append-only), jadi boleh tanpa pemilik
-- asalkan sudah dinonaktifkan. Laci aktif tetap wajib punya kasir pemilik.
ALTER TABLE "operational_accounts" DROP CONSTRAINT "opacc_drawer_owner_chk";
ALTER TABLE "operational_accounts"
  ADD CONSTRAINT "opacc_drawer_owner_chk" CHECK (
    ("category" = 'CASH_DRAWER' AND ("cashier_user_id" IS NOT NULL OR "is_active" = false))
    OR ("category" <> 'CASH_DRAWER' AND "cashier_user_id" IS NULL)
  );
