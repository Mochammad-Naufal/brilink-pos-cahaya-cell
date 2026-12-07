# BRILink POS — Database Requirements Specification v0.2.2

---

## 1. Document Control

| Elemen | Keterangan |
| :--- | :--- |
| **Judul Dokumen** | Database Requirements Specification — BRILink POS |
| **Versi Dokumen** | **0.2.2** *(Final Database Integrity Review & Remediation — Pre-ERD / Pre-Prisma Schema)* |
| **Tanggal Revisi** | 3 Desember 2026 |
| **Dokumen Baseline** | `docs/architecture/BRILink_POS_Database_Requirements_v0.2.1.md` *(v0.1, v0.2, dan v0.2.1 dipertahankan utuh)* |
| **Dokumen Pendamping v0.2.2** | - `docs/architecture/BRILink_POS_Database_Integrity_Validation_v0.2.2.md`<br>- `docs/architecture/BRILink_POS_Database_Revision_Changelog_v0.2.2.md`<br>- `audit/LAPORAN_TASK_04_1_2_DATABASE_INTEGRITY_REMEDIATION.md` |
| **Objek Implementasi Awal** | Agen BRILink Cahaya Cell (1 Bisnis, 1 Outlet Aktif; siap ekspansi SaaS) |
| **Target Stack Penyimpanan** | PostgreSQL + Prisma ORM pada Backend NestJS (Modular Monolith) |
| **Klien Konsumen Data** | Website React + Vite + TypeScript dan Aplikasi Android Flutter (+ FCM) |
| **Status Dokumen** | Siap Final Architecture Review *(Task 04.2 masih menunggu penutupan Structural Open Decisions)* |

### 1.1 Riwayat Revisi Ringkas

| Versi | Tanggal | Ringkasan Perubahan |
| :--- | :--- | :--- |
| **0.1** | 3 Desember 2026 | Spesifikasi kebutuhan basis data awal (9 domain, 28 kandidat entitas). |
| **0.2** | 3 Desember 2026 | Penyelesaian 7 isu konseptual (fee gratis, sumber kebenaran saldo, relasi shift, mutasi kas laci, immutability jurnal, isolasi rekening fee, validasi double-entry). |
| **0.2.1** | 3 Desember 2026 | Penguatan penegakan tingkat PostgreSQL: 3- & 4-col composite FKs, audit penuh `NULL`-safe `CHECK`, lifecycle jurnal `draft -> posted`, verifikasi reversal mirror, trigger kelayakan akun fee, validasi `outstanding_amount`, dan `OD-SHIFT-02`. |
| **0.2.2** | 3 Desember 2026 | Remediasi final review atas 8 isu kritis/struktural: (1) pelabelan eksplisit desain provisional `OD-FEE-01` beserta Alternatif A & B; (2) pembuktian & trigger anti-siklus `reversed_from_transaction_id` + imutabilitas lineage + label provisional `OD-TRX-01`; (3) analisis opsi & dampak struktural `OD-006` (dana pokok); (4) proteksi DB trigger + `normal_balance` COA + rumus anti-double-counting `current_balance`/`opening_balance`; (5) kunci total lifecycle & identitas `shifts` satu arah + kompatibilitas lock; (6) pengikatan `cash_drawer` ↔ `outlet_id` pada mutasi di luar shift; (7) penguncian `reconciliation_sessions` & `reconciliation_items` pasca `completed` tanpa memblokir tindak lanjut penyesuaian terpisah; (8) penjaminan integritas `shifts.total_cash_in/out` terhadap `ledger_entries`; pemecahan seluruh **23 Open Decisions** menjadi baris terpisah dengan klasifikasi prerequisite Task 04.2. |

### 1.2 Sumber Acuan dan Verifikasi Ketersediaan

| Dokumen / Sumber | Peran dalam Hierarki Kebenaran | Status di Repository |
| :--- | :--- | :--- |
| `PRD v.2.docx` (v0.2, 30 November 2026) | **Sumber utama** kebutuhan produk, functional requirements, dan business rules | Tersedia dan diverifikasi penuh |
| `BRILink_POS_Security_Architecture_v0.1.docx` | Acuan kontrol keamanan & perlindungan data | **TIDAK DITEMUKAN** di repository *(dicatat eksplisit; parameter lanjutan tetap di `OD-SEC-01` tanpa mengarang pengganti)* |
| `audit/LAPORAN_PRD_TO_CODE_MAPPING_TASK_02.md` | Referensi kesesuaian PRD ke source code | Tersedia |
| `audit/LAPORAN_FRONTEND_INTEGRATION_READINESS_TASK_03_2.md` | Referensi kesiapan frontend | Tersedia |
| `docs/architecture/*_v0.1/v0.2/v0.2.1.md` & `audit/LAPORAN_TASK_04_1_1_*` | Dokumen desain & evaluasi sebelumnya | Tersedia dan diverifikasi ulang terhadap semantik PostgreSQL |

---

## 2. Introduction

### 2.1 Tujuan Revisi v0.2.2
Revisi **v0.2.2** memastikan bahwa seluruh invarian integritas finansial, relasional, dan siklus hidup data **ditegakkan pada tingkat mesin PostgreSQL** tanpa celah manipulasi langsung dari aplikasi, tidak mengandung kontradiksi antara constraint DB dan `Open Decisions`, serta memiliki pembuktian konsistensi yang siap ditinjau pada *Final Architecture Review* sebelum memasuki **Task 04.2 (ERD & Prisma Schema)**.

### 2.2 Klasifikasi Pernyataan & Batasan Mutlak
Setiap ketentuan pada dokumen ini dipisahkan secara tegas menjadi:
1. **Requirement Terkonfirmasi:** Bersumber langsung dari `PRD v.2.docx` atau mandat keamanan eksplisit Task 04.1 / 04.1.1 / 04.1.2.
2. **Mekanisme Teknis PostgreSQL (Rekomendasi):** Constraint, partial index, trigger, fungsi terkontrol, dan privilege DB untuk menegakkan requirement tanpa mengubah business rules.
3. **Desain Provisional:** Mekanisme kandidat yang siap dipakai bila salah satu alternatif Open Decision disahkan (ditandai eksplisit `[PROVISIONAL — MENUNGGU OD-*]`).
4. **Open Decisions (`Bab 16`):** 23 item keputusan yang tidak boleh dikunci atau dianggap `Resolved` tanpa konfirmasi resmi.

**Batasan Mutlak:** Tidak ada perubahan pada `src/`, Flutter, backend NestJS, Prisma Schema, SQL migration, `package.json`, maupun `PRD v.2.docx`.

---

## 3. Database Architecture Context

