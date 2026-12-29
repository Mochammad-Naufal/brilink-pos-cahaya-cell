import { Inject, Injectable } from '@nestjs/common';
import { appError, assertUuid } from '../common/app-error.js';
import { parsePhotoDataUrl } from '../common/photo.js';
import { writeAudit } from '../common/audit.js';
import { OUTLET_TIME_ZONE } from '../common/ledger.js';
import { sweepOverdueShifts } from '../common/shift-sweep.js';
import { recordVarianceEvent } from '../common/variance-events.js';
import { debtRemainingSql, openCashierDebt } from '../common/cashier-debts.js';
import { DatabaseService } from '../database/database.service.js';
import type { Actor } from '../settings/services.service.js';
import { type DateRange, addDays, dayName, diffDays, fmtDate, fmtDateTimeShort, fmtTime, inRangeSql, isoDate, previousRange, resolveRange, shortDay } from './owner.dates.js';
import type { RangeQuery, ReviewShiftDto } from './owner.schemas.js';

const n = (v: string | number | null | undefined) => Number(v ?? 0);
const rp = (v: number) => `Rp${Math.abs(v).toLocaleString('id-ID')}`;
/** Shift terbuka lebih dari ini dianggap terlambat ditutup. */
const OVERDUE_HOURS = 16;

type Category = 'transfer' | 'tarik_tunai' | 'setor_tunai' | 'pln' | 'bpjs' | 'pulsa' | 'qris';
function categoryOf(name: string, flow: string): Category {
  if (/tarik/i.test(name)) return 'tarik_tunai';
  if (/setor/i.test(name)) return 'setor_tunai';
  if (/pln|listrik/i.test(name)) return 'pln';
  if (/bpjs/i.test(name)) return 'bpjs';
  if (/pulsa|top.?up|e-?wallet/i.test(name)) return 'pulsa';
  if (/qris/i.test(name)) return 'qris';
  return flow === 'ACCOUNT_IN_CASH_OUT' ? 'tarik_tunai' : 'transfer';
}
const shiftLabel = (d: Date) => {
  const h = Number(fmtTime(d).slice(0, 2));
  return h < 11 ? 'Pagi' : h < 15 ? 'Siang' : h < 19 ? 'Sore' : 'Malam';
};

@Injectable()
export class OwnerService {
  constructor(@Inject(DatabaseService) private readonly db: DatabaseService) {}

  private async totals(businessId: string, r: DateRange, outletId: string | null) {
    const { rows } = await this.db.query<{ cnt: string; vol: string; fee: string; commission: string; system_fee: string }>(
      `SELECT count(*) cnt, COALESCE(sum(principal_amount), 0) vol, COALESCE(sum(actual_fee), 0) fee,
              COALESCE(sum(commission_amount), 0) commission, COALESCE(sum(system_fee), 0) system_fee
         FROM transactions t WHERE t.business_id = $1 AND t.status = 'POSTED' AND ${inRangeSql('t.occurred_at', 2, 3)}
          AND ($4::uuid IS NULL OR t.outlet_id = $4)`,
      [businessId, r.from, r.to, outletId],
    );
    const x = rows[0];
    const [fee, commission, systemFee] = [n(x.fee), n(x.commission), n(x.system_fee)];
    return { count: n(x.cnt), volume: n(x.vol), profit: fee + commission - systemFee, fee, commission, systemFee };
  }

  /** Angka per hari dalam satu rentang; hari tanpa transaksi tetap muncul bernilai 0. */
  private async series(businessId: string, { from, to }: DateRange, outletId: string | null) {
    const { rows } = await this.db.query<{ day: string; tx: string; vol: string; cashvol: string; profit: string }>(
      `SELECT to_char(d, 'YYYY-MM-DD') AS day, count(t.id) tx, COALESCE(sum(t.principal_amount), 0) vol,
              COALESCE(sum(t.actual_fee + t.commission_amount - t.system_fee), 0) profit,
              COALESCE(sum(t.principal_amount) FILTER (WHERE s.fund_flow = 'ACCOUNT_IN_CASH_OUT'), 0) cashvol
         FROM generate_series($2::date, $3::date, interval '1 day') d
         LEFT JOIN transactions t ON t.business_id = $1 AND t.status = 'POSTED'
              AND (t.occurred_at AT TIME ZONE '${OUTLET_TIME_ZONE}')::date = d::date AND ($4::uuid IS NULL OR t.outlet_id = $4)
         LEFT JOIN service_types s ON s.id = t.service_type_id
        GROUP BY d ORDER BY d`,
      [businessId, from, to, outletId],
    );
    return rows.map((x) => ({
      date: shortDay(x.day), dayLabel: dayName(x.day), volume: n(x.vol), txCount: n(x.tx), profit: n(x.profit),
      // cashVolume = tarik tunai (uang keluar dari laci); digitalVolume = layanan yang diterima tunai (transfer, top up, tagihan).
      cashVolume: n(x.cashvol), digitalVolume: n(x.vol) - n(x.cashvol),
    }));
  }

  /** Ringkasan dashboard: gerai, KPI periode terpilih, grafik 7/30 hari, dan rekening operasional. */
  /** Profil Owner yang sedang masuk: nama, username, dan foto (data URL) bila ada. */
  async profile(actor: Actor) {
    const { rows } = await this.db.query<{ full_name: string; username: string; business_name: string; photo_type: string | null; photo_data: Buffer | null }>(
      `SELECT u.full_name, u.username, b.name business_name, ph.content_type photo_type, ph.data photo_data
         FROM users u JOIN businesses b ON b.id = u.business_id LEFT JOIN user_photos ph ON ph.user_id = u.id
        WHERE u.id = $1 AND u.business_id = $2 AND u.role = 'OWNER'`,
      [actor.userId, actor.businessId],
    );
    const r = rows[0];
    if (!r) throw appError(404, 'NOT_FOUND', 'Profil tidak ditemukan');
    return {
      fullName: r.full_name, username: r.username, businessName: r.business_name,
      photo: r.photo_data && r.photo_type ? `data:${r.photo_type};base64,${r.photo_data.toString('base64')}` : null,
    };
  }

  async setPhoto(actor: Actor, dataUrl: string) {
    const { buf, mime, width, height } = parsePhotoDataUrl(dataUrl);
    await this.db.transaction(async (tx) => {
      await tx.query(
        `INSERT INTO user_photos (user_id, content_type, data, updated_by_user_id) VALUES ($1, $2, $3, $1)
         ON CONFLICT (user_id) DO UPDATE SET content_type = EXCLUDED.content_type, data = EXCLUDED.data, updated_at = now(), updated_by_user_id = EXCLUDED.updated_by_user_id`,
        [actor.userId, mime, buf],
      );
      await writeAudit(tx, { ...actor, actorUserId: actor.userId, action: 'owner.photo_set', entityType: 'user', entityId: actor.userId, newValues: { bytes: buf.length, width, height, mime } });
    });
    return this.profile(actor);
  }

  async deletePhoto(actor: Actor) {
    await this.db.transaction(async (tx) => {
      const del = await tx.query(`DELETE FROM user_photos WHERE user_id = $1`, [actor.userId]);
      if (del.rowCount) await writeAudit(tx, { ...actor, actorUserId: actor.userId, action: 'owner.photo_delete', entityType: 'user', entityId: actor.userId });
    });
    return this.profile(actor);
  }

