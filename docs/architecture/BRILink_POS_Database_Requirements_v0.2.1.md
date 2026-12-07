# BRILink POS — Database Requirements Specification v0.2.1

---

## 1. Document Control

| Elemen | Keterangan |
| :--- | :--- |
| **Judul Dokumen** | Database Requirements Specification — BRILink POS |
| **Versi Dokumen** | **0.2.1** *(Database Integrity Correction & Validation — Pre-ERD / Pre-Prisma Schema)* |
| **Tanggal Revisi** | 3 Desember 2026 |
| **Dokumen Baseline** | `docs/architecture/BRILink_POS_Database_Requirements_v0.2.md` *(dipertahankan utuh)* |
| **Dokumen Pendamping v0.2.1** | - `docs/architecture/BRILink_POS_Database_Integrity_Validation_v0.2.1.md`<br>- `docs/architecture/BRILink_POS_Database_Revision_Changelog_v0.2.1.md` |
| **Objek Implementasi Awal** | Agen BRILink Cahaya Cell (1 Bisnis, 1 Outlet Aktif; siap ekspansi SaaS) |
| **Target Stack Penyimpanan** | PostgreSQL + Prisma ORM pada Backend NestJS (Modular Monolith) |
| **Klien Konsumen Data** | Website React + Vite + TypeScript dan Aplikasi Android Flutter (+ FCM) |
| **Status Dokumen** | Selesai Koreksi Integritas DB — Menunggu Final Review & Penutupan Open Decisions sebelum Task 04.2 |

### 1.1 Riwayat Revisi Ringkas

| Versi | Tanggal | Ringkasan Perubahan |
| :--- | :--- | :--- |
| **0.1** | 3 Desember 2026 | Spesifikasi kebutuhan basis data awal (9 domain, 28 kandidat entitas). |
| **0.2** | 3 Desember 2026 | Penyelesaian 7 isu konseptual (fee gratis, sumber kebenaran saldo, relasi shift, mutasi kas laci, immutability jurnal, isolasi rekening penerima fee, validasi double-entry). |
| **0.2.1** | 3 Desember 2026 | Penguatan penegakan integritas pada level PostgreSQL untuk 12 isu kritis/tinggi: composite FK `operational_account ↔ COA`, 4-column FK `ledger_entries ↔ shifts`, audit penuh `NULL` semantics pada seluruh `CHECK` constraint (28 entitas), lifecycle jurnal `draft -> posted` yang disegel sebelum commit, validasi isi reversal journal, trigger kelayakan akun penerima fee saat posting, composite FK kepemilikan sesi token FCM, konsistensi role employee-cashier, state machine reversal transaksi & lifecycle seragam sumber keuangan, trigger integritas `outstanding_amount` utang-piutang, validasi polimorfik jurnal + `opening_balance`, serta penambahan `OD-SHIFT-02` dan `OD-COA-01`. |

### 1.2 Sumber Acuan dan Verifikasi Ketersediaan

| Dokumen / Sumber | Peran dalam Hierarki Kebenaran | Status di Repository |
| :--- | :--- | :--- |
| `PRD v.2.docx` (v0.2, 30 November 2026) | **Sumber utama** kebutuhan produk, functional requirements, dan business rules | Tersedia dan diverifikasi penuh |
| `BRILink_POS_Security_Architecture_v0.1.docx` | Acuan kontrol keamanan & perlindungan data | **TIDAK DITEMUKAN** di repository *(detail keamanan lanjutan tetap ditandai pada `OD-SEC-01`)* |
| `audit/LAPORAN_PRD_TO_CODE_MAPPING_TASK_02.md` | Referensi kesesuaian PRD ke source code | Tersedia |
| `audit/LAPORAN_FRONTEND_INTEGRATION_READINESS_TASK_03_2.md` | Referensi kesiapan frontend | Tersedia |
| `docs/architecture/BRILink_POS_Database_Requirements_v0.2.md` | Baseline revisi v0.2.1 | Tersedia |

---

## 2. Introduction

### 2.1 Tujuan Revisi v0.2.1
Revisi **v0.2.1** memastikan bahwa seluruh aturan integritas relasional, akuntansi *double-entry*, siklus hidup jurnal dan transaksi, isolasi tenant, serta pembatasan hak akses tidak hanya mengandalkan kode layanan NestJS, melainkan **benar-benar dapat ditegakkan oleh mesin PostgreSQL** melalui composite foreign keys, partial unique indexes, PostgreSQL `NULL`-safe `CHECK` constraints, deferred constraint triggers, lifecycle triggers, row-level locking, dan database privileges.

### 2.2 Klasifikasi Pernyataan & Batasan Task 04.1.1
Seluruh spesifikasi dalam dokumen ini dipisahkan tegas menjadi:
1. **Requirement Terkonfirmasi (`PRD` / Ketentuan Task):** Aturan yang bersumber langsung dari `PRD v.2.docx` atau mandat eksplisit Task 04.1 / 04.1.1.
2. **Rekomendasi Teknis:** Desain constraint, trigger, atau indeks PostgreSQL untuk menegakkan requirement tersebut tanpa mengubah aturan bisnis.
3. **Asumsi Belum Terkonfirmasi:** Pola teknis yang memengaruhi pengalaman pengguna/bisnis dan menunggu konfirmasi (ditandai pada `OD-*`).
4. **Open Decisions (`Bab 16`):** Keputusan bisnis maupun arsitektur yang belum boleh dikunci sepihak.

**Batasan Mutlak:** Tidak ada modifikasi source code (`src/`), tidak ada Prisma Schema, tidak ada SQL migration fisik, dan tidak ada implementasi API/backend.

---

## 3. Database Architecture Context

| Lapisan | Teknologi Ditetapkan | Peran Penegakan Integritas |
| :--- | :--- | :--- |
| **Database Engine** | PostgreSQL | Garis pertahanan integritas terakhir: ACID, `SELECT ... FOR UPDATE`, Composite FK (`MATCH SIMPLE` dengan guard `IS NOT NULL`), `NULL`-safe `CHECK` constraints, Partial Unique Indexes, **`CONSTRAINT TRIGGER ... DEFERRABLE INITIALLY DEFERRED`**, **`BEFORE UPDATE/DELETE/INSERT` lifecycle triggers**, dan pembatasan privilege role DB aplikasi. |
| **ORM** | Prisma (NestJS) | Orkestrasi `$transaction` atomik dan query terketik (*type-safe*). Constraint lanjutan (deferred triggers, partial unique indexes, privilege hardening) didokumentasikan sebagai bagian integral rancangan migrasi SQL pada Task 04.2/04.3 kelak. |
| **Backend** | NestJS + Node.js + TypeScript (*Modular Monolith*) | Lapisan aplikasi pelengkap: autentikasi, RBAC, DTO projection aman bagi Kasir, deterministic lock ordering, `Idempotency-Key` orchestration, dan validasi bisnis awal sebelum mengirim perintah ke PostgreSQL. |
| **Client** | Website React + Vite + TypeScript & Flutter Android (+ FCM) | Konsumen REST API terpusat dengan UTC (`ISO 8601`) dan enum standar; bebas akses langsung ke PostgreSQL. |

---

## 4. Database Scope

### 4.1 Cakupan In-Scope
Mempertahankan penuh seluruh **9 domain bisnis (Domain A–I)** dan **28 entitas kandidat** dari v0.2:
- **Domain A:** `businesses`, `outlets` (1 bisnis & 1 outlet aktif awal *Agen BRILink Cahaya Cell*, siap ekspansi SaaS).
- **Domain B:** `users`, `employees`, `user_sessions`, `owner_mfa_challenges`.
- **Domain C:** `operational_accounts` (5 kategori eksplisit: `cash_drawer`, `main_cash`, `safe_vault`, `bank_account`, `digital_account`), `account_transfers`.
- **Domain D:** `service_types`, `service_fee_histories`, `transactions`, `transaction_details`, `transaction_correction_requests`.
- **Domain E:** `shifts`, `shift_schedules`, `shift_change_requests`.
- **Domain F:** `chart_of_accounts`, `journal_entries`, `ledger_entries`, `operational_cash_flows`.
- **Domain G:** `debts_receivables`, `debt_receivable_settlements`.
- **Domain H:** `reconciliation_sessions`, `reconciliation_items`.
- **Domain I & Konfigurasi:** `fcm_device_tokens`, `notifications`, `audit_logs`, `priority_rule_settings`.

### 4.2 Cakupan Out-of-Scope Tahap Awal
Integrasi langsung perbankan/EDC/BRILink Mobile, role `SUPERVISOR`, aplikasi iOS, mode offline (`OD-011`), dan fitur non-PRD *Ringkasan AI* (`OD-DB-04`).

---

## 5. Business Data Domains

| Kode | Domain Data | Invarian Integritas Utama (Diperkuat di v0.2.1) | Referensi PRD / Task |
| :--- | :--- | :--- | :--- |
| **A** | **Business & Organization** | Root isolasi tenant `business_id` pada seluruh 27 tabel turunan; 1 outlet aktif awal (*Cahaya Cell*), siap ekspansi multi-tenant. | PRD Bab 1.3, 4.1, 5.2 |
| **B** | **User, Employee & Authentication** | Role hanya `OWNER`/`CASHIER` (tanpa Supervisor); `employees` hanya terhubung ke akun `CASHIER` (ditolak bila `OWNER`); 1 perangkat aktif/akun; idle timeout 8 jam; `fcm_device_tokens` terikat ketat `(session_id, business_id, user_id)`; MFA Owner hanya untuk ganti sandi. | PRD `FR-AUTH-001..007`, `FR-EMP-001`, Ketentuan Task 04.1 & 04.1.1 (Issues 07–08) |
| **C** | **Operational Accounts & Cash** | Pemisahan 5 kategori dana; setiap `operational_account` terikat ke 1 `coa_account_id` yang sah; `opening_balance` immutable pasca jurnal pembukaan; pembatasan ketat akun penerima transfer fee (`bank_account`/`digital_account`, aktif, eligible). | PRD `BR-011..013`, `BR-023..024`, Task 04.1.1 (Issues 01, 06, Klarifikasi A) |
| **D** | **Transactions & Fee Management** | Terikat 4-kolom ke `(shift_id, business_id, cashier_user_id, outlet_id)`; aturan fee 4 skenario (`NULL`-safe `CHECK`); akun transfer fee tervalidasi aktif & eligible saat posting tanpa menghambat penonaktifan akun di masa depan; status reversal konsisten & berantai non-siklus. | PRD `FR-TRX-001..012`, `FR-FEE-001..008`, Task 04.1.1 (Issues 03, 06, 09) |
| **E** | **Shift & Schedule Management** | Buka/tutup shift mandiri tanpa approval Owner; seluruh mutasi `cash_drawer` dalam shift aktif wajib bertaut 4-kolom `(shift_id, business_id, outlet_id, operational_account_id)` ke laci shift terkait; mutasi Owner di luar shift ber-`shift_id = NULL` & dilarang menyentuh shift tertutup. | PRD `FR-SHIFT-001..009`, `BR-019..020`, Task 04.1.1 (Issue 02, Klarifikasi B–C) |
| **F** | **Financial Accounting & General Ledger** | Lifecycle internal jurnal `draft -> posted` dalam 1 `$transaction`; nol baris ledger bisa masuk setelah `posted`; setiap `ledger_entries` ber-`operational_account_id` wajib cocok COA-nya; validasi double-entry & reversal mirror oleh Deferred Constraint Trigger; lifecycle seragam `posted -> reversed` (nilai finansial immutable) pada sumber transaksi/transfer/arus kas/settlement. | PRD `FR-FIN-006..008`, `NFR-DATA-01`, Task 04.1.1 (Issues 01, 04, 05, 10, 12) |
| **G** | **Debt & Receivables** | `outstanding_amount = original_amount - SUM(posted settlements)` dijamin oleh row lock, idempotency, dan Deferred Constraint Trigger; `settlement_status` sinkron 3-keadaan (`unpaid`/`partial`/`paid`) dan `overdue` terhitung dinamis. | PRD `FR-DAR-001..009`, `BR-015..017`, Task 04.1.1 (Issue 11) |
| **H** | **Reconciliation** | Sesi pemeriksaan fleksibel Owner kapan saja tanpa ubah saldo buku otomatis; 7 `CHECK` constraint `NULL`-safe mencegah kombinasi invalid; agregasi sesi langsung dari `reconciliation_items`. | PRD `FR-REC-001..009`, `BR-021..022`, Task 04.1.1 (Issue 03C) |
| **I** | **Audit Log & Notifications** | `audit_logs` append-only tanpa `UPDATE`/`DELETE`; `notifications` menyimpan payload aman layar kunci dan deep-link hint yang tetap melewati validasi RBAC/tenant pada target resource. | PRD `FR-NOT-001..007`, `NFR-AUD-01`, Task 04.1.1 (Issue 12) |