| Lapisan | Teknologi | Pembagian Tanggung Jawab Penegakan Aturan |
| :--- | :--- | :--- |
| **PostgreSQL** | Database Engine (Single Source of Truth) | Menegakkan PK/Composite FK, Partial Unique Indexes, `NULL`-safe `CHECK`, Lifecycle `BEFORE` Triggers (immutability, anti-bypass saldo, validasi kategori/role/eligibility), `CONSTRAINT TRIGGER ... DEFERRABLE INITIALLY DEFERRED` (double-entry, reversal mirror, outstanding, polimorfik, konsistensi cached balance & shift cash totals), `SELECT ... FOR UPDATE`, dan Privilege Hardening. |
| **Prisma ORM (NestJS)** | Lapisan Akses & Transaksi | Membungkus setiap operasi bisnis dalam `prisma.$transaction`, menjalankan urutan row lock kanonis anti-deadlock, menetapkan konteks eksekusi posting terkontrol hanya pada jalur layanan sah, dan memetakan error constraint PostgreSQL ke respon HTTP API yang terstruktur. |
| **NestJS Modular Monolith** | Lapisan Aplikasi & RBAC | Validasi autentikasi sesi, 1 perangkat aktif, idle timeout 8 jam, RBAC (`OWNER` vs `CASHIER`), DTO projection terbatas bagi Kasir (`ISSUE 06`), `Idempotency-Key` orchestration, dan dynamic overdue formatting (aturan yang memang berada di aplikasi karena melibatkan hak baca role/API & aturan pemetaan layanan `OD-006`). |
| **React + Vite & Flutter Android** | Klien Web & Mobile | Mengirimkan `Idempotency-Key` (UUID), menerima timestamp UTC ISO 8601 dan enum standar, bebas akses langsung ke PostgreSQL. |

---

## 4. Database Scope

### 4.1 Cakupan In-Scope
Mempertahankan struktur penuh **9 Domain Bisnis (Domain A–I)** dan **28 Entitas Kandidat** *(tidak ada entitas tambahan prematur; kebutuhan tabel tambahan `service_accounting_rules` atau `cash_replenishment_requests` menunggu penutupan `OD-006` dan `OD-013`)*.
- **Rilis Awal:** 1 bisnis aktif (*Agen BRILink Cahaya Cell*), 1 outlet aktif, 2 peran pengguna (`OWNER` dan `CASHIER`).
- **Kesiapan SaaS:** Seluruh 27 tabel anak membawa `business_id` `NOT NULL` dan dilindungi Composite FK.

### 4.2 Cakupan Out-of-Scope Tahap Awal
Eksekusi perbankan langsung/EDC/BRILink Mobile, role `SUPERVISOR`, iOS, offline sync (`OD-011`), dan penyimpanan analitik AI non-PRD (`OD-DB-04`).

---

## 5. Business Data Domains

| Kode | Domain Data | Invarian Integritas Utama (Terkonsolidasi v0.2.2) | Referensi |
| :--- | :--- | :--- | :--- |
| **A** | **Business & Organization** | Root isolasi `businesses` dan `outlets` (1 aktif awal, composite FK di seluruh domain). | PRD Bab 1.3, 4.1, 5.2 |
| **B** | **User, Employee & Auth** | Role hanya `OWNER`/`CASHIER`; `employees` khusus `CASHIER`; 1 perangkat aktif/akun; idle timeout 8 jam; MFA Owner hanya ganti sandi; `fcm_device_tokens` terikat `(session_id, business_id, user_id)`. | PRD `FR-AUTH-001..007`, `FR-EMP-001` |
| **C** | **Operational Accounts & Cash** | Pemisahan 5 kategori akun; `current_balance` mengikuti COA `normal_balance` & tidak boleh di-`UPDATE` langsung tanpa posting ledger/fungsi terkontrol; `opening_balance` dibukukan via jurnal pembukaan tanpa double counting; pembatasan akses Kasir. | PRD `BR-011..013`, `BR-023..024`, Issues 01, 04, 06 |
| **D** | **Transactions & Fee** | Terikat 4-kolom ke shift; desain provisional `OD-FEE-01` (Rp0 `NULL` vs default Owner); trigger eligibility akun fee saat posting; rantai `reversed_from_transaction_id` terbukti asiklis (immutable at insert + temporal DAG + recursive cycle guard); evaluasi opsi pemetaan pokok `OD-006`. | PRD `FR-TRX-001..012`, `FR-FEE-001..008`, Issues 01–03 |
| **E** | **Shift & Schedule** | Siklus satu arah `open -> closed`; identitas & `opened_at` immutable sejak dibuat; angka finansial immutable pasca `closed`; mutasi `cash_drawer` wajib cocok `outlet_id` baik di dalam maupun di luar shift; `total_cash_in/out` dikunci sinkron dengan `ledger_entries`. | PRD `FR-SHIFT-001..009`, `BR-019..020`, Issues 05, 06, 08 |
| **F** | **Accounting & General Ledger** | Lifecycle internal `'draft' -> 'posted'` dalam `$transaction`; baris ledger terikat ke COA milik operational account; validasi double-entry, reversal mirror, dan polimorfik `source_type/source_id` oleh Deferred Constraint Trigger; privilege `DELETE`/`TRUNCATE` dicabut. | PRD `FR-FIN-006..008`, `NFR-DATA-01` |
| **G** | **Debt & Receivables** | `outstanding_amount = original_amount - SUM(posted settlements)` ditegakkan oleh row lock + `idempotency_key` + Deferred Trigger; `settlement_status` sinkron; `overdue` dinamis. | PRD `FR-DAR-001..009`, `BR-015..017` |
| **H** | **Reconciliation** | Siklus satu arah `in_progress -> completed`; pasca `completed`, `INSERT`/`DELETE` item dan pengubahan `expected_balance`/`actual_balance`/`variance` **dilarang keras**; hanya transisi tindak lanjut `pending_action -> explained | adjusted` yang diizinkan secara diaudit. | PRD `FR-REC-001..009`, `BR-021..022`, Issue 07 |
| **I** | **Audit Log & Notifications** | `audit_logs` strictly append-only tanpa `UPDATE`/`DELETE`; `notifications` bebas PII di layar kunci & target deep-link tetap diperiksa RBAC/tenant di API. | PRD `FR-NOT-001..007`, `NFR-AUD-01` |

---

## 6. Entity Inventory

Seluruh **28 entitas kandidat** (26 inti + 2 pendukung) dipertahankan tetap sama; tidak ada penambahan maupun penghapusan entitas:

