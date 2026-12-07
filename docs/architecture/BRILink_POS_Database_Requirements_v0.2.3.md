# BRILink POS — Database Requirements Specification v0.2.3

---

## 1. Document Control

| Elemen | Keterangan |
| :--- | :--- |
| **Judul Dokumen** | Database Requirements Specification — BRILink POS |
| **Versi Dokumen** | **0.2.3** *(Targeted Correction — Pre-ERD / Pre-Prisma Schema)* |
| **Tanggal Revisi** | 3 Desember 2026 |
| **Dokumen Baseline** | `docs/architecture/BRILink_POS_Database_Requirements_v0.2.2.md` *(v0.1, v0.2, v0.2.1, v0.2.2 dipertahankan utuh)* |
| **Dokumen Pendamping v0.2.3** | - `docs/architecture/BRILink_POS_Database_Integrity_Validation_v0.2.3.md`<br>- `audit/LAPORAN_TASK_04_1_3_TARGETED_CORRECTION_V0_2_3.md` |
| **Objek Implementasi Awal** | Agen BRILink Cahaya Cell (1 Bisnis, 1 Outlet Aktif; siap ekspansi SaaS) |
| **Target Stack Penyimpanan** | PostgreSQL + Prisma ORM pada Backend NestJS (Modular Monolith) |
| **Status Dokumen** | Selesai Targeted Correction — **NO-GO untuk Full Prisma Schema** sebelum 9 Structural Blockers ditutup *(Conditional GO parsial hanya untuk draft domain non-blocking)* |

### 1.1 Riwayat Revisi Ringkas

| Versi | Tanggal | Ringkasan Perubahan |
| :--- | :--- | :--- |
| **0.1 – 0.2.2** | 3 Desember 2026 | Spesifikasi dasar 9 domain/28 entitas, validasi integritas PostgreSQL, anti-siklus replacement, imutabilitas shift/rekonsiliasi, & audit 20 mekanisme enforcement. |
| **0.2.3** | 3 Desember 2026 | **Targeted Correction 5 Area:** (1) Pemisahan presisi PostgreSQL **`BEFORE INSERT` trigger** (untuk mengisi `NEW.running_balance_after`) dan **`AFTER INSERT` `SECURITY DEFINER` trigger** (untuk memperbarui `current_balance` & `shifts.total_cash_in/out`); (2) Penghapusan celah GUC `SET LOCAL` dengan **pencabutan hak `UPDATE` kolom saldo pada `app_role`** sehingga `current_balance` mustahil dilewati role aplikasi; (3) Penegasan konsistensi lifecycle reversal & kewajiban **`account_type = 'asset'` + `normal_balance = 'debit'`** pada seluruh `operational_accounts`; (4) Sinkronisasi seluruh referensi jumlah validation test menjadi **36 skenario** (`VT-01` s/d `VT-36`); (5) Reklasifikasi **`OD-013`** (additive/deferrable) dan **`OD-SEC-01`** (blocker implementasi Auth/Keamanan NestJS, bukan blocker ERD Core Task 04.2). |

---

## 2. Introduction & Arsitektur Inti *(Ringkasan Dipertahankan dari v0.2.2)*

Dokumen ini mempertahankan sepenuhnya seluruh **9 Domain Bisnis (Domain A–I)**, **28 Entitas Kandidat**, standar `UUID` + `TIMESTAMPTZ` (UTC), tipe uang eksak (`OD-DB-01`), `NULL`-safe `CHECK` constraints, Composite FKs 2–4 kolom, dan Canonical Row-Locking Order dari **v0.2.2**, tanpa menambah fitur atau entitas baru.

**Klasifikasi Pernyataan:** Requirement terkonfirmasi PRD/keamanan dipisahkan tegas dari rekomendasi mekanisme PostgreSQL, desain provisional (`OD-FEE-01`, `OD-TRX-01`), dan `Open Decisions` (`Bab 16`).

---

## 3. Database Architecture Context & Privilege Model