---

## 6. Entity Inventory

Seluruh **28 entitas kandidat** dipertahankan lengkap (26 inti + 2 pendukung):

| No | Nama Entitas | Domain | Klasifikasi | Pembaruan Kunci di v0.2.1 |
| :--- | :--- | :--- | :--- | :--- |
| 1 | `businesses` | A | Inti | Audit `CHECK` constraint |
| 2 | `outlets` | A | Inti | Audit `CHECK` `NULL`-safe `deactivated_at` |
| 3 | `users` | B | Inti | Trigger pencegah perubahan role `'CASHIER' -> 'OWNER'` bila terhubung ke `employees` |
| 4 | `employees` | A / B | Inti | Validasi DB bahwa `user_id` harus ber-role `'CASHIER'` (`ISSUE 08`) |
| 5 | `user_sessions` | B | Inti (Keamanan) | Tambah `UQ(id, business_id, user_id)` sebagai target composite FK dari `fcm_device_tokens` (`ISSUE 07`) |
| 6 | `owner_mfa_challenges` | B | Inti (Keamanan) | Audit `CHECK` `NULL`-safe (`attempt_count`, `verified_at`/`consumed_at`) |
| 7 | `fcm_device_tokens` | I | Inti (Notifikasi) | `session_id` wajib (`NOT NULL`) + composite FK `(session_id, business_id, user_id)` (`ISSUE 07`) |
| 8 | `operational_accounts` | C | Inti | Hapus `UQ(coa_account_id)` paksa (`ISSUE 01`); tambah `UQ(id, business_id, coa_account_id)` & `opening_balance_journal_id` immutable (`Klarifikasi A`) |
| 9 | `account_transfers` | C | Inti | Lifecycle **Alternatif B** terstandarisasi (`posted -> reversed`, kolom finansial locked trigger, `ISSUE 10`) |
| 10 | `service_types` | D | Inti | Audit `CHECK` `NULL`-safe (`tiered_fee_config` vs `fee_rule_type`) |
| 11 | `service_fee_histories` | D | Inti (`OD-005`) | Append-only & audit constraint |
| 12 | `transactions` | D | Inti | `NULL`-safe `CHECK` fee (`ISSUE 01, 03A`), trigger eligibility akun penerima fee saat posting (`ISSUE 06`), validasi state reversal & anti-siklus (`ISSUE 09`) |
| 13 | `transaction_details` | D | Inti | `NULL`-safe audit `CHECK` (`audited_at` vs `audited_by_user_id`) |
| 14 | `transaction_correction_requests` | D | Inti | `NULL`-safe `CHECK` (`reviewed_by_user_id`/`reviewed_at` wajib saat `approved`/`rejected`, `reversal_journal_entry_id` saat `approved`) |
| 15 | `shifts` | E | Inti | Tambah `UQ(id, business_id, outlet_id, cash_drawer_account_id)` (`ISSUE 02`), trigger validasi `cash_drawer` kategori & outlet, `NULL`-safe closing checks (`ISSUE 03B`) |
| 16 | `shift_schedules` | E | Inti | Audit constraint |
| 17 | `shift_change_requests` | E | Pendukung Prototipe | `NULL`-safe `CHECK` untuk `substitute_employee_id` & `reviewed_*` |
| 18 | `chart_of_accounts` | F | Inti | Non-deletable; audit constraint |
| 19 | `journal_entries` | F | Inti | Lifecycle internal `'draft' -> 'posted'` di dalam 1 `$transaction` + trigger pengunci & privilege (`ISSUE 04`), validasi isi reversal (`ISSUE 05`), verifikasi polimorfik `source_type/source_id` (`ISSUE 12`) |
| 20 | `ledger_entries` | F | Inti | Composite FK `(operational_account_id, business_id, coa_account_id)` (`ISSUE 01`), 4-col FK `(shift_id, business_id, outlet_id, operational_account_id)` (`ISSUE 02`), trigger aktif shift & mutasi luar shift (`Klarifikasi C`), larangan insert/update ke jurnal `posted` (`ISSUE 04`) |
| 21 | `operational_cash_flows` | F | Inti | Lifecycle **Alternatif B** seragam (`posted -> reversed`, field finansial locked trigger, `ISSUE 10`) |
| 22 | `debts_receivables` | G | Inti | `NULL`-safe 3-state `settlement_status` check & sinkronisasi dengan deferred trigger (`ISSUE 03D, 11`) |
| 23 | `debt_receivable_settlements` | G | Inti | Tambah `status ('posted' | 'reversed')` & `reversal_journal_entry_id` (`ISSUE 10`), Deferred Constraint Trigger verifikasi `outstanding_amount` (`ISSUE 11`) |
| 24 | `reconciliation_sessions` | H | Inti | `NULL`-safe `completed_at` check + trigger memastikan semua item sudah diperiksa sebelum `completed` |
| 25 | `reconciliation_items` | H | Inti | Audit penuh 7 `CHECK` constraint dengan `IS NOT NULL` & `IS TRUE` eksplisit (`ISSUE 03C`) |
| 26 | `notifications` | I | Inti | Penegasan kontrak deep-link vs otorisasi API (`ISSUE 12`) & `NULL`-safe `read_at` check |
| 27 | `audit_logs` | I | Inti | Strictly append-only; pencabutan privilege `UPDATE`/`DELETE` |
| 28 | `priority_rule_settings` | Pendukung | Pendukung Prototipe | Audit constraint `>= 0` |

---

## 7. Data Requirements (Spesifikasi Rinci & Penegakan Integritas PostgreSQL)

> **Aturan Baku `NULL`-Safe `CHECK` Constraint PostgreSQL (`ISSUE 03`):**  
> Karena PostgreSQL meloloskan ekspresi `CHECK` yang bernilai `NULL` (`UNKNOWN`), seluruh constraint kondisional pada v0.2.1 wajib: (1) memeriksa `IS NOT NULL` secara eksplisit sebelum melakukan operasi perbandingan/aritmatika, dan/atau (2) menggunakan pola `CASE WHEN <kondisi> THEN (<syarat> IS TRUE) ELSE (<alternatif> IS TRUE) END` atau `(... IS TRUE)` sehingga kombinasi invalid **pasti menghasilkan `FALSE`** dan ditolak oleh PostgreSQL.

### 7.1 Domain A: Business & Organization Management

#### Entitas 1: `businesses`
- **Tujuan:** Root tenant untuk isolasi multi-bisnis (*Agen BRILink Cahaya Cell* sebagai 1 bisnis aktif awal).
- **Atribut:** `id` (PK UUID), `code` (M), `name` (M), `owner_display_name` (O), `business_mode` (M), `is_active` (M), `created_at` (M), `updated_at` (M).
- **Unique & Check:** `UQ(code)`; `CHECK (business_mode IN ('single_outlet', 'multi_outlet'))`.
- **Index, Isolasi, Audit & Lifecycle:** PK `id`, `UQ(code)`, index `(is_active)`. Root isolasi; perubahan dicatat ke `audit_logs`; soft-deactivate via `is_active = false`.

#### Entitas 2: `outlets`
- **Tujuan:** Unit gerai operasional fisik (1 outlet aktif awal).
- **Atribut:** `id` (PK UUID), `business_id` (M, FK `businesses.id`), `code` (M), `name` (M), `address` (O), `phone` (O), `timezone` (M, default `'Asia/Jakarta'`), `is_primary` (M), `is_active` (M), `created_at` (M), `updated_at` (M), `deactivated_at` (O).
- **Unique & Check (`NULL`-Safe):** `UQ(business_id, code)`, `UQ(id, business_id)`.  
  `CHECK (CASE WHEN is_active = false THEN (deactivated_at IS NOT NULL) ELSE (deactivated_at IS NULL) END)`.
- **Index, Isolasi, Audit & Lifecycle:** Index `(business_id, is_active)`. Composite FK target `(id, business_id)`. Perubahan diaudit; soft-deactivate saja.

---

### 7.2 Domain B: User, Employee & Authentication

#### Entitas 3: `users`
- **Tujuan:** Identitas autentikasi individual (`OWNER` / `CASHIER`, tanpa `SUPERVISOR`), kredensial hash, dan kesiapan MFA ganti sandi Owner.
- **Atribut:** `id` (PK UUID), `business_id` (M, FK `businesses.id`), `username` (M), `email` (O), `full_name` (M), `role` (M), `password_hash` (M), `pin_hash` (O), `must_change_password` (M), `mfa_enabled` (M), `mfa_method` (O), `mfa_secret_encrypted` (O), `account_status` (M), `failed_login_attempts` (M), `locked_until` (O), `last_login_at` (O), `created_at` (M), `updated_at` (M).
- **Unique & Check (`NULL`-Safe):**
  - `UQ(id, business_id)`, `UQ(id, business_id, role)`. *(Keunikan `username`/`email` lintas tenant vs per-bisnis masih menunggu `OD-DB-02`).*
  - `CHECK (role IN ('OWNER', 'CASHIER'))`
  - `CHECK (account_status IN ('active', 'inactive', 'locked'))`
  - `CHECK (CASE WHEN role = 'CASHIER' THEN (mfa_enabled = false AND mfa_method IS NULL AND mfa_secret_encrypted IS NULL) ELSE true END)` *(Kasir dilarang punya MFA)*
  - `CHECK (CASE WHEN mfa_enabled = true THEN (mfa_method IS NOT NULL) ELSE true END)`
  - `CHECK (failed_login_attempts >= 0)`
  - `CHECK (CASE WHEN account_status = 'locked' THEN (locked_until IS NOT NULL) ELSE true END)`