| No | Nama Entitas | Domain | Klasifikasi | Penambahan / Penguatan di v0.2.2 |
| :--- | :--- | :--- | :--- | :--- |
| 1 | `businesses` | A | Inti | Konsisten |
| 2 | `outlets` | A | Inti | Konsisten |
| 3 | `users` | B | Inti | Konsisten (role trigger dengan `employees`) |
| 4 | `employees` | A / B | Inti | Konsisten (trigger role `CASHIER`) |
| 5 | `user_sessions` | B | Inti (Keamanan) | Konsisten (`UQ(id, business_id, user_id)`) |
| 6 | `owner_mfa_challenges` | B | Inti (Keamanan) | Konsisten (`NULL`-safe `CHECK`) |
| 7 | `fcm_device_tokens` | I | Inti (Notifikasi) | Konsisten (`session_id NOT NULL` + 3-col FK) |
| 8 | `operational_accounts` | C | Inti | **Direct-UPDATE blocker trigger** pada `current_balance`/`opening_balance`, rumus `normal_balance` COA & verifikasi anti-double-counting (`ISSUE 04`) |
| 9 | `account_transfers` | C | Inti | Konsisten (Alternatif B immutable + one-way `posted -> reversed`) |
| 10 | `service_types` | D | Inti | Catatan keterkaitan ke evaluasi opsi `OD-006` (`ISSUE 03`) |
| 11 | `service_fee_histories` | D | Inti (`OD-005`) | Strictly append-only |
| 12 | `transactions` | D | Inti | Pelabelan provisional `OD-FEE-01` & `OD-TRX-01` (`ISSUE 01, 02`), trigger imutabilitas `reversed_from_transaction_id` & **`WITH RECURSIVE` anti-siklus** (`ISSUE 02`), analisis kebutuhan kolom pokok `OD-006` (`ISSUE 03`) |
| 13 | `transaction_details` | D | Inti | Konsisten (`NULL`-safe audit check) |
| 14 | `transaction_correction_requests` | D | Inti | Konsisten (`NULL`-safe state check) |
| 15 | `shifts` | E | Inti | **Full identity & one-way lifecycle lock** (`ISSUE 05`), **proteksi trigger & Deferred Check `total_cash_in/out`** (`ISSUE 08`), kompatibilitas lock `postTransaction` vs `closeShift` |
| 16 | `shift_schedules` | E | Inti | Konsisten |
| 17 | `shift_change_requests` | E | Pendukung | Konsisten |
| 18 | `chart_of_accounts` | F | Inti | Penegasan peran `normal_balance` dalam kalkulasi saldo (`ISSUE 04`) |
| 19 | `journal_entries` | F | Inti | Konsisten (`draft -> posted`, trigger reversal mirror, trigger polimorfik 2-arah) |
| 20 | `ledger_entries` | F | Inti | **Trigger pemelihara `current_balance` & `shift totals`**, **trigger pengunci `cash_drawer.outlet_id` di dalam maupun di luar shift** (`ISSUE 04, 06, 08`) |
| 21 | `operational_cash_flows` | F | Inti | Konsisten (Alternatif B immutable + one-way `posted -> reversed`) |
| 22 | `debts_receivables` | G | Inti | Konsisten (`NULL`-safe 3-state check) |
| 23 | `debt_receivable_settlements` | G | Inti | Konsisten (Alternatif B + Deferred Trigger verifikasi `outstanding_amount`) |
| 24 | `reconciliation_sessions` | H | Inti | **Trigger kunci `in_progress -> completed`** dan larangan ubah/hapus header sesi selesai (`ISSUE 07`) |
| 25 | `reconciliation_items` | H | Inti | **Trigger larang `INSERT/DELETE` item saat sesi `completed`**, kunci snapshot `expected`/`actual`/`variance`, hanya izinkan `pending_action -> explained/adjusted` (`ISSUE 07`) |
| 26 | `notifications` | I | Inti | Konsisten |
| 27 | `audit_logs` | I | Inti | Strictly append-only |
| 28 | `priority_rule_settings` | Pendukung | Pendukung | Konsisten |

---

## 7. Data Requirements (Remediasi Teknis v0.2.2)

> **Catatan Standar:** Seluruh aturan `UUID`, `TIMESTAMPTZ` (UTC), tipe numerik uang eksak (`OD-DB-01`), dan `NULL`-safe `CHECK` (`CASE WHEN ... THEN (...) ELSE (...) END`) dari v0.2.1 tetap berlaku penuh untuk seluruh 28 entitas. Bagian berikut menyoroti spesifikasi hasil penguatan final review pada entitas yang diremediasi.

### 7.1 Entitas 8: `operational_accounts` *(Penguatan ISSUE 04 & Klarifikasi `opening_balance`)*
- **Atribut & Foreign Keys:** Sama seperti v0.2.1 (`id`, `business_id`, `outlet_id`, `coa_account_id`, `account_category`, `opening_balance`, `opening_balance_journal_id`, `current_balance`, `version`, `is_fee_transfer_eligible`, `is_active`, dll.), dengan `UQ(id, business_id)`, `UQ(id, business_id, coa_account_id)`, dan **tanpa** `UQ(coa_account_id)` paksa (`OD-COA-01`).
- **Rumus Akuntansi Saldo Sesuai `normal_balance` COA (`ISSUE 04`):**
  - Untuk setiap baris `ledger_entries` milik akun operasional (yang parent `journal_entries.status = 'posted'`):
    - Jika `coa.normal_balance = 'debit'` (akun Aset: kas/bank/digital): `Debit` bernilai `+amount`, `Credit` bernilai `-amount`.
    - Jika `coa.normal_balance = 'credit'` (bila suatu akun memiliki normal saldo kredit): `Credit` bernilai `+amount`, `Debit` bernilai `-amount`.
  - **Rumus Tunggal Saldo Berjalan (Tanpa Double-Counting):**
    `expected_current_balance = SUM(signed_delta dari SELURUH ledger_entries berstatus posted untuk akun tersebut)`
  - **Perlakuan `opening_balance` (Mencegah Double-Counting):**
    1. Saat `operational_accounts` dibuat dengan `opening_balance = X > 0`, nilai awal `current_balance` diset `0` **sebelum** jurnal pembukaan diposting.
    2. Dalam `$transaction` yang sama, `journal_entries` bertipe `'opening_balance'` (`source_id = operational_account.id`) menyisipkan `ledger_entries` sebesar `X` (`Debit` ke akun operasional bila aset, `Credit` ke akun Modal/Ekuitas COA).
    3. Mekanisme posting terproteksi menaikkan `current_balance` dari `0` menjadi `0 + X = X` dan mengisi `running_balance_after = X` + menautkan `opening_balance_journal_id`.
    4. Dengan demikian, `opening_balance` tetap menjadi **snapshot historis** yang tidak boleh di-`UPDATE`, dan **tidak pernah** ditambahkan ke `SUM(ledger_entries)` karena nilainya sudah menjadi entri pertama di `ledger_entries`!
- **Perlindungan Direct `UPDATE` Tidak Sah (`ISSUE 04`):**
  1. Trigger `BEFORE UPDATE OF current_balance, opening_balance, opening_balance_journal_id, coa_account_id ON operational_accounts` menolak seluruh perubahan `opening_balance` & `opening_balance_journal_id` pasca pembukaan, menolak perubahan `coa_account_id` pasca ada `ledger_entries`, dan **menolak `UPDATE current_balance` kecuali dieksekusi di dalam fungsi/trigger posting terproteksi** (melalui transaksi lokal `SET LOCAL app.ledger_posting_active = 'on'` yang hanya dipasang dan dicabut oleh fungsi/trigger posting, atau menggunakan role-level security/function `SECURITY DEFINER` jika dipisahkan pada Task 04.3).
  2. **Trigger `AFTER INSERT` pada `ledger_entries` (atau saat finalisasi jurnal) + Row Lock:** Ketika baris `ledger_entries` ber-`operational_account_id` diposting, PostgreSQL mengunci akun terkait (`FOR UPDATE`), menghitung `new_balance = current_balance + signed_delta`, mengisi `NEW.running_balance_after = new_balance`, dan memperbarui `current_balance = new_balance, version = version + 1`.
  3. **Deferred Constraint Trigger saat `COMMIT`:** Memverifikasi `operational_accounts.current_balance == SUM(signed_delta semua posted ledger_entries)` serta memverifikasi jika `opening_balance > 0` maka `opening_balance_journal_id IS NOT NULL` dan total jurnal pembukaan `= opening_balance`.
  4. **Query Rekonsiliasi / Verifikasi Periodik:** Tersedia kueri audit internal (`SELECT ... GROUP BY operational_account_id HAVING current_balance <> SUM(signed_delta)`) untuk mendeteksi anomali integritas secara instan.

### 7.2 Entitas 12: `transactions` *(Penguatan ISSUE 01, ISSUE 02, ISSUE 03)*

