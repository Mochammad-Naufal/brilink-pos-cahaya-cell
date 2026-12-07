# BRILink POS — Database Requirements Specification v0.1

---

## 1. Document Control

| Elemen | Keterangan |
| :--- | :--- |
| **Judul Dokumen** | Database Requirements Specification — BRILink POS |
| **Versi Dokumen** | 0.1 (Draft Spesifikasi Kebutuhan Basis Data — Pra-ERD & Pra-Prisma Schema) |
| **Tanggal Penyusunan** | 3 Desember 2026 |
| **Objek Implementasi Awal** | Agen BRILink Cahaya Cell (1 Bisnis, 1 Outlet Aktif; siap ekspansi SaaS) |
| **Target Stack Penyimpanan** | PostgreSQL + Prisma ORM pada Backend NestJS (Modular Monolith) |
| **Klien Konsumen Data** | Website React + Vite + TypeScript dan Aplikasi Android Flutter (+ FCM) |
| **Status Dokumen** | Menunggu peninjauan & penutupan Open Decisions sebelum Task 04.2 (ERD & Schema Design) |

### Sumber Acuan dan Verifikasi Ketersediaan

| Dokumen / Sumber | Peran dalam Hierarki Kebenaran | Status di Repository |
| :--- | :--- | :--- |
| `PRD v.2.docx` (v0.2, 30 November 2026) | **Sumber utama** kebutuhan produk, functional requirements, dan business rules | Tersedia dan dibaca penuh |
| `BRILink_POS_Security_Architecture_v0.1.docx` | Acuan kontrol keamanan & perlindungan data | **TIDAK DITEMUKAN** di repository pada saat audit *(kontrol keamanan diambil dari PRD v0.2 & ketentuan eksplisit Task 04.1; detail spesifik ditandai sebagai Open Decision)* |
| `audit/LAPORAN_PRD_TO_CODE_MAPPING_TASK_02.md` | Referensi pemetaan PRD ke source code aktual | Tersedia dan diverifikasi |
| `audit/LAPORAN_FRONTEND_INTEGRATION_READINESS_TASK_03_2.md` | Referensi analisis kesiapan frontend | Tersedia dan diverifikasi |
| Source Code Prototipe (`src/`, `package.json`, `.env.example`) | Verifikasi tipe data & inkonsistensi prototipe UI aktual | Tersedia dan diverifikasi (23 file di `src/`) |

---

## 2. Introduction

### 2.1 Tujuan Dokumen
Dokumen **Database Requirements Specification v0.1** ini mendefinisikan secara sistematis kebutuhan penyimpanan, integritas data, isolasi akses, pembukuan keuangan (*double-entry accounting*), siklus hidup data, dan kebutuhan performa basis data **PostgreSQL** untuk sistem **BRILink POS** sebelum masuk ke tahap pembuatan Entity Relationship Diagram (ERD), perancangan skema Prisma, migrasi database, maupun modul backend NestJS.

### 2.2 Prinsip Analisis & Batasan Task 04.1
1. **Single Source of Truth:** Database PostgreSQL pada backend NestJS menjadi satu-satunya sumber kebenaran (*single source of truth*) bagi aplikasi Web Owner/Kasir dan aplikasi Android Flutter.
2. **Tanpa Implementasi Prematur:** Dokumen ini **tidak** mendefinisikan Prisma schema final, SQL migration, maupun kode NestJS. Diagram ERD di Bab 8 bersifat **konseptual**.
3. **Tanpa Asumsi Tersembunyi:** Konflik antar-dokumen, gap antara prototipe dengan PRD, absennya dokumen `BRILink_POS_Security_Architecture_v0.1.docx`, dan aturan pembukuan yang belum disepakati (seperti pemetaan debit-kredit per layanan BRILink `OD-006`) dicatat secara eksplisit sebagai **Open Decision**.

---

## 3. Database Architecture Context

| Lapisan | Teknologi Ditetapkan | Implikasi Langsung pada Kebutuhan Database |
| :--- | :--- | :--- |
| **Database Engine** | PostgreSQL | Mendukung ACID transaction penuh, row-level locking (`FOR UPDATE`), `CHECK` constraints, partial unique indexes, composite foreign keys, dan tipe `BIGINT` / `NUMERIC` presisi tinggi tanpa floating-point error. |
| **ORM & Akses Data** | Prisma (di dalam NestJS) | Semua relasi wajib memiliki primary key dan foreign key eksplisit; operasi lintas entitas (transaksi + mutasi akun + jurnal + buku besar) wajib dibungkus transaksi atomik (`$transaction`). |
| **Backend** | NestJS + Node.js + TypeScript (*Modular Monolith*, REST API) | Backend memvalidasi seluruh hak akses (`OWNER` vs `CASHIER`), kepemilikan tenant (`business_id`, `outlet_id`), idempotensi permintaan, dan aturan akuntansi sebelum menulis ke DB. |
| **Frontend Web** | React + Vite + TypeScript (project terpisah) | Mengonsumsi DTO API standar dengan timestamp **ISO 8601 UTC** dan enum terstandarisasi, menggantikan seluruh state mock di `src/data/mockData.ts` dan komponen view lokal. |
| **Mobile & Push** | Flutter Android + Firebase Cloud Messaging (FCM) | Membutuhkan tabel persisten `notifications` dan pendaftaran `device_token` per pengguna/sesi di DB utama; FCM hanya kanal pengiriman (`FR-NOT-001..007`, `NFR-REL-01`). |

---

## 4. Database Scope

### 4.1 Cakupan yang Termasuk (In-Scope)
- **Organisasi & Multi-Tenant Readiness (Domain A):** Manajemen `Business` dan `Outlet` dengan **1 bisnis dan 1 outlet aktif** pada rilis pertama (*Agen BRILink Cahaya Cell*), tetap menyertakan `business_id` dan `outlet_id` untuk kesiapan ekspansi SaaS.
- **Identitas, Karyawan & Autentikasi (Domain B):** Pengguna individual (`OWNER`, `CASHIER`), profil karyawan/kasir, sesi perangkat tunggal aktif per akun, hash password & hash refresh token, status MFA khusus Owner saat ganti password, dan token perangkat FCM.
- **Akun Operasional & Kas (Domain C):** Pemisahan tegas *Cash Drawer (Laci Kasir)*, *Main Cash (Kas Induk Operasional)*, *Safe Vault (Kas Cadangan / Brankas Fisik)*, *Bank Accounts*, dan *Digital Accounts*, beserta riwayat mutasi dan transfer internal.
- **Transaksi & Fee (Domain D):** Pencatatan manual transaksi pasca-layanan BRILink oleh Kasir, katalog layanan & tarif fee standar, fee khusus (tanpa approval in-app, wajib flag & keterangan), metode fee tunggal (`cash` / `transfer`), koreksi & reversal/adjustment (tanpa hapus permanen).
- **Manajemen Shift & Jadwal (Domain E):** Jadwal kerja & permintaan ubah jadwal, pembukaan & penutupan shift mandiri oleh Kasir tanpa approval Owner, perhitungan selisih & wajib keterangan selisih, serta tinjauan Owner pasca-tutup shift.
- **Akuntansi Double-Entry & Buku Besar (Domain F):** Chart of Accounts (COA), Journal Entries, Ledger Entries (`Total Debit = Total Credit`), pemasukan/pengeluaran operasional Owner, serta transfer internal.
- **Utang & Piutang (Domain G):** Kewajiban (`debt`) dan hak tagih (`receivable`), jatuh tempo, serta riwayat penyelesaian bertahap/penuh yang terhubung ke akun dana dan jurnal.
- **Rekonsiliasi Fleksibel Owner (Domain H):** Sesi pemeriksaan saldo kapan saja oleh Owner (tanpa jadwal wajib), snapshot saldo sistem vs aktual per akun, tanpa ubah saldo buku otomatis, dan aksi penyesuaian terpisah yang berjurnal.
- **Jejak Audit & Notifikasi (Domain I & Pendukung):** Tabel `audit_logs` (*append-only*), tabel persisten `notifications`, serta konfigurasi ambang prioritas/sistem.

### 4.2 Cakupan di Luar Sistem (Out-of-Scope Tahap Awal)
- Eksekusi transaksi perbankan langsung, integrasi real-time ke server bank/EDC/BRILink Mobile (`BR-001`, Bab 11.8).
- Role `SUPERVISOR` (`PRD Bab 4.1, 5.2`).
- Dukungan aplikasi iOS (`PRD Bab 3.3, 5.2`).
- Sinkronisasi *offline-first* (`OD-011` belum diputuskan; belum boleh diasumsikan ada).
- Penyimpanan data analitik/prompt fitur non-PRD *Ringkasan AI* (menunggu keputusan pemilik produk).

---

## 5. Business Data Domains