- **Integritas Role vs Employee (`ISSUE 08`):** Trigger `BEFORE UPDATE OF role ON users` menolak perubahan `'CASHIER' -> 'OWNER'` apabila masih ada baris `employees` yang merujuk `user_id = OLD.id`.
- **Index, Isolasi, Audit & Lifecycle:** Index `(business_id, role, account_status)`, `(username)`. Satu akun 1 `business_id` & 1 `role`; non-deletable bila pernah aktif; soft-deactivate `account_status = 'inactive'`.

#### Entitas 4: `employees` *(Direvisi — ISSUE 08)*
- **Tujuan:** Profil kepegawaian & penempatan outlet karyawan Kasir.
- **Atribut:** `id` (PK UUID), `business_id` (M), `outlet_id` (M), `user_id` (M), `employee_code` (M), `full_name` (M), `nickname` (O), `phone` (O), `position_label` (O), `employment_status` (M), `join_date` (M), `avatar_url` (O), `created_at` (M), `updated_at` (M), `deactivated_at` (O).
- **Foreign Keys:** `(outlet_id, business_id) -> outlets(id, business_id)`, `(user_id, business_id) -> users(id, business_id)`.
- **Unique & Check (`NULL`-Safe):** `UQ(id, business_id)`, `UQ(business_id, employee_code)`, `UQ(user_id)`.  
  `CHECK (employment_status IN ('active', 'inactive', 'on_leave'))`;  
  `CHECK (CASE WHEN employment_status = 'inactive' THEN (deactivated_at IS NOT NULL) ELSE (deactivated_at IS NULL) END)`.
- **Penegakan Konsistensi Role (`ISSUE 08`):**
  - *Dipilih tanpa kolom redundan:* **PostgreSQL Trigger (`BEFORE INSERT OR UPDATE OF user_id ON employees`)** memeriksa bahwa baris `users` target memiliki `role = 'CASHIER'` (menolak keras jika `users.role = 'OWNER'`, sejalan dengan PRD `FR-EMP-001` & pemisahan akun `BR-002`).
- **Index, Isolasi, Audit & Lifecycle:** Index `(business_id, outlet_id, employment_status)`. Kasir hanya membaca profil sendiri (`FR-EMP-003`). Soft-deactivate menyinkronkan penonaktifan login `users`.

#### Entitas 5: `user_sessions` *(Direvisi — ISSUE 07)*
- **Tujuan:** Pengelolaan sesi aktif, hash refresh token, pembatasan **1 perangkat aktif per akun**, dan pelacakan **inactivity timeout 8 jam**.
- **Atribut:** `id` (PK UUID), `business_id` (M), `user_id` (M), `refresh_token_hash` (M), `device_id` (M), `device_name` (O), `platform` (M), `ip_address` (O), `user_agent` (O), `is_active` (M), `last_activity_at` (M), `expires_at` (M), `revoked_at` (O), `revoke_reason` (O), `created_at` (M).
- **Foreign Key:** `(user_id, business_id) -> users(id, business_id)`.
- **Unique & Check (`NULL`-Safe):**
  - `UQ(id, business_id)`, **`UQ(id, business_id, user_id)`** *(target composite FK `fcm_device_tokens` — ISSUE 07)*, `UQ(refresh_token_hash)`.
  - Partial Unique Index: `UQ(user_id) WHERE is_active = true AND revoked_at IS NULL`.
  - `CHECK (platform IN ('web', 'android'))`; `CHECK (expires_at > created_at)`.
  - `CHECK (CASE WHEN is_active = true THEN (revoked_at IS NULL AND revoke_reason IS NULL) ELSE (revoked_at IS NOT NULL AND revoke_reason IS NOT NULL) END)`.
- **Index, Isolasi, Audit & Lifecycle:** Index `(user_id, is_active)`, `(last_activity_at)`. Timeout 8 jam divalidasi backend + disinkronkan di DB; event login/logout/timeout masuk `audit_logs`.

#### Entitas 6: `owner_mfa_challenges`
- **Tujuan:** Tantangan verifikasi MFA sementara **khusus Owner saat ganti sandi** (bukan saat login, bukan untuk Kasir).
- **Atribut:** `id` (PK UUID), `business_id` (M), `user_id` (M, FK `(user_id, business_id)`), `purpose` (M), `otp_code_hash` (O), `attempt_count` (M), `expires_at` (M), `verified_at` (O), `consumed_at` (O), `created_at` (M).
- **Check (`NULL`-Safe):** `CHECK (purpose = 'password_change')`; `CHECK (attempt_count >= 0)`; `CHECK (expires_at > created_at)`; `CHECK (CASE WHEN consumed_at IS NOT NULL THEN (verified_at IS NOT NULL AND consumed_at >= verified_at) ELSE true END)`.
- **Tambahan Validasi:** Trigger/aplikasi memastikan `users.role = 'OWNER'`.

#### Entitas 7: `fcm_device_tokens` *(Direvisi — ISSUE 07)*
- **Tujuan:** Registrasi token push Android Flutter terikat ketat ke sesi dan pemilik akun yang sama.
- **Atribut:** `id` (PK UUID), `business_id` (M), `user_id` (M), **`session_id` (M — Mandatory `NOT NULL`)**, `fcm_token` (M), `device_id` (O), `is_enabled` (M), `last_seen_at` (O), `created_at` (M), `updated_at` (M).
- **Evaluasi Nullability `session_id` (`ISSUE 07`):** Berdasarkan alur autentikasi, pendaftaran FCM token hanya terjadi **pasca login** dengan membawa sesi aktif yang sah (dan sistem hanya mengizinkan 1 sesi perangkat aktif per akun, serta notifikasi bersifat role-based `FR-NOT-004`). Oleh karena itu, `session_id` ditetapkan **Mandatory (`NOT NULL`)** agar tidak ada token yatim atau token lintas pengguna.
- **Foreign Keys:** **`(session_id, business_id, user_id) -> user_sessions(id, business_id, user_id)`** *(sekaligus menjamin `session`, `user`, dan `business` identik!)*.
- **Unique & Check:** `UQ(fcm_token)`. Index `(user_id, is_enabled)`, `(session_id)`. Token dinonaktifkan saat logout/session revoked/UnregisteredToken.

---

### 7.3 Domain C: Operational Accounts & Cash Management

#### Entitas 8: `operational_accounts` *(Direvisi — ISSUE 01, ISSUE 02, ISSUE 06, Klarifikasi A)*
- **Tujuan:** Memodelkan 5 kategori dana secara eksplisit (`cash_drawer`, `main_cash`, `safe_vault`, `bank_account`, `digital_account`).
- **Atribut:** `id` (PK UUID), `business_id` (M), `outlet_id` (O), `coa_account_id` (M), `account_category` (M), `name` (M), `institution_name` (O), `account_number_masked` (O), `account_number_encrypted` (O), `is_fee_transfer_eligible` (M), `is_primary` (M), `opening_balance` (M), **`opening_balance_journal_id` (O — Mandatory kondisional bila `opening_balance > 0`)**, `current_balance` (M), `min_threshold_amount` (O), `max_threshold_amount` (O), `version` (M), `is_active` (M), `created_at` (M), `updated_at` (M).
- **Foreign Keys:** `business_id -> businesses.id`, `(outlet_id, business_id) -> outlets(id, business_id)`, `(coa_account_id, business_id) -> chart_of_accounts(id, business_id)`, `(opening_balance_journal_id, business_id) -> journal_entries(id, business_id)`.
- **Evaluasi Kardinalitas & Mapping `Operational Account ↔ COA` (`ISSUE 01`):**
  - Constraint `UQ(coa_account_id)` dari v0.2 **DIHAPUS** karena terlalu membatasi.
  - Tanpa `UQ(coa_account_id)`, struktur COA mendukung **1:1** (setiap rekening/kas punya sub-akun COA daun tersendiri) **maupun N:1** (mis. beberapa rekening bank BRI memetakan diri ke satu akun COA induk `1104 Bank BRI`), **sementara 1 `operational_account` selalu terikat ke tepat 1 `coa_account_id`**.
  - **Konsekuensi Akuntansi:** Pada model N:1, Laporan Neraca/Buku Besar COA mengelompokkan saldo menurut kelas aset (`Kas Laci`, `Kas Induk`, `Brankas`, `Bank`), sedangkan sub-ledger `operational_accounts` merinci per rekening fisik; pada model 1:1, setiap rekening identik dengan 1 baris COA. Pilihan akhir pola sub-COA dikaitkan pada `OD-006` / `OD-COA-01`.
  - **Penegakan Lintas Tabel (`ISSUE 01`):** Ditambahkan **`UQ(id, business_id, coa_account_id)`** pada `operational_accounts` sebagai target Composite FK dari `ledger_entries` sehingga mustahil membukukan mutasi `Kas Induk` ke COA `Bank`. *(Catatan: `coa_account_id` pada `operational_accounts` bersifat immutable setelah memiliki `ledger_entries`, dijaga oleh trigger).*
- **Unique & Check (`NULL`-Safe):**
  - `UQ(id, business_id)`, **`UQ(id, business_id, coa_account_id)`**.
  - `CHECK (account_category IN ('cash_drawer', 'main_cash', 'safe_vault', 'bank_account', 'digital_account'))`
  - `CHECK (opening_balance >= 0)`
  - `CHECK (CASE WHEN opening_balance = 0 THEN (opening_balance_journal_id IS NULL) ELSE true END)` *(pembukuan saldo awal wajib berjurnal saat akun aktif/posting; dicek oleh deferred trigger saat create)*
  - `CHECK (CASE WHEN is_fee_transfer_eligible = true THEN (account_category IN ('bank_account', 'digital_account')) ELSE true END)`
  - `CHECK (CASE WHEN account_category = 'cash_drawer' THEN (outlet_id IS NOT NULL) ELSE true END)` *(laci kasir fisik wajib tertaut ke outlet)*
  - `CHECK (CASE WHEN min_threshold_amount IS NOT NULL AND max_threshold_amount IS NOT NULL THEN (max_threshold_amount >= min_threshold_amount) ELSE true END)`
- **Opening Balance Immutability (`Klarifikasi A`):** Trigger `BEFORE UPDATE` melarang perubahan `opening_balance` maupun `opening_balance_journal_id` setelah akun dibuat (`opening_balance` menjadi snapshot historis permanen, tidak boleh diubah untuk menaikkan saldo secara diam-diam). Perubahan `current_balance` hanya boleh dilakukan dari `LedgerPostingService` di dalam `$transaction` bersama `journal_entries` + `ledger_entries`.
- **RBAC (`ISSUE 06`):** Kasir membaca saldo `cash_drawer` shift-nya & `main_cash` (read-only), serta hanya mengakses proyeksi minimal `{id, name, institution_name, account_category}` untuk akun ber-`is_fee_transfer_eligible = true` bila `OD-FEE-02` mengizinkannya.