#### A. Kebijakan Fee Rp0 (`ISSUE 01` — `OD-FEE-01`)
- **`CHECK` Constraint saat ini pada `transactions` diberi status eksplisit `[PROVISIONAL CANDIDATE DESIGN — MENUNGGU KONFIRMASI OD-FEE-01]`:**
  - **Alternatif A *(Kandidat Terpilih Sementara)*:**
    `CHECK (CASE WHEN actual_fee > 0 THEN (fee_payment_method IN ('cash', 'transfer')) ELSE (fee_payment_method IS NULL) END)`
    `CHECK (CASE WHEN fee_payment_method = 'transfer' THEN (fee_recipient_account_id IS NOT NULL) ELSE (fee_recipient_account_id IS NULL) END)`
    *Konsekuensi:* `fee_payment_method` harus nullable di skema; fee Rp0 tidak memaksa Kasir memilih `'tunai'` atau `'transfer'` dan tidak membuat garis jurnal fee nol.
  - **Alternatif B *(Metode Default dari Owner)*:**
    `fee_payment_method` bersifat `NOT NULL` (`'cash' | 'transfer'`); saat `actual_fee = 0`, aplikasi mengisi metode default ketetapan Owner (bila `'transfer'`, menyertakan rekening penerima default, namun tetap tanpa entri ledger nominal 0 karena `ledger_entries.amount > 0`).
  - **Penegasan:** `OD-FEE-01` **tetap berstatus `Requires Business Confirmation`**; tidak dianggap keputusan final PRD.

#### B. Integritas Rantai Transaksi Pengganti (`ISSUE 02` — `OD-TRX-01`)
Menjamin rantai `reversed_from_transaction_id` bebas siklus untuk skenario 2 node (`A <-> B`), 3 node (`A -> B -> C -> A`), maupun rantai panjang (`> 3` node):
1. **Imutabilitas Lineage (`BEFORE UPDATE` Trigger):** Kolom `reversed_from_transaction_id` bersifat **100% immutable sejak `INSERT`** (ditolak jika diubah baik saat `draft`, `pending`, `posted`, maupun `reversed`).
2. **Validasi Target & Concurrency Lock (`BEFORE INSERT` Trigger):** Jika `NEW.reversed_from_transaction_id IS NOT NULL`:
   - `NEW.id <> NEW.reversed_from_transaction_id` (anti self-reference).
   - Mengunci baris target: `SELECT status FROM transactions WHERE id = NEW.reversed_from_transaction_id AND business_id = NEW.business_id FOR UPDATE` — menolak jika target tidak ditemukan atau `target.status <> 'reversed'`. Lock baris target ini sekaligus mencegah dua permintaan paralel lolos saat mengecek kelayakan target yang sama.
3. **Pembuktian Struktural Bebas Siklus (Topological DAG Proof) + Recursive Guard:**
   - Karena `reversed_from_transaction_id` **tidak pernah dapat diubah setelah `INSERT`**, sebuah transaksi baru `T_new` hanya bisa menunjuk ke transaksi lama `T_old` yang sudah tercipta dan berstatus `'reversed'` sebelum `T_new` dibuat. Karena setiap node hanya pernah menunjuk ke pendahulu yang lebih tua (`created_at` lebih awal), graf `reversed_from_transaction_id` membentuk *Directed Acyclic Graph (DAG)* ketat — **siklus 2-node, 3-node, maupun N-node mustahil terbentuk dalam transaksi normal**.
   - **Lapisan Pertahanan Tambahan:** Trigger `BEFORE INSERT` menjalankan traversal **`WITH RECURSIVE`** menelusuri leluhur `reversed_from_transaction_id` dan menolak seketika bila `NEW.id` muncul dalam jalur leluhur (*defense-in-depth* terhadap manipulasi bulk import/seed). Rantai pengganti bertingkat (`T4 -> T3 -> T2 -> T1`, >3 node) diizinkan apabila koreksi dilakukan berulang terhadap pengganti yang sebelumnya sudah dibalik ke `'reversed'`.
4. **Status Kardinalitas `OD-TRX-01`:** Partial unique index `UQ(reversed_from_transaction_id) WHERE reversed_from_transaction_id IS NOT NULL` (maks 1 pengganti per transaksi batal) ditandai eksplisit sebagai **[PROVISIONAL — MENUNGGU KONFIRMASI `OD-TRX-01`]** (Alternatif A `0..1` vs Alternatif B `1:N` *split replacement*).

#### C. Analisis Kebutuhan Pemetaan Dana Pokok Layanan (`ISSUE 03` — `OD-006`)
`OD-006` menjadi blocker struktural untuk pencatatan sisi `principal_amount` (bukan fee):
- **Perbandingan Alternatif Desain (Tanpa Mengarang Aturan Layanan):**
  - **Alternatif A (`service_accounting_rules`):** Tabel konfigurasi di domain Master/Akuntansi yang memetakan `(service_type_id, role_flow)` ke akun default (`cash_drawer`, `bank_account`, `digital_account`, COA).
    - *Dampak:* `transactions` tetap ramping; `service_types` terhubung 1:N ke `service_accounting_rules`; cocok **hanya jika** 1 jenis layanan selalu memakai rekening bank yang sama. Rentan bila Kasir berpindah antar rekening BRI selama shift (*prototipe `mockData.ts` memiliki 5 rekening BRI*) atau bila aturan berubah dan memengaruhi replay histori/reversal jika tidak di-snapshot.
  - **Alternatif B (Kolom Eksplisit pada `transactions`, mis. `principal_source_account_id` / `principal_destination_account_id` atau `settlement_account_id`):** Menyimpan secara eksplisit akun dana operasional pengirim/penerima pokok pada setiap baris `transactions`.
    - *Dampak:*
      - `transactions`: Tambah 1–2 FK nullable/kondisional ke `operational_accounts(id, business_id)`.
      - `service_types`: Menentukan apakah layanan membutuhkan akun sumber, akun tujuan, atau keduanya.
      - `operational_accounts` & `reconciliation_items`: Mutasi setiap rekening bank & saldo digital akurat per rekening sehingga pemeriksaan rekonsiliasi Owner cocok hingga level rekening individu!
      - `journal_entries` & `ledger_entries`: Posting double-entry dan reversal menggunakan akun historis yang tersimpan persis di transaksi tanpa risiko terdampak perubahan default aturan di masa depan.
      - *Hybrid Recommendation:* Kombinasi **Alternatif A (default aturan per layanan di `service_accounting_rules`) + Alternatif B (snapshot/pilihan akun aktual tersimpan di `transactions`)** adalah rancangan teraman apabila Cahaya Cell memakai lebih dari 1 rekening bank operasional — **tetap menunggu konfirmasi resmi `OD-006`**.

### 7.3 Entitas 15: `shifts` & Entitas 20: `ledger_entries` *(Penguatan ISSUE 05, 06, 08)*

