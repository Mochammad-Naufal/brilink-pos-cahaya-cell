-- Tahap 8 (bagian 1): jenis kas baru "Brankas" dan sumber jurnal pencocokan saldo.
-- Nilai enum baru tidak boleh dipakai di migrasi yang sama, jadi pemakaiannya ada di migrasi berikutnya.
ALTER TYPE "AccountCategory" ADD VALUE IF NOT EXISTS 'SAFE';
ALTER TYPE "JournalSource" ADD VALUE IF NOT EXISTS 'CASH_RECONCILIATION';
