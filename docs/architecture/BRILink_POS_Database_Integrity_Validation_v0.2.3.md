# BRILink POS — Database Integrity Validation Summary (v0.2.3)

**Baseline:** `docs/architecture/BRILink_POS_Database_Integrity_Validation_v0.2.2.md`  
**Target Validasi:** `docs/architecture/BRILink_POS_Database_Requirements_v0.2.3.md`  
**Tanggal:** 3 Desember 2026  
**Klasifikasi Uji:** **Conceptual Design Validation** *(spesifikasi arsitektur PostgreSQL pra-DDL, belum dieksekusi pada instance DB nyata)*.

---

## 1. Pembaruan Mekanisme PostgreSQL Enforcement (`v0.2.2` → `v0.2.3`)

Mempertahankan penuh seluruh 20 mekanisme dari `v0.2.2` dengan **3 koreksi presisi** berikut:

| Mekanisme Terdampak | Koreksi Presisi pada `v0.2.3` |
| :--- | :--- |
| **`BEFORE INSERT` Trigger (`ledger_entries` & `operational_accounts`)** | 1. **`ledger_entries`:** Mengunci `operational_accounts` (`FOR UPDATE`), menghitung `signed_delta` berbasis `coa.normal_balance`, dan **mengisi `NEW.running_balance_after`** sebelum baris ditulis ke heap (nol `UPDATE` pada `ledger_entries`).<br>2. **`operational_accounts`:** Memvalidasi bahwa `coa_account_id` memiliki **`account_type = 'asset' AND normal_balance = 'debit'`**. |
| **`AFTER INSERT` Trigger (`ledger_entries` — `SECURITY DEFINER`)** | Memperbarui `operational_accounts.current_balance` (`+ signed_delta`, `version + 1`) dan `shifts.total_cash_in/out` (`+ expected_cash`) dengan hak `db_owner` (`SECURITY DEFINER`, `SET search_path = public, pg_temp`), sehingga tetap berjalan meski `app_role` tidak memiliki hak `UPDATE` pada kolom saldo. |
| **Database Privileges (`app_role` Non-Bypassable Protection)** | Menghapus mekanisme `SET LOCAL app.*` dan mencabut **`REVOKE UPDATE (current_balance, opening_balance, opening_balance_journal_id, coa_account_id, version) ON operational_accounts FROM app_role`** serta **`REVOKE UPDATE (opening_cash, total_cash_in, total_cash_out, expected_cash, cashier_user_id, outlet_id, cash_drawer_account_id, opened_at) ON shifts FROM app_role`**. |

---

## 2. Synchronized Extended Validation Test Matrix (**36 Skenario** — `VT-01` s/d `VT-36`)

Seluruh 36 skenario dari `v0.2.2` (`VT-01` s/d `VT-36`) tetap berlaku penuh tanpa pengurangan, dengan sinkronisasi penamaan jumlah (**36 skenario**, bukan 35) serta pembaruan detail penegakan pada skenario terkait:

| Range / Test ID | Ringkasan Cakupan & Status Penyelarasan di `v0.2.3` |
| :--- | :--- |
| **`VT-01` – `VT-20`** | Tetap sama seperti `v0.2.2` (COA mapping, shift-drawer FK, fee `actual_fee > 0` & `OD-FEE-01`, fee eligibility, FCM session ownership, employee role, shift closing checks, rekonsiliasi `matched`, larangan insert ledger ke `posted`, reversal mirror & 1x batas, settlement checks, polimorfik `source_type/id`, mutasi luar/dalam shift, isolasi tenant). |
| **`VT-21` – `VT-23`** | Tetap sama seperti `v0.2.2` (anti-siklus replacement chain 2-node & 3+-node via imutabilitas `reversed_from_transaction_id` + `WITH RECURSIVE` guard). |
| **`VT-24`** *(Diperbarui)* | **`app_role` mencoba `UPDATE operational_accounts SET current_balance = ...` secara langsung:** Ditolak langsung oleh PostgreSQL Privilege (`42501 insufficient_privilege` karena column-level `REVOKE UPDATE`) + `BEFORE UPDATE` trigger + Deferred Check, tanpa celah bypass `SET LOCAL`. |
| **`VT-25`** *(Diperbarui)* | **Dua transaksi paralel memutasi `operational_account` yang sama:** Diserialisasi oleh `SELECT ... FOR UPDATE ORDER BY id ASC`; **`BEFORE INSERT`** trigger menghitung `NEW.running_balance_after` secara berurutan dan **`AFTER INSERT` `SECURITY DEFINER`** trigger memperbarui `current_balance` secara konsisten tanpa deadlock. |
| **`VT-26` – `VT-30`** | Tetap sama seperti `v0.2.2` (`cash_drawer` mismatch outlet saat luar shift, larangan reopen shift `closed`, imutabilitas identitas shift, blokir `INSERT`/`UPDATE snapshot`/`DELETE` pada `reconciliation_items` setelah sesi `completed`). |
| **`VT-31`** *(Diperbarui)* | **Upaya `UPDATE shifts SET total_cash_in/out` langsung atau mismatch ledger:** Ditolak oleh column-level `REVOKE UPDATE` pada `app_role`, `BEFORE UPDATE` guard, dan **Deferred Constraint Trigger** yang memeriksa agregasi `ledger_entries` saat `COMMIT`. |
| **`VT-32` – `VT-35`** | Tetap sama seperti `v0.2.2` (`closeShift` vs `postTransaction` locking, reversal settlement memperbarui `outstanding_amount`, double idempotency key, dan evaluasi dua opsi `OD-FEE-01`). |
| **`VT-36`** | Tindak lanjut `pending_action -> adjusted` pasca `reconciliation_sessions.completed` dengan jurnal penyesuaian terpisah (`FR-REC-008`) — **Accept** dan disinkronkan sebagai skenario resmi ke-36. |

---

## 3. Kesimpulan Validasi & Kesiapan Task 04.2

- **Konsistensi Teknis PostgreSQL:** Seluruh 5 koreksi terarah telah menutup celah trigger `BEFORE`/`AFTER`, celah bypass `app_role`, sinkronisasi `normal_balance = 'debit'` (`asset`), serta inkonsistensi hitungan `36` test scenarios.
- **Kesiapan Task 04.2 (ERD & Prisma Schema):** Berkurang dari 11 blocker pada narasi v0.2.2 menjadi **9 Structural Blockers sejati** setelah `OD-013` dan `OD-SEC-01` direklasifikasi.