| Lapisan | Teknologi | Peran Penegakan Integritas |
| :--- | :--- | :--- |
| **Database Engine** | PostgreSQL | Menegakkan PK/Composite FK, Partial Unique Indexes, `NULL`-safe `CHECK`, Lifecycle Triggers, **`BEFORE` & `AFTER` `SECURITY DEFINER` Posting Triggers**, Deferred Constraint Triggers saat `COMMIT`, serta **Column-Level Privilege Revocation** terhadap `app_role`. |
| **Database Roles** | `db_owner` *(migrasi/DDL)* vs `app_role` *(NestJS/Prisma runtime)* | `app_role` tidak memiliki hak `UPDATE` pada kolom saldo tersimpan (`current_balance`, `opening_balance`, `shifts.total_cash_in/out/expected_cash`) dan tidak memiliki hak `DELETE`/`TRUNCATE` pada tabel jurnal, buku besar, tarif historis, maupun audit log. |
| **ORM & Backend** | Prisma + NestJS (Modular Monolith) | Membungkus mutasi dalam `prisma.$transaction`, menjalankan urutan lock kanonis, RBAC, DTO projection aman Kasir, dan idempotency orchestration. |

---

## 4. Database Scope & 5. Business Data Domains

Tetap sama seperti **v0.2.2**: **9 Domain (A–I)** untuk **1 bisnis & 1 outlet aktif awal (*Agen BRILink Cahaya Cell*)**, siap multi-tenant SaaS, tanpa role `SUPERVISOR`, tanpa eksekusi perbankan langsung, tanpa iOS, dan tanpa mode offline pada rilis awal.

---

## 6. Entity Inventory (28 Entitas — Tetap Utuh)

Seluruh **28 entitas kandidat** dipertahankan identik dengan `v0.2.2` (`1. businesses` s/d `28. priority_rule_settings`), dengan koreksi mekanisme PostgreSQL pada Entitas `8`, `12`, `15`, `18`, `19`, `20`, dan reklasifikasi tata kelola pada `Bab 16`.

---

## 7. Data Requirements *(Koreksi Terarah v0.2.3)*

> Seluruh spesifikasi entitas yang tidak disebut di bawah (`1–7`, `9–11`, `13–14`, `16–17`, `21–28`) berlaku tetap sebagaimana tercantum pada **v0.2.1** & **v0.2.2**.

### 7.1 Entitas 8, 18, & 20: `operational_accounts`, `chart_of_accounts`, & `ledger_entries` *(Koreksi 1, 2, & 3)*

#### A. Kewajiban `normal_balance` COA pada `operational_accounts` *(Koreksi 3)*
- Untuk menjaga keselarasan matematis antara `operational_accounts.current_balance`, `shifts.total_cash_in/out`, dan pembalikan `journal_entries`:
  - Trigger `BEFORE INSERT OR UPDATE OF coa_account_id ON operational_accounts` **mewajibkan** setiap akun dana operasional (`cash_drawer`, `main_cash`, `safe_vault`, `bank_account`, `digital_account`) hanya dapat ditautkan ke `chart_of_accounts` yang memiliki **`account_type = 'asset'` DAN `normal_balance = 'debit'`**.
  - **Konsekuensi Konsisten:** Pada seluruh akun operasional dana, `entry_side = 'debit'` selalu bermakna penambahan saldo (`+amount`), dan `entry_side = 'credit'` selalu bermakna pengurangan saldo (`-amount`). Sementara itu, rumus umum berbasis `coa.normal_balance` tetap berlaku pada pelaporan COA akun non-aset (`liability`, `equity`, `revenue`, `expense`).