| Kode | Domain Data | Ringkasan Tanggung Jawab Data & Aturan Kunci | Referensi PRD / Keamanan |
| :--- | :--- | :--- | :--- |
| **A** | **Business & Organization** | Mengelola entitas tenant bisnis dan outlet. Tahap awal menonaktifkan fitur multi-outlet/SaaS pada level operasional bisnis (*1 bisnis: Cahaya Cell, 1 outlet aktif*), namun mewajibkan isolasi `business_id` dan `outlet_id` pada tabel operasional. | PRD Bab 1.3, 4.1, 5.2, 15.1 (#1) |
| **B** | **User, Employee & Authentication** | Memisahkan akun autentikasi individual (`users`) dari profil ketenagakerjaan (`employees`), menyimpan `password_hash`, kebijakan 1 perangkat/sesi aktif per akun, inactivity timeout 8 jam, `refresh_token_hash`, serta kontrol MFA Owner khusus ubah password. | PRD `FR-AUTH-001..007`, `NFR-SEC-01..02`, Ketentuan Task 04.1 (5B) |
| **C** | **Operational Accounts & Cash** | Memodelkan 5 kategori akun dana secara eksplisit (*Cash Drawer*, *Main Cash*, *Safe Vault/Brankas*, *Bank Account*, *Digital Account*) sehingga kas brankas tidak pernah tertukar dengan rekening bank. Semua perubahan saldo wajib berasal dari mutasi/buku besar tercatat. | PRD `FR-FIN-001..005`, `BR-011..013`, `BR-023..024`, Bab 10.2 |
| **D** | **Transactions & Fee Management** | Menyimpan transaksi manual Kasir terkait `shift_id` aktif, master layanan & tarif fee standar terkunci, informasi fee khusus (nilai standar vs aktual, flag, keterangan), metode penerimaan fee tunggal (`cash` \| `transfer` + akun penerima), status siklus (`draft`, `pending`, `rejected`, `posted`, `reversed`), serta pengajuan koreksi & reversal tanpa penghapusan permanen. | PRD `FR-TRX-001..012`, `FR-FEE-001..008`, `BR-001..010`, `BR-018`, Bab 8.2 |
| **E** | **Shift & Schedule Management** | Menyimpan jadwal kerja, permintaan izin/tukar shift, dan sesi shift aktual (`opening_cash`, `expected_cash`, `actual_cash`, `variance`, `variance_note`). Kasir membuka/menutup shift mandiri tanpa menunggu approval Owner; selisih tetap bisa menutup shift dengan keterangan wajib. | PRD `FR-EMP-001..005`, `FR-SHIFT-001..009`, `BR-019..020`, `AC-010..011` |
| **F** | **Financial Accounting & General Ledger** | Menjamin pembukuan double-entry (`Total Debit = Total Credit`) melalui `chart_of_accounts`, `journal_entries`, dan `ledger_entries` yang *immutable*, mencakup posting transaksi, reversal/adjustment, transfer internal, pemasukan/pengeluaran operasional Owner, serta pelunasan utang-piutang. | PRD `FR-FIN-006..008`, `BR-010`, `BR-014`, Bab 8.1, `NFR-DATA-01` |
| **G** | **Debt & Receivables** | Mencatat kewajiban (`debt`) dan hak tagih (`receivable`), pihak lawan (*counterparty*), nominal awal (`original_amount`), sisa (`outstanding_amount`), jatuh tempo, serta riwayat pelunasan bertahap/penuh (`settlements`) yang memutasi akun dana & jurnal tanpa menghapus nilai awal. | PRD `FR-DAR-001..009`, `BR-015..017`, `AC-013` |
| **H** | **Reconciliation** | Mengelola sesi pemeriksaan fleksibel kapan saja oleh Owner terhadap seluruh atau sebagian akun dana (`reconciliation_sessions` & `reconciliation_items`), membekukan snapshot saldo buku, menghitung selisih terhadap saldo aktual, dan memisahkan hasil pemeriksaan dari tindakan penyesuaian berjurnal. | PRD `FR-REC-001..009`, `BR-021..022`, `AC-014..015` |
| **I** | **Audit Log & Notifications** | Menyimpan jejak audit *append-only* untuk seluruh peristiwa bisnis dan keamanan kritis, serta riwayat notifikasi persisten lintas Web/Android (FCM) dengan payload aman di layar kunci (`FR-NOT-007`). | PRD `FR-AUTH-007`, `FR-NOT-001..007`, `NFR-AUD-01`, `NFR-REL-01` |

---

## 6. Entity Inventory

Total teridentifikasi **26 entitas kandidat** (24 entitas inti PRD/Keamanan + 2 entitas operasional pendukung dari prototipe/PRD):

| No | Nama Entitas (Kandidat Tabel) | Domain | Lingkup Isolasi | Sifat Histori / Lifecycle |
| :--- | :--- | :--- | :--- | :--- |
| 1 | `businesses` | A | Global Tenant Root | Master; tidak dihapus selama tenant aktif (`is_active`) |
| 2 | `outlets` | A | Per `business_id` | Master; 1 aktif pada rilis awal; soft-deactivate saja |
| 3 | `users` | B | Per `business_id` | Master Auth; `is_active` / soft-deactivate, dilarang hard delete jika punya transaksi/audit |
| 4 | `employees` | A / B | Per `business_id` & `outlet_id` | Master Karyawan; soft-deactivate untuk mempertahankan riwayat shift |
| 5 | `user_sessions` | B | Per `user_id` & `business_id` | Sesi aktif/riwayat sesi; revoked saat logout, idle >8j, atau login device baru |
| 6 | `owner_mfa_challenges` | B | Per `user_id` (Owner) | Transaksional keamanan jangka pendek (khusus verifikasi ganti password Owner) |
| 7 | `fcm_device_tokens` | I | Per `user_id` & `business_id` | Registrasi perangkat Android; dinonaktifkan jika token kedaluwarsa/logout |
| 8 | `operational_accounts` | C | Per `business_id` (+ `outlet_id`) | Master Akun Dana; soft-deactivate jika sudah pernah bermutasi |
| 9 | `account_transfers` | C | Per `business_id` & `outlet_id` | Transaksional immutable setelah posted (`journal_entry_id`) |
| 10 | `service_types` | D | Per `business_id` | Master Layanan; soft-deactivate agar transaksi historis tetap valid |
| 11 | `service_fee_histories` | D | Per `service_type_id` | Append-only riwayat perubahan tarif `standard_fee` (`OD-005`) |
| 12 | `shifts` | E | Per `business_id`, `outlet_id`, `cashier_user_id` | Transaksional operasional; histori penutupan tidak boleh dihapus |
| 13 | `shift_schedules` | E | Per `business_id`, `outlet_id`, `employee_id` | Operasional penjadwalan; dapat dibatalkan/nonaktif dengan jejak audit (`FR-EMP-005`) |
| 14 | `shift_change_requests` | E | Per `business_id`, `outlet_id`, `employee_id` | Alur pengajuan izin/tukar shift dari prototipe (`FR-EMP-002`) — status pending/approved/rejected |
| 15 | `transactions` | D | Per `business_id`, `outlet_id`, `shift_id`, `cashier_user_id` | **Immutable setelah `posted`**; perubahan wajib via reversal/adjustment |
| 16 | `transaction_details` | D | 1:1 terhadap `transactions` | Mengikuti lifecycle `transactions` (data nasabah/rekening tujuan/atribut layanan) |
| 17 | `transaction_correction_requests` | D | Per `transaction_id` & `business_id` | Alur koreksi (`pending` \| `approved` \| `rejected`); menyimpan nilai sebelum/sesudah |
| 18 | `chart_of_accounts` | F | Per `business_id` | Master COA akuntansi; tidak boleh dihapus bila sudah dipakai di `ledger_entries` |
| 19 | `journal_entries` | F | Per `business_id` (+ `outlet_id`) | **Strictly Immutable / Append-only**; koreksi hanya via jurnal balik |
| 20 | `ledger_entries` | F | Per `journal_entry_id` & `coa_account_id` | **Strictly Immutable / Append-only**; sumber saldo buku & mutasi akun |
| 21 | `operational_cash_flows` | F | Per `business_id`, `outlet_id` | Pemasukan non-transaksi & pengeluaran operasional (`FR-FIN-008`); tidak boleh dihapus jika sudah posted |
| 22 | `debts_receivables` | G | Per `business_id` (+ `outlet_id`) | Catatan utang/piutang resmi; tidak boleh dihapus jika sudah memiliki settlement/jurnal |
| 23 | `debt_receivable_settlements` | G | Per `debt_receivable_id` | Riwayat pembayaran/penerimaan bertahap **immutable** setelah posted |
| 24 | `reconciliation_sessions` | H | Per `business_id` (+ `outlet_id`) | Histori pemeriksaan dana Owner; **tidak** mengubah saldo buku otomatis |
| 25 | `reconciliation_items` | H | Per `reconciliation_session_id` | Snapshot saldo sistem vs aktual per akun pada satu sesi |
| 26 | `notifications` | I | Per `recipient_user_id` & `business_id` | Riwayat notifikasi persisten (tidak hilang walau FCM gagal); status baca per user |
| 27 | `audit_logs` | I | Per `business_id` | **Strictly Append-only** (dilarang `UPDATE`/`DELETE` di aplikasi) |
| 28 | `priority_rule_settings` *(Opsional)* | Pendukung | Per `business_id` | Konfigurasi ambang batas *Pusat Perhatian Owner* (`src/utils/priorityRules.ts`) |

---

## 7. Data Requirements (Spesifikasi Rinci 13 Kriteria per Entitas)

> **Konvensi Standar Tipe Data (Non-Floating-Point & UTC):**
> - Seluruh ID entitas menggunakan `UUID` (disarankan UUIDv4/UUIDv7 di PostgreSQL).
> - Seluruh timestamp menggunakan `TIMESTAMPTZ` (UTC di database, dikonversi di UI ke WIB/zona lokal).
> - Seluruh nilai uang Rupiah (`amount`, `balance`, `fee`, `variance`) disimpan sebagai **`BIGINT` dalam satuan Rupiah bulat** atau **`NUMERIC(18,2)`** (diputuskan final di Open Decision `OD-DB-01`, **dilarang keras menggunakan `FLOAT` / `DOUBLE PRECISION`**).

### 7.1 Domain A: Business & Organization Management

#### Entitas 1: `businesses`
| Aspek Desain | Spesifikasi |
| :--- | :--- |
| **1. Nama Entitas** | `businesses` |
| **2. Tujuan & Tanggung Jawab** | Menyimpan entitas pemilik usaha (tenant) untuk memisahkan seluruh data operasional secara logis dan mendukung ekspansi SaaS masa depan (`BRILink Cahaya Cell` pada rilis awal). |
| **3. Field / Atribut** | `id`, `code`, `name`, `owner_display_name`, `business_mode` (`'single_outlet' \| 'multi_outlet'`), `is_active`, `created_at`, `updated_at` |
| **4. Primary Key** | `id` (UUID) |
| **5. Foreign Key** | Tidak ada (root tenant) |
| **6. Relasi** | `1:N` ke `outlets`, `users`, `employees`, `operational_accounts`, `service_types`, `chart_of_accounts`, `debts_receivables`, `audit_logs` |
| **7. Mandatory vs Optional** | **Mandatory:** `id`, `code`, `name`, `business_mode`, `is_active`, `created_at`, `updated_at`. **Optional:** `owner_display_name`. |
| **8. Unique Constraints** | `UQ(code)` |
| **9. Check Constraints** | `CHECK (business_mode IN ('single_outlet', 'multi_outlet'))` |
| **10. Index Requirements** | PK index `id`; unique index `code`; index `(is_active)` |
| **11. Tenant Isolation** | Menjadi root boundary seluruh query bisnis; pengguna hanya dapat mengakses record dengan `business_id` miliknya. |
| **12. Audit Requirements** | Perubahan profil bisnis atau status aktif dicatat di `audit_logs`. |
| **13. Data Lifecycle** | Tidak dihapus secara fisik (*hard delete*); dinonaktifkan via `is_active = false`. |

#### Entitas 2: `outlets`
| Aspek Desain | Spesifikasi |
| :--- | :--- |
| **1. Nama Entitas** | `outlets` |
| **2. Tujuan & Tanggung Jawab** | Menyimpan lokasi cabang/gerai fisik tempat operasional Kasir berjalan. Rilis awal hanya 1 outlet aktif (*Agen BRILink Cahaya Cell*). |
| **3. Field / Atribut** | `id`, `business_id`, `code`, `name`, `address`, `phone`, `timezone` (`'Asia/Jakarta'`), `is_primary`, `is_active`, `created_at`, `updated_at`, `deactivated_at` |
| **4. Primary Key** | `id` (UUID) |
| **5. Foreign Key** | `business_id -> businesses.id` |
| **6. Relasi** | `N:1` ke `businesses`; `1:N` ke `employees`, `operational_accounts`, `shifts`, `transactions`, `operational_cash_flows` |
| **7. Mandatory vs Optional** | **Mandatory:** `id`, `business_id`, `code`, `name`, `timezone`, `is_primary`, `is_active`, `created_at`, `updated_at`. **Optional:** `address`, `phone`, `deactivated_at`. |
| **8. Unique Constraints** | `UQ(business_id, code)`, `UQ(id, business_id)` *(untuk target composite FK)* |
| **9. Check Constraints** | `CHECK (deactivated_at IS NULL OR is_active = false)` |
| **10. Index Requirements** | Index `(business_id, is_active)` |
| **11. Tenant Isolation** | Terisolasi oleh `business_id`; seluruh transaksi/shift harus memastikan `outlet.business_id = actor.business_id`. |
| **12. Audit Requirements** | Penambahan, pembaruan alamat/nama, atau penonaktifan outlet tercatat di `audit_logs`. |
| **13. Data Lifecycle** | Soft-deactivate (`is_active = false`); tidak boleh dihapus jika sudah memiliki shift atau transaksi. |

---

### 7.2 Domain B: User, Employee & Authentication

#### Entitas 3: `users`
| Aspek Desain | Spesifikasi |
| :--- | :--- |
| **1. Nama Entitas** | `users` |
| **2. Tujuan & Tanggung Jawab** | Menyimpan identitas autentikasi individual untuk login (`OWNER` atau `CASHIER`), kredensial ter-hash, status akun, serta konfigurasi MFA khusus Owner saat mengganti password. |
| **3. Field / Atribut** | `id`, `business_id`, `username`, `email`, `full_name`, `role` (`'OWNER' \| 'CASHIER'`), `password_hash`, `pin_hash` *(opsional bila login Kasir mendukung PIN selain password)*, `must_change_password`, `mfa_enabled`, `mfa_method`, `mfa_secret_encrypted`, `account_status` (`'active' \| 'inactive' \| 'locked'`), `failed_login_attempts`, `locked_until`, `last_login_at`, `created_at`, `updated_at` |
| **4. Primary Key** | `id` (UUID) |
| **5. Foreign Key** | `business_id -> businesses.id` |
| **6. Relasi** | `N:1` ke `businesses`; `1:0..1` ke `employees`; `1:N` ke `user_sessions`, `owner_mfa_challenges`, `fcm_device_tokens`, `shifts`, `transactions`, `notifications`, `audit_logs` |
| **7. Mandatory vs Optional** | **Mandatory:** `id`, `business_id`, `username`, `full_name`, `role`, `password_hash`, `must_change_password`, `mfa_enabled`, `account_status`, `failed_login_attempts`, `created_at`, `updated_at`. **Optional:** `email`, `pin_hash`, `mfa_method`, `mfa_secret_encrypted`, `locked_until`, `last_login_at`. |
| **8. Unique Constraints** | `UQ(username)`, `UQ(email)` *(partial where email IS NOT NULL)*, `UQ(id, business_id, role)` *(atau `UQ(id, business_id)`)*. *(Catatan: `OD-DB-02` menentukan username unik global vs per-tenant).* |
| **9. Check Constraints** | `CHECK (role IN ('OWNER', 'CASHIER'))` *(tanpa `SUPERVISOR`)*; `CHECK (account_status IN ('active', 'inactive', 'locked'))`; `CHECK (role <> 'CASHIER' OR mfa_enabled = false)` *(Kasir tidak menggunakan MFA)*. |
| **10. Index Requirements** | Unique index `(username)`, index `(business_id, role, account_status)` |
| **11. Tenant Isolation** | Setiap akun terikat ke 1 `business_id` tanpa tombol switch role di sesi yang sama (`PRD Bab 4.5`). |
| **12. Audit Requirements** | Pembuatan akun, aktivasi/deaktivasi, reset kredensial, dan perubahan password wajib dicatat ke `audit_logs`. |
| **13. Data Lifecycle** | Tidak boleh hard-delete jika pernah login/mencatat transaksi; dinonaktifkan via `account_status = 'inactive'`. |

#### Entitas 4: `employees`
| Aspek Desain | Spesifikasi |
| :--- | :--- |
| **1. Nama Entitas** | `employees` |
| **2. Tujuan & Tanggung Jawab** | Menyimpan data kepegawaian & operasional Kasir (kode pegawai, penempatan outlet, kontak, status kerja, jabatan operasional internal) terpisah dari kredensial autentikasi. |
| **3. Field / Atribut** | `id`, `business_id`, `outlet_id`, `user_id`, `employee_code`, `full_name`, `nickname`, `phone`, `position_label` (`'Kasir Senior' \| 'Kasir Reguler' \| 'Kasir Junior'`), `employment_status` (`'active' \| 'inactive' \| 'on_leave'`), `join_date`, `avatar_url`, `created_at`, `updated_at`, `deactivated_at` |
| **4. Primary Key** | `id` (UUID) |
| **5. Foreign Key** | `(business_id, outlet_id) -> outlets(id, business_id)`, `(user_id, business_id) -> users(id, business_id)` |
| **6. Relasi** | `1:1` ke `users` (khusus karyawan/kasir); `N:1` ke `outlets`; `1:N` ke `shift_schedules`, `shift_change_requests` |
| **7. Mandatory vs Optional** | **Mandatory:** `id`, `business_id`, `outlet_id`, `user_id`, `employee_code`, `full_name`, `employment_status`, `join_date`, `created_at`, `updated_at`. **Optional:** `nickname`, `phone`, `position_label`, `avatar_url`, `deactivated_at`. |
| **8. Unique Constraints** | `UQ(business_id, employee_code)`, `UQ(user_id)` |
| **9. Check Constraints** | `CHECK (employment_status IN ('active', 'inactive', 'on_leave'))` |
| **10. Index Requirements** | Index `(business_id, outlet_id, employment_status)` |
| **11. Tenant Isolation** | Terisolasi ke `business_id` dan `outlet_id`; Kasir hanya bisa membaca baris `employees` di mana `user_id = currentUser.id` (`FR-EMP-003`). |
| **12. Audit Requirements** | Perubahan profil, outlet penempatan, atau status kerja tercatat di `audit_logs` (`FR-EMP-005`). |
| **13. Data Lifecycle** | Soft-deactivate (`employment_status = 'inactive'`, sinkronkan penonaktifan login di `users`). |

#### Entitas 5: `user_sessions`
| Aspek Desain | Spesifikasi |
| :--- | :--- |
| **1. Nama Entitas** | `user_sessions` |
| **2. Tujuan & Tanggung Jawab** | Mengelola sesi login aktif, menyimpan hash refresh token, membatasi **maksimal 1 perangkat aktif per akun**, melacak aktivitas terakhir untuk **inactivity timeout 8 jam**, serta mencatat info perangkat/platform (`web` vs `android`). |
| **3. Field / Atribut** | `id`, `business_id`, `user_id`, `refresh_token_hash`, `device_id`, `device_name`, `platform` (`'web' \| 'android'`), `ip_address`, `user_agent`, `is_active`, `last_activity_at`, `expires_at`, `revoked_at`, `revoke_reason` (`'logout' \| 'idle_timeout' \| 'new_device_login' \| 'admin_revoked' \| 'password_changed'`), `created_at` |
| **4. Primary Key** | `id` (UUID) |
| **5. Foreign Key** | `(user_id, business_id) -> users(id, business_id)` |
| **6. Relasi** | `N:1` ke `users`; `0..1:N` ke `fcm_device_tokens` |
| **7. Mandatory vs Optional** | **Mandatory:** `id`, `business_id`, `user_id`, `refresh_token_hash`, `device_id`, `platform`, `is_active`, `last_activity_at`, `expires_at`, `created_at`. **Optional:** `device_name`, `ip_address`, `user_agent`, `revoked_at`, `revoke_reason`. |
| **8. Unique Constraints** | `UQ(refresh_token_hash)`, **Partial Unique Index `UQ(user_id) WHERE is_active = true AND revoked_at IS NULL`** *(menjamin maksimal 1 perangkat aktif per akun pada level database!)*. |
| **9. Check Constraints** | `CHECK (platform IN ('web', 'android'))`; `CHECK (expires_at > created_at)` |
| **10. Index Requirements** | Index `(user_id, is_active)`, index `(last_activity_at)` untuk pembersihan sesi idle > 8 jam |
| **11. Tenant Isolation** | Terikat ketat pada `business_id` dan `user_id`; validasi token memeriksa `is_active = true`, `NOW() - last_activity_at <= INTERVAL '8 hours'`, dan `NOW() < expires_at`. |
| **12. Audit Requirements** | Login berhasil/ditolak, pergantian perangkat aktif, logout, dan idle timeout tercatat di `audit_logs` (`FR-AUTH-007`). |
| **13. Data Lifecycle** | Sesi lama ditandai `is_active = false`, `revoked_at = NOW()` untuk jejak login; pembersihan record sangat tua mengikuti kebijakan retensi (`OD-014`). |

#### Entitas 6: `owner_mfa_challenges`
| Aspek Desain | Spesifikasi |
| :--- | :--- |
| **1. Nama Entitas** | `owner_mfa_challenges` |
| **2. Tujuan & Tanggung Jawab** | Menyimpan token/tantangan verifikasi MFA sementara **khusus untuk Owner ketika mengganti password** (tidak dipakai saat login dan tidak dipakai oleh Kasir). |
| **3. Field / Atribut** | `id`, `business_id`, `user_id`, `purpose` (`'password_change'`), `otp_code_hash`, `attempt_count`, `expires_at`, `verified_at`, `consumed_at`, `created_at` |
| **4. Primary Key** | `id` (UUID) |
| **5. Foreign Key** | `(user_id, business_id) -> users(id, business_id)` |
| **6. Relasi** | `N:1` ke `users` |
| **7. Mandatory vs Optional** | **Mandatory:** `id`, `business_id`, `user_id`, `purpose`, `attempt_count`, `expires_at`, `created_at`. **Optional:** `otp_code_hash` *(nullable jika menggunakan TOTP statis dari `users.mfa_secret_encrypted`, ditandai di `OD-SEC-01`)*, `verified_at`, `consumed_at`. |
| **8. Unique Constraints** | PK `id` |
| **9. Check Constraints** | `CHECK (purpose = 'password_change')`; `CHECK (attempt_count >= 0)` |
| **10. Index Requirements** | Index `(user_id, expires_at)` |
| **11. Tenant Isolation** | Backend hanya mengizinkan `role === 'OWNER'` dan `user_id === currentUser.id`. |
| **12. Audit Requirements** | Percobaan berhasil/gagal verifikasi MFA ganti password dicatat ke `audit_logs`. |
| **13. Data Lifecycle** | Ephemeral keamanan; hanya berlaku hitungan menit sampai `consumed_at` / `expires_at`. |

#### Entitas 7: `fcm_device_tokens`
| Aspek Desain | Spesifikasi |
| :--- | :--- |
| **1. Nama Entitas** | `fcm_device_tokens` |
| **2. Tujuan & Tanggung Jawab** | Menyimpan token FCM perangkat Flutter Android agar backend dapat mengirim push notification ke perangkat berizin tanpa tergantung ke provider token sebagai sumber utama riwayat notifikasi (`FR-NOT-002`, `Bab 11.6`). |
| **3. Field / Atribut** | `id`, `business_id`, `user_id`, `session_id`, `fcm_token`, `device_id`, `is_enabled`, `last_seen_at`, `created_at`, `updated_at` |
| **4. Primary Key** | `id` (UUID) |
| **5. Foreign Key** | `(user_id, business_id) -> users(id, business_id)`, `session_id -> user_sessions.id` |
| **6. Relasi** | `N:1` ke `users` dan `user_sessions` |
| **7. Mandatory vs Optional** | **Mandatory:** `id`, `business_id`, `user_id`, `fcm_token`, `is_enabled`, `created_at`, `updated_at`. **Optional:** `session_id`, `device_id`, `last_seen_at`. |
| **8. Unique Constraints** | `UQ(fcm_token)` |
| **9. Check Constraints** | Tidak ada khusus |
| **10. Index Requirements** | Index `(user_id, is_enabled)` |
| **11. Tenant Isolation** | Pengiriman FCM hanya dipicu setelah backend memvalidasi `user_id` penerima berada dalam `business_id` yang sah. |
| **12. Audit Requirements** | Registrasi/pencabutan token perangkat dapat dilacak bila perlu. |
| **13. Data Lifecycle** | Dinonaktifkan (`is_enabled = false`) saat logout atau saat FCM mengembalikan error `UnregisteredToken`. |

---

### 7.3 Domain C: Operational Accounts & Cash Management

#### Entitas 8: `operational_accounts`
| Aspek Desain | Spesifikasi |
| :--- | :--- |
| **1. Nama Entitas** | `operational_accounts` |
| **2. Tujuan & Tanggung Jawab** | Merepresentasikan seluruh akun dana operasional agen secara terpisah sesuai aturan `BR-011`, `BR-023`, dan `BR-024`: **Kas Laci Kasir (`cash_drawer`)**, **Kas Induk Operasional (`main_cash`)**, **Kas Cadangan/Brankas Fisik (`safe_vault`)**, **Rekening Bank (`bank_account`)**, dan **Akun Dana Digital (`digital_account`)**. Menjaga saldo buku berjalan yang hanya boleh berubah melalui `journal_entries` / `ledger_entries`. |
| **3. Field / Atribut** | `id`, `business_id`, `outlet_id` *(nullable untuk akun level bisnis jika ekspansi SaaS)*, `coa_account_id`, `account_category` (`'cash_drawer' \| 'main_cash' \| 'safe_vault' \| 'bank_account' \| 'digital_account'`), `name`, `institution_name` *(mis. `'Bank BRI'`, `'DANA'`, `'Tunai Fisik'`)*, `account_number_masked`, `account_number_encrypted` *(atau full terproteksi untuk bank/digital)*, `assigned_user_id` *(opsional jika laci terikat ke kasir/shift)*, `is_primary`, `opening_balance`, `current_balance`, `min_threshold_amount`, `max_threshold_amount`, `version` *(optimistic concurrency lock)*, `is_active`, `created_at`, `updated_at` |
| **4. Primary Key** | `id` (UUID) |
| **5. Foreign Key** | `business_id -> businesses.id`, `(outlet_id, business_id) -> outlets(id, business_id)`, `(coa_account_id, business_id) -> chart_of_accounts(id, business_id)` |
| **6. Relasi** | `N:1` ke `businesses`, `outlets`, `chart_of_accounts`; `1:N` ke `ledger_entries`, `shifts` (`cash_drawer_account_id`), `transactions` (`fee_recipient_account_id`), `account_transfers`, `reconciliation_items`, `debt_receivable_settlements` |
| **7. Mandatory vs Optional** | **Mandatory:** `id`, `business_id`, `coa_account_id`, `account_category`, `name`, `is_primary`, `opening_balance`, `current_balance`, `version`, `is_active`, `created_at`, `updated_at`. **Optional:** `outlet_id`, `institution_name`, `account_number_masked`, `account_number_encrypted`, `assigned_user_id`, `min_threshold_amount`, `max_threshold_amount`. |
| **8. Unique Constraints** | `UQ(id, business_id)`, `UQ(coa_account_id)` *(1 akun operasional terikat ke 1 sub-akun COA agar buku besar selalu cocok 1:1)* |
| **9. Check Constraints** | `CHECK (account_category IN ('cash_drawer', 'main_cash', 'safe_vault', 'bank_account', 'digital_account'))`; `CHECK (opening_balance >= 0)` |
| **10. Index Requirements** | Index `(business_id, outlet_id, account_category, is_active)` |
| **11. Tenant Isolation & RBAC** | **Kritis (`BR-023`, `BR-024`):** API Kasir **HANYA** boleh membaca `account_category = 'cash_drawer'` miliknya/shift aktif dan `account_category = 'main_cash'` (read-only). Query Kasir dilarang keras mengambil `safe_vault`, `bank_account`, atau `digital_account`. |
| **12. Audit Requirements** | Pembuatan akun, perubahan ambang batas, maupun penonaktifan akun tercatat di `audit_logs`. Seluruh perubahan `current_balance` wajib memiliki baris padanan di `ledger_entries`. |
| **13. Data Lifecycle** | Soft-deactivate (`is_active = false`); tidak boleh dihapus jika sudah memiliki `ledger_entries`. |

#### Entitas 9: `account_transfers`
| Aspek Desain | Spesifikasi |
| :--- | :--- |
| **1. Nama Entitas** | `account_transfers` |
| **2. Tujuan & Tanggung Jawab** | Mencatat perpindahan dana internal antar `operational_accounts` (mis. Transfer Bank ↔ Kas Induk, Setor Laci ke Brankas, Tarik Bank ke Laci) dengan nominal yang sama persis (`BR-013`) dan tidak menambah total dana operasional. |
| **3. Field / Atribut** | `id`, `business_id`, `outlet_id`, `transfer_number`, `source_account_id`, `destination_account_id`, `amount`, `notes`, `status` (`'posted' \| 'reversed'`), `journal_entry_id`, `idempotency_key`, `created_by_user_id`, `transferred_at`, `created_at` |
| **4. Primary Key** | `id` (UUID) |
| **5. Foreign Key** | `business_id -> businesses.id`, `(outlet_id, business_id) -> outlets(id, business_id)`, `(source_account_id, business_id) -> operational_accounts(id, business_id)`, `(destination_account_id, business_id) -> operational_accounts(id, business_id)`, `(journal_entry_id, business_id) -> journal_entries(id, business_id)`, `(created_by_user_id, business_id) -> users(id, business_id)` |
| **6. Relasi** | `N:1` ke `operational_accounts` (sumber & tujuan); `1:1` ke `journal_entries` |
| **7. Mandatory vs Optional** | **Mandatory:** `id`, `business_id`, `outlet_id`, `transfer_number`, `source_account_id`, `destination_account_id`, `amount`, `status`, `journal_entry_id`, `idempotency_key`, `created_by_user_id`, `transferred_at`, `created_at`. **Optional:** `notes`. |
| **8. Unique Constraints** | `UQ(business_id, transfer_number)`, `UQ(business_id, idempotency_key)` |
| **9. Check Constraints** | `CHECK (amount > 0)`; `CHECK (source_account_id <> destination_account_id)`; `CHECK (status IN ('posted', 'reversed'))` |
| **10. Index Requirements** | Index `(business_id, transferred_at DESC)`, index `(source_account_id)`, index `(destination_account_id)` |
| **11. Tenant Isolation** | Hanya dapat dilakukan oleh `OWNER` (kecuali bila `OD-013` di masa depan membolehkan pengajuan transfer oleh Kasir yang disetujui Owner). |
| **12. Audit Requirements** | Setiap transfer internal menghasilkan `journal_entry_id` + 2 baris `ledger_entries` (debit tujuan, kredit sumber) + entri `audit_logs`. |
| **13. Data Lifecycle** | Immutable setelah `posted`; pembatalan hanya lewat entri pembalik (`reversed`). |

---

### 7.4 Domain D: Transaction Management & Fee Configuration

#### Entitas 10: `service_types`
| Aspek Desain | Spesifikasi |
| :--- | :--- |
| **1. Nama Entitas** | `service_types` |
| **2. Tujuan & Tanggung Jawab** | Menyimpan katalog layanan BRILink yang tersedia (mis. Transfer Sesama BRI, Transfer Antar Bank, Tarik Tunai, Setor Tunai, Tagihan PLN/BPJS, Pulsa, QRIS), konfigurasi tarif fee standar (`FR-FEE-001`), serta spesifikasi field wajib (`OD-004`). |
| **3. Field / Atribut** | `id`, `business_id`, `code`, `name`, `category` (`'transfer' \| 'tarik_tunai' \| 'setor_tunai' \| 'tagihan' \| 'topup' \| 'pulsa' \| 'qris' \| 'other'`), `standard_fee_amount`, `fee_rule_type` (`'fixed' \| 'tiered'`), `tiered_fee_config` *(JSONB opsional jika berjenjang sesuai nominal)*, `required_fields_schema` *(JSONB untuk field wajib per layanan)*, `is_active`, `sort_order`, `created_at`, `updated_at` |
| **4. Primary Key** | `id` (UUID) |
| **5. Foreign Key** | `business_id -> businesses.id` |
| **6. Relasi** | `N:1` ke `businesses`; `1:N` ke `service_fee_histories`, `transactions` |
| **7. Mandatory vs Optional** | **Mandatory:** `id`, `business_id`, `code`, `name`, `category`, `standard_fee_amount`, `fee_rule_type`, `is_active`, `created_at`, `updated_at`. **Optional:** `tiered_fee_config`, `required_fields_schema`, `sort_order`. |
| **8. Unique Constraints** | `UQ(business_id, code)`, `UQ(id, business_id)` |
| **9. Check Constraints** | `CHECK (standard_fee_amount >= 0)`; `CHECK (fee_rule_type IN ('fixed', 'tiered'))` |
| **10. Index Requirements** | Index `(business_id, is_active, sort_order)` |
| **11. Tenant Isolation** | Dibaca oleh Owner dan Kasir (read-only bagi Kasir; pengelolaan hanya `OWNER`, `BR-004`, `OD-005`). |
| **12. Audit Requirements** | Setiap perubahan tarif atau penambahan layanan dicatat di `service_fee_histories` dan `audit_logs`. |
| **13. Data Lifecycle** | Soft-deactivate (`is_active = false`); menjaga histori transaksi lama tetap valid. |

#### Entitas 11: `service_fee_histories`
| Aspek Desain | Spesifikasi |
| :--- | :--- |
| **1. Nama Entitas** | `service_fee_histories` |
| **2. Tujuan & Tanggung Jawab** | Menjawab `OD-005` agar setiap perubahan `standard_fee_amount` atau `tiered_fee_config` oleh Owner terekam riwayatnya dan transaksi lama tetap merujuk fee standar saat itu. |
| **3. Field / Atribut** | `id`, `business_id`, `service_type_id`, `previous_fee_amount`, `new_fee_amount`, `previous_config`, `new_config`, `changed_by_user_id`, `reason`, `effective_from`, `created_at` |
| **4. Primary Key** | `id` (UUID) |
| **5. Foreign Key** | `(service_type_id, business_id) -> service_types(id, business_id)`, `(changed_by_user_id, business_id) -> users(id, business_id)` |
| **6. Relasi** | `N:1` ke `service_types` dan `users` |
| **7. Mandatory vs Optional** | **Mandatory:** `id`, `business_id`, `service_type_id`, `new_fee_amount`, `changed_by_user_id`, `effective_from`, `created_at`. **Optional:** `previous_fee_amount`, `previous_config`, `new_config`, `reason`. |
| **8. Unique Constraints** | PK `id` |
| **9. Check Constraints** | `CHECK (new_fee_amount >= 0)` |
| **10. Index Requirements** | Index `(service_type_id, effective_from DESC)` |
| **11. Tenant Isolation** | Hanya dikelola oleh `OWNER` sesuai `business_id`. |
| **12. Audit Requirements** | Bertindak sebagai riwayat historis sekaligus dilengkapi catatan di `audit_logs`. |
| **13. Data Lifecycle** | Strictly append-only. |

#### Entitas 12: `transactions`
| Aspek Desain | Spesifikasi |
| :--- | :--- |
| **1. Nama Entitas** | `transactions` |
| **2. Tujuan & Tanggung Jawab** | Entitas inti pencatatan transaksi BRILink manual oleh Kasir (`FR-TRX-001..012`, `FR-FEE-001..008`, `BR-001..010`, `BR-018`). Mengikat secara kaku transaksi ke Kasir pencatat, Outlet, dan Shift aktif; memisahkan nominal pokok (`principal_amount`) dari fee agen; menampung aturan fee standar vs fee khusus serta satu metode penerimaan fee (`cash` atau `transfer`). |
| **3. Field / Atribut** | `id`, `business_id`, `outlet_id`, `shift_id`, `cashier_user_id`, `service_type_id`, `transaction_code` *(nomor urut internal)*, `ref_number` *(nomor referensi struk EDC/BRILink)*, `principal_amount`, `standard_fee`, `actual_fee`, `is_special_fee`, `special_fee_note`, `fee_payment_method` (`'cash' \| 'transfer'`), `fee_recipient_account_id` *(wajib jika `fee_payment_method = 'transfer'`)*, `status` (`'draft' \| 'pending' \| 'rejected' \| 'posted' \| 'reversed'`), `idempotency_key`, `journal_entry_id`, `reversed_from_transaction_id`, `occurred_at`, `posted_at`, `created_at`, `updated_at` |
| **4. Primary Key** | `id` (UUID) |
| **5. Foreign Key** | `business_id -> businesses.id`, `(outlet_id, business_id) -> outlets(id, business_id)`, `(shift_id, business_id) -> shifts(id, business_id)`, `(cashier_user_id, business_id) -> users(id, business_id)`, `(service_type_id, business_id) -> service_types(id, business_id)`, `(fee_recipient_account_id, business_id) -> operational_accounts(id, business_id)`, `(journal_entry_id, business_id) -> journal_entries(id, business_id)`, `reversed_from_transaction_id -> transactions.id` |
| **6. Relasi** | `N:1` ke `outlets`, `shifts`, `users` (Kasir), `service_types`, `operational_accounts` (penerima fee); `1:0..1` ke `transaction_details` & `journal_entries`; `1:N` ke `transaction_correction_requests` |
| **7. Mandatory vs Optional** | **Mandatory:** `id`, `business_id`, `outlet_id`, `shift_id`, `cashier_user_id`, `service_type_id`, `transaction_code`, `principal_amount`, `standard_fee`, `actual_fee`, `is_special_fee`, `fee_payment_method`, `status`, `idempotency_key`, `occurred_at`, `created_at`, `updated_at`. **Optional:** `ref_number`, `special_fee_note` *(mandatory kondisional bila `is_special_fee = true`)*, `fee_recipient_account_id` *(mandatory kondisional bila `fee_payment_method = 'transfer'`)*, `journal_entry_id` *(mandatory kondisional bila `status IN ('posted', 'reversed')`)*, `reversed_from_transaction_id`, `posted_at`. |
| **8. Unique Constraints** | `UQ(id, business_id)`, `UQ(business_id, transaction_code)`, `UQ(business_id, idempotency_key)`, partial `UQ(business_id, ref_number) WHERE ref_number IS NOT NULL` *(atau peringatan rapid repeat apabila ref sama, ditandai di `OD-DB-03`)* |
| **9. Check Constraints** | `CHECK (status IN ('draft', 'pending', 'rejected', 'posted', 'reversed'))`; `CHECK (principal_amount > 0)`; `CHECK (standard_fee >= 0 AND actual_fee >= 0)`; `CHECK (fee_payment_method IN ('cash', 'transfer'))`; `CHECK ((fee_payment_method = 'transfer' AND fee_recipient_account_id IS NOT NULL) OR (fee_payment_method = 'cash' AND fee_recipient_account_id IS NULL))`; `CHECK (is_special_fee = true OR actual_fee = standard_fee)`; `CHECK (is_special_fee = false OR (special_fee_note IS NOT NULL AND length(trim(special_fee_note)) > 0))` |
| **10. Index Requirements** | Index `(business_id, occurred_at DESC)`, `(business_id, cashier_user_id, occurred_at DESC)`, `(shift_id, status)`, `(business_id, is_special_fee, occurred_at DESC)`, `(business_id, status, occurred_at DESC)`, `(ref_number)` |
| **11. Tenant Isolation & Ownership** | `OWNER` melihat semua transaksi dalam `business_id`; `CASHIER` hanya membaca/membuat transaksi dengan `cashier_user_id = currentUser.id` (`BR-003`) serta dilarang untuk akun `OWNER` (`BR-002`). |
| **12. Audit Requirements** | Setiap perubahan status, transaksi fee khusus, maupun reversal dicatat ke `audit_logs`; transaksi `posted` wajib tertaut ke `journal_entry_id` (`BR-009`, `BR-010`). |
| **13. Data Lifecycle** | **DILARANG keras** *hard delete* maupun *soft-delete yang menyembunyikan* transaksi resmi (`FR-TRX-012`, `BR-018`). Perubahan atas transaksi `posted` hanya boleh mengubah status ke `reversed` disertai entri jurnal pembalik dan transaksi penyesuaian baru. |

#### Entitas 13: `transaction_details`
| Aspek Desain | Spesifikasi |
| :--- | :--- |
| **1. Nama Entitas** | `transaction_details` |
| **2. Tujuan & Tanggung Jawab** | Memisahkan data pendukung layanan (identitas pelanggan, nomor tujuan/ID meter/VA, atribut tambahan per jenis layanan, penanda rapid repeat & audit note) agar tabel `transactions` tetap ramping dan terstruktur. |
| **3. Field / Atribut** | `id`, `business_id`, `transaction_id`, `customer_name`, `customer_phone`, `destination_account`, `extra_payload` *(JSONB untuk field spesifik layanan `OD-004`)*, `needs_audit`, `audit_reason`, `audited_by_user_id`, `audited_at`, `audit_note`, `rapid_repeat_group_id`, `notes`, `created_at`, `updated_at` |
| **4. Primary Key** | `id` (UUID) |
| **5. Foreign Key** | `(transaction_id, business_id) -> transactions(id, business_id)`, `(audited_by_user_id, business_id) -> users(id, business_id)` |
| **6. Relasi** | `1:1` dengan `transactions` |
| **7. Mandatory vs Optional** | **Mandatory:** `id`, `business_id`, `transaction_id`, `needs_audit`, `created_at`, `updated_at`. **Optional:** semua field identitas/detail lainnya. |
| **8. Unique Constraints** | `UQ(transaction_id)` |
| **9. Check Constraints** | Tidak ada khusus |
| **10. Index Requirements** | Index `(business_id, needs_audit)` WHERE `needs_audit = true`, index `(destination_account)` |
| **11. Tenant Isolation & Privasi** | Mengikuti otorisasi `transactions`; nomor tujuan/rekening nasabah tidak boleh dibocorkan pada payload notifikasi layar kunci (`FR-NOT-007`). |
| **12. Audit Requirements** | Penandaan selesai audit oleh Owner mencatat `audited_by_user_id`, `audited_at`, `audit_note`, dan entri `audit_logs`. |
| **13. Data Lifecycle** | Mengikuti histori permanen `transactions`. |

#### Entitas 14: `transaction_correction_requests`
| Aspek Desain | Spesifikasi |
| :--- | :--- |
| **1. Nama Entitas** | `transaction_correction_requests` |
| **2. Tujuan & Tanggung Jawab** | Menampung pengajuan koreksi transaksi oleh Kasir beserta alasan, nilai awal (*snapshot before*), nilai usulan (*proposed after*), keputusan Owner (`approved`/`rejected`), dan tautan ke transaksi/jurnal pembalik (`FR-TRX-009..011`, `BR-018`). |
| **3. Field / Atribut** | `id`, `business_id`, `outlet_id`, `transaction_id`, `requested_by_user_id`, `request_type` (`'correction' \| 'void_reversal'`), `reason`, `before_snapshot` *(JSONB)*, `proposed_changes` *(JSONB)*, `status` (`'pending' \| 'approved' \| 'rejected'`), `reviewed_by_user_id`, `reviewed_at`, `review_note`, `reversal_journal_entry_id`, `replacement_transaction_id`, `created_at`, `updated_at` |
| **4. Primary Key** | `id` (UUID) |
| **5. Foreign Key** | `(transaction_id, business_id) -> transactions(id, business_id)`, `(requested_by_user_id, business_id) -> users(id, business_id)`, `(reviewed_by_user_id, business_id) -> users(id, business_id)`, `(reversal_journal_entry_id, business_id) -> journal_entries(id, business_id)`, `replacement_transaction_id -> transactions.id` |
| **6. Relasi** | `N:1` ke `transactions`, `users` (pemohon & Owner peninjau); `0..1:1` ke `journal_entries` & `transactions` pengganti |
| **7. Mandatory vs Optional** | **Mandatory:** `id`, `business_id`, `outlet_id`, `transaction_id`, `requested_by_user_id`, `request_type`, `reason`, `before_snapshot`, `proposed_changes`, `status`, `created_at`, `updated_at`. **Optional:** `reviewed_by_user_id`, `reviewed_at`, `review_note`, `reversal_journal_entry_id`, `replacement_transaction_id`. |
| **8. Unique Constraints** | Partial `UQ(transaction_id) WHERE status = 'pending'` *(mencegah duplikasi koreksi tertunda pada transaksi yang sama)*. |
| **9. Check Constraints** | `CHECK (request_type IN ('correction', 'void_reversal'))`; `CHECK (status IN ('pending', 'approved', 'rejected'))` |
| **10. Index Requirements** | Index `(business_id, status, created_at DESC)`, `(transaction_id)` |
| **11. Tenant Isolation** | Hanya Kasir pemilik transaksi yang dapat membuat request; hanya `OWNER` yang dapat menyetujui/menolak (`FR-TRX-010`). |
| **12. Audit Requirements** | Pengajuan, persetujuan, penolakan, dan pembuatan jurnal reversal tercatat permanen di `audit_logs` (`FR-TRX-011`). |
| **13. Data Lifecycle** | Strictly immutable setelah status berubah menjadi `approved` atau `rejected`. |

---

### 7.5 Domain E: Shift & Schedule Management

#### Entitas 15: `shifts`
| Aspek Desain | Spesifikasi |
| :--- | :--- |
| **1. Nama Entitas** | `shifts` |
| **2. Tujuan & Tanggung Jawab** | Mengelola siklus pembukaan hingga penutupan shift mandiri oleh Kasir (`FR-SHIFT-001..009`, `BR-019`, `BR-020`), menghitung selisih `actual_cash - expected_cash`, mewajibkan keterangan jika selisih != 0, serta menyimpan hasil peninjauan Owner pasca-tutup shift. |
| **3. Field / Atribut** | `id`, `business_id`, `outlet_id`, `cashier_user_id`, `schedule_id` *(opsional)*, `cash_drawer_account_id`, `shift_label`, `status` (`'open' \| 'closed' \| 'overdue'`), `opened_at`, `scheduled_end_at`, `closed_at`, `opening_cash`, `total_cash_in`, `total_cash_out`, `expected_cash`, `actual_cash`, `variance`, `variance_note`, `reconciliation_result` (`'pending' \| 'balanced' \| 'shortage' \| 'overage'`), `owner_review_status` (`'not_reviewed' \| 'reviewed' \| 'resolved'`), `reviewed_by_user_id`, `reviewed_at`, `owner_review_note`, `created_at`, `updated_at` |
| **4. Primary Key** | `id` (UUID) |
| **5. Foreign Key** | `business_id -> businesses.id`, `(outlet_id, business_id) -> outlets(id, business_id)`, `(cashier_user_id, business_id) -> users(id, business_id)`, `schedule_id -> shift_schedules.id`, `(cash_drawer_account_id, business_id) -> operational_accounts(id, business_id)`, `(reviewed_by_user_id, business_id) -> users(id, business_id)` |
| **6. Relasi** | `N:1` ke `outlets`, `users` (Kasir), `operational_accounts` (Laci); `1:N` ke `transactions` |
| **7. Mandatory vs Optional** | **Mandatory:** `id`, `business_id`, `outlet_id`, `cashier_user_id`, `cash_drawer_account_id`, `shift_label`, `status`, `opened_at`, `opening_cash`, `total_cash_in`, `total_cash_out`, `expected_cash`, `reconciliation_result`, `owner_review_status`, `created_at`, `updated_at`. **Optional:** `schedule_id`, `scheduled_end_at`, `closed_at`, `actual_cash`, `variance`, `variance_note`, `reviewed_by_user_id`, `reviewed_at`, `owner_review_note`. |
| **8. Unique Constraints** | `UQ(id, business_id)`, **Partial `UQ(cashier_user_id) WHERE status IN ('open', 'overdue')`** *(1 Kasir hanya boleh punya 1 shift aktif terbuka pada satu waktu)*. |
| **9. Check Constraints** | `CHECK (status IN ('open', 'closed', 'overdue'))`; `CHECK (opening_cash >= 0)`; `CHECK (status <> 'closed' OR (closed_at IS NOT NULL AND actual_cash IS NOT NULL AND variance IS NOT NULL))`; `CHECK (status <> 'closed' OR variance = 0 OR (variance_note IS NOT NULL AND length(trim(variance_note)) > 0))` *(menjamin aturan `BR-020`: jika ada selisih, keterangan wajib diisi, penutupan tetap selesai tanpa approval Owner!)*. |
| **10. Index Requirements** | Index `(business_id, outlet_id, status, opened_at DESC)`, `(cashier_user_id, opened_at DESC)` |
| **11. Tenant Isolation & RBAC** | `CASHIER` dapat membuka & menutup shift miliknya sendiri (`FR-SHIFT-001`, `FR-SHIFT-004`) tanpa menunggu `OWNER`; `OWNER` melihat seluruh laporan shift dan mengisi `owner_review_status`/`owner_review_note` pasca-penutupan (`FR-SHIFT-009`). |
| **12. Audit Requirements** | Pembukaan shift, penutupan shift, catatan selisih, dan tinjauan Owner tercatat ke `audit_logs`. |
| **13. Data Lifecycle** | Histori shift tertutup bersifat permanen (*immutable* pada angka kasir); tidak boleh dihapus. |

#### Entitas 16 & 17: `shift_schedules` dan `shift_change_requests`
| Aspek Desain | `shift_schedules` | `shift_change_requests` |
| :--- | :--- | :--- |
| **2. Tujuan** | Menyimpan penjadwalan shift kerja karyawan per tanggal oleh Owner (`FR-EMP-002`). | Menyimpan pengajuan izin/tukar shift oleh Kasir dan keputusan Owner (mendukung fitur Tab 4 prototipe `CashierManagementView`). |
| **3. Field / Atribut** | `id`, `business_id`, `outlet_id`, `employee_id`, `schedule_date`, `shift_template_name`, `start_time`, `end_time`, `schedule_type` (`'regular' \| 'off' \| 'leave' \| 'holiday'`), `notes`, `status` (`'scheduled' \| 'cancelled'`), `created_by_user_id`, `created_at`, `updated_at` | `id`, `business_id`, `outlet_id`, `employee_id`, `target_schedule_id`, `request_type` (`'izin' \| 'pergantian_shift'`), `target_date`, `target_shift_label`, `reason`, `substitute_employee_id`, `status` (`'pending' \| 'approved' \| 'rejected'`), `reviewed_by_user_id`, `reviewed_at`, `owner_notes`, `created_at`, `updated_at` |
| **4–5. PK & FK** | PK `id`; FK ke `businesses`, `outlets`, `employees`, `users` | PK `id`; FK ke `businesses`, `outlets`, `employees` (pemohon & pengganti), `shift_schedules`, `users` (peninjau) |
| **8–9. Unique & Check** | `CHECK (end_time > start_time)` *(atau dukungan shift lintas tengah malam lewat flag/timestamp penuh)*; `CHECK (schedule_type IN ('regular','off','leave','holiday'))` | `CHECK (request_type IN ('izin', 'pergantian_shift'))`; `CHECK (status IN ('pending', 'approved', 'rejected'))` |
| **10–13. Index, Isolasi, Audit, Lifecycle** | Index `(business_id, outlet_id, schedule_date)`, `(employee_id, schedule_date)`. Kasir hanya membaca jadwal miliknya (`FR-EMP-003`). Perubahan jadwal dicatat di `audit_logs` (`FR-EMP-005`); soft-cancel (`status = 'cancelled'`). | Index `(business_id, status, created_at DESC)`, `(employee_id)`. Kasir hanya membuat & melihat pengajuannya; Owner menyetujui/menolak dan tercatat di `audit_logs`. |

---

### 7.6 Domain F: Financial Accounting & General Ledger

#### Entitas 18: `chart_of_accounts`
| Aspek Desain | Spesifikasi |
| :--- | :--- |
| **1. Nama Entitas** | `chart_of_accounts` |
| **2. Tujuan & Tanggung Jawab** | Bagan akun akuntansi standar per bisnis sebagai landasan pembukuan *double-entry* (memisahkan akun Aset Dana Operasional, Piutang, Utang/Kewajiban, Ekuitas/Modal Awal, Pendapatan Fee Agen, Pendapatan Lainnya, dan Beban Operasional). |
| **3. Field / Atribut** | `id`, `business_id`, `code` *(mis. `'1101'`, `'1201'`, `'4101'`)*, `name`, `account_type` (`'asset' \| 'liability' \| 'equity' \| 'revenue' \| 'expense'`), `normal_balance` (`'debit' \| 'credit'`), `is_system_account`, `is_active`, `created_at`, `updated_at` |
| **4. Primary Key** | `id` (UUID) |
| **5. Foreign Key** | `business_id -> businesses.id` |
| **6. Relasi** | `N:1` ke `businesses`; `1:0..1` ke `operational_accounts`; `1:N` ke `ledger_entries` |
| **7. Mandatory vs Optional** | Semua mandatory kecuali jika ada deskripsi tambahan. |
| **8. Unique Constraints** | `UQ(business_id, code)`, `UQ(id, business_id)` |
| **9. Check Constraints** | `CHECK (account_type IN ('asset', 'liability', 'equity', 'revenue', 'expense'))`; `CHECK (normal_balance IN ('debit', 'credit'))` |
| **10. Index Requirements** | Index `(business_id, account_type, is_active)` |
| **11. Tenant Isolation** | Dikelola oleh sistem/Owner per `business_id`; Kasir tidak memiliki akses langsung ke COA (`BR-024`). |
| **12–13. Audit & Lifecycle** | Perubahan nama/status tercatat di `audit_logs`; tidak dapat dihapus bila sudah dirujuk `ledger_entries`. |

#### Entitas 19: `journal_entries`
| Aspek Desain | Spesifikasi |
| :--- | :--- |
| **1. Nama Entitas** | `journal_entries` |
| **2. Tujuan & Tanggung Jawab** | Header dokumen pembukuan double-entry yang mengikat sekelompok `ledger_entries` agar setiap aktivitas finansial resmi tercatat atomik dan seimbang (`Total Debit = Total Credit`, `NFR-DATA-01`). |
| **3. Field / Atribut** | `id`, `business_id`, `outlet_id`, `journal_number`, `entry_date`, `source_type` (`'transaction' \| 'transaction_reversal' \| 'internal_transfer' \| 'operational_income' \| 'operational_expense' \| 'debt_creation' \| 'debt_settlement' \| 'receivable_creation' \| 'receivable_settlement' \| 'reconciliation_adjustment' \| 'opening_balance'`), `source_id`, `reverses_journal_id`, `description`, `total_debit`, `total_credit`, `status` (`'posted' \| 'reversed'`), `posted_by_user_id`, `posted_at`, `created_at` |
| **4. Primary Key** | `id` (UUID) |
| **5. Foreign Key** | `business_id -> businesses.id`, `(outlet_id, business_id) -> outlets(id, business_id)`, `reverses_journal_id -> journal_entries.id`, `(posted_by_user_id, business_id) -> users(id, business_id)` |
| **6. Relasi** | `1:N` ke `ledger_entries`; terhubung ke sumbernya (`transactions`, `account_transfers`, `operational_cash_flows`, `debt_receivable_settlements`, dll.) |
| **7. Mandatory vs Optional** | **Mandatory:** `id`, `business_id`, `journal_number`, `entry_date`, `source_type`, `source_id`, `description`, `total_debit`, `total_credit`, `status`, `posted_by_user_id`, `posted_at`, `created_at`. **Optional:** `outlet_id`, `reverses_journal_id`. |
| **8. Unique Constraints** | `UQ(id, business_id)`, `UQ(business_id, journal_number)` |
| **9. Check Constraints** | **`CHECK (total_debit = total_credit)`**, `CHECK (total_debit > 0)`, `CHECK (status IN ('posted', 'reversed'))` |
| **10. Index Requirements** | Index `(business_id, entry_date DESC)`, `(business_id, source_type, source_id)` |
| **11. Tenant Isolation** | Hanya dapat dilihat oleh `OWNER` (`BR-024`); dibuat oleh layanan backend (`BR-014`). |
| **12–13. Audit & Lifecycle** | **Strictly Immutable / Append-only.** Tidak boleh ada `UPDATE` nominal maupun `DELETE`. Pembalikan wajib membuat `journal_entries` baru dengan `reverses_journal_id`. |

#### Entitas 20: `ledger_entries`
| Aspek Desain | Spesifikasi |
| :--- | :--- |
| **1. Nama Entitas** | `ledger_entries` |
| **2. Tujuan & Tanggung Jawab** | Menyimpan setiap baris mutasi debit atau kredit pada `chart_of_accounts` dan (jika relevan) `operational_accounts`, termasuk `running_balance_after` sebagai riwayat mutasi buku besar yang tidak dapat dipisahkan dari saldonya (`FR-FIN-007`). |
| **3. Field / Atribut** | `id`, `business_id`, `journal_entry_id`, `coa_account_id`, `operational_account_id` *(nullable untuk akun non-kas seperti pendapatan/beban/utang)*, `entry_side` (`'debit' \| 'credit'`), `amount`, `running_balance_after` *(nullable jika tidak melacak running balance non-dana; wajib jika `operational_account_id IS NOT NULL`)*, `description`, `occurred_at`, `created_at` |
| **4. Primary Key** | `id` (UUID) |
| **5. Foreign Key** | `(journal_entry_id, business_id) -> journal_entries(id, business_id)`, `(coa_account_id, business_id) -> chart_of_accounts(id, business_id)`, `(operational_account_id, business_id) -> operational_accounts(id, business_id)` |
| **6. Relasi** | `N:1` ke `journal_entries`, `chart_of_accounts`, `operational_accounts` |
| **7. Mandatory vs Optional** | **Mandatory:** `id`, `business_id`, `journal_entry_id`, `coa_account_id`, `entry_side`, `amount`, `occurred_at`, `created_at`. **Optional:** `operational_account_id`, `running_balance_after`, `description`. |
| **8. Unique Constraints** | PK `id` |
| **9. Check Constraints** | `CHECK (entry_side IN ('debit', 'credit'))`; `CHECK (amount > 0)`; `CHECK (operational_account_id IS NULL OR running_balance_after IS NOT NULL)` |
| **10. Index Requirements** | Index `(operational_account_id, occurred_at DESC)` *(untuk halaman Mutasi Akun)*, `(coa_account_id, occurred_at DESC)`, `(journal_entry_id)` |
| **11. Tenant Isolation & RBAC** | `OWNER` melihat mutasi seluruh akun; `CASHIER` hanya boleh melihat ringkasan/mutasi terkait `cash_drawer` shift-nya sendiri bila diizinkan (`OD-008`), dan dilarang mengakses buku besar `bank_account`, `safe_vault`, atau `digital_account`. |
| **12–13. Audit & Lifecycle** | **Strictly Immutable / Append-only** (penegakan di aplikasi & hak akses DB); sumber tunggal laporan mutasi & saldo historis. |

#### Entitas 21: `operational_cash_flows`
| Aspek Desain | Spesifikasi |
| :--- | :--- |
| **1. Nama Entitas** | `operational_cash_flows` |
| **2. Tujuan & Tanggung Jawab** | Mencatat pemasukan non-transaksi (mis. modal disetor/pendapatan lain) dan pengeluaran operasional (mis. beli kertas struk, listrik, gaji, biaya admin) oleh Owner (`FR-FIN-008`) beserta tautan akun dana dan jurnalnya. *(Untuk pengajuan pengeluaran/modal oleh Kasir dari prototipe, lihat Open Decision `OD-013`).* |
| **3. Field / Atribut** | `id`, `business_id`, `outlet_id`, `flow_type` (`'income' \| 'expense'`), `category_name`, `operational_account_id`, `counterpart_coa_id`, `amount`, `description`, `receipt_attachment_url`, `occurred_at`, `status` (`'posted' \| 'reversed'`), `journal_entry_id`, `idempotency_key`, `created_by_user_id`, `created_at` |
| **4. Primary Key** | `id` (UUID) |
| **5. Foreign Key** | `business_id -> businesses.id`, `(outlet_id, business_id) -> outlets(id, business_id)`, `(operational_account_id, business_id) -> operational_accounts(id, business_id)`, `(counterpart_coa_id, business_id) -> chart_of_accounts(id, business_id)`, `(journal_entry_id, business_id) -> journal_entries(id, business_id)`, `(created_by_user_id, business_id) -> users(id, business_id)` |
| **6–13. Lainnya** | Mandatory semua kecuali `receipt_attachment_url`; `UQ(business_id, idempotency_key)`; `CHECK (amount > 0 AND flow_type IN ('income', 'expense'))`; Index `(business_id, flow_type, occurred_at DESC)`; akses hanya `OWNER`; immutable pasca-posting. |

---

### 7.7 Domain G: Debt & Receivables

#### Entitas 22: `debts_receivables`
| Aspek Desain | Spesifikasi |
| :--- | :--- |
| **1. Nama Entitas** | `debts_receivables` |
| **2. Tujuan & Tanggung Jawab** | Mencatat kewajiban (`debt`) dan hak tagih (`receivable`) bisnis secara terpisah dari kas tersedia (`FR-DAR-001..008`, `BR-015`). Mempertahankan nilai awal (`original_amount`) secara utuh sementara sisa (`outstanding_amount`) berkurang seiring pelunasan bertahap. |
| **3. Field / Atribut** | `id`, `business_id`, `outlet_id`, `record_number`, `record_type` (`'debt' \| 'receivable'`), `category` *(pending `OD-007`)*, `counterparty_name`, `counterparty_contact`, `original_amount`, `outstanding_amount`, `recorded_date`, `due_date`, `status` (`'unpaid' \| 'partial' \| 'paid' \| 'overdue'`), `notes`, `initial_journal_entry_id` *(nullable tergantung apakah pencatatan awal memengaruhi kas/COA saat dibuat)*, `created_by_user_id`, `created_at`, `updated_at` |
| **4. Primary Key** | `id` (UUID) |
| **5. Foreign Key** | `business_id -> businesses.id`, `(outlet_id, business_id) -> outlets(id, business_id)`, `(initial_journal_entry_id, business_id) -> journal_entries(id, business_id)`, `(created_by_user_id, business_id) -> users(id, business_id)` |
| **6. Relasi** | `N:1` ke `businesses`, `outlets`; `1:N` ke `debt_receivable_settlements` |
| **7. Mandatory vs Optional** | **Mandatory:** `id`, `business_id`, `record_number`, `record_type`, `counterparty_name`, `original_amount`, `outstanding_amount`, `recorded_date`, `status`, `created_by_user_id`, `created_at`, `updated_at`. **Optional:** `outlet_id`, `category`, `counterparty_contact`, `due_date`, `notes`, `initial_journal_entry_id`. |
| **8. Unique Constraints** | `UQ(id, business_id)`, `UQ(business_id, record_number)` |
| **9. Check Constraints** | `CHECK (record_type IN ('debt', 'receivable'))`; `CHECK (original_amount > 0)`; `CHECK (outstanding_amount >= 0 AND outstanding_amount <= original_amount)`; `CHECK (status IN ('unpaid', 'partial', 'paid', 'overdue'))`; `CHECK (status <> 'paid' OR outstanding_amount = 0)` |
| **10. Index Requirements** | Index `(business_id, record_type, status, due_date)` |
| **11. Tenant Isolation & RBAC** | **Strictly `OWNER` only (`BR-024`)**. Kasir dilarang keras membaca atau mengubah utang-piutang. |
| **12–13. Audit & Lifecycle** | Pembuatan, perubahan jatuh tempo, dan setiap penyelesaian dicatat di `audit_logs`; tidak boleh dihapus bila sudah memiliki settlement atau jurnal. |

#### Entitas 23: `debt_receivable_settlements`
| Aspek Desain | Spesifikasi |
| :--- | :--- |
| **1. Nama Entitas** | `debt_receivable_settlements` |
| **2. Tujuan & Tanggung Jawab** | Menyimpan riwayat pembayaran utang atau penerimaan piutang baik bertahap (*partial*) maupun penuh (`FR-DAR-003..009`, `BR-016..017`), terhubung ke akun dana yang bertambah/berkurang dan jurnal akuntansi. |
| **3. Field / Atribut** | `id`, `business_id`, `debt_receivable_id`, `operational_account_id`, `settlement_amount`, `outstanding_after`, `settlement_date`, `reference_note`, `journal_entry_id`, `idempotency_key`, `created_by_user_id`, `created_at` |
| **4. Primary Key** | `id` (UUID) |
| **5. Foreign Key** | `(debt_receivable_id, business_id) -> debts_receivables(id, business_id)`, `(operational_account_id, business_id) -> operational_accounts(id, business_id)`, `(journal_entry_id, business_id) -> journal_entries(id, business_id)`, `(created_by_user_id, business_id) -> users(id, business_id)` |
| **6. Relasi** | `N:1` ke `debts_receivables`, `operational_accounts`; `1:1` ke `journal_entries` |
| **7–13. Lainnya** | **Mandatory** semua kecuali `reference_note`. `UQ(business_id, idempotency_key)`. `CHECK (settlement_amount > 0 AND outstanding_after >= 0)`. Index `(debt_receivable_id, settlement_date DESC)`. Hanya `OWNER`; strictly immutable/append-only setelah posted. |

---

### 7.8 Domain H: Reconciliation

#### Entitas 24: `reconciliation_sessions`
| Aspek Desain | Spesifikasi |
| :--- | :--- |
| **1. Nama Entitas** | `reconciliation_sessions` |
| **2. Tujuan & Tanggung Jawab** | Menyimpan sesi pemeriksaan keseluruhan dana atau sebagian akun yang dimulai secara fleksibel kapan saja oleh Owner tanpa jadwal wajib (`FR-REC-001..009`, `BR-021..022`). Berbeda secara tegas dari penutupan shift Kasir (`PRD Bab 9.8`). |
| **3. Field / Atribut** | `id`, `business_id`, `outlet_id`, `session_code`, `initiated_by_user_id`, `scope_type` (`'all_accounts' \| 'selected_accounts'`), `period_reference_note`, `started_at`, `completed_at`, `status` (`'in_progress' \| 'completed'`), `total_expected_balance`, `total_actual_balance`, `total_variance`, `summary_notes`, `created_at`, `updated_at` |
| **4. Primary Key** | `id` (UUID) |
| **5. Foreign Key** | `business_id -> businesses.id`, `(outlet_id, business_id) -> outlets(id, business_id)`, `(initiated_by_user_id, business_id) -> users(id, business_id)` |
| **6. Relasi** | `N:1` ke `businesses`, `users` (Owner); `1:N` ke `reconciliation_items` |
| **7–13. Lainnya** | Mandatory: `id`, `business_id`, `session_code`, `initiated_by_user_id`, `scope_type`, `started_at`, `status`, `created_at`, `updated_at`. `UQ(business_id, session_code)`, `UQ(id, business_id)`. `CHECK (scope_type IN ('all_accounts', 'selected_accounts') AND status IN ('in_progress', 'completed'))`. Index `(business_id, started_at DESC)`. **Hanya `OWNER`**. Menyelesaikan sesi **TIDAK** memodifikasi `operational_accounts.current_balance` (`FR-REC-007`). Histori sesi permanen. |

#### Entitas 25: `reconciliation_items`
| Aspek Desain | Spesifikasi |
| :--- | :--- |
| **1. Nama Entitas** | `reconciliation_items` |
| **2. Tujuan & Tanggung Jawab** | Menyimpan snapshot saldo buku saat sesi dimulai (`expected_balance`), saldo hasil hitung fisik/cek rekening (`actual_balance`), selisih, keterangan selisih, status tindak lanjut, dan tautan opsional ke jurnal penyesuaian terpisah (`FR-REC-008`, `BR-022`). |
| **3. Field / Atribut** | `id`, `business_id`, `reconciliation_session_id`, `operational_account_id`, `expected_balance`, `actual_balance`, `variance`, `variance_note`, `follow_up_status` (`'matched' \| 'pending_action' \| 'adjusted' \| 'explained'`), `adjustment_journal_entry_id`, `adjusted_by_user_id`, `adjusted_at`, `created_at`, `updated_at` |
| **4. Primary Key** | `id` (UUID) |
| **5. Foreign Key** | `(reconciliation_session_id, business_id) -> reconciliation_sessions(id, business_id)`, `(operational_account_id, business_id) -> operational_accounts(id, business_id)`, `(adjustment_journal_entry_id, business_id) -> journal_entries(id, business_id)`, `(adjusted_by_user_id, business_id) -> users(id, business_id)` |
| **6–13. Lainnya** | Mandatory: `id`, `business_id`, `reconciliation_session_id`, `operational_account_id`, `expected_balance`, `follow_up_status`. `UQ(reconciliation_session_id, operational_account_id)`. `CHECK (actual_balance IS NULL OR variance = actual_balance - expected_balance)` & wajib `variance_note` bila `variance <> 0` saat item diselesaikan (`FR-REC-006`). Index `(reconciliation_session_id)`, `(operational_account_id)`. Penyesuaian saldo hanya boleh memicu posting ke `adjustment_journal_entry_id` secara eksplisit & terpisah (`FR-REC-008`). |

---

### 7.9 Domain I: Audit Log, Notifications & Priority Config

#### Entitas 26: `notifications`
| Aspek Desain | Spesifikasi |
| :--- | :--- |
| **1. Nama Entitas** | `notifications` |
| **2. Tujuan & Tanggung Jawab** | Menyimpan riwayat notifikasi persisten per penerima (`FR-NOT-001..007`) sehingga notifikasi tetap tersedia meskipun pengiriman push FCM gagal (`NFR-REL-01`, `AC-017`). |
| **3. Field / Atribut** | `id`, `business_id`, `recipient_user_id`, `category` (`'shift_closed' \| 'shift_variance' \| 'correction_request' \| 'correction_decision' \| 'special_fee' \| 'debt_due' \| 'low_cash' \| 'system'`), `title`, `body`, `lockscreen_safe_summary` *(tanpa PII/nomor rekening penuh sesuai `FR-NOT-007`)*, `reference_entity_type`, `reference_entity_id`, `deep_link_route`, `is_read`, `read_at`, `fcm_delivery_status` (`'pending' \| 'sent' \| 'failed' \| 'skipped'`), `fcm_sent_at`, `fcm_error_message`, `created_at` |
| **4–13. PK, FK & Lainnya** | PK `id`; FK `(recipient_user_id, business_id) -> users(id, business_id)`. Mandatory: `id`, `business_id`, `recipient_user_id`, `category`, `title`, `body`, `lockscreen_safe_summary`, `is_read`, `fcm_delivery_status`, `created_at`. Index `(recipient_user_id, is_read, created_at DESC)`. Pengguna hanya dapat membaca & mengubah status `is_read` notifikasi miliknya sendiri. |

#### Entitas 27: `audit_logs`
| Aspek Desain | Spesifikasi |
| :--- | :--- |
| **1. Nama Entitas** | `audit_logs` |
| **2. Tujuan & Tanggung Jawab** | Menyediakan jejak audit (*audit trail*) tidak terbantahkan untuk aktivitas keamanan dan operasional kritis: login/logout, ganti password + MFA, transaksi, fee khusus, buka/tutup shift, mutasi kas, koreksi, persetujuan Owner, penyesuaian rekonsiliasi, dan perubahan data karyawan (`FR-AUTH-007`, `NFR-AUD-01`). |
| **3. Field / Atribut** | `id`, `business_id`, `outlet_id` *(nullable)*, `actor_user_id` *(nullable untuk event sistem / failed login anonim)*, `actor_role`, `action`, `entity_type`, `entity_id`, `result` (`'success' \| 'denied' \| 'failure'`), `before_data` *(JSONB disanitasi — tanpa password/token)*, `after_data` *(JSONB disanitasi)*, `metadata` *(JSONB: IP, device_id, user_agent, request_id, reason)*, `created_at` *(UTC)* |
| **4. Primary Key** | `id` (UUID atau `BIGINT GENERATED ALWAYS AS IDENTITY`) |
| **5. Foreign Key** | `business_id -> businesses.id` *(dipertahankan walaupun user/outlet dinonaktifkan)* |
| **6–10. Relasi & Index** | Index `(business_id, created_at DESC)`, `(business_id, entity_type, entity_id, created_at DESC)`, `(actor_user_id, created_at DESC)`, `(action, created_at DESC)` |
| **11. Tenant Isolation** | Hanya dapat ditinjau oleh `OWNER` sesuai `business_id` (mendukung menu *Riwayat Aktivitas* di `AdaptiveNavigationRail.tsx`). |
| **12–13. Audit & Lifecycle** | **Strictly Append-Only:** Dilarang keras `UPDATE` atau `DELETE` dari role aplikasi NestJS (rekomendasi: cabut hak `UPDATE`/`DELETE` pada tabel `audit_logs` untuk user database aplikasi bila memungkinkan). |

#### Entitas 28: `priority_rule_settings` *(Entitas Konfigurasi Pendukung)*
| Aspek Desain | Spesifikasi |
| :--- | :--- |
| **1. Nama Entitas** | `priority_rule_settings` |
| **2. Tujuan & Tanggung Jawab** | Menyimpan parameter ambang batas operasional (seperti `min_cash_drawer_threshold`, `cash_variance_alert_threshold`, `large_amount_threshold`, `sla_threshold_minutes`) yang pada prototipe masih berupa konstanta di `src/utils/priorityRules.ts` (`DEFAULT_PRIORITY_SETTINGS`), agar Owner dapat mengonfigurasinya di halaman *Pengaturan* serta dapat dipakai konsisten oleh Web & Flutter. |
| **3–13. Spesifikasi** | PK `id`, FK `business_id` (`UQ(business_id)` — 1 konfigurasi per bisnis), field nominal ambang batas (`BIGINT`/`NUMERIC`, `>= 0`), SLA JSON/kolom integer, `updated_by_user_id`, `updated_at`. Hanya dapat diubah oleh `OWNER`; setiap perubahan dicatat ke `audit_logs`. |

---

## 8. Entity Relationship Requirements

### 8.1 Aturan Kardinalitas & Composite Foreign Keys (Isolasi Lintas Tenant)
Untuk mencegah bug lintas bisnis ketika ekspansi SaaS (*cross-tenant reference bug*, misalnya transaksi Bisnis A tidak sengaja menautkan akun bank Bisnis B), seluruh entitas relasional inti menerapkan **Composite Foreign Keys `(target_id, business_id)`** di PostgreSQL.

| Relasi | Kardinalitas | Aturan Bisnis & Integritas |
| :--- | :--- | :--- |
| `businesses` → `outlets`, `users`, `operational_accounts`, `service_types`, `chart_of_accounts` | `1 : N` | Setiap resource operasional wajib berada di bawah 1 `business_id`. |
| `users` ↔ `employees` | `1 : 0..1` | Owner cukup memiliki `users`; setiap Kasir memiliki 1 akun `users` (`role = 'CASHIER'`) dan 1 profil `employees`. |
| `users` → `user_sessions` | `1 : N` (maks `1` aktif) | Partial unique index menjamin hanya ada 1 sesi berstatus `is_active = true` per `user_id` pada satu waktu. |
| `outlets` & `users` (Kasir) → `shifts` | `1 : N` | Hanya akun `CASHIER` yang membuka shift; 1 Kasir hanya dapat memiliki 1 shift `open/overdue` aktif. |
| `shifts` → `transactions` | `1 : N` | Setiap transaksi Kasir **wajib** terhubung ke `shift_id` berstatus `open` dan `cashier_user_id` pemilik shift tersebut (`FR-SHIFT-003`). |
| `transactions` → `transaction_details` | `1 : 0..1` | Detail tambahan pelanggan/rekening tujuan/audit per transaksi. |
| `transactions` → `transaction_correction_requests` | `1 : N` | Satu transaksi dapat memiliki riwayat pengajuan koreksi, tetapi maks `1` berstatus `pending`. |
| `transactions` / `account_transfers` / `debt_receivable_settlements` / `operational_cash_flows` → `journal_entries` | `1 : 0..1` | Hanya entri berstatus `posted` yang wajib memiliki `journal_entry_id`. |
| `journal_entries` → `ledger_entries` | `1 : N` (minimal 2 baris) | Minimal 1 baris debit dan 1 baris kredit; `SUM(debit) = SUM(credit)`. |
| `operational_accounts` → `ledger_entries` | `1 : N` | Semua perubahan `current_balance` akun operasional berasal dari baris `ledger_entries`. |
| `debts_receivables` → `debt_receivable_settlements` | `1 : N` | Pelunasan bertahap menambah baris settlement dan mengurangi `outstanding_amount` hingga `0`. |
| `reconciliation_sessions` → `reconciliation_items` | `1 : N` | Satu sesi memuat snapshot 1..N `operational_accounts` yang diperiksa. |

### 8.2 Conceptual ERD (Mermaid)
> **Peringatan Penting:** Diagram di bawah adalah **Conceptual ERD** untuk memvalidasi hubungan domain sebelum Task 04.2, **bukan Prisma schema final**.

```mermaid
erDiagram
    BUSINESSES ||--o{ OUTLETS : "memiliki"
    BUSINESSES ||--o{ USERS : "memiliki"
    BUSINESSES ||--o{ OPERATIONAL_ACCOUNTS : "mengelola"
    BUSINESSES ||--o{ SERVICE_TYPES : "mengonfigurasi"
    BUSINESSES ||--o{ CHART_OF_ACCOUNTS : "memiliki"
    BUSINESSES ||--o{ DEBTS_RECEIVABLES : "mencatat"
    BUSINESSES ||--o{ AUDIT_LOGS : "merekam"

    USERS ||--o| EMPLOYEES : "terhubung_profil"
    OUTLETS ||--o{ EMPLOYEES : "menempatkan"
    USERS ||--o{ USER_SESSIONS : "memiliki_maks_1_aktif"
    USER_SESSIONS ||--o{ FCM_DEVICE_TOKENS : "mendaftarkan"
    USERS ||--o{ OWNER_MFA_CHALLENGES : "verifikasi_ganti_sandi"
    USERS ||--o{ NOTIFICATIONS : "menerima"

    EMPLOYEES ||--o{ SHIFT_SCHEDULES : "dijadwalkan"
    EMPLOYEES ||--o{ SHIFT_CHANGE_REQUESTS : "mengajukan"

    OUTLETS ||--o{ SHIFTS : "menyelenggarakan"
    USERS ||--o{ SHIFTS : "membuka_dan_menutup"
    OPERATIONAL_ACCOUNTS ||--o{ SHIFTS : "laci_kasir_shift"

    SHIFTS ||--o{ TRANSACTIONS : "mengikat"
    SERVICE_TYPES ||--o{ SERVICE_FEE_HISTORIES : "riwayat_tarif"
    SERVICE_TYPES ||--o{ TRANSACTIONS : "jenis_layanan"
    OPERATIONAL_ACCOUNTS ||--o{ TRANSACTIONS : "penerima_fee_transfer"
    TRANSACTIONS ||--o| TRANSACTION_DETAILS : "rincian"
    TRANSACTIONS ||--o{ TRANSACTION_CORRECTION_REQUESTS : "diajukan_koreksi"

    CHART_OF_ACCOUNTS ||--o| OPERATIONAL_ACCOUNTS : "memetakan_akun"
    JOURNAL_ENTRIES ||--o{ LEDGER_ENTRIES : "terdiri_dari"
    CHART_OF_ACCOUNTS ||--o{ LEDGER_ENTRIES : "dibukukan_ke"
    OPERATIONAL_ACCOUNTS ||--o{ LEDGER_ENTRIES : "memutasi_saldo"

    TRANSACTIONS ||--o| JOURNAL_ENTRIES : "posting_jurnal"
    ACCOUNT_TRANSFERS ||--|| JOURNAL_ENTRIES : "posting_transfer"
    OPERATIONAL_CASH_FLOWS ||--|| JOURNAL_ENTRIES : "posting_kas"
    DEBTS_RECEIVABLES ||--o{ DEBT_RECEIVABLE_SETTLEMENTS : "dilunasi_via"
    DEBT_RECEIVABLE_SETTLEMENTS ||--|| JOURNAL_ENTRIES : "posting_pelunasan"
    OPERATIONAL_ACCOUNTS ||--o{ DEBT_RECEIVABLE_SETTLEMENTS : "akun_dana_pelunasan"

    RECONCILIATION_SESSIONS ||--o{ RECONCILIATION_ITEMS : "memeriksa"
    OPERATIONAL_ACCOUNTS ||--o{ RECONCILIATION_ITEMS : "diperiksa_saldonya"
    JOURNAL_ENTRIES ||--o{ RECONCILIATION_ITEMS : "penyesuaian_terpisah"
```

---

## 9. Financial Data Integrity Requirements

1. **Prinsip Double-Entry Accounting (`Total Debit = Total Credit`):**
   - Setiap dokumen pembukuan resmi (`journal_entries`) harus seimbang secara matematis (`total_debit = total_credit`, dan `SUM(debit lines) = SUM(credit lines)`).
   - Validasi dilakukan pada level aplikasi (service NestJS) **dan** melalui database constraint / trigger verifikasi saat commit transaksi.
2. **Atomicity & Concurrency Control:**
   - Transaksi posting, transfer internal, pelunasan utang-piutang, pengeluaran/pemasukan operasional, dan persetujuan koreksi/reversal **wajib** berjalan dalam satu database transaction (`prisma.$transaction`) dengan:
     - Lock berurutan (*deterministic ordering by account ID* untuk mencegah deadlock) menggunakan `SELECT ... FOR UPDATE` atau `version` check (*optimistic locking*) pada baris `operational_accounts` dan `shifts`.
     - Pembaruan `operational_accounts.current_balance`, penambahan `ledger_entries` (termasuk `running_balance_after`), pembuatan `journal_entries`, serta pembaruan `shifts.total_cash_in` / `total_cash_out` / `expected_cash` dilakukan serentak atau rollback penuh jika salah satu gagal.
3. **Pemisahan Pokok vs Fee & Satu Metode Penerimaan Fee (`BR-007`, `BR-008`, `Bab 8.1`):**
   - `transactions` memisahkan kolom `principal_amount`, `standard_fee`, dan `actual_fee`. Nominal pokok **tidak boleh** langsung diperlakukan sebagai pendapatan agen.
   - `fee_payment_method` hanya menerima nilai tunggal `'cash'` atau `'transfer'`; jika `'transfer'`, kolom `fee_recipient_account_id` wajib terisi dan berasal dari `operational_accounts` milik bisnis yang sama.
4. **Status Transaksi & Posting Resmi (`BR-009`, `Bab 8.2`):**
   - Hanya transaksi berstatus `'posted'` yang memicu pembuatan `journal_entry_id` dan perubahan saldo resmi `operational_accounts` / `shifts`.
   - Status `'draft'`, `'pending'`, dan `'rejected'` **dilarang** memengaruhi saldo buku maupun pendapatan fee resmi.
   - Status `'reversed'` hanya berlaku sebagai penanda historis bahwa transaksi `posted` telah dibalik oleh jurnal pembalik (`transaction_reversal`), bukan dihapus.
5. **Larangan Penghapusan Permanen & Ketentuan Rekonsiliasi (`FR-TRX-012`, `BR-018`, `FR-REC-007..008`):**
   - Transaksi resmi dan jurnal akuntansi tidak pernah dihapus.
   - Sesi rekonsiliasi hanya mencatat snapshot `expected_balance` dan `actual_balance`. Penyesuaian selisih **wajib** dilakukan sebagai aksi terpisah setelah investigasi Owner yang menghasilkan `journal_entry_id` baru dan entri `audit_logs`.
6. **Ketepatan Numerik Uang:**
   - Dilarang memakai `float`/`real`/`double precision`. Gunakan integer Rupiah (`BIGINT`) atau `NUMERIC(18,2)` untuk mencegah galat pembulatan biner IEEE 754.

---

## 10. Security & Data Isolation Requirements

> **Catatan Sumber:** Karena file `BRILink_POS_Security_Architecture_v0.1.docx` tidak ditemukan di repository, seluruh kontrol keamanan di bawah disusun berdasarkan `PRD v.2.docx` dan ketentuan eksplisit Task 04.1 Bagian 5B; detail implementasi kriptografi dan kebijakan MFA lanjutan ditandai pada Bab 16 (*Open Decisions*).

| Area Keamanan | Kebutuhan Desain Database & Backend |
| :--- | :--- |
| **Pemisahan Peran (No Supervisor)** | Hanya ada 2 nilai role pada tabel `users`: `'OWNER'` dan `'CASHIER'`. Akun `OWNER` ditolak di endpoint pencatatan transaksi kasir (`BR-002`, `FR-AUTH-006`). |
| **Isolasi Data Kasir (`BR-003`, `BR-023`, `BR-024`)** | Query API untuk akun `CASHIER` wajib memfilter `WHERE business_id = :bid AND cashier_user_id = :uid` untuk `transactions` & `shifts`; hanya mengizinkan baca `operational_accounts` bertipe `'cash_drawer'` (shift/milik sendiri) dan `'main_cash'` (`read-only`). Kasir diblokir total dari `'safe_vault'`, `'bank_account'`, `'digital_account'`, `journal_entries`, `ledger_entries`, `debts_receivables`, `reconciliation_sessions`, dan `audit_logs`. |
| **Single Active Device per Akun** | Tabel `user_sessions` menggunakan *partial unique index* pada `(user_id) WHERE is_active = true AND revoked_at IS NULL`. Login dari perangkat baru wajib mencabut (`revoke`) sesi perangkat sebelumnya secara atomik dalam transaksi login. |
| **Inactivity Timeout 8 Jam** | Kolom `user_sessions.last_activity_at` diperbarui berkala (dengan throttling agar tidak membebani I/O pada setiap GET ringan). Setiap request refresh/API memvalidasi `NOW() - last_activity_at <= 8 jam`; jika lewat, sesi otomatis direvoke dengan `revoke_reason = 'idle_timeout'`. |
| **MFA Terbatas (Khusus Ubah Password Owner)** | Tidak ada MFA saat login Owner maupun Kasir. Kasir tidak menggunakan MFA sama sekali (`CHECK` constraint). Owner hanya diverifikasi lewat entitas `owner_mfa_challenges` saat melakukan alur ganti password. |
| **Perlindungan Kredensial & Token** | `password_hash`, `pin_hash` (jika ada), dan `refresh_token_hash` dilarang disimpan plaintext; `audit_logs` harus menyaring field sensitif (`before_data`/`after_data`) agar hash/secret tidak ikut terekam. |
| **Enkripsi / Masking Data Sensitif** | Nomor rekening penuh (`account_number_encrypted`) hanya boleh dibuka atas permintaan eksplisit role `OWNER` yang tercatat di audit; notifikasi Android (`lockscreen_safe_summary`) dilarang memuat nomor rekening atau PII nasabah (`FR-NOT-007`). |
| **Append-Only Audit Trail** | Aplikasi NestJS hanya melakukan `INSERT` ke `audit_logs`. Role koneksi DB aplikasi sebaiknya tidak diberi hak `UPDATE`/`DELETE` pada `audit_logs`, `journal_entries`, dan `ledger_entries`. |

---

## 11. Data Lifecycle & Retention

| Kategori Data | Kebijakan Penghapusan | Mekanisme yang Diizinkan | Catatan Retensi |
| :--- | :--- | :--- | :--- |
| **Data Master & Konfigurasi** (`businesses`, `outlets`, `employees`, `users`, `service_types`, `operational_accounts`, `chart_of_accounts`) | **Dilarang hard delete** bila sudah dirujuk transaksi/shift/audit | *Soft-deactivate* (`is_active = false` / `account_status = 'inactive'`) | Tetap disimpan agar relasi historis transaksi & laporan tetap terbaca |
| **Data Finansial & Transaksional Resmi** (`transactions` posted/reversed, `journal_entries`, `ledger_entries`, `account_transfers`, `operational_cash_flows`, `shifts` closed, `debts_receivables`, `debt_receivable_settlements`, `reconciliation_sessions`) | **Strictly No Delete** (tidak boleh hard delete maupun soft-delete yang menyembunyikan baris dari pembukuan) | Koreksi hanya melalui entri *reversal* / *adjustment* baru yang bertautan | Lama arsip aktif vs cold archive menunggu penutupan `OD-014` |
| **Data Sesi & Keamanan Sementara** (`user_sessions` revoked, `owner_mfa_challenges` consumed/expired, `fcm_device_tokens` invalid) | Boleh dibersihkan secara terjadwal setelah masa tunggu audit keamanan | Scheduled archive / purge hanya untuk tantangan kedaluwarsa (`owner_mfa_challenges`) atau token FCM usang | Log sesi login tetap dipertahankan di `audit_logs` |
| **Jejak Audit (`audit_logs`)** | **Strictly Append-Only** | Tidak ada hapus/ubah dari aplikasi | Kebijakan retensi tahunan menunggu `OD-014` |

---

## 12. Performance Requirements

### 12.1 Profil Beban Awal (`PRD Bab 5.3 & 11.4`)
- **Outlet Aktif:** 1 outlet (*Agen BRILink Cahaya Cell*).
- **Pengguna Bersamaan:** 5–20 user.
- **Volume Transaksi:** 500–2.000 transaksi/hari (±15.000–60.000 transaksi/bulan; ±180.000–730.000 transaksi/tahun).
- **Mutasi Buku Besar:** Sekitar 2–6 baris `ledger_entries` per transaksi tergantung aturan pembukuan (`OD-006`) → estimasi ~1.000–12.000 baris mutasi/hari.

### 12.2 Pola Query Kritis & Rekomendasi Indexing

| Pola Query Kritis | Tabel Target | Rekomendasi Index & Strategi |
| :--- | :--- | :--- |
| **Dashboard KPI & Performa Bisnis** (agregasi harian/rentang tanggal per outlet & layanan) | `transactions`, `ledger_entries` | Composite index `(business_id, outlet_id, status, occurred_at DESC)` dan `(business_id, service_type_id, occurred_at DESC)`. Gunakan query agregasi SQL (`SUM`, `COUNT`) di PostgreSQL tanpa memuat seluruh baris ke memori NestJS. |
| **Daftar Transaksi Owner & "Transaksi Saya" Kasir** (paginasi + filter status, fee khusus, kasir, pencarian ref) | `transactions`, `transaction_details` | Index `(business_id, cashier_user_id, occurred_at DESC)`, `(business_id, is_special_fee, occurred_at DESC)`, serta index `ref_number` (dan `pg_trgm` GIN index **hanya jika** pencarian substring `%ref%` melambat pada skala >100k baris). Wajib *cursor/offset pagination* dari backend. |
| **Pengecekan Shift Aktif & Riwayat Shift** | `shifts` | Partial unique index pada `(cashier_user_id) WHERE status IN ('open', 'overdue')` membuat pengecekan shift aktif di setiap transaksi menjadi O(1)/instan. |
| **Mutasi Akun & Buku Besar** | `ledger_entries` | Index `(operational_account_id, occurred_at DESC)` untuk paginasi riwayat mutasi per rekening/kas. |
| **Antrean Pusat Notifikasi Unread** | `notifications` | Index `(recipient_user_id, is_read, created_at DESC)`. |
| **Validasi Sesi & Idle Timeout 8 Jam** | `user_sessions` | Unique index `refresh_token_hash` dan partial index `(user_id) WHERE is_active = true`. |

> **Kebijakan Anti Premature Optimization:** Pada skala 180k–730k transaksi/tahun, PostgreSQL standar dengan composite indexing yang tepat mampu menangani kueri dalam hitungan milidetik tanpa perlu table partitioning kompleks, read-replica, maupun cache Redis untuk saldo keuangan (saldo keuangan harus selalu dibaca konsisten dari PostgreSQL).

---

## 13. Backup & Recovery Requirements

Sesuai `PRD NFR-BACKUP-01` dan Bab 11.5:
1. **Automated Daily Backup + PITR:** PostgreSQL produksi wajib memiliki pencadangan otomatis harian serta *Write-Ahead Log (WAL) Point-in-Time Recovery (PITR)* untuk mencegah hilangnya catatan ratusan transaksi harian.
2. **Enkripsi & Isolasi Backup:** File backup dienkripsi dan disimpan terpisah dari server aplikasi/database utama; tidak mengandalkan free-tier tanpa backup otomatis untuk data produksi (*PRD Bab 11.5*).
3. **Uji Pemulihan Berkala (*Restore Drill*):** Backup wajib diuji restore ke environment staging secara berkala agar validitas integritas data (termasuk konsistensi `journal_entries`) terverifikasi.
4. **Target RTO & RPO:** Belum ditetapkan secara eksplisit pada PRD (`OD-014` & `OD-015`).

---

## 14. Initial Data & Seed Requirements

Pada deployment awal (*Agen BRILink Cahaya Cell*), script seed wajib menyiapkan secara idempoten:
1. **1 Record `businesses`:** `Agen BRILink Cahaya Cell` (`business_mode = 'single_outlet'`).
2. **1 Record `outlets`:** Outlet utama Cahaya Cell (`is_primary = true`, `is_active = true`).
3. **Akun Pengguna Awal (`users` & `employees`):**
   - Minimal 1 akun `OWNER` aktif (`mfa_enabled = true/false` sesuai konfigurasi MFA ganti password).
   - Akun `CASHIER` operasional terpisah (*ingat `BR-002`: Owner tidak menginput transaksi melalui akun Owner*). Password sementara wajib diganti saat login pertama (`must_change_password = true`) — **dilarang** me-hardcode PIN publik seperti `'123456'` di produksi.
4. **Chart of Accounts & Operational Accounts Awal:**
   - Akun-akun COA dasar (Aset Kas Laci, Aset Kas Induk, Aset Brankas, Aset Bank, Aset Saldo Digital, Piutang, Utang, Modal Pemilik, Pendapatan Fee BRILink, Beban Operasional).
   - `operational_accounts` awal: minimal 1 `cash_drawer` (laci kasir), 1 `main_cash` (kas induk operasional), 1 `safe_vault` (brankas cadangan fisik), serta rekening bank BRI & saldo digital operasional Cahaya Cell.
5. **Master `service_types`:** Daftar layanan BRILink Cahaya Cell beserta `standard_fee_amount` tervalidasi *(menunggu konfirmasi `OD-004` & `OD-005`)*.
6. **`priority_rule_settings`:** Nilai default ambang prioritas (mis. min kas laci Rp 2.000.000, transaksi besar Rp 1.000.000).

---

## 15. Data Validation & Constraints

| Mekanisme | Aturan Kunci yang Ditegakkan di Level PostgreSQL & Service NestJS |
| :--- | :--- |
| **Nominal & Saldo** | Tidak menerima angka negatif untuk `principal_amount` (> 0), `standard_fee` (>= 0), `actual_fee` (>= 0), `amount` mutasi/transfer (> 0), dan `original_amount` utang-piutang (> 0). |
| **Aturan Fee Khusus (`BR-006`)** | Jika `is_special_fee = false`, maka `actual_fee = standard_fee`. Jika `is_special_fee = true`, maka `special_fee_note` wajib terisi non-kosong dan `actual_fee >= 0` (boleh Rp0). |
| **Aturan Metode Fee (`BR-007`, `BR-008`)** | Jika `fee_payment_method = 'cash'`, `fee_recipient_account_id` harus `NULL`. Jika `'transfer'`, `fee_recipient_account_id` wajib `NOT NULL` dan milik bisnis yang sama. |
| **Integritas Shift (`BR-019`, `BR-020`)** | Shift berstatus `'closed'` wajib memiliki `closed_at`, `actual_cash`, `variance = actual_cash - expected_cash`; bila `variance <> 0`, `variance_note` wajib diisi. Penutupan tidak boleh diblokir oleh status review Owner. |
| **Keseimbangan Jurnal (`NFR-DATA-01`)** | `total_debit = total_credit` dan tidak boleh ada jurnal bernilai 0 atau tanpa minimal 2 baris `ledger_entries`. |
| **Idempotensi Write Request** | `transactions`, `account_transfers`, `operational_cash_flows`, dan `debt_receivable_settlements` memiliki unique constraint `(business_id, idempotency_key)` untuk mencegah entri ganda saat retry jaringan kasir. |
| **Isolasi Tenant Lintas Tabel** | Composite FK `(entity_id, business_id)` mencegah pencampuran relasi antara bisnis satu dan bisnis lain di masa depan. |

---

## 16. Open Decisions

Daftar keputusan yang **belum tersedia atau ambigu** di dokumen sumber sehingga **tidak boleh diasumsikan** sebelum Task 04.2:

| ID | Sumber | Deskripsi Keputusan Terbuka | Dampak ke Desain Database |
| :--- | :--- | :--- | :--- |
| **OD-SEC-01** | Absennya `BRILink_POS_Security_Architecture_v0.1.docx` | Dokumen arsitektur keamanan tidak ditemukan di repository. Perlu penetapan resmi: (a) metode MFA Owner saat ganti password (TOTP app vs Email OTP vs SMS), (b) algoritma password hashing (Argon2id vs bcrypt) & kebijakan kompleksitas sandi/PIN Kasir, (c) mekanisme enkripsi kolom PII/no. rekening (`pgcrypto` vs KMS/app-level AES-256-GCM), (d) batas lockout gagal login, dan (e) strategi token Web (`HttpOnly Cookie` vs Bearer). | Menentukan kolom pada `users`, `owner_mfa_challenges`, `user_sessions`, dan tipe enkripsi `account_number_encrypted`. |
| **OD-006** | `PRD Bab 8.1 & 15` | **Pemetaan Debit-Kredit Jurnal per Layanan BRILink Cahaya Cell:** Belum ada tabel mapping resmi bagaimana *Setor Tunai*, *Tarik Tunai*, *Transfer*, *Tagihan*, dan *Fee Tunai vs Fee Transfer* memutasi `cash_drawer` vs `bank_account`/`digital_account` vs pendapatan fee. | Menentukan tabel aturan posting (`service_accounting_rules`) serta wajib tidaknya setiap layanan menautkan `settlement_bank_account_id` (sumber saldo digital transaksi selain akun penerima fee!). |
| **OD-004 & OD-005** | `PRD Bab 15` | Daftar final jenis layanan BRILink Cahaya Cell, field wajib tiap layanan, apakah `standard_fee` bersifat nominal tetap atau berjenjang (*tiered*) sesuai nominal pokok, serta hak manajemen perubahan tarif. | Menentukan struktur kolom `service_types` (`tiered_fee_config`, `required_fields_schema`). |
| **OD-007** | `PRD Bab 15` | Kategori resmi Utang & Piutang (mis. kasbon karyawan, piutang nasabah kurang bayar, utang suplier/agen) serta apakah dibutuhkan fitur bunga/denda atau jadwal angsuran otomatis. | Menentukan enum/lookup `category` dan ada tidaknya tabel `debt_installment_plans`. |
| **OD-013** | `PRD Bab 15` vs Prototipe `OwnerAttentionCenter` | Prototipe memiliki kartu `modal_request` (permintaan tambah kas laci) dan `expense_request` (pengajuan pengeluaran kasir) yang di PRD masih berstatus terbuka (`OD-013`). Perlu diputuskan apakah Kasir boleh mengajukan dana ke `main_cash`/`safe_vault` di aplikasi. | Menentukan perlu tidaknya entitas `cash_replenishment_requests` dan alur persetujuan Owner. |
| **OD-011** | `PRD Bab 11.7 & 15` | Dukungan *Offline Mode* (khususnya aplikasi Android Kasir). | Jika kelak diaktifkan, butuh kolom `client_created_at`, `sync_status`, dan `conflict_resolution_state`. |
| **OD-009 & OD-010** | `PRD Bab 15` | Apakah pusat notifikasi website wajib sinkron real-time (WebSocket/SSE) serta daftar preferensi notifikasi yang bisa diaktifkan/nonaktifkan user. | Menentukan perlu tidaknya tabel `notification_preferences`. |
| **OD-014 & OD-015** | `PRD Bab 15` | Durasi retensi data aktif/arsip, target RTO/RPO backup, dan ambang waktu respons sistem. | Menentukan kebijakan partisi/arsip jangka panjang serta SLA infrastruktur DB. |
| **OD-DB-01** | Desain Teknis Task 04.1 | Konvensi tipe nominal uang: `BIGINT` (Rupiah bulat, standar Indonesia tanpa sen) vs `NUMERIC(18,2)` (desimal serbaguna). | Konsistensi seluruh kolom finansial pada Prisma schema di Task 04.2. |
| **OD-DB-02** | Desain Teknis Task 04.1 | Scope keunikan `username`/`email` pada tabel `users`: unik global lintas SaaS (`UQ(username)`) vs unik per bisnis (`UQ(business_id, username)` + input kode bisnis saat login). | Menentukan desain halaman Login & index unik `users`. |
| **OD-DB-03** | Prototipe `TransactionsView` vs `PRD` | Keunikan `ref_number` struk BRILink/EDC: apakah boleh null atau boleh sama pada kasus tertentu, serta apakah deteksi *rapid repeat* (< 1 menit) akan dihitung di query backend atau disimpan di `transaction_details`. | Menentukan constraint unik `ref_number` & logika deteksi anomali di NestJS. |
| **OD-DB-04** | Non-PRD Prototipe `OwnerAttentionCenter` | Keberadaan fitur *Ringkasan AI* (tidak ada di PRD v0.2, tetapi paket `@google/genai` dan UI modal ada di prototipe). | Menentukan apakah perlu tabel/cache `ai_operational_summaries` atau fitur disembunyikan. |

---

## 17. Requirement Traceability Matrix

| Requirement / Aturan Sumber | Deskripsi Singkat | Entitas / Mekanisme Database Terkait |
| :--- | :--- | :--- |
| `FR-AUTH-001..006`, `BR-002..003`, `AC-001..002` | Login individual Owner & Kasir (tanpa Supervisor), isolasi role backend, Owner tidak input tx | `users`, `user_sessions`, `employees`, `CHECK (role IN ('OWNER','CASHIER'))` |
| Task 04.1 (5B) Security Rules | Tanpa MFA saat login; MFA hanya saat Owner ganti sandi; Kasir tanpa MFA; 1 perangkat aktif; 8 jam idle timeout; hash password & refresh token | `users.password_hash`, `users.mfa_enabled`, `owner_mfa_challenges`, `user_sessions` (partial unique `is_active`, `last_activity_at`, `refresh_token_hash`) |
| `FR-AUTH-007`, `NFR-AUD-01` | Jejak aktivitas login & perubahan penting append-only | `audit_logs` |
| `PRD Bab 1.3, 4.1, 5.2` | Rilis awal 1 bisnis & 1 outlet Cahaya Cell + kesiapan ekspansi SaaS | `businesses`, `outlets`, composite FK `(id, business_id)` di tabel operasional |
| `FR-TRX-001..008`, `AC-003..005`, `Bab 8.2` | Pencatatan transaksi manual pasca-BRILink, status `draft..reversed`, kepemilikan Kasir & shift | `transactions`, `transaction_details`, `service_types`, `shifts` |
| `FR-TRX-009..012`, `BR-018`, `AC-009` | Pengajuan koreksi Kasir, keputusan Owner, nilai sebelum/sesudah, larangan hapus permanen | `transaction_correction_requests`, `transactions.status = 'reversed'`, `journal_entries` |
| `FR-FEE-001..008`, `BR-004..008`, `AC-006..008` | Fee standar terkunci, fee khusus tanpa approval in-app, 1 metode penerimaan fee (`cash`/`transfer`) | `service_types`, `service_fee_histories`, `transactions` (`standard_fee`, `actual_fee`, `is_special_fee`, `fee_payment_method`, `fee_recipient_account_id`) |
| `FR-EMP-001..005` | CRUD karyawan/kasir, jadwal shift, izin/tukar, riwayat shift, log perubahan | `employees`, `shift_schedules`, `shift_change_requests`, `audit_logs` |
| `FR-SHIFT-001..009`, `BR-019..020`, `AC-010..011` | Buka/tutup shift mandiri tanpa approval Owner, wajib keterangan selisih, tinjauan Owner setelahnya | `shifts` (CHECK constraint `variance_note` & status `closed`) |
| `FR-FIN-001..009`, `BR-010..014`, `BR-023..024`, `NFR-DATA-01`, `AC-012` | Pemisahan 5 kategori akun dana (termasuk Brankas vs Bank & Kas Induk read-only Kasir), double-entry & transfer internal | `operational_accounts`, `account_transfers`, `chart_of_accounts`, `journal_entries`, `ledger_entries`, `operational_cash_flows` |
| `FR-DAR-001..009`, `BR-015..017`, `AC-013` | Utang-piutang, pembayaran/penerimaan bertahap, sisa otomatis, histori nilai awal utuh, terhubung kas/jurnal | `debts_receivables`, `debt_receivable_settlements`, `journal_entries` |
| `FR-REC-001..009`, `BR-021..022`, `AC-014..015` | Rekonsiliasi fleksibel kapan saja tanpa ubah saldo buku otomatis; penyesuaian terpisah berjurnal | `reconciliation_sessions`, `reconciliation_items` |
| `FR-NOT-001..007`, `NFR-REL-01`, `AC-016..017` | Riwayat notifikasi persisten terlepas kegagalan FCM, privasi layar kunci | `notifications`, `fcm_device_tokens` |
| `NFR-PERF-01`, `NFR-BACKUP-01`, `AC-018` | Target 5–20 user, 500–2.000 tx/hari, backup & restore | Strategi composite index Bab 12 & backup PITR Bab 13 |

---

## 18. Glossary

| Istilah | Definisi |
| :--- | :--- |
| **Append-Only** | Sifat tabel basis data yang hanya mengizinkan penambahan baris baru (`INSERT`) dan melarang perubahan (`UPDATE`) atau penghapusan (`DELETE`) pada histori yang sudah tercipta. |
| **Cash Drawer (Laci Kasir)** | Akun dana uang tunai fisik yang berada di loket kasir dan menjadi tanggung jawab Kasir selama shift berjalan. |
| **Chart of Accounts (COA)** | Daftar sistematis seluruh akun akuntansi (aset, liabilitas, ekuitas, pendapatan, beban) yang menjadi dasar pencatatan jurnal. |
| **Composite Foreign Key** | Kunci asing yang terdiri dari lebih dari satu kolom (misal `(outlet_id, business_id)`) untuk menjamin integritas batas tenant secara struktural di database. |
| **Double-Entry Accounting** | Sistem pembukuan berpasangan di mana setiap transaksi keuangan dicatat pada minimal dua sisi (Debit dan Kredit) dengan total nilai Debit selalu sama dengan Kredit. |
| **Idempotency Key** | Pengenal unik per permintaan penulisan (UUID dari klien) agar pengiriman ulang akibat gangguan jaringan tidak menduplikasi transaksi atau mutasi dana. |
| **Main Cash (Kas Induk Operasional)** | Akun kas tunai utama operasional toko (untuk kebutuhan penarikan besar); dapat dilihat saldonya oleh Kasir tanpa hak memindahkan atau mengubahnya (`BR-023`). |
| **Posted / Validated** | Status transaksi yang telah resmi disahkan untuk masuk ke saldo akun dana dan jurnal pembukuan. |
| **Reconciliation (Rekonsiliasi)** | Sesi pencocokan saldo pembukuan sistem dengan saldo aktual (uang fisik/rekening) oleh Owner secara fleksibel tanpa otomatis mengubah saldo buku. |
| **Reversal / Adjustment** | Mekanisme koreksi pembukuan dengan membuat catatan pembalik atau penyesuaian baru tanpa menghapus data transaksi awal. |
| **Safe Vault (Kas Cadangan / Brankas)** | Uang tunai cadangan fisik yang disimpan di brankas toko dan tertutup penuh dari akses maupun tampilan Kasir (`BR-024`), berbeda dari rekening bank. |
| **Shift Closing** | Proses penutupan shift oleh Kasir secara mandiri di akhir kerja dengan melaporkan kas fisik aktual dan keterangan selisih bila ada. |