  async overview(actor: Actor, q: RangeQuery) {
    await sweepOverdueShifts(this.db);
    const r = resolveRange(q);
    const outletId = q.outletId ?? null;
    const cur = await this.totals(actor.businessId, r, outletId);
    const prev = await this.totals(actor.businessId, previousRange(r), outletId);
    const growth = (a: number, b: number) => (b === 0 ? 0 : Math.round(((a - b) / b) * 1000) / 10);
    const today = isoDate(new Date());
    // Grafik papan ringkasan mengikuti periode terpilih; rentang yang lebih pendek dari 7 hari dilengkapi ke belakang supaya trennya terlihat.
    const chart = diffDays(r.from, r.to) < 6 ? { from: addDays(r.to, -6), to: r.to } : r;

    const outlets = await this.db.query<{ id: string; code: string; name: string; address: string | null; cash: string; digital: string; tx: string; vol: string; fee: string; cashier: string | null; opened_at: Date | null }>(
      `SELECT o.id, o.code, o.name, o.address,
              COALESCE((SELECT sum(current_balance) FROM operational_accounts a WHERE a.outlet_id = o.id AND a.category IN ('CASH_DRAWER', 'MAIN_CASH', 'SAFE')), 0) cash,
              COALESCE((SELECT sum(current_balance) FROM operational_accounts a WHERE a.outlet_id = o.id AND a.category IN ('BANK_ACCOUNT', 'DIGITAL_ACCOUNT')), 0) digital,
              (SELECT count(*) FROM transactions t WHERE t.outlet_id = o.id AND t.status = 'POSTED' AND ${inRangeSql('t.occurred_at', 2, 2)}) tx,
              (SELECT COALESCE(sum(principal_amount), 0) FROM transactions t WHERE t.outlet_id = o.id AND t.status = 'POSTED' AND ${inRangeSql('t.occurred_at', 2, 2)}) vol,
              (SELECT COALESCE(sum(actual_fee + commission_amount - system_fee), 0) FROM transactions t WHERE t.outlet_id = o.id AND t.status = 'POSTED' AND ${inRangeSql('t.occurred_at', 2, 2)}) fee,
              (SELECT string_agg(u.full_name, ', ' ORDER BY s.opened_at) FROM shifts s JOIN users u ON u.id = s.cashier_user_id WHERE s.outlet_id = o.id AND s.status = 'OPEN') cashier,
              (SELECT min(s.opened_at) FROM shifts s WHERE s.outlet_id = o.id AND s.status = 'OPEN') opened_at
         FROM outlets o WHERE o.business_id = $1 AND o.is_active ORDER BY o.name`,
      [actor.businessId, today],
    );
    // Tiga transaksi terakhir tiap rekening, tidak terikat periode: Owner mencocokkannya dengan m-banking.
    // Satu jurnal satu baris: fee dalam yang memotong rekening yang sama digabung ke transaksinya.
    const accounts = await this.db.query<{
      id: string; name: string; institution_name: string | null; masked: string | null; balance: string; category: string;
      recent: { id: string; at: string; description: string; delta: number; fee: number; running: number | null }[];
    }>(
      `SELECT a.id, a.name, a.institution_name, a.account_number_masked masked, a.current_balance balance, a.category,
              COALESCE((SELECT json_agg(m ORDER BY m.seq DESC) FROM (
                SELECT l.journal_entry_id id, max(l.seq) seq, max(l.occurred_at) "at",
                       (array_agg(COALESCE(l.description, j.description, '-') ORDER BY l.amount DESC, l.seq))[1] description,
                       sum(CASE l.side WHEN 'DEBIT' THEN l.amount ELSE -l.amount END) delta,
                       CASE WHEN count(*) > 1 THEN COALESCE(sum(l.amount) FILTER (WHERE l.side = 'CREDIT' AND l.description LIKE 'Fee dalam %'), 0) ELSE 0 END fee,
                       (array_agg(l.running_balance_after ORDER BY l.seq DESC))[1] running
                  FROM ledger_entries l JOIN journal_entries j ON j.id = l.journal_entry_id
                 WHERE l.operational_account_id = a.id
                   AND l.seq >= COALESCE((SELECT min(x.seq) FROM (SELECT seq FROM ledger_entries WHERE operational_account_id = a.id ORDER BY seq DESC LIMIT 15) x), 0)
                 GROUP BY l.journal_entry_id ORDER BY max(l.seq) DESC LIMIT 3) m), '[]'::json) recent
         FROM operational_accounts a WHERE a.business_id = $1 AND a.is_active AND a.category IN ('BANK_ACCOUNT', 'DIGITAL_ACCOUNT')
          AND ($2::uuid IS NULL OR a.outlet_id = $2) ORDER BY a.current_balance DESC, a.name`,
      [actor.businessId, outletId],
    );
    const bal = await this.db.query<{ drawer: string; main: string; safe: string; digital: string }>(
      `SELECT COALESCE(sum(current_balance) FILTER (WHERE category = 'CASH_DRAWER'), 0) drawer,
              COALESCE(sum(current_balance) FILTER (WHERE category = 'MAIN_CASH'), 0) main,
              COALESCE(sum(current_balance) FILTER (WHERE category = 'SAFE'), 0) safe,
              COALESCE(sum(current_balance) FILTER (WHERE category IN ('BANK_ACCOUNT', 'DIGITAL_ACCOUNT')), 0) digital
         FROM operational_accounts WHERE business_id = $1 AND ($2::uuid IS NULL OR outlet_id = $2)`,
      [actor.businessId, outletId],
    );
    const b = bal.rows[0];
    const cashDetail = { drawer: n(b.drawer), main: n(b.main), safe: n(b.safe) };
    return {
      range: r,
      chart: { ...chart, days: await this.series(actor.businessId, chart, outletId) },
      outlets: outlets.rows.map((o) => ({
        id: o.id, name: o.name, code: o.code, address: o.address ?? '',
        cashBalance: n(o.cash), digitalBalance: n(o.digital),
        todayTxCount: n(o.tx), todayVolume: n(o.vol), todayProfit: n(o.fee),
        activeCashier: o.cashier ?? 'Tidak ada shift aktif',
        shiftStatus: !o.opened_at ? 'closed' : Date.now() - o.opened_at.getTime() > OVERDUE_HOURS * 3_600_000 ? 'overdue' : 'open',
      })),
      kpis: {
        cashBalance: cashDetail.drawer + cashDetail.main + cashDetail.safe, digitalBalance: n(b.digital), cashDetail,
        totalTransactions: cur.count, totalVolume: cur.volume, estimatedProfit: cur.profit,
        // Batas kas laci belum bisa diatur Owner; nilai tetap sementara.
        cashLimit: 50_000_000,
        growthTx: growth(cur.count, prev.count), growthProfit: growth(cur.profit, prev.profit),
        profitDetail: { fee: cur.fee, commission: cur.commission, systemFee: cur.systemFee },
        previous: { transactions: prev.count, volume: prev.volume, profit: prev.profit },
      },
      performance7: await this.series(actor.businessId, { from: addDays(today, -6), to: today }, outletId),
      performance30: await this.series(actor.businessId, { from: addDays(today, -29), to: today }, outletId),
      accounts: accounts.rows.map((a) => ({
        id: a.id, bankName: a.institution_name ?? a.name, accountType: a.name, number: a.masked, balance: n(a.balance),
        lastAt: a.recent[0] ? fmtDateTimeShort(new Date(a.recent[0].at)) : null,
        // Sisi debit pada akun aset menambah saldo, jadi bertanda plus. `fee` = fee dalam yang sudah termasuk di `amount`.
        recent: a.recent.map((m) => ({
          id: m.id, at: fmtDateTimeShort(new Date(m.at)), description: m.description,
          amount: m.delta, fee: m.fee, balance: m.running,
        })),
      })),
    };
  }