#### Entitas 9: `account_transfers` *(Direvisi — ISSUE 10)*
- **Tujuan:** Transfer dana internal antar `operational_accounts` (`BR-013`).
- **Atribut:** `id` (PK UUID), `business_id` (M), `outlet_id` (M), `transfer_number` (M), `source_account_id` (M), `destination_account_id` (M), `amount` (M), `notes` (O), `status` (M: `'posted' \| 'reversed'`), `journal_entry_id` (M), `reversal_journal_entry_id` (O), `reversed_by_user_id` (O), `reversed_at` (O), `idempotency_key` (M), `created_by_user_id` (M), `transferred_at` (M), `created_at` (M).
- **Composite FKs:** Seluruhnya berpasangan `business_id` (`outlets`, `operational_accounts` source/dest, `journal_entries` origin/reversal, `users` creator/reverser).
- **Unique & Check (`NULL`-Safe):** `UQ(id, business_id)`, `UQ(business_id, transfer_number)`, `UQ(business_id, idempotency_key)`.  
  `CHECK (amount > 0 AND source_account_id <> destination_account_id)`;  
  `CHECK (status IN ('posted', 'reversed'))`;  
  `CHECK (CASE WHEN status = 'posted' THEN (reversal_journal_entry_id IS NULL AND reversed_by_user_id IS NULL AND reversed_at IS NULL) ELSE (reversal_journal_entry_id IS NOT NULL AND reversed_by_user_id IS NOT NULL AND reversed_at IS NOT NULL AND reversal_journal_entry_id <> journal_entry_id) END)`.
- **Lifecycle (`ISSUE 10` — Alternatif B):** Trigger `BEFORE UPDATE` melarang perubahan seluruh field finansial (`amount`, `source_account_id`, `destination_account_id`, `journal_entry_id`, `transferred_at`, `created_by_user_id`); hanya mengizinkan transisi satu arah `'posted' -> 'reversed'` dengan pengisian `reversal_journal_entry_id` yang membalik `journal_entry_id` + entri `audit_logs`.

---

### 7.4 Domain D: Transaction Management & Fee Configuration

#### Entitas 10 & 11: `service_types` dan `service_fee_histories`
- **`service_types`:** `id` (PK UUID), `business_id` (M, FK), `code` (M), `name` (M), `category` (M), `standard_fee_amount` (M), `fee_rule_type` (M), `tiered_fee_config` (O), `required_fields_schema` (O), `is_active` (M), `sort_order` (O), `created_at` (M), `updated_at` (M).
  - `UQ(business_id, code)`, `UQ(id, business_id)`.
  - `NULL`-Safe `CHECK`: `CHECK (standard_fee_amount >= 0)`; `CHECK (fee_rule_type IN ('fixed', 'tiered'))`; `CHECK (CASE WHEN fee_rule_type = 'tiered' THEN (tiered_fee_config IS NOT NULL) ELSE true END)`.
- **`service_fee_histories`:** `id` (PK UUID), `business_id` (M), `service_type_id` (M), `previous_fee_amount` (O), `new_fee_amount` (M), `previous_config` (O), `new_config` (O), `changed_by_user_id` (M), `reason` (O), `effective_from` (M), `created_at` (M).
  - Composite FK berpasangan `business_id`. `CHECK (new_fee_amount >= 0 AND (previous_fee_amount IS NULL OR previous_fee_amount >= 0))`. Strictly append-only.

#### Entitas 12: `transactions` *(Direvisi — ISSUE 01, 03, 06, 09)*
- **Tujuan:** Pencatatan transaksi manual Kasir terikat kuat ke Kasir, Outlet, dan Shift aktif; mendukung 4 skenario fee & siklus hidup `draft..reversed`.
- **Atribut:** `id` (PK UUID), `business_id` (M), `outlet_id` (M), `shift_id` (M), `cashier_user_id` (M), `service_type_id` (M), `transaction_code` (M), `ref_number` (O), `principal_amount` (M), `standard_fee` (M), `actual_fee` (M), `is_special_fee` (M), `special_fee_note` (O), `fee_payment_method` (O), `fee_recipient_account_id` (O), `status` (M), `idempotency_key` (M), `journal_entry_id` (O), `reversal_journal_entry_id` (O), `reversed_from_transaction_id` (O), `occurred_at` (M), `posted_at` (O), `created_at` (M), `updated_at` (M).
- **Composite Foreign Keys:**
  - `business_id -> businesses.id`
  - `(outlet_id, business_id) -> outlets(id, business_id)`
  - **`(shift_id, business_id, cashier_user_id, outlet_id) -> shifts(id, business_id, cashier_user_id, outlet_id)`** *(memastikan shift berasal dari bisnis, outlet, dan kasir yang sama!)*
  - `(service_type_id, business_id) -> service_types(id, business_id)`
  - `(fee_recipient_account_id, business_id) -> operational_accounts(id, business_id)`
  - `(journal_entry_id, business_id) -> journal_entries(id, business_id)`
  - `(reversal_journal_entry_id, business_id) -> journal_entries(id, business_id)`
  - `(reversed_from_transaction_id, business_id) -> transactions(id, business_id)`
- **Unique Constraints:** `UQ(id, business_id)`, `UQ(business_id, transaction_code)`, `UQ(business_id, idempotency_key)`, partial `UQ(reversed_from_transaction_id) WHERE reversed_from_transaction_id IS NOT NULL` *(0..1 transaksi pengganti per transaksi yang dibatalkan, `ISSUE 09`)*.
- **Check Constraints (`NULL`-Safe — ISSUE 01, 03A, 09):**
  - `CHECK (principal_amount > 0 AND standard_fee >= 0 AND actual_fee >= 0)`
  - `CHECK (CASE WHEN is_special_fee = false THEN (actual_fee = standard_fee) ELSE (special_fee_note IS NOT NULL AND length(trim(special_fee_note)) > 0) END)`
  - `CHECK (CASE WHEN actual_fee > 0 THEN (fee_payment_method IN ('cash', 'transfer')) ELSE (fee_payment_method IS NULL) END)` *(menolak keras `actual_fee = 5000` dengan `fee_payment_method = NULL`! Untuk kondisi `actual_fee = 0`, tetap ditandai pada `OD-FEE-01`)*
  - `CHECK (CASE WHEN fee_payment_method = 'transfer' THEN (fee_recipient_account_id IS NOT NULL) ELSE (fee_recipient_account_id IS NULL) END)`
  - `CHECK (status IN ('draft', 'pending', 'rejected', 'posted', 'reversed'))`
  - `CHECK (CASE WHEN status IN ('draft', 'pending', 'rejected') THEN (journal_entry_id IS NULL AND reversal_journal_entry_id IS NULL AND posted_at IS NULL) WHEN status = 'posted' THEN (journal_entry_id IS NOT NULL AND reversal_journal_entry_id IS NULL AND posted_at IS NOT NULL) WHEN status = 'reversed' THEN (journal_entry_id IS NOT NULL AND reversal_journal_entry_id IS NOT NULL AND reversal_journal_entry_id <> journal_entry_id AND posted_at IS NOT NULL) ELSE false END)`
  - `CHECK (reversed_from_transaction_id IS NULL OR reversed_from_transaction_id <> id)`
- **Database Triggers Khusus (`ISSUE 03, 06, 09`):**
  1. **Fee Recipient Eligibility Trigger (`ISSUE 06`):** Saat insert atau saat memposting/mengubah `fee_recipient_account_id`, memverifikasi akun `operational_accounts` tujuan saat ini memiliki `account_category IN ('bank_account', 'digital_account')`, `is_fee_transfer_eligible = true`, dan `is_active = true`. Menggunakan trigger *(bukan composite FK ke kolom mutable)* agar penonaktifan akun oleh Owner di masa depan tidak merusak transaksi historis yang sudah `posted`.
  2. **Status & Reversal Chain Trigger (`ISSUE 09`):**
     - Melarang `DELETE` pada seluruh `transactions` berstatus `'posted'`/`'reversed'` dan melarang mutasi kolom finansial pasca `'posted'`.
     - Hanya mengizinkan transisi ke `'reversed'` dari `'posted'`, disertai bukti `reversal_journal.reverses_journal_id = NEW.journal_entry_id`.
     - Bila `reversed_from_transaction_id IS NOT NULL`, target harus berstatus `'reversed'` (mencegah siklus dan referensi ke transaksi aktif).
  3. **Concurrency Shift Lock (`ISSUE 03`):** Saat `postTransaction`, backend wajib `SELECT ... FROM shifts WHERE id = :shiftId AND business_id = :bid FOR UPDATE` untuk memastikan `shifts.status = 'open'`.

#### Entitas 13 & 14: `transaction_details` dan `transaction_correction_requests`
- **`transaction_details`:** `id` (PK), `business_id` (M), `transaction_id` (M, `UQ`), `customer_name` (O), `customer_phone` (O), `destination_account` (O), `extra_payload` (O), `needs_audit` (M), `audit_reason` (O), `audited_by_user_id` (O), `audited_at` (O), `audit_note` (O), `rapid_repeat_group_id` (O), `notes` (O), `created_at` (M), `updated_at` (M).
  - `NULL`-Safe `CHECK`: `CHECK (CASE WHEN audited_at IS NOT NULL THEN (audited_by_user_id IS NOT NULL) ELSE (audited_by_user_id IS NULL) END)`.
- **`transaction_correction_requests`:**
  - Seluruh FK berpasangan `business_id` (`outlets`, `transactions`, `users` requester & reviewer, `journal_entries` reversal, `transactions` replacement).
  - Partial `UQ(transaction_id) WHERE status = 'pending'`.
  - `NULL`-Safe `CHECK`:
    - `CHECK (request_type IN ('correction', 'void_reversal') AND status IN ('pending', 'approved', 'rejected'))`
    - `CHECK (CASE WHEN status = 'pending' THEN (reviewed_by_user_id IS NULL AND reviewed_at IS NULL AND reversal_journal_entry_id IS NULL) WHEN status = 'approved' THEN (reviewed_by_user_id IS NOT NULL AND reviewed_at IS NOT NULL AND reversal_journal_entry_id IS NOT NULL) WHEN status = 'rejected' THEN (reviewed_by_user_id IS NOT NULL AND reviewed_at IS NOT NULL AND reversal_journal_entry_id IS NULL AND replacement_transaction_id IS NULL) ELSE false END)`.

---

### 7.5 Domain E: Shift & Schedule Management

#### Entitas 15: `shifts` *(Direvisi — ISSUE 02, 03, 04, Klarifikasi B & C)*
- **Tujuan:** Siklus buka/tutup shift mandiri oleh Kasir tanpa approval Owner, pelacakan mutasi laci per shift, wajib catatan bila ada selisih, dan peninjauan Owner sesudahnya.
- **Atribut:** `id` (PK UUID), `business_id` (M), `outlet_id` (M), `cashier_user_id` (M), `schedule_id` (O), `cash_drawer_account_id` (M), `shift_label` (M), `status` (M: `'open' \| 'closed'`), `opened_at` (M), `scheduled_end_at` (O), `closed_at` (O), `opening_cash` (M), `total_cash_in` (M), `total_cash_out` (M), `expected_cash` (M), `actual_cash` (O), `variance` (O), `variance_note` (O), `reconciliation_result` (M), `owner_review_status` (M), `reviewed_by_user_id` (O), `reviewed_at` (O), `owner_review_note` (O), `created_at` (M), `updated_at` (M).
- **Composite Foreign Keys:** `business_id -> businesses.id`, `(outlet_id, business_id) -> outlets(id, business_id)`, `(cashier_user_id, business_id) -> users(id, business_id)`, `(schedule_id, business_id) -> shift_schedules(id, business_id)`, `(cash_drawer_account_id, business_id) -> operational_accounts(id, business_id)`, `(reviewed_by_user_id, business_id) -> users(id, business_id)`.
- **Unique Constraints:**
  - `UQ(id, business_id)`
  - `UQ(id, business_id, cashier_user_id, outlet_id)` *(target 4-col FK `transactions` — ISSUE 03)*
  - **`UQ(id, business_id, outlet_id, cash_drawer_account_id)`** *(target 4-col FK `ledger_entries` — ISSUE 02)*
  - Partial `UQ(cashier_user_id) WHERE status = 'open'`
  - Partial `UQ(cash_drawer_account_id) WHERE status = 'open'`
