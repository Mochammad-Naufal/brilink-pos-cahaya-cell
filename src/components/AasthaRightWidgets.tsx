import React, { useState, useEffect } from 'react';
import { 
  ArrowUpRight, 
  AlertTriangle, 
  Clock, 
  ReceiptText, 
  ShieldAlert, 
  Eye, 
  EyeOff, 
  CheckCircle2, 
  Building2, 
  Zap, 
  Copy, 
  Check, 
  RotateCw, 
  ChevronLeft, 
  ChevronRight, 
  Layers 
} from 'lucide-react';
import { AttentionItem, OperationalAccount } from '../types/dashboard';
import { ownerApi, type Cashflow } from '../owner/ownerApi';
import { formatIDR } from '../utils/format';
import { AllAccountsModal } from './AllAccountsModal';

const CASHFLOW_TABS = [
  { label: '7H', period: '7d' },
  { label: '30H', period: '30d' },
  { label: 'Bulan Ini', period: 'month' },
] as const;
type CashflowTab = (typeof CASHFLOW_TABS)[number]['label'];

/** Rp 1.250.000, atau -Rp 1.250.000 untuk nilai negatif. */
const rupiahSigned = (v: number) => (v < 0 ? `-${formatIDR(Math.abs(v))}` : formatIDR(v));