#### B. Pemisahan `BEFORE INSERT` vs `AFTER INSERT` Trigger untuk `running_balance_after` *(Koreksi 1)*
Karena PostgreSQL hanya mengizinkan modifikasi record `NEW.*` sebelum ditulis ke disk pada `BEFORE` trigger (dan modifikasi `NEW` pada `AFTER` trigger tidak memengaruhi data tersimpan, sedangkan `UPDATE ledger_entries` setelah insert bertentangan dengan sifat append-only):
1. **`BEFORE INSERT ON ledger_entries` Trigger:**
   - Memvalidasi `journal_entries.status = 'draft'`, kesesuaian `(operational_account_id, business_id, coa_account_id)`, dan aturan `cash_drawer` + `outlet_id` + `shift_id`.
   - Jika `NEW.operational_account_id IS NOT NULL`: mengunci baris `operational_accounts` dengan **`SELECT current_balance FROM operational_accounts WHERE id = NEW.operational_account_id FOR UPDATE`**, menghitung `signed_delta` berdasarkan `coa.normal_balance` (`+NEW.amount` untuk `'debit'`, `-NEW.amount` untuk `'credit'`), lalu **mengisi `NEW.running_balance_after := current_balance + signed_delta` langsung pada `NEW` sebelum baris ditulis ke heap** (sehingga `ledger_entries` 100% bebas `UPDATE`!).
   - *Catatan urutan baris:* Bila satu transaksi menyisipkan >1 baris `ledger_entries` ke `operational_account_id` yang sama, eksekusi berurutan trigger `BEFORE INSERT` + `AFTER INSERT` per baris (*row-level trigger*) memastikan setiap baris membaca `current_balance` terbarukan dari baris sebelumnya dalam transaksi yang sama.
2. **`AFTER INSERT ON ledger_entries` Trigger (`SECURITY DEFINER`):**
   - Dijalankan otomatis segera setelah `BEFORE INSERT` dan penyisipan baris `ledger_entries` selesai.
   - Menggunakan fungsi bertipe **`SECURITY DEFINER` milik `db_owner` (`SET search_path = public, pg_temp`)** untuk:
     - Memperbarui `operational_accounts`: `SET current_balance = current_balance + signed_delta, version = version + 1`.
     - Jika `NEW.shift_id IS NOT NULL`: memperbarui `shifts`: menambah `total_cash_in` (`debit`) atau `total_cash_out` (`credit`), dan menghitung ulang `expected_cash = opening_cash + total_cash_in - total_cash_out`.

#### C. Proteksi Non-Bypassable pada `current_balance` & `shifts.total_cash_in/out` *(Koreksi 2)*
Mekanisme `SET LOCAL app.*` pada v0.2.2 **diganti total** karena variabel sesi dapat diset sendiri oleh `app_role`. Pengamanan baru yang **tidak dapat dilewati oleh `app_role`** terdiri atas 3 lapis:
1. **Column-Level Privilege Revocation:**
   - `REVOKE UPDATE (current_balance, opening_balance, opening_balance_journal_id, coa_account_id, version) ON operational_accounts FROM app_role;` *(hanya atribut deskriptif/operasional aman seperti `name`, `is_active`, `is_fee_transfer_eligible`, `min_threshold_amount`, `max_threshold_amount` yang boleh di-`UPDATE` oleh `app_role`)*.
   - `REVOKE UPDATE (opening_cash, total_cash_in, total_cash_out, expected_cash, cashier_user_id, outlet_id, cash_drawer_account_id, opened_at) ON shifts FROM app_role;`
   - `REVOKE DELETE, TRUNCATE ON operational_accounts, shifts, journal_entries, ledger_entries, service_fee_histories, audit_logs FROM app_role;`
2. **`SECURITY DEFINER` Trigger Encapsulation:**
   - Hanya trigger `AFTER INSERT ON ledger_entries` (fungsi trigger bertipe `RETURNS TRIGGER SECURITY DEFINER` yang dimiliki `db_owner` — dan menurut aturan PostgreSQL fungsi `RETURNS TRIGGER` **tidak dapat dipanggil langsung** via `SELECT` oleh SQL klien!) yang memiliki hak untuk mengubah `operational_accounts.current_balance` maupun `shifts.total_cash_in/out/expected_cash`.
   - Trigger tersebut hanya dapat terpicu ketika baris `ledger_entries` disisipkan ke `journal_entries` yang sedang berada dalam status `'draft'` di dalam transaksi yang wajib lulus seluruh **Deferred Constraint Triggers** saat `COMMIT`.