#### A. Shift Lifecycle & Identity Immutability (`ISSUE 05`)
1. **Transisi Status Satu Arah:** `status` hanya boleh `'open' -> 'closed'`. Trigger `BEFORE UPDATE` menolak keras transisi `'closed' -> 'open'` (tidak boleh membuka kembali shift yang sudah ditutup).
2. **Immutability Identitas Sejak `INSERT`:** Trigger `BEFORE UPDATE` pada `shifts` melarang mutasi kolom identitas: **`business_id`, `outlet_id`, `cashier_user_id`, `cash_drawer_account_id`, `opened_at`, dan `opening_cash`** pada kondisi status apa pun (`open` maupun `closed`).
3. **Immutability Nilai Finansial Pasca `closed`:** Ketika `OLD.status = 'closed'`, trigger menolak perubahan pada `status`, `closed_at`, `total_cash_in`, `total_cash_out`, `expected_cash`, `actual_cash`, `variance`, `variance_note`, dan `reconciliation_result`.
4. **Lifecycle `owner_review_status`:**
   - `CHECK (CASE WHEN status = 'open' THEN (owner_review_status = 'not_reviewed' AND reviewed_by_user_id IS NULL AND reviewed_at IS NULL AND owner_review_note IS NULL) ELSE true END)` *(Owner review hanya bisa dilakukan setelah shift ditutup!)*.
   - Trigger memeriksa `reviewed_by_user_id` ber-role `'OWNER'` dan hanya mengizinkan transisi `'not_reviewed' -> 'reviewed' | 'resolved'` atau `'reviewed' -> 'resolved'` (tidak kembali ke `'not_reviewed'`).