  /**
   * Pergerakan uang yang benar-benar terjadi per hari, dibagi dua kantong: kas tunai (laci, Kas Induk, Brankas) dan
   * rekening bank/digital. Yang tidak dihitung: saldo awal, pemindahan antar rekening sendiri, selisih kas/pencocokan,
   * penyesuaian manual, serta jurnal yang dibatalkan beserta pembaliknya. Yang dihitung: transaksi kasir, komisi yang cair,
   * dan pemasukan/pengeluaran lain di Keuangan.
   */
  private async flowByDay(businessId: string, r: DateRange, outletId: string | null) {
    const { rows } = await this.db.query<{ day: string; cash_in: string; cash_out: string; acc_in: string; acc_out: string }>(
      `SELECT to_char((l.occurred_at AT TIME ZONE '${OUTLET_TIME_ZONE}')::date, 'YYYY-MM-DD') AS day,
              COALESCE(sum(l.amount) FILTER (WHERE a.category IN ('CASH_DRAWER', 'MAIN_CASH', 'SAFE') AND l.side = 'DEBIT'), 0) cash_in,
              COALESCE(sum(l.amount) FILTER (WHERE a.category IN ('CASH_DRAWER', 'MAIN_CASH', 'SAFE') AND l.side = 'CREDIT'), 0) cash_out,
              COALESCE(sum(l.amount) FILTER (WHERE a.category IN ('BANK_ACCOUNT', 'DIGITAL_ACCOUNT') AND l.side = 'DEBIT'), 0) acc_in,
              COALESCE(sum(l.amount) FILTER (WHERE a.category IN ('BANK_ACCOUNT', 'DIGITAL_ACCOUNT') AND l.side = 'CREDIT'), 0) acc_out
         FROM ledger_entries l
         JOIN operational_accounts a ON a.id = l.operational_account_id
         JOIN journal_entries j ON j.id = l.journal_entry_id
        WHERE l.business_id = $1 AND ${inRangeSql('l.occurred_at', 2, 3)} AND ($4::uuid IS NULL OR a.outlet_id = $4)
          AND j.kind <> 'REVERSAL'
          AND j.source_type::text NOT IN ('OPENING_BALANCE', 'ACCOUNT_TRANSFER', 'ACCOUNT_TRANSFER_REVERSAL', 'SHIFT_VARIANCE', 'SHIFT_OPENING_VARIANCE', 'DRAWER_RECOUNT', 'CASHIER_DEBT', 'CASHIER_DEBT_SETTLEMENT', 'CASH_RECONCILIATION', 'MANUAL_ADJUSTMENT')
          AND NOT EXISTS (SELECT 1 FROM journal_entries rv WHERE rv.reverses_journal_id = j.id)
        GROUP BY 1`,
      [businessId, r.from, r.to, outletId],
    );
    return new Map(rows.map((x) => [x.day, { cashIn: n(x.cash_in), cashOut: n(x.cash_out), accIn: n(x.acc_in), accOut: n(x.acc_out) }]));
  }

  /** Ringkasan arus kas untuk kartu Dashboard: dua kantong, perbandingan dengan periode sebelumnya, dan grafik harian. */
  async cashflow(actor: Actor, q: RangeQuery) {
    const r = resolveRange(q);
    const outletId = q.outletId ?? null;
    const sum = (m: Map<string, { cashIn: number; cashOut: number; accIn: number; accOut: number }>) => {
      let t = { cashIn: 0, cashOut: 0, accIn: 0, accOut: 0 };
      for (const v of m.values()) t = { cashIn: t.cashIn + v.cashIn, cashOut: t.cashOut + v.cashOut, accIn: t.accIn + v.accIn, accOut: t.accOut + v.accOut };
      return t;
    };
    const cur = await this.flowByDay(actor.businessId, r, outletId);
    const prev = sum(await this.flowByDay(actor.businessId, previousRange(r), outletId));
    const t = sum(cur);
    const net = t.cashIn - t.cashOut + (t.accIn - t.accOut);
    const prevNet = prev.cashIn - prev.cashOut + (prev.accIn - prev.accOut);

    const daily: Array<{ date: string; dayLabel: string; net: number }> = [];
    for (let d = r.from; d <= r.to; d = addDays(d, 1)) {
      const v = cur.get(d);
      daily.push({ date: shortDay(d), dayLabel: dayName(d), net: v ? v.cashIn - v.cashOut + (v.accIn - v.accOut) : 0 });
    }
    return {
      range: r,
      cash: { in: t.cashIn, out: t.cashOut, net: t.cashIn - t.cashOut },
      accounts: { in: t.accIn, out: t.accOut, net: t.accIn - t.accOut },
      net,
      previousNet: prevNet,
      // null bila periode sebelumnya nol: tidak ada pembanding yang bermakna.
      growthPercent: prevNet === 0 ? null : Math.round(((net - prevNet) / Math.abs(prevNet)) * 1000) / 10,
      daily,
    };
  }

  /** Daftar transaksi pada rentang terpilih (terbaru dulu), bentuk sesuai tampilan Owner. */
  async transactions(actor: Actor, q: RangeQuery) {
    const r = resolveRange(q);
    const { rows } = await this.db.query<{
      id: string; code: string; occurred_at: Date; service_name: string; fund_flow: string; cashier_name: string; username: string;
      outlet_id: string; outlet_name: string; principal: string; standard_fee: string; actual_fee: string; commission_amount: string; system_fee: string; special: boolean; special_note: string | null;
      fee_method: 'CASH' | 'TRANSFER' | null; customer_name: string | null; customer_phone: string | null; destination: string | null; notes: string | null; ref: string | null;
      mode: 'HANDOVER' | 'SELF_TRANSFER'; status: 'POSTED' | 'REVERSED'; needs_review: boolean; review_reason: string | null; account_id: string | null; account_name: string | null; cash_name: string;
    }>(
      `SELECT t.id, t.transaction_code code, t.occurred_at, s.name service_name, s.fund_flow, u.full_name cashier_name, u.username,
              o.id outlet_id, o.name outlet_name, t.principal_amount principal, t.standard_fee, t.actual_fee, t.commission_amount, t.system_fee, t.mode, t.is_special_fee special,
              t.special_fee_note special_note, t.fee_payment_method fee_method, t.customer_name, t.customer_phone, t.destination_account destination,
              t.notes, t.ref_number ref, t.status, t.needs_review, t.review_reason, pa.id account_id, pa.name account_name, ca.name cash_name
         FROM transactions t
         JOIN service_types s ON s.id = t.service_type_id JOIN users u ON u.id = t.cashier_user_id JOIN outlets o ON o.id = t.outlet_id
         LEFT JOIN operational_accounts pa ON pa.id = t.principal_account_id JOIN operational_accounts ca ON ca.id = t.cash_account_id
        WHERE t.business_id = $1 AND ${inRangeSql('t.occurred_at', 2, 3)} AND ($4::uuid IS NULL OR t.outlet_id = $4)
        ORDER BY t.occurred_at DESC, t.id LIMIT 2000`,
      [actor.businessId, r.from, r.to, q.outletId ?? null],
    );
    return rows.map((t) => {
      const P = n(t.principal);
      const F = n(t.actual_fee);
      const cashFee = t.fee_method === 'CASH' ? F : 0;
      const bankFee = t.fee_method === 'TRANSFER' ? F : 0;
      const cashOut = t.fund_flow === 'ACCOUNT_IN_CASH_OUT';
      const self = t.mode === 'SELF_TRANSFER';
      const cashDelta = (self ? 0 : cashOut ? -P : P) + cashFee;
      const bankDelta = (self ? 0 : cashOut ? P : -P) + bankFee - n(t.system_fee);
      const flow = self
        ? `Pelanggan mentransfer sendiri Rp${P.toLocaleString('id-ID')}; uang pokok tidak melewati agen.`
        : cashOut
        ? `Uang tunai Rp${P.toLocaleString('id-ID')} keluar dari ${t.cash_name}, saldo ${t.account_name} bertambah Rp${P.toLocaleString('id-ID')}.`
        : `Uang tunai Rp${P.toLocaleString('id-ID')} masuk ke ${t.cash_name}, saldo ${t.account_name} berkurang Rp${P.toLocaleString('id-ID')}.`;
      const feeText = F > 0 ? ` Fee Rp${F.toLocaleString('id-ID')} dibayar ${t.fee_method === 'CASH' ? 'tunai ke laci kasir' : 'lewat transfer ke rekening'}.` : '';
      const special = t.special;
      return {
        id: t.id,
        refNumber: t.code,
        timestamp: fmtTime(t.occurred_at),
        date: fmtDate(t.occurred_at),
        timeExact: fmtTime(t.occurred_at, true),
        serviceName: t.service_name,
        category: categoryOf(t.service_name, t.fund_flow),
        cashierName: t.cashier_name,
        outletId: t.outlet_id,
        outletName: t.outlet_name,
        amount: P,
        fee: F,
        status: t.status === 'POSTED' ? 'sukses' : 'gagal',
        customerName: t.customer_name ?? undefined,
        customerPhone: t.customer_phone ?? undefined,
        destinationAccount: t.destination ?? undefined,
        operationalAccountId: t.account_id ?? '',
        operationalAccountName: t.account_name ?? '-',
        sourceAccount: t.cash_name,
        notes: [t.notes, t.ref ? `Ref: ${t.ref}` : null].filter(Boolean).join(' · ') || undefined,
        needsAudit: t.needs_review || special,
        auditReason: special ? `Fee khusus Rp${F.toLocaleString('id-ID')} (standar Rp${n(t.standard_fee).toLocaleString('id-ID')}): ${t.special_note ?? '-'}` : (t.review_reason ?? undefined),
        accountingImpact: { cashDrawerDelta: cashDelta, bankBalanceDelta: bankDelta, feeIncome: F + n(t.commission_amount) - n(t.system_fee), flowDescription: flow + feeText + (n(t.system_fee) > 0 ? ` Fee dalam Rp${n(t.system_fee).toLocaleString('id-ID')} dipotong BRI; komisi Rp${n(t.commission_amount).toLocaleString('id-ID')} menunggu cair.` : '') },
        activityLogs: [{ time: fmtTime(t.occurred_at, true), actor: t.cashier_name, role: 'Kasir', action: `Mencatat ${t.service_name} (${t.code})` }],
      };
    });
  }