3. **Final Defense (`BEFORE UPDATE` Guard + Deferred Check):**
   - `BEFORE UPDATE` trigger memeriksa `current_user` (menolak perubahan kolom saldo jika dipanggil oleh `app_role` di luar fungsi trigger `db_owner`), dan **Deferred Constraint Trigger** memverifikasi di akhir transaksi bahwa `operational_accounts.current_balance == SUM(signed_delta semua posted ledger_entries)` serta `shifts.total_cash_in/out` cocok dengan agregat `ledger_entries`.

### 7.2 Konsistensi Lifecycle Transaksi Reversal & `normal_balance` COA *(Koreksi 3)*
Verifikasi keselarasan end-to-end proses pembatalan/koreksi transaksi `T1` (`status = 'posted'`, `journal_entry_id = J1`):
1. **Identitas & Status `T1`:** Transaksi `T1` tetap mempertahankan `shift_id = Shift 1` dan `journal_entry_id = J1`. Perubahan pada `T1` hanya mengizinkan transisi satu arah `'posted' -> 'reversed'` dengan mengisi `reversal_journal_entry_id = J_rev`.
2. **Jurnal Pembalik `J_rev`:**
   - Dibuat dengan `entry_kind = 'reversal'`, `reverses_journal_id = J1`, `source_type = 'transaction_reversal'`, `source_id = T1.id`.
   - Deferred Constraint Trigger memverifikasi bahwa setiap pasangan `(coa_account_id, operational_account_id)` pada `J1` dibalik 1:1 sisi `debit` ↔ `credit` dengan nominal sama pada `J_rev`.
   - Karena seluruh `operational_accounts` wajib ber-COA `'asset'` (`normal_balance = 'debit'`), maka pembalikan sisi `debit` ↔ `credit` otomatis menghasilkan `-signed_delta` yang menihilkan dampak saldo `J1` secara eksak pada `current_balance` akun kasir maupun akun bank/digital terkait (termasuk fee transfer maupun fee tunai!).
   - Jika `J_rev` menyentuh `cash_drawer` dan saat eksekusi reversal terdapat shift aktif (`Shift 2` `'open'`), mutasi kas laci menempel pada `Shift 2` (`ledger_entries.shift_id = Shift 2.id`); bila tidak ada shift terbuka, `shift_id = NULL`. **`Shift 1` yang sudah `'closed'` tidak pernah dimodifikasi.**
3. **Transaksi Pengganti `T2` (bila koreksi menghasilkan pencatatan ulang, tunduk pada `OD-TRX-01`):**
   - `T2` mencatat `reversed_from_transaction_id = T1.id` sejak `INSERT` (immutable, bebas siklus via DAG + `WITH RECURSIVE` guard) dan dibukukan dengan jurnal standar baru `J2` terhadap shift aktif saat ini (catatan: apabila koreksi dilakukan setelah shift `T1` ditutup, penentuan apakah transaksi pengganti wajib dibuka pada shift aktif Kasir atau boleh via penyesuaian Owner dicatat dalam lingkup operasional `OD-TRX-01`).

---

## 8–14. Ringkasan Konsistensi Bab Lainnya

- **Bab 8 (ER & Conceptual ERD):** Mempertahankan seluruh Composite FKs 2-, 3-, dan 4-kolom beserta Conceptual Mermaid ERD dari `v0.2.1` / `v0.2.2`.
- **Bab 9–14 (Financial Integrity, Security, Lifecycle, Performance, Backup, Seed):** Tetap berlaku utuh dari `v0.2.2` dengan penguatan proteksi `current_balance` (`app_role` privilege revocation + `SECURITY DEFINER` trigger) dan pemisahan `BEFORE`/`AFTER` trigger untuk `running_balance_after`.

---

## 15. Data Validation & Constraints *(Koreksi 4 — Sinkronisasi 36 Skenario)*

Seluruh dokumentasi pengesahan integritas — meliputi **20 mekanisme PostgreSQL enforcement**, batas tanggung jawab NestJS, dan **36 skenario Extended Validation Test Matrix (`VT-01` s/d `VT-36`)** — disinkronkan secara seragam pada:  
`docs/architecture/BRILink_POS_Database_Integrity_Validation_v0.2.3.md`.

---

## 16. Open Decisions *(Reklasifikasi OD-013 & OD-SEC-01 — Koreksi 5)*

