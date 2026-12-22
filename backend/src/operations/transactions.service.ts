import { randomUUID } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import { appError, isUniqueViolation } from '../common/app-error.js';
import { OUTLET_TIME_ZONE, localPeriod, nextNumber, postJournal, systemCoaId, type JournalLine } from '../common/ledger.js';
import { DatabaseService, type Queryable } from '../database/database.service.js';
import type { Actor } from '../settings/services.service.js';
import type { CreateTransactionDto } from './operations.schemas.js';
import { sweepOverdueShifts } from '../common/shift-sweep.js';
import { ShiftsService } from './shifts.service.js';

interface TxRow {
  id: string;
  transaction_code: string;
  service_name: string;
  principal_amount: string;
  actual_fee: string;
  standard_fee: string;
  mode: 'HANDOVER' | 'SELF_TRANSFER';
  is_special_fee: boolean;
  special_fee_note: string | null;
  fee_payment_method: 'CASH' | 'TRANSFER' | null;
  principal_account_name: string | null;
  customer_name: string | null;
  ref_number: string | null;
  status: 'POSTED' | 'REVERSED';
  occurred_at: Date;
}

const toView = (t: TxRow) => ({
  id: t.id,
  code: t.transaction_code,
  serviceName: t.service_name,
  principalAmount: Number(t.principal_amount),
  actualFee: Number(t.actual_fee),
  standardFee: Number(t.standard_fee),
  mode: t.mode,
  isSpecialFee: t.is_special_fee,
  specialFeeNote: t.special_fee_note,
  feePaymentMethod: t.fee_payment_method,
  principalAccountName: t.principal_account_name,
  customerName: t.customer_name,
  refNumber: t.ref_number,
  status: t.status,
  occurredAt: t.occurred_at,
});

const SELECT_VIEW = `
  SELECT t.id, t.transaction_code, s.name AS service_name, t.principal_amount, t.actual_fee, t.standard_fee, t.mode, t.is_special_fee,
         t.special_fee_note, t.fee_payment_method, a.name AS principal_account_name, t.customer_name, t.ref_number, t.status, t.occurred_at
    FROM transactions t JOIN service_types s ON s.id = t.service_type_id LEFT JOIN operational_accounts a ON a.id = t.principal_account_id`;

@Injectable()
export class TransactionsService {
  constructor(
    @Inject(DatabaseService) private readonly db: DatabaseService,
    @Inject(ShiftsService) private readonly shifts: ShiftsService,
  ) {}

  /** Pilihan untuk formulir kasir: layanan aktif beserta fee, rekening (tanpa saldo), dan sumber kas. */
  async options(actor: Actor) {
    const services = await this.db.query<{ id: string; name: string; fund_flow: string; fee_follows_principal_account: boolean }>(
      `SELECT id, name, fund_flow, fee_follows_principal_account FROM service_types WHERE business_id = $1 AND is_active ORDER BY sort_order, name`,
      [actor.businessId],
    );
    const tiers = await this.db.query<{ service_type_id: string; min_amount: string; max_amount: string | null; fee_amount: string }>(
      `SELECT t.service_type_id, t.min_amount, t.max_amount, t.fee_amount
         FROM service_fee_tiers t JOIN service_types s ON s.id = t.service_type_id
        WHERE s.business_id = $1 AND t.valid_to IS NULL ORDER BY t.min_amount`,
      [actor.businessId],
    );
    const accounts = await this.db.query<{ id: string; name: string; category: string; institution_name: string | null }>(
      `SELECT id, name, category, institution_name FROM operational_accounts
        WHERE business_id = $1 AND is_active AND category IN ('BANK_ACCOUNT', 'DIGITAL_ACCOUNT') ORDER BY name`,
      [actor.businessId],
    );
    const cash = await this.db.query<{ id: string; name: string; category: string; current_balance: string }>(
      `SELECT id, name, category, current_balance FROM operational_accounts
        WHERE business_id = $1 AND is_active AND (category = 'MAIN_CASH' OR (category = 'CASH_DRAWER' AND cashier_user_id = $2))
        ORDER BY category DESC`,
      [actor.businessId, actor.userId],
    );
    const hideDrawer = await this.shifts.recountRequested(this.db, actor.userId);
    return {
      services: services.rows.map((s) => ({
        id: s.id, name: s.name, fundFlow: s.fund_flow, feeFollowsPrincipalAccount: s.fee_follows_principal_account,
        tiers: tiers.rows.filter((t) => t.service_type_id === s.id).map((t) => ({ minAmount: Number(t.min_amount), maxAmount: t.max_amount === null ? null : Number(t.max_amount), feeAmount: Number(t.fee_amount) })),
      })),
      accounts: accounts.rows.map((a) => ({ id: a.id, name: a.name, category: a.category, institutionName: a.institution_name })),
      // Saldo laci sendiri dan Kas Induk boleh dilihat kasir (read-only); saldo rekening bank tidak ditampilkan.
      cashSources: cash.rows.map((c) => ({ source: c.category === 'MAIN_CASH' ? 'MAIN_CASH' : 'OWN_DRAWER', accountId: c.id, name: c.name, balance: hideDrawer && c.category === 'CASH_DRAWER' ? null : Number(c.current_balance) })),
    };
  }