  /** Riwayat shift pada rentang terpilih (berdasarkan waktu buka) dengan hasil hitung saat tutup. */
  async shifts(actor: Actor, q: RangeQuery) {
    await sweepOverdueShifts(this.db);
    const r = resolveRange(q);
    const { rows } = await this.db.query<{
      id: string; outlet_id: string; outlet_name: string; cashier_name: string; username: string; opened_at: Date; closed_at: Date | null;
      status: 'OPEN' | 'CLOSED'; close_type: 'MANUAL' | 'AUTO'; opening_cash: string; has_variance: boolean; review: string; review_note: string | null;
      drawer_balance: string; cash_in: string; cash_out: string; drawer_expected: string | null; drawer_actual: string | null; total_variance: string | null;
      notes: string | null; has_opening_variance: boolean; opening_review: string; opening_notes: string | null;
    }>(
      `SELECT s.id, o.id outlet_id, o.name outlet_name, u.full_name cashier_name, u.username, s.opened_at, s.closed_at, s.status, s.close_type, s.opening_cash,
              s.has_opening_variance, s.opening_review_status opening_review,
              (SELECT string_agg(a.name || ': ' || CASE WHEN c.variance < 0 THEN 'kurang ' ELSE 'lebih ' END || abs(c.variance)::text || ' (' || c.note || ')', '; ' ORDER BY a.name)
                 FROM shift_account_openings c JOIN operational_accounts a ON a.id = c.operational_account_id WHERE c.shift_id = s.id AND c.variance <> 0) opening_notes,
              s.has_variance, s.owner_review_status review, s.owner_review_note review_note, d.current_balance drawer_balance,
              COALESCE((SELECT sum(l.amount) FROM ledger_entries l WHERE l.shift_id = s.id AND l.operational_account_id = s.cash_drawer_account_id AND l.side = 'DEBIT'), 0) cash_in,
              COALESCE((SELECT sum(l.amount) FROM ledger_entries l WHERE l.shift_id = s.id AND l.operational_account_id = s.cash_drawer_account_id AND l.side = 'CREDIT'), 0) cash_out,
              dc.expected_balance drawer_expected, dc.actual_balance drawer_actual,
              (SELECT sum(c.variance) FROM shift_account_closings c WHERE c.shift_id = s.id) total_variance,
              (SELECT string_agg(a.name || ': ' || CASE WHEN c.variance < 0 THEN 'kurang ' ELSE 'lebih ' END || abs(c.variance)::text || COALESCE(' (' || c.note || ')', ''), '; ' ORDER BY a.name)
                 FROM shift_account_closings c JOIN operational_accounts a ON a.id = c.operational_account_id WHERE c.shift_id = s.id AND c.variance <> 0) notes
         FROM shifts s JOIN users u ON u.id = s.cashier_user_id JOIN outlets o ON o.id = s.outlet_id
         JOIN operational_accounts d ON d.id = s.cash_drawer_account_id
         LEFT JOIN shift_account_closings dc ON dc.shift_id = s.id AND dc.operational_account_id = s.cash_drawer_account_id
        WHERE s.business_id = $1 AND ${inRangeSql('s.opened_at', 2, 3)} AND ($4::uuid IS NULL OR s.outlet_id = $4)
        ORDER BY s.opened_at DESC, s.id LIMIT 500`,
      [actor.businessId, r.from, r.to, q.outletId ?? null],
    );
    return rows.map((s) => {
      const open = s.status === 'OPEN';
      const overdue = open && Date.now() - s.opened_at.getTime() > OVERDUE_HOURS * 3_600_000;
      const totalVar = n(s.total_variance);
      const variance = s.drawer_actual === null ? null : n(s.drawer_actual) - n(s.drawer_expected);
      return {
        id: s.id,
        outletId: s.outlet_id,
        outletName: s.outlet_name,
        shiftName: `Shift ${shiftLabel(s.opened_at)} (${fmtTime(s.opened_at).replace(' WIB', '')} - ${s.closed_at ? fmtTime(s.closed_at).replace(' WIB', '') : 'berjalan'})`,
        cashierName: s.cashier_name,
        cashierCode: s.username,
        date: fmtDate(s.opened_at),
        startTime: fmtTime(s.opened_at),
        endTime: s.closed_at ? fmtTime(s.closed_at) : 'Berjalan',
        startingCash: n(s.opening_cash),
        cashIn: n(s.cash_in),
        cashOut: n(s.cash_out),
        systemCash: open ? n(s.drawer_balance) : n(s.drawer_expected),
        actualCash: s.drawer_actual === null ? null : n(s.drawer_actual),
        variance,
        status: overdue ? 'overdue' : open ? 'open' : 'closed',
        reconciliationStatus: open || s.close_type === 'AUTO' ? 'pending' : totalVar < 0 ? 'shortage' : totalVar > 0 ? 'overage' : 'balanced',
        closeType: s.close_type,
        notes: s.close_type === 'AUTO' ? 'Ditutup otomatis oleh sistem: kasir tidak menutup shift. Kas belum dihitung fisik.' : s.notes ? `Selisih — ${s.notes}` : s.review_note ?? undefined,
        hasVariance: s.has_variance,
        ownerReviewStatus: s.review,
        hasOpeningVariance: s.has_opening_variance,
        openingReviewStatus: s.opening_review,
        openingNotes: s.opening_notes ?? undefined,
      };
    });
  }

  /** Mutasi rekening bank/digital (buku besar) pada rentang terpilih. */
  async mutations(actor: Actor, q: RangeQuery) {
    const r = resolveRange(q);
    const { rows } = await this.db.query<{
      id: string; outlet_id: string; account_id: string; account_name: string; occurred_at: Date; journal_number: string; description: string | null;
      source_type: string; side: 'DEBIT' | 'CREDIT'; amount: string; running: string | null;
    }>(
      `SELECT l.id, a.outlet_id, a.id account_id, a.name account_name, l.occurred_at, j.journal_number, COALESCE(l.description, j.description) description,
              j.source_type, l.side, l.amount, l.running_balance_after running
         FROM ledger_entries l JOIN operational_accounts a ON a.id = l.operational_account_id JOIN journal_entries j ON j.id = l.journal_entry_id
        WHERE l.business_id = $1 AND a.category IN ('BANK_ACCOUNT', 'DIGITAL_ACCOUNT') AND ${inRangeSql('l.occurred_at', 2, 3)}
          AND ($4::uuid IS NULL OR a.outlet_id = $4)
        ORDER BY l.seq DESC LIMIT 1000`,
      [actor.businessId, r.from, r.to, q.outletId ?? null],
    );
    const CHANNEL: Record<string, string> = { TRANSACTION: 'Transaksi kasir', OPENING_BALANCE: 'Saldo awal', SHIFT_VARIANCE: 'Selisih tutup shift', SHIFT_OPENING_VARIANCE: 'Selisih buka shift', DRAWER_RECOUNT: 'Hitung ulang laci', CASHIER_DEBT_SETTLEMENT: 'Penggantian selisih kasir', SALARY_PAYMENT: 'Gaji kasir', SALARY_CORRECTION: 'Koreksi gaji kasir' };
    return rows.map((m) => ({
      id: m.id, outletId: m.outlet_id, accountId: m.account_id, accountName: m.account_name,
      timestamp: fmtDateTimeShort(m.occurred_at), refNumber: m.journal_number, description: m.description ?? '-',
      channel: CHANNEL[m.source_type] ?? m.source_type,
      // Sisi debit pada akun aset menambah saldo, ditampilkan sebagai "credit" (uang masuk) seperti mutasi bank.
      type: m.side === 'DEBIT' ? 'credit' : 'debit',
      amount: n(m.amount), runningBalance: n(m.running),
    }));
  }