- **Check Constraints (`NULL`-Safe — ISSUE 03B):**
  - `CHECK (status IN ('open', 'closed'))`
  - `CHECK (opening_cash >= 0 AND total_cash_in >= 0 AND total_cash_out >= 0)`
  - `CHECK (expected_cash = opening_cash + total_cash_in - total_cash_out)`
  - `CHECK (reconciliation_result IN ('pending', 'balanced', 'shortage', 'overage'))`
  - `CHECK (owner_review_status IN ('not_reviewed', 'reviewed', 'resolved'))`
  - `CHECK (CASE WHEN status = 'open' THEN (closed_at IS NULL AND actual_cash IS NULL AND variance IS NULL AND reconciliation_result = 'pending') WHEN status = 'closed' THEN (closed_at IS NOT NULL AND closed_at >= opened_at AND actual_cash IS NOT NULL AND actual_cash >= 0 AND variance IS NOT NULL AND variance = actual_cash - expected_cash AND ((variance = 0 AND reconciliation_result = 'balanced') OR (variance < 0 AND reconciliation_result = 'shortage' AND variance_note IS NOT NULL AND length(trim(variance_note)) > 0) OR (variance > 0 AND reconciliation_result = 'overage' AND variance_note IS NOT NULL AND length(trim(variance_note)) > 0))) ELSE false END)`
  - `CHECK (CASE WHEN owner_review_status = 'not_reviewed' THEN (reviewed_by_user_id IS NULL AND reviewed_at IS NULL) ELSE (reviewed_by_user_id IS NOT NULL AND reviewed_at IS NOT NULL) END)`
- **Database Trigger Shift (`ISSUE 02, 04`):**
  1. `BEFORE INSERT` memastikan `cash_drawer_account_id` merujuk `operational_accounts` dengan `account_category = 'cash_drawer'`, `is_active = true`, dan `outlet_id = NEW.outlet_id` (dan `cashier_user_id` ber-role `'CASHIER'`).
  2. `BEFORE UPDATE` saat `OLD.status = 'closed'` melarang perubahan `opening_cash`, `total_cash_in`, `total_cash_out`, `expected_cash`, `actual_cash`, `variance`, `variance_note`, `closed_at` (hanya `owner_review_*` yang dapat diperbarui pasca-penutupan oleh `OWNER`).

#### Entitas 16 & 17: `shift_schedules` dan `shift_change_requests`
- **`shift_schedules`:** `UQ(id, business_id)`. `CHECK (schedule_type IN ('regular', 'off', 'leave', 'holiday') AND status IN ('scheduled', 'cancelled') AND end_time <> start_time)`.
- **`shift_change_requests`:** Composite FK berpasangan `business_id` ke semua entitas terkait. `NULL`-Safe `CHECK`:
  `CHECK (request_type IN ('izin', 'pergantian_shift') AND status IN ('pending', 'approved', 'rejected'))`;  
  `CHECK (CASE WHEN request_type = 'pergantian_shift' AND substitute_employee_id IS NOT NULL THEN (substitute_employee_id <> employee_id) ELSE true END)`;  
  `CHECK (CASE WHEN status = 'pending' THEN (reviewed_by_user_id IS NULL AND reviewed_at IS NULL) ELSE (reviewed_by_user_id IS NOT NULL AND reviewed_at IS NOT NULL) END)`.

---

### 7.6 Domain F: Financial Accounting & General Ledger

#### Entitas 18: `chart_of_accounts`
- `UQ(business_id, code)`, `UQ(id, business_id)`.
- `CHECK (account_type IN ('asset', 'liability', 'equity', 'revenue', 'expense') AND normal_balance IN ('debit', 'credit'))`.

#### Entitas 19: `journal_entries` *(Direvisi — ISSUE 04, 05, 07, 12)*
- **Tujuan:** Header dokumen double-entry dengan lifecycle **2-tahap internal atomik (`'draft' -> 'posted'`)** sehingga setelah `posted` tidak ada satu baris ledger pun yang dapat ditambahkan, diubah, atau dihapus.
- **Atribut:** `id` (PK UUID), `business_id` (M), `outlet_id` (O), `journal_number` (M), `entry_date` (M), `entry_kind` (M: `'standard' \| 'reversal' \| 'adjustment'`), `source_type` (M), `source_id` (M), `reverses_journal_id` (O), `description` (M), `total_debit` (M), `total_credit` (M), **`status` (M: `'draft' \| 'posted'`)**, `posted_by_user_id` (M), `posted_at` (O), `created_at` (M).
- **Mekanisme Lifecycle & Immutability (`ISSUE 04`):**
  1. Di dalam `prisma.$transaction`, `LedgerPostingService` menyisipkan header `journal_entries` berstatus `'draft'`, lalu menyisipkan seluruh baris `ledger_entries`, lalu melakukan finalisasi `UPDATE journal_entries SET status = 'posted', posted_at = NOW()`.
  2. **Trigger `BEFORE UPDATE OR DELETE` pada `journal_entries`:** Menolak keras semua `DELETE` dan menolak semua `UPDATE` apabila `OLD.status = 'posted'`. Satu-satunya update yang diizinkan hanyalah transisi `'draft' -> 'posted'` di dalam transaksi pembentukannya.
  3. **Deferred Constraint Trigger (`DEFERRABLE INITIALLY DEFERRED`) saat `COMMIT`:**
     - **Menolak `COMMIT` bila masih ada `journal_entries` dengan `status = 'draft'`** (menjamin di database tidak pernah ada jurnal berstatus draft setelah transaksi selesai!).
     - Memvalidasi 5 invarian double-entry (`ISSUE 07`): jumlah `ledger_entries >= 2`, minimal `1` debit, minimal `1` kredit, `SUM(debit) = SUM(credit) = total_debit = total_credit`.
     - Memvalidasi isi **Reversal Journal (`ISSUE 05`)**: bila `entry_kind = 'reversal'`, jurnal target `reverses_journal_id` harus berstatus `'posted'` dengan `entry_kind IN ('standard', 'adjustment')`, dan untuk setiap pasangan `(coa_account_id, operational_account_id)` pada jurnal asli, jumlah Debit/Kredit pada jurnal reversal adalah **kebalikan persis** (Debit asli = Kredit reversal, Kredit asli = Debit reversal, himpunan akun identik).
     - Memvalidasi referensi **Polimorfik `source_type` / `source_id` (`ISSUE 12`)**: memastikan `source_id` ada pada tabel padanan `source_type` dalam `business_id` yang sama dan menunjuk balik ke `journal_entries.id` ini!
  4. **Database Privileges Hardening:** Role DB aplikasi NestJS dicabut hak `DELETE` dan `TRUNCATE` pada `journal_entries`, `ledger_entries`, dan `audit_logs`.
- **Unique & Check (`NULL`-Safe):**
  - `UQ(id, business_id)`, `UQ(business_id, journal_number)`.
  - Partial `UQ(reverses_journal_id) WHERE reverses_journal_id IS NOT NULL` *(maksimal 1 reversal per jurnal asli!)*.
  - `CHECK (status IN ('draft', 'posted') AND entry_kind IN ('standard', 'reversal', 'adjustment'))`
  - `CHECK (total_debit > 0 AND total_debit = total_credit)`
  - `CHECK (CASE WHEN status = 'posted' THEN (posted_at IS NOT NULL) ELSE (posted_at IS NULL) END)`
  - `CHECK (CASE WHEN entry_kind = 'reversal' THEN (reverses_journal_id IS NOT NULL AND reverses_journal_id <> id AND source_type IN ('transaction_reversal', 'internal_transfer_reversal', 'operational_cash_flow_reversal', 'debt_settlement_reversal', 'reconciliation_adjustment_reversal')) ELSE (reverses_journal_id IS NULL) END)`

#### Entitas 20: `ledger_entries` *(Direvisi — ISSUE 01, 02, 04, Klarifikasi C)*
- **Tujuan:** Baris buku besar *strictly append-only*; sumber kebenaran saldo akun dan mutasi kas laci shift.
- **Atribut:** `id` (PK UUID), `business_id` (M), `outlet_id` (O), `journal_entry_id` (M), `coa_account_id` (M), `operational_account_id` (O), `shift_id` (O), `entry_side` (M: `'debit' \| 'credit'`), `amount` (M), `running_balance_after` (O), `description` (O), `occurred_at` (M), `created_at` (M).
- **Composite Foreign Keys (`ISSUE 01, 02`):**
  - `(journal_entry_id, business_id) -> journal_entries(id, business_id)`
  - `(coa_account_id, business_id) -> chart_of_accounts(id, business_id)`
  - **`(operational_account_id, business_id, coa_account_id) -> operational_accounts(id, business_id, coa_account_id)`** *(ISSUE 01: ketika `operational_account_id IS NOT NULL`, ketiganya wajib NOT NULL sehingga COA di ledger wajib identik dengan COA milik Operational Account!)*
  - **`(shift_id, business_id, outlet_id, operational_account_id) -> shifts(id, business_id, outlet_id, cash_drawer_account_id)`** *(ISSUE 02: ketika `shift_id IS NOT NULL`, seluruh 4 kolom terikat ke shift & cash drawer milik shift tersebut!)*
- **Check Constraints (`NULL`-Safe):**
  - `CHECK (entry_side IN ('debit', 'credit') AND amount > 0)`
  - `CHECK (CASE WHEN operational_account_id IS NOT NULL THEN (running_balance_after IS NOT NULL) ELSE (running_balance_after IS NULL AND shift_id IS NULL) END)`
  - `CHECK (CASE WHEN shift_id IS NOT NULL THEN (operational_account_id IS NOT NULL AND outlet_id IS NOT NULL) ELSE true END)`