Seluruh **23 Open Decisions** dipertahankan statusnya tanpa ada yang diubah menjadi `Resolved`. **Perubahan klasifikasi terarah pada v0.2.3:**
- **`OD-013` dipindahkan dari Blocker Task 04.2 → Klasifikasi IV (`Deferrable / Additive Extension`):** Fitur pengajuan modal/pengeluaran Kasir (`cash_replenishment_requests`) bersifat aditif murni terhadap skema inti dan tidak mengubah satu pun relasi di antara 28 entitas dasar. Task 04.2 dapat berjalan penuh tanpa menunggu `OD-013`.
- **`OD-SEC-01` dipertegas sebagai Klasifikasi II (`Technical Before Implementation / Auth Module`) dan DIKELUARKAN dari daftar penghambat ERD Inti Task 04.2:** Meski `BRILink_POS_Security_Architecture_v0.1.docx` masih belum tersedia di repository, kolom autentikasi pada ERD (`password_hash`, `pin_hash`, `refresh_token_hash`, `mfa_method`, `otp_code_hash`, `account_number_encrypted`) sudah agnostik terhadap algoritma hash, metode MFA (TOTP/Email OTP), lockout, maupun mekanisme cookie/bearer. Dengan demikian, `OD-SEC-01` **hanya memblokir implementasi keamanan/Auth (Task 04.3+), bukan perancangan ERD & skema relasional keuangan (Task 04.2)**.

### Ringkasan Matriks Klasifikasi 23 Open Decisions (`v0.2.3`)

| Klasifikasi | Daftar ID | Jumlah | Implikasi Terhadap Task 04.2 (ERD & Prisma Schema) |
| :--- | :--- | :---: | :--- |
| **I. Mandatory Structural Blockers Before Task 04.2** | `OD-006`, `OD-COA-01`, `OD-FEE-01`, `OD-FEE-02`, `OD-SHIFT-01`, `OD-SHIFT-02`, `OD-TRX-01`, `OD-DB-01`, `OD-DB-02` | **9 ID** | **Harus dikunci sebelum finalisasi ERD & Prisma Schema.** Memengaruhi kolom FK `transactions`, unik index, nullability kolom fee, dan tipe kolom nominal/username. |
| **II. Technical Decisions Before Backend Implementation (Non-Blocker Core ERD)** | `OD-SEC-01` *(direklasifikasi dari blocker ERD)*, `OD-DB-03`, `OD-014`, `OD-015` | **4 ID** | Tidak memblokir penyusunan ERD inti Task 04.2; wajib dikunci sebelum implementasi Auth NestJS (`OD-SEC-01`), migrasi index final (`OD-DB-03`), dan go-live produksi. |
| **III. Configurable Business Decisions** | `OD-004`, `OD-005`, `OD-007`, `OD-008`, `OD-010`, `OD-012` | **6 ID** | Ditampung oleh tabel master/config (`service_types`, `debts_receivables`, RBAC endpoint, prefs). Tidak menghalangi ERD. |
| **IV. Deferrable / Additive Without Breaking Core Schema** | `OD-013` *(direklasifikasi dari blocker)*, `OD-009`, `OD-011`, `OD-DB-04` | **4 ID** | Dapat ditambahkan belakangan tanpa mematahkan 28 entitas dasar (`OD-013` tinggal menambah 1 tabel aditif bila disetujui). |

*(Rincian deskripsi, alternatif, dan rekomendasi tiap-tiap dari 23 ID tetap mengacu konsisten pada Bab 16 `v0.2.2` dengan status pending yang sama).*

---

## 17. Requirement Traceability Matrix & 18. Glossary

Traceability Matrix dan Glossary mengikuti `v0.2.2`, dengan pembaruan penegasan pada baris `FR-FIN-001..009` dan `NFR-DATA-01` bahwa proteksi `current_balance` memakai **Column Privilege Revocation + `SECURITY DEFINER` `AFTER INSERT` trigger** sementara `running_balance_after` diisi pada **`BEFORE INSERT` trigger**, serta pembatasan `operational_accounts` hanya pada COA ber-`asset` + `debit`-normal.