5. **Kompatibilitas Locking `postTransaction` & `closeShift`:** Keduanya wajib memperoleh exclusive lock **`SELECT ... FROM shifts WHERE id = :shiftId AND business_id = :bid FOR UPDATE`** di awal `$transaction` (urutan Lock #1). Transaksi yang menunggu lock selama `closeShift` berjalan akan melihat `status = 'closed'` setelah `closeShift` commit dan ditolak secara bersih (`HTTP 409 Conflict`).

#### B. Cash Drawer ↔ Outlet Integrity Outside Shift (`ISSUE 06`)
- Masalah pada v0.2.1: Ketika `shift_id IS NULL` (Owner top-up dari `main_cash`, tarik ke `safe_vault`, atau penyesuaian pasca-tutup shift), PostgreSQL melewatkan 4-col FK `(shift_id, business_id, outlet_id, operational_account_id)` sehingga baris `ledger_entries` berpotensi menulis `outlet_id` yang tidak cocok dengan `cash_drawer.outlet_id` (atau `NULL`).
- **Solusi Teknis v0.2.2 (Tanpa Membatasi Akun Non-Outlet):**
  - Trigger `BEFORE INSERT ON ledger_entries` memeriksa `operational_accounts` ketika `NEW.operational_account_id IS NOT NULL`:
    - Jika `oa.account_category = 'cash_drawer'`: mewajibkan `NEW.outlet_id IS NOT NULL` DAN **`NEW.outlet_id = oa.outlet_id`**, berlaku baik ketika `shift_id IS NOT NULL` maupun `shift_id IS NULL`! (Sekaligus memastikan jika `parent journal_entries.outlet_id IS NOT NULL`, `journal_entries.outlet_id = oa.outlet_id`).
    - Jika `oa.account_category IN ('main_cash', 'safe_vault', 'bank_account', 'digital_account')`: tidak memaksa `oa.outlet_id IS NOT NULL`; bila akun tersebut bersifat level bisnis (`oa.outlet_id IS NULL`), mutasi tetap sah dicatat! Bila akun tersebut terikat ke outlet spesifik (`oa.outlet_id IS NOT NULL`) dan `NEW.outlet_id IS NOT NULL`, `NEW.outlet_id = oa.outlet_id`.

#### C. Shift Cash Totals vs Ledger Integrity (`ISSUE 08`)
- **Sumber Kebenaran:** Baris `ledger_entries` pada `journal_entries` berstatus `'posted'` yang memiliki `shift_id = shifts.id` (otomatis terikat ke `shifts.cash_drawer_account_id` lewat 4-col FK!).
- **Klasifikasi Baku Masuk/Keluar:** Karena setiap `cash_drawer` adalah akun Aset (`coa.normal_balance = 'debit'` — diwajibkan oleh trigger/check saat membuat `operational_account` kategori `cash_drawer`):
  - `entry_side = 'debit'` → **`Cash In`** (+ `total_cash_in`)
  - `entry_side = 'credit'` → **`Cash Out`** (+ `total_cash_out`)
- **Perlakuan Khusus:**
  - `opening_cash` berasal dari saldo laci saat shift dibuka (*tidak* memposting `ledger_entries` ber-`shift_id` agar tidak double counting!).
  - Mutasi Owner saat `status <> 'open'` memakai `shift_id = NULL`, sehingga tidak pernah memengaruhi shift yang sudah `'closed'`.
  - Reversal journal yang menyentuh laci mengikuti aturan Issue 05: bila ada shift `'open'` saat reversal dieksekusi, melekat ke shift terbuka saat ini (`shift_id = active_open_shift.id`); bila tidak ada, `shift_id = NULL`.
- **Penegakan DB Anti-Drift Materialized Columns:**
  1. `shifts.total_cash_in`, `total_cash_out`, dan `expected_cash` **tidak boleh di-`UPDATE` langsung** oleh aplikasi (`BEFORE UPDATE` trigger memblokir jika tanpa konteks posting internal).
  2. Fungsi/trigger pemelihara saldo saat posting `ledger_entries` ber-`shift_id` secara atomik memperbarui `total_cash_in`/`out` dan `expected_cash = opening_cash + total_cash_in - total_cash_out` di bawah lock `shifts FOR UPDATE`.
  3. **Deferred Constraint Trigger saat `COMMIT`:** Memverifikasi `shifts.total_cash_in == SUM(debit posted ledger_entries where shift_id = s.id)` dan `shifts.total_cash_out == SUM(credit posted ledger_entries where shift_id = s.id)`.

### 7.4 Entitas 24 & 25: `reconciliation_sessions` & `reconciliation_items` *(Penguatan ISSUE 07)*
- **Lifecycle `reconciliation_sessions`:**
  - Status satu arah `'in_progress' -> 'completed'`. Trigger `BEFORE UPDATE` menolak `'completed' -> 'in_progress'`, menolak `DELETE`, serta mengunci `initiated_by_user_id`, `scope_type`, `started_at`, `completed_at` setelah `'completed'`.
  - Sebelum `'in_progress' -> 'completed'`, trigger memvalidasi adanya minimal `1` item dan seluruh item sudah mempunyai `actual_balance IS NOT NULL` serta `follow_up_status <> 'pending_check'`.
- **Lifecycle `reconciliation_items` Pasca Session `completed`:**
  1. Trigger `BEFORE INSERT OR DELETE ON reconciliation_items`: **Menolak keras** penambahan item baru atau penghapusan item apabila parent `reconciliation_sessions.status = 'completed'`.
  2. Trigger `BEFORE UPDATE ON reconciliation_items` ketika parent `reconciliation_sessions.status = 'completed'`:
     - **Mengunci Permanen** seluruh kolom snapshot pemeriksaan: `business_id`, `reconciliation_session_id`, `operational_account_id`, `expected_balance`, `actual_balance`, `variance` (tidak bisa diubah diam-diam!).
     - Jika `OLD.follow_up_status IN ('matched', 'explained', 'adjusted')`: menolak seluruh modifikasi lebih lanjut pada baris tersebut!
     - Jika `OLD.follow_up_status = 'pending_action'`: **hanya mengizinkan** transisi satu arah ke `'explained'` (melengkapi `variance_note`) atau ke `'adjusted'` (melalui aksi terpisah Owner yang menautkan `adjustment_journal_entry_id`, `adjusted_by_user_id`, `adjusted_at`, dan `variance_note`, serta tercatat di `audit_logs` sesuai `FR-REC-008`).

---

## 8. Entity Relationship Requirements

Mempertahankan seluruh Composite FKs 2-, 3-, dan 4-kolom dari v0.2.1 dan Conceptual Mermaid ERD (`Bab 8.2` v0.2.1 tetap akurat secara struktural karena tidak ada perubahan jumlah entitas/tabel, ditambah keterangan bahwa relasi pokok pada `transactions` dari `OD-006` menunggu keputusan desain sebelum Task 04.2).

---

## 9. Financial Data Integrity Requirements

1. **Konsistensi `current_balance`, `normal_balance` COA, & `opening_balance`:** `expected_current_balance = SUM(signed_delta semua posted ledger_entries)`. `opening_balance` dibukukan 1 kali saat inisiasi akun melalui `source_type = 'opening_balance'` ke `ledger_entries` (tanpa double-counting) dan dibekukan permanen. Direct `UPDATE current_balance` diblokir oleh DB trigger; pembaruan hanya via jalur posting ledger terproteksi + diverifikasi Deferred Constraint Trigger saat `COMMIT`.
2. **Shift Totals vs Ledger:** `shifts.total_cash_in` (Debit ke `cash_drawer`), `total_cash_out` (Credit dari `cash_drawer`), dan `expected_cash = opening_cash + total_cash_in - total_cash_out` dijaga sinkron dengan `ledger_entries` oleh mekanisme posting internal & Deferred Constraint Trigger saat `COMMIT`.
3. **Immutability Penuh:** `journal_entries` (`draft -> posted` di dalam 1 txn), `ledger_entries` (append-only), `service_fee_histories`, dan `audit_logs` dikunci trigger & DB privilege hardening. Sumber finansial (`transactions`, `account_transfers`, `operational_cash_flows`, `debt_receivable_settlements`) memakai **Alternatif B** seragam (field finansial immutable, status hanya satu arah `posted -> reversed`). `shifts` dan `reconciliation_sessions/items` mengunci snapshot pengukuran pasca penutupan/penyelesaian sambil tetap mendukung tinjauan/tindak lanjut terpisah yang diaudit.
4. **Canonical Row-Locking Order (Anti-Deadlock):**
   `(1) shifts FOR UPDATE` → `(2) transactions` target replacement (`FOR UPDATE`, bila replacement) → `(3) debts_receivables FOR UPDATE` → `(4) operational_accounts FOR UPDATE ORDER BY id ASC` → Posting `journal_entries` (`draft`) + `ledger_entries` + update cached columns → Finalisasi `journal_entries` (`posted`) → `COMMIT` *(Deferred Constraint Triggers)*.

---

## 10. Security & Data Isolation Requirements

- Pemisahan peran tetap 2 role (`OWNER`, `CASHIER`), `employees` hanya `CASHIER`, 1 perangkat aktif (`user_sessions` partial unique), idle timeout 8 jam, MFA Owner hanya untuk ganti sandi, token FCM terikat `(session_id, business_id, user_id)` mandatory.
- Proyeksi akses akun penerima fee transfer bagi Kasir (`is_fee_transfer_eligible = true`) hanya mengembalikan `{id, name, institution_name, account_category}` tanpa saldo atau no. rekening (`OD-FEE-02`).
- Pencabutan DB privilege `DELETE` & `TRUNCATE` pada tabel jurnal, buku besar, histori tarif, dan audit log; proteksi direct update `current_balance` dan `shifts.total_cash_in/out`.
- `BRILink_POS_Security_Architecture_v0.1.docx` tetap dicatat **tidak tersedia di repository** (`OD-SEC-01`).

---

## 11. Data Lifecycle & Retention

Mempertahankan kebijakan 4-tingkat (Soft-deactivate Master, Non-deletable Sumber Finansial/Shift/Rekonsiliasi, Strictly Append-only Jurnal/Ledger/Audit, dan Ephemeral Cleanup Sesi/Challenge), dengan tambahan kunci imutabilitas eksplisit pada `transactions.reversed_from_transaction_id` dan `reconciliation_items` pasca sesi `completed`.

---

## 12. Performance Requirements

Tetap pada baseline 1 outlet, 5–20 user bersamaan, 500–2.000 tx/hari. Penggunaan `current_balance` (di `operational_accounts`), `total_cash_in/out` (di `shifts`), dan `outstanding_amount` (di `debts_receivables`) sebagai materialized values yang dijamin oleh trigger + Deferred Constraint Trigger memberikan kecepatan pembacaan `O(1)` di dashboard dan laporan tanpa mengorbankan kebenaran akuntansi.

---

## 13. Backup & Recovery Requirements

Automated daily PostgreSQL backup + WAL PITR terenkripsi terpisah, disertai restore drill berkala yang memvalidasi query audit kesamaan `current_balance` vs `SUM(ledger_entries)` dan `shifts.total_cash_in/out` vs `ledger_entries`. Target RTO/RPO mengikuti penutupan `OD-014` & `OD-015`.

---

## 14. Initial Data & Seed Requirements

Seed idempoten untuk *Agen BRILink Cahaya Cell* tetap berlaku, dengan penegasan urutan inisialisasi akun bersaldo awal `> 0`: buat akun (`current_balance = 0`) → buat jurnal `'opening_balance'` (`draft`) → sisipkan baris `ledger_entries` → finalisasi jurnal `'posted'` sehingga `current_balance` & `opening_balance_journal_id` terisi melalui mekanisme posting yang sah sejak data awal.

---

## 15. Data Validation & Constraints

Ringkasan lengkap 20 mekanisme PostgreSQL enforcement, boundary tanggung jawab NestJS, dan **35 skenario Extended Validation Test Matrix** dimuat pada dokumen pendamping `docs/architecture/BRILink_POS_Database_Integrity_Validation_v0.2.2.md`.

---

## 16. Open Decisions *(Updated Register — 23 Item Terpisah & Terklasifikasi)*

Seluruh keputusan di bawah dipertahankan terbuka tanpa mengubah status menjadi `Resolved` tanpa persetujuan resmi:

### 16.1 Klasifikasi I: Mandatory Structural Decisions Before ERD Finalization (Blocker Task 04.2)

| ID | Deskripsi Keputusan | Dampak Terhadap Database | Alternatif Tersedia | Rekomendasi Teknis | Status |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **OD-006** | Pemetaan resmi akun sumber & tujuan dana pokok (Debit–Kredit) untuk setiap jenis layanan BRILink Cahaya Cell (`ISSUE 03`). | Menentukan perlunya tabel `service_accounting_rules` dan/atau kolom FK `principal_source/destination_account_id` / `settlement_account_id` pada `transactions`. | (A) Tabel `service_accounting_rules`; (B) Kolom eksplisit pada `transactions`; (H) Hybrid aturan default + snapshot akun aktual di `transactions`. | **Hybrid (A + B)** bila Cahaya Cell memakai >1 rekening BRI operasional. | **Requires Business Confirmation** |
| **OD-COA-01** | Kardinalitas `operational_accounts ↔ chart_of_accounts`: 1:1 sub-COA per akun dana vs N:1 berbagi 1 COA induk. | Menentukan apakah pembuatan rekening baru otomatis membuat sub-COA di `chart_of_accounts`. | (A) 1:1 leaf sub-COA per akun; (B) N:1 per kategori aset COA. | **1:1 (auto leaf sub-COA)** untuk kejelasan rekonsiliasi per rekening. | **Requires Business & Technical Decision** |
| **OD-FEE-01** | Perilaku `fee_payment_method` saat `actual_fee = 0` / fee gratis (`ISSUE 01`). | Menentukan nullable vs mandatory kolom `transactions.fee_payment_method` dan `CHECK` kondisionalnya. | (A) `fee_payment_method = NULL` & `fee_recipient_account_id = NULL` *(Provisional)*; (B) Isi metode default dari Owner. | **Alternatif A (`NULL`)** karena tidak ada penerimaan uang fee. | **Requires Business Confirmation** |
| **OD-FEE-02** | Penentuan rekening penerima transfer fee: dipilih Kasir dari daftar proyeksi terbatas vs 1 rekening default tetap dari Owner. | Menentukan kolom `default_fee_account_id` pada `outlets`/`businesses` vs endpoint daftar akun eligible. | (A) Pilihan terbatas `{id, name, institution_name}` tanpa saldo/no. rek; (B) 1 rekening default Owner. | Alternatif (A) dengan proteksi DTO minimal. | **Requires Business Confirmation** |
| **OD-SHIFT-01** | Model alokasi laci kasir: 1 `cash_drawer` bersama antar-shift secara berurutan di counter vs 1 `cash_drawer` per Kasir/perangkat. | Jumlah record `cash_drawer` per outlet & aturan handover. | (A) 1 `cash_drawer` per counter bergantian antar-shift; (B) 1 laci per Kasir. | Alternatif (A) didukung partial `UQ(cash_drawer_account_id) WHERE status='open'`. | **Requires Business Confirmation** |
| **OD-SHIFT-02** | *Shift Variance Carry-Forward Policy:* Perlakuan selisih kas penutupan shift (`variance <> 0`) pada `opening_cash` shift berikutnya dan saldo pembukuan. | Aturan validasi `opening_cash` shift baru & alur penyesuaian pembukuan laci. | (1) Saldo buku tetap sampai penyesuaian Owner; (2) Fisik aktual jadi `opening_cash` shift berikut + selisih dicatat terpisah; (3) Jurnal penyesuaian terpisah oleh Owner. | Pertahankan tutup shift mandiri (`BR-019`); konfirmasi praktik operasional Cahaya Cell. | **Requires Business Confirmation** |
| **OD-TRX-01** | Kardinalitas transaksi pengganti atas transaksi batal (`ISSUE 02`): maks `0..1` pengganti vs `1:N` *split replacement*. | Menentukan dipertahankan atau dilepasnya partial `UQ(reversed_from_transaction_id)` pada `transactions`. | (A) Maks `0..1` pengganti *(Provisional)*; (B) `1:N` split pengganti. | Alternatif (A) sesuai bentuk `transaction_correction_requests`. | **Requires Business Confirmation** |
| **OD-013** | Permintaan penambahan modal atau pengajuan pengeluaran oleh Kasir (`modal_request` & `expense_request` pada prototipe). | Menentukan perlu tidaknya entitas baru `cash_replenishment_requests`. | (A) Ada pengajuan Kasir + approval Owner; (B) Dikelola langsung oleh Owner. | Tunggu konfirmasi pemilik produk sebelum menambah entitas. | **Requires Business Confirmation** |
| **OD-DB-01** | Tipe kolom moneter: `BIGINT` (Rupiah bulat) vs `NUMERIC(18,2)`. | Tipe seluruh kolom nominal uang pada Prisma & DDL. | (A) `BIGINT`; (B) `NUMERIC(18,2)`. | **`BIGINT`** jika 100% dalam Rupiah bulat. | **Requires Technical Decision** |
| **OD-DB-02** | Scope keunikan `username`/`email` pada `users`: global lintas SaaS vs per `business_id`. | Unique index `users` dan desain form login SaaS kelak. | (A) `UQ(username)` global; (B) `UQ(business_id, username)`. | **`UQ(username)` global** untuk login 2-field standar. | **Requires Technical Decision** |

### 16.2 Klasifikasi II: Technical Decisions Required Before Implementation (Task 04.3 / Backend)

| ID | Deskripsi Keputusan | Dampak Terhadap Database / Sistem | Alternatif Tersedia | Rekomendasi Teknis | Status |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **OD-SEC-01** | Kebijakan keamanan detail *(karena `BRILink_POS_Security_Architecture_v0.1.docx` tidak ada di repo)*: metode MFA Owner ganti password, algoritma hash, lockout gagal login, enkripsi no. rekening/PII, strategi refresh token Web. | Struktur `owner_mfa_challenges`, `pin_hash`, metode enkripsi `account_number_encrypted`. | TOTP vs Email OTP; `Argon2id` vs `bcrypt`; App AES-256-GCM vs `pgcrypto`. | `Argon2id`, SHA-256 `refresh_token_hash`, AES-256-GCM aplikasi, TOTP/Email OTP. | **Requires Technical Decision / Missing Source Doc** |
| **OD-DB-03** | Aturan keunikan `ref_number` struk BRILink/EDC dan mekanisme penyimpanan vs query deteksi *rapid repeat*. | Index vs partial unique `transactions.ref_number`. | (A) Non-unique indexed + deteksi warning backend; (B) Partial unique. | Alternatif (A) karena input manual/layanan tanpa ref unik. | **Requires Technical & Business Decision** |
| **OD-014** | Kebijakan retensi arsip jangka panjang, format ekspor resmi, serta target RPO & RTO backup. | Strategi partisi/arsip dingin jangka panjang & frekuensi snapshot WAL. | Retensi pembukuan min. 5–7 tahun vs kebijakan UMKM lokal. | Tetapkan min. 5 tahun & backup harian PITR sebelum go-live. | **Requires Business & Technical Decision** |
| **OD-015** | Ambang target kinerja (response time p95 & target ketersediaan sistem). | Sizing instance PostgreSQL, connection pool, dan timeout query. | Berdasarkan hasil load test 5–20 user / 500–2.000 tx per hari (`AC-018`). | Tetapkan pasca uji beban tahap awal (`PRD Bab 12`). | **Requires Business & Technical Decision** |

### 16.3 Klasifikasi III: Business Decisions That Can Remain Configurable

| ID | Deskripsi Keputusan | Dampak Terhadap Database / Sistem | Alternatif Tersedia | Rekomendasi Teknis | Status |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **OD-004** | Daftar final jenis layanan BRILink Cahaya Cell dan field wajib per layanan. | Seed data `service_types` & struktur JSON `required_fields_schema`. | Konfigurasi dinamis per baris `service_types`. | Simpan sebagai master data konfigurabel. | **Requires Business Confirmation** |
| **OD-005** | Kewenangan ubah daftar fee standar & pilihan tarif `fixed` vs `tiered`. | Penggunaan kolom `fee_rule_type` & `tiered_fee_config` di `service_types`. | Tetap oleh Owner vs opsi bertingkat per nominal. | Dukung keduanya secara konfigurabel oleh Owner. | **Requires Business Confirmation** |
| **OD-007** | Kategori resmi Utang & Piutang serta kebutuhan bunga, denda, atau cicilan terjadwal. | Lookup kategori & ada tidaknya aturan cicilan lanjutan. | Tanpa bunga (sesuai praktik kasbon/piutang toko) vs dengan cicilan/bunga. | Pencatatan pokok tanpa bunga kecuali diminta Owner. | **Requires Business Confirmation** |
| **OD-008** | Batas informasi yang boleh dilihat Kasir: hanya saldo ringkas `main_cash` + `cash_drawer` vs termasuk daftar mutasi laci shift sendiri. | Filter scope endpoint `GET` Kasir terhadap `ledger_entries`. | (A) Ringkasan saja; (B) Ringkasan + list mutasi laci miliknya. | Alternatif (A) untuk menjaga privasi pembukuan. | **Requires Business Confirmation** |
| **OD-010** | Daftar preferensi kategori notifikasi yang dapat diatur oleh Owner dan Kasir. | Penambahan baris/tabel konfigurasi `notification_preferences` bila user boleh mute kategori. | Semua aktif wajib vs opsi mute kategori non-kritis. | Tambah tabel preferensi opsional jika disetujui. | **Requires Business Confirmation** |
| **OD-012** | Penetapan pengguna utama aplikasi Flutter Android (Kasir saja, Owner saja, atau keduanya). | Cakupan UI Android & pendaftaran `fcm_device_tokens` per role. | Keduanya vs fokus peran tertentu (`PRD Bab 15`). | Database mendukung kedua role secara agnostik via `platform = 'android'`. | **Requires Business Confirmation** |

### 16.4 Klasifikasi IV: Decisions Deferrable Without Compromising Database Integrity

| ID | Deskripsi Keputusan | Dampak Terhadap Database / Sistem | Alternatif Tersedia | Rekomendasi Teknis | Status |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **OD-009** | Kebutuhan pusat notifikasi real-time pada Website Owner (selain Android FCM). | Penambahan kanal WebSocket/SSE atau cukup polling HTTP terhadap tabel `notifications`. | Web Notification Center aktif vs fokus Android + badge web. | Tabel `notifications` v0.2.2 sudah mendukung keduanya tanpa ubah skema. | **Requires Business Confirmation** |
| **OD-011** | Dukungan *Offline Mode* (pencatatan tanpa koneksi internet di Android). | Penambahan metadata sinkronisasi & conflict queue. | Online-only rilis awal vs offline-capable di fase lanjut. | Pertahankan **Online-only** di rilis awal (`PRD Bab 5.2`). | **Requires Business Confirmation** |
| **OD-DB-04** | Keberadaan fitur *Ringkasan AI* (non-PRD, terlihat pada prototipe frontend). | Sembunyikan fitur vs tambah endpoint proxy/cache ringkasan AI. | Nonaktifkan di rilis awal vs aktifkan via NestJS proxy. | **Sembunyikan terlebih dahulu** agar fokus pada akurasi inti PRD. | **Requires Business Confirmation** |

---

## 17. Requirement Traceability Matrix

| Requirement / Acuan | Deskripsi Singkat | Mekanisme Tervalidasi pada `v0.2.2` |
| :--- | :--- | :--- |
| `FR-AUTH-001..007`, `NFR-SEC-01..03`, `Task 04.1.1 (Issues 07–08)` | Akun individual `OWNER`/`CASHIER`, `employees` khusus `CASHIER`, 1 perangkat aktif, idle 8 jam, MFA ganti sandi Owner, FCM token terikat sesi & user | `users`, `employees` (trigger role `CASHIER`), `user_sessions`, `owner_mfa_challenges`, `fcm_device_tokens` (`session_id NOT NULL` + 3-col FK), `audit_logs` |
| `PRD Bab 1.3, 4.1, 5.2`, `Task 04.1.2` | 1 bisnis/1 outlet awal + isolasi multi-tenant total | `businesses`, `outlets`, Composite FK `(target_id, business_id)` di seluruh relasi |
| `FR-TRX-001..012`, `FR-FEE-001..008`, `BR-001..010`, `BR-018`, `Issues 01–03, 06, 09` | Transaksi terikat shift & kasir, opsi fee Rp0 (`OD-FEE-01`), akun fee eligible saat posting, lineage reversal bebas siklus (`WITH RECURSIVE` + immutable), evaluasi pokok `OD-006` | `transactions` (4-col FK ke `shifts`, `NULL`-safe `CHECK`, trigger eligibility, trigger imutabilitas `reversed_from_transaction_id` & `WITH RECURSIVE` anti-siklus), `transaction_details`, `transaction_correction_requests` |
| `FR-SHIFT-001..009`, `BR-019..020`, `Issues 02, 05, 06, 08` | Siklus satu arah `open -> closed`, identitas immutable, pelacakan mutasi `cash_drawer` via `ledger_entries.shift_id`, cocok `outlet_id` di dalam & luar shift, konsistensi `total_cash_in/out` | `shifts` (lifecycle/identity trigger + lock `FOR UPDATE` + materialized trigger + Deferred Check), `ledger_entries` (4-col FK + `cash_drawer.outlet_id` trigger), `OD-SHIFT-01`, `OD-SHIFT-02` |
| `FR-FIN-001..009`, `NFR-DATA-01`, `Issues 01, 04, 05, 07, 10, 12` | Mapping `Operational Account ↔ COA`, rumus saldo sesuai `normal_balance` & `opening_balance` anti-double-counting, proteksi direct `UPDATE current_balance`, jurnal `draft -> posted`, reversal mirror, lifecycle seragam sumber finansial, referensi polimorfik 2-arah | `operational_accounts` (`UQ(id, business_id, coa_account_id)`, blocker trigger, `opening_balance_journal_id`), `journal_entries`, `ledger_entries`, `account_transfers`, `operational_cash_flows`, Deferred Constraint Triggers & Privilege Hardening |
| `FR-DAR-001..009`, `BR-015..017`, `Issue 11` | Utang-piutang, settlement bertahap, jaminan `outstanding_amount`, status overdue dinamis | `debts_receivables`, `debt_receivable_settlements` (Alternatif B + Deferred Trigger `outstanding_amount`) |
| `FR-REC-001..009`, `BR-021..022`, `Issue 07` | Rekonsiliasi fleksibel, imutabilitas sesi & item pasca `completed`, tindak lanjut penyesuaian terpisah berjurnal | `reconciliation_sessions`, `reconciliation_items` (lifecycle trigger + 7 `NULL`-safe `CHECK`s) |
| `FR-NOT-001..007`, `NFR-REL-01`, `Issue 12` | Pusat notifikasi persisten tahan gagal FCM, privasi layar kunci, deep-link tervalidasi API target | `notifications`, `fcm_device_tokens` |

---

## 18. Glossary

Mempertahankan seluruh istilah pada v0.2 & v0.2.1 dengan penegasan tambahan:
- **Anti-Cycle Lineage Proof (Topological DAG):** Pembuktian matematis dan penegakan trigger (`WITH RECURSIVE` + imutabilitas `reversed_from_transaction_id` sejak `INSERT`) bahwa rantai transaksi pengganti tidak pernah membentuk siklus dua node atau lebih.
- **Controlled Balance Update / Direct-Update Blocker:** Mekanisme trigger PostgreSQL yang menolak pengubahan kolom saldo tersimpan (`current_balance`, `total_cash_in`, `total_cash_out`) melalui `UPDATE` langsung di luar jalur transaksi posting `ledger_entries` yang sah.
- **Normal Balance COA:** Sisi saldo normal suatu akun akuntansi (`'debit'` untuk Aset & Beban, `'credit'` untuk Kewajiban, Ekuitas, & Pendapatan) yang menentukan apakah mutasi `Debit`/`Credit` menambah atau mengurangi saldo akun tersebut.
- **Provisional Candidate Design:** Spesifikasi constraint atau indeks awal pada dokumen arsitektur yang siap diterapkan apabila kandidat opsi tertentu dipilih, tetapi belum dianggap final sebelum `Open Decision` terkait dikonfirmasi secara resmi.