- **Lifecycle & Shift Cash Drawer Triggers (`ISSUE 02, 04, Klarifikasi C`):**
  1. `BEFORE INSERT` menolak keras penyisipan bila parent `journal_entries.status <> 'draft'` (menutup celah penambahan baris setelah jurnal `'posted'`).
  2. `BEFORE UPDATE OR DELETE` menolak seluruh perubahan/penghapusan pada `ledger_entries` (termasuk pengabaian hak DB `UPDATE`/`DELETE` pada role aplikasi).
  3. Trigger validasi `cash_drawer` & `shift_id`:
     - Jika `shift_id IS NOT NULL`, target `shifts.status` harus `'open'` (tidak boleh menyisipkan mutasi baru ke shift `'closed'`).
     - Jika `operational_account_id` merujuk ke akun ber-`account_category = 'cash_drawer'` dan saat ini **terdapat shift `'open'`** pada laci tersebut (`EXCEPT` `source_type = 'opening_balance'`): `NEW.shift_id` **wajib terisi** dan sama dengan `id` shift terbuka tersebut!
     - Jika **tidak ada shift `'open'`** pada `cash_drawer` tersebut (mis. Owner menambah/mengambil kas laci di luar jam shift atau penyesuaian pasca-penutupan): `NEW.shift_id` harus `NULL`, mutasi tetap tercatat sah di `ledger_entries` & memperbarui `operational_accounts.current_balance`, tanpa menyentuh angka shift mana pun yang sudah `'closed'`.

#### Entitas 21: `operational_cash_flows` *(Direvisi — ISSUE 10)*
- Mengikuti Lifecycle **Alternatif B** identik dengan `account_transfers`: field finansial (`flow_type`, `operational_account_id`, `counterpart_coa_id`, `amount`, `journal_entry_id`, `occurred_at`) immutable via `BEFORE UPDATE` trigger; hanya mengizinkan transisi status `'posted' -> 'reversed'` dengan pengisian lengkap `reversal_journal_entry_id`, `reversed_by_user_id`, `reversed_at` (`NULL`-safe `CHECK`) + `audit_logs`.

---

### 7.7 Domain G: Debt & Receivables *(Direvisi — ISSUE 03D, 10, 11)*

#### Entitas 22: `debts_receivables`
- **Unique & `NULL`-Safe `CHECK`:** `UQ(id, business_id)`, `UQ(business_id, record_number)`.
  `CHECK (record_type IN ('debt', 'receivable') AND original_amount > 0 AND outstanding_amount >= 0 AND outstanding_amount <= original_amount)`;  
  `CHECK (settlement_status IN ('unpaid', 'partial', 'paid'))`;  
  `CHECK (CASE WHEN outstanding_amount = 0 THEN (settlement_status = 'paid') WHEN outstanding_amount = original_amount THEN (settlement_status = 'unpaid') ELSE (settlement_status = 'partial') END)`.
- **Trade-off & Konsistensi (`ISSUE 11`):** `outstanding_amount` dipertahankan sebagai nilai tersimpan yang diperbarui atomik (`SELECT ... FOR UPDATE` pada `debts_receivables`) agar filtering, sorting, dan perhitungan *overdue* dinamis cepat tanpa agregasi ulang seluruh riwayat settlement di setiap read query.

#### Entitas 23: `debt_receivable_settlements`
- **Penambahan v0.2.1 (`ISSUE 10`):** Menambah kolom `status` (`'posted' \| 'reversed'`), `reversal_journal_entry_id`, `reversed_by_user_id`, `reversed_at` agar konsisten dengan lifecycle sumber finansial lain; `CHECK` `NULL`-safe kondisional identik.
- **Constraint & Deferred Integrity Trigger (`ISSUE 11`):**
  - `UQ(business_id, idempotency_key)`; `CHECK (settlement_amount > 0 AND outstanding_after >= 0)`.
  - **Deferred Constraint Trigger saat `COMMIT`:** Memverifikasi `debts_receivables.outstanding_amount = debts_receivables.original_amount - COALESCE(SUM(settlement_amount WHERE status = 'posted'), 0)` serta memverifikasi `journal_entries.total_debit = settlement_amount`. Dengan demikian, settlement melebihi sisa atau settlement paralel yang mengakibatkan sisa negatif pasti ditolak oleh PostgreSQL!

---

### 7.8 Domain H: Reconciliation *(Direvisi — ISSUE 03C)*

#### Entitas 24 & 25: `reconciliation_sessions` dan `reconciliation_items`
- **`reconciliation_sessions`:**
  - `NULL`-Safe `CHECK`: `CHECK (scope_type IN ('all_accounts', 'selected_accounts') AND status IN ('in_progress', 'completed'))`; `CHECK (CASE WHEN status = 'in_progress' THEN (completed_at IS NULL) ELSE (completed_at IS NOT NULL AND completed_at >= started_at) END)`.
  - Trigger sebelum `status = 'completed'`: memastikan minimal ada 1 item dan seluruh `reconciliation_items` miliknya sudah memiliki `actual_balance IS NOT NULL` serta `follow_up_status <> 'pending_check'`.
  - Total saldo sesi (`total_expected`, `total_actual`, `total_variance`) dihitung langsung dari agregasi `reconciliation_items`.
- **`reconciliation_items` (`NULL`-Safe 7 `CHECK` Constraints):**
  - `CHECK (CASE WHEN actual_balance IS NULL THEN (variance IS NULL) ELSE (variance IS NOT NULL AND variance = actual_balance - expected_balance) END)`
  - `CHECK (follow_up_status IN ('pending_check', 'matched', 'pending_action', 'explained', 'adjusted'))`
  - `CHECK (CASE WHEN follow_up_status = 'pending_check' THEN (actual_balance IS NULL AND adjustment_journal_entry_id IS NULL AND adjusted_by_user_id IS NULL AND adjusted_at IS NULL) WHEN follow_up_status = 'matched' THEN (actual_balance IS NOT NULL AND variance = 0 AND adjustment_journal_entry_id IS NULL AND adjusted_by_user_id IS NULL AND adjusted_at IS NULL) WHEN follow_up_status = 'pending_action' THEN (actual_balance IS NOT NULL AND variance <> 0 AND adjustment_journal_entry_id IS NULL AND adjusted_by_user_id IS NULL AND adjusted_at IS NULL) WHEN follow_up_status = 'explained' THEN (actual_balance IS NOT NULL AND variance <> 0 AND variance_note IS NOT NULL AND length(trim(variance_note)) > 0 AND adjustment_journal_entry_id IS NULL AND adjusted_by_user_id IS NULL AND adjusted_at IS NULL) WHEN follow_up_status = 'adjusted' THEN (actual_balance IS NOT NULL AND variance <> 0 AND variance_note IS NOT NULL AND length(trim(variance_note)) > 0 AND adjustment_journal_entry_id IS NOT NULL AND adjusted_by_user_id IS NOT NULL AND adjusted_at IS NOT NULL) ELSE false END)`.

---

### 7.9 Domain I: Audit Log, Notifications & Priority Config

- **`notifications` (Entitas 26):** `NULL`-Safe `CHECK`: `CHECK (CASE WHEN is_read = true THEN (read_at IS NOT NULL) ELSE (read_at IS NULL) END)`; `CHECK (fcm_delivery_status IN ('pending', 'sent', 'failed', 'skipped'))`. `reference_entity_type` & `reference_entity_id` hanya menjadi petunjuk deep-link UI; otorisasi tetap dievaluasi endpoint target (`ISSUE 12`).
- **`audit_logs` (Entitas 27):** Strictly append-only; privilege `UPDATE`/`DELETE`/`TRUNCATE` dicabut dari role aplikasi; sanitasi field rahasia (`password_hash`, `refresh_token_hash`, `otp_code_hash`).
- **`priority_rule_settings` (Entitas 28):** `CHECK (min_cash_drawer_threshold >= 0 AND cash_variance_alert_threshold >= 0 AND large_amount_threshold >= 0)`.

---

## 8. Entity Relationship Requirements

### 8.1 Ringkasan Composite Foreign Keys Lintas Tabel

| Tabel Asal | Kolom FK | Tabel Target & Unique Key | Jaminan Integritas |
| :--- | :--- | :--- | :--- |
| `fcm_device_tokens` | `(session_id, business_id, user_id)` | `user_sessions(id, business_id, user_id)` | Token selalu milik sesi & user yang identik dalam bisnis yang sama (`ISSUE 07`) |
| `ledger_entries` | `(operational_account_id, business_id, coa_account_id)` | `operational_accounts(id, business_id, coa_account_id)` | COA di ledger selalu identik dengan COA akun operasional (`ISSUE 01`) |
| `ledger_entries` | `(shift_id, business_id, outlet_id, operational_account_id)` | `shifts(id, business_id, outlet_id, cash_drawer_account_id)` | Mutasi kas shift selalu menunjuk ke cash drawer milik shift tersebut (`ISSUE 02`) |
| `transactions` | `(shift_id, business_id, cashier_user_id, outlet_id)` | `shifts(id, business_id, cashier_user_id, outlet_id)` | Transaksi selalu milik kasir, outlet, & shift dalam bisnis yang sama |
| `journal_entries` | `(reverses_journal_id, business_id)` | `journal_entries(id, business_id)` | Reversal jurnal dalam bisnis yang sama, maksimal 1 kali (`ISSUE 05`) |
| Seluruh entitas relasional lain | `(target_id, business_id)` | `target(id, business_id)` | Nol referensi silang antar-bisnis saat ekspansi SaaS |

### 8.2 Conceptual ERD (Mermaid v0.2.1)
> *Catatan: Conceptual ERD untuk memvalidasi relasi antar-domain, bukan Prisma schema final.*

```mermaid
erDiagram
    BUSINESSES ||--o{ OUTLETS : "memiliki"
    BUSINESSES ||--o{ USERS : "memiliki"
    BUSINESSES ||--o{ OPERATIONAL_ACCOUNTS : "mengelola"
    BUSINESSES ||--o{ SERVICE_TYPES : "mengonfigurasi"
    BUSINESSES ||--o{ CHART_OF_ACCOUNTS : "memiliki"
    BUSINESSES ||--o{ DEBTS_RECEIVABLES : "mencatat"
    BUSINESSES ||--o{ AUDIT_LOGS : "merekam"
    BUSINESSES ||--o| PRIORITY_RULE_SETTINGS : "mengatur"

    USERS ||--o| EMPLOYEES : "hanya_role_CASHIER"
    OUTLETS ||--o{ EMPLOYEES : "menempatkan"
    USERS ||--o{ USER_SESSIONS : "maks_1_sesi_aktif"
    USER_SESSIONS ||--o{ FCM_DEVICE_TOKENS : "composite_session_user_id"
    USERS ||--o{ OWNER_MFA_CHALLENGES : "mfa_ganti_sandi_owner"
    USERS ||--o{ NOTIFICATIONS : "menerima"

    EMPLOYEES ||--o{ SHIFT_SCHEDULES : "dijadwalkan"
    EMPLOYEES ||--o{ SHIFT_CHANGE_REQUESTS : "mengajukan"

    OUTLETS ||--o{ SHIFTS : "menyelenggarakan"
    USERS ||--o{ SHIFTS : "kasir_pembuka_penutup"
    OPERATIONAL_ACCOUNTS ||--o{ SHIFTS : "cash_drawer_eksklusif"

    SHIFTS ||--o{ TRANSACTIONS : "composite_4col_shift_kasir"
    SERVICE_TYPES ||--o{ SERVICE_FEE_HISTORIES : "riwayat_tarif"
    SERVICE_TYPES ||--o{ TRANSACTIONS : "jenis_layanan"
    OPERATIONAL_ACCOUNTS ||--o{ TRANSACTIONS : "penerima_fee_eligible"
    TRANSACTIONS ||--o| TRANSACTION_DETAILS : "rincian"
    TRANSACTIONS ||--o{ TRANSACTION_CORRECTION_REQUESTS : "pengajuan_koreksi"
    TRANSACTIONS ||--o| TRANSACTIONS : "pengganti_tanpa_siklus"

    CHART_OF_ACCOUNTS ||--o{ OPERATIONAL_ACCOUNTS : "1_ke_1_atau_N_ke_1"
    JOURNAL_ENTRIES ||--o| JOURNAL_ENTRIES : "reverses_journal_id"
    JOURNAL_ENTRIES ||--o{ LEDGER_ENTRIES : "terkunci_saat_posted"
    CHART_OF_ACCOUNTS ||--o{ LEDGER_ENTRIES : "coa_ledger"
    OPERATIONAL_ACCOUNTS ||--o{ LEDGER_ENTRIES : "composite_account_coa"
    SHIFTS ||--o{ LEDGER_ENTRIES : "composite_4col_shift_drawer"

    TRANSACTIONS ||--o| JOURNAL_ENTRIES : "posting_dan_reversal"
    ACCOUNT_TRANSFERS ||--|| JOURNAL_ENTRIES : "posting_dan_reversal"
    OPERATIONAL_CASH_FLOWS ||--|| JOURNAL_ENTRIES : "posting_dan_reversal"
    DEBTS_RECEIVABLES ||--o{ DEBT_RECEIVABLE_SETTLEMENTS : "settlement_atomik"
    DEBT_RECEIVABLE_SETTLEMENTS ||--|| JOURNAL_ENTRIES : "posting_dan_reversal"
    OPERATIONAL_ACCOUNTS ||--o{ DEBT_RECEIVABLE_SETTLEMENTS : "akun_dana_pelunasan"

    RECONCILIATION_SESSIONS ||--o{ RECONCILIATION_ITEMS : "memeriksa"
    OPERATIONAL_ACCOUNTS ||--o{ RECONCILIATION_ITEMS : "diperiksa_saldonya"
    JOURNAL_ENTRIES ||--o{ RECONCILIATION_ITEMS : "penyesuaian_terpisah"
```

