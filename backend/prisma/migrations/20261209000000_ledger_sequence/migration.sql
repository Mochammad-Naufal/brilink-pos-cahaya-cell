-- Urutan sisip pasti untuk buku besar.
-- Waktu (occurred_at/created_at) tidak cukup: semua baris dalam satu transaksi database berwaktu sama, dan dua transaksi
-- bersamaan bisa selesai berlawanan dengan urutan mulainya. `seq` diberikan saat baris ditulis, yaitu ketika rekening
-- sedang terkunci, sehingga urutannya sama dengan urutan perubahan saldo. Dipakai untuk menentukan baris "terakhir"
-- sebuah rekening (pengecekan integritas) dan, kelak, mutasi rekening berurutan.
ALTER TABLE "ledger_entries" ADD COLUMN "seq" BIGINT GENERATED ALWAYS AS IDENTITY;
CREATE UNIQUE INDEX "ledger_entries_seq_key" ON "ledger_entries"("seq");
CREATE INDEX "ledger_entries_operational_account_id_seq_idx" ON "ledger_entries"("operational_account_id", "seq");