  private async accountById(db: Queryable, businessId: string, id: string, label: string) {
    const { rows } = await db.query<{ id: string; coa_account_id: string; category: string; current_balance: string }>(
      `SELECT id, coa_account_id, category, current_balance FROM operational_accounts
        WHERE id = $1 AND business_id = $2 AND is_active AND category IN ('BANK_ACCOUNT', 'DIGITAL_ACCOUNT')`,
      [id, businessId],
    );
    if (!rows[0]) throw appError(400, 'INVALID_ACCOUNT', `${label} tidak valid atau sudah nonaktif.`);
    return rows[0];
  }

  /**
   * Mencatat satu transaksi beserta jurnal dan perubahan saldonya secara atomik.
   * Template aliran dana (OD-006/COA-01):
   *  - CASH_IN_ACCOUNT_OUT (transfer, top-up, bayar tagihan): kas bertambah, saldo rekening berkurang.
   *  - ACCOUNT_IN_CASH_OUT (tarik tunai): saldo rekening bertambah, kas berkurang.
   * Fee diakui sebagai pendapatan 4101. Fee tunai masuk ke laci kasir pelaku; fee transfer ke rekening penerima.
   */
  async create(actor: Actor, dto: CreateTransactionDto) {
    await sweepOverdueShifts(this.db, actor.userId); // shift yang terlewat > batas harus sudah tertutup sebelum transaksi dicatat
    return this.db.transaction(async (tx) => {
      const shift = await this.shifts.openShiftOf(tx, actor.userId, 'SHARE');
      if (!shift) {
        if (await this.shifts.recentAutoClose(tx, actor.userId)) {
          throw appError(409, 'SHIFT_AUTO_CLOSED', 'Shift Anda sudah ditutup otomatis oleh sistem karena tidak ditutup setelah jadwalnya berakhir. Absen dan buka shift baru sesuai jadwal.');
        }
        throw appError(409, 'NO_OPEN_SHIFT', 'Buka shift terlebih dahulu sebelum mencatat transaksi.');
      }

      // Kirim ulang dengan kunci yang sama mengembalikan transaksi yang sama, bukan transaksi ganda.
      const dup = await tx.query<TxRow & { cashier_user_id: string }>(`${SELECT_VIEW.replace('SELECT t.id', 'SELECT t.cashier_user_id, t.id')} WHERE t.business_id = $1 AND t.idempotency_key = $2`, [actor.businessId, dto.idempotencyKey]);
      if (dup.rows[0]) {
        if (dup.rows[0].cashier_user_id !== actor.userId) throw appError(409, 'IDEMPOTENCY_CONFLICT', 'Kunci transaksi sudah dipakai.');
        return { transaction: toView(dup.rows[0]), duplicate: true, warnings: [] as string[] };
      }

      const svc = (await tx.query<{ id: string; name: string; fund_flow: 'CASH_IN_ACCOUNT_OUT' | 'ACCOUNT_IN_CASH_OUT'; fee_follows_principal_account: boolean; code: string }>(
        `SELECT id, code, name, fund_flow, fee_follows_principal_account FROM service_types WHERE id = $1 AND business_id = $2 AND is_active`,
        [dto.serviceId, actor.businessId],
      )).rows[0];
      if (!svc) throw appError(400, 'INVALID_SERVICE', 'Layanan tidak ditemukan atau sudah nonaktif.');

      const selfTransfer = dto.mode === 'SELF_TRANSFER';
      if (selfTransfer && svc.fund_flow !== 'CASH_IN_ACCOUNT_OUT') {
        throw appError(400, 'MODE_NOT_ALLOWED', 'Mode "pelanggan transfer sendiri" hanya untuk layanan transfer, top up, dan tagihan.');
      }
      if (svc.fund_flow === 'CASH_IN_ACCOUNT_OUT' && dto.cashSource === 'MAIN_CASH') {
        throw appError(400, 'CASH_SOURCE_NOT_ALLOWED', 'Uang dari pelanggan selalu masuk ke laci kasir, bukan Kas Induk.');
      }
      if (selfTransfer ? dto.principalAccountId : !dto.principalAccountId) {
        throw appError(400, selfTransfer ? 'ACCOUNT_NOT_ALLOWED' : 'ACCOUNT_REQUIRED', selfTransfer ? 'Pelanggan transfer sendiri tidak memakai rekening agen.' : 'Pilih rekening.');
      }
      // Nama pelanggan wajib untuk transaksi baru (kolom lama tetap boleh kosong untuk data lama).
      if (!dto.customerName || dto.customerName.length < 2) throw appError(400, 'CUSTOMER_NAME_REQUIRED', 'Isi nama pelanggan.');
      // Nomor HP boleh kosong; bila diisi harus nomor yang valid.
      if (dto.customerPhone && dto.customerPhone.replace(/\D/g, '').length < 8) throw appError(400, 'CUSTOMER_PHONE_INVALID', 'Nomor HP pelanggan belum valid. Kosongkan bila tidak ada.');
      if (svc.fund_flow === 'CASH_IN_ACCOUNT_OUT') {
        if (!dto.destinationAccount) throw appError(400, 'DESTINATION_REQUIRED', 'Isi rekening atau nomor tujuan.');
        if (/transfer/i.test(`${svc.code} ${svc.name}`) && !dto.destinationName) throw appError(400, 'DESTINATION_NAME_REQUIRED', 'Isi nama penerima.');
      }

      const principal = selfTransfer ? null : await this.accountById(tx, actor.businessId, dto.principalAccountId!, 'Rekening');

      // Sumber kas: laci sendiri, atau Kas Induk bersama.
      const cashRow = (
        await tx.query<{ id: string; coa_account_id: string }>(
          dto.cashSource === 'MAIN_CASH'
            ? `SELECT id, coa_account_id FROM operational_accounts WHERE business_id = $1 AND outlet_id = $2 AND category = 'MAIN_CASH' AND is_active`
            : `SELECT id, coa_account_id FROM operational_accounts WHERE business_id = $1 AND id = $2`,
          [actor.businessId, dto.cashSource === 'MAIN_CASH' ? shift.outlet_id : shift.cash_drawer_account_id],
        )
      ).rows[0];
      if (!cashRow) throw appError(409, 'NO_CASH_SOURCE', 'Kas Induk belum disiapkan.');
      const drawer = (await tx.query<{ id: string; coa_account_id: string }>(`SELECT id, coa_account_id FROM operational_accounts WHERE id = $1`, [shift.cash_drawer_account_id])).rows[0];

      // Fee standar dari jenjang yang berlaku saat ini.
      const tier = (await tx.query<{ fee_amount: string; system_fee: string; commission_percent: string }>(
        `SELECT fee_amount, system_fee, commission_percent FROM service_fee_tiers
          WHERE service_type_id = $1 AND valid_from <= now() AND (valid_to IS NULL OR valid_to > now())
            AND min_amount <= $2 AND (max_amount IS NULL OR max_amount >= $2)`,
        [svc.id, dto.principalAmount],
      )).rows[0];
      if (!tier) throw appError(409, 'NO_FEE_TIER', 'Fee standar untuk nominal ini belum diatur. Hubungi Owner.');
      const standardFee = Number(tier.fee_amount);
      // Fee dalam (admin sistem BRI) dan komisi tidak diubah kasir: nilainya snapshot dari pengaturan Owner.
      // Mode pelanggan transfer sendiri tidak melewati sistem agen, jadi tidak ada fee dalam maupun komisi.
      const systemFee = selfTransfer ? 0 : Number(tier.system_fee);
      const commissionPercent = selfTransfer ? 0 : Number(tier.commission_percent);
      // Komisi dibulatkan ke bawah ke Rupiah (hitung dalam persen x 100 agar bebas galat pecahan).
      const commissionAmount = Math.floor((systemFee * Math.round(commissionPercent * 100)) / 10_000);
      const special = dto.feeMode === 'SPECIAL';
      const actualFee = special ? dto.specialFee! : standardFee;

      // Cara terima fee dan rekening penerimanya.
      let feeAccountId: string | null = null;
      let feeCoaId: string | null = null;
      if (selfTransfer) {
        if (actualFee <= 0) throw appError(400, 'FEE_REQUIRED', 'Pada mode pelanggan transfer sendiri, fee luar harus lebih dari Rp0.');
        if (dto.feePaymentMethod && dto.feePaymentMethod !== 'CASH') throw appError(400, 'FEE_METHOD_INVALID', 'Fee mode ini dibayar tunai ke laci kasir.');
        if (dto.feeAccountId) throw appError(400, 'FEE_ACCOUNT_NOT_ALLOWED', 'Fee tunai masuk ke laci kasir, bukan rekening.');
        feeAccountId = drawer.id;
        feeCoaId = drawer.coa_account_id;
      } else if (actualFee > 0) {
        if (!dto.feePaymentMethod) throw appError(400, 'FEE_METHOD_REQUIRED', 'Pilih cara terima fee: tunai atau transfer.');
        if (dto.feePaymentMethod === 'CASH') {
          if (dto.feeAccountId) throw appError(400, 'FEE_ACCOUNT_NOT_ALLOWED', 'Fee tunai masuk ke laci kasir, bukan rekening.');
          feeAccountId = drawer.id;
          feeCoaId = drawer.coa_account_id;
        } else if (svc.fee_follows_principal_account) {
          if (dto.feeAccountId && dto.feeAccountId !== principal!.id) throw appError(400, 'FEE_ACCOUNT_LOCKED', 'Untuk layanan ini fee masuk ke rekening yang sama dengan uang pokok.');
          feeAccountId = principal!.id;
          feeCoaId = principal!.coa_account_id;
        } else {
          if (!dto.feeAccountId) throw appError(400, 'FEE_ACCOUNT_REQUIRED', 'Pilih rekening penerima fee.');
          const fa = await this.accountById(tx, actor.businessId, dto.feeAccountId, 'Rekening penerima fee');
          feeAccountId = fa.id;
          feeCoaId = fa.coa_account_id;
        }
      } else if (dto.feePaymentMethod || dto.feeAccountId) {
        throw appError(400, 'FEE_NOT_APPLICABLE', 'Fee Rp0 tidak memerlukan cara terima fee.');
      }

      // Jurnal. Debit = kredit selalu: uang pokok bergerak dua sisi, fee masuk ke pendapatan.
      const P = dto.principalAmount;
      const desc = `${svc.name} ${dto.refNumber ? `(${dto.refNumber})` : ''}`.trim();
      const lines: JournalLine[] = [];
      if (!selfTransfer) {
        const pr = principal!;
        lines.push(
          ...(svc.fund_flow === 'CASH_IN_ACCOUNT_OUT'
            ? [
                { coaId: cashRow.coa_account_id, accountId: cashRow.id, shiftId: shift.id, side: 'DEBIT' as const, amount: P, description: desc },
                { coaId: pr.coa_account_id, accountId: pr.id, shiftId: shift.id, side: 'CREDIT' as const, amount: P, description: desc },
              ]
            : [
                { coaId: pr.coa_account_id, accountId: pr.id, shiftId: shift.id, side: 'DEBIT' as const, amount: P, description: desc },
                { coaId: cashRow.coa_account_id, accountId: cashRow.id, shiftId: shift.id, side: 'CREDIT' as const, amount: P, description: desc },
              ]),
        );
      }
      if (actualFee > 0) {
        lines.push(
          { coaId: feeCoaId!, accountId: feeAccountId, shiftId: shift.id, side: 'DEBIT', amount: actualFee, description: `Fee luar ${desc}` },
          { coaId: await systemCoaId(tx, actor.businessId, 'FEE_REVENUE'), side: 'CREDIT', amount: actualFee, description: `Fee luar ${desc}` },
        );
      }
      // Fee dalam: dipotong sistem BRI dari rekening yang dipilih untuk transaksi, dicatat sebagai biaya admin.
      if (systemFee > 0) {
        lines.push(
          { coaId: await systemCoaId(tx, actor.businessId, 'ADMIN_FEE_EXPENSE'), side: 'DEBIT', amount: systemFee, description: `Fee dalam ${desc}` },
          { coaId: principal!.coa_account_id, accountId: principal!.id, shiftId: shift.id, side: 'CREDIT', amount: systemFee, description: `Fee dalam ${desc}` },
        );
      }
      // Komisi BRI: diakui sebagai pendapatan sekarang, uangnya diakumulasi BRI lalu cair berkala.
      if (commissionAmount > 0) {
        lines.push(
          { coaId: await systemCoaId(tx, actor.businessId, 'COMMISSION_RECEIVABLE'), side: 'DEBIT', amount: commissionAmount, description: `Komisi BRI ${desc}` },
          { coaId: await systemCoaId(tx, actor.businessId, 'FEE_IN_REVENUE'), side: 'CREDIT', amount: commissionAmount, description: `Komisi BRI ${desc}` },
        );
      }

      const txId = randomUUID();
      const code = await nextNumber(tx, actor.businessId, 'TRX', localPeriod());
      const posted = await postJournal(tx, {
        businessId: actor.businessId, outletId: shift.outlet_id, kind: 'STANDARD', source: 'TRANSACTION',
        sourceId: txId, description: `${code} ${desc}`, actorUserId: actor.userId, lines,
      });

      try {
        await tx.query(
          `INSERT INTO transactions
             (id, business_id, outlet_id, shift_id, cashier_user_id, service_type_id, transaction_code, idempotency_key, ref_number,
              customer_name, customer_phone, destination_account, notes, principal_amount, standard_fee, actual_fee, is_special_fee,
              special_fee_note, fee_payment_method, principal_account_id, cash_account_id, fee_account_id, journal_entry_id, system_fee, commission_percent, commission_amount, mode, destination_name, updated_at)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19::"FeePaymentMethod",$20,$21,$22,$23,$24,$25,$26,$27,$28, now())`,
          [txId, actor.businessId, shift.outlet_id, shift.id, actor.userId, svc.id, code, dto.idempotencyKey, dto.refNumber || null,
            dto.customerName || null, dto.customerPhone || null, dto.destinationAccount || null, dto.notes || null, P, standardFee, actualFee,
            special, special ? dto.specialFeeNote : null, actualFee > 0 ? (selfTransfer ? 'CASH' : dto.feePaymentMethod) : null, principal?.id ?? null, cashRow.id, feeAccountId, posted.journalId, systemFee, commissionPercent, commissionAmount, selfTransfer ? 'SELF_TRANSFER' : 'HANDOVER', dto.destinationName || null],
        );
      } catch (e) {
        // Dua permintaan dengan kunci sama bersamaan: yang kedua gagal di sini dan transaksinya dibatalkan utuh.
        if (isUniqueViolation(e)) throw appError(409, 'DUPLICATE_REQUEST', 'Transaksi ini sedang diproses. Muat ulang daftar transaksi.');
        throw e;
      }

      const cashAfter = posted.balances.get(cashRow.id)!;
      const warnings: string[] = [];
      if (cashAfter < 0) warnings.push('CASH_BALANCE_NEGATIVE');
      const view = (await tx.query<TxRow>(`${SELECT_VIEW} WHERE t.id = $1`, [txId])).rows[0];
      return { transaction: toView(view), duplicate: false, warnings, cashBalanceAfter: cashAfter };
    });
  }