---

## 9. Financial Data Integrity Requirements

1. **Sumber Kebenaran Saldo & `opening_balance` Immutable:** `ledger_entries` (pada jurnal `'posted'`) adalah sumber kebenaran historis; `operational_accounts.current_balance` adalah cached balance yang hanya diperbarui atomik bersama `journal_entries` + `ledger_entries`; `opening_balance` dibukukan 1 kali lewat `opening_balance_journal_id` dan dibekukan permanen via trigger (`Klarifikasi A`).
2. **Lifecycle Jurnal Internal `'draft' -> 'posted'` (`ISSUE 04`):** Jurnal disisipkan `'draft'`, diisi baris `ledger_entries`, lalu diposting `'posted'` dalam `$transaction` yang sama. Deferred constraint trigger memastikan tidak ada jurnal `'draft'` lolos commit; trigger `BEFORE INSERT/UPDATE/DELETE` membekukan `journal_entries` dan `ledger_entries` setelah `'posted'`.
3. **Validasi Double-Entry & Reversal (`ISSUE 05, 07`):** Deferred constraint trigger memvalidasi di saat `COMMIT` minimal 2 baris ledger, >=1 debit, >=1 kredit, keseimbangan total header vs detail, kelengkapan `reverses_journal_id` (sisi Debit/Kredit & akun identik terbalik), serta validitas polimorfik `source_type/source_id` (`ISSUE 12`).
4. **Mutasi Kas Laci di Dalam vs Di Luar Shift (`ISSUE 02, Klarifikasi C`):** Selama shift `'open'` pada laci, mutasi wajib ber-`shift_id`. Saat tidak ada shift `'open'` (Owner top-up/tarik brankas sebelum/sesudah jam operasional), mutasi tetap masuk `ledger_entries` dengan `shift_id = NULL` tanpa pernah mengubah `total_cash_in/out/expected_cash` shift yang telah `'closed'`.
5. **Lifecycle Seragam Entitas Sumber Finansial (`ISSUE 10` — Alternatif B):** `transactions`, `account_transfers`, `operational_cash_flows`, dan `debt_receivable_settlements` mengizinkan transisi satu arah `'posted' -> 'reversed'` dengan penguncian permanen field nominal/akun oleh trigger.
6. **Urutan Row Locking Anti-Deadlock:**
   `(1) shifts FOR UPDATE` → `(2) debts_receivables FOR UPDATE` → `(3) operational_accounts FOR UPDATE ORDER BY id ASC` → insert/finalize `journal_entries` + `ledger_entries` → update cached balances & entity statuses → `COMMIT`.

---

## 10. Security & Data Isolation Requirements

- RBAC 2 peran (`OWNER`, `CASHIER`); `employees` khusus `CASHIER` (`ISSUE 08`); akun `OWNER` dilarang input transaksi (`BR-002`).
- Proyeksi akses terbatas bagi Kasir untuk akun penerima fee transfer (`is_fee_transfer_eligible = true` — hanya `{id, name, institution_name, account_category}`, tanpa saldo/no. rekening, menunggu `OD-FEE-02`).
- `user_sessions` menjamin 1 perangkat aktif + 8 jam idle timeout + hash refresh token; `fcm_device_tokens` terikat `(session_id, business_id, user_id)` (`ISSUE 07`).
- Privilege database aplikasi mencabut `DELETE`/`TRUNCATE` pada `journal_entries`, `ledger_entries`, dan `audit_logs`.
- Parameter detail kriptografi/MFA tetap mengacu ke `OD-SEC-01` karena `BRILink_POS_Security_Architecture_v0.1.docx` tidak tersedia di repository.

---

## 11. Data Lifecycle & Retention

- **Master (`businesses`, `outlets`, `users`, `employees`, `operational_accounts`, `service_types`, `chart_of_accounts`):** Soft-deactivate; non-deletable bila pernah dirujuk transaksi/ledger/audit.
- **Sumber Finansial & Shift (`transactions`, `shifts`, `account_transfers`, `operational_cash_flows`, `debts_receivables`, `debt_receivable_settlements`, `reconciliation_*`):** Non-deletable; pembatalan lewat status `'reversed'` + reversal journal.
- **Ledger, Jurnal, Tarif & Audit (`journal_entries`, `ledger_entries`, `service_fee_histories`, `audit_logs`):** Strictly append-only.
- **Sesi & Challenge (`user_sessions`, `owner_mfa_challenges`, `fcm_device_tokens`):** Ephemeral cleanup setelah masa tunggu audit (`OD-014`).

---

## 12. Performance Requirements

Tetap menargetkan kapasitas awal **1 outlet, 5–20 pengguna bersamaan, 500–2.000 transaksi/hari** dengan composite index pada jalur query kritikal, server-side pagination, tanpa table partitioning atau cache Redis saldo yang berisiko *stale*. Penambahan index `ledger_entries(shift_id, entry_side)` dan `debts_receivables(business_id, record_type, settlement_status, due_date)` mempercepat kalkulasi ringkasan shift dan *overdue* dinamis.

---

## 13. Backup & Recovery Requirements

Daily automated PostgreSQL backup + WAL Point-in-Time Recovery (PITR) terenkripsi terpisah, disertai restore verification drill berkala. Target RTO/RPO dan retensi jangka panjang tetap menunggu `OD-014` & `OD-015`.

---

## 14. Initial Data & Seed Requirements

Seed idempoten untuk 1 `businesses` (*Agen BRILink Cahaya Cell*), 1 `outlets` utama, akun `OWNER` & `CASHIER` terpisah (`must_change_password = true`), `chart_of_accounts`, `operational_accounts` awal (yang saldonya `> 0` otomatis dibukukan lewat `journal_entries` bertipe `'opening_balance'`), `service_types` (`OD-004`), dan `priority_rule_settings`.

---

## 15. Data Validation & Constraints

Seluruh validasi terbagi jelas antara **PostgreSQL Enforcement** (Composite FKs 3–4 kolom, Partial Unique Indexes, `NULL`-safe `CHECK` constraints berbasis `CASE`/`IS TRUE`, Deferred Constraint Triggers untuk double-entry/reversal/outstanding/polimorfik, `BEFORE` lifecycle triggers, dan DB privilege hardening) dan **NestJS Enforcement** (RBAC, DTO projection, canonical lock ordering, `Idempotency-Key` orchestration, dan dynamic overdue formatting). Rincian lengkap dan skenario ujinya tercantum pada `docs/architecture/BRILink_POS_Database_Integrity_Validation_v0.2.1.md`.

---

## 16. Open Decisions *(Updated Register — v0.2.1)*

> Seluruh keputusan terbuka dipertahankan status belum finalnya dan tidak diubah menjadi *Resolved* tanpa konfirmasi sumber resmi.