  /** Selisih shift yang belum diselesaikan Owner (saat buka dan saat tutup), untuk satu kasir atau semua. */
  private async varianceItems(actor: Actor, outletId: string | null, cashierId: string | null) {
    const variance = await this.db.query<{
      id: string; outlet_id: string; outlet_name: string; cashier_name: string; username: string; opened_at: Date; closed_at: Date | null;
      review: string; review_note: string | null; total_variance: string | null; expected: string | null; actual: string | null; detail: string | null; cashier_note: string | null; close_type: 'MANUAL' | 'AUTO';
    }>(
      `SELECT s.id, o.id outlet_id, o.name outlet_name, u.full_name cashier_name, u.username, s.opened_at, s.closed_at,
              s.owner_review_status review, s.owner_review_note review_note, s.close_type,
              (SELECT sum(c.variance) FROM shift_account_closings c WHERE c.shift_id = s.id) total_variance,
              dc.expected_balance expected, dc.actual_balance actual,
              (SELECT string_agg(a.name || ' ' || CASE WHEN c.variance < 0 THEN 'kurang ' ELSE 'lebih ' END || abs(c.variance)::text, ', ' ORDER BY a.name)
                 FROM shift_account_closings c JOIN operational_accounts a ON a.id = c.operational_account_id WHERE c.shift_id = s.id AND c.variance <> 0) detail,
              (SELECT string_agg(a.name || ': ' || c.note, '; ' ORDER BY a.name)
                 FROM shift_account_closings c JOIN operational_accounts a ON a.id = c.operational_account_id WHERE c.shift_id = s.id AND c.variance <> 0 AND c.note IS NOT NULL) cashier_note
         FROM shifts s JOIN users u ON u.id = s.cashier_user_id JOIN outlets o ON o.id = s.outlet_id
         LEFT JOIN shift_account_closings dc ON dc.shift_id = s.id AND dc.operational_account_id = s.cash_drawer_account_id
        WHERE s.business_id = $1 AND s.status = 'CLOSED' AND (s.has_variance OR s.close_type = 'AUTO') AND s.owner_review_status <> 'RESOLVED'
          AND ($2::uuid IS NULL OR s.outlet_id = $2) AND ($3::uuid IS NULL OR s.cashier_user_id = $3)
        ORDER BY s.closed_at DESC LIMIT 50`,
      [actor.businessId, outletId, cashierId],
    );
    // Selisih yang ditemukan saat BUKA shift (hitungan awal kasir). Bisa ditinjau walau shiftnya masih berjalan.
    const openingVar = await this.db.query<{
      id: string; outlet_id: string; outlet_name: string; cashier_name: string; username: string; opened_at: Date;
      review: string; review_note: string | null; total_variance: string; expected: string; actual: string; detail: string; cashier_note: string;
    }>(
      `SELECT s.id, o.id outlet_id, o.name outlet_name, u.full_name cashier_name, u.username, s.opened_at,
              s.opening_review_status review, s.opening_review_note review_note, dc.expected_balance expected, dc.actual_balance actual, t.*
         FROM shifts s JOIN users u ON u.id = s.cashier_user_id JOIN outlets o ON o.id = s.outlet_id
         JOIN shift_account_openings dc ON dc.shift_id = s.id AND dc.operational_account_id = s.cash_drawer_account_id
         CROSS JOIN LATERAL (
           SELECT sum(c.variance) total_variance,
                  string_agg(a.name || ' ' || CASE WHEN c.variance < 0 THEN 'kurang ' ELSE 'lebih ' END || abs(c.variance)::text, ', ' ORDER BY a.name) detail,
                  string_agg(a.name || ': ' || c.note, '; ' ORDER BY a.name) cashier_note
             FROM shift_account_openings c JOIN operational_accounts a ON a.id = c.operational_account_id WHERE c.shift_id = s.id AND c.variance <> 0) t
        WHERE s.business_id = $1 AND s.has_opening_variance AND s.opening_review_status <> 'RESOLVED' AND ($2::uuid IS NULL OR s.outlet_id = $2) AND ($3::uuid IS NULL OR s.cashier_user_id = $3)
        ORDER BY s.opened_at DESC LIMIT 50`,
      [actor.businessId, outletId, cashierId],
    );

    // Riwayat kejadian tiap selisih (muncul, ditinjau, dikonfirmasi), terlama dulu.
    const histIds = [...variance.rows, ...openingVar.rows].map((v) => v.id);
    const histRows = histIds.length === 0 ? [] : (await this.db.query<{ shift_id: string; source: string; event_type: string; occurred_at: Date; actor_name: string | null; note: string | null; amount: string }>(
      `SELECT e.shift_id, e.source, e.event_type, e.occurred_at, u.full_name actor_name, e.note, e.amount
         FROM variance_events e LEFT JOIN users u ON u.id = e.actor_user_id
        WHERE e.business_id = $1 AND e.shift_id = ANY($2::uuid[]) ORDER BY e.occurred_at, e.created_at`,
      [actor.businessId, histIds],
    )).rows;
    const historyOf = (shiftId: string, source: 'SHIFT' | 'SHIFT_OPENING') => histRows.filter((h) => h.shift_id === shiftId && h.source === source)
      .map((h) => ({ eventType: h.event_type, occurredAt: fmtDateTimeShort(h.occurred_at), actorName: h.actor_name, note: h.note, amount: n(h.amount) }));

    const closingItems = variance.rows.map((v) => {
      // amount/variance = total selisih semua rekening yang dihitung; systemCash/actualCash = hitungan laci kasir.
      const sys = n(v.expected);
      const act = n(v.actual);
      const diff = n(v.total_variance);
      const auto = v.close_type === 'AUTO';
      return {
        id: `var-${v.id}`,
        type: 'cash_variance' as const,
        phase: 'CLOSING' as 'OPENING' | 'CLOSING',
        closeType: v.close_type,
        title: auto ? 'Kasir lupa menutup shift' : 'Selisih saat tutup shift',
        description: auto
          ? `${v.cashier_name} tidak menutup shift. Sistem menutupnya otomatis pada ${v.closed_at ? fmtDateTimeShort(v.closed_at) : '-'} tanpa hitung kas fisik; saldo laci tercatat menurut sistem. Hitung kas laci dan tinjau.`
          : `${v.cashier_name} menutup shift dengan selisih ${diff < 0 ? 'kurang' : 'lebih'} ${rp(diff)}. ${v.detail ?? ''}`.trim(),
        cashierName: v.cashier_name,
        cashierCode: v.username,
        outletId: v.outlet_id,
        outletName: v.outlet_name,
        severity: auto ? ('high' as const) : Math.abs(diff) >= 100_000 ? ('high' as const) : Math.abs(diff) >= 20_000 ? ('medium' as const) : ('low' as const),
        status: v.review === 'NOT_REVIEWED' ? ('pending' as const) : ('investigated' as const),
        submittedAt: v.closed_at ? fmtDateTimeShort(v.closed_at) : '-',
        occurredAt: (v.closed_at ?? v.opened_at).toISOString(),
        shiftName: `Shift ${shiftLabel(v.opened_at)}`,
        amount: diff, variance: diff, systemCash: sys, actualCash: act,
        reason: v.review_note ?? v.detail ?? (auto ? 'Shift ditutup otomatis oleh sistem' : undefined),
        shiftId: v.id,
        varianceDetail: v.detail ?? undefined,
        cashierNote: v.cashier_note ?? undefined,
        reviewNote: v.review_note ?? undefined,
        history: historyOf(v.id, 'SHIFT'),
        targetNavigation: 'reports' as const,
        contextPayload: { targetTab: 'shifts', statusFilter: 'discrepancy', shiftId: v.id },
      };
    });

    const openingItems: typeof closingItems = openingVar.rows.map((v) => {
      const diff = n(v.total_variance);
      return {
        id: `varo-${v.id}`,
        type: 'cash_variance' as const,
        phase: 'OPENING' as const,
        closeType: 'MANUAL' as const,
        title: 'Selisih saat buka shift',
        description: `Saat membuka shift, hitungan ${v.cashier_name} ${diff === 0 ? 'berbeda' : `${diff < 0 ? 'kurang' : 'lebih'} ${rp(diff)}`} dari saldo sistem. ${v.detail}`,
        cashierName: v.cashier_name, cashierCode: v.username, outletId: v.outlet_id, outletName: v.outlet_name,
        severity: Math.abs(diff) >= 100_000 ? ('high' as const) : Math.abs(diff) >= 20_000 ? ('medium' as const) : ('low' as const),
        status: v.review === 'NOT_REVIEWED' ? ('pending' as const) : ('investigated' as const),
        submittedAt: fmtDateTimeShort(v.opened_at),
        occurredAt: v.opened_at.toISOString(),
        shiftName: `Shift ${shiftLabel(v.opened_at)}`,
        amount: diff, variance: diff, systemCash: n(v.expected), actualCash: n(v.actual),
        reason: v.review_note ?? v.detail,
        shiftId: v.id, varianceDetail: v.detail, cashierNote: v.cashier_note, reviewNote: v.review_note ?? undefined,
        history: historyOf(v.id, 'SHIFT_OPENING'),
        targetNavigation: 'reports' as const,
        contextPayload: { targetTab: 'shifts', statusFilter: 'discrepancy', shiftId: v.id },
      };
    });
    // Hitung ulang laci: hasil yang masuk perlu keputusan Owner, jadi selisihnya kembali ke daftar "menunggu" walau sudah pernah ditinjau.
    const active = histIds.length === 0 ? [] : (await this.db.query<{ shift_id: string; phase: string; status: 'REQUESTED' | 'PENDING_REVIEW' }>(
      `SELECT shift_id, phase, status FROM drawer_recounts WHERE business_id = $1 AND shift_id = ANY($2::uuid[]) AND status IN ('REQUESTED', 'PENDING_REVIEW')`,
      [actor.businessId, histIds],
    )).rows;
    return [...openingItems, ...closingItems].map((i) => {
      const recountStatus = active.find((a) => a.shift_id === i.shiftId && a.phase === i.phase)?.status;
      return recountStatus === 'PENDING_REVIEW'
        ? { ...i, recountStatus, status: 'pending' as const, description: `${i.cashierName} sudah menghitung ulang lacinya dan hasilnya berbeda dari saldo. Putuskan hasilnya. ${i.description}` }
        : { ...i, recountStatus };
    });
  }