  /** Transaksi terbaru milik kasir ini. */
  async mine(actor: Actor, limit = 50) {
    const { rows } = await this.db.query<TxRow>(
      `${SELECT_VIEW} WHERE t.cashier_user_id = $1 ORDER BY t.occurred_at DESC, t.id LIMIT $2`,
      [actor.userId, Math.min(Math.max(limit, 1), 200)],
    );
    return rows.map(toView);
  }

  /**
   * Riwayat transaksi kasir untuk satu tanggal (zona Asia/Jakarta), atau 200 terakhir bila tanggal kosong.
   * Ringkasan tidak menghitung transaksi yang sudah dibatalkan. Arus tunai laci diambil dari buku besar laci kasir
   * (jurnal transaksi yang masih berlaku), sehingga tetap benar bila aturan fee berubah.
   */
  async history(actor: Actor, date?: string) {
    let from: string | null = null;
    if (date !== undefined) {
      const ok = /^\d{4}-\d{2}-\d{2}$/.test(date) && !Number.isNaN(Date.parse(`${date}T00:00:00Z`)) && new Date(`${date}T00:00:00Z`).toISOString().startsWith(date);
      if (!ok) throw appError(400, 'INVALID_DATE', 'Tanggal tidak valid. Gunakan format TTTT-BB-HH.');
      from = date;
    }
    const LIMIT = 200;
    const { rows } = await this.db.query<TxRow & { fund_flow: 'CASH_IN_ACCOUNT_OUT' | 'ACCOUNT_IN_CASH_OUT'; cash_account_name: string; cash_category: string; customer_phone: string | null; destination_account: string | null; destination_name: string | null; notes: string | null; reversed_at: Date | null; reversal_reason: string | null; journal_entry_id: string }>(
      `SELECT t.id, t.transaction_code, s.name AS service_name, t.principal_amount, t.actual_fee, t.standard_fee, t.mode, t.is_special_fee,
              t.special_fee_note, t.fee_payment_method, a.name AS principal_account_name, t.customer_name, t.ref_number, t.status, t.occurred_at,
              t.destination_name, s.fund_flow, c.name AS cash_account_name, c.category AS cash_category, t.customer_phone, t.destination_account, t.notes,
              t.reversed_at, t.reversal_reason, t.journal_entry_id
         FROM transactions t
         JOIN service_types s ON s.id = t.service_type_id
         LEFT JOIN operational_accounts a ON a.id = t.principal_account_id
         JOIN operational_accounts c ON c.id = t.cash_account_id
        WHERE t.cashier_user_id = $1
          AND ($2::date IS NULL OR (t.occurred_at >= ($2::date)::timestamp AT TIME ZONE $3 AND t.occurred_at < (($2::date) + 1)::timestamp AT TIME ZONE $3))
        ORDER BY t.occurred_at DESC, t.id
        LIMIT ${LIMIT + 1}`,
      [actor.userId, from, OUTLET_TIME_ZONE],
    );
    const truncated = rows.length > LIMIT;
    const list = rows.slice(0, LIMIT);
    const live = list.filter((t) => t.status === 'POSTED');

    let drawerNet = 0;
    if (live.length > 0) {
      const net = await this.db.query<{ net: string }>(
        `SELECT COALESCE(SUM(CASE WHEN le.side = 'DEBIT' THEN le.amount ELSE -le.amount END), 0) AS net
           FROM ledger_entries le JOIN operational_accounts oa ON oa.id = le.operational_account_id
          WHERE le.journal_entry_id = ANY($1::uuid[]) AND oa.cashier_user_id = $2 AND oa.category = 'CASH_DRAWER'`,
        [live.map((t) => t.journal_entry_id), actor.userId],
      );
      drawerNet = Number(net.rows[0].net);
    }

    return {
      date: from,
      truncated,
      summary: {
        transactionCount: live.length,
        reversedCount: list.length - live.length,
        totalFee: live.reduce((n, t) => n + Number(t.actual_fee), 0),
        specialFeeCount: live.filter((t) => t.is_special_fee).length,
        drawerNet,
      },
      transactions: list.map((t) => ({
        ...toView(t),
        fundFlow: t.fund_flow,
        cashAccountName: t.cash_account_name,
        cashFromMain: t.cash_category === 'MAIN_CASH',
        customerPhone: t.customer_phone,
        destinationAccount: t.destination_account,
        destinationName: t.destination_name,
        notes: t.notes,
        reversedAt: t.reversed_at,
        reversalReason: t.reversal_reason,
      })),
    };
  }
}
