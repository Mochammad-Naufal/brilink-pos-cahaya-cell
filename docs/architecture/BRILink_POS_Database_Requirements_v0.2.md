# BRILink POS — Database Requirements Specification v0.2

---

## 1. Document Control

| Elemen | Keterangan |
| :--- | :--- |
| **Judul Dokumen** | Database Requirements Specification — BRILink POS |
| **Versi Dokumen** | **0.2** *(Refinement & Technical Validation — Pra-ERD & Pra-Prisma Schema)* |
| **Tanggal Revisi** | 3 Desember 2026 |
| **Dokumen Sebelumnya** | `docs/architecture/BRILink_POS_Database_Requirements_v0.1.md` |
| **Objek Implementasi Awal** | Agen BRILink Cahaya Cell (1 Bisnis, 1 Outlet Aktif; siap ekspansi SaaS) |
| **Target Stack Penyimpanan** | PostgreSQL + Prisma ORM pada Backend NestJS (Modular Monolith) |
| **Klien Konsumen Data** | Website React + Vite + TypeScript dan Aplikasi Android Flutter (+ FCM) |
| **Status Dokumen** | Revisi Teknis Selesai — Menunggu Persetujuan & Penutupan Open Decisions sebelum Task 04.2 (ERD & Schema Design) |

### 1.1 Riwayat Revisi (Revision History)

| Versi | Tanggal | Ringkasan Perubahan Utama |
| :--- | :--- | :--- |
| **0.1** | 3 Desember 2026 | Spesifikasi kebutuhan basis data awal mencakup 9 domain bisnis dan 28 kandidat entitas. |
| **0.2** | 3 Desember 2026 | Penyelesaian 7 isu kritis (logika fee gratis Rp0, sumber kebenaran saldo & `opening_balance`, 4-column composite FK & concurrency lock transaksi-shift, integritas mutasi kas shift via `ledger_entries.shift_id`, immutability jurnal murni vs reversal record baru, isolasi akses rekening penerima fee bagi Kasir, dan validasi double-entry 2 lapis dengan PostgreSQL deferred constraint trigger) serta 10 penyempurnaan teknis tambahan (sinkronisasi jumlah 28 entitas, penambahan `OD-008`, mekanisme `outstanding_amount` & computed `overdue`, konsistensi rekonsiliasi, audit menyeluruh composite FKs, referensi polimorfik, `OD-DB-02` username uniqueness, dan model alokasi laci kasir). |

### 1.2 Sumber Acuan dan Verifikasi Ketersediaan

| Dokumen / Sumber | Peran dalam Hierarki Kebenaran | Status di Repository |
| :--- | :--- | :--- |
| `PRD v.2.docx` (v0.2, 30 November 2026) | **Sumber utama** kebutuhan produk, functional requirements, dan business rules | Tersedia dan diverifikasi penuh |
| `BRILink_POS_Security_Architecture_v0.1.docx` | Acuan kontrol keamanan & perlindungan data | **TIDAK DITEMUKAN** di repository *(kontrol keamanan diambil dari PRD v0.2 & ketentuan eksplisit Task 04.1; parameter lanjutan dicatat di `OD-SEC-01`)* |
| `audit/LAPORAN_PRD_TO_CODE_MAPPING_TASK_02.md` | Referensi pemetaan PRD ke source code aktual | Tersedia dan diverifikasi |
| `audit/LAPORAN_FRONTEND_INTEGRATION_READINESS_TASK_03_2.md` | Referensi analisis kesiapan integrasi frontend | Tersedia dan diverifikasi |
| Source Code Prototipe (`src/`, `package.json`, `.env.example`) | Verifikasi model UI dan inkonsistensi prototipe aktual | Tersedia dan diverifikasi (23 file di `src/`) |

---

## 2. Introduction

### 2.1 Tujuan Dokumen
Dokumen **Database Requirements Specification v0.2** memvalidasi dan menyempurnakan kebutuhan basis data **PostgreSQL** untuk **BRILink POS** agar konsisten 100% dengan `PRD v.2.docx`, bebas kontradiksi relasional maupun akuntansi, menjaga isolasi tenant dan hak akses di level basis data, serta matang untuk diturunkan ke **Task 04.2 (ERD & Database Schema Design)**.

### 2.2 Klasifikasi Pernyataan & Batasan Task 04.1 Revision v0.2
Setiap aturan dalam dokumen ini dipisahkan tegas menjadi empat kategori:
1. **Requirement Terkonfirmasi (`PRD` / Ketentuan Task):** Aturan bisnis atau keamanan yang eksplisit tertulis pada `PRD v.2.docx` atau spesifikasi eksplisit Task 04.1.
2. **Rekomendasi Teknis:** Desain basis data yang diusulkan untuk memenuhi requirement tanpa mengada-adakan aturan bisnis baru (mis. *deferred constraint trigger*, *4-column composite FK*, *cached balance with row lock*).
3. **Asumsi Belum Terkonfirmasi / Ditandai:** Perilaku teknis yang memerlukan validasi pemangku kepentingan sebelum dikunci (mis. perilaku `fee_payment_method = NULL` saat fee Rp0).
4. **Open Decisions:** Keputusan bisnis atau arsitektur yang belum tersedia di dokumen sumber (`Bab 16`).

**Batasan Mutlak:** Revisi v0.2 **tidak** mengubah source code frontend (`src/`), tidak membuat Prisma schema, tidak membuat migration SQL, dan tidak mengimplementasikan API NestJS.

---

## 3. Database Architecture Context

| Lapisan | Teknologi Ditetapkan | Implikasi Langsung pada Kebutuhan Database |
| :--- | :--- | :--- |
| **Database Engine** | PostgreSQL | Mendukung ACID transaction penuh, row-level locking (`SELECT ... FOR UPDATE`), `CHECK` constraints, partial unique indexes, composite foreign keys, **deferrable constraint triggers (`DEFERRABLE INITIALLY DEFERRED`)**, dan tipe numerik eksak (`BIGINT` / `NUMERIC`) tanpa floating-point error. |
| **ORM & Akses Data** | Prisma (di dalam NestJS) | Seluruh relasi memiliki PK dan FK eksplisit. Operasi pembukuan lintas entitas berjalan atomik dalam `$transaction`. Constraint tingkat lanjut seperti partial unique index, composite FK lanjutan, dan deferred constraint trigger didokumentasikan untuk diterapkan pada langkah migrasi SQL di fase desain skema/implementasi. |
| **Backend** | NestJS + Node.js + TypeScript (*Modular Monolith*, REST API) | Menegakkan RBAC (`OWNER` vs `CASHIER`), tenant isolation (`business_id`, `outlet_id`), aturan bisnis `OD-006`, idempotensi write request, dan validasi payload sebelum commit ke PostgreSQL. |
| **Frontend Web** | React + Vite + TypeScript (project terpisah) | Mengonsumsi REST API terstandarisasi (**ISO 8601 UTC** dan enum terstruktur), menggantikan seluruh mock lokal (`src/data/mockData.ts`, state lokal di views). |
| **Mobile & Push** | Flutter Android + Firebase Cloud Messaging (FCM) | Mengonsumsi API dan basis data yang sama; riwayat notifikasi disimpan persisten di DB utama sebelum dikirim melalui FCM (`FR-NOT-001..007`, `NFR-REL-01`). |

---

## 4. Database Scope

### 4.1 Cakupan yang Termasuk (In-Scope)
- **Organisasi & Multi-Tenant Readiness (Domain A):** Entitas `businesses` dan `outlets` dengan **1 bisnis dan 1 outlet aktif** pada rilis pertama (*Agen BRILink Cahaya Cell*), sambil mengunci `business_id` melalui composite foreign keys untuk ekspansi SaaS.
- **Identitas, Karyawan & Autentikasi (Domain B):** Pengguna individual (`OWNER`, `CASHIER`), profil karyawan/kasir, 1 perangkat aktif per akun, inactivity timeout 8 jam, hash password & refresh token, verifikasi MFA Owner khusus saat ganti password, serta pendaftaran token perangkat FCM.
- **Akun Operasional & Kas (Domain C):** Pemisahan tegas 5 kategori dana (*Cash Drawer*, *Main Cash*, *Safe Vault / Brankas Fisik*, *Bank Account*, *Digital Account*), pembukuan saldo awal via jurnal `opening_balance`, buku besar sebagai sumber kebenaran historis saldo, serta transfer internal.
- **Transaksi & Fee (Domain D):** Pencatatan manual pasca-transaksi BRILink yang terikat kuat pada Kasir & Shift aktif, katalog layanan & riwayat tarif fee standar, fee khusus (lebih rendah, lebih tinggi, atau Rp0), metode penerimaan fee tunggal (atau kondisi tanpa metode saat Rp0 — ditandai `OD-FEE-01`), detail transaksi, pengajuan koreksi, dan reversal/adjustment non-destruktif.
- **Manajemen Shift & Jadwal (Domain E):** Jadwal kerja, pengajuan izin/tukar shift, pembukaan dan penutupan shift mandiri oleh Kasir tanpa approval Owner, pelacakan mutasi kas laci per shift melalui `ledger_entries.shift_id`, wajib keterangan bila selisih kas != 0, serta tinjauan Owner pasca-penutupan.
- **Akuntansi Double-Entry & Buku Besar (Domain F):** COA, `journal_entries` (*100% immutable*), `ledger_entries` (*100% immutable*) dengan validasi seimbang 2 lapis (aplikasi + PostgreSQL deferred trigger), serta pemasukan/pengeluaran operasional Owner.
- **Utang & Piutang (Domain G):** Kewajiban (`debt`) dan hak tagih (`receivable`), penyimpanan `original_amount` utuh, pelacakan `outstanding_amount` sinkron secara atomik dengan riwayat `debt_receivable_settlements`, dan status jatuh tempo (*overdue*) terhitung dinamis.
- **Rekonsiliasi Fleksibel Owner (Domain H):** Pemeriksaan fleksibel kapan saja oleh Owner tanpa jadwal wajib, snapshot saldo sistem vs aktual, agregasi sesi dari item secara konsisten, tanpa mengubah saldo buku otomatis, serta aksi penyesuaian terpisah berjurnal.
- **Jejak Audit & Notifikasi (Domain I & Konfigurasi):** `audit_logs` (*append-only*), `notifications` persisten, dan `priority_rule_settings`.

### 4.2 Cakupan di Luar Sistem (Out-of-Scope Tahap Awal)
- Eksekusi transaksi perbankan langsung ke BRI/BRILink Mobile/EDC (`BR-001`, Bab 11.8).
- Role `SUPERVISOR` (`PRD Bab 4.1, 5.2`).
- Aplikasi iOS (`PRD Bab 3.3, 5.2`).
- Mode offline & conflict sync queue (`OD-011` belum diputuskan).
- Penyimpanan data fitur non-PRD *Ringkasan AI* (`OD-DB-04`).

---

## 5. Business Data Domains