  /** Hal yang perlu dilihat Owner sekarang: selisih belum ditinjau, shift terlambat, shift aktif, dan fee khusus hari ini. */
  async attention(actor: Actor, outletId: string | null) {
    await sweepOverdueShifts(this.db);
    const actionItems = await this.varianceItems(actor, outletId, null);
    const open = await this.db.query<{ id: string; outlet_id: string; outlet_name: string; cashier_name: string; username: string; opened_at: Date; balance: string }>(
      `SELECT s.id, o.id outlet_id, o.name outlet_name, u.full_name cashier_name, u.username, s.opened_at, d.current_balance balance
         FROM shifts s JOIN users u ON u.id = s.cashier_user_id JOIN outlets o ON o.id = s.outlet_id JOIN operational_accounts d ON d.id = s.cash_drawer_account_id
        WHERE s.business_id = $1 AND s.status = 'OPEN' AND ($2::uuid IS NULL OR s.outlet_id = $2) ORDER BY s.opened_at`,
      [actor.businessId, outletId],
    );
    const resets = await this.db.query<{ id: string; user_id: string; full_name: string; username: string; requested_at: Date; outlet_id: string | null; outlet_name: string | null }>(
      `SELECT r.id, u.id user_id, u.full_name, u.username, r.requested_at, o.id outlet_id, o.name outlet_name
         FROM password_reset_requests r JOIN users u ON u.id = r.user_id LEFT JOIN outlets o ON o.id = u.outlet_id
        WHERE r.business_id = $1 AND r.resolved_at IS NULL AND u.role = 'CASHIER' AND u.account_status = 'ACTIVE'
        ORDER BY r.requested_at`,
      [actor.businessId],
    );
    const today = isoDate(new Date());
    const special = await this.db.query<{ id: string; code: string; service_name: string; cashier_name: string; standard_fee: string; actual_fee: string; note: string | null; occurred_at: Date; outlet_id: string; outlet_name: string; principal: string }>(
      `SELECT t.id, t.transaction_code code, s.name service_name, u.full_name cashier_name, t.standard_fee, t.actual_fee, t.special_fee_note note, t.occurred_at,
              o.id outlet_id, o.name outlet_name, t.principal_amount principal
         FROM transactions t JOIN service_types s ON s.id = t.service_type_id JOIN users u ON u.id = t.cashier_user_id JOIN outlets o ON o.id = t.outlet_id
        WHERE t.business_id = $1 AND t.status = 'POSTED' AND t.is_special_fee AND ${inRangeSql('t.occurred_at', 2, 2)} AND ($3::uuid IS NULL OR t.outlet_id = $3)
        ORDER BY t.occurred_at DESC LIMIT 50`,
      [actor.businessId, today, outletId],
    );

    const objections = await this.db.query<{ id: string; cashier_user_id: string; full_name: string; note: string; responded_at: Date; outlet_id: string; outlet_name: string; remaining: string }>(
      `SELECT d.id, d.cashier_user_id, u.full_name, d.response_note note, d.responded_at, o.id outlet_id, o.name outlet_name, ${debtRemainingSql('d')} remaining
         FROM cashier_debts d JOIN users u ON u.id = d.cashier_user_id JOIN outlets o ON o.id = d.outlet_id
        WHERE d.business_id = $1 AND d.response = 'OBJECTED' AND ${debtRemainingSql('d')} > 0 AND ($2::uuid IS NULL OR d.outlet_id = $2) ORDER BY d.responded_at DESC LIMIT 20`,
      [actor.businessId, outletId],
    );

    const attentionItems = [
      ...objections.rows.map((d) => ({
        id: `att-debt-${d.id}`, type: 'cashier_objection' as const, title: `${d.full_name} keberatan atas selisih`,
        description: `Alasan: ${d.note}. Sisa tanggungan ${rp(n(d.remaining))}. Buka data kasir untuk menindaklanjuti.`,
        outletId: d.outlet_id, outletName: d.outlet_name, severity: 'medium' as const, actionLabel: 'Buka data kasir',
        resolved: false, timestamp: fmtDateTimeShort(d.responded_at), occurredAt: d.responded_at.toISOString(), cashierId: d.cashier_user_id, cashierName: d.full_name,
      })),
      ...resets.rows.map((r) => ({
        id: `att-reset-${r.id}`, type: 'password_reset' as const, title: 'Permintaan reset password',
        description: `${r.full_name} (${r.username}) lupa password dan meminta reset sejak ${fmtDateTimeShort(r.requested_at)}.`,
        outletId: r.outlet_id ?? '', outletName: r.outlet_name ?? '', severity: 'medium' as const, actionLabel: 'Buka data kasir',
        resolved: false, timestamp: fmtDateTimeShort(r.requested_at), occurredAt: r.requested_at.toISOString(), cashierId: r.user_id, cashierName: r.full_name,
      })),
      ...actionItems.filter((a) => a.status === 'pending').map((a) => ({
        id: `att-${a.id}`, type: 'reconciliation' as const, title: a.recountStatus === 'PENDING_REVIEW' ? `Hasil hitung ulang laci ${a.cashierName}` : a.closeType === 'AUTO' ? a.title : `Selisih ${a.phase === 'OPENING' ? 'buka shift' : 'tutup shift'} ${rp(a.variance)} (${a.variance < 0 ? 'kurang' : 'lebih'})`,
        description: a.description, outletId: a.outletId, outletName: a.outletName, amount: a.variance,
        severity: a.severity, actionLabel: 'Tinjau selisih', resolved: false, timestamp: a.submittedAt, occurredAt: a.occurredAt, cashierName: a.cashierName,
      })),
      ...open.rows.filter((s) => Date.now() - s.opened_at.getTime() > OVERDUE_HOURS * 3_600_000).map((s) => ({
        id: `att-open-${s.id}`, type: 'shift' as const, title: 'Shift belum ditutup',
        description: `Shift ${s.cashier_name} dibuka sejak ${fmtDateTimeShort(s.opened_at)} dan belum ditutup.`,
        outletId: s.outlet_id, outletName: s.outlet_name, severity: 'high' as const, actionLabel: 'Lihat shift', resolved: false, timestamp: fmtDateTimeShort(s.opened_at), occurredAt: s.opened_at.toISOString(), cashierName: s.cashier_name,
      })),
    ];

    const monitoringItems = [
      ...open.rows.map((s) => ({
        id: `mon-shift-${s.id}`, type: 'shift_status' as const,
        title: `Shift aktif: ${s.cashier_name}`,
        description: `${s.cashier_name} memegang laci kas (saldo ${rp(n(s.balance))}) sejak ${fmtTime(s.opened_at)}.`,
        cashierName: s.cashier_name, outletId: s.outlet_id, outletName: s.outlet_name, amount: n(s.balance),
        severity: 'info' as const, timestamp: `Sejak ${fmtTime(s.opened_at)}`, resolved: false,
        shiftInfo: { shiftName: `Shift ${shiftLabel(s.opened_at)}`, cashierName: s.cashier_name, checkInTime: fmtTime(s.opened_at), cashDrawerAmount: n(s.balance), custodyStatus: 'Aktif menjaga uang fisik laci' },
        targetNavigation: 'cashiers' as const, contextPayload: { targetTab: 'cashiers', cashierName: s.cashier_name },
      })),
      ...(special.rows.length > 0
        ? [{
            id: 'mon-special-fee', type: 'special_fee_tx' as const,
            title: `Transaksi dengan fee khusus (${special.rows.length})`,
            description: `Hari ini ada ${special.rows.length} transaksi dengan fee berbeda dari tarif standar.`,
            outletId: special.rows[0].outlet_id, outletName: special.rows[0].outlet_name, count: special.rows.length,
            amount: special.rows.reduce((a, x) => a + (n(x.actual_fee) - n(x.standard_fee)), 0),
            severity: 'info' as const, timestamp: 'Hari ini', resolved: false,
            specialFeeList: special.rows.map((x) => ({
              id: x.id, txRef: x.code, serviceName: `${x.service_name} Rp${n(x.principal).toLocaleString('id-ID')}`, cashierName: x.cashier_name,
              defaultFee: n(x.standard_fee), customFee: n(x.actual_fee), difference: n(x.actual_fee) - n(x.standard_fee),
              reason: x.note ?? '-', timestamp: fmtTime(x.occurred_at),
            })),
            targetNavigation: 'transactions' as const, contextPayload: { onlyNeedsAudit: true },
          }]
        : []),
    ];

    return { attentionItems, actionItems, monitoringItems };
  }