| ID | Deskripsi Keputusan Terbuka | Dampak terhadap Database | Alternatif Tersedia | Rekomendasi Teknis | Status |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **OD-SEC-01** | Parameter detail keamanan (dokumen `BRILink_POS_Security_Architecture_v0.1.docx` tidak ada di repo): metode MFA Owner ganti sandi, Argon2id vs bcrypt, lockout, enkripsi kolom no. rekening/PII, dan refresh token Web. | Struktur `owner_mfa_challenges`, kolom `pin_hash`/`mfa_method`, enkripsi `account_number_encrypted`. | TOTP vs Email OTP; `Argon2id` vs `bcrypt`; App AES-256-GCM vs `pgcrypto`. | `Argon2id`, SHA-256 `refresh_token_hash`, AES-256-GCM aplikasi, TOTP/Email OTP untuk MFA Owner. | **Requires Technical Decision / Missing Source Doc** |
| **OD-006** | Pemetaan resmi Debit–Kredit per layanan BRILink Cahaya Cell (termasuk akun bank/digital sumber/tujuan dana pokok). | Tabel `service_accounting_rules` dan kolom FK `settlement_account_id` pada `transactions`. | (a) Tabel aturan per layanan; (b) Pilihan akun eksplisit oleh Kasir per transaksi. | Petakan alur kas-bank aktual Cahaya Cell per layanan sebelum Task 04.2. | **Requires Business Confirmation** |
| **OD-COA-01** | Kardinalitas `operational_accounts ↔ chart_of_accounts`: 1 leaf COA khusus per rekening vs N rekening berbagi 1 COA induk (`1104 Bank`). | Ada/tidaknya auto-create sub-COA saat menambah rekening baru (skema v0.2.1 mendukung keduanya setelah `UQ(coa_account_id)` dilepas). | (a) 1:1 (auto leaf sub-COA); (b) N:1 per kategori aset COA. | **1:1 (sub-COA otomatis per akun dana)** untuk kemudahan rekonsiliasi neraca per rekening, atau N:1 bila pembukuan owner ringkas. | **Requires Business & Technical Decision** |
| **OD-FEE-01** | Perilaku `fee_payment_method` pada transaksi fee khusus Rp0 / gratis (*ISSUE 01*). | Constraint nullable `transactions.fee_payment_method`. | (a) `fee_payment_method = NULL` & `fee_recipient_account_id = NULL` saat `actual_fee = 0`; (b) Tetap diisi `'cash'` secara implisit. | **Alternatif (a)** (`NULL` saat `actual_fee = 0`). | **Requires Business Confirmation** |
| **OD-FEE-02** | Penentuan rekening penerima transfer fee: dipilih Kasir dari daftar proyeksi terbatas vs rekening default tetap dari Owner (*ISSUE 06*). | Ada/tidaknya `default_fee_account_id` pada `outlets`/`businesses` vs flag `is_fee_transfer_eligible`. | (a) Pilihan terbatas `{id, name, institution_name}`; (b) 1 rekening default Owner. | Sediakan `is_fee_transfer_eligible` + endpoint proyeksi minimal tanpa saldo/no. rekening. | **Requires Business Confirmation** |
| **OD-004 & OD-005** | Daftar final layanan BRILink Cahaya Cell, field wajib per layanan, model tarif (`fixed` vs `tiered`), dan kewenangan ubah tarif. | Struktur `service_types` dan `service_fee_histories`. | Fixed vs Tiered fee rules. | Dukung keduanya (`fixed` & `tiered`). | **Requires Business Confirmation** |
| **OD-007** | Kategori resmi Utang & Piutang serta kebutuhan bunga, denda, atau cicilan terjadwal. | Lookup `category` & perlu tidaknya `debt_installment_plans`. | Pokok tanpa bunga vs dengan jadwal/denda. | Pencatatan pokok + pelunasan bertahap fleksibel tanpa bunga kecuali diminta Owner. | **Requires Business Confirmation** |
| **OD-008** | Batas akses Kasir atas detail mutasi `cash_drawer` miliknya vs ringkasan saldo (`main_cash` & `cash_drawer`). | Scope query Kasir ke `ledger_entries` ber-`shift_id`. | (a) Ringkasan `shifts` + saldo `main_cash`; (b) Tambah list mutasi laci shift miliknya. | Alternatif (a) untuk minimasi paparan buku besar. | **Requires Business Confirmation** |
| **OD-SHIFT-01** | Model alokasi laci kasir: 1 laci bersama antar-shift secara berurutan di counter vs 1 laci per Kasir/perangkat. | Jumlah record `cash_drawer` per outlet. | (a) 1 `cash_drawer` per counter bergantian antar shift; (b) 1 laci per Kasir. | Model fleksibel `shifts.cash_drawer_account_id` + partial unique index `status = 'open'`. | **Requires Business Confirmation** |
| **OD-SHIFT-02** *(Baru)* | **Shift Variance Carry-Forward Policy:** Ketika shift ditutup dengan selisih kas (`variance <> 0`), bagaimana saldo fisik dan pembukuan diperlakukan pada shift berikutnya? | Aturan validasi `opening_cash` shift berikutnya & pembukuan penyesuaian laci. | (1) Saldo pembukuan tetap sampai penyesuaian Owner; (2) Saldo fisik aktual menjadi `opening_cash` shift berikutnya sementara selisih tetap tercatat; (3) Penyesuaian via jurnal terpisah setelah investigasi Owner. | Pertahankan Kasir dapat tutup shift mandiri (`BR-019`); kombinasikan opsi (2) secara fisik atau opsi (1)+(3) sesuai praktik tutup kas Cahaya Cell — **menunggu konfirmasi Owner**. | **Requires Business Confirmation** |
| **OD-TRX-01** | Apakah satu transaksi yang dibatalkan hanya boleh memiliki `0..1` transaksi pengganti atau bisa dipecah menjadi beberapa transaksi. | Partial `UQ(reversed_from_transaction_id)` pada `transactions`. | (a) Maks 1 pengganti per transaksi batal; (b) 1:N split pengganti. | Alternatif (a) (`0..1` pengganti) sesuai model `transaction_correction_requests`. | **Requires Business Confirmation** |
| **OD-013** | Permintaan penambahan modal/pengeluaran oleh Kasir (`modal_request`, `expense_request` di prototipe). | Perlu tidaknya tabel `cash_replenishment_requests`. | (a) Ada alur pengajuan di app + approval Owner; (b) Dikelola langsung Owner lewat transfer/arus kas. | Konfirmasi Owner sebelum menambahkan tabel baru. | **Requires Business Confirmation** |
| **OD-009 & OD-010** | Kebutuhan pusat notifikasi real-time di Web Owner dan preferensi kategori notifikasi per user. | Perlu tidaknya `notification_preferences` & WebSocket/SSE. | Web + Android vs Android fokus + polling Web. | Pertahankan `notifications` persisten; tambah preferensi bila dibutuhkan. | **Requires Business Confirmation** |
| **OD-011 & OD-012** | Dukungan *Offline Mode* & target peran pengguna aplikasi Android Flutter. | Kolom sync offline (`OD-011`) & cakupan UI Android. | Online-only vs Offline-capable; Kasir/Owner/Keduanya. | Online-only di rilis awal (`PRD Bab 5.2`). | **Requires Business Confirmation** |
| **OD-014 & OD-015** | Retensi arsip data jangka panjang, format ekspor, target RTO/RPO backup, dan SLA performa. | Kebijakan arsip cold-storage & sizing infra. | Retensi pembukuan 5–7 tahun. | Tetapkan sebelum go-live produksi. | **Requires Business & Technical Decision** |
| **OD-DB-01** | Tipe kolom moneter (`BIGINT` Rupiah bulat vs `NUMERIC(18,2)`). | Tipe kolom nominal di seluruh tabel finansial. | `BIGINT` vs `NUMERIC(18,2)`. | **`BIGINT`** bila 100% transaksi dalam Rupiah bulat. | **Requires Technical Decision** |
| **OD-DB-02** | Scope keunikan `username`/`email` (`UQ(username)` global vs `UQ(business_id, username)` per tenant). | Index unik `users` & UI login SaaS kelak. | Global unique vs Per-business unique. | **`UQ(username)` global** untuk login 2-field yang mulus. | **Requires Technical Decision** |
| **OD-DB-03** | Aturan keunikan `ref_number` struk & mekanisme deteksi *rapid repeat*. | Index vs partial unique `ref_number`. | Indexed + warning duplikat vs strict unique. | **Indexed + warning** karena beberapa layanan tidak memiliki ref unik. | **Requires Technical & Business Decision** |
| **OD-DB-04** | Status fitur non-PRD *Ringkasan AI* (`@google/genai` di prototipe). | Perlu tidaknya tabel cache AI. | Disembunyikan vs proxy NestJS. | **Sembunyikan terlebih dahulu** di rilis awal. | **Requires Business Confirmation** |

---

## 17. Requirement Traceability Matrix

| Requirement / Acuan | Deskripsi | Implementasi Penegakan pada v0.2.1 |
| :--- | :--- | :--- |
| `FR-AUTH-001..007`, `NFR-SEC-01..03`, `Task 04.1.1 (Issues 07–08)` | Akun individual Owner/Kasir, `employees` hanya `CASHIER`, 1 perangkat aktif, idle 8 jam, MFA ganti sandi Owner, FCM token terikat sesi user yang sama | `users`, `employees` (trigger role `CASHIER`), `user_sessions`, `owner_mfa_challenges`, `fcm_device_tokens` (composite FK 3-kolom), `audit_logs` |
| `PRD Bab 1.3, 4.1, 5.2`, `Task 04.1.1` | 1 bisnis/1 outlet awal + isolasi multi-tenant total | `businesses`, `outlets`, seluruh relasi memakai Composite FK `(target_id, business_id)` |
| `FR-TRX-001..012`, `FR-FEE-001..008`, `BR-001..010`, `BR-018`, `Issues 01, 03, 06, 09` | Input transaksi terikat shift & kasir, 4 skenario fee `NULL`-safe, kelayakan rekening transfer fee, siklus status & reversal tanpa hapus | `transactions` (4-col FK ke `shifts`, `NULL`-safe `CHECK`, trigger eligibility & status), `transaction_details`, `transaction_correction_requests` |
| `FR-SHIFT-001..009`, `BR-019..020`, `Issue 02, Klarifikasi B & C` | Buka/tutup shift mandiri, pelacakan mutasi `cash_drawer` via `ledger_entries.shift_id`, wajib keterangan selisih, mutasi luar shift tetap terpisah | `shifts` (`UQ(id, business_id, outlet_id, cash_drawer_account_id)`, `NULL`-safe closing checks), `ledger_entries` (4-col FK ke `shifts`, trigger aktif/non-aktif shift), `OD-SHIFT-02` |
| `FR-FIN-001..009`, `NFR-DATA-01`, `Issues 01, 04, 05, 07, 10, 12, Klarifikasi A` | Pemetaan Account-COA konsisten, pembukuan `opening_balance` immutable, lifecycle jurnal `draft -> posted`, validasi double-entry & reversal mirror oleh Deferred Trigger, lifecycle seragam sumber finansial, referensi polimorfik tervalidasi | `operational_accounts` (`UQ(id, business_id, coa_account_id)`), `journal_entries`, `ledger_entries`, `account_transfers`, `operational_cash_flows`, Deferred Constraint Triggers & Privilege Hardening |
| `FR-DAR-001..009`, `BR-015..017`, `Issue 11` | Utang-piutang, pelunasan bertahap atomik, jaminan `outstanding_amount`, status overdue dinamis | `debts_receivables` (`NULL`-safe 3-state check), `debt_receivable_settlements` (Deferred Trigger verifikasi `outstanding_amount`) |
| `FR-REC-001..009`, `BR-021..022`, `Issue 03C` | Rekonsiliasi fleksibel tanpa ubah saldo buku otomatis, 7 `CHECK` anti-kontradiksi, agregasi item dinamis | `reconciliation_sessions`, `reconciliation_items` |
| `FR-NOT-001..007`, `NFR-REL-01`, `Issue 12` | Riwayat notifikasi persisten tahan gagal FCM, privasi layar kunci, deep-link tervalidasi RBAC | `notifications`, `fcm_device_tokens` |

---

## 18. Glossary

Mempertahankan seluruh istilah pada v0.2 dengan penambahan penekanan teknis:
- **PostgreSQL `NULL`-Safe `CHECK` Constraint:** Ekspresi validasi tabel yang melindungi perbandingan kolom nullable dengan `IS NOT NULL`, `CASE`, atau `(... IS TRUE)` sehingga PostgreSQL tidak pernah meloloskan baris invalid akibat evaluasi logika `UNKNOWN/NULL`.
- **Deferred Constraint Trigger:** Trigger `CONSTRAINT ... DEFERRABLE INITIALLY DEFERRED` yang dievaluasi pada saat `COMMIT` transaksi database untuk memvalidasi invarian lintas tabel (`journal_entries ↔ ledger_entries`, `reversal mirror`, `outstanding_amount`, dan referensi polimorfik `source_type/source_id`).
- **4-Column Composite Foreign Key:** Kunci asing empat kolom pada `transactions -> shifts` (`(shift_id, business_id, cashier_user_id, outlet_id)`) dan `ledger_entries -> shifts` (`(shift_id, business_id, outlet_id, operational_account_id)`) guna memastikan integritas kepemilikan dan akun laci secara deklaratif di level database.
- **Carry-Forward Policy (`OD-SHIFT-02`):** Kebijakan perlakuan saldo kas awal shift berikutnya apabila penutupan shift sebelumnya menyisakan selisih fisik kas (`variance <> 0`).
