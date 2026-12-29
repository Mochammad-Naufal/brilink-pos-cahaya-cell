export type Period = 'today' | '7d' | '30d' | 'month' | 'custom';


export interface Outlet {
  id: string;
  name: string;
  code: string;
  address: string;
  cashBalance: number;
  digitalBalance: number;
  todayTxCount: number;
  todayVolume: number;
  todayProfit: number;
  activeCashier: string;
  shiftStatus: 'open' | 'closed' | 'overdue';
}

export interface FinancialKPIs {
  cashBalance: number;
  digitalBalance: number;
  totalTransactions: number;
  totalVolume: number;
  estimatedProfit: number;
  cashLimit: number;
  growthTx: number;
  growthProfit: number;
  /** Letak uang tunai: laci semua kasir, Kas Induk, dan Brankas. */
  cashDetail: { drawer: number; main: number; safe: number };
  profitDetail: { fee: number; commission: number; systemFee: number };
  /** Periode sebelumnya dengan panjang yang sama. */
  previous: { transactions: number; volume: number; profit: number };
}

export interface DailyPerformancePoint {
  date: string;
  dayLabel: string;
  volume: number;
  txCount: number;
  cashVolume: number;
  digitalVolume: number;
  profit: number;
}

export interface AttentionItem {
  id: string;
  type: 'shift' | 'reconciliation' | 'cash_limit' | 'operational' | 'password_reset' | 'cashier_objection';
  title: string;
  description: string;
  /** Untuk permintaan reset password dan keberatan selisih: kasir yang bersangkutan. */
  cashierId?: string;
  cashierName?: string;
  /** Waktu kejadian (ISO), untuk mengurutkan dari yang terlama. */
  occurredAt: string;
  outletId: string;
  outletName: string;
  amount?: number;
  severity: 'high' | 'medium' | 'low';
  actionLabel: string;
  resolved: boolean;
  timestamp: string;
}

export interface OperationalAccount {
  id: string;
  bankName: string;
  accountType: string;
  /** Nomor rekening (disamarkan) bila Owner mengisinya. */
  number: string | null;
  balance: number;
  /** Waktu mutasi terakhir, mis. "20 Des 17:26 WIB"; null bila belum ada. */
  lastAt: string | null;
  /** Tiga transaksi terakhir, terbaru dulu. `amount` bertanda (plus menambah saldo) dan sudah termasuk fee dalam `fee`. */
  recent: { id: string; at: string; description: string; amount: number; fee: number; balance: number | null }[];
}

export interface TransactionActivityLog {
  time: string;
  actor: string;
  role: string;
  action: string;
  note?: string;
}

export interface RapidRepeatInfo {
  gapSeconds: number;
  relatedTxId: string;
  account: string;
  groupId: string;
}

export interface AccountingImpact {
  cashDrawerDelta: number;
  bankBalanceDelta: number;
  feeIncome: number;
  flowDescription: string;
}

export interface Transaction {
  id: string;
  refNumber: string;
  timestamp: string;
  serviceName: string;
  category: 'transfer' | 'tarik_tunai' | 'setor_tunai' | 'pln' | 'bpjs' | 'pulsa' | 'qris';
  cashierName: string;
  outletId: string;
  outletName: string;
  amount: number;
  fee: number;
  status: 'sukses' | 'proses' | 'gagal';
  customerName?: string;
  destinationAccount?: string;
  date?: string;
  timeExact?: string;
  sourceAccount?: string;
  operationalAccountId?: string;
  operationalAccountName?: string;
  customerPhone?: string;
  notes?: string;
  needsAudit?: boolean;
  auditReason?: string;
  rapidRepeat?: RapidRepeatInfo;
  accountingImpact?: AccountingImpact;
  activityLogs?: TransactionActivityLog[];
}

export interface ShiftAuditRecord {
  id: string;
  outletId: string;
  outletName: string;
  shiftName: string; // 'Shift Pagi (07:00 - 15:00)' | 'Shift Siang (15:00 - 23:00)'
  cashierName: string;
  cashierCode: string;
  date: string;
  startTime: string;
  endTime: string;
  startingCash: number; // Saldo awal laci kasir
  cashIn: number;       // Kas masuk
  cashOut: number;      // Kas keluar
  systemCash: number;   // Saldo tercatat sistem POS
  actualCash: number | null; // Saldo fisik aktual (null jika belum ditutup)
  variance: number | null;   // actualCash - systemCash (null jika belum ditutup)
  status: 'closed' | 'open' | 'overdue';
  reconciliationStatus: 'balanced' | 'shortage' | 'overage' | 'pending';
  notes?: string;
  /** Ada selisih pada laci atau rekening mana pun di shift ini. */
  hasVariance?: boolean;
  /** Status tinjauan Owner: NOT_REVIEWED | REVIEWED | RESOLVED. */
  ownerReviewStatus?: 'NOT_REVIEWED' | 'REVIEWED' | 'RESOLVED';
  /** Selisih hitungan kasir saat buka shift, tinjauannya, dan rinciannya. */
  hasOpeningVariance?: boolean;
  openingReviewStatus?: 'NOT_REVIEWED' | 'REVIEWED' | 'RESOLVED';
  openingNotes?: string;
}