  /**
   * Owner menandai selisih shift: ditinjau (tetap dipantau) atau selesai dengan hasil (selisih kasir / bukan kesalahan kasir).
   * Pembukuan tidak berubah (selisih sudah dibukukan saat shift ditutup). Setiap keputusan menambah satu baris Riwayat Selisih.
   * Keputusan "selesai" bersifat final.
   */
  async reviewShift(actor: Actor, shiftId: string, dto: ReviewShiftDto, phase: 'OPENING' | 'CLOSING' = 'CLOSING') {
    const opening = phase === 'OPENING';
    assertUuid(shiftId, 'Shift tidak valid.');
    await this.db.transaction(async (tx) => {
      const { rows } = await tx.query<{ status: string; has_variance: boolean; close_type: string; review: string; outlet_id: string; cashier_user_id: string; total_variance: string | null }>(
        `SELECT s.status, s.close_type, s.outlet_id, ${opening ? 's.has_opening_variance has_variance, s.opening_review_status review' : 's.has_variance, s.owner_review_status review'}, s.cashier_user_id,
                (SELECT sum(c.variance) FROM ${opening ? 'shift_account_openings' : 'shift_account_closings'} c WHERE c.shift_id = s.id) total_variance
           FROM shifts s WHERE s.id = $1 AND s.business_id = $2 FOR UPDATE OF s`,
        [shiftId, actor.businessId],
      );
      if (!rows[0]) throw appError(404, 'SHIFT_NOT_FOUND', 'Shift tidak ditemukan.');
      if (!opening && rows[0].status !== 'CLOSED') throw appError(409, 'SHIFT_NOT_CLOSED', 'Shift yang masih berjalan belum bisa ditinjau.');
      if (!rows[0].has_variance && (opening || rows[0].close_type !== 'AUTO')) throw appError(409, 'NO_VARIANCE', 'Shift ini tidak memiliki selisih yang perlu ditinjau.');
      if (rows[0].review === 'RESOLVED') throw appError(409, 'ALREADY_RESOLVED', 'Selisih ini sudah diselesaikan dan tidak bisa diubah.');
      if (opening) {
        // Siapa dan kapan meninjau tersimpan di Riwayat Selisih (variance_events) di bawah.
        await tx.query(
          `UPDATE shifts SET opening_review_status = $3::"OwnerReviewStatus", opening_review_note = $4, updated_at = now() WHERE id = $1 AND business_id = $2`,
          [shiftId, actor.businessId, dto.status, dto.note?.trim() || null],
        );
      } else {
        await tx.query(
          `UPDATE shifts SET owner_review_status = $3::"OwnerReviewStatus", reviewed_by_user_id = $4, reviewed_at = now(), owner_review_note = $5, updated_at = now()
            WHERE id = $1 AND business_id = $2`,
          [shiftId, actor.businessId, dto.status, actor.userId, dto.note?.trim() || null],
        );
      }
      const recounts = await tx.query<{ active: number; applied: string }>(
        `SELECT count(*) FILTER (WHERE status IN ('REQUESTED', 'PENDING_REVIEW'))::int active, COALESCE(sum(variance) FILTER (WHERE status = 'APPLIED'), 0) applied
           FROM drawer_recounts WHERE shift_id = $1 AND phase = $2`,
        [shiftId, phase],
      );
      if (dto.status === 'RESOLVED' && recounts.rows[0].active > 0) {
        throw appError(409, 'RECOUNT_ACTIVE', 'Hitung ulang laci belum selesai. Putuskan atau batalkan dulu, lalu ambil keputusan akhir.');
      }
      // Selisih akhir: selisih semula ditambah koreksi dari hitung ulang yang dipakai.
      const amount = n(rows[0].total_variance) + n(recounts.rows[0].applied);
      const eventType = dto.status === 'REVIEWED' ? 'MONITORING' : dto.outcome === 'CASHIER_FAULT' ? 'CONFIRMED_CASHIER' : 'NOT_CASHIER_FAULT';
      await recordVarianceEvent(tx, {
        businessId: actor.businessId, outletId: rows[0].outlet_id, shiftId, phase, eventType, cashierUserId: rows[0].cashier_user_id,
        actorUserId: actor.userId, amount, note: dto.note,
      });
      if (eventType === 'CONFIRMED_CASHIER') {
        await openCashierDebt(tx, actor, { outletId: rows[0].outlet_id, cashierUserId: rows[0].cashier_user_id, shiftId, phase, variance: amount });
      }
      await writeAudit(tx, {
        ...actor, actorUserId: actor.userId, action: opening ? 'shift.opening_review' : 'shift.review', entityType: 'shift', entityId: shiftId,
        oldValues: { ownerReviewStatus: rows[0].review },
        newValues: { ownerReviewStatus: dto.status, outcome: dto.outcome ?? null, note: dto.note?.trim() || null },
      });
    });
    return { id: shiftId, ownerReviewStatus: dto.status, outcome: dto.outcome ?? null };
  }