/** Garis dan area grafik kecil dari saldo bersih harian; garis datar bila semua nilainya sama. */
function sparklinePaths(values: number[]): { line: string; area: string } {
  const W = 240, top = 4, bottom = 28;
  if (values.length === 0) return { line: '', area: '' };
  const min = Math.min(...values), max = Math.max(...values);
  const y = (v: number) => (max === min ? (top + bottom) / 2 : bottom - ((v - min) / (max - min)) * (bottom - top));
  const x = (i: number) => (values.length === 1 ? W / 2 : (i / (values.length - 1)) * W);
  const pts = values.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`);
  const line = values.length === 1 ? `M 0,${y(values[0]).toFixed(1)} L ${W},${y(values[0]).toFixed(1)}` : `M ${pts.join(' L ')}`;
  return { line, area: `${line} L ${W},32 L 0,32 Z` };
}

// ----------------------------------------------------------------------
// 1. AasthaAttentionWidget (Placed in Row 1 next to Business Performance)
// ----------------------------------------------------------------------
export interface AasthaAttentionWidgetProps {
  attentionItems: AttentionItem[];
  onTakeAction: (item: AttentionItem) => void;
  isLoading?: boolean;
}

export const AasthaAttentionWidget: React.FC<AasthaAttentionWidgetProps> = ({
  attentionItems,
  onTakeAction,
  isLoading = false,
}) => {
  const unresolvedItems = attentionItems.filter((i) => !i.resolved);

  const ITEMS_PER_PAGE = 3;
  const [currentPage, setCurrentPage] = useState(0);
  const [slideDirection, setSlideDirection] = useState<'next' | 'prev'>('next');
  const [touchStartX, setTouchStartX] = useState<number | null>(null);

  const totalPages = Math.ceil(unresolvedItems.length / ITEMS_PER_PAGE) || 1;
  const startIndex = currentPage * ITEMS_PER_PAGE;
  const visibleItems = unresolvedItems.slice(startIndex, startIndex + ITEMS_PER_PAGE);

  // Otomatis sesuaikan halaman jika item berkurang (misal setelah diselesaikan)
  useEffect(() => {
    if (currentPage >= totalPages && totalPages > 0) {
      setCurrentPage(Math.max(0, totalPages - 1));
    }
  }, [unresolvedItems.length, totalPages, currentPage]);

  const handlePrev = () => {
    if (currentPage > 0) {
      setSlideDirection('prev');
      setCurrentPage((p) => p - 1);
    }
  };

  const handleNext = () => {
    if (currentPage < totalPages - 1) {
      setSlideDirection('next');
      setCurrentPage((p) => p + 1);
    }
  };

  const handleTouchStart = (e: React.TouchEvent) => {
    setTouchStartX(e.targetTouches[0].clientX);
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    if (touchStartX === null) return;
    const touchEndX = e.changedTouches[0].clientX;
    const diff = touchStartX - touchEndX;
    if (diff > 45 && currentPage < totalPages - 1) {
      handleNext();
    } else if (diff < -45 && currentPage > 0) {
      handlePrev();
    }
    setTouchStartX(null);
  };

  if (isLoading) {
    return (
      <div className="bg-white rounded-3xl p-5 border border-slate-200/90 animate-pulse h-full min-h-[220px]"></div>
    );
  }

  return (
    <div className="bg-white rounded-3xl p-4 sm:p-5 border border-slate-200/90 shadow-2xs h-full flex flex-col overflow-hidden">
      <div className="flex-1 flex flex-col min-h-0">
        {/* Header - Bahasa sederhana, label PASTI 1 baris penuh tanpa terpotong */}
        <div className="flex items-center justify-between pb-2.5 sm:pb-3 border-b border-slate-100 gap-2 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-[#FF6600] to-[#E55C00] text-white flex items-center justify-center font-bold shadow-2xs shrink-0">
              <AlertTriangle className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h4 className="text-xs sm:text-sm font-bold text-[#001E36] whitespace-nowrap">
                Perlu Tindakan Anda
              </h4>
              <p className="text-[10px] text-slate-400 whitespace-nowrap">
                Pemberitahuan mendesak gerai
              </p>
            </div>
          </div>
          {unresolvedItems.length > 0 && (
            <span className="shrink-0 whitespace-nowrap text-[10px] sm:text-xs font-bold text-white bg-gradient-to-r from-[#FF6600] to-[#E55C00] px-2.5 py-0.5 rounded-full shadow-2xs flex items-center gap-1">
              <span className="w-1.5 h-1.5 rounded-full bg-white animate-pulse"></span>
              {unresolvedItems.length} Menunggu
            </span>
          )}
        </div>

        {/* Kontrol Pergeseran Notifikasi (atau Bar Status Konsisten jika <= 3) */}
        {totalPages > 1 ? (
          <div className="mt-2 px-2.5 sm:px-3 py-1 sm:py-1.5 bg-slate-50 border border-slate-200/80 rounded-xl flex items-center justify-between gap-2 shadow-2xs shrink-0">
            <div className="flex items-center gap-2 min-w-0">
              <span className="text-[10px] sm:text-[11px] font-semibold text-slate-600 whitespace-nowrap">
                Notifikasi <strong className="text-[#001E36]">{startIndex + 1}–{Math.min(startIndex + ITEMS_PER_PAGE, unresolvedItems.length)}</strong> dari {unresolvedItems.length}
              </span>
              {/* Dots Indikator Halaman */}
              <div className="flex items-center gap-1 shrink-0">
                {Array.from({ length: totalPages }).map((_, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => {
                      setSlideDirection(idx > currentPage ? 'next' : 'prev');
                      setCurrentPage(idx);
                    }}
                    className={`h-1.5 rounded-full transition-all cursor-pointer ${
                      currentPage === idx ? 'w-3.5 bg-[#FF6600]' : 'w-1.5 bg-slate-300 hover:bg-slate-400'
                    }`}
                    title={`Buka halaman notifikasi ${idx + 1}`}
                    aria-label={`Halaman ${idx + 1}`}
                  />
                ))}
              </div>
            </div>

            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={handlePrev}
                disabled={currentPage === 0}
                className="w-6 h-6 rounded-lg bg-white border border-slate-200 text-slate-700 hover:text-[#001E36] hover:bg-slate-100 disabled:opacity-30 disabled:cursor-not-allowed transition-all inline-flex items-center justify-center shadow-2xs cursor-pointer"
                title="Geser ke notifikasi sebelumnya"
                aria-label="Notifikasi sebelumnya"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
              </button>
              <span className="text-[10px] font-bold text-slate-600 px-1 tabular-nums">
                {currentPage + 1}/{totalPages}
              </span>
              <button
                type="button"
                onClick={handleNext}
                disabled={currentPage >= totalPages - 1}
                className="w-6 h-6 rounded-lg bg-white border border-slate-200 text-slate-700 hover:text-[#001E36] hover:bg-slate-100 disabled:opacity-30 disabled:cursor-not-allowed transition-all inline-flex items-center justify-center shadow-2xs cursor-pointer"
                title="Geser ke notifikasi selanjutnya"
                aria-label="Notifikasi selanjutnya"
              >
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        ) : (
          <div className="mt-2 px-2.5 sm:px-3 py-1 sm:py-1.5 bg-slate-50/70 border border-slate-200/60 rounded-xl flex items-center justify-between gap-2 shadow-2xs shrink-0">
            <span className="text-[10px] sm:text-[11px] font-semibold text-slate-600 whitespace-nowrap flex items-center gap-1.5">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
              Pantauan Real-time Gerai Terintegrasi
            </span>
            <span className="text-[10px] font-bold text-slate-500">
              {unresolvedItems.length} Menunggu Tindakan
            </span>
          </div>
        )}

        {/* Attention items list (Maksimal 3 notifikasi ditampilkan dengan efek pergeseran, dimensi terkunci tetap) */}
        <div 
          key={currentPage}
          onTouchStart={handleTouchStart}
          onTouchEnd={handleTouchEnd}
          className={`mt-2 space-y-2 transition-all flex-1 flex flex-col justify-between ${
            slideDirection === 'next' 
              ? 'animate-in fade-in slide-in-from-right-3' 
              : 'animate-in fade-in slide-in-from-left-3'
          } duration-200`}
        >
          {unresolvedItems.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center p-6 bg-slate-50/80 rounded-2xl text-center border border-slate-200/80 shadow-2xs">
              <div className="w-12 h-12 rounded-2xl bg-emerald-100 text-emerald-600 flex items-center justify-center mb-3 shadow-2xs">
                <CheckCircle2 className="w-6 h-6 text-emerald-600" />
              </div>
              <div className="text-sm font-bold text-[#001E36]">Semua Gerai Berjalan Lancar</div>
              <div className="text-xs text-slate-500 mt-1 max-w-xs leading-relaxed">
                Tidak ada shift kasir terlambat, selisih kas, atau kendala operasional yang perlu ditindaklanjuti.
              </div>
            </div>
          ) : (
            <>
              {visibleItems.map((item) => {
                const isShift = item.type === 'shift';
                const isRecon = item.type === 'reconciliation';
                const isCashLimit = item.type === 'cash_limit';

                // Visual styling & badge kategori ramah pengguna
                const categoryConfig = isShift
                  ? {
                      label: 'Shift Kasir',
                      icon: Clock,
                      cardBorder: 'border-l-4 border-l-amber-500 border-y border-r border-slate-200/90 bg-white hover:bg-amber-50/20',
                      badgeStyle: 'bg-amber-50 text-amber-800 border-amber-200',
                      nominalLabel: 'Kas Laci:',
                      nominalValue: item.amount ? formatIDR(item.amount) : 'Rp 8.250.000',
                      nominalStyle: 'bg-amber-50 text-amber-800 border-amber-200',
                    }
                  : isRecon
                  ? {
                      label: 'Selisih Kas',
                      icon: ReceiptText,
                      cardBorder: 'border-l-4 border-l-rose-500 border-y border-r border-slate-200/90 bg-white hover:bg-rose-50/20',
                      badgeStyle: 'bg-rose-50 text-rose-800 border-rose-200',
                      nominalLabel: 'Selisih:',
                      nominalValue: item.amount ? (item.amount < 0 ? `-${formatIDR(Math.abs(item.amount))}` : formatIDR(item.amount)) : '-Rp 50.000',
                      nominalStyle: 'bg-rose-50 text-rose-800 border-rose-200',
                    }
                  : isCashLimit
                  ? {
                      label: 'Kas Laci',
                      icon: ShieldAlert,
                      cardBorder: 'border-l-4 border-l-[#00529C] border-y border-r border-slate-200/90 bg-white hover:bg-sky-50/20',
                      badgeStyle: 'bg-sky-50 text-[#00529C] border-sky-200',
                      nominalLabel: 'Kas Laci:',
                      nominalValue: item.amount ? formatIDR(item.amount) : 'Rp 14.500.000',
                      nominalStyle: 'bg-sky-50 text-[#00529C] border-sky-200',
                    }
                  : {
                      label: 'Operasional',
                      icon: AlertTriangle,
                      cardBorder: 'border-l-4 border-l-orange-500 border-y border-r border-slate-200/90 bg-white hover:bg-orange-50/20',
                      badgeStyle: 'bg-orange-50 text-orange-800 border-orange-200',
                      nominalLabel: 'Status:',
                      nominalValue: 'Perlu Tindakan',
                      nominalStyle: 'bg-orange-50 text-orange-800 border-orange-200',
                    };

                const CategoryIcon = categoryConfig.icon;

                return (
                  <div
                    key={item.id}
                    className={`p-2.5 sm:p-3 rounded-2xl shadow-2xs flex flex-col justify-between transition-all ${categoryConfig.cardBorder} hover:shadow-xs group`}
                  >
                    {/* Baris 1: Kategori Badge & Lokasi/Waktu - Selalu 1 Baris */}
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold border whitespace-nowrap shrink-0 ${categoryConfig.badgeStyle}`}>
                        <CategoryIcon className="w-3 h-3 shrink-0" />
                        <span>{categoryConfig.label}</span>
                      </span>
                      <span className="text-[10px] text-slate-500 font-medium whitespace-nowrap truncate">
                        {item.outletName} · {item.timestamp}
                      </span>
                    </div>

                    {/* Baris 2: Judul Kendala & Keterangan Bahasa Sederhana */}
                    <div className="min-w-0">
                      <h5 className="text-xs font-bold text-[#001E36] leading-snug truncate">
                        {item.title}
                      </h5>
                      <p className="text-[10px] text-slate-600 mt-0.5 line-clamp-1 leading-relaxed">
                        {item.description}
                      </p>
                    </div>

                    {/* Baris 3: Nominal Ringkas & Tombol Aksi Langsung dengan DIMENSI SERAGAM */}
                    <div className="mt-2 pt-1.5 border-t border-slate-100 flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1 min-w-0">
                        <span className="text-[10px] text-slate-400 font-medium whitespace-nowrap">
                          {categoryConfig.nominalLabel}
                        </span>
                        <span
                          className={`text-[11px] font-bold tabular-nums px-1.5 py-0.2 rounded border whitespace-nowrap ${categoryConfig.nominalStyle}`}
                        >
                          {categoryConfig.nominalValue}
                        </span>
                      </div>

                      {/* Tombol aksi dengan label seragam "Tinjau" */}
                      <button
                        onClick={() => onTakeAction(item)}
                        className="min-w-[80px] sm:min-w-[86px] h-7.5 sm:h-8 px-2.5 sm:px-3 text-[11px] font-bold text-white bg-[#FF6600] hover:bg-[#E55C00] active:scale-98 rounded-lg transition-all inline-flex items-center justify-center gap-1 shadow-2xs cursor-pointer ml-auto group-hover:shadow-xs whitespace-nowrap shrink-0"
                      >
                        <span>Tinjau</span>
                        <ArrowUpRight className="w-3.5 h-3.5 shrink-0" />
                      </button>
                    </div>
                  </div>
                );
              })}

              {/* Slot Cadangan Stabilizer: Menjaga dimensi persis 3 kartu saat hanya ada 2 notifikasi */}
              {visibleItems.length === 2 && (
                <div className="p-2.5 sm:p-3 rounded-2xl border border-dashed border-slate-200/90 bg-slate-50/50 flex items-center justify-between gap-3 text-slate-400 transition-all select-none min-h-[96px] sm:min-h-[102px]">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-8 h-8 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
                      <CheckCircle2 className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-slate-700 truncate">Gerai Lainnya Aman</div>
                      <div className="text-[10px] text-slate-400 truncate">Tidak ada kendala operasional mendesak lainnya</div>
                    </div>
                  </div>
                  <span className="shrink-0 text-[10px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 rounded-full">
                    Terkendali
                  </span>
                </div>
              )}

              {/* Slot Cadangan Stabilizer: Menjaga dimensi persis 3 kartu saat hanya ada 1 notifikasi */}
              {visibleItems.length === 1 && (
                <>
                  <div className="p-2.5 sm:p-3 rounded-2xl border border-dashed border-slate-200/90 bg-slate-50/50 flex items-center justify-between gap-3 text-slate-400 transition-all select-none min-h-[96px] sm:min-h-[102px]">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="w-8 h-8 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
                        <CheckCircle2 className="w-4 h-4" />
                      </div>
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-slate-700 truncate">Gerai Lainnya Aman</div>
                        <div className="text-[10px] text-slate-400 truncate">Tidak ada kendala operasional mendesak lainnya</div>
                      </div>
                    </div>
                    <span className="shrink-0 text-[10px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 rounded-full">
                      Terkendali
                    </span>
                  </div>
                  <div className="p-2.5 sm:p-3 rounded-2xl border border-dashed border-slate-200/70 bg-slate-50/30 flex items-center justify-between gap-3 text-slate-400 transition-all select-none min-h-[96px] sm:min-h-[102px]">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="w-8 h-8 rounded-xl bg-blue-50 text-[#00529C] flex items-center justify-center shrink-0">
                        <CheckCircle2 className="w-4 h-4" />
                      </div>
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-slate-700 truncate">Sistem POS Normal</div>
                        <div className="text-[10px] text-slate-400 truncate">Semua transaksi dan kas tercatat sinkron</div>
                      </div>
                    </div>
                    <span className="shrink-0 text-[10px] font-bold text-[#00529C] bg-blue-50 border border-blue-200 px-2.5 py-0.5 rounded-full">
                      Normal
                    </span>
                  </div>
                </>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
};

// ------------------------------------------------------------------------------------
// 2. AasthaOperationalWidgets (Rekening Operasional & Ringkasan Arus Kas in Row 2)
// ------------------------------------------------------------------------------------
export interface AasthaOperationalWidgetsProps {
  accounts: OperationalAccount[];
  /** Gerai yang dipilih di filter global ('all' atau kosong = semua). */
  outletId?: string;
  isLoading?: boolean;
}

export const AasthaOperationalWidgets: React.FC<AasthaOperationalWidgetsProps> = ({
  accounts,
  outletId,
  isLoading = false,
}) => {
  const [activeAccountIndex, setActiveAccountIndex] = useState(0);
  const [isAllAccountsModalOpen, setIsAllAccountsModalOpen] = useState(false);
  const [revealAccount, setRevealAccount] = useState<Record<string, boolean>>({});
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [isSyncing, setIsSyncing] = useState(false);
  const [syncTimestamp, setSyncTimestamp] = useState<string | null>(null);
  const [cashflowTab, setCashflowTab] = useState<CashflowTab>('7H');
  const [cashflow, setCashflow] = useState<Cashflow | null>(null);
  const [cashflowError, setCashflowError] = useState(false);
  const [cashflowReload, setCashflowReload] = useState(0);

  // Arus kas nyata dari pembukuan; dimuat ulang saat periode atau gerai berganti, dan tiap menit.
  useEffect(() => {
    let cancelled = false;
    const period = CASHFLOW_TABS.find((t) => t.label === cashflowTab)!.period;
    const load = () => {
      ownerApi.cashflow({ period, outletId })
        .then((c) => { if (!cancelled) { setCashflow(c); setCashflowError(false); } })
        .catch(() => { if (!cancelled) setCashflowError(true); });
    };
    setCashflow(null);
    load();
    const t = setInterval(() => { if (document.visibilityState === 'visible') load(); }, 60_000);
    return () => { cancelled = true; clearInterval(t); };
  }, [cashflowTab, outletId, cashflowReload]);

  const toggleReveal = (id: string) => {
    setRevealAccount((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const handleCopyNumber = (id: string, num: string) => {
    navigator.clipboard.writeText(num.replace(/-/g, ''));
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  const handleSync = () => {
    setIsSyncing(true);
    setTimeout(() => {
      setIsSyncing(false);
      setSyncTimestamp('Baru saja');
    }, 600);
  };

  const totalDigitalBalance = accounts.reduce((acc, a) => acc + a.balance, 0);
  const currentAccount = accounts[activeAccountIndex] || accounts[0];

  if (isLoading) {
    return (
      <div className="h-full flex flex-col justify-between gap-4">
        <div className="bg-white rounded-3xl p-5 border border-slate-200 animate-pulse h-52"></div>
        <div className="bg-white rounded-2xl p-4 border border-slate-200 animate-pulse flex-1 min-h-[170px]"></div>
      </div>
    );
  }

  return (
    <div className="h-full flex flex-col justify-between gap-4">
      {/* Top Card: Rekening Operasional (Scalable Multi-Account Virtual Showcase) */}
      <div className="bg-white rounded-3xl p-5 border border-slate-200/90 shadow-2xs space-y-3 shrink-0">
        {/* Header Lockup: Title, Total Balance Pill, and Expand to All Accounts */}
        <div className="flex items-center justify-between pb-0.5">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-[#001E36] text-white flex items-center justify-center font-bold shadow-2xs shrink-0">
              <Building2 className="w-4 h-4 text-[#FF6600]" />
            </div>
            <div>
              <div className="flex items-center gap-1.5 flex-wrap">
                <h4 className="text-xs font-bold text-[#001E36]">Rekening Operasional</h4>
                <span className="text-[10px] font-extrabold text-[#00529C] bg-[#00529C]/10 border border-[#00529C]/20 px-2 py-0.5 rounded-full tabular-nums whitespace-nowrap">
                  {formatIDR(totalDigitalBalance)}
                </span>
              </div>
              <div className="flex items-center gap-1.5 mt-0.5">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"></span>
                <span className="text-[10px] text-slate-400 font-medium">
                  {accounts.length} Rekening BRI · {isSyncing ? 'Menyinkronkan...' : syncTimestamp || 'Live Terhubung'}
                </span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <button
              onClick={handleSync}
              className={`p-1.5 rounded-xl text-slate-400 hover:text-[#001E36] hover:bg-slate-100 transition-all cursor-pointer ${
                isSyncing ? 'animate-spin text-[#00529C]' : ''
              }`}
              title="Perbarui Sinkronisasi Saldo"
            >
              <RotateCw className="w-3.5 h-3.5" />
            </button>
            <button
              onClick={() => setIsAllAccountsModalOpen(true)}
              className="p-1.5 rounded-xl text-[#00529C] hover:text-[#001E36] hover:bg-sky-50 transition-all cursor-pointer font-bold text-xs inline-flex items-center gap-0.5"
              title="Buka Semua Rekening Operasional"
            >
              <span className="text-[10px] hidden sm:inline">Kelola</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Multi-Account Carousel Switcher Bar */}
        <div className="flex items-center justify-between gap-1 text-[11px] bg-slate-50 px-2.5 py-1.5 rounded-xl border border-slate-100">
          {/* Carousel Prev/Next Buttons & Current Index */}
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={activeAccountIndex === 0}
              onClick={() => setActiveAccountIndex((prev) => Math.max(0, prev - 1))}
              className="w-5 h-5 rounded-md bg-white border border-slate-200 text-slate-600 disabled:opacity-30 disabled:cursor-not-allowed hover:bg-slate-100 flex items-center justify-center transition-all cursor-pointer shadow-2xs"
              title="Rekening sebelumnya"
            >
              <ChevronLeft className="w-3 h-3" />
            </button>
            
            <span className="text-[10px] font-bold text-[#001E36] font-mono whitespace-nowrap">
              {activeAccountIndex + 1} <span className="text-slate-400 font-normal">/ {accounts.length}</span>
            </span>

            <button
              type="button"
              disabled={activeAccountIndex === accounts.length - 1}
              onClick={() => setActiveAccountIndex((prev) => Math.min(accounts.length - 1, prev + 1))}
              className="w-5 h-5 rounded-md bg-white border border-slate-200 text-slate-600 disabled:opacity-30 disabled:cursor-not-allowed hover:bg-slate-100 flex items-center justify-center transition-all cursor-pointer shadow-2xs"
              title="Rekening berikutnya"
            >
              <ChevronRight className="w-3 h-3" />
            </button>
          </div>

          {/* Account indicator dots */}
          <div className="flex items-center gap-1">
            {accounts.map((_, dotIdx) => (
              <button
                key={dotIdx}
                type="button"
                onClick={() => setActiveAccountIndex(dotIdx)}
                className={`transition-all rounded-full cursor-pointer ${
                  activeAccountIndex === dotIdx
                    ? 'w-3.5 h-1.5 bg-[#00529C]'
                    : 'w-1.5 h-1.5 bg-slate-300 hover:bg-slate-400'
                }`}
                title={`Pilih rekening ke-${dotIdx + 1}`}
              />
            ))}
          </div>

          {/* Quick "Semua" shortcut */}
          <button
            type="button"
            onClick={() => setIsAllAccountsModalOpen(true)}
            className="text-[10px] font-bold text-[#00529C] hover:text-[#001E36] px-1.5 py-0.5 rounded hover:bg-slate-200/50 transition-colors inline-flex items-center gap-0.5 cursor-pointer whitespace-nowrap"
          >
            <span>Semua ({accounts.length})</span>
            <ArrowUpRight className="w-2.5 h-2.5" />
          </button>
        </div>

        {/* Featured Virtual Bank Account Card */}
        {currentAccount && (() => {
          const acc = currentAccount;
          const isRevealed = !!revealAccount[acc.id];
          const isCopied = copiedId === acc.id;
          const isPrimary = acc.isPrimary;
          const portionPct = totalDigitalBalance > 0 ? Math.round((acc.balance / totalDigitalBalance) * 100) : 0;

          return (
            <div
              className={`p-3.5 rounded-2xl border transition-all ${
                isPrimary
                  ? 'bg-gradient-to-r from-sky-50/70 via-white to-white border-sky-200/90 shadow-2xs'
                  : 'bg-white border-slate-200/80 shadow-2xs'
              }`}
            >
              {/* Top Row: Account Name + Badges on Left, Portion on Right */}
              <div className="flex items-start justify-between gap-2.5">
                <div className="flex items-start gap-2 min-w-0 flex-1">
                  <div className={`w-6 h-6 rounded-lg flex items-center justify-center font-black text-[10px] text-white shrink-0 mt-0.5 shadow-2xs ${
                    isPrimary ? 'bg-[#001E36]' : 'bg-slate-700'
                  }`}>
                    <span className={isPrimary ? 'text-[#FF6600]' : ''}>B</span>
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <h5 className="text-xs font-bold text-[#001E36] leading-tight truncate" title={acc.accountType}>
                        {acc.accountType}
                      </h5>
                      {isPrimary ? (
                        <span className="text-[9px] font-bold text-[#00529C] bg-[#00529C]/10 border border-[#00529C]/20 px-1.5 py-0.2 rounded-md whitespace-nowrap shrink-0">
                          Utama
                        </span>
                      ) : (
                        <span className="text-[9px] font-medium text-slate-500 bg-slate-100 border border-slate-200/60 px-1.5 py-0.2 rounded-md whitespace-nowrap shrink-0">
                          Cadangan
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                <div className="text-right shrink-0 flex items-center gap-1 pt-0.5">
                  <span className="text-[9px] font-bold text-emerald-600 bg-emerald-50 px-1.5 py-0.5 rounded border border-emerald-200/60 inline-flex items-center gap-0.5">
                    <span className="w-1 h-1 rounded-full bg-emerald-500 animate-pulse"></span>
                    Aktif
                  </span>
                  <span className="text-[10px] font-mono text-slate-500 font-bold bg-slate-50 px-1.5 py-0.5 rounded border border-slate-200/70">
                    {portionPct}%
                  </span>
                </div>
              </div>

              {/* Middle Row: Large Prominent Balance & Proportion Bar */}
              <div className="mt-2.5">
                <span className="text-[10px] text-slate-400 font-medium block">
                  Saldo Tersedia
                </span>
                <span className="text-base sm:text-lg font-extrabold text-[#001E36] tabular-nums tracking-tight block mt-0.5">
                  {formatIDR(acc.balance)}
                </span>
                
                {/* Thin proportion bar */}
                <div className="w-full bg-slate-100 h-1.5 rounded-full mt-1.5 overflow-hidden">
                  <div
                    style={{ width: `${portionPct}%` }}
                    className={`h-full rounded-full ${
                      isPrimary ? 'bg-[#00529C]' : 'bg-[#001E36]'
                    }`}
                  ></div>
                </div>
              </div>

              {/* Bottom Row: Masked Number + Eye + Copy on Left, Freshness on Right */}
              <div className="mt-2.5 pt-2 border-t border-slate-100 flex items-center justify-between text-xs">
                <div className="flex items-center gap-1.5 font-mono text-slate-600 bg-slate-50/80 px-2 py-0.5 rounded-md border border-slate-200/60 shadow-2xs">
                  <span className="text-[11px] font-medium tracking-wide">
                    {isRevealed ? acc.fullNumber : acc.maskedNumber}
                  </span>
                  
                  {/* Toggle show/hide number */}
                  <button
                    type="button"
                    onClick={() => toggleReveal(acc.id)}
                    className="text-slate-400 hover:text-[#00529C] transition-colors p-0.5 cursor-pointer"
                    title={isRevealed ? 'Sembunyikan nomor rekening' : 'Tampilkan nomor lengkap'}
                  >
                    {isRevealed ? <EyeOff className="w-3 h-3 text-[#00529C]" /> : <Eye className="w-3 h-3" />}
                  </button>

                  {/* Copy to clipboard */}
                  <button
                    type="button"
                    onClick={() => handleCopyNumber(acc.id, isRevealed ? acc.fullNumber : acc.maskedNumber)}
                    className="text-slate-400 hover:text-emerald-600 transition-colors p-0.5 cursor-pointer"
                    title="Salin nomor rekening"
                  >
                    {isCopied ? (
                      <span className="text-[9px] font-bold text-emerald-600 font-sans inline-flex items-center gap-0.5">
                        <Check className="w-2.5 h-2.5" /> Disalin
                      </span>
                    ) : (
                      <Copy className="w-3 h-3" />
                    )}
                  </button>
                </div>

                <span className="text-[9px] text-slate-400 font-medium shrink-0 flex items-center gap-1">
                  <Clock className="w-2.5 h-2.5 text-slate-300" />
                  <span>{acc.lastSync}</span>
                </span>
              </div>
            </div>
          );
        })()}

        {/* Progressive Disclosure Teaser: Other Accounts Preview & Expand Trigger */}
        <div className="flex items-center justify-between text-xs px-1 text-slate-500 pt-0.5">
          <span className="text-[10px] text-slate-400 truncate">
            +{accounts.length - 1} Rekening lainnya ({formatIDR(totalDigitalBalance - (currentAccount?.balance || 0))})
          </span>
          <button
            type="button"
            onClick={() => setIsAllAccountsModalOpen(true)}
            className="text-[10px] font-bold text-[#00529C] hover:text-[#001E36] shrink-0 whitespace-nowrap cursor-pointer inline-flex items-center gap-0.5 hover:underline"
          >
            <span>Daftar Lengkap</span>
            <ArrowUpRight className="w-2.5 h-2.5" />
          </button>
        </div>
      </div>

      {/* Bottom Card: Ringkasan Arus Kas (data nyata dari pembukuan; mengisi sisa tinggi kolom) */}
      <div className="bg-white rounded-2xl p-4 border border-slate-200/90 shadow-2xs flex-1 flex flex-col justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h4 className="text-xs sm:text-[13px] font-extrabold text-[#001E36]">Ringkasan Arus Kas</h4>

            <div className="bg-slate-100 p-0.5 rounded-full flex items-center gap-0.5 text-[10px]" role="tablist" aria-label="Periode arus kas">
              {CASHFLOW_TABS.map((tab) => (
                <button
                  key={tab.label}
                  role="tab"
                  aria-selected={cashflowTab === tab.label}
                  onClick={() => setCashflowTab(tab.label)}
                  className={`px-2 py-0.5 rounded-full transition-all text-[10px] cursor-pointer ${
                    cashflowTab === tab.label
                      ? 'bg-white text-[#001E36] font-bold shadow-xs'
                      : 'text-slate-500 hover:text-[#001E36] font-medium'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          {cashflowError ? (
            <div className="mt-3 text-[11px] text-slate-600 bg-slate-50 border border-slate-200 rounded-xl p-3 flex items-center justify-between gap-2">
              <span>Arus kas belum bisa dimuat.</span>
              <button type="button" onClick={() => setCashflowReload((n) => n + 1)} className="font-bold text-[#00529C] hover:underline cursor-pointer shrink-0">Coba lagi</button>
            </div>
          ) : !cashflow ? (
            <div className="mt-3 space-y-2 animate-pulse" aria-busy="true" aria-label="Memuat arus kas">
              <div className="h-3 w-24 bg-slate-100 rounded" />
              <div className="h-6 w-40 bg-slate-100 rounded" />
              <div className="h-8 w-full bg-slate-100 rounded" />
            </div>
          ) : (
            <>
              <div className="mt-2.5 flex flex-wrap items-end justify-between gap-x-3 gap-y-1.5">
                <div>
                  <span className="text-[10px] text-slate-400 font-medium block">Arus Kas Bersih</span>
                  <span className={`text-base sm:text-lg font-extrabold tabular-nums tracking-tight block mt-0.5 whitespace-nowrap ${cashflow.net < 0 ? 'text-rose-600' : 'text-[#001E36]'}`}>
                    {rupiahSigned(cashflow.net)}
                  </span>
                </div>
                {/* Persentase hanya masuk akal bila kedua periode sama-sama untung dan selisihnya wajar; selain itu tampilkan angkanya. */}
                {cashflow.growthPercent === null ? (
                  <span className="text-[10px] font-bold text-slate-600 bg-slate-50 px-2 py-0.5 rounded-md border border-slate-200 whitespace-nowrap">Belum ada pembanding</span>
                ) : cashflow.net < 0 || cashflow.previousNet < 0 || Math.abs(cashflow.growthPercent) > 999 ? (
                  <span className="text-[10px] font-bold text-slate-600 bg-slate-50 px-2 py-0.5 rounded-md border border-slate-200 whitespace-nowrap">Periode sebelumnya {rupiahSigned(cashflow.previousNet)}</span>
                ) : (
                  <span className={`text-[10px] font-bold px-2 py-0.5 rounded-md border whitespace-nowrap ${cashflow.growthPercent >= 0 ? 'text-emerald-600 bg-emerald-50 border-emerald-100' : 'text-rose-600 bg-rose-50 border-rose-100'}`}>
                    {cashflow.growthPercent > 0 ? '+' : ''}{cashflow.growthPercent.toLocaleString('id-ID')}% vs periode sebelumnya
                  </span>
                )}
              </div>

              <div className="my-2 h-7 sm:h-8 w-full overflow-hidden" role="img" aria-label={`Grafik arus kas bersih harian, ${cashflow.daily.length} hari`}>
                {(() => {
                  const { line, area } = sparklinePaths(cashflow.daily.map((d) => d.net));
                  const color = cashflow.net < 0 ? '#E11D48' : '#10B981';
                  return (
                    <svg viewBox="0 0 240 32" className="w-full h-full overflow-visible" preserveAspectRatio="none">
                      <defs>
                        <linearGradient id="cashflowGrad" x1="0%" y1="0%" x2="0%" y2="100%">
                          <stop offset="0%" stopColor={color} stopOpacity="0.18" />
                          <stop offset="100%" stopColor={color} stopOpacity="0.0" />
                        </linearGradient>
                      </defs>
                      <path d={area} fill="url(#cashflowGrad)" />
                      <path d={line} fill="none" stroke={color} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
                    </svg>
                  );
                })()}
              </div>
            </>
          )}
        </div>

        {cashflow && !cashflowError && (
          <div>
            <div className="grid grid-cols-2 gap-3 pt-2 border-t border-slate-100">
              {([
                { title: 'Kas tunai', flow: cashflow.cash },
                { title: 'Rekening', flow: cashflow.accounts },
              ] as const).map(({ title, flow }, i) => (
                <div key={title} style={i === 0 ? { borderRight: '0.5px solid rgba(226, 232, 240, 0.9)' } : undefined} className={i === 0 ? 'pr-2.5' : 'pl-1'}>
                  <span className="text-[10px] text-slate-500 font-bold block truncate">{title}</span>
                  {([['Masuk', flow.in, 'text-[#001E36]'], ['Keluar', flow.out, 'text-[#001E36]'], ['Bersih', flow.net, flow.net < 0 ? 'text-rose-600' : 'text-emerald-700']] as const).map(([label, value, tone]) => (
                    <div key={label} className="flex flex-wrap items-baseline justify-between gap-x-1 mt-0.5">
                      <span className="text-[10px] text-slate-400 font-medium">{label}</span>
                      <span className={`ml-auto whitespace-nowrap text-[11px] sm:text-xs font-extrabold tabular-nums ${tone}`}>{rupiahSigned(value)}</span>
                    </div>
                  ))}
                </div>
              ))}
            </div>
            {cashflow.cash.in + cashflow.cash.out + cashflow.accounts.in + cashflow.accounts.out === 0 && (
              <p className="text-[10px] text-slate-500 font-medium mt-2">Belum ada pergerakan kas pada periode ini.</p>
            )}
            <p className="text-[9px] text-slate-400 leading-snug mt-2">
              Hanya uang yang benar-benar bergerak. Pemindahan antar kas dan rekening sendiri tidak dihitung.
            </p>
          </div>
        )}
      </div>

      {/* Comprehensive All Accounts Management Modal */}
      <AllAccountsModal
        isOpen={isAllAccountsModalOpen}
        accounts={accounts}
        onClose={() => setIsAllAccountsModalOpen(false)}
      />
    </div>
  );
};