export interface AccountMutationRecord {
  id: string;
  outletId: string;
  accountId: string;
  accountName: string;
  timestamp: string;
  refNumber: string;
  description: string;
  channel: string;
  type: 'debit' | 'credit';
  amount: number;
  runningBalance: number;
}

// ==========================================
// PUSAT PERHATIAN OWNER (OWNER ATTENTION CENTER)
// ==========================================

/** Hanya jenis yang benar-benar dikirim server (GET /owner/attention). */
export type OwnerActionType = 'cash_variance';

export type OwnerActionStatus = 'pending' | 'approved' | 'rejected' | 'investigated';

/** Satu kejadian di Riwayat Selisih untuk satu shift. */
export interface VarianceHistoryEntry {
  eventType: 'DETECTED' | 'MONITORING' | 'CONFIRMED_CASHIER' | 'NOT_CASHIER_FAULT' | string;
  occurredAt: string;
  /** Null bila dilakukan sistem (shift ditutup otomatis). */
  actorName: string | null;
  note: string | null;
  /** Selisih bertanda pada kejadian ini. */
  amount?: number;
}

export type VariancePhase = 'OPENING' | 'CLOSING';

export interface OwnerActionItem {
  id: string;
  type: OwnerActionType;
  title: string;
  description: string;
  cashierName: string;
  cashierCode: string;
  outletId: string;
  outletName: string;
  severity: 'high' | 'medium' | 'low';
  status: OwnerActionStatus;
  submittedAt: string;
  amount?: number;
  reason?: string;
  systemCash?: number;
  actualCash?: number;
  variance?: number;
  shiftName?: string;
  /** AUTO = kasir lupa menutup shift; sistem menutupnya otomatis tanpa hitung kas fisik. */
  closeType?: 'MANUAL' | 'AUTO';
  /** Hanya untuk cash_variance: shift yang ditinjau, rincian selisih per rekening, penjelasan kasir, catatan tinjauan, dan riwayatnya. */
  shiftId?: string;
  /** Selisih ditemukan saat buka shift (OPENING) atau saat tutup shift (CLOSING). */
  phase?: VariancePhase;
  /** Hitung ulang laci yang belum selesai untuk selisih ini. */
  recountStatus?: 'REQUESTED' | 'PENDING_REVIEW';
  varianceDetail?: string;
  cashierNote?: string;
  reviewNote?: string;
  history?: VarianceHistoryEntry[];
  urgencyReason?: string;
  targetNavigation?: 'transactions' | 'reports' | 'cashiers' | 'finance';
  contextPayload?: Record<string, string | number | boolean>;
}

export type OwnerMonitoringType = 
  | 'special_fee_tx' 
  | 'shift_status';

export interface OwnerSpecialFeeItem {
  id: string;
  txRef: string;
  serviceName: string;
  cashierName: string;
  defaultFee: number;
  customFee: number;
  difference: number;
  reason: string;
  timestamp: string;
}

export interface OwnerMonitoringItem {
  id: string;
  type: OwnerMonitoringType;
  title: string;
  description: string;
  cashierName?: string;
  outletId: string;
  outletName: string;
  amount?: number;
  count?: number;
  severity: 'info' | 'warning';
  timestamp: string;
  resolved: boolean;
  specialFeeList?: OwnerSpecialFeeItem[];
  shiftInfo?: {
    shiftName: string;
    cashierName: string;
    checkInTime: string;
    cashDrawerAmount: number;
    custodyStatus: string;
  };
  targetNavigation?: 'transactions' | 'reports' | 'cashiers';
  contextPayload?: Record<string, string | number | boolean>;
}

// ==========================================
// AI OPERATIONAL SUMMARY (RINGKASAN AI)
// ==========================================

export interface AiInsightItem {
  id: string;
  category: 'variance' | 'liquidity' | 'modal' | 'fee' | 'performance';
  title: string;
  description: string;
  nominal?: number;
  importance: 'high' | 'medium';
}

export interface AiSuggestedAction {
  id: string;
  text: string;
  priority: number;
}

export interface AiOperationalSummaryData {
  conditionOverview: string;
  keyInsights: AiInsightItem[];
  suggestedActions: AiSuggestedAction[];
  periodLabel: string;
  lastUpdated: string;
  financialAnalysis?: {
    cashDrawerRatio: string;
    safeOperationalDays: string;
    liquidityStatus: string;
  };
  transactionAnalysis?: {
    peakHours: string;
    specialFeeImpact: string;
    pendingRisk: string;
  };
  shiftAnalysis?: {
    handoverHealth: string;
    discrepancyNote: string;
  };
}