  // ── Riwayat dan performa satu kasir ────────────────────────────────────

  private async assertCashier(actor: Actor, id: string) {
    assertUuid(id, 'Kasir tidak valid.');
    const { rows } = await this.db.query(`SELECT 1 FROM users WHERE id = $1 AND business_id = $2 AND role = 'CASHIER'`, [id, actor.businessId]);
    if (!rows[0]) throw appError(404, 'NOT_FOUND', 'Kasir tidak ditemukan.');
  }

  /**
   * Performa kasir pada satu periode, beserta selisih yang masih menunggu keputusan (tidak terikat periode).
   * Hanya selisih yang DIKONFIRMASI Owner yang dihitung ke kasir. Tidak ada nilai gabungan: tiap ukuran berdiri sendiri.
   */
  async cashierRecord(actor: Actor, id: string, q: RangeQuery) {
    await this.assertCashier(actor, id);
    await sweepOverdueShifts(this.db, id);
    const r = resolveRange(q);
    const [shifts, confirmed, trx, pending] = await Promise.all([
      this.db.query<{ closed: number; neat: number; auto_closed: number }>(
        `SELECT count(*)::int closed, count(*) FILTER (WHERE NOT s.has_variance AND NOT s.has_opening_variance AND s.close_type = 'MANUAL')::int neat,
                count(*) FILTER (WHERE s.close_type = 'AUTO')::int auto_closed
           FROM shifts s WHERE s.cashier_user_id = $1 AND s.business_id = $2 AND s.status = 'CLOSED' AND ${inRangeSql('s.opened_at', 3, 4)}`,
        [id, actor.businessId, r.from, r.to],
      ),
      this.db.query<{ count: number; short: string; surplus: string }>(
        `SELECT count(*)::int count, COALESCE(-sum(e.amount) FILTER (WHERE e.amount < 0), 0) short, COALESCE(sum(e.amount) FILTER (WHERE e.amount > 0), 0) surplus
           FROM variance_events e JOIN shifts s ON s.id = e.shift_id
          WHERE e.cashier_user_id = $1 AND e.business_id = $2 AND e.event_type = 'CONFIRMED_CASHIER' AND NOT (e.source = 'SHIFT' AND s.close_type = 'AUTO')
            AND ${inRangeSql('s.opened_at', 3, 4)}`,
        [id, actor.businessId, r.from, r.to],
      ),
      this.db.query<{ count: number; fee: string }>(
        `SELECT count(*)::int count, COALESCE(sum(t.actual_fee), 0) fee FROM transactions t
          WHERE t.cashier_user_id = $1 AND t.business_id = $2 AND t.status = 'POSTED' AND ${inRangeSql('t.occurred_at', 3, 4)}`,
        [id, actor.businessId, r.from, r.to],
      ),
      this.varianceItems(actor, null, id),
    ]);
    const s = shifts.rows[0], c = confirmed.rows[0], t = trx.rows[0];
    return {
      range: { from: r.from, to: r.to },
      shifts: { closed: s.closed, neat: s.neat, autoClosed: s.auto_closed },
      confirmed: { count: c.count, short: n(c.short), over: n(c.surplus) },
      transactions: { count: t.count, fee: n(t.fee) },
      pending,
    };
  }

  /** Semua selisih yang pernah terkait kasir ini (buka shift, tutup shift, pencocokan saldo) beserta tindak lanjutnya, terbaru dulu. */
  async cashierVariances(actor: Actor, id: string, offset: number) {
    await this.assertCashier(actor, id);
    const PAGE = 10;
    const { rows } = await this.db.query<{ source: string; ref: string; amount: string; detail: string | null; occurred_at: Date; auto: boolean | null }>(
      `SELECT e.source, COALESCE(e.shift_id, e.reconciliation_id) AS ref, e.amount, e.detail, e.occurred_at, (e.source = 'SHIFT' AND s.close_type = 'AUTO') auto
         FROM variance_events e LEFT JOIN shifts s ON s.id = e.shift_id
        WHERE e.business_id = $1 AND e.cashier_user_id = $2 AND e.event_type = 'DETECTED' ORDER BY e.occurred_at DESC, e.id LIMIT $3 OFFSET $4`,
      [actor.businessId, id, PAGE + 1, offset],
    );
    const page = rows.slice(0, PAGE);
    const events = page.length === 0 ? [] : (await this.db.query<{ source: string; ref: string; event_type: string; occurred_at: Date; actor_name: string | null; note: string | null; amount: string }>(
      `SELECT e.source, COALESCE(e.shift_id, e.reconciliation_id) AS ref, e.event_type, e.occurred_at, u.full_name actor_name, e.note, e.amount
         FROM variance_events e LEFT JOIN users u ON u.id = e.actor_user_id
        WHERE e.business_id = $1 AND COALESCE(e.shift_id, e.reconciliation_id) = ANY($2::uuid[]) ORDER BY e.occurred_at, e.created_at`,
      [actor.businessId, page.map((x) => x.ref)],
    )).rows;
    const debts = page.length === 0 ? [] : (await this.db.query<{ shift_id: string; phase: string; amount: string; remaining: string; waived: string }>(
      `SELECT d.shift_id, d.phase, d.amount, ${debtRemainingSql('d')} remaining,
              COALESCE((SELECT sum(x.amount) FROM cashier_debt_settlements x WHERE x.debt_id = d.id AND x.method = 'WAIVED' AND x.reversed_at IS NULL), 0) waived
         FROM cashier_debts d WHERE d.business_id = $1 AND d.shift_id = ANY($2::uuid[])`,
      [actor.businessId, page.map((x) => x.ref)],
    )).rows;
    const FINAL = ['CONFIRMED_CASHIER', 'NOT_CASHIER_FAULT', 'RESOLVED_LEGACY', 'APPROVED', 'DISMISSED'];
    return {
      hasMore: rows.length > PAGE,
      items: page.map((x) => {
        const own = events.filter((e) => e.ref === x.ref && e.source === x.source);
        const final = own.filter((e) => FINAL.includes(e.event_type)).at(-1);
        const debt = debts.find((d) => d.shift_id === x.ref && d.phase === (x.source === 'SHIFT_OPENING' ? 'OPENING' : 'CLOSING') && x.source !== 'RECONCILIATION');
        return {
          id: `${x.source}-${x.ref}`, source: x.source, autoClosed: !!x.auto, occurredAt: x.occurred_at, detail: x.detail,
          amount: n(x.amount),
          /** Selisih setelah hitung ulang; hanya ada setelah keputusan akhir. */
          finalAmount: final ? n(final.amount) : null,
          debt: debt ? { amount: n(debt.amount), remaining: n(debt.remaining), waived: n(debt.waived) } : null,
          status: final?.event_type ?? (own.some((e) => e.event_type === 'MONITORING') ? 'MONITORING' : 'PENDING'),
          history: own.map((e) => ({ eventType: e.event_type, occurredAt: fmtDateTimeShort(e.occurred_at), actorName: e.actor_name, note: e.note, amount: n(e.amount) })),
        };
      }),
    };
  }
}