| Kode | Domain Data | Ringkasan Tanggung Jawab Data & Aturan Kunci | Referensi PRD / Keamanan |
| :--- | :--- | :--- | :--- |
| **A** | **Business & Organization** | Root isolasi tenant (`businesses`) dan lokasi gerai (`outlets`). Rilis awal menargetkan 1 bisnis & 1 outlet aktif (*Cahaya Cell*), siap multi-tenant via composite FK. | PRD Bab 1.3, 4.1, 5.2, 15.1 (#1) |
| **B** | **User, Employee & Authentication** | Akun login individual `OWNER`/`CASHIER` (tanpa `SUPERVISOR`), profil `employees`, maksimal 1 perangkat aktif per akun, inactivity timeout 8 jam, hash password & hash refresh token, MFA Owner hanya saat ganti password, tanpa MFA untuk Kasir maupun saat login. | PRD `FR-AUTH-001..007`, `NFR-SEC-01..02`, Ketentuan Task 04.1 |
| **C** | **Operational Accounts & Cash** | Memisahkan Laci Kasir (`cash_drawer`), Kas Induk (`main_cash`), Brankas Fisik (`safe_vault`), Rekening Bank (`bank_account`), dan Saldo Digital (`digital_account`). `ledger_entries` adalah sumber kebenaran historis saldo; `current_balance` adalah cached balance yang diperbarui atomik bersama jurnal. | PRD `FR-FIN-001..005`, `BR-011..013`, `BR-023..024`, Bab 10.2 |
| **D** | **Transactions & Fee Management** | Pencatatan transaksi manual Kasir terikat kuat ke `(shift_id, business_id, cashier_user_id, outlet_id)`, master layanan & riwayat tarif, dukungan 4 variasi fee (standar, khusus lebih rendah, khusus lebih tinggi, khusus Rp0), metode fee kondisional (`cash` \| `transfer` \| opsional `NULL` bila Rp0 per `OD-FEE-01`), akses terbatas daftar akun penerima fee bagi Kasir, serta koreksi/reversal tanpa hapus permanen. | PRD `FR-TRX-001..012`, `FR-FEE-001..008`, `BR-001..010`, `BR-018`, Bab 8.2 |
| **E** | **Shift & Schedule Management** | Jadwal kerja, izin/tukar shift, buka/tutup shift mandiri tanpa menunggu approval Owner, pelacakan setiap mutasi kas laci via `ledger_entries.shift_id`, wajib catatan bila selisih != 0, serta tinjauan Owner setelah penutupan. | PRD `FR-EMP-001..005`, `FR-SHIFT-001..009`, `BR-019..020`, `AC-010..011` |
| **F** | **Financial Accounting & General Ledger** | Pembukuan double-entry murni *append-only* (`journal_entries` & `ledger_entries`) dengan validasi 2 lapis (NestJS + PostgreSQL deferred trigger). Jurnal pembalik dibuat sebagai record baru berelasi `reverses_journal_id` tanpa mengubah record jurnal asli. | PRD `FR-FIN-006..008`, `BR-010`, `BR-014`, Bab 8.1, `NFR-DATA-01` |
| **G** | **Debt & Receivables** | Pencatatan utang (`debt`) & piutang (`receivable`) terpisah dari kas, menjaga `original_amount` utuh, memperbarui `outstanding_amount` atomik bersama `debt_receivable_settlements` & jurnal, dan menghitung kondisi *overdue* secara konsisten dari `due_date`. | PRD `FR-DAR-001..009`, `BR-015..017`, `AC-013` |
| **H** | **Reconciliation** | Sesi pemeriksaan dana fleksibel kapan saja oleh Owner, membekukan snapshot `expected_balance`, membandingkan `actual_balance`, menghitung agregat sesi dari item secara konsisten, tidak mengubah saldo buku otomatis, dan menautkan penyesuaian terpisah ke jurnal baru. | PRD `FR-REC-001..009`, `BR-021..022`, `AC-014..015` |
| **I** | **Audit Log & Notifications** | Pencatatan aktivitas keamanan/finansial ke `audit_logs` (*append-only*), penyimpanan persisten `notifications` (dengan payload aman layar kunci `FR-NOT-007`), token perangkat FCM, dan pengaturan ambang prioritas. | PRD `FR-AUTH-007`, `FR-NOT-001..007`, `NFR-AUD-01`, `NFR-REL-01` |

---

## 6. Entity Inventory

Total teridentifikasi **28 entitas kandidat** *(seluruhnya konsisten dan diberi rincian lengkap pada Bab 7)*, yang terdiri atas **26 entitas inti PRD/Keamanan/Notifikasi** serta **2 entitas pendukung operasional dari prototipe/PRD** (`shift_change_requests` dan `priority_rule_settings`):

| No | Nama Entitas (Kandidat Tabel) | Domain | Klasifikasi | Lingkup Isolasi | Sifat Histori / Lifecycle |
| :--- | :--- | :--- | :--- | :--- | :--- |
| 1 | `businesses` | A | Inti | Global Tenant Root | Master; soft-deactivate (`is_active`) |
| 2 | `outlets` | A | Inti | Per `business_id` | Master; 1 aktif pada rilis awal; soft-deactivate |
| 3 | `users` | B | Inti | Per `business_id` | Master Auth; soft-deactivate; non-deletable jika punya histori |
| 4 | `employees` | A / B | Inti | Per `business_id` & `outlet_id` | Master Karyawan; soft-deactivate agar riwayat shift utuh |
| 5 | `user_sessions` | B | Inti (Keamanan) | Per `user_id` & `business_id` | Sesi aktif (maks 1 per user); di-revoke saat logout/idle 8j/device baru |
| 6 | `owner_mfa_challenges` | B | Inti (Keamanan) | Per `user_id` (Owner) | Ephemeral keamanan khusus MFA ganti sandi Owner |
| 7 | `fcm_device_tokens` | I | Inti (Notifikasi) | Per `user_id` & `business_id` | Token perangkat Flutter; dinonaktifkan jika kedaluwarsa/logout |
| 8 | `operational_accounts` | C | Inti | Per `business_id` (+ `outlet_id`) | Master 5 kategori akun dana; soft-deactivate jika pernah bermutasi |
| 9 | `account_transfers` | C | Inti | Per `business_id` & `outlet_id` | Immutable pasca `posted`; pembatalan via reversal |
| 10 | `service_types` | D | Inti | Per `business_id` | Master Layanan & tarif standar; soft-deactivate |
| 11 | `service_fee_histories` | D | Inti (`OD-005`) | Per `service_type_id` & `business_id` | Strictly Append-only riwayat perubahan tarif standar |
| 12 | `shifts` | E | Inti | Per `business_id`, `outlet_id`, `cashier_user_id` | Histori shift tertutup **immutable**; tidak boleh dihapus |
| 13 | `shift_schedules` | E | Inti (`FR-EMP-002`) | Per `business_id`, `outlet_id`, `employee_id` | Penjadwalan; soft-cancel dengan jejak audit |
| 14 | `shift_change_requests` | E | Pendukung Prototipe | Per `business_id`, `outlet_id`, `employee_id` | Alur pengajuan izin/tukar shift (status `pending`/`approved`/`rejected`) |
| 15 | `transactions` | D | Inti | Per `business_id`, `outlet_id`, `shift_id`, `cashier_user_id` | **Non-deletable** setelah `posted`; koreksi via status `reversed` + reversal/adjustment |
| 16 | `transaction_details` | D | Inti | Per `transaction_id` & `business_id` (1:1) | Mengikuti lifecycle permanen `transactions` |
| 17 | `transaction_correction_requests` | D | Inti (`FR-TRX-009..011`) | Per `transaction_id`, `business_id`, `outlet_id` | Immutable setelah `approved`/`rejected`; simpan snapshot sebelum/sesudah |
| 18 | `chart_of_accounts` | F | Inti | Per `business_id` | Master COA; non-deletable bila sudah dipakai di `ledger_entries` |
| 19 | `journal_entries` | F | Inti | Per `business_id` (+ `outlet_id`) | **Strictly Immutable / Append-only** (hanya status `'posted'`; balik via record baru) |
| 20 | `ledger_entries` | F | Inti | Per `journal_entry_id`, `coa_account_id`, `business_id` | **Strictly Immutable / Append-only**; sumber kebenaran saldo & mutasi shift laci |
| 21 | `operational_cash_flows` | F | Inti (`FR-FIN-008`) | Per `business_id`, `outlet_id` | Non-deletable pasca `posted`; pembatalan via reversal |
| 22 | `debts_receivables` | G | Inti | Per `business_id` (+ `outlet_id`) | Non-deletable jika punya settlement/jurnal |
| 23 | `debt_receivable_settlements` | G | Inti | Per `debt_receivable_id` & `business_id` | **Immutable** pasca `posted` |
| 24 | `reconciliation_sessions` | H | Inti | Per `business_id` (+ `outlet_id`) | Histori pemeriksaan Owner permanen; tidak ubah saldo buku otomatis |
| 25 | `reconciliation_items` | H | Inti | Per `reconciliation_session_id` & `business_id` | Snapshot per akun pada satu sesi pemeriksaan |
| 26 | `notifications` | I | Inti | Per `recipient_user_id` & `business_id` | Riwayat notifikasi persisten terlepas kegagalan kirim FCM |
| 27 | `audit_logs` | I | Inti | Per `business_id` | **Strictly Append-only** (dilarang `UPDATE`/`DELETE` di aplikasi) |
| 28 | `priority_rule_settings` | Pendukung | Pendukung Prototipe | Per `business_id` (1:1) | Konfigurasi parameter prioritas Owner (`src/utils/priorityRules.ts`) |

---

## 7. Data Requirements (Spesifikasi Rinci 13 Kriteria per Entitas)

> **Konvensi Standar Tipe Data:**
> - **Primary Key & Foreign Key:** `UUID` (UUIDv4/UUIDv7).
> - **Timestamp:** Seluruh kolom waktu menggunakan `TIMESTAMPTZ` (UTC di PostgreSQL, dikonversi ke zona lokal gerai/WIB pada lapisan UI).
> - **Nilai Uang:** Menggunakan tipe numerik eksak (`BIGINT` Rupiah bulat atau `NUMERIC(18,2)` sesuai ketetapan final `OD-DB-01`). **Dilarang keras menggunakan tipe `FLOAT` / `REAL` / `DOUBLE PRECISION`.**

### 7.1 Domain A: Business & Organization Management

#### Entitas 1: `businesses`
| Aspek Desain | Spesifikasi |
| :--- | :--- |
| **1. Nama Entitas** | `businesses` |
| **2. Tujuan & Tanggung Jawab** | Root entitas tenant pemilik usaha agar seluruh data terisolasi secara struktural per bisnis dan siap ekspansi SaaS, dengan 1 bisnis aktif awal (*Agen BRILink Cahaya Cell*). |
| **3. Field / Atribut** | `id`, `code`, `name`, `owner_display_name`, `business_mode` (`'single_outlet' \| 'multi_outlet'`), `is_active`, `created_at`, `updated_at` |
| **4. Primary Key** | `id` (UUID) |
| **5. Foreign Key** | Tidak ada (root tenant) |
| **6. Relasi** | `1:N` ke semua entitas operasional dan master bisnis |
| **7. Mandatory vs Optional** | **Mandatory:** `id`, `code`, `name`, `business_mode`, `is_active`, `created_at`, `updated_at`. **Optional:** `owner_display_name`. |
| **8. Unique Constraints** | `UQ(code)` |
| **9. Check Constraints** | `CHECK (business_mode IN ('single_outlet', 'multi_outlet'))` |
| **10. Index Requirements** | PK `id`; unique index `(code)`; index `(is_active)` |
| **11. Tenant Isolation** | Menjadi parent wajib bagi seluruh query terisolasi melalui kolom `business_id`. |
| **12. Audit Requirements** | Perubahan profil bisnis atau `business_mode` dicatat ke `audit_logs`. |
| **13. Data Lifecycle** | Tidak di-hard-delete selama data bisnis ada; dinonaktifkan via `is_active = false`. |

#### Entitas 2: `outlets`
| Aspek Desain | Spesifikasi |
| :--- | :--- |
| **1. Nama Entitas** | `outlets` |
| **2. Tujuan & Tanggung Jawab** | Menyimpan cabang/gerai fisik tempat operasional Kasir berjalan. Pada rilis awal hanya 1 outlet aktif (*Agen BRILink Cahaya Cell*). |
| **3. Field / Atribut** | `id`, `business_id`, `code`, `name`, `address`, `phone`, `timezone` (`'Asia/Jakarta'`), `is_primary`, `is_active`, `created_at`, `updated_at`, `deactivated_at` |
| **4. Primary Key** | `id` (UUID) |
| **5. Foreign Key** | `business_id -> businesses.id` |
| **6. Relasi** | `N:1` ke `businesses`; `1:N` ke `employees`, `operational_accounts`, `shifts`, `shift_schedules`, `shift_change_requests`, `transactions`, `operational_cash_flows` |
| **7. Mandatory vs Optional** | **Mandatory:** `id`, `business_id`, `code`, `name`, `timezone`, `is_primary`, `is_active`, `created_at`, `updated_at`. **Optional:** `address`, `phone`, `deactivated_at`. |
| **8. Unique Constraints** | `UQ(business_id, code)`, `UQ(id, business_id)` *(target composite FK lintas tabel)* |
| **9. Check Constraints** | `CHECK (deactivated_at IS NULL OR is_active = false)` |
| **10. Index Requirements** | Index `(business_id, is_active)` |
| **11. Tenant Isolation** | Seluruh resource outlet wajib mengacu `(outlet_id, business_id)` agar outlet Bisnis A tidak pernah bisa dipakai oleh Bisnis B. |
| **12. Audit Requirements** | Penambahan, pembaruan, atau penonaktifan outlet tercatat ke `audit_logs`. |
| **13. Data Lifecycle** | Soft-deactivate (`is_active = false`, isi `deactivated_at`); dilarang hard-delete jika punya shift/transaksi. |

---

### 7.2 Domain B: User, Employee & Authentication

#### Entitas 3: `users`
| Aspek Desain | Spesifikasi |
| :--- | :--- |
| **1. Nama Entitas** | `users` |
| **2. Tujuan & Tanggung Jawab** | Identitas autentikasi individual Owner dan Kasir, penyimpanan kredensial ter-hash, kontrol status akun, dan kesiapan MFA khusus Owner saat ganti password. |
| **3. Field / Atribut** | `id`, `business_id`, `username`, `email`, `full_name`, `role` (`'OWNER' \| 'CASHIER'`), `password_hash`, `pin_hash` *(opsional bila login Kasir memakai PIN selain password; menunggu konfirmasi `OD-SEC-01`)*, `must_change_password`, `mfa_enabled`, `mfa_method`, `mfa_secret_encrypted`, `account_status` (`'active' \| 'inactive' \| 'locked'`), `failed_login_attempts`, `locked_until`, `last_login_at`, `created_at`, `updated_at` |
| **4. Primary Key** | `id` (UUID) |
| **5. Foreign Key** | `business_id -> businesses.id` |
| **6. Relasi** | `N:1` ke `businesses`; `1:0..1` ke `employees`; `1:N` ke `user_sessions`, `owner_mfa_challenges`, `fcm_device_tokens`, `shifts`, `transactions`, `notifications`, `audit_logs` |
| **7. Mandatory vs Optional** | **Mandatory:** `id`, `business_id`, `username`, `full_name`, `role`, `password_hash`, `must_change_password`, `mfa_enabled`, `account_status`, `failed_login_attempts`, `created_at`, `updated_at`. **Optional:** `email`, `pin_hash`, `mfa_method`, `mfa_secret_encrypted`, `locked_until`, `last_login_at`. |
| **8. Unique Constraints** | `UQ(id, business_id)`, `UQ(id, business_id, role)`. **Keunikan `username` dan `email` (`UQ(username)` global vs `UQ(business_id, username)` per tenant) belum dikunci — mengikuti hasil akhir `OD-DB-02`.** |
| **9. Check Constraints** | `CHECK (role IN ('OWNER', 'CASHIER'))` *(tanpa Supervisor)*; `CHECK (account_status IN ('active', 'inactive', 'locked'))`; `CHECK (role <> 'CASHIER' OR mfa_enabled = false)` *(Kasir tidak menggunakan MFA)*; `CHECK (failed_login_attempts >= 0)` |
| **10. Index Requirements** | Index `(business_id, role, account_status)`, index `(username)` *(atau unique index sesuai `OD-DB-02`)* |
| **11. Tenant Isolation** | Satu akun hanya terikat ke 1 `business_id` dan 1 `role` permanen tanpa switch role dalam sesi sama (`PRD Bab 4.5`). |
| **12. Audit Requirements** | Pembuatan akun, ganti password, reset kredensial, lockout, dan aktivasi/deaktivasi dicatat di `audit_logs`. |
| **13. Data Lifecycle** | Non-deletable jika memiliki transaksi/shift/audit; dinonaktifkan dengan `account_status = 'inactive'`. |

#### Entitas 4: `employees`
| Aspek Desain | Spesifikasi |
| :--- | :--- |
| **1. Nama Entitas** | `employees` |
| **2. Tujuan & Tanggung Jawab** | Data profil ketenagakerjaan & penempatan outlet karyawan/Kasir terpisah dari tabel kredensial login `users`. |
| **3. Field / Atribut** | `id`, `business_id`, `outlet_id`, `user_id`, `employee_code`, `full_name`, `nickname`, `phone`, `position_label` (`'Kasir Senior' \| 'Kasir Reguler' \| 'Kasir Junior'`), `employment_status` (`'active' \| 'inactive' \| 'on_leave'`), `join_date`, `avatar_url`, `created_at`, `updated_at`, `deactivated_at` |
| **4. Primary Key** | `id` (UUID) |
| **5. Foreign Key** | `(outlet_id, business_id) -> outlets(id, business_id)` *(urutan kolom konsisten)*, `(user_id, business_id) -> users(id, business_id)` |
| **6. Relasi** | `1:1` ke `users` (karyawan); `N:1` ke `outlets`; `1:N` ke `shift_schedules`, `shift_change_requests` |
| **7. Mandatory vs Optional** | **Mandatory:** `id`, `business_id`, `outlet_id`, `user_id`, `employee_code`, `full_name`, `employment_status`, `join_date`, `created_at`, `updated_at`. **Optional:** `nickname`, `phone`, `position_label`, `avatar_url`, `deactivated_at`. |
| **8. Unique Constraints** | `UQ(id, business_id)`, `UQ(business_id, employee_code)`, `UQ(user_id)` |
| **9. Check Constraints** | `CHECK (employment_status IN ('active', 'inactive', 'on_leave'))` |
| **10. Index Requirements** | Index `(business_id, outlet_id, employment_status)` |
| **11. Tenant Isolation** | `OWNER` mengakses seluruh karyawan dalam `business_id`; `CASHIER` hanya membaca baris dengan `user_id = currentUser.id` (`FR-EMP-003`). |
| **12. Audit Requirements** | Setiap perubahan data karyawan & outlet penempatan tercatat di `audit_logs` (`FR-EMP-005`). |
| **13. Data Lifecycle** | Soft-deactivate (`employment_status = 'inactive'`, menyinkronkan `users.account_status = 'inactive'`). |

#### Entitas 5: `user_sessions`
| Aspek Desain | Spesifikasi |
| :--- | :--- |
| **1. Nama Entitas** | `user_sessions` |
| **2. Tujuan & Tanggung Jawab** | Mengelola sesi aktif pengguna, menyimpan `refresh_token_hash`, membatasi **maksimal 1 perangkat aktif per akun**, melacak `last_activity_at` untuk **inactivity timeout 8 jam**, dan mencatat informasi perangkat/platform (`web` \| `android`). |
| **3. Field / Atribut** | `id`, `business_id`, `user_id`, `refresh_token_hash`, `device_id`, `device_name`, `platform` (`'web' \| 'android'`), `ip_address`, `user_agent`, `is_active`, `last_activity_at`, `expires_at`, `revoked_at`, `revoke_reason` (`'logout' \| 'idle_timeout' \| 'new_device_login' \| 'admin_revoked' \| 'password_changed'`), `created_at` |
| **4. Primary Key** | `id` (UUID) |
| **5. Foreign Key** | `(user_id, business_id) -> users(id, business_id)` |
| **6. Relasi** | `N:1` ke `users`; `1:N` ke `fcm_device_tokens` |
| **7. Mandatory vs Optional** | **Mandatory:** `id`, `business_id`, `user_id`, `refresh_token_hash`, `device_id`, `platform`, `is_active`, `last_activity_at`, `expires_at`, `created_at`. **Optional:** `device_name`, `ip_address`, `user_agent`, `revoked_at`, `revoke_reason`. |
| **8. Unique Constraints** | `UQ(id, business_id)`, `UQ(refresh_token_hash)`, **Partial Unique Index `UQ(user_id) WHERE is_active = true AND revoked_at IS NULL`** *(menjamin 1 perangkat aktif per akun di level DB)*. |
| **9. Check Constraints** | `CHECK (platform IN ('web', 'android'))`; `CHECK (expires_at > created_at)`; `CHECK ((is_active = true AND revoked_at IS NULL) OR (is_active = false AND revoked_at IS NOT NULL))` |
| **10. Index Requirements** | Index `(user_id, is_active)`, index `(last_activity_at)` |
| **11. Tenant Isolation** | Setiap token divalidasi backend terhadap `is_active = true`, `NOW() - last_activity_at <= INTERVAL '8 hours'`, dan `NOW() < expires_at`. |
| **12. Audit Requirements** | Event login, pencabutan sesi perangkat lama, logout, dan idle timeout tercatat di `audit_logs` (`FR-AUTH-007`). |
| **13. Data Lifecycle** | Direvoke (`is_active = false`, `revoked_at = NOW()`) saat logout/timeout/ganti device; pembersihan record lama mengikuti `OD-014`. |

#### Entitas 6: `owner_mfa_challenges`
| Aspek Desain | Spesifikasi |
| :--- | :--- |
| **1. Nama Entitas** | `owner_mfa_challenges` |
| **2. Tujuan & Tanggung Jawab** | Tantangan/verifikasi MFA sementara **hanya bagi Owner ketika mengubah password** (tidak dipakai saat login dan tidak berlaku untuk Kasir). |
| **3. Field / Atribut** | `id`, `business_id`, `user_id`, `purpose` (`'password_change'`), `otp_code_hash`, `attempt_count`, `expires_at`, `verified_at`, `consumed_at`, `created_at` |
| **4. Primary Key** | `id` (UUID) |
| **5. Foreign Key** | `(user_id, business_id) -> users(id, business_id)` |
| **6. Relasi** | `N:1` ke `users` |
| **7. Mandatory vs Optional** | **Mandatory:** `id`, `business_id`, `user_id`, `purpose`, `attempt_count`, `expires_at`, `created_at`. **Optional:** `otp_code_hash` *(tergantung metode TOTP vs OTP di `OD-SEC-01`)*, `verified_at`, `consumed_at`. |
| **8. Unique Constraints** | PK `id` |
| **9. Check Constraints** | `CHECK (purpose = 'password_change')`; `CHECK (attempt_count >= 0)`; `CHECK (expires_at > created_at)` |
| **10. Index Requirements** | Index `(user_id, expires_at)` |
| **11. Tenant Isolation** | Endpoint pembuatan dan verifikasi challenge memeriksa `user.role === 'OWNER'` dan `user.id === currentUser.id`. |
| **12. Audit Requirements** | Permintaan, kegagalan verifikasi, dan keberhasilan ganti sandi dicatat ke `audit_logs`. |
| **13. Data Lifecycle** | Ephemeral keamanan; dapat dibersihkan setelah kedaluwarsa melewati masa audit singkat. |

#### Entitas 7: `fcm_device_tokens`
| Aspek Desain | Spesifikasi |
| :--- | :--- |
| **1. Nama Entitas** | `fcm_device_tokens` |
| **2. Tujuan & Tanggung Jawab** | Menyimpan token FCM perangkat Android Flutter yang aktif terhubung ke akun dan sesi pengguna (`FR-NOT-002`). |
| **3. Field / Atribut** | `id`, `business_id`, `user_id`, `session_id`, `fcm_token`, `device_id`, `is_enabled`, `last_seen_at`, `created_at`, `updated_at` |
| **4. Primary Key** | `id` (UUID) |
| **5. Foreign Key** | `(user_id, business_id) -> users(id, business_id)`, `(session_id, business_id) -> user_sessions(id, business_id)` *(composite FK lintas tenant)* |
| **6. Relasi** | `N:1` ke `users` dan `user_sessions` |
| **7. Mandatory vs Optional** | **Mandatory:** `id`, `business_id`, `user_id`, `fcm_token`, `is_enabled`, `created_at`, `updated_at`. **Optional:** `session_id`, `device_id`, `last_seen_at`. |
| **8. Unique Constraints** | `UQ(fcm_token)` |
| **9. Check Constraints** | Tidak ada khusus |
| **10. Index Requirements** | Index `(user_id, is_enabled)`, index `(session_id)` |
| **11. Tenant Isolation** | Pengiriman FCM memvalidasi penerima dalam `business_id` dan peran yang berhak (`FR-NOT-004`). |
| **12. Audit Requirements** | Perubahan izin atau pencabutan token dapat dilacak. |
| **13. Data Lifecycle** | Dinonaktifkan (`is_enabled = false`) saat logout, sesi perangkat dicabut, atau FCM melaporkan token tidak valid. |

---

### 7.3 Domain C: Operational Accounts & Cash Management

#### Entitas 8: `operational_accounts`
| Aspek Desain | Spesifikasi |
| :--- | :--- |
| **1. Nama Entitas** | `operational_accounts` |
| **2. Tujuan & Tanggung Jawab** | Memodelkan 5 kategori akun dana secara terpisah (`BR-011`, `BR-023`, `BR-024`): `cash_drawer` (laci kasir), `main_cash` (kas induk operasional), `safe_vault` (brankas fisik cadangan), `bank_account` (rekening bank), dan `digital_account` (akun dana digital). |
| **3. Field / Atribut** | `id`, `business_id`, `outlet_id` *(nullable untuk akun level bisnis bila diperlukan)*, `coa_account_id`, `account_category` (`'cash_drawer' \| 'main_cash' \| 'safe_vault' \| 'bank_account' \| 'digital_account'`), `name`, `institution_name` *(mis. `'Bank BRI'`, `'DANA'`, `'Tunai Fisik'`)*, `account_number_masked`, `account_number_encrypted`, `is_fee_transfer_eligible` *(flag eksplisit apakah boleh dipilih sebagai akun penerima fee transfer)*, `is_primary`, `opening_balance`, `current_balance` *(materialized cached balance)*, `min_threshold_amount`, `max_threshold_amount`, `version` *(optimistic locking)*, `is_active`, `created_at`, `updated_at` |
| **4. Primary Key** | `id` (UUID) |
| **5. Foreign Key** | `business_id -> businesses.id`, `(outlet_id, business_id) -> outlets(id, business_id)`, `(coa_account_id, business_id) -> chart_of_accounts(id, business_id)` |
| **6. Relasi** | `N:1` ke `businesses`, `outlets`, `chart_of_accounts`; `1:N` ke `ledger_entries`, `shifts` (`cash_drawer_account_id`), `transactions` (`fee_recipient_account_id`), `account_transfers`, `reconciliation_items`, `debt_receivable_settlements`, `operational_cash_flows` |
| **7. Mandatory vs Optional** | **Mandatory:** `id`, `business_id`, `coa_account_id`, `account_category`, `name`, `is_fee_transfer_eligible`, `is_primary`, `opening_balance`, `current_balance`, `version`, `is_active`, `created_at`, `updated_at`. **Optional:** `outlet_id`, `institution_name`, `account_number_masked`, `account_number_encrypted`, `min_threshold_amount`, `max_threshold_amount`. |
| **8. Unique Constraints** | `UQ(id, business_id)`, `UQ(id, business_id, account_category)` *(untuk composite FK ke `shifts` / validasi kategori)*, `UQ(coa_account_id)` |
| **9. Check Constraints** | `CHECK (account_category IN ('cash_drawer', 'main_cash', 'safe_vault', 'bank_account', 'digital_account'))`; `CHECK (opening_balance >= 0)`; `CHECK (NOT is_fee_transfer_eligible OR account_category IN ('bank_account', 'digital_account'))` *(hanya rekening bank/digital yang boleh menerima transfer fee!)* |
| **10. Index Requirements** | Index `(business_id, outlet_id, account_category, is_active)`, partial index `(business_id, is_fee_transfer_eligible) WHERE is_fee_transfer_eligible = true AND is_active = true` |
| **11. Tenant Isolation & RBAC (ISSUE 06)** | - **Kasir (`BR-023`, `BR-024`):** Boleh melihat saldo `cash_drawer` shift aktifnya & `main_cash` (hanya baca). **Dilarang keras** mengakses saldo, nomor rekening, dan buku besar `safe_vault`, `bank_account`, atau `digital_account`.<br>- **Proyeksi Terbatas Pilihan Fee Transfer:** Jika `OD-FEE-02` mengizinkan Kasir memilih akun penerima fee transfer, endpoint khusus Kasir **hanya** mengembalikan `{ id, name, institution_name, account_category }` untuk akun berflag `is_fee_transfer_eligible = true`, **tanpa saldo maupun nomor rekening**. |
| **12. Audit & Konsistensi Saldo (ISSUE 02)** | `opening_balance` wajib diposting melalui `journal_entries` (`source_type = 'opening_balance'`) saat akun dibuat (jika > 0). **`ledger_entries` adalah sumber kebenaran historis absolut; `current_balance` adalah cached balance yang hanya boleh diperbarui secara atomik bersama pembuatan `journal_entries` + `ledger_entries` dalam `$transaction`.** |
| **13. Data Lifecycle** | Soft-deactivate (`is_active = false`); non-deletable bila sudah punya `ledger_entries`. |

#### Entitas 9: `account_transfers`
| Aspek Desain | Spesifikasi |
| :--- | :--- |
| **1. Nama Entitas** | `account_transfers` |
| **2. Tujuan & Tanggung Jawab** | Mencatat perpindahan dana internal antar `operational_accounts` (mis. Bank ↔ Kas Induk, Laci ↔ Brankas, Kas Induk ↔ Laci) dengan nominal identik (`BR-013`). |
| **3. Field / Atribut** | `id`, `business_id`, `outlet_id`, `transfer_number`, `source_account_id`, `destination_account_id`, `amount`, `notes`, `status` (`'posted' \| 'reversed'`), `journal_entry_id`, `reversal_journal_entry_id`, `idempotency_key`, `created_by_user_id`, `transferred_at`, `created_at` |
| **4. Primary Key** | `id` (UUID) |
| **5. Foreign Key** | `business_id -> businesses.id`, `(outlet_id, business_id) -> outlets(id, business_id)`, `(source_account_id, business_id) -> operational_accounts(id, business_id)`, `(destination_account_id, business_id) -> operational_accounts(id, business_id)`, `(journal_entry_id, business_id) -> journal_entries(id, business_id)`, `(reversal_journal_entry_id, business_id) -> journal_entries(id, business_id)`, `(created_by_user_id, business_id) -> users(id, business_id)` |
| **6. Relasi** | `N:1` ke `operational_accounts` (sumber & tujuan); `1:1` ke `journal_entries` (+ opsional reversal journal) |
| **7. Mandatory vs Optional** | **Mandatory:** `id`, `business_id`, `outlet_id`, `transfer_number`, `source_account_id`, `destination_account_id`, `amount`, `status`, `journal_entry_id`, `idempotency_key`, `created_by_user_id`, `transferred_at`, `created_at`. **Optional:** `notes`, `reversal_journal_entry_id`. |
| **8. Unique Constraints** | `UQ(id, business_id)`, `UQ(business_id, transfer_number)`, `UQ(business_id, idempotency_key)` |
| **9. Check Constraints** | `CHECK (amount > 0)`; `CHECK (source_account_id <> destination_account_id)`; `CHECK (status IN ('posted', 'reversed'))`; `CHECK (status <> 'reversed' OR reversal_journal_entry_id IS NOT NULL)` |
| **10. Index Requirements** | Index `(business_id, transferred_at DESC)`, `(source_account_id)`, `(destination_account_id)` |
| **11. Tenant Isolation** | Dikelola `OWNER` (`OD-013` menentukan apakah Kasir boleh mengajukan transfer ke kas induk). Bila menyentuh `cash_drawer` milik shift aktif, baris `ledger_entries` terkait wajib mengaitkan `shift_id` aktif tersebut (ISSUE 04). |
| **12. Audit Requirements** | Setiap transfer memposting 1 `journal_entries` + minimal 2 `ledger_entries` + `audit_logs`. |
| **13. Data Lifecycle** | Non-deletable; pembatalan hanya via reversal journal baru. |

---

### 7.4 Domain D: Transaction Management & Fee Configuration

#### Entitas 10: `service_types`
| Aspek Desain | Spesifikasi |
| :--- | :--- |
| **1. Nama Entitas** | `service_types` |
| **2. Tujuan & Tanggung Jawab** | Katalog jenis layanan BRILink (`OD-004`), aturan tarif fee standar (`FR-FEE-001`, `OD-005`), serta skema field wajib per layanan. |
| **3. Field / Atribut** | `id`, `business_id`, `code`, `name`, `category` (`'transfer' \| 'tarik_tunai' \| 'setor_tunai' \| 'tagihan' \| 'topup' \| 'pulsa' \| 'qris' \| 'other'`), `standard_fee_amount`, `fee_rule_type` (`'fixed' \| 'tiered'`), `tiered_fee_config`, `required_fields_schema`, `is_active`, `sort_order`, `created_at`, `updated_at` |
| **4. Primary Key** | `id` (UUID) |
| **5. Foreign Key** | `business_id -> businesses.id` |
| **6. Relasi** | `N:1` ke `businesses`; `1:N` ke `service_fee_histories`, `transactions` |
| **7. Mandatory vs Optional** | **Mandatory:** `id`, `business_id`, `code`, `name`, `category`, `standard_fee_amount`, `fee_rule_type`, `is_active`, `created_at`, `updated_at`. **Optional:** `tiered_fee_config`, `required_fields_schema`, `sort_order`. |
| **8. Unique Constraints** | `UQ(business_id, code)`, `UQ(id, business_id)` |
| **9. Check Constraints** | `CHECK (standard_fee_amount >= 0)`; `CHECK (fee_rule_type IN ('fixed', 'tiered'))` |
| **10. Index Requirements** | Index `(business_id, is_active, sort_order)` |
| **11. Tenant Isolation** | Read-only untuk `CASHIER`; CRUD hanya untuk `OWNER` (`BR-004`, `OD-005`). |
| **12. Audit Requirements** | Perubahan tarif dicatat di `service_fee_histories` dan `audit_logs`. |
| **13. Data Lifecycle** | Soft-deactivate (`is_active = false`). |

#### Entitas 11: `service_fee_histories`
| Aspek Desain | Spesifikasi |
| :--- | :--- |
| **1. Nama Entitas** | `service_fee_histories` |
| **2. Tujuan & Tanggung Jawab** | Jejak perubahan tarif `standard_fee_amount` / `tiered_fee_config` oleh Owner (`OD-005`). |
| **3. Field / Atribut** | `id`, `business_id`, `service_type_id`, `previous_fee_amount`, `new_fee_amount`, `previous_config`, `new_config`, `changed_by_user_id`, `reason`, `effective_from`, `created_at` |
| **4–13. PK, FK & Lainnya** | PK `id`; FK `(service_type_id, business_id) -> service_types(id, business_id)`, `(changed_by_user_id, business_id) -> users(id, business_id)`; `CHECK (new_fee_amount >= 0)`; Index `(service_type_id, effective_from DESC)`; Strictly append-only. |

#### Entitas 12: `transactions` *(Direvisi — ISSUE 01, ISSUE 03, ISSUE 06)*
| Aspek Desain | Spesifikasi |
| :--- | :--- |
| **1. Nama Entitas** | `transactions` |
| **2. Tujuan & Tanggung Jawab** | Pencatatan transaksi manual pasca-layanan BRILink oleh Kasir (`FR-TRX-001..012`, `FR-FEE-001..008`). Menjamin kepemilikan Kasir & Shift yang konsisten, memisahkan nominal pokok vs fee agen, dan mendukung 4 skenario fee (standar, khusus lebih rendah, khusus lebih tinggi, khusus Rp0). |
| **3. Field / Atribut** | `id`, `business_id`, `outlet_id`, `shift_id`, `cashier_user_id`, `service_type_id`, `transaction_code`, `ref_number`, `principal_amount`, `standard_fee`, `actual_fee`, `is_special_fee`, `special_fee_note`, `fee_payment_method` ***(nullable `'cash' \| 'transfer' \| NULL`)***, `fee_recipient_account_id` *(nullable FK)*, `status` (`'draft' \| 'pending' \| 'rejected' \| 'posted' \| 'reversed'`), `idempotency_key`, `journal_entry_id`, `reversal_journal_entry_id`, `reversed_from_transaction_id`, `occurred_at`, `posted_at`, `created_at`, `updated_at` |
| **4. Primary Key** | `id` (UUID) |
| **5. Foreign Key** | - `business_id -> businesses.id`<br>- `(outlet_id, business_id) -> outlets(id, business_id)`<br>- **`(shift_id, business_id, cashier_user_id, outlet_id) -> shifts(id, business_id, cashier_user_id, outlet_id)`** *(ISSUE 03: menjamin shift berasal dari business, outlet, & kasir yang sama!)*<br>- `(service_type_id, business_id) -> service_types(id, business_id)`<br>- `(fee_recipient_account_id, business_id) -> operational_accounts(id, business_id)`<br>- `(journal_entry_id, business_id) -> journal_entries(id, business_id)`<br>- `(reversal_journal_entry_id, business_id) -> journal_entries(id, business_id)`<br>- `(reversed_from_transaction_id, business_id) -> transactions(id, business_id)` |
| **6. Relasi** | `N:1` ke `shifts` (sekaligus menjamin `outlets` & `users` Kasir), `service_types`, `operational_accounts` (penerima fee); `1:0..1` ke `transaction_details`, `journal_entries`; `1:N` ke `transaction_correction_requests` |
| **7. Mandatory vs Optional** | **Mandatory:** `id`, `business_id`, `outlet_id`, `shift_id`, `cashier_user_id`, `service_type_id`, `transaction_code`, `principal_amount`, `standard_fee`, `actual_fee`, `is_special_fee`, `status`, `idempotency_key`, `occurred_at`, `created_at`, `updated_at`.<br>**Optional / Kondisional:** `ref_number`, `special_fee_note` *(wajib bila `is_special_fee = true`)*, `fee_payment_method` *(wajib `'cash'`/`'transfer'` bila `actual_fee > 0`; **rekomendasi `NULL` bila `actual_fee = 0` — lihat `OD-FEE-01`**)*, `fee_recipient_account_id` *(wajib bila `fee_payment_method = 'transfer'`)*, `journal_entry_id` *(wajib bila `status IN ('posted', 'reversed')`)*, `reversal_journal_entry_id` *(wajib bila `status = 'reversed'`)*, `reversed_from_transaction_id`, `posted_at`. |
| **8. Unique Constraints** | `UQ(id, business_id)`, `UQ(business_id, transaction_code)`, `UQ(business_id, idempotency_key)`. Aturan keunikan `ref_number` menunggu penetapan `OD-DB-03`. |
| **9. Check Constraints (ISSUE 01)** | - `CHECK (status IN ('draft', 'pending', 'rejected', 'posted', 'reversed'))`<br>- `CHECK (principal_amount > 0 AND standard_fee >= 0 AND actual_fee >= 0)`<br>- `CHECK (fee_payment_method IS NULL OR fee_payment_method IN ('cash', 'transfer'))`<br>- **`CHECK ((actual_fee > 0 AND fee_payment_method IN ('cash', 'transfer')) OR (actual_fee = 0 AND fee_payment_method IS NULL))`** *(kandidat desain fee gratis — menunggu konfirmasi `OD-FEE-01`)*<br>- **`CHECK ((fee_payment_method = 'transfer' AND fee_recipient_account_id IS NOT NULL) OR (fee_payment_method IS DISTINCT FROM 'transfer' AND fee_recipient_account_id IS NULL))`**<br>- `CHECK (is_special_fee = true OR actual_fee = standard_fee)`<br>- `CHECK (is_special_fee = false OR (special_fee_note IS NOT NULL AND length(trim(special_fee_note)) > 0))` *(alasan fee khusus wajib bila `is_special_fee = true`)* |
| **10. Index Requirements** | `(business_id, occurred_at DESC)`, `(business_id, cashier_user_id, occurred_at DESC)`, `(shift_id, status)`, `(business_id, is_special_fee, occurred_at DESC)`, `(business_id, status, occurred_at DESC)`, `(ref_number)` |
| **11. Tenant Isolation & Concurrency (ISSUE 03)** | Backend memastikan `actor.role === 'CASHIER'` (`BR-002`) dan mengunci baris `shifts` dengan **`SELECT ... FOR UPDATE`** saat posting agar status shift terjamin `'open'` secara atomik. `OWNER` membaca semua transaksi dalam `business_id`; `CASHIER` hanya milik sendiri (`BR-003`). |
| **12. Audit Requirements** | Setiap posting, fee khusus, dan perubahan status ke `reversed` dicatat ke `audit_logs` beserta tautan `journal_entry_id`. |
| **13. Data Lifecycle** | **Strictly non-deletable** pasca `posted` (`FR-TRX-012`, `BR-018`). Pembatalan hanya mengubah `transactions.status` ke `'reversed'` dengan membuat jurnal pembalik baru (`reversal_journal_entry_id`). |

#### Entitas 13: `transaction_details`
| Aspek Desain | Spesifikasi |
| :--- | :--- |
| **1. Nama Entitas** | `transaction_details` |
| **2. Tujuan & Tanggung Jawab** | Data pendukung nasabah/tujuan per transaksi, atribut JSON layanan (`OD-004`), penanda audit, dan group rapid repeat (`TransactionsView.tsx`). |
| **3. Field / Atribut** | `id`, `business_id`, `transaction_id`, `customer_name`, `customer_phone`, `destination_account`, `extra_payload`, `needs_audit`, `audit_reason`, `audited_by_user_id`, `audited_at`, `audit_note`, `rapid_repeat_group_id`, `notes`, `created_at`, `updated_at` |
| **4–13. PK, FK & Lainnya** | PK `id`; FK `(transaction_id, business_id) -> transactions(id, business_id)`, `(audited_by_user_id, business_id) -> users(id, business_id)`. `UQ(transaction_id)`. Index `(business_id, needs_audit) WHERE needs_audit = true`, `(destination_account)`. Nomor tujuan & data nasabah tidak boleh dibocorkan ke payload layar kunci FCM (`FR-NOT-007`). Mengikuti lifecycle permanen `transactions`. |

#### Entitas 14: `transaction_correction_requests`
| Aspek Desain | Spesifikasi |
| :--- | :--- |
| **1. Nama Entitas** | `transaction_correction_requests` |
| **2. Tujuan & Tanggung Jawab** | Alur pengajuan koreksi oleh Kasir dan persetujuan/penolakan oleh Owner (`FR-TRX-009..011`, `BR-018`), menyimpan `before_snapshot`, usulan perubahan, dan tautan ke reversal journal/transaksi pengganti. |
| **3. Field / Atribut** | `id`, `business_id`, `outlet_id`, `transaction_id`, `requested_by_user_id`, `request_type` (`'correction' \| 'void_reversal'`), `reason`, `before_snapshot`, `proposed_changes`, `status` (`'pending' \| 'approved' \| 'rejected'`), `reviewed_by_user_id`, `reviewed_at`, `review_note`, `reversal_journal_entry_id`, `replacement_transaction_id`, `created_at`, `updated_at` |
| **4. Primary Key** | `id` (UUID) |
| **5. Foreign Key** | `(outlet_id, business_id) -> outlets(id, business_id)`, `(transaction_id, business_id) -> transactions(id, business_id)`, `(requested_by_user_id, business_id) -> users(id, business_id)`, `(reviewed_by_user_id, business_id) -> users(id, business_id)`, `(reversal_journal_entry_id, business_id) -> journal_entries(id, business_id)`, `(replacement_transaction_id, business_id) -> transactions(id, business_id)` *(semua memakai composite FK berpasangan `business_id`!)* |
| **6–13. Constraint & Lainnya** | Partial `UQ(transaction_id) WHERE status = 'pending'`; `CHECK (request_type IN ('correction', 'void_reversal') AND status IN ('pending', 'approved', 'rejected'))`; Index `(business_id, status, created_at DESC)`, `(transaction_id)`; Immutable setelah `approved`/`rejected`. |

---

### 7.5 Domain E: Shift & Schedule Management

#### Entitas 15: `shifts` *(Direvisi — ISSUE 03, ISSUE 04, Cash Drawer Allocation & Computed Overdue)*
| Aspek Desain | Spesifikasi |
| :--- | :--- |
| **1. Nama Entitas** | `shifts` |
| **2. Tujuan & Tanggung Jawab** | Pembukaan & penutupan shift mandiri oleh Kasir tanpa approval Owner (`FR-SHIFT-001..009`, `BR-019`, `BR-020`), perhitungan `expected_cash` dari mutasi kas laci shift aktual, wajib keterangan selisih, dan peninjauan Owner pasca-tutup shift. |
| **3. Field / Atribut** | `id`, `business_id`, `outlet_id`, `cashier_user_id`, `schedule_id`, `cash_drawer_account_id`, `shift_label`, `status` (`'open' \| 'closed'`), `opened_at`, `scheduled_end_at`, `closed_at`, `opening_cash`, `total_cash_in`, `total_cash_out`, `expected_cash`, `actual_cash`, `variance`, `variance_note`, `reconciliation_result` (`'pending' \| 'balanced' \| 'shortage' \| 'overage'`), `owner_review_status` (`'not_reviewed' \| 'reviewed' \| 'resolved'`), `reviewed_by_user_id`, `reviewed_at`, `owner_review_note`, `created_at`, `updated_at` *(Catatan: kondisi `is_overdue` dihitung dinamis bila `status = 'open' AND scheduled_end_at IS NOT NULL AND NOW() > scheduled_end_at`)* |
| **4. Primary Key** | `id` (UUID) |
| **5. Foreign Key** | `business_id -> businesses.id`, `(outlet_id, business_id) -> outlets(id, business_id)`, `(cashier_user_id, business_id) -> users(id, business_id)`, `(schedule_id, business_id) -> shift_schedules(id, business_id)`, `(cash_drawer_account_id, business_id) -> operational_accounts(id, business_id)`, `(reviewed_by_user_id, business_id) -> users(id, business_id)` *(ditambah check/validasi aplikasi bahwa `account_category = 'cash_drawer'`)* |
| **6. Relasi** | `N:1` ke `outlets`, `users` (Kasir), `operational_accounts` (Laci Kasir); `1:N` ke `transactions`, `ledger_entries` (`shift_id`) |
| **7. Mandatory vs Optional** | **Mandatory:** `id`, `business_id`, `outlet_id`, `cashier_user_id`, `cash_drawer_account_id`, `shift_label`, `status`, `opened_at`, `opening_cash`, `total_cash_in`, `total_cash_out`, `expected_cash`, `reconciliation_result`, `owner_review_status`, `created_at`, `updated_at`. **Optional:** `schedule_id`, `scheduled_end_at`, `closed_at`, `actual_cash`, `variance`, `variance_note`, `reviewed_by_user_id`, `reviewed_at`, `owner_review_note`. |
| **8. Unique Constraints** | - `UQ(id, business_id)`<br>- **`UQ(id, business_id, cashier_user_id, outlet_id)`** *(target 4-column composite FK dari `transactions` — ISSUE 03)*<br>- **`UQ(id, business_id, outlet_id)`** *(target composite FK opsional dari `ledger_entries`)*<br>- **Partial `UQ(cashier_user_id) WHERE status = 'open'`** *(1 Kasir maks 1 shift terbuka)*<br>- **Partial `UQ(cash_drawer_account_id) WHERE status = 'open'`** *(1 laci kasir fisik hanya boleh dipakai oleh 1 shift aktif pada saat bersamaan — mencegah 2 kasir memutasi laci yang sama)* |
| **9. Check Constraints** | - `CHECK (status IN ('open', 'closed'))`<br>- `CHECK (opening_cash >= 0 AND total_cash_in >= 0 AND total_cash_out >= 0)`<br>- `CHECK (expected_cash = opening_cash + total_cash_in - total_cash_out)`<br>- `CHECK (status <> 'closed' OR (closed_at IS NOT NULL AND actual_cash IS NOT NULL AND variance = actual_cash - expected_cash))`<br>- `CHECK (status <> 'closed' OR variance = 0 OR (variance_note IS NOT NULL AND length(trim(variance_note)) > 0))` *(menjamin `BR-020`)* |
| **10. Index Requirements** | Index `(business_id, outlet_id, status, opened_at DESC)`, `(cashier_user_id, opened_at DESC)`, partial index `(scheduled_end_at) WHERE status = 'open'` *(deteksi overdue cepat)* |
| **11. Tenant Isolation & Traceability Kas (ISSUE 04)** | `CASHIER` membuka & menutup shift miliknya tanpa menunggu `OWNER`. Seluruh perubahan `total_cash_in`, `total_cash_out`, dan `expected_cash` **wajib** berasal dari baris `ledger_entries` yang bertaut `shift_id` pada `cash_drawer_account_id` tersebut (lihat Sub-bab 9.4). |
| **12–13. Audit & Lifecycle** | Pembukaan, penutupan, catatan selisih, dan tinjauan Owner tercatat di `audit_logs`. Shift `closed` bersifat **immutable** untuk nilai kas & transaksi. |

#### Entitas 16 & 17: `shift_schedules` dan `shift_change_requests`
| Aspek Desain | `shift_schedules` | `shift_change_requests` |
| :--- | :--- | :--- |
| **2. Tujuan** | Jadwal shift kerja karyawan per tanggal oleh Owner (`FR-EMP-002`). | Pengajuan izin/tukar shift oleh Kasir dan keputusan Owner (`CashierManagementView` Tab 4). |
| **3. Field / Atribut** | `id`, `business_id`, `outlet_id`, `employee_id`, `schedule_date`, `shift_template_name`, `start_time`, `end_time`, `schedule_type` (`'regular' \| 'off' \| 'leave' \| 'holiday'`), `notes`, `status` (`'scheduled' \| 'cancelled'`), `created_by_user_id`, `created_at`, `updated_at` | `id`, `business_id`, `outlet_id`, `employee_id`, `target_schedule_id`, `request_type` (`'izin' \| 'pergantian_shift'`), `target_date`, `target_shift_label`, `reason`, `substitute_employee_id`, `status` (`'pending' \| 'approved' \| 'rejected'`), `reviewed_by_user_id`, `reviewed_at`, `owner_notes`, `created_at`, `updated_at` |
| **4–5. PK & Composite FK** | PK `id`; `UQ(id, business_id)`. FK: `business_id`, `(outlet_id, business_id) -> outlets`, `(employee_id, business_id) -> employees`, `(created_by_user_id, business_id) -> users`. | PK `id`; FK: `business_id`, `(outlet_id, business_id) -> outlets`, `(employee_id, business_id) -> employees`, `(substitute_employee_id, business_id) -> employees`, `(target_schedule_id, business_id) -> shift_schedules`, `(reviewed_by_user_id, business_id) -> users`. |
| **8–9. Unique & Check** | `CHECK (schedule_type IN ('regular','off','leave','holiday') AND status IN ('scheduled','cancelled'))`; shift lintas tengah malam memakai `start_at`/`end_at` TIMESTAMPTZ atau `end_time <> start_time`. | `CHECK (request_type IN ('izin', 'pergantian_shift') AND status IN ('pending', 'approved', 'rejected'))` |
| **10–13. Lainnya** | Index `(business_id, outlet_id, schedule_date)`, `(employee_id, schedule_date)`. Kasir hanya membaca jadwal miliknya (`FR-EMP-003`). Perubahan tercatat di `audit_logs` (`FR-EMP-005`). | Index `(business_id, status, created_at DESC)`, `(employee_id)`. Immutable pasca `approved`/`rejected`. |

---

### 7.6 Domain F: Financial Accounting & General Ledger

#### Entitas 18: `chart_of_accounts`
| Aspek Desain | Spesifikasi |
| :--- | :--- |
| **1. Nama Entitas** | `chart_of_accounts` |
| **2–13. Spesifikasi Lengkap** | Bagan akun akuntansi per `business_id`: `id` (UUID), `business_id`, `code`, `name`, `account_type` (`'asset' \| 'liability' \| 'equity' \| 'revenue' \| 'expense'`), `normal_balance` (`'debit' \| 'credit'`), `is_system_account`, `is_active`, `created_at`, `updated_at`. FK `business_id -> businesses.id`. `UQ(business_id, code)`, `UQ(id, business_id)`. Index `(business_id, account_type, is_active)`. Hanya diakses/dikelola `OWNER`; non-deletable bila pernah dirujuk `ledger_entries`. |

#### Entitas 19: `journal_entries` *(Direvisi — ISSUE 05 & ISSUE 07)*
| Aspek Desain | Spesifikasi |
| :--- | :--- |
| **1. Nama Entitas** | `journal_entries` |
| **2. Tujuan & Tanggung Jawab** | Header pembukuan double-entry **100% immutable / append-only**. Menjamin tidak ada perubahan atau penghapusan histori akuntansi; setiap koreksi atau pembatalan dilakukan dengan membuat **record jurnal pembalik baru** (`entry_kind = 'reversal'`). |
| **3. Field / Atribut** | `id`, `business_id`, `outlet_id`, `journal_number`, `entry_date`, **`entry_kind` (`'standard' \| 'reversal' \| 'adjustment'`)**, `source_type` (`'transaction' \| 'transaction_reversal' \| 'internal_transfer' \| 'internal_transfer_reversal' \| 'operational_income' \| 'operational_expense' \| 'operational_cash_flow_reversal' \| 'debt_creation' \| 'debt_settlement' \| 'receivable_creation' \| 'receivable_settlement' \| 'reconciliation_adjustment' \| 'opening_balance'`), `source_id`, `reverses_journal_id`, `description`, `total_debit`, `total_credit`, **`status` (`'posted'` — konstan immutable!)**, `posted_by_user_id`, `posted_at`, `created_at` |
| **4. Primary Key** | `id` (UUID) |
| **5. Foreign Key** | `business_id -> businesses.id`, `(outlet_id, business_id) -> outlets(id, business_id)`, **`(reverses_journal_id, business_id) -> journal_entries(id, business_id)`** *(ISSUE 05: menjaga isolasi `business_id` pada relasi reversal!)*, `(posted_by_user_id, business_id) -> users(id, business_id)` |
| **6. Relasi** | `1:N` ke `ledger_entries` (minimal 2 baris); `0..1:0..1` self-relation via `reverses_journal_id`; dirujuk oleh entitas sumber transaksi/kas/utang/rekonsiliasi |
| **7. Mandatory vs Optional** | **Mandatory:** `id`, `business_id`, `journal_number`, `entry_date`, `entry_kind`, `source_type`, `source_id`, `description`, `total_debit`, `total_credit`, `status`, `posted_by_user_id`, `posted_at`, `created_at`. **Optional:** `outlet_id`, `reverses_journal_id` *(wajib bila `entry_kind = 'reversal'`)*. |
| **8. Unique Constraints** | `UQ(id, business_id)`, `UQ(business_id, journal_number)`, **Partial `UQ(reverses_journal_id) WHERE reverses_journal_id IS NOT NULL`** *(1 jurnal asli tidak boleh dibalik lebih dari sekali!)* |
| **9. Check Constraints & Trigger (ISSUE 05, ISSUE 07)** | - `CHECK (status = 'posted')`<br>- `CHECK (entry_kind IN ('standard', 'reversal', 'adjustment'))`<br>- `CHECK (total_debit = total_credit AND total_debit > 0)`<br>- `CHECK ((entry_kind = 'reversal' AND reverses_journal_id IS NOT NULL AND reverses_journal_id <> id) OR (entry_kind <> 'reversal' AND reverses_journal_id IS NULL))`<br>- **PostgreSQL Deferred Constraint Trigger (`DEFERRABLE INITIALLY DEFERRED`):** Memvalidasi saat `COMMIT` bahwa terdapat `>= 2` baris `ledger_entries`, minimal `1` debit, minimal `1` kredit, `SUM(debit) = total_debit`, dan `SUM(credit) = total_credit`. |
| **10. Index Requirements** | Index `(business_id, entry_date DESC)`, `(business_id, source_type, source_id)`, `(reverses_journal_id)` |
| **11. Tenant Isolation** | Hanya dapat dilihat oleh `OWNER` (`BR-024`); dibuat otomatis oleh layanan backend (`BR-014`). |
| **12–13. Audit & Lifecycle** | **Strictly Append-only / Immutable.** Dilarang `UPDATE` maupun `DELETE` pada level aplikasi maupun role DB. Status "apakah jurnal sudah dibalik" diketahui secara derivatif dari keberadaan child row pada `reverses_journal_id`. |

#### Entitas 20: `ledger_entries` *(Direvisi — ISSUE 02, ISSUE 04, ISSUE 07)*
| Aspek Desain | Spesifikasi |
| :--- | :--- |
| **1. Nama Entitas** | `ledger_entries` |
| **2. Tujuan & Tanggung Jawab** | Sumber kebenaran historis absolut atas seluruh perubahan saldo COA & akun dana operasional (`FR-FIN-007`), sekaligus sumber audit mutasi kas laci per shift (`shift_id`). |
| **3. Field / Atribut** | `id`, `business_id`, `outlet_id`, `journal_entry_id`, `coa_account_id`, `operational_account_id`, **`shift_id`** *(nullable FK ke `shifts` khusus mutasi yang menyentuh `cash_drawer`)*, `entry_side` (`'debit' \| 'credit'`), `amount`, `running_balance_after`, `description`, `occurred_at`, `created_at` |
| **4. Primary Key** | `id` (UUID) |
| **5. Foreign Key** | `(journal_entry_id, business_id) -> journal_entries(id, business_id)`, `(coa_account_id, business_id) -> chart_of_accounts(id, business_id)`, `(operational_account_id, business_id) -> operational_accounts(id, business_id)`, **`(shift_id, business_id, outlet_id) -> shifts(id, business_id, outlet_id)`** *(ISSUE 04)* |
| **6. Relasi** | `N:1` ke `journal_entries`, `chart_of_accounts`, `operational_accounts`, `shifts` |
| **7. Mandatory vs Optional** | **Mandatory:** `id`, `business_id`, `journal_entry_id`, `coa_account_id`, `entry_side`, `amount`, `occurred_at`, `created_at`. **Optional:** `outlet_id`, `operational_account_id`, `shift_id`, `running_balance_after`, `description`. |
| **8. Unique Constraints** | PK `id` |
| **9. Check Constraints** | - `CHECK (entry_side IN ('debit', 'credit'))`<br>- `CHECK (amount > 0)`<br>- `CHECK (operational_account_id IS NULL OR running_balance_after IS NOT NULL)`<br>- `CHECK (shift_id IS NULL OR (operational_account_id IS NOT NULL AND outlet_id IS NOT NULL))` *(mutasi shift selalu tertaut akun laci & outlet)* |
| **10. Index Requirements** | `(operational_account_id, occurred_at DESC)`, `(coa_account_id, occurred_at DESC)`, `(shift_id, entry_side)` *(kalkulasi cepat mutasi shift)*, `(journal_entry_id)` |
| **11. Tenant Isolation & RBAC** | `OWNER` mengakses penuh; `CASHIER` diblokir dari buku besar bank, saldo digital, dan brankas (`BR-024`), sementara akses read-only ke detail mutasi laci sendiri vs ringkasan mengikuti `OD-008`. |
| **12–13. Audit & Lifecycle** | **Strictly Append-only / Immutable.** Penambahan terjadi atomik dalam `$transaction` bersamaan dengan `operational_accounts` row lock (`SELECT ... FOR UPDATE`). |

#### Entitas 21: `operational_cash_flows`
| Aspek Desain | Spesifikasi |
| :--- | :--- |
| **1. Nama Entitas** | `operational_cash_flows` |
| **2. Tujuan & Tanggung Jawab** | Pemasukan non-transaksi dan pengeluaran operasional (`FR-FIN-008`) oleh Owner, terhubung ke `operational_account_id` dan `journal_entry_id`. *(Pengajuan modal/pengeluaran oleh Kasir tetap terbuka pada `OD-013`).* |
| **3. Field / Atribut** | `id`, `business_id`, `outlet_id`, `flow_type` (`'income' \| 'expense'`), `category_name`, `operational_account_id`, `counterpart_coa_id`, `amount`, `description`, `receipt_attachment_url`, `occurred_at`, `status` (`'posted' \| 'reversed'`), `journal_entry_id`, `reversal_journal_entry_id`, `idempotency_key`, `created_by_user_id`, `created_at` |
| **4–13. PK, Composite FK & Lainnya** | PK `id`. Composite FK berpasangan `business_id` ke `outlets`, `operational_accounts`, `chart_of_accounts`, `journal_entries` (asal & reversal), `users`. `UQ(business_id, idempotency_key)`. `CHECK (amount > 0 AND flow_type IN ('income', 'expense') AND status IN ('posted', 'reversed'))`. Bila mengenai `cash_drawer` shift aktif, baris `ledger_entries` terkait wajib mengisi `shift_id` (ISSUE 04). Non-deletable; pembatalan lewat reversal journal baru. |

---

### 7.7 Domain G: Debt & Receivables *(Direvisi — Outstanding Atomik & Computed Overdue)*

#### Entitas 22: `debts_receivables`
| Aspek Desain | Spesifikasi |
| :--- | :--- |
| **1. Nama Entitas** | `debts_receivables` |
| **2. Tujuan & Tanggung Jawab** | Catatan kewajiban (`debt`) dan hak tagih (`receivable`) bisnis terpisah dari kas (`FR-DAR-001..008`, `BR-015`). Menjaga `original_amount` utuh sepanjang waktu. |
| **3. Field / Atribut** | `id`, `business_id`, `outlet_id`, `record_number`, `record_type` (`'debt' \| 'receivable'`), `category` *(pending `OD-007`)*, `counterparty_name`, `counterparty_contact`, `original_amount`, `outstanding_amount` *(materialized saldo tersisa, diperbarui atomik bersama `debt_receivable_settlements`)*, `recorded_date`, `due_date`, **`settlement_status` (`'unpaid' \| 'partial' \| 'paid'`)**, `notes`, `initial_journal_entry_id`, `created_by_user_id`, `created_at`, `updated_at` *(Catatan: kondisi **`overdue`** dihitung dinamis di query/API bila `due_date IS NOT NULL AND due_date < CURRENT_DATE AND outstanding_amount > 0`, bukan disimpan sebagai status yang berisiko basi!)* |
| **4–5. PK & FK** | PK `id`; FK: `business_id`, `(outlet_id, business_id)`, `(initial_journal_entry_id, business_id)`, `(created_by_user_id, business_id)`. |
| **8–9. Unique & Check Constraints** | `UQ(id, business_id)`, `UQ(business_id, record_number)`. `CHECK (record_type IN ('debt', 'receivable'))`; `CHECK (original_amount > 0)`; `CHECK (outstanding_amount >= 0 AND outstanding_amount <= original_amount)`; **`CHECK ((outstanding_amount = 0 AND settlement_status = 'paid') OR (outstanding_amount = original_amount AND settlement_status = 'unpaid') OR (outstanding_amount > 0 AND outstanding_amount < original_amount AND settlement_status = 'partial'))`** *(menjamin 100% tidak ada kontradiksi antara `outstanding_amount` dan `settlement_status`!)*. |
| **10–13. Index, RBAC & Lifecycle** | Index `(business_id, record_type, settlement_status, due_date)`. **Strictly `OWNER` only (`BR-024`)**. Non-deletable bila sudah punya settlement/jurnal. |

#### Entitas 23: `debt_receivable_settlements`
| Aspek Desain | Spesifikasi |
| :--- | :--- |
| **1. Nama Entitas** | `debt_receivable_settlements` |
| **2–13. Spesifikasi Lengkap** | Riwayat pembayaran utang atau penerimaan piutang bertahap maupun penuh (`FR-DAR-003..009`). Field: `id`, `business_id`, `debt_receivable_id`, `operational_account_id`, `settlement_amount`, `outstanding_after`, `settlement_date`, `reference_note`, `journal_entry_id`, `idempotency_key`, `created_by_user_id`, `created_at`. Composite FK berpasangan `business_id` ke semua tabel parent. `UQ(business_id, idempotency_key)`. `CHECK (settlement_amount > 0 AND outstanding_after >= 0)`. Saat insert, service NestJS **mengunci baris `debts_receivables` dengan `SELECT ... FOR UPDATE`**, memvalidasi `settlement_amount <= current_outstanding`, menghitung `outstanding_after`, memperbarui `debts_receivables.outstanding_amount` + `settlement_status`, serta memposting jurnal dalam satu `$transaction`. Strictly `OWNER` & immutable. |

---

### 7.8 Domain H: Reconciliation *(Direvisi — Konsistensi Status & Agregasi Sesi)*

#### Entitas 24: `reconciliation_sessions`
| Aspek Desain | Spesifikasi |
| :--- | :--- |
| **1. Nama Entitas** | `reconciliation_sessions` |
| **2. Tujuan & Tanggung Jawab** | Sesi pemeriksaan keseluruhan dana atau sebagian akun yang dimulai fleksibel kapan saja oleh Owner (`FR-REC-001..009`, `BR-021..022`). |
| **3. Field / Atribut** | `id`, `business_id`, `outlet_id`, `session_code`, `initiated_by_user_id`, `scope_type` (`'all_accounts' \| 'selected_accounts'`), `period_reference_note`, `started_at`, `completed_at`, `status` (`'in_progress' \| 'completed'`), `summary_notes`, `created_at`, `updated_at` *(Catatan Agregasi: **`total_expected_balance`, `total_actual_balance`, dan `total_variance` dihitung secara agregat langsung dari `SUM(...)` pada `reconciliation_items`** — tidak disimpan duplikat di header agar tidak terjadi selisih sinkronisasi antar-header dan item!)* |
| **4–13. PK, FK, Constraints & Lifecycle** | PK `id`; `UQ(id, business_id)`, `UQ(business_id, session_code)`. FK berpasangan `business_id` ke `businesses`, `outlets`, `users`. `CHECK (scope_type IN ('all_accounts', 'selected_accounts') AND status IN ('in_progress', 'completed'))`; `CHECK ((status = 'in_progress' AND completed_at IS NULL) OR (status = 'completed' AND completed_at IS NOT NULL))`. Hanya `OWNER`. **Menyelesaikan sesi TIDAK mengubah saldo buku** (`FR-REC-007`). Sesi hanya boleh diselesaikan jika seluruh `reconciliation_items`-nya telah memiliki `actual_balance IS NOT NULL`. |

#### Entitas 25: `reconciliation_items`
| Aspek Desain | Spesifikasi |
| :--- | :--- |
| **1. Nama Entitas** | `reconciliation_items` |
| **2. Tujuan & Tanggung Jawab** | Snapshot `expected_balance` per akun saat sesi dimulai, input `actual_balance`, selisih, alasan selisih, status tindak lanjut, dan tautan opsional ke jurnal penyesuaian terpisah (`FR-REC-008`, `BR-022`). |
| **3. Field / Atribut** | `id`, `business_id`, `reconciliation_session_id`, `operational_account_id`, `expected_balance`, `actual_balance`, `variance`, `variance_note`, `follow_up_status` (`'pending_check' \| 'matched' \| 'pending_action' \| 'explained' \| 'adjusted'`), `adjustment_journal_entry_id`, `adjusted_by_user_id`, `adjusted_at`, `created_at`, `updated_at` |
| **4–8. PK, FK & Unique** | PK `id`; composite FK berpasangan `business_id` ke `reconciliation_sessions`, `operational_accounts`, `journal_entries`, `users`. `UQ(reconciliation_session_id, operational_account_id)`. |
| **9. Check Constraints (Anti-Kontradiksi)** | - `CHECK ((actual_balance IS NULL AND variance IS NULL) OR (actual_balance IS NOT NULL AND variance = actual_balance - expected_balance))`<br>- `CHECK (follow_up_status IN ('pending_check', 'matched', 'pending_action', 'explained', 'adjusted'))`<br>- `CHECK (follow_up_status <> 'pending_check' OR actual_balance IS NULL)`<br>- `CHECK (follow_up_status <> 'matched' OR (actual_balance IS NOT NULL AND variance = 0 AND adjustment_journal_entry_id IS NULL))`<br>- `CHECK (follow_up_status <> 'pending_action' OR (actual_balance IS NOT NULL AND variance <> 0 AND adjustment_journal_entry_id IS NULL))`<br>- `CHECK (follow_up_status <> 'explained' OR (actual_balance IS NOT NULL AND variance <> 0 AND variance_note IS NOT NULL AND length(trim(variance_note)) > 0 AND adjustment_journal_entry_id IS NULL))`<br>- `CHECK (follow_up_status <> 'adjusted' OR (actual_balance IS NOT NULL AND variance <> 0 AND variance_note IS NOT NULL AND length(trim(variance_note)) > 0 AND adjustment_journal_entry_id IS NOT NULL AND adjusted_by_user_id IS NOT NULL AND adjusted_at IS NOT NULL))` |
| **10–13. Lainnya** | Index `(reconciliation_session_id)`, `(operational_account_id)`. Penyesuaian saldo hanya melalui tindakan eksplisit terpisah Owner pasca-pemeriksaan (`FR-REC-008`). |

---

### 7.9 Domain I: Audit Log, Notifications & Priority Config

#### Entitas 26: `notifications`
| Aspek Desain | Spesifikasi |
| :--- | :--- |
| **1. Nama Entitas** | `notifications` |
| **2–13. Spesifikasi Lengkap** | PK `id`, FK `(recipient_user_id, business_id) -> users(id, business_id)`. Field: `category`, `title`, `body`, `lockscreen_safe_summary` *(tanpa PII/no. rekening sesuai `FR-NOT-007`)*, `reference_entity_type`, `reference_entity_id`, `deep_link_route`, `is_read`, `read_at`, `fcm_delivery_status` (`'pending' \| 'sent' \| 'failed' \| 'skipped'`), `fcm_sent_at`, `fcm_error_message`, `created_at`. Index `(recipient_user_id, is_read, created_at DESC)`. Status baca dikelola terpisah per user; notifikasi tetap tersimpan bila FCM gagal (`NFR-REL-01`). |

#### Entitas 27: `audit_logs`
| Aspek Desain | Spesifikasi |
| :--- | :--- |
| **1. Nama Entitas** | `audit_logs` |
| **2–13. Spesifikasi Lengkap** | PK `id` (UUID/BIGINT identity). FK `business_id -> businesses.id` *(tetap utuh walau aktor/outlet nonaktif)*. Field: `outlet_id`, `actor_user_id`, `actor_role`, `action`, `entity_type`, `entity_id`, `result` (`'success' \| 'denied' \| 'failure'`), `before_data` *(sanitasi)*, `after_data` *(sanitasi)*, `metadata` *(IP, device_id, user_agent, request_id, reason)*, `created_at` (UTC). Index `(business_id, created_at DESC)`, `(business_id, entity_type, entity_id, created_at DESC)`, `(actor_user_id, created_at DESC)`, `(action, created_at DESC)`. **Strictly Append-only**, hanya dibaca `OWNER`. |

#### Entitas 28: `priority_rule_settings`
| Aspek Desain | Spesifikasi |
| :--- | :--- |
| **1. Nama Entitas** | `priority_rule_settings` |
| **2–13. Spesifikasi Lengkap** | PK `id`, FK `business_id -> businesses.id` (`UQ(business_id)`), `(updated_by_user_id, business_id) -> users(id, business_id)`. Field parameter ambang prioritas (`min_cash_drawer_threshold`, `cash_variance_alert_threshold`, `large_amount_threshold`, `sla_threshold_minutes`), `updated_at`. Hanya dikelola `OWNER` dan perubahan tercatat di `audit_logs`. |

---

## 8. Entity Relationship Requirements

### 8.1 Audit Relasi & Composite Foreign Keys (Isolasi Lintas Tenant)
Seluruh relasi bisnis menggunakan **Composite Foreign Keys `(target_id, business_id)`** (atau `(shift_id, business_id, cashier_user_id, outlet_id)` pada `transactions`) agar PostgreSQL menolak keras setiap relasi silang antar-bisnis:

| Relasi | Kardinalitas | Mekanisme Pengaman Relasional |
| :--- | :--- | :--- |
| `businesses` → seluruh entitas bisnis | `1 : N` | Kolom `business_id` wajib (`NOT NULL`) di seluruh 27 tabel turunannya. |
| `outlets` → `employees`, `shifts`, `shift_schedules`, `transactions`, `operational_accounts`, dll. | `1 : N` | Composite FK `(outlet_id, business_id) -> outlets(id, business_id)`. |
| `shifts` → `transactions` *(ISSUE 03)* | `1 : N` | **4-Column Composite FK** `(shift_id, business_id, cashier_user_id, outlet_id) -> shifts(id, business_id, cashier_user_id, outlet_id)` + `SELECT ... FOR UPDATE` saat posting. |
| `shifts` → `ledger_entries` *(ISSUE 04)* | `1 : N` | Composite FK `(shift_id, business_id, outlet_id) -> shifts(id, business_id, outlet_id)` untuk seluruh mutasi akun `cash_drawer`. |
| `users` → `user_sessions` → `fcm_device_tokens` | `1 : N` (`1` aktif) | Partial `UQ(user_id) WHERE is_active = true AND revoked_at IS NULL`; `fcm_device_tokens` mengacu `(session_id, business_id)`. |
| `journal_entries` ↔ `journal_entries` *(ISSUE 05)* | `1 : 0..1` (reversal) | Composite FK `(reverses_journal_id, business_id) -> journal_entries(id, business_id)` + Partial `UQ(reverses_journal_id) WHERE reverses_journal_id IS NOT NULL`. |
| `journal_entries` → `ledger_entries` *(ISSUE 07)* | `1 : N` (min 2 baris) | Composite FK `(journal_entry_id, business_id)` + PostgreSQL deferred constraint trigger saat commit. |
| `transactions` ↔ `transactions` (replacement) | `1 : 0..1` | Composite FK `(reversed_from_transaction_id, business_id) -> transactions(id, business_id)`. |

### 8.2 Penjaminan Integritas Referensi Polimorfik
Dua lokasi dalam desain memakai pola `type + id`:
1. **`journal_entries.source_type` + `source_id`:**
   - **Lapisan DB (Inverse FK):** Setiap tabel sumber yang dapat menghasilkan jurnal (`transactions`, `account_transfers`, `operational_cash_flows`, `debt_receivable_settlements`, `debts_receivables.initial_journal_entry_id`, `reconciliation_items.adjustment_journal_entry_id`) memegang Foreign Key bertipe **eksplisit & composite** ke `journal_entries(id, business_id)`.
   - **Lapisan Layanan & Konsistensi:** Hanya `LedgerPostingService` dalam satu `$transaction` yang boleh membuat `journal_entries`, serta dapat diverifikasi melalui pengecekan/trigger bahwa `source_id` valid pada tabel target sesuai `source_type` dan `business_id`.
2. **`notifications.reference_entity_type` + `reference_entity_id`:**
   - Tidak memicu FK native PostgreSQL karena bersifat navigasi UI (*deep-link*) ke tabel heterogen (`shift`, `transaction`, `correction_request`, `debt_receivable`).
   - Karena data operasional resmi tidak pernah di-hard-delete, target referensi tetap ada. Endpoint pembacaan saat pengguna mengklik notifikasi **tetap memvalidasi otorisasi role + `business_id` + kepemilikan** terhadap target entity dan menyediakan *graceful fallback* jika target tidak dapat diakses.

### 8.3 Conceptual ERD (Mermaid)
> **Peringatan Penting:** Diagram ini adalah **Conceptual ERD** revisi v0.2 untuk validasi hubungan antar-entitas, **bukan Prisma schema final**.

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

    SHIFTS ||--o{ TRANSACTIONS : "composite_4col_mengikat"
    SERVICE_TYPES ||--o{ SERVICE_FEE_HISTORIES : "riwayat_tarif"
    SERVICE_TYPES ||--o{ TRANSACTIONS : "jenis_layanan"
    OPERATIONAL_ACCOUNTS ||--o{ TRANSACTIONS : "penerima_fee_transfer_opsional"
    TRANSACTIONS ||--o| TRANSACTION_DETAILS : "rincian"
    TRANSACTIONS ||--o{ TRANSACTION_CORRECTION_REQUESTS : "diajukan_koreksi"

    CHART_OF_ACCOUNTS ||--o| OPERATIONAL_ACCOUNTS : "memetakan_1_ke_1"
    JOURNAL_ENTRIES ||--o| JOURNAL_ENTRIES : "membalik_via_reverses_journal_id"
    JOURNAL_ENTRIES ||--o{ LEDGER_ENTRIES : "minimal_2_baris_seimbang"
    CHART_OF_ACCOUNTS ||--o{ LEDGER_ENTRIES : "dibukukan_ke"
    OPERATIONAL_ACCOUNTS ||--o{ LEDGER_ENTRIES : "memutasi_saldo"
    SHIFTS ||--o{ LEDGER_ENTRIES : "mutasi_kas_laci_shift"

    TRANSACTIONS ||--o| JOURNAL_ENTRIES : "posting_dan_reversal"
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

### 9.1 Sumber Kebenaran Saldo & Pembukuan Saldo Awal (ISSUE 02)
1. **Sumber Kebenaran Tunggal:** `ledger_entries` (yang terikat pada `journal_entries` berstatus `'posted'`) adalah **sumber kebenaran historis absolut** saldo setiap akun akuntansi dan `operational_accounts`.
2. **Peran `current_balance`:** Kolom `operational_accounts.current_balance` adalah **saldo tersimpan (*cached balance*)** untuk mempercepat pembacaan dashboard, cek likuiditas, dan validasi transaksi, **bukan** angka independen yang boleh diubah langsung.
3. **Pembukuan Saldo Awal:** Setiap `operational_accounts` baru dengan `opening_balance > 0` wajib membukukan jurnal `source_type = 'opening_balance'` (Debit Akun Dana Aset terkait, Kredit Modal/Ekuitas Awal) sehingga total akumulasi `ledger_entries` sejak awal sama persis dengan `current_balance`.
4. **Peran `running_balance_after`:** Dipertahankan pada `ledger_entries` (ketika `operational_account_id IS NOT NULL`) khusus untuk kebutuhan fungsional tampilan Mutasi Rekening yang terpaginasi cepat tanpa menghitung ulang `SUM()` dari awal waktu. Nilainya dihitung secara deterministik tepat setelah row `operational_accounts` dikunci (`SELECT ... FOR UPDATE`).
5. **Mekanisme Pencegahan Selisih:** (a) Pembaruan `current_balance` & penambahan `journal_entries` + `ledger_entries` hanya terjadi via satu service terpusat (`LedgerPostingService`) di dalam `prisma.$transaction`, (b) Locking deterministik berdasarkan urutan `account_id` + `version` check mencegah *lost update* & *deadlock*, (c) Tugas audit integritas berkala dapat memverifikasi invariant `operational_accounts.current_balance == SUM(signed ledger_entries)`.

### 9.2 Validasi Double-Entry Dua Lapis (ISSUE 07)
Integritas `Total Debit = Total Credit` dijaga oleh **dua lapisan yang saling melengkapi**:
1. **Lapisan Aplikasi (NestJS):** `LedgerPostingService` memvalidasi setiap array baris buku besar sebelum menyentuh DB (`lines.length >= 2`, terdapat minimal 1 `'debit'` dan 1 `'credit'`, `SUM(debit) === SUM(credit) === journal.total_debit`, tidak ada nominal `<= 0`).
2. **Lapisan Database (PostgreSQL Deferred Constraint Trigger):**
   - Trigger bertipe **`CONSTRAINT TRIGGER ... AFTER INSERT OR UPDATE OR DELETE ... DEFERRABLE INITIALLY DEFERRED`** dipasang pada `journal_entries` dan `ledger_entries`.
   - Karena dievaluasi saat transaksi akan di-`COMMIT`, aplikasi bebas menyisipkan header `journal_entries` terlebih dahulu lalu menyisipkan seluruh baris `ledger_entries` dalam satu `$transaction`, dan PostgreSQL akan menolak `COMMIT` jika pada akhir transaksi: jumlah baris ledger `< 2`, tidak ada debit/kredit, `SUM(debit) <> SUM(credit)`, atau `SUM(debit) <> journal_entries.total_debit`.

### 9.3 Immutability Jurnal & Mekanisme Reversal (ISSUE 05)
- `journal_entries` dan `ledger_entries` bersifat **100% Append-Only / Immutable**. Status `journal_entries` hanya bernilai `'posted'` dan **tidak pernah di-`UPDATE`** menjadi `'reversed'`.
- Apabila transaksi operasional dibatalkan/dikoreksi (`FR-TRX-010..012`, `BR-018`):
  1. Sistem membuat record `journal_entries` **baru** (`entry_kind = 'reversal'`, `reverses_journal_id = original_journal_id`, terproteksi composite FK & unique partial index sehingga 1 jurnal maksimal dibalik 1 kali) beserta `ledger_entries` dengan sisi Debit-Kredit berlawanan.
  2. Status pada entitas operasional (`transactions.status`) diperbarui menjadi `'reversed'` (sesuai terminologi siklus hidup PRD Bab 8.2) tanpa mengubah atau menghapus baris `journal_entries` aslinya.

### 9.4 Integritas Mutasi Kas Laci Shift (ISSUE 04)
- Setiap mutasi yang menyentuh `operational_accounts` bertipe `'cash_drawer'` saat shift berjalan (meliputi: komponen tunai transaksi sesuai `OD-006`, fee metode `'cash'`, penambahan kas dari `main_cash`, pengambilan kas dari laci ke brankas/bank, pengeluaran operasional laci yang diizinkan, maupun reversal tunai) **wajib memposting baris `ledger_entries` dengan mengisi `shift_id` shift yang sedang terbuka** pada laci tersebut.
- Rumus shift pada `shifts`:
  `expected_cash = opening_cash + total_cash_in - total_cash_out`
  di mana `opening_cash` berasal dari saldo awal saat shift dibuka, `total_cash_in` merupakan total mutasi **Debit** (`cash_drawer` adalah akun Aset) pada `ledger_entries` ber-`shift_id` tersebut, dan `total_cash_out` merupakan total mutasi **Kredit** pada `ledger_entries` ber-`shift_id` tersebut.
- **Pembatasan Akuntansi Layanan (`OD-006`):** `principal_amount` transaksi BRILink **tidak boleh** secara otomatis dianggap seluruhnya pemasukan/pengeluaran laci kasir; setiap layanan mengikuti aturan pemetaan debit-kredit yang disepakati pada `OD-006` (mis. *Setor Tunai* menambah kas laci & mengurangi saldo bank agen, sedangkan *Tarik Tunai* mengurangi kas laci & menambah saldo bank agen).

### 9.5 Concurrency Control Transaksi vs Penutupan Shift (ISSUE 03)
- Foreign key 4-kolom `(shift_id, business_id, cashier_user_id, outlet_id)` menjamin kesesuaian identitas kepemilikan, namun **tidak bisa menjamin status `shifts.status = 'open'`** saat transaksi masuk bersamaan dengan penutupan shift.
- Oleh karena itu, baik prosedur **Posting Transaksi (`postTransaction`)** maupun **Penutupan Shift (`closeShift`)** wajib memulai `$transaction` dengan mengunci baris shift target menggunakan **`SELECT ... FROM shifts WHERE id = :shiftId AND business_id = :businessId FOR UPDATE`** (sebelum mengunci `operational_accounts`).
  - Jika `postTransaction` mendapat lock lebih dulu dan melihat `status = 'open'`, transaksi selesai & memperbarui `total_cash_in`/`out` sebelum `closeShift` menghitung `expected_cash`.
  - Jika `closeShift` mendapat lock lebih dulu dan mengubah `status = 'closed'`, maka `postTransaction` akan melihat `status = 'closed'` setelah lock dilepas dan menolak permintaan secara aman (*HTTP 409 Conflict*).

---

## 10. Security & Data Isolation Requirements

> **Catatan Sumber:** Karena file `BRILink_POS_Security_Architecture_v0.1.docx` tidak ditemukan di repository, kontrol berikut bersumber dari `PRD v.2.docx` dan ketentuan eksplisit Task 04.1; parameter detail yang belum dapat diverifikasi ditandai pada `OD-SEC-01`.

| Area Keamanan | Kebutuhan & Mekanisme Penegakan |
| :--- | :--- |
| **RBAC 2 Peran (`OWNER` & `CASHIER`)** | Hanya 2 role aktif di `users.role` (`CHECK` constraint menolak role lain). Owner dilarang input transaksi kasir (`BR-002`); Kasir diblokir dari dashboard, keuangan keseluruhan, utang-piutang, rekonsiliasi, jurnal, audit log, dan rekening/brankas (`BR-024`). |
| **Akses Terbatas Penerima Fee Kasir (ISSUE 06)** | Endpoint khusus `CASHIER` untuk pilihan transfer fee hanya memproyeksikan `{ id, name, institution_name, account_category }` untuk akun dengan `is_fee_transfer_eligible = true`, tanpa membocorkan saldo, nomor rekening, maupun mutasi. *(Pemilihan manual oleh Kasir vs 1 rekening default Owner ditandai pada `OD-FEE-02`).* |
| **Single Active Device per Akun** | Dijamin pada level database melalui partial unique index `UQ(user_id) WHERE is_active = true AND revoked_at IS NULL` pada `user_sessions`. Login device baru wajib merevoke sesi lama secara atomik. |
| **Inactivity Timeout 8 Jam** | `user_sessions.last_activity_at` dicek pada setiap refresh & permintaan API (`NOW() - last_activity_at <= 8 jam`), dengan pembaruan terkendali (throttling) agar tidak membebani I/O DB. |
| **Kebijakan MFA & Kredensial** | Login Owner dan Kasir tanpa MFA; Kasir tanpa MFA sama sekali (`CHECK` constraint); MFA Owner hanya dipakai pada alur ganti password (`owner_mfa_challenges`). Password & refresh token wajib di-hash (algoritma & kebijakan lockout menunggu `OD-SEC-01`). |
| **Append-Only Audit & Privasi Notifikasi** | `audit_logs` hanya `INSERT`, tanpa plaintext secret/password di JSON diff. `notifications.lockscreen_safe_summary` wajib bebas nomor rekening penuh dan PII nasabah (`FR-NOT-007`). |

---

## 11. Data Lifecycle & Retention

| Kategori Data | Aturan Hapus & Ubah | Mekanisme Pengelolaan |
| :--- | :--- | :--- |
| **Master & Konfigurasi** (`businesses`, `outlets`, `users`, `employees`, `operational_accounts`, `service_types`, `chart_of_accounts`, `priority_rule_settings`) | Dilarang hard delete jika pernah dirujuk data transaksional/audit | Soft-deactivate (`is_active = false` / `account_status = 'inactive'`) |
| **Transaksional Keuangan Resmi** (`transactions` posted/reversed, `transaction_details`, `transaction_correction_requests`, `shifts` closed, `account_transfers`, `operational_cash_flows`, `debts_receivables`, `debt_receivable_settlements`, `reconciliation_sessions`, `reconciliation_items`) | **Non-deletable** (tidak boleh hard delete maupun soft-delete yang menyembunyikan catatan resmi) | Koreksi hanya melalui alur reversal/adjustment baru yang bertautan; retensi arsip menunggu `OD-014` |
| **Buku Besar & Audit** (`journal_entries`, `ledger_entries`, `service_fee_histories`, `audit_logs`) | **Strictly Immutable / Append-Only** (tidak boleh `UPDATE` maupun `DELETE` di aplikasi) | Penegakan pada aplikasi + pencabutan hak `UPDATE`/`DELETE` user DB aplikasi |
| **Sesi & Token Ephemeral** (`user_sessions` revoked, `owner_mfa_challenges` expired, `fcm_device_tokens` invalid) | Boleh dibersihkan terjadwal setelah masa tunggu keamanan | Scheduled cleanup pada record kadaluwarsa; histori login utama tetap abadi di `audit_logs` |

---

## 12. Performance Requirements

- **Sizing Awal (`PRD Bab 5.3, 11.4`):** 1 outlet aktif, 5–20 pengguna bersamaan, 500–2.000 transaksi/hari (±180.000–730.000 transaksi/tahun, ±1.000–12.000 baris ledger/hari).
- **Indexing Berbasis Pola Query Nyata:** Composite index `(business_id, outlet_id, status, occurred_at DESC)` untuk analitik/dashboard; `(business_id, cashier_user_id, occurred_at DESC)` untuk daftar transaksi Kasir; `(operational_account_id, occurred_at DESC)` untuk buku mutasi; `(shift_id, entry_side)` untuk ringkasan kas laci; serta partial unique index pada `shifts` dan `user_sessions` untuk lookup O(1) shift aktif dan sesi aktif.
- **Anti Premature Optimization:** Pada skala <1 juta transaksi/tahun, PostgreSQL dengan composite index dan SQL aggregation langsung tanpa sharding, table partitioning, atau cache Redis untuk saldo keuangan sudah sangat cepat sekaligus menjamin konsistensi ACID tanpa risiko *stale balance*.

---

## 13. Backup & Recovery Requirements

1. **Automated Daily Backup + WAL PITR (`NFR-BACKUP-01`):** Backup harian otomatis disertai *Point-in-Time Recovery* disimpan terenkripsi terpisah dari server utama (*PRD Bab 11.5*).
2. **Restore Verification Drill:** Uji pemulihan berkala ke staging wajib memverifikasi lolosnya seluruh *deferred double-entry checks* dan kesamaan `current_balance` dengan `ledger_entries`.
3. **Target RTO & RPO:** Menunggu keputusan infrastruktur produksi pada `OD-014` & `OD-015`.

---

## 14. Initial Data & Seed Requirements

Script seed idempoten untuk *Agen BRILink Cahaya Cell* pada rilis awal menyiapkan:
1. 1 `businesses` (`Agen BRILink Cahaya Cell`, `business_mode = 'single_outlet'`).
2. 1 `outlets` aktif (`is_primary = true`, `is_active = true`).
3. Akun `OWNER` awal dan akun `CASHIER` terpisah (`must_change_password = true`, tanpa password/PIN default hardcoded publik seperti `'123456'`).
4. `chart_of_accounts` dasar + `operational_accounts` awal (laci kasir, kas induk, brankas fisik, rekening bank, saldo digital; akun yang memiliki saldo awal wajib membukukan `journal_entries` bertipe `'opening_balance'`).
5. Katalog `service_types` awal (menunggu `OD-004`/`OD-005`) dan `priority_rule_settings` default.

---

## 15. Data Validation & Constraints

Ringkasan batas validasi PostgreSQL vs NestJS:
- **PostgreSQL Enforces:** PK/FK composite `(id, business_id)` & 4-column FK `(shift_id, business_id, cashier_user_id, outlet_id)`, partial unique index 1 sesi aktif per user & 1 shift terbuka per kasir/laci, non-negative/positive money checks, conditional `fee_payment_method`/`fee_recipient_account_id` checks, conditional `variance_note` saat shift tutup/rekonsiliasi selesai, consistency check `debts_receivables.settlement_status`, serta *deferred constraint trigger* keseimbangan `journal_entries` & `ledger_entries`.
- **NestJS Enforces:** RBAC endpoint + proyeksi DTO aman bagi Kasir, validasi `overdue` dinamis dari `due_date`/`scheduled_end_at`, aturan akuntansi layanan `OD-006`, throttling update `last_activity_at` (timeout 8 jam), sanitasi `audit_logs`, dan enkripsi/masking data rekening sensitif.

---

## 16. Open Decisions *(Updated Register — Task 04.1 Revision v0.2)*

Seluruh keputusan yang belum tersedia/terkonfirmasi pada dokumen sumber dicatat secara sistematis dan **dilarang diasumsikan** sebelum disepakati:

| ID | Deskripsi Keputusan Terbuka | Sumber Masalah | Dampak terhadap Database | Alternatif Tersedia | Rekomendasi Teknis | Status |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **OD-SEC-01** | Parameter detail keamanan yang merujuk ke `BRILink_POS_Security_Architecture_v0.1.docx`: metode MFA Owner saat ganti password, algoritma hash password/PIN, batas gagal login/lockout, enkripsi kolom no. rekening/PII, dan mekanisme refresh token Web. | File `BRILink_POS_Security_Architecture_v0.1.docx` tidak ditemukan di repository. | Struktur `owner_mfa_challenges`, kolom `pin_hash` / `mfa_method`, mekanisme `account_number_encrypted`. | (a) TOTP App vs Email OTP untuk MFA Owner; (b) `Argon2id` vs `bcrypt`; (c) App AES-256-GCM vs `pgcrypto`. | Gunakan **`Argon2id`** untuk hash password/PIN, **SHA-256/HMAC** untuk `refresh_token_hash`, **AES-256-GCM** di level aplikasi untuk enkripsi nomor rekening, serta **Email OTP / TOTP** untuk MFA ganti sandi Owner. | **Requires Technical Decision / Missing Source Doc** |
| **OD-006** | Pemetaan resmi akun Debit–Kredit per setiap jenis layanan BRILink Cahaya Cell (termasuk akun sumber/tujuan dana pokok bank/digital untuk *Tarik Tunai*, *Setor Tunai*, *Transfer*, *Tagihan*). | `PRD Bab 8.1 & 15`. | Menentukan tabel aturan posting (`service_accounting_rules`) serta apakah `transactions` butuh kolom FK tambahan `settlement_account_id` untuk mutasi pokok layanan. | (a) Tabel aturan `service_accounting_rules` per kategori layanan; (b) Pilihan akun bank/digital eksplisit per transaksi oleh Kasir. | Petakan alur dana nyata Cahaya Cell per layanan sebelum Task 04.2 agar relasi `settlement_account_id` tidak kurang pada `transactions`. | **Requires Business Confirmation** |
| **OD-FEE-01** | Perilaku `fee_payment_method` ketika transaksi memakai fee khusus Rp0 / gratis (*ISSUE 01*). | `PRD FR-FEE-005` & `BR-006` mengizinkan Rp0, tetapi `BR-007`/`AC-008` hanya menyebut pilihan `'tunai'` atau `'transfer'` tanpa mengatur Rp0. | Nullable vs mandatory kolom `transactions.fee_payment_method` serta isi `CHECK` constraint. | (a) `fee_payment_method = NULL` & `fee_recipient_account_id = NULL` saat `actual_fee = 0`; (b) Tetap diisi `'cash'` secara implisit. | **Alternatif (a):** `fee_payment_method = NULL` saat `actual_fee = 0` karena tidak ada penerimaan dana fee. | **Requires Business Confirmation** |
| **OD-FEE-02** | Mekanisme penentuan rekening penerima fee saat `fee_payment_method = 'transfer'` (*ISSUE 06*): dipilih Kasir dari daftar terbatas vs rekening default tetap dari Owner. | Konflik potensial antara `BR-008` (dicatat 1 akun penerima) dan `BR-024` (Kasir dilarang lihat rekening bank/saldo digital). | Ada tidaknya kolom `default_fee_account_id` pada `outlets`/`businesses` vs flag `is_fee_transfer_eligible` pada `operational_accounts`. | (a) Kasir memilih dari endpoint terproyeksi `{id, name, institution_name}` tanpa saldo/no. rek; (b) Owner menetapkan 1 rekening penerima default di Pengaturan. | Sediakan flag `is_fee_transfer_eligible` + endpoint proyeksi minimal tanpa saldo/no. rekening, atau rekening default bila 1 gerai hanya memakai 1 rekening fee. | **Requires Business Confirmation** |
| **OD-004 & OD-005** | Daftar final layanan BRILink Cahaya Cell, field wajib tiap layanan, model fee standar (`fixed` vs `tiered`), dan kewenangan ubah tarif. | `PRD Bab 15`. | Bentuk JSON/tabel aturan berjenjang `service_types` dan `service_fee_histories`. | (a) Tarif nominal tetap per layanan; (b) Tarif berjenjang berdasarkan rentang `principal_amount`. | Dukung `fee_rule_type IN ('fixed', 'tiered')` sehingga fleksibel bagi keduanya. | **Requires Business Confirmation** |
| **OD-007** | Kategori resmi Utang & Piutang serta kebutuhan bunga, denda, atau jadwal angsuran otomatis. | `PRD Bab 15`. | Lookup/enum `category` di `debts_receivables` serta perlu tidaknya tabel `debt_installment_plans`. | (a) Pencatatan pokok tanpa bunga/jadwal otomatis; (b) Dengan jadwal cicilan & denda. | Mulai dengan kategori jelas + penyelesaian fleksibel bertahap tanpa bunga kecuali dikonfirmasi Cahaya Cell. | **Requires Business Confirmation** |
| **OD-008** | Batas detail informasi yang boleh dilihat Kasir terkait `cash_drawer` miliknya dan `main_cash` (apakah hanya saldo ringkas atau termasuk riwayat mutasi laci shift-nya). | `PRD Bab 15` (`OD-008`) & `BR-023..024`. | Scope endpoint `GET` Kasir terhadap `ledger_entries` ber-`shift_id` vs hanya ringkasan `shifts`. | (a) Hanya saldo `main_cash` + ringkasan shift sendiri; (b) Ditambah daftar mutasi kas laci shift sendiri. | Alternatif (a) untuk menjaga privasi pembukuan minimal, atau (b) terbatas pada mutasi transaksi miliknya. | **Requires Business Confirmation** |
| **OD-SHIFT-01** | Model alokasi laci kasir fisik: 1 laci bersama antar-shift secara berurutan di outlet vs laci terpisah per Kasir/per perangkat. | `PRD Bab 10.2` vs `mockData.ts` (`sft-01` -> `sft-02`). | Jumlah record `cash_drawer` per outlet dan aturan handover `opening_cash`. | (a) 1 `cash_drawer` per counter/outlet dipakai bergantian antar shift (`UQ(cash_drawer_account_id) WHERE status='open'`); (b) 1 laci per Kasir. | Gunakan model fleksibel `operational_accounts` (`cash_drawer`) yang ditautkan ke `shifts.cash_drawer_account_id` dengan partial unique index agar mendukung 1 counter sekarang dan N counter kelak. | **Requires Business Confirmation** |
| **OD-013** | Permintaan penambahan modal atau pengajuan pengeluaran oleh Kasir (`modal_request` & `expense_request` yang tampak di prototipe `OwnerAttentionCenter`). | `PRD Bab 15` vs `src/types/dashboard.ts`. | Perlu tidaknya entitas `cash_replenishment_requests`. | (a) Disediakan alur pengajuan di app + approval Owner; (b) Perpindahan kas hanya dicatat Owner lewat transfer internal/pengeluaran. | Tunda pembuatan tabel khusus sampai pemilik produk mengonfirmasi apakah `modal_request`/`expense_request` tetap masuk rilis awal. | **Requires Business Confirmation** |
| **OD-009 & OD-010** | Kebutuhan pusat notifikasi real-time di Web Owner dan preferensi kategori notifikasi per pengguna. | `PRD Bab 15`. | Perlu tidaknya tabel `notification_preferences` & kanal WebSocket/SSE. | (a) Pusat notifikasi Web + FCM Android; (b) Fokus utama FCM Android + polling Web. | Pertahankan tabel `notifications` universal; tambahkan `notification_preferences` bila user boleh mute kategori tertentu. | **Requires Business Confirmation** |
| **OD-011** | Dukungan *Offline Mode* (terutama aplikasi Flutter Android). | `PRD Bab 11.7 & 15`. | Perlu tidaknya kolom sinkronisasi offline (`client_created_at`, `sync_status`). | (a) Online-only di rilis awal; (b) Offline-capable dengan antrean lokal. | Online-only pada rilis awal sesuai batasan `PRD Bab 5.2` (jangan menjanjikan offline sebelum diputuskan). | **Requires Business Confirmation** |
| **OD-012** | Target peran pengguna aplikasi Flutter Android (hanya Kasir, hanya Owner, atau keduanya). | `PRD Bab 15`. | Skema notifikasi & session `platform = 'android'` per role. | (a) Kasir & Owner di Android; (b) Kasir di Web/Android, Owner utama di Web + notifikasi Android. | Tetap dukung `platform IN ('web','android')` di `user_sessions` untuk kedua role agar agnostik. | **Requires Business Confirmation** |
| **OD-014 & OD-015** | Retensi arsip data jangka panjang, format ekspor, target RTO/RPO backup, dan SLA waktu respons API. | `PRD Bab 15 & 12`. | Kebijakan partisi/cold-archive jangka panjang & sizing server. | Standar retensi 5–7 tahun untuk catatan pembukuan keuangan. | Tetapkan minimum retensi pembukuan sebelum operasional penuh; jangan hard-delete data finansial. | **Requires Business & Technical Decision** |
| **OD-DB-01** | Tipe kolom moneter: `BIGINT` (Rupiah bulat) vs `NUMERIC(18,2)` (dengan 2 desimal). | Desain teknis Task 04.1. | Seluruh kolom `amount`, `balance`, `fee`, `variance` pada Prisma schema. | (a) `BIGINT` (tanpa sen); (b) `NUMERIC(18,2)` / `DECIMAL(18,2)`. | **`BIGINT`** jika seluruh transaksi & biaya bank BRILink Cahaya Cell 100% dalam Rupiah bulat (lebih cepat, tanpa rounding). | **Requires Technical Decision** |
| **OD-DB-02** | Scope keunikan `username`/`email` pada tabel `users`: unik global vs unik per bisnis. | Desain teknis Task 04.1 (`ISSUE` pada `UQ(username)`). | Desain index unik `users` dan alur form Login SaaS masa depan. | (a) `UQ(username)` global; (b) `UQ(business_id, username)` (login butuh kode bisnis/outlet). | **`UQ(username)` global** (atau `UQ(email)` global) untuk pengalaman login 2-field yang mulus pada Web & Flutter. | **Requires Technical Decision** |
| **OD-DB-03** | Aturan keunikan `ref_number` struk BRILink/EDC dan mekanisme deteksi *rapid repeat*. | Prototipe `TransactionsView.tsx` vs `PRD`. | Partial unique constraint pada `transactions.ref_number` & kolom `rapid_repeat_group_id`. | (a) Non-unique (hanya indexed + warning duplikat dalam window waktu); (b) Partial unique `(business_id, ref_number)` jika non-null. | **Indexed + deteksi duplikat/rapid repeat di backend** (karena input manual rawan salah ketik atau beberapa layanan tidak memiliki ref unik). | **Requires Technical & Business Decision** |
| **OD-DB-04** | Status fitur *Ringkasan AI* (`@google/genai` dan UI modal di prototipe `OwnerAttentionCenter`). | Tidak ada di PRD v0.2, ada di prototipe `src/`. | Perlu tidaknya tabel cache hasil ringkasan AI. | (a) Disembunyikan dari rilis awal; (b) Disajikan lewat proxy NestJS. | **Sembunyikan terlebih dahulu pada rilis awal** agar fokus pada akurasi pembukuan inti PRD v0.2. | **Requires Business Confirmation** |

---

## 17. Requirement Traceability Matrix

| Requirement / Acuan Sumber | Deskripsi Singkat | Entitas & Mekanisme Tervalidasi pada v0.2 |
| :--- | :--- | :--- |
| `FR-AUTH-001..006`, `BR-002..003`, `AC-001..002` | Akun individual Owner & Kasir (tanpa Supervisor), isolasi role backend, Owner tidak input tx | `users`, `employees`, `user_sessions`, `CHECK (role IN ('OWNER','CASHIER'))` |
| Task 04.1 (5B) Security Rules | Tanpa MFA saat login; MFA Owner hanya ubah sandi; Kasir tanpa MFA; 1 device aktif; 8 jam idle timeout; hash password & token | `users.mfa_enabled`, `owner_mfa_challenges`, `user_sessions` (partial unique `is_active`, `last_activity_at`, `refresh_token_hash`) |
| `FR-AUTH-007`, `NFR-AUD-01` | Jejak aktivitas login & perubahan data penting | `audit_logs` (strictly append-only) |
| `PRD Bab 1.3, 4.1, 5.2` | Rilis awal 1 bisnis & 1 outlet Cahaya Cell + kesiapan ekspansi SaaS | `businesses`, `outlets`, seluruh relasi memakai composite FK berpasangan `business_id` |
| `FR-TRX-001..008`, `AC-003..005`, `Bab 8.2` | Input transaksi manual terikat Kasir & shift aktif, status `draft..reversed` | `transactions` + **4-column composite FK `(shift_id, business_id, cashier_user_id, outlet_id)`**, `transaction_details`, `SELECT ... FOR UPDATE` pada shift |
| `FR-TRX-009..012`, `BR-018`, `AC-009` | Koreksi diajukan Kasir, disetujui/ditolak Owner, dilarang hapus permanen | `transaction_correction_requests`, `transactions.status = 'reversed'`, `journal_entries` baru via `reverses_journal_id` |
| `FR-FEE-001..008`, `BR-004..008`, `AC-006..008` | Fee standar terkunci, fee khusus (rendah/tinggi/Rp0) tanpa approval in-app, metode fee tunggal & akses terbatas akun penerima | `service_types`, `service_fee_histories`, `transactions` (kondisional fee constraint + `OD-FEE-01`), `operational_accounts.is_fee_transfer_eligible` (`OD-FEE-02`) |
| `FR-EMP-001..005` | CRUD kasir, jadwal shift, izin/tukar, histori shift, audit perubahan | `employees`, `shift_schedules`, `shift_change_requests`, `audit_logs` |
| `FR-SHIFT-001..009`, `BR-019..020`, `AC-010..011` | Buka/tutup shift mandiri tanpa approval Owner, wajib keterangan selisih, pelacakan mutasi kas laci, tinjauan Owner | `shifts` (partial unique `cashier_user_id` & `cash_drawer_account_id`), **`ledger_entries.shift_id`**, `CHECK` `variance_note` |
| `FR-FIN-001..009`, `BR-010..014`, `BR-023..024`, `NFR-DATA-01`, `AC-012` | Pemisahan 5 kategori akun dana, pembukuan saldo awal, sumber kebenaran `ledger_entries`, double-entry seimbang | `operational_accounts`, `account_transfers`, `chart_of_accounts`, `journal_entries` (immutable `'posted'`), `ledger_entries`, deferred constraint trigger |
| `FR-DAR-001..009`, `BR-015..017`, `AC-013` | Utang-piutang, nilai awal utuh, pelunasan bertahap atomik, overdue dinamis | `debts_receivables` (`settlement_status` sinkron `outstanding_amount`), `debt_receivable_settlements` |
| `FR-REC-001..009`, `BR-021..022`, `AC-014..015` | Rekonsiliasi fleksibel tanpa ubah saldo buku otomatis, agregasi item konsisten, penyesuaian terpisah | `reconciliation_sessions`, `reconciliation_items` (anti-contradiction CHECK constraints) |
| `FR-NOT-001..007`, `NFR-REL-01`, `AC-016..017` | Riwayat notifikasi persisten tahan kegagalan FCM, privasi layar kunci | `notifications`, `fcm_device_tokens` |
| `NFR-PERF-01`, `NFR-BACKUP-01`, `AC-018` | Sizing 5–20 user, 500–2.000 tx/hari, backup PITR & restore drill | Composite indexing Bab 12 & Backup PITR Bab 13 |

---

## 18. Glossary

| Istilah | Definisi |
| :--- | :--- |
| **Append-Only** | Sifat tabel basis data yang hanya mengizinkan penambahan baris baru (`INSERT`) dan melarang perubahan (`UPDATE`) atau penghapusan (`DELETE`). |
| **Cached / Materialized Balance** | Nilai saldo berjalan tersimpan (`operational_accounts.current_balance`) untuk percepatan pembacaan, yang selalu diperbarui atomik bersama `ledger_entries` sebagai sumber kebenaran historisnya. |
| **Cash Drawer (Laci Kasir)** | Akun uang tunai fisik di loket yang dipertanggungjawabkan selama shift aktif (`account_category = 'cash_drawer'`). |
| **Chart of Accounts (COA)** | Daftar sistematis seluruh akun akuntansi (aset, liabilitas, ekuitas, pendapatan, beban) yang menjadi dasar pembukuan. |
| **Composite Foreign Key** | Kunci asing multi-kolom (misal `(shift_id, business_id, cashier_user_id, outlet_id)`) untuk menjamin integritas kepemilikan dan batas tenant pada level database. |
| **Deferred Constraint Trigger** | Trigger validasi PostgreSQL (`DEFERRABLE INITIALLY DEFERRED`) yang menunda pengecekan keseimbangan antar-tabel (`journal_entries` vs `ledger_entries`) hingga saat transaksi di-`COMMIT`. |
| **Double-Entry Accounting** | Pembukuan berpasangan dengan total Debit selalu sama dengan total Kredit pada setiap jurnal. |
| **Idempotency Key** | Pengenal unik permintaan tulis (UUID dari klien) agar pengiriman ulang akibat gangguan jaringan tidak menduplikasi transaksi atau mutasi. |
| **Main Cash (Kas Induk Operasional)** | Akun kas tunai utama operasional toko; dapat dilihat saldonya oleh Kasir secara read-only tanpa hak mengubah (`BR-023`). |
| **Reversal Entry** | Record jurnal baru (`entry_kind = 'reversal'`, merujuk `reverses_journal_id`) dengan sisi Debit-Kredit terbalik untuk membatalkan pembukuan tanpa mengubah/menghapus jurnal asli. |
| **Safe Vault (Kas Cadangan / Brankas)** | Simpanan kas tunai fisik di brankas toko yang tertutup total dari akses dan tampilan Kasir (`BR-024`), terpisah dari rekening bank. |
| **Shift Closing** | Penutupan shift secara mandiri oleh Kasir dengan menginput saldo kas aktual dan keterangan selisih bila ada tanpa menunggu persetujuan Owner. |
