import React, { useState, useMemo } from 'react';
import { 
  ShieldAlert, 
  AlertTriangle, 
  CheckCircle2, 
  Clock, 
  ChevronRight, 
  Info,
  X, 
  Banknote, 
  Receipt, 
  FileEdit, 
  Trash2, 
  UserCheck, 
  Percent, 
  Wallet, 
  Hourglass, 
  Eye, 
  Check, 
  ExternalLink, 
  ShieldCheck, 
  AlertCircle,
  Sparkles,
  Lightbulb,
  TrendingUp,
  ArrowRight,
  ArrowLeft,
  Filter
} from 'lucide-react';
import { 
  OwnerActionItem, 
  OwnerMonitoringItem, 
  OwnerActionType, 
  OwnerActionStatus, 
  OwnerMonitoringType,
  AiOperationalSummaryData
} from '../types/dashboard';
import { formatIDR, getAiOperationalSummary } from '../data/mockData';
import { 
  evaluateActionPriority, 
  sortActionsByPriority, 
  EnrichedOwnerActionItem,
  DEFAULT_PRIORITY_SETTINGS
} from '../utils/priorityRules';

// Helper pemetaan label navigasi ke halaman sumber sesuai spesifikasi
const getSourceNavigationLabel = (targetNavigation?: string): string => {
  if (targetNavigation === 'transactions') return 'Buka di Transaksi →';
  if (targetNavigation === 'cashiers') return 'Buka di Manajemen Kasir →';
  if (targetNavigation === 'finance') return 'Buka di Manajemen Keuangan →';
  return 'Buka di Laporan Kas →';
};

interface OwnerAttentionCenterProps {
  actionItems: OwnerActionItem[];
  monitoringItems: OwnerMonitoringItem[];
  selectedPeriod?: string;
  onActionUpdate: (id: string, status: OwnerActionStatus, note?: string) => void;
  onMonitoringUpdate: (id: string) => void;
  onNavigate: (page: string, contextPayload?: Record<string, string | number | boolean>) => void;
}

export const OwnerAttentionCenter: React.FC<OwnerAttentionCenterProps> = ({
  actionItems,
  monitoringItems,
  selectedPeriod = '7d',
  onActionUpdate,
  onMonitoringUpdate,
  onNavigate
}) => {
  // Modal states
  const [selectedActionItem, setSelectedActionItem] = useState<EnrichedOwnerActionItem | null>(null);
  const [selectedMonitoringItem, setSelectedMonitoringItem] = useState<OwnerMonitoringItem | null>(null);
  const [isActionsListModalOpen, setIsActionsListModalOpen] = useState<boolean>(false);
  const [isMonitoringListModalOpen, setIsMonitoringListModalOpen] = useState<boolean>(false);
  const [isAiModalOpen, setIsAiModalOpen] = useState<boolean>(false);

  // Period label formatter
  const periodLabel = useMemo(() => {
    if (selectedPeriod === 'today') return 'Hari Ini';
    if (selectedPeriod === '7d') return '7 Hari Terakhir';
    if (selectedPeriod === '30d') return '30 Hari Terakhir';
    if (selectedPeriod === 'month') return 'Bulan Ini';
    if (selectedPeriod === 'custom') return 'Rentang Kustom';
    return '7 Hari Terakhir';
  }, [selectedPeriod]);

  // AI Operational Summary Data (Dynamic according to period)
  const aiData = useMemo(() => {
    return getAiOperationalSummary(periodLabel);
  }, [periodLabel]);

  // Filter pending action items
  const pendingActions = useMemo(() => {
    return actionItems.filter(item => item.status === 'pending');
  }, [actionItems]);

  // ===================================================================
  // SISTEM PRIORITAS OTOMATIS & PRIORITY-BASED SORTING
  // 1. Urgensi Tinggi > Sedang > Rutin (dihitung otomatis oleh rules engine terpusat)
  // 2. Jika urgensi sama: Lebih lama menunggu (submittedAt lebih awal) didahulukan
  // 3. Jika waktu pengajuan sama: ID konsisten
  // ===================================================================
  const sortedPendingActions = useMemo(() => {
    return sortActionsByPriority(pendingActions, DEFAULT_PRIORITY_SETTINGS);
  }, [pendingActions]);

  // Tampilkan maksimal 4 card aktivitas prioritas tertinggi secara langsung pada Dashboard (Requirement 6)
  const top4PendingActions = useMemo(() => {
    return sortedPendingActions.slice(0, 4);
  }, [sortedPendingActions]);

  // Active monitoring items
  const activeMonitoring = useMemo(() => {
    return monitoringItems.filter(item => !item.resolved);
  }, [monitoringItems]);

  // Items to show in Perlu Pemantauan: top 3 directly on Dashboard
  const top3ActiveMonitoring = useMemo(() => {
    return activeMonitoring.slice(0, 3);
  }, [activeMonitoring]);

  // Total counts for badges (tetap menunjukkan total seluruh pending)
  const totalPendingCount = pendingActions.length;
  const totalMonitoringCount = activeMonitoring.length;

  return (
    <section className="w-full">
      {/* Container: 2 Kolom Berdampingan di Desktop/Tablet (60% / 40%), Stack di Mobile */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5 sm:gap-4 items-start">
        
        {/* ======================================================== */}
        {/* WIDGET KIRI: PERLU TINDAKAN (60% / 7 cols)              */}
        {/* Highlight Container Visual: Soft Red (#FFF5F5, #FECACA) */}
        {/* Kapasitas: Maksimal 4 Card Prioritas Tertinggi          */}
        {/* ======================================================== */}
        <div className="lg:col-span-7 flex flex-col bg-[#FFF5F5] rounded-2xl sm:rounded-3xl p-3.5 sm:p-4 border border-[#FECACA] shadow-none min-h-[350px] justify-between">
          <div>
            {/* Header Widget */}
            <div className="flex items-center justify-between pb-2.5 mb-2.5 border-b border-[#FECACA]/70 shrink-0">
              <div className="flex items-center gap-2 min-w-0">
                <ShieldAlert className="w-4 h-4 text-rose-600 shrink-0" />
                <h3 className="text-xs sm:text-sm font-extrabold text-[#001E36] tracking-tight">
                  Perlu Tindakan
                </h3>
                {totalPendingCount > 0 ? (
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-100 text-rose-700 border border-rose-200 whitespace-nowrap">
                    {totalPendingCount} Perlu Ditangani
                  </span>
                ) : (
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200/60 whitespace-nowrap">
                    Selesai
                  </span>
                )}
              </div>

              {/* Tombol Lihat Semua (Membuka Popup Modal Seluruh Aktivitas) */}
              {sortedPendingActions.length > 0 && (
                <button
                  type="button"
                  onClick={() => setIsActionsListModalOpen(true)}
                  className="text-[11px] font-bold flex items-center gap-1 shrink-0 px-2.5 py-1 rounded-lg text-[#00529C] hover:text-[#001E36] bg-white/80 hover:bg-white border border-[#FECACA] shadow-2xs transition-colors cursor-pointer"
                  title="Buka popup daftar seluruh aktivitas yang membutuhkan tindakan"
                >
                  <span>Lihat Semua ({sortedPendingActions.length})</span>
                  <ChevronRight className="w-3.5 h-3.5 shrink-0" />
                </button>
              )}
            </div>

            {/* List Kartu Perlu Tindakan (Compact, Tepat Maksimal 4 Kartu) */}
            <div className="space-y-2">
              {top4PendingActions.length === 0 ? (
                <div className="py-10 px-3 text-center bg-white/70 rounded-xl border border-dashed border-[#FECACA]">
                  <CheckCircle2 className="w-6 h-6 text-emerald-500 mx-auto mb-2 shrink-0" />
                  <p className="text-xs sm:text-sm font-bold text-slate-700">
                    Semua Tindakan Selesai
                  </p>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    Tidak ada aktivitas yang memerlukan keputusan atau pemeriksaan Owner saat ini.
                  </p>
                </div>
              ) : (
                top4PendingActions.map((item) => (
                  <ActionItemCard
                    key={item.id}
                    item={item}
                    onOpenDetail={() => setSelectedActionItem(item)}
                  />
                ))
              )}
            </div>
          </div>

          {/* Footer note: Indikator Prioritas Sistem Otomatis */}
          <div className="pt-2 mt-2 border-t border-[#FECACA]/60 flex items-center text-[10px] text-rose-800/80">
            <span className="flex items-center gap-1 font-medium">
              <Sparkles className="w-3 h-3 text-rose-600 shrink-0" />
              <span>Prioritas otomatis: <strong>Tinggi → Sedang → Rutin</strong></span>
            </span>
          </div>
        </div>

        {/* ======================================================== */}
        {/* KOLOM KANAN: PERLU PEMANTAUAN + RINGKASAN AI (40% / 5 cols) */}
        {/* Tersusun vertikal: Perlu Pemantauan (atas) & AI (bawah) */}
        {/* ======================================================== */}
        <div className="lg:col-span-5 flex flex-col gap-3.5 sm:gap-4">
          
          {/* Widget 1: Perlu Pemantauan (Clean White) */}
          <div className="flex flex-col bg-[#FFFFFF] rounded-2xl sm:rounded-3xl p-3.5 sm:p-4 border border-[#E2E8F0] shadow-none">
            {/* Header Widget */}
            <div className="flex items-center justify-between pb-2.5 mb-2.5 border-b border-slate-100 shrink-0">
              <div className="flex items-center gap-2 min-w-0">
                <Eye className="w-4 h-4 text-[#00529C] shrink-0" />
                <h3 className="text-xs sm:text-sm font-extrabold text-[#001E36] tracking-tight">
                  Perlu Pemantauan
                </h3>
                {totalMonitoringCount > 0 ? (
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-50 text-blue-700 border border-blue-200/60 whitespace-nowrap">
                    {totalMonitoringCount} Pantauan
                  </span>
                ) : (
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-600 whitespace-nowrap">
                    Normal
                  </span>
                )}
              </div>

              {/* Tombol Lihat Semua (Membuka Popup Modal Pemantauan) */}
              {activeMonitoring.length > 0 && (
                <button
                  type="button"
                  onClick={() => setIsMonitoringListModalOpen(true)}
                  className="text-[11px] font-bold flex items-center gap-1 shrink-0 px-2.5 py-1 rounded-lg text-[#00529C] hover:text-[#001E36] bg-slate-50 hover:bg-slate-100 border border-slate-200 shadow-2xs transition-colors cursor-pointer"
                  title="Buka rincian lengkap seluruh kategori pemantauan"
                >
                  <span>Lihat Semua ({activeMonitoring.length})</span>
                  <ChevronRight className="w-3.5 h-3.5 shrink-0" />
                </button>
              )}
            </div>

            {/* List Kartu Perlu Pemantauan (Compact, Top 3 Kategori) */}
            <div className="space-y-2">
              {top3ActiveMonitoring.length === 0 ? (
                <div className="py-6 px-3 text-center bg-slate-50/50 rounded-xl border border-dashed border-slate-200/80">
                  <ShieldCheck className="w-5 h-5 text-blue-500 mx-auto mb-1.5 shrink-0" />
                  <p className="text-xs text-slate-500 font-medium">
                    Tidak ada aktivitas yang memerlukan perhatian khusus.
                  </p>
                </div>
              ) : (
                top3ActiveMonitoring.map((item) => (
                  <MonitoringItemRow
                    key={item.id}
                    item={item}
                    onOpenDetail={() => setSelectedMonitoringItem(item)}
                  />
                ))
              )}
            </div>
          </div>

          {/* Widget 2: AI Operational Summary (Ringkasan AI — Compact Teaser Card) */}
          <div className="flex flex-col bg-[#FAF8FF] rounded-2xl sm:rounded-3xl p-3 sm:p-3.5 border border-[#DDD6FE] shadow-none">
            {/* A. Header Ringkas */}
            <div className="flex items-center justify-between pb-2 mb-2 border-b border-[#DDD6FE]/60 shrink-0">
              <div className="flex items-center gap-2 min-w-0">
                <div className="w-5 h-5 rounded-md bg-[#EDE9FE] text-[#7C3AED] flex items-center justify-center shrink-0 aspect-square">
                  <Sparkles className="w-3 h-3 shrink-0" />
                </div>
                <div className="flex items-center gap-1.5 min-w-0">
                  <h3 className="text-xs sm:text-[13px] font-extrabold text-[#001E36] tracking-tight truncate">
                    Ringkasan AI
                  </h3>
                  <span className="px-1.5 py-0.2 rounded text-[8.5px] font-bold bg-[#EDE9FE] text-[#7C3AED] border border-[#DDD6FE] whitespace-nowrap uppercase tracking-wider">
                    Preview AI
                  </span>
                </div>
              </div>

              {/* Waktu Pembaruan */}
              <div className="flex items-center gap-1 text-[10px] text-slate-400 font-medium whitespace-nowrap">
                <Clock className="w-2.5 h-2.5 text-slate-300 shrink-0" />
                <span>Diperbarui {aiData.lastUpdated}</span>
              </div>
            </div>

            {/* Content Body: Ringkas & Kompak */}
            <div className="space-y-2">
              {/* B. Ringkasan Operasional Singkat (Maksimal 2-3 kalimat / Line Clamp 2) */}
              <p className="text-[11px] text-slate-600 leading-relaxed line-clamp-2">
                {aiData.conditionOverview}
              </p>

              {/* C. Sorotan Utama (Maksimal 2 Sorotan Ringkas) */}
              <div className="grid grid-cols-2 gap-1.5">
                {aiData.keyInsights.slice(0, 2).map((insight) => (
                  <div
                    key={insight.id}
                    className="bg-white/80 border border-purple-100/90 rounded-lg px-2.5 py-1.5 flex flex-col justify-between min-w-0"
                  >
                    <span className="text-[9.5px] font-semibold text-slate-500 truncate">
                      {insight.title}
                    </span>
                    <span
                      className={`text-xs font-extrabold tabular-nums truncate mt-0.5 ${
                        (insight.nominal ?? 0) < 0 ? 'text-rose-600' : 'text-[#7C3AED]'
                      }`}
                    >
                      {insight.nominal !== undefined ? formatIDR(insight.nominal) : insight.description}
                    </span>
                  </div>
                ))}
              </div>

              {/* D. Rekomendasi Singkat (1 Rekomendasi Utama, Maks 1-2 Baris) */}
              <div className="flex items-start gap-1.5 bg-white/70 border border-purple-100/80 rounded-lg px-2.5 py-1.5 text-[10.5px] text-slate-700">
                <Lightbulb className="w-3.5 h-3.5 text-amber-500 shrink-0 mt-0.5" />
                <p className="line-clamp-2 leading-snug">
                  <span className="font-bold text-[#001E36]">Rekomendasi: </span>
                  {aiData.suggestedActions[0]?.text || 'Prioritaskan pemeriksaan selisih kas dan evaluasi kebutuhan tambahan modal.'}
                </p>
              </div>
            </div>

            {/* E. Aksi: Tautan Analisis Lengkap */}
            <div className="pt-2 mt-2 border-t border-[#DDD6FE]/60 flex items-center justify-between text-[11px] gap-2">
              <span className="text-[10px] text-slate-400 font-medium">
                {aiData.periodLabel}
              </span>

              <button
                type="button"
                onClick={() => setIsAiModalOpen(true)}
                className="text-[11px] font-bold text-[#7C3AED] hover:text-[#6D28D9] flex items-center gap-1 cursor-pointer transition-colors group"
              >
                <span>Lihat Analisis Lengkap</span>
                <ArrowRight className="w-3 h-3 group-hover:translate-x-0.5 transition-transform shrink-0" />
              </button>
            </div>
          </div>

        </div>

      </div>

      {/* ======================================================== */}
      {/* MODAL 1: DETAIL PERLU TINDAKAN (QUICK ACTION DETAIL)     */}
      {/* Dibuka saat Owner klik card atau tombol 'Periksa' di dashboard */}
      {/* ======================================================== */}
      {selectedActionItem && (
        <ActionDetailModal
          item={selectedActionItem}
          onClose={() => setSelectedActionItem(null)}
          onApprove={(note) => {
            onActionUpdate(selectedActionItem.id, 'approved', note);
            setSelectedActionItem(null);
          }}
          onReject={(note) => {
            onActionUpdate(selectedActionItem.id, 'rejected', note);
            setSelectedActionItem(null);
          }}
          onInvestigate={(note) => {
            onActionUpdate(selectedActionItem.id, 'investigated', note);
            setSelectedActionItem(null);
          }}
          onNavigate={(page, payload) => {
            setSelectedActionItem(null);
            onNavigate(page, payload);
          }}
        />
      )}

      {/* ======================================================== */}
      {/* MODAL 2: POPUP DAFTAR SEMUA PERLU TINDAKAN (ACTIONS LIST)*/}
      {/* Dibuka saat klik 'Lihat Semua' pada widget Perlu Tindakan */}
      {/* Membuka detail di modal yang sama tanpa modal bertumpuk    */}
      {/* ======================================================== */}
      {isActionsListModalOpen && (
        <ActionsListModal
          actionItems={sortedPendingActions}
          onClose={() => setIsActionsListModalOpen(false)}
          onActionUpdate={onActionUpdate}
          onNavigate={(page, payload) => {
            setIsActionsListModalOpen(false);
            onNavigate(page, payload);
          }}
        />
      )}

      {/* ======================================================== */}
      {/* MODAL 3: DETAIL SINGLE PEMANTAUAN (MONITORING DETAIL)    */}
      {/* Dibuka saat Owner klik baris pemantauan di dashboard      */}
      {/* ======================================================== */}
      {selectedMonitoringItem && (
        <MonitoringDetailModal
          item={selectedMonitoringItem}
          onClose={() => setSelectedMonitoringItem(null)}
          onNavigate={(page, payload) => {
            setSelectedMonitoringItem(null);
            onNavigate(page, payload);
          }}
        />
      )}

      {/* ======================================================== */}
      {/* MODAL 4: POPUP DAFTAR SEMUA PEMANTAUAN (MONITORING LIST) */}
      {/* Dibuka saat klik 'Lihat Semua' pada widget Perlu Pemantauan */}
      {/* Menampilkan 5 kategori pemantauan lengkap & deep link    */}
      {/* ======================================================== */}
      {isMonitoringListModalOpen && (
        <MonitoringListModal
          monitoringItems={activeMonitoring}
          onClose={() => setIsMonitoringListModalOpen(false)}
          onNavigate={(page, payload) => {
            setIsMonitoringListModalOpen(false);
            onNavigate(page, payload);
          }}
        />
      )}

      {/* ======================================================== */}
      {/* MODAL 5: ANALISIS OPERASIONAL AI LENGKAP                 */}
      {/* ======================================================== */}
      {isAiModalOpen && (
        <AiDetailModal
          aiData={aiData}
          onClose={() => setIsAiModalOpen(false)}
          onNavigate={(page) => {
            setIsAiModalOpen(false);
            onNavigate(page);
          }}
        />
      )}
    </section>
  );
};

// =====================================================================
// SUBKOMPONEN 1: ACTION ITEM CARD
// Format Tepat 3 Baris Sesuai Spesifikasi:
// Baris 1: Kategori aktivitas, Indikator urgensi otomatis, Waktu aktivitas
// Baris 2: Judul aktivitas, Nominal transaksi/permintaan
// Baris 3: Nama dan kode kasir, Tombol Periksa detail (membuka popup)
// =====================================================================

interface ActionItemCardProps {
  item: EnrichedOwnerActionItem;
  onOpenDetail: () => void;
}

const ActionItemCard: React.FC<ActionItemCardProps> = ({ item, onOpenDetail }) => {
  const urgencyConfig = {
    high: {
      label: 'Tinggi',
      badgeClass: 'bg-rose-50 text-rose-700 border-rose-200/60',
      borderClass: 'border-l-3 border-l-rose-500'
    },
    medium: {
      label: 'Sedang',
      badgeClass: 'bg-amber-50 text-amber-700 border-amber-200/60',
      borderClass: 'border-l-3 border-l-amber-500'
    },
    low: {
      label: 'Rutin',
      badgeClass: 'bg-slate-50 text-slate-600 border-slate-200/60',
      borderClass: 'border-l-3 border-l-slate-300'
    }
  }[item.severity];

  const typeConfig: Record<OwnerActionType, { label: string; icon: React.ElementType }> = {
    modal_request: { label: 'Modal Kasir', icon: Banknote },
    expense_request: { label: 'Pengeluaran', icon: Receipt },
    tx_correction: { label: 'Koreksi Tx', icon: FileEdit },
    tx_deletion: { label: 'Hapus Tx', icon: Trash2 },
    cash_variance: { label: 'Selisih Kas', icon: AlertTriangle }
  };

  const IconComp = typeConfig[item.type]?.icon || AlertCircle;
  const typeLabel = typeConfig[item.type]?.label || 'Tindakan';

  return (
    <div
      onClick={onOpenDetail}
      className={`group relative p-2.5 sm:p-3 rounded-xl border border-slate-200/80 hover:border-slate-300 bg-white hover:bg-slate-50/60 transition-all cursor-pointer flex flex-col justify-between gap-1.5 ${urgencyConfig.borderClass}`}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => { if (e.key === 'Enter') onOpenDetail(); }}
      title="Klik untuk membuka popup detail dan dasar urgensi aktivitas"
    >
      {/* Baris 1: Kategori Aktivitas, Indikator Urgensi Otomatis Sistem, Waktu Aktivitas */}
      <div className="flex items-center justify-between gap-2 text-[10px] sm:text-[11px]">
        <div className="flex items-center gap-1.5 min-w-0">
          <span className="font-semibold text-slate-700 bg-slate-100/90 px-1.5 py-0.5 rounded text-[10px] whitespace-nowrap flex items-center gap-1">
            <IconComp className="w-2.5 h-2.5 text-[#00529C] shrink-0" />
            <span>{typeLabel}</span>
          </span>
          <span className={`px-1.5 py-0.5 rounded text-[10px] font-bold border whitespace-nowrap ${urgencyConfig.badgeClass}`}>
            {urgencyConfig.label}
          </span>
        </div>

        <span className="text-slate-400 font-medium text-[10px] sm:text-[11px] whitespace-nowrap flex items-center gap-1 shrink-0">
          <Clock className="w-2.5 h-2.5 text-slate-300 shrink-0" />
          <span>{item.submittedAt}</span>
        </span>
      </div>

      {/* Baris 2: Judul Aktivitas & Nominal Transaksi / Permintaan */}
      <div className="flex items-baseline justify-between gap-2 min-w-0">
        <h4 className="text-xs sm:text-[13px] font-bold text-[#001E36] group-hover:text-[#00529C] transition-colors truncate">
          {item.title}
        </h4>

        {item.requestedAmount !== undefined && (
          <span className="text-xs sm:text-[13px] font-extrabold text-rose-600 tabular-nums whitespace-nowrap shrink-0">
            {formatIDR(item.requestedAmount)}
          </span>
        )}
        {item.variance !== undefined && (
          <span className="text-xs sm:text-[13px] font-extrabold text-rose-600 tabular-nums whitespace-nowrap shrink-0">
            {formatIDR(item.variance)}
          </span>
        )}
        {item.requestedAmount === undefined && item.variance === undefined && item.amount !== undefined && (
          <span className="text-xs sm:text-[13px] font-extrabold text-[#001E36] tabular-nums whitespace-nowrap shrink-0">
            {formatIDR(item.amount)}
          </span>
        )}
      </div>

      {/* Baris 3: Nama & Kode Kasir, Tombol Periksa (Membuka Popup Detail di atas Dashboard) */}
      <div className="flex items-center justify-between gap-2 pt-1 border-t border-slate-100/80 text-[11px]">
        <div className="flex items-center gap-1 text-slate-500 min-w-0">
          <span className="font-semibold text-slate-700 truncate">{item.cashierName}</span>
          <span className="text-[10px] font-mono text-slate-400">· {item.cashierCode}</span>
        </div>

        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onOpenDetail();
          }}
          className="inline-flex items-center gap-1 text-[11px] font-bold text-[#00529C] hover:text-[#001E36] bg-blue-50/80 hover:bg-blue-100/90 px-2.5 py-0.5 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          title="Buka popup detail aktivitas dan penjelasan urgensi"
        >
          <span>Periksa</span>
          <ChevronRight className="w-3 h-3 text-[#00529C] group-hover:translate-x-0.5 transition-transform shrink-0" />
        </button>
      </div>
    </div>
  );
};

// =====================================================================
// SUBKOMPONEN 2: MONITORING ITEM ROW (Kompak & Membuka Detail Popup)
// Termasuk Serah Terima Shift Normal (Requirement 7)
// =====================================================================

interface MonitoringItemRowProps {
  item: OwnerMonitoringItem;
  onOpenDetail: () => void;
}

const MonitoringItemRow: React.FC<MonitoringItemRowProps> = ({ item, onOpenDetail }) => {
  const typeConfig: Record<OwnerMonitoringType, { icon: React.ElementType; iconColor: string; bgColor: string }> = {
    special_fee_tx: { icon: Percent, iconColor: 'text-[#00529C]', bgColor: 'bg-blue-50' },
    shift_status: { icon: UserCheck, iconColor: 'text-amber-600', bgColor: 'bg-amber-50' },
    low_cash_drawer: { icon: Wallet, iconColor: 'text-orange-600', bgColor: 'bg-orange-50' },
    pending_tx: { icon: Hourglass, iconColor: 'text-amber-600', bgColor: 'bg-amber-50' },
    shift_handover: { icon: Clock, iconColor: 'text-[#00529C]', bgColor: 'bg-blue-50' }
  };

  const conf = typeConfig[item.type] || { icon: Eye, iconColor: 'text-slate-600', bgColor: 'bg-slate-100' };
  const IconComp = conf.icon;

  // Ringkasan 1 baris yang informatif dan ringkas
  const getSummary = () => {
    if (item.type === 'special_fee_tx') {
      return '3 Transaksi tarif khusus · Selisih Rp 7.500';
    }
    if (item.type === 'shift_status' && item.shiftInfo) {
      return `Kasir ${item.shiftInfo.cashierName} · ${item.shiftInfo.custodyStatus}`;
    }
    if (item.type === 'shift_handover') {
      return 'Kasir Rian → Ahmad Zaki · Menunggu Konfirmasi Kasir Baru';
    }
    if (item.type === 'low_cash_drawer') {
      return `Sisa kas fisik mendekati batas min ${formatIDR(item.thresholdMin || 2000000)}`;
    }
    if (item.type === 'pending_tx' && item.pendingTxInfo) {
      return `${item.pendingTxInfo.serviceName} · Menunggu ${item.pendingTxInfo.waitingMinutes} menit`;
    }
    return item.description;
  };

  return (
    <div
      onClick={onOpenDetail}
      className="group p-2 sm:p-2.5 rounded-xl border border-slate-200/80 hover:border-slate-300 bg-white hover:bg-slate-50/50 transition-all cursor-pointer flex items-center justify-between gap-2.5"
      role="button"
      tabIndex={0}
      onKeyDown={(e) => { if (e.key === 'Enter') onOpenDetail(); }}
      title="Klik untuk melihat rincian pemantauan"
    >
      <div className="flex items-center gap-2.5 min-w-0">
        <div className={`w-7 h-7 rounded-lg ${conf.bgColor} ${conf.iconColor} flex items-center justify-center shrink-0 aspect-square`}>
          <IconComp className="w-3.5 h-3.5 shrink-0" />
        </div>
        <div className="min-w-0">
          <h5 className="text-xs sm:text-[13px] font-bold text-[#001E36] group-hover:text-[#00529C] transition-colors truncate">
            {item.title}
          </h5>
          <p className="text-[10px] sm:text-[11px] text-slate-500 truncate mt-0.5">
            {getSummary()}
          </p>
        </div>
      </div>

      <div className="flex items-center gap-2 shrink-0">
        {item.amount !== undefined && (
          <span className="text-[11px] sm:text-xs font-extrabold text-[#001E36] tabular-nums whitespace-nowrap">
            {formatIDR(item.amount)}
          </span>
        )}
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onOpenDetail();
          }}
          className="p-1 rounded-md text-slate-400 hover:text-[#00529C] hover:bg-slate-100 transition-colors cursor-pointer"
          title="Pratinjau Rincian Singkat"
        >
          <Info className="w-3.5 h-3.5 shrink-0" />
        </button>
        <ChevronRight className="w-3.5 h-3.5 text-slate-400 group-hover:text-[#00529C] group-hover:translate-x-0.5 transition-all shrink-0" />
      </div>
    </div>
  );
};

// =====================================================================
// SUBKOMPONEN 3: ACTION DETAIL CONTENT
// Menampilkan Alasan Urgensi Otomatis Sistem & Kondisi Data (Requirement 5)
// =====================================================================

interface ActionDetailContentProps {
  item: EnrichedOwnerActionItem;
  onClose: () => void;
  onBackToList?: () => void;
  onApprove: (note: string) => void;
  onReject: (note: string) => void;
  onInvestigate: (note: string) => void;
  onNavigate: (page: string, payload?: Record<string, string | number | boolean>) => void;
}

const ActionDetailContent: React.FC<ActionDetailContentProps> = ({
  item,
  onClose,
  onBackToList,
  onApprove,
  onReject,
  onInvestigate,
  onNavigate
}) => {
  const [note, setNote] = useState('');
  const [isConfirmingReject, setIsConfirmingReject] = useState(false);

  // Ambil evaluasi urgensi sistem
  const evaluation = item.evaluation || evaluateActionPriority(item);

  const urgencyConfig = {
    high: {
      label: 'Tinggi',
      badgeClass: 'bg-rose-100 text-rose-800 border-rose-300',
      bannerBg: 'bg-rose-50/80 border-rose-200'
    },
    medium: {
      label: 'Sedang',
      badgeClass: 'bg-amber-100 text-amber-800 border-amber-300',
      bannerBg: 'bg-amber-50/80 border-amber-200'
    },
    low: {
      label: 'Rutin',
      badgeClass: 'bg-slate-200 text-slate-700 border-slate-300',
      bannerBg: 'bg-slate-50 border-slate-200'
    }
  }[evaluation.severity];

  const isDecisionType = 
    item.type === 'modal_request' || 
    item.type === 'expense_request' || 
    item.type === 'tx_correction' || 
    item.type === 'tx_deletion';

  return (
    <div className="flex flex-col h-full max-h-[92vh]">
      {/* Header Modal */}
      <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between shrink-0 bg-slate-50/70">
        <div className="flex items-center gap-2.5 min-w-0">
          {onBackToList ? (
            <button
              type="button"
              onClick={onBackToList}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white border border-slate-200 text-xs font-bold text-[#00529C] hover:bg-slate-100 hover:text-[#001E36] transition-colors cursor-pointer mr-1"
              title="Kembali ke daftar seluruh aktivitas"
            >
              <ArrowLeft className="w-3.5 h-3.5 shrink-0" />
              <span>Daftar</span>
            </button>
          ) : (
            <div className="w-8 h-8 rounded-xl bg-[#001E36] text-white flex items-center justify-center shrink-0 aspect-square shadow-2xs">
              <ShieldAlert className="w-4 h-4 shrink-0" />
            </div>
          )}

          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="text-[11px] font-bold uppercase tracking-wider text-[#00529C]">
                Pusat Keputusan Owner
              </span>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800 whitespace-nowrap">
                Menunggu Tindakan
              </span>
            </div>
            <h3 className="text-base font-extrabold text-[#001E36] truncate">
              {item.title}
            </h3>
          </div>
        </div>

        <button
          type="button"
          onClick={onClose}
          className="w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-500 flex items-center justify-center transition-colors shrink-0 aspect-square cursor-pointer"
        >
          <X className="w-4 h-4 shrink-0" />
        </button>
      </div>

      {/* Body Modal (Scrollable) */}
      <div className="p-5 overflow-y-auto space-y-4 text-xs sm:text-sm flex-1">
        
        {/* ============================================================== */}
        {/* FITUR UTAMA BARU: DASAR PENENTUAN URGENSI SISTEM (REQUIREMENT 5) */}
        {/* Menjelaskan alasan otomatis, kondisi data, dan selisih finansial */}
        {/* ============================================================== */}
        <div className={`p-4 rounded-2xl border ${urgencyConfig.bannerBg} space-y-2.5`}>
          <div className="flex items-center justify-between pb-2 border-b border-inherit/60">
            <div className="flex items-center gap-1.5">
              <Sparkles className="w-4 h-4 text-[#00529C] shrink-0" />
              <span className="text-xs font-extrabold text-[#001E36] tracking-tight">
                Dasar Penentuan Urgensi Otomatis (Sistem)
              </span>
            </div>
            <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold border ${urgencyConfig.badgeClass}`}>
              Tingkat Prioritas: {urgencyConfig.label}
            </span>
          </div>

          <div className="space-y-1">
            <span className="text-[10px] font-bold uppercase text-slate-500 tracking-wider block">
              Kondisi yang Diperiksa Sistem:
            </span>
            <p className="text-xs font-semibold text-[#001E36]">
              {evaluation.conditionSummary}
            </p>
          </div>

          <div className="space-y-1 pt-1">
            <span className="text-[10px] font-bold uppercase text-slate-500 tracking-wider block">
              Alasan Penetapan Urgensi untuk Owner:
            </span>
            <p className="text-xs text-slate-700 leading-relaxed bg-white/80 p-2.5 rounded-xl border border-slate-200/80">
              {evaluation.urgencyReason}
            </p>
          </div>

          {/* Rincian Tambahan Jika Terkait Kondisi Saldo Kas Laci */}
          {evaluation.factors?.currentCash !== undefined && evaluation.factors?.thresholdMin !== undefined && (
            <div className="grid grid-cols-3 gap-2 pt-2 border-t border-inherit/60 text-center">
              <div className="bg-white p-2 rounded-xl border border-slate-200">
                <span className="text-[9.5px] font-bold text-slate-400 uppercase block">Saldo Laci Kasir</span>
                <span className="text-xs sm:text-sm font-extrabold text-slate-800 tabular-nums">
                  {formatIDR(evaluation.factors.currentCash)}
                </span>
              </div>
              <div className="bg-white p-2 rounded-xl border border-slate-200">
                <span className="text-[9.5px] font-bold text-slate-400 uppercase block">Batas Minimum Outlet</span>
                <span className="text-xs sm:text-sm font-extrabold text-[#00529C] tabular-nums">
                  {formatIDR(evaluation.factors.thresholdMin)}
                </span>
              </div>
              <div className="bg-rose-100 p-2 rounded-xl border border-rose-300">
                <span className="text-[9.5px] font-bold text-rose-800 uppercase block">Defisit ke Batas Min</span>
                <span className="text-xs sm:text-sm font-extrabold text-rose-700 tabular-nums">
                  {formatIDR(evaluation.factors.cashDeficit ?? 0)}
                </span>
              </div>
            </div>
          )}

          {/* Rincian Tambahan Jika Terkait Selisih Kas Tutup Shift */}
          {evaluation.factors?.varianceAmount !== undefined && (
            <div className="flex items-center justify-between text-xs pt-1 border-t border-inherit/60 text-slate-700">
              <span className="font-medium">Selisih Kas yang Diselidiki:</span>
              <span className="font-extrabold text-rose-600 tabular-nums">
                {formatIDR(evaluation.factors.varianceAmount)}
              </span>
            </div>
          )}

          {/* Rincian Tambahan Jika Terkait Koreksi Finansial Transaksi */}
          {evaluation.factors?.correctionDelta !== undefined && (
            <div className="flex items-center justify-between text-xs pt-1 border-t border-inherit/60 text-slate-700">
              <span className="font-medium">Selisih Koreksi Transaksi:</span>
              <span className="font-extrabold text-[#00529C] tabular-nums">
                {formatIDR(evaluation.factors.correctionDelta)}
              </span>
            </div>
          )}
        </div>

        {/* Box 1: Informasi Kasir & Outlet */}
        <div className="bg-slate-50 rounded-2xl p-3.5 border border-slate-200/70 grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div>
            <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">Kasir Terkait</span>
            <span className="font-extrabold text-[#001E36]">{item.cashierName}</span>
            <span className="text-[10px] text-slate-500 font-mono block">({item.cashierCode})</span>
          </div>
          <div>
            <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">Outlet</span>
            <span className="font-extrabold text-[#001E36]">{item.outletName}</span>
          </div>
          <div>
            <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">Waktu Pengajuan</span>
            <span className="font-extrabold text-[#001E36]">{item.submittedAt}</span>
          </div>
          <div>
            <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">Tingkat Urgensi</span>
            <span className={`font-bold inline-block px-2 py-0.5 rounded text-[10px] mt-0.5 border ${urgencyConfig.badgeClass}`}>
              {urgencyConfig.label.toUpperCase()}
            </span>
          </div>
        </div>

        {/* Box 2: Rincian Kasus Spesifik */}
        {item.type === 'modal_request' && (
          <div className="space-y-3">
            <div className="p-4 rounded-2xl bg-gradient-to-br from-rose-50 to-orange-50 border border-rose-200/80">
              <span className="text-xs font-bold text-rose-800 block">Nominal Tambahan Modal yang Diajukan</span>
              <div className="text-2xl sm:text-3xl font-extrabold text-rose-600 tabular-nums mt-1">
                {formatIDR(item.requestedAmount || 0)}
              </div>
              <div className="mt-2.5 pt-2.5 border-t border-rose-200/60 flex items-center justify-between text-xs text-rose-900">
                <span>Sisa Saldo Kas Laci Kasir Saat Ini:</span>
                <span className="font-extrabold tabular-nums">{formatIDR(item.systemCash || 850000)}</span>
              </div>
            </div>

            <div className="bg-white p-3.5 rounded-2xl border border-slate-200 space-y-2">
              <h5 className="font-bold text-[#001E36] flex items-center gap-1.5">
                <Banknote className="w-4 h-4 text-[#00529C] shrink-0" />
                <span>Alasan Kasir & Analisis Kebutuhan</span>
              </h5>
              <p className="text-xs text-slate-700 bg-slate-50 p-2.5 rounded-xl border border-slate-100">
                "{item.reason}"
              </p>
              <div className="text-[11px] text-slate-500 space-y-1 pt-1">
                <p>• Rekomendasi Sumber Dana: <strong>BritAma Bisnis Operasional</strong> (Kas Digital)</p>
                <p>• Setelah disetujui, kas laci kasir akan bertambah dan dicatat pada mutasi kas masuk modal.</p>
              </div>
            </div>
          </div>
        )}

        {item.type === 'expense_request' && (
          <div className="space-y-3">
            <div className="p-4 rounded-2xl bg-orange-50/70 border border-orange-200">
              <span className="text-xs font-bold text-orange-800 block">Nominal Pengeluaran Kas Laci</span>
              <div className="text-2xl sm:text-3xl font-extrabold text-orange-600 tabular-nums mt-1">
                {formatIDR(item.requestedAmount || 0)}
              </div>
              <div className="mt-2 text-xs text-orange-900">
                Kategori Biaya: <strong>{item.expenseCategory || 'Operasional Toko'}</strong>
              </div>
            </div>

            <div className="bg-white p-3.5 rounded-2xl border border-slate-200 space-y-2">
              <h5 className="font-bold text-[#001E36] flex items-center gap-1.5">
                <Receipt className="w-4 h-4 text-[#00529C] shrink-0" />
                <span>Keterangan Pembelian</span>
              </h5>
              <p className="text-xs text-slate-700 bg-slate-50 p-2.5 rounded-xl border border-slate-100">
                "{item.reason}"
              </p>
              <p className="text-[11px] text-slate-500">
                Uang tunai akan dikeluarkan langsung dari laci kasir dan mengurangi saldo kas fisik yang dipertanggungjawabkan saat rekonsiliasi.
              </p>
            </div>
          </div>
        )}

        {item.type === 'tx_correction' && (
          <div className="space-y-3">
            <div className="bg-amber-50/60 p-4 rounded-2xl border border-amber-200">
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-bold text-amber-900">Transaksi Terkait: {item.originalTxRef}</span>
                <span className="text-xs font-semibold text-slate-600">{item.serviceName}</span>
              </div>
              
              <div className="grid grid-cols-2 gap-3 pt-2 border-t border-amber-200/80">
                <div className="bg-white p-2.5 rounded-xl border border-amber-200">
                  <span className="text-[10px] text-slate-500 block uppercase font-bold">Tercatat di Sistem</span>
                  <span className="text-sm sm:text-base font-extrabold text-slate-800 tabular-nums line-through">
                    {formatIDR(item.amount || 0)}
                  </span>
                </div>
                <div className="bg-emerald-50 p-2.5 rounded-xl border border-emerald-200">
                  <span className="text-[10px] text-emerald-700 block uppercase font-bold">Koreksi Diajukan</span>
                  <span className="text-sm sm:text-base font-extrabold text-emerald-700 tabular-nums">
                    {formatIDR(item.requestedAmount || 0)}
                  </span>
                </div>
              </div>
            </div>

            <div className="bg-white p-3.5 rounded-2xl border border-slate-200 space-y-2">
              <h5 className="font-bold text-[#001E36] flex items-center gap-1.5">
                <FileEdit className="w-4 h-4 text-[#00529C] shrink-0" />
                <span>Alasan Kesalahan Input & Usulan Koreksi</span>
              </h5>
              <p className="text-xs text-slate-700 bg-slate-50 p-2.5 rounded-xl border border-slate-100">
                "{item.reason}"
              </p>
              <div className="text-[11px] text-slate-500 space-y-1">
                <p>• Nama Nasabah: <strong>{item.customerName || 'Pelanggan Tunai'}</strong></p>
                <p>• {item.proposedCorrection}</p>
              </div>
            </div>
          </div>
        )}

        {item.type === 'tx_deletion' && (
          <div className="space-y-3">
            <div className="bg-red-50/70 p-4 rounded-2xl border border-red-200">
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-bold text-red-900">ID: {item.originalTxRef}</span>
                <span className="text-xs font-bold text-red-700">{item.serviceName}</span>
              </div>
              <div className="text-2xl font-extrabold text-red-700 tabular-nums">
                {formatIDR(item.amount || 0)}
              </div>
              <p className="text-xs text-red-800 mt-2">
                Status: Permintaan penghapusan catatan transaksi ganda akibat kegagalan host.
              </p>
            </div>

            <div className="bg-white p-3.5 rounded-2xl border border-slate-200 space-y-2">
              <h5 className="font-bold text-[#001E36] flex items-center gap-1.5">
                <Trash2 className="w-4 h-4 text-red-600 shrink-0" />
                <span>Alasan Kasir</span>
              </h5>
              <p className="text-xs text-slate-700 bg-slate-50 p-2.5 rounded-xl border border-slate-100">
                "{item.reason}"
              </p>
              <p className="text-[11px] text-slate-500">
                Menyetujui akan menghapus entri transaksi ini dari laporan kasir dan mengembalikan saldo sistem.
              </p>
            </div>
          </div>
        )}

        {item.type === 'cash_variance' && (
          <div className="space-y-3">
            <div className="p-4 rounded-2xl bg-rose-50/60 border border-rose-200">
              <div className="text-xs font-bold text-rose-900 mb-2">
                Perbandingan Rekonsiliasi Tutup Shift: {item.shiftName}
              </div>

              <div className="grid grid-cols-3 gap-2.5 text-center">
                <div className="bg-white p-2 rounded-xl border border-slate-200">
                  <span className="text-[10px] text-slate-500 uppercase font-bold block">Saldo Sistem POS</span>
                  <span className="text-xs sm:text-sm font-extrabold text-slate-800 tabular-nums">
                    {formatIDR(item.systemCash || 0)}
                  </span>
                </div>
                <div className="bg-white p-2 rounded-xl border border-slate-200">
                  <span className="text-[10px] text-slate-500 uppercase font-bold block">Fisik di Laci</span>
                  <span className="text-xs sm:text-sm font-extrabold text-slate-800 tabular-nums">
                    {formatIDR(item.actualCash || 0)}
                  </span>
                </div>
                <div className="bg-rose-100 p-2 rounded-xl border border-rose-300">
                  <span className="text-[10px] text-rose-800 uppercase font-bold block">Selisih Kas</span>
                  <span className="text-xs sm:text-sm font-extrabold text-rose-700 tabular-nums">
                    {formatIDR(item.variance || 0)}
                  </span>
                </div>
              </div>
            </div>

            <div className="bg-white p-3.5 rounded-2xl border border-slate-200 space-y-2">
              <h5 className="font-bold text-[#001E36] flex items-center gap-1.5">
                <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
                <span>Keterangan Investigasi Kas</span>
              </h5>
              <p className="text-xs text-slate-700 bg-slate-50 p-2.5 rounded-xl border border-slate-100">
                "{item.reason}"
              </p>
              <p className="text-[11px] text-slate-500">
                Untuk selisih kas, Owner melakukan pemeriksaan detail pada rekonsiliasi kas dan riwayat transaksi kasir yang bersangkutan.
              </p>
            </div>
          </div>
        )}

        {/* Form Catatan / Instruksi Owner */}
        <div className="pt-2">
          <label className="text-xs font-bold text-[#001E36] mb-1.5 block">
            Catatan / Instruksi Owner (Opsional)
          </label>
          <textarea
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Tambahkan catatan tindak lanjut atau alasan keputusan..."
            rows={2}
            className="w-full text-xs p-3 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-[#00529C]/30 focus:border-[#00529C] transition-all resize-none"
          />
        </div>

        {/* Konfirmasi Penolakan jika dipilih */}
        {isConfirmingReject && (
          <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl text-xs text-rose-800 flex items-center justify-between gap-3">
            <span>Yakin ingin menolak permintaan ini? Kasir akan menerima pemberitahuan.</span>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setIsConfirmingReject(false)}
                className="px-2.5 py-1 text-slate-600 font-bold hover:underline"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={() => onReject(note)}
                className="px-3 py-1 bg-rose-600 text-white font-bold rounded-lg shadow-2xs hover:bg-rose-700"
              >
                Ya, Tolak
              </button>
            </div>
          </div>
        )}

      </div>

      {/* Modal Footer: Navigasi Halaman Sumber & Tombol Aksi */}
      <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-100 flex items-center justify-between gap-3 shrink-0 flex-wrap">
        {/* Tombol Navigasi Menuju Halaman Sumber Terkait */}
        <button
          type="button"
          onClick={() => onNavigate(item.targetNavigation || 'reports', item.contextPayload)}
          className="inline-flex items-center gap-1.5 text-xs font-bold text-[#00529C] hover:text-[#001E36] bg-blue-50/80 hover:bg-blue-100/80 border border-blue-200/70 px-3 py-2 rounded-xl transition-colors cursor-pointer"
          title={`Buka langsung di ${item.targetNavigation === 'transactions' ? 'Transaksi' : item.targetNavigation === 'cashiers' ? 'Manajemen Kasir' : 'Laporan Kas'}`}
        >
          <ExternalLink className="w-3.5 h-3.5 shrink-0" />
          <span>{getSourceNavigationLabel(item.targetNavigation)}</span>
        </button>

        {/* Tombol Keputusan / Tindakan */}
        <div className="flex items-center gap-2.5 ml-auto">
          {isDecisionType ? (
            <>
              <button
                type="button"
                onClick={() => setIsConfirmingReject(true)}
                disabled={isConfirmingReject}
                className="px-4 py-2 rounded-xl border border-rose-300 text-rose-700 hover:bg-rose-50 font-bold text-xs transition-colors cursor-pointer"
              >
                Tolak
              </button>

              <button
                type="button"
                onClick={() => onApprove(note)}
                className="px-5 py-2 rounded-xl bg-[#001E36] hover:bg-[#002b4d] text-white font-bold text-xs shadow-md transition-all flex items-center gap-1.5 cursor-pointer"
              >
                <Check className="w-4 h-4 shrink-0 text-emerald-400" />
                <span>Setujui Permintaan</span>
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={() => onInvestigate(note)}
                className="px-4 py-2 rounded-xl border border-slate-300 text-slate-700 hover:bg-slate-100 font-bold text-xs transition-colors cursor-pointer"
              >
                Tandai Telah Diperiksa
              </button>

              <button
                type="button"
                onClick={() => onNavigate(item.targetNavigation || 'reports', item.contextPayload)}
                className="px-5 py-2 rounded-xl bg-[#00529C] hover:bg-[#00417d] text-white font-bold text-xs shadow-md transition-all flex items-center gap-1.5 cursor-pointer"
              >
                <Eye className="w-4 h-4 shrink-0" />
                <span>{getSourceNavigationLabel(item.targetNavigation)}</span>
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
};

// =====================================================================
// SUBKOMPONEN 4: ACTION DETAIL MODAL (Saat Klik Card / Periksa di Dashboard)
// =====================================================================

interface ActionDetailModalProps {
  item: EnrichedOwnerActionItem;
  onClose: () => void;
  onApprove: (note: string) => void;
  onReject: (note: string) => void;
  onInvestigate: (note: string) => void;
  onNavigate: (page: string, payload?: Record<string, string | number | boolean>) => void;
}

const ActionDetailModal: React.FC<ActionDetailModalProps> = ({
  item,
  onClose,
  onApprove,
  onReject,
  onInvestigate,
  onNavigate
}) => {
  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 animate-in fade-in duration-200">
      <div 
        className="bg-white rounded-3xl max-w-xl w-full max-h-[92vh] flex flex-col shadow-2xl border border-slate-200 overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <ActionDetailContent
          item={item}
          onClose={onClose}
          onApprove={onApprove}
          onReject={onReject}
          onInvestigate={onInvestigate}
          onNavigate={onNavigate}
        />
      </div>
    </div>
  );
};

// =====================================================================
// SUBKOMPONEN 5: ACTIONS LIST MODAL (Popup 'Lihat Semua' Perlu Tindakan)
// Menampilkan seluruh aktivitas pending, filter kategori & urgensi,
// dan transisi detail di dalam modal yang sama (tanpa modal bertumpuk!)
// =====================================================================

interface ActionsListModalProps {
  actionItems: EnrichedOwnerActionItem[];
  onClose: () => void;
  onActionUpdate: (id: string, status: OwnerActionStatus, note?: string) => void;
  onNavigate: (page: string, payload?: Record<string, string | number | boolean>) => void;
}

const ActionsListModal: React.FC<ActionsListModalProps> = ({
  actionItems,
  onClose,
  onActionUpdate,
  onNavigate
}) => {
  const [selectedDetailItem, setSelectedDetailItem] = useState<EnrichedOwnerActionItem | null>(null);
  const [categoryFilter, setCategoryFilter] = useState<'all' | OwnerActionType>('all');
  const [urgencyFilter, setUrgencyFilter] = useState<'all' | 'high' | 'medium' | 'low'>('all');

  // Filtered action items
  const filteredActions = useMemo(() => {
    return actionItems.filter(item => {
      if (categoryFilter !== 'all' && item.type !== categoryFilter) return false;
      if (urgencyFilter !== 'all' && item.severity !== urgencyFilter) return false;
      return true;
    });
  }, [actionItems, categoryFilter, urgencyFilter]);

  // Kategori counts
  const categoryCounts = useMemo(() => {
    const counts: Record<string, number> = { all: actionItems.length };
    actionItems.forEach(item => {
      counts[item.type] = (counts[item.type] || 0) + 1;
    });
    return counts;
  }, [actionItems]);

  const typeConfig: Record<OwnerActionType, { label: string; icon: React.ElementType }> = {
    modal_request: { label: 'Modal Kasir', icon: Banknote },
    expense_request: { label: 'Pengeluaran', icon: Receipt },
    tx_correction: { label: 'Koreksi Tx', icon: FileEdit },
    tx_deletion: { label: 'Hapus Tx', icon: Trash2 },
    cash_variance: { label: 'Selisih Kas', icon: AlertTriangle }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 animate-in fade-in duration-200">
      <div 
        className="bg-white rounded-3xl max-w-2xl w-full max-h-[92vh] flex flex-col shadow-2xl border border-slate-200 overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {selectedDetailItem ? (
          // Transisi tampilan ke detail di dalam modal yang sama (tanpa modal bertumpuk!)
          <ActionDetailContent
            item={selectedDetailItem}
            onClose={onClose}
            onBackToList={() => setSelectedDetailItem(null)}
            onApprove={(note) => {
              onActionUpdate(selectedDetailItem.id, 'approved', note);
              setSelectedDetailItem(null);
            }}
            onReject={(note) => {
              onActionUpdate(selectedDetailItem.id, 'rejected', note);
              setSelectedDetailItem(null);
            }}
            onInvestigate={(note) => {
              onActionUpdate(selectedDetailItem.id, 'investigated', note);
              setSelectedDetailItem(null);
            }}
            onNavigate={(page, payload) => {
              onClose();
              onNavigate(page, payload);
            }}
          />
        ) : (
          // Tampilan daftar seluruh aktivitas pending
          <div className="flex flex-col h-full max-h-[92vh]">
            {/* Header Modal */}
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between shrink-0 bg-[#FFF5F5]/60">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-8 h-8 rounded-xl bg-rose-600 text-white flex items-center justify-center shrink-0 aspect-square shadow-2xs">
                  <ShieldAlert className="w-4 h-4 shrink-0" />
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-rose-700">
                      Pusat Tindakan Operasional
                    </span>
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-100 text-rose-700 border border-rose-200 whitespace-nowrap">
                      {actionItems.length} Perlu Ditangani
                    </span>
                  </div>
                  <h3 className="text-base font-extrabold text-[#001E36] truncate">
                    Seluruh Aktivitas Menunggu Tindakan Owner
                  </h3>
                </div>
              </div>

              <button
                type="button"
                onClick={onClose}
                className="w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-500 flex items-center justify-center transition-colors shrink-0 aspect-square cursor-pointer"
              >
                <X className="w-4 h-4 shrink-0" />
              </button>
            </div>

            {/* Sub-header Filter Kategori & Urgensi */}
            <div className="px-5 py-3 border-b border-slate-100 bg-slate-50/50 space-y-2 shrink-0">
              {/* Filter Kategori */}
              <div className="flex items-center gap-1.5 overflow-x-auto pb-1 text-xs no-scrollbar">
                <span className="text-[10px] font-bold uppercase text-slate-400 mr-1 flex items-center gap-1 shrink-0">
                  <Filter className="w-3 h-3" />
                  Kategori:
                </span>
                <button
                  type="button"
                  onClick={() => setCategoryFilter('all')}
                  className={`px-2.5 py-1 rounded-lg font-bold text-[11px] transition-colors whitespace-nowrap cursor-pointer ${
                    categoryFilter === 'all'
                      ? 'bg-[#001E36] text-white shadow-2xs'
                      : 'bg-white text-slate-600 hover:bg-slate-200/70 border border-slate-200'
                  }`}
                >
                  Semua ({categoryCounts.all})
                </button>
                {(['modal_request', 'expense_request', 'tx_correction', 'tx_deletion', 'cash_variance'] as OwnerActionType[]).map((cat) => {
                  const conf = typeConfig[cat];
                  const count = categoryCounts[cat] || 0;
                  if (count === 0) return null;
                  return (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setCategoryFilter(cat)}
                      className={`px-2.5 py-1 rounded-lg font-bold text-[11px] transition-colors whitespace-nowrap cursor-pointer ${
                        categoryFilter === cat
                          ? 'bg-[#00529C] text-white shadow-2xs'
                          : 'bg-white text-slate-600 hover:bg-slate-200/70 border border-slate-200'
                      }`}
                    >
                      {conf.label} ({count})
                    </button>
                  );
                })}
              </div>

              {/* Filter Urgensi */}
              <div className="flex items-center gap-1.5 text-xs">
                <span className="text-[10px] font-bold uppercase text-slate-400 mr-1 shrink-0">
                  Urgensi:
                </span>
                {[
                  { id: 'all', label: 'Semua' },
                  { id: 'high', label: 'Tinggi', color: 'text-rose-700' },
                  { id: 'medium', label: 'Sedang', color: 'text-amber-700' },
                  { id: 'low', label: 'Rutin', color: 'text-slate-700' }
                ].map((urg) => (
                  <button
                    key={urg.id}
                    type="button"
                    onClick={() => setUrgencyFilter(urg.id as any)}
                    className={`px-2 py-0.5 rounded-md font-semibold text-[10px] transition-colors cursor-pointer ${
                      urgencyFilter === urg.id
                        ? 'bg-slate-800 text-white'
                        : 'bg-white/80 text-slate-600 hover:bg-slate-200/70 border border-slate-200'
                    }`}
                  >
                    {urg.label}
                  </button>
                ))}
              </div>
            </div>

            {/* List Daftar Aktivitas (Scrollable) */}
            <div className="p-4 sm:p-5 overflow-y-auto space-y-2.5 flex-1 max-h-[60vh]">
              {filteredActions.length === 0 ? (
                <div className="py-12 px-4 text-center bg-slate-50 rounded-2xl border border-dashed border-slate-200">
                  <CheckCircle2 className="w-8 h-8 text-emerald-500 mx-auto mb-2 shrink-0" />
                  <p className="text-xs sm:text-sm font-bold text-slate-700">
                    Tidak ada aktivitas yang sesuai dengan filter
                  </p>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    Ubah filter kategori atau tingkat urgensi di atas.
                  </p>
                </div>
              ) : (
                filteredActions.map((item) => {
                  const urgencyConfig = {
                    high: { label: 'Tinggi', badge: 'bg-rose-50 text-rose-700 border-rose-200', border: 'border-l-rose-500' },
                    medium: { label: 'Sedang', badge: 'bg-amber-50 text-amber-700 border-amber-200', border: 'border-l-amber-500' },
                    low: { label: 'Rutin', badge: 'bg-slate-50 text-slate-600 border-slate-200', border: 'border-l-slate-300' }
                  }[item.severity];

                  const conf = typeConfig[item.type] || { label: 'Tindakan', icon: AlertCircle };
                  const IconComp = conf.icon;

                  return (
                    <div
                      key={item.id}
                      onClick={() => setSelectedDetailItem(item)}
                      className={`group p-3 rounded-xl border border-slate-200 hover:border-slate-300 bg-white hover:bg-slate-50/70 transition-all cursor-pointer flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 border-l-4 ${urgencyConfig.border}`}
                    >
                      <div className="space-y-1 min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="font-semibold text-slate-700 bg-slate-100 px-1.5 py-0.5 rounded text-[10px] flex items-center gap-1">
                            <IconComp className="w-2.5 h-2.5 text-[#00529C] shrink-0" />
                            <span>{conf.label}</span>
                          </span>
                          <span className={`px-1.5 py-0.5 rounded text-[10px] font-bold border ${urgencyConfig.badge}`}>
                            {urgencyConfig.label}
                          </span>
                          <span className="text-[10px] text-slate-400 font-medium flex items-center gap-1">
                            <Clock className="w-2.5 h-2.5" />
                            {item.submittedAt}
                          </span>
                        </div>
                        <h4 className="text-xs sm:text-sm font-bold text-[#001E36] group-hover:text-[#00529C] transition-colors truncate">
                          {item.title}
                        </h4>
                        <div className="text-[11px] text-slate-500 flex items-center gap-2">
                          <span>Kasir: <strong className="text-slate-700">{item.cashierName}</strong> ({item.cashierCode})</span>
                          <span>•</span>
                          <span>Outlet: {item.outletName}</span>
                        </div>
                      </div>

                      <div className="flex sm:flex-col items-center sm:items-end justify-between sm:justify-center gap-1.5 shrink-0 pt-1.5 sm:pt-0 border-t sm:border-t-0 border-slate-100">
                        {item.requestedAmount !== undefined && (
                          <span className="text-xs sm:text-sm font-extrabold text-rose-600 tabular-nums">
                            {formatIDR(item.requestedAmount)}
                          </span>
                        )}
                        {item.variance !== undefined && (
                          <span className="text-xs sm:text-sm font-extrabold text-rose-600 tabular-nums">
                            {formatIDR(item.variance)}
                          </span>
                        )}
                        {item.requestedAmount === undefined && item.variance === undefined && item.amount !== undefined && (
                          <span className="text-xs sm:text-sm font-extrabold text-[#001E36] tabular-nums">
                            {formatIDR(item.amount)}
                          </span>
                        )}

                        <span className="inline-flex items-center gap-1 text-[11px] font-bold text-[#00529C] group-hover:underline">
                          <span>Periksa Detail</span>
                          <ChevronRight className="w-3 h-3 group-hover:translate-x-0.5 transition-transform" />
                        </span>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {/* Footer Modal */}
            <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500 shrink-0">
              <span className="hidden sm:inline text-[11px]">
                Urutan berdasarkan tingkat urgensi otomatis (Tinggi → Sedang → Rutin) dan waktu antrean menunggu.
              </span>
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-xl bg-white border border-slate-200 text-[#001E36] hover:bg-slate-100 font-bold text-xs transition-colors cursor-pointer ml-auto"
              >
                Tutup
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

// =====================================================================
// SUBKOMPONEN 6: MONITORING DETAIL MODAL (Saat Klik Baris di Dashboard)
// Termasuk Serah Terima Shift Normal (Requirement 7)
// =====================================================================

interface MonitoringDetailModalProps {
  item: OwnerMonitoringItem;
  onClose: () => void;
  onNavigate: (page: string, payload?: Record<string, string | number | boolean>) => void;
}

const MonitoringDetailModal: React.FC<MonitoringDetailModalProps> = ({
  item,
  onClose,
  onNavigate
}) => {
  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 animate-in fade-in duration-200">
      <div 
        className="bg-white rounded-3xl max-w-xl w-full max-h-[90vh] flex flex-col shadow-2xl border border-slate-200 overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between shrink-0 bg-slate-50/70">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-[#00529C] text-white flex items-center justify-center shrink-0 aspect-square shadow-2xs">
              <Eye className="w-4 h-4 shrink-0" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-[#00529C]">
                  Pusat Pemantauan Owner
                </span>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-100 text-blue-800 whitespace-nowrap">
                  Transparansi Operasional
                </span>
              </div>
              <h3 className="text-base font-extrabold text-[#001E36] truncate">
                {item.title}
              </h3>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-500 flex items-center justify-center transition-colors shrink-0 aspect-square cursor-pointer"
          >
            <X className="w-4 h-4 shrink-0" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 overflow-y-auto space-y-4 text-xs sm:text-sm flex-1">
          {item.type === 'special_fee_tx' && (
            <div className="space-y-3">
              <div className="p-3.5 bg-blue-50/70 border border-blue-200 rounded-2xl flex items-start gap-2.5">
                <Sparkles className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />
                <p className="text-xs text-blue-900 leading-relaxed">
                  <strong>Pemberitahuan Transparansi:</strong> Transaksi fee khusus bukan merupakan pelanggaran, melainkan fasilitas kasir untuk fleksibilitas tarif (misal: binaan UMKM, promo lokal). Rincian disajikan agar Owner dapat memantau pergeseran estimasi fee.
                </p>
              </div>

              <div className="border border-slate-200 rounded-2xl overflow-hidden">
                <div className="bg-slate-50 px-3.5 py-2 border-b border-slate-200 font-bold text-xs text-[#001E36]">
                  Daftar Transaksi Fee Khusus Hari Ini ({item.specialFeeList?.length || 0})
                </div>
                <div className="divide-y divide-slate-100">
                  {item.specialFeeList?.map((sf) => (
                    <div key={sf.id} className="p-3 space-y-1 hover:bg-slate-50/50 transition-colors">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-bold text-[#001E36]">{sf.serviceName}</span>
                        <span className="font-mono text-[10px] text-slate-400">{sf.txRef}</span>
                      </div>
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-slate-500">Kasir: <strong className="text-slate-700">{sf.cashierName}</strong> ({sf.timestamp})</span>
                        <div className="flex items-center gap-1.5 tabular-nums">
                          <span className="text-slate-400 line-through text-[11px]">{formatIDR(sf.defaultFee)}</span>
                          <span className="font-extrabold text-[#00529C]">{formatIDR(sf.customFee)}</span>
                        </div>
                      </div>
                      <p className="text-[11px] text-slate-600 bg-slate-50 p-1.5 rounded-lg border border-slate-100 mt-1">
                        Alasan: "{sf.reason}"
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {item.type === 'shift_status' && item.shiftInfo && (
            <div className="space-y-3">
              <div className="p-3.5 bg-amber-50/70 border border-amber-200 rounded-2xl flex items-start gap-2.5">
                <UserCheck className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                <p className="text-xs text-amber-900 leading-relaxed">
                  <strong>Aturan Tanggung Jawab Fisik Laci:</strong> Kasir terakhir tetap bertanggung jawab penuh atas uang fisik dalam lacinya hingga serah terima selesai diverifikasi secara resmi oleh kasir pengganti.
                </p>
              </div>

              <div className="bg-white p-4 rounded-2xl border border-slate-200 space-y-3">
                <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                  <div>
                    <span className="text-[10px] font-bold text-slate-400 uppercase block">Penanggung Jawab Laci</span>
                    <span className="text-base font-extrabold text-[#001E36]">{item.shiftInfo.cashierName}</span>
                    <span className="text-xs text-slate-500">Shift Pagi • Check-in {item.shiftInfo.checkInTime}</span>
                  </div>
                  <div className="text-right">
                    <span className="text-[10px] font-bold text-slate-400 uppercase block">Saldo Dalam Laci</span>
                    <span className="text-base font-extrabold text-[#001E36] tabular-nums">
                      {formatIDR(item.shiftInfo.cashDrawerAmount)}
                    </span>
                  </div>
                </div>

                <div className="flex items-center justify-between text-xs text-slate-600 bg-slate-50 p-2.5 rounded-xl">
                  <span>Status Penitipan Kas:</span>
                  <span className="font-bold text-amber-700">{item.shiftInfo.custodyStatus}</span>
                </div>
              </div>
            </div>
          )}

          {/* Serah Terima Shift Normal (Requirement 7) */}
          {item.type === 'shift_handover' && (
            <div className="space-y-3">
              <div className="p-3.5 bg-blue-50/70 border border-blue-200 rounded-2xl flex items-start gap-2.5">
                <Clock className="w-4 h-4 text-[#00529C] shrink-0 mt-0.5" />
                <p className="text-xs text-blue-900 leading-relaxed">
                  <strong>Prosedur Serah Terima Kasir Normal:</strong> Serah terima shift kasir merupakan prosedur rutin antara dua pihak (kasir lama dan kasir pengganti) tanpa memerlukan persetujuan Owner. Informasi ini ditampilkan untuk transparansi pengawasan operasional.
                </p>
              </div>

              <div className="bg-white p-4 rounded-2xl border border-slate-200 space-y-3">
                <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                  <div>
                    <span className="text-[10px] font-bold text-slate-400 uppercase block">Status Pergantian Shift</span>
                    <span className="text-base font-extrabold text-[#001E36]">{item.title}</span>
                    <span className="text-xs text-slate-500">{item.description}</span>
                  </div>
                  <div className="text-right">
                    <span className="text-[10px] font-bold text-slate-400 uppercase block">Saldo Laci Diserahkan</span>
                    <span className="text-base font-extrabold text-[#001E36] tabular-nums">
                      {formatIDR(item.amount || 0)}
                    </span>
                  </div>
                </div>

                <div className="flex items-center justify-between text-xs text-slate-600 bg-slate-50 p-2.5 rounded-xl">
                  <span>Status Verifikasi:</span>
                  <span className="font-bold text-amber-700">Kasir baru sedang menghitung fisik laci</span>
                </div>
              </div>
            </div>
          )}

          {item.type === 'low_cash_drawer' && (
            <div className="space-y-3">
              <div className="p-4 bg-orange-50 border border-orange-200 rounded-2xl text-center space-y-1">
                <span className="text-xs font-bold text-orange-800">Sisa Uang Fisik Kas Laci</span>
                <div className="text-3xl font-extrabold text-orange-600 tabular-nums">
                  {formatIDR(item.amount || 0)}
                </div>
                <p className="text-xs text-orange-800">
                  Batas Minimum Operasional Outlet: <strong>{formatIDR(item.thresholdMin || 2000000)}</strong>
                </p>
              </div>

              <div className="bg-white p-3.5 rounded-2xl border border-slate-200 space-y-2">
                <h5 className="font-bold text-[#001E36]">Tindakan yang Disarankan</h5>
                <p className="text-xs text-slate-600">
                  Ketersediaan uang kas fisik di laci telah mendekati batas minimum operasional. Jika banyak nasabah melakukan penarikan tunai, kasir berpotensi kehabisan uang tunai. Owner disarankan melakukan injeksi kas atau menyetujui permintaan modal kasir.
                </p>
              </div>
            </div>
          )}

          {item.type === 'pending_tx' && item.pendingTxInfo && (
            <div className="space-y-3">
              <div className="p-4 bg-amber-50 border border-amber-200 rounded-2xl">
                <div className="flex items-center justify-between text-xs font-bold text-amber-900 mb-2">
                  <span>{item.pendingTxInfo.refNumber}</span>
                  <span className="px-2 py-0.5 rounded-full bg-amber-200 text-amber-800 text-[10px]">
                    Menunggu {item.pendingTxInfo.waitingMinutes} Menit
                  </span>
                </div>
                <div className="text-2xl font-extrabold text-amber-900 tabular-nums">
                  {formatIDR(item.pendingTxInfo.amount)}
                </div>
                <p className="text-xs text-amber-800 mt-1">
                  Layanan: {item.pendingTxInfo.serviceName} • Nasabah: {item.pendingTxInfo.customerName}
                </p>
              </div>

              <div className="bg-white p-3.5 rounded-2xl border border-slate-200 space-y-2">
                <h5 className="font-bold text-[#001E36]">Status Pembayaran</h5>
                <p className="text-xs text-slate-600">
                  Uang tunai dari nasabah telah diserahkan dan tercatat di laci kasir {item.pendingTxInfo.cashierName}. Tiket transaksi masih menggantung di jaringan biller. Silakan periksa status transaksi di halaman transaksi untuk memeriksa tombol sinkronisasi host.
                </p>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-100 flex items-center justify-between gap-3 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl text-slate-600 hover:bg-slate-200 font-bold text-xs transition-colors cursor-pointer"
          >
            Tutup
          </button>

          {item.targetNavigation && (
            <button
              type="button"
              onClick={() => onNavigate(item.targetNavigation || 'dashboard', item.contextPayload)}
              className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-[#001E36] hover:bg-[#002b4d] text-white font-bold text-xs shadow-md transition-all cursor-pointer"
            >
              <ExternalLink className="w-3.5 h-3.5 shrink-0" />
              <span>{getSourceNavigationLabel(item.targetNavigation)}</span>
            </button>
          )}
        </div>

      </div>
    </div>
  );
};

// =====================================================================
// SUBKOMPONEN 7: MONITORING LIST MODAL (Popup 'Lihat Semua' Pemantauan)
// Menampilkan seluruh kategori pemantauan operasional secara lengkap:
// 1. Transaksi dengan Fee Khusus
// 2. Status Tanggung Jawab Laci Kasir
// 3. Saldo Laci Mendekati Batas Minimum
// 4. Transaksi Menunggu Penyelesaian
// 5. Serah Terima Shift Antar-Kasir (Requirement 7)
// =====================================================================

interface MonitoringListModalProps {
  monitoringItems: OwnerMonitoringItem[];
  onClose: () => void;
  onNavigate: (page: string, payload?: Record<string, string | number | boolean>) => void;
}

const MonitoringListModal: React.FC<MonitoringListModalProps> = ({
  monitoringItems,
  onClose,
  onNavigate
}) => {
  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 animate-in fade-in duration-200">
      <div 
        className="bg-white rounded-3xl max-w-3xl w-full max-h-[92vh] flex flex-col shadow-2xl border border-slate-200 overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header Modal */}
        <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between shrink-0 bg-slate-50/70">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-[#00529C] text-white flex items-center justify-center shrink-0 aspect-square shadow-2xs">
              <Eye className="w-4 h-4 shrink-0" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-[#00529C]">
                  Pusat Pemantauan Operasional
                </span>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-100 text-blue-800 whitespace-nowrap">
                  {monitoringItems.length} Kategori Aktif
                </span>
              </div>
              <h3 className="text-base font-extrabold text-[#001E36] truncate">
                Rincian Pemantauan Operasional & Kepatuhan
              </h3>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-500 flex items-center justify-center transition-colors shrink-0 aspect-square cursor-pointer"
          >
            <X className="w-4 h-4 shrink-0" />
          </button>
        </div>

        {/* Body Modal: Menampilkan Seluruh Kategori Pemantauan (Scrollable) */}
        <div className="p-5 overflow-y-auto space-y-4 text-xs sm:text-sm flex-1">
          
          {/* Kategori 1: Transaksi dengan Fee Khusus */}
          {(() => {
            const item = monitoringItems.find(m => m.type === 'special_fee_tx');
            if (!item) return null;
            return (
              <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3 hover:border-slate-300 transition-colors">
                <div className="flex items-center justify-between pb-2 border-b border-slate-100">
                  <div className="flex items-center gap-2">
                    <div className="w-7 h-7 rounded-lg bg-blue-50 text-[#00529C] flex items-center justify-center shrink-0">
                      <Percent className="w-3.5 h-3.5" />
                    </div>
                    <div>
                      <h4 className="font-extrabold text-[#001E36] text-sm">1. Transaksi dengan Fee Khusus</h4>
                      <p className="text-[11px] text-slate-500">{item.count || 3} transaksi teridentifikasi tarif khusus hari ini</p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onNavigate(item.targetNavigation || 'transactions', item.contextPayload)}
                    className="inline-flex items-center gap-1 text-xs font-bold text-[#00529C] hover:underline cursor-pointer"
                  >
                    <span>{getSourceNavigationLabel(item.targetNavigation)}</span>
                  </button>
                </div>

                <div className="border border-slate-100 rounded-xl overflow-hidden divide-y divide-slate-100 text-xs">
                  {item.specialFeeList?.map((sf) => (
                    <div key={sf.id} className="p-2.5 bg-slate-50/50 flex flex-col sm:flex-row sm:items-center justify-between gap-1.5">
                      <div className="min-w-0">
                        <span className="font-bold text-[#001E36]">{sf.serviceName}</span>
                        <span className="text-[10px] font-mono text-slate-400 ml-1.5">({sf.txRef})</span>
                        <div className="text-[11px] text-slate-500">
                          Kasir: {sf.cashierName} ({sf.timestamp}) • Alasan: "{sf.reason}"
                        </div>
                      </div>
                      <div className="flex items-center gap-2 self-end sm:self-auto tabular-nums">
                        <span className="text-slate-400 line-through text-[11px]">{formatIDR(sf.defaultFee)}</span>
                        <span className="font-extrabold text-[#00529C] text-xs">{formatIDR(sf.customFee)}</span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            );
          })()}

          {/* Kategori 2: Status Tanggung Jawab Laci Kasir */}
          {(() => {
            const item = monitoringItems.find(m => m.type === 'shift_status');
            if (!item) return null;
            return (
              <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3 hover:border-slate-300 transition-colors">
                <div className="flex items-center justify-between pb-2 border-b border-slate-100">
                  <div className="flex items-center gap-2">
                    <div className="w-7 h-7 rounded-lg bg-amber-50 text-amber-700 flex items-center justify-center shrink-0">
                      <UserCheck className="w-3.5 h-3.5" />
                    </div>
                    <div>
                      <h4 className="font-extrabold text-[#001E36] text-sm">2. Status Tanggung Jawab Laci Kasir</h4>
                      <p className="text-[11px] text-slate-500">Integritas uang fisik kasir hingga serah terima resmi</p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onNavigate(item.targetNavigation || 'cashiers', item.contextPayload)}
                    className="inline-flex items-center gap-1 text-xs font-bold text-[#00529C] hover:underline cursor-pointer"
                  >
                    <span>{getSourceNavigationLabel(item.targetNavigation)}</span>
                  </button>
                </div>

                <div className="p-3 bg-amber-50/60 border border-amber-200/80 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <span className="text-[10px] font-bold text-amber-900 uppercase block">Penanggung Jawab Laci Saat Ini</span>
                    <span className="text-sm font-extrabold text-[#001E36]">{item.shiftInfo?.cashierName || item.cashierName}</span>
                    <span className="text-xs text-slate-600 block">Shift Pagi • Status: {item.shiftInfo?.custodyStatus}</span>
                  </div>
                  <div className="text-left sm:text-right">
                    <span className="text-[10px] font-bold text-slate-500 uppercase block">Total Saldo Fisik Laci</span>
                    <span className="text-base font-extrabold text-[#001E36] tabular-nums">
                      {formatIDR(item.shiftInfo?.cashDrawerAmount || item.amount || 0)}
                    </span>
                  </div>
                </div>
              </div>
            );
          })()}

          {/* Kategori 3: Saldo Laci Mendekati Batas Minimum */}
          {(() => {
            const item = monitoringItems.find(m => m.type === 'low_cash_drawer');
            if (!item) return null;
            return (
              <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3 hover:border-slate-300 transition-colors">
                <div className="flex items-center justify-between pb-2 border-b border-slate-100">
                  <div className="flex items-center gap-2">
                    <div className="w-7 h-7 rounded-lg bg-orange-50 text-orange-600 flex items-center justify-center shrink-0">
                      <Wallet className="w-3.5 h-3.5" />
                    </div>
                    <div>
                      <h4 className="font-extrabold text-[#001E36] text-sm">3. Saldo Laci Mendekati Batas Minimum</h4>
                      <p className="text-[11px] text-slate-500">Peringatan likuiditas uang tunai fisik laci</p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onNavigate(item.targetNavigation || 'reports', item.contextPayload)}
                    className="inline-flex items-center gap-1 text-xs font-bold text-[#00529C] hover:underline cursor-pointer"
                  >
                    <span>{getSourceNavigationLabel(item.targetNavigation)}</span>
                  </button>
                </div>

                <div className="p-3 bg-orange-50/60 border border-orange-200/80 rounded-xl flex items-center justify-between gap-3">
                  <div>
                    <span className="text-xs text-orange-900 font-medium">
                      Sisa kas laci: <strong className="text-orange-700">{formatIDR(item.amount || 0)}</strong>
                    </span>
                    <span className="text-[11px] text-slate-500 block">
                      Ambang batas aman minimum operasional outlet: {formatIDR(item.thresholdMin || 2000000)}
                    </span>
                  </div>
                  <span className="px-2.5 py-1 rounded-lg bg-orange-100 text-orange-800 font-bold text-[10px] whitespace-nowrap">
                    Perlu Tambahan Modal
                  </span>
                </div>
              </div>
            );
          })()}

          {/* Kategori 4: Transaksi Menunggu Penyelesaian */}
          {(() => {
            const item = monitoringItems.find(m => m.type === 'pending_tx');
            if (!item) return null;
            return (
              <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3 hover:border-slate-300 transition-colors">
                <div className="flex items-center justify-between pb-2 border-b border-slate-100">
                  <div className="flex items-center gap-2">
                    <div className="w-7 h-7 rounded-lg bg-amber-50 text-amber-600 flex items-center justify-center shrink-0">
                      <Hourglass className="w-3.5 h-3.5" />
                    </div>
                    <div>
                      <h4 className="font-extrabold text-[#001E36] text-sm">4. Transaksi Menunggu Penyelesaian</h4>
                      <p className="text-[11px] text-slate-500">Transaksi menggantung di biller (&gt; 15 menit)</p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onNavigate(item.targetNavigation || 'transactions', item.contextPayload)}
                    className="inline-flex items-center gap-1 text-xs font-bold text-[#00529C] hover:underline cursor-pointer"
                  >
                    <span>{getSourceNavigationLabel(item.targetNavigation)}</span>
                  </button>
                </div>

                <div className="p-3 bg-amber-50/60 border border-amber-200/80 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <span className="font-bold text-[#001E36]">{item.pendingTxInfo?.refNumber || 'TRX-20261011-0980'}</span>
                    <span className="text-xs text-slate-600 block">
                      {item.pendingTxInfo?.serviceName} • Nasabah: {item.pendingTxInfo?.customerName} • Kasir: {item.pendingTxInfo?.cashierName}
                    </span>
                  </div>
                  <div className="flex items-center gap-2 self-end sm:self-auto">
                    <span className="text-sm font-extrabold text-amber-900 tabular-nums">
                      {formatIDR(item.pendingTxInfo?.amount || item.amount || 0)}
                    </span>
                    <span className="px-2 py-0.5 rounded-md bg-amber-200 text-amber-800 text-[10px] font-bold">
                      {item.pendingTxInfo?.waitingMinutes || 18} Menit
                    </span>
                  </div>
                </div>
              </div>
            );
          })()}

          {/* Kategori 5: Serah Terima Shift Antar-Kasir (Requirement 7) */}
          {(() => {
            const item = monitoringItems.find(m => m.type === 'shift_handover');
            if (!item) return null;
            return (
              <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3 hover:border-slate-300 transition-colors">
                <div className="flex items-center justify-between pb-2 border-b border-slate-100">
                  <div className="flex items-center gap-2">
                    <div className="w-7 h-7 rounded-lg bg-blue-50 text-[#00529C] flex items-center justify-center shrink-0">
                      <Clock className="w-3.5 h-3.5" />
                    </div>
                    <div>
                      <h4 className="font-extrabold text-[#001E36] text-sm">5. Serah Terima Shift Antar-Kasir</h4>
                      <p className="text-[11px] text-slate-500">Prosedur pergantian shift kasir (menunggu konfirmasi kasir baru)</p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onNavigate(item.targetNavigation || 'cashiers', item.contextPayload)}
                    className="inline-flex items-center gap-1 text-xs font-bold text-[#00529C] hover:underline cursor-pointer"
                  >
                    <span>{getSourceNavigationLabel(item.targetNavigation)}</span>
                  </button>
                </div>

                <div className="p-3 bg-blue-50/50 border border-blue-200/80 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <span className="text-[10px] font-bold text-slate-400 uppercase block">Status Serah Terima Laci</span>
                    <span className="text-sm font-extrabold text-[#001E36]">{item.title}</span>
                    <span className="text-xs text-slate-600 block mt-0.5">{item.description}</span>
                  </div>
                  <div className="flex items-center gap-2 self-end sm:self-auto">
                    <span className="text-base font-extrabold text-[#001E36] tabular-nums">
                      {formatIDR(item.amount || 0)}
                    </span>
                    <span className="px-2 py-0.5 rounded-md bg-amber-100 text-amber-800 text-[10px] font-bold">
                      Menunggu Verifikasi
                    </span>
                  </div>
                </div>
              </div>
            );
          })()}

        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-100 flex items-center justify-between gap-3 shrink-0">
          <span className="text-[11px] text-slate-500">
            Pemantauan bersifat transparan dan tidak memerlukan persetujuan khusus dari Owner.
          </span>
          <button
            type="button"
            onClick={onClose}
            className="px-5 py-2 rounded-xl bg-[#001E36] hover:bg-[#002b4d] text-white font-bold text-xs transition-colors cursor-pointer ml-auto"
          >
            Tutup
          </button>
        </div>

      </div>
    </div>
  );
};

// =====================================================================
// SUBKOMPONEN 8: AI DETAIL MODAL (Analisis Operasional AI Lengkap)
// =====================================================================

interface AiDetailModalProps {
  aiData: AiOperationalSummaryData;
  onClose: () => void;
  onNavigate: (page: string) => void;
}

const AiDetailModal: React.FC<AiDetailModalProps> = ({ aiData, onClose, onNavigate }) => {
  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 animate-in fade-in duration-200">
      <div 
        className="bg-white rounded-3xl max-w-2xl w-full max-h-[92vh] flex flex-col shadow-2xl border border-slate-200 overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between shrink-0 bg-[#FAF8FF]">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-[#EDE9FE] text-[#7C3AED] flex items-center justify-center shrink-0 aspect-square shadow-2xs">
              <Sparkles className="w-4 h-4 shrink-0" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-[#7C3AED]">
                  AI Operational Intelligence
                </span>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#EDE9FE] text-[#7C3AED] border border-[#DDD6FE] whitespace-nowrap">
                  Simulasi Analisis
                </span>
              </div>
              <h3 className="text-base font-extrabold text-[#001E36] truncate">
                Analisis Operasional AI Lengkap
              </h3>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-500 flex items-center justify-center transition-colors shrink-0 aspect-square cursor-pointer"
          >
            <X className="w-4 h-4 shrink-0" />
          </button>
        </div>

        {/* Body Modal (Scrollable) */}
        <div className="p-5 overflow-y-auto space-y-4 text-xs sm:text-sm">
          
          {/* 1. Ringkasan Eksekutif */}
          <div className="bg-[#FAF8FF] p-4 rounded-2xl border border-[#DDD6FE]">
            <div className="flex items-center justify-between pb-2 mb-2 border-b border-[#DDD6FE]/60">
              <span className="text-xs font-bold text-[#7C3AED] uppercase tracking-wider">
                Ringkasan Eksekutif Operasional
              </span>
              <span className="text-[11px] text-slate-500 font-medium">
                Periode: {aiData.periodLabel}
              </span>
            </div>
            <p className="text-xs text-slate-700 leading-relaxed">
              {aiData.conditionOverview}
            </p>
          </div>

          {/* 2. Analisis Keuangan & Likuiditas */}
          <div className="bg-white p-4 rounded-2xl border border-slate-200 space-y-2.5">
            <div className="flex items-center justify-between">
              <h5 className="font-bold text-[#001E36] flex items-center gap-1.5">
                <Wallet className="w-4 h-4 text-[#00529C] shrink-0" />
                <span>Analisis Keuangan & Likuiditas Kas</span>
              </h5>
              <button
                type="button"
                onClick={() => onNavigate('reports')}
                className="text-[11px] font-bold text-[#00529C] hover:underline cursor-pointer"
              >
                Buka di Laporan Kas →
              </button>
            </div>
            
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-1 text-xs">
              <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-100">
                <span className="text-[10px] text-slate-400 font-bold block uppercase">Komposisi Likuiditas</span>
                <span className="font-extrabold text-[#001E36] block mt-0.5">{aiData.financialAnalysis?.cashDrawerRatio}</span>
              </div>
              <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-100">
                <span className="text-[10px] text-slate-400 font-bold block uppercase">Ketahanan Kas</span>
                <span className="font-extrabold text-[#001E36] block mt-0.5">{aiData.financialAnalysis?.safeOperationalDays}</span>
              </div>
              <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-100">
                <span className="text-[10px] text-slate-400 font-bold block uppercase">Status Cadangan</span>
                <span className="font-extrabold text-amber-700 block mt-0.5">{aiData.financialAnalysis?.liquidityStatus}</span>
              </div>
            </div>
          </div>

          {/* 3. Analisis Transaksi & Biaya Admin */}
          <div className="bg-white p-4 rounded-2xl border border-slate-200 space-y-2.5">
            <div className="flex items-center justify-between">
              <h5 className="font-bold text-[#001E36] flex items-center gap-1.5">
                <TrendingUp className="w-4 h-4 text-[#7C3AED] shrink-0" />
                <span>Analisis Transaksi & Perilaku Layanan</span>
              </h5>
              <button
                type="button"
                onClick={() => onNavigate('transactions')}
                className="text-[11px] font-bold text-[#00529C] hover:underline cursor-pointer"
              >
                Buka di Transaksi →
              </button>
            </div>

            <div className="space-y-1.5 text-xs text-slate-600">
              <div className="p-2 rounded-lg bg-slate-50 border border-slate-100 flex items-start gap-2">
                <Clock className="w-3.5 h-3.5 text-slate-400 mt-0.5 shrink-0" />
                <span><strong>Jam Sibuk:</strong> {aiData.transactionAnalysis?.peakHours}</span>
              </div>
              <div className="p-2 rounded-lg bg-slate-50 border border-slate-100 flex items-start gap-2">
                <Percent className="w-3.5 h-3.5 text-blue-500 mt-0.5 shrink-0" />
                <span><strong>Fee Khusus:</strong> {aiData.transactionAnalysis?.specialFeeImpact}</span>
              </div>
              <div className="p-2 rounded-lg bg-amber-50/60 border border-amber-200/70 flex items-start gap-2 text-amber-900">
                <Hourglass className="w-3.5 h-3.5 text-amber-600 mt-0.5 shrink-0" />
                <span><strong>Penyelesaian Tertunda:</strong> {aiData.transactionAnalysis?.pendingRisk}</span>
              </div>
            </div>
          </div>

          {/* 4. Analisis Shift & Rekomendasi Prioritas */}
          <div className="bg-white p-4 rounded-2xl border border-slate-200 space-y-2.5">
            <div className="flex items-center justify-between">
              <h5 className="font-bold text-[#001E36] flex items-center gap-1.5">
                <Lightbulb className="w-4 h-4 text-amber-500 shrink-0" />
                <span>Rekomendasi Tindakan Terarah untuk Owner</span>
              </h5>
              <button
                type="button"
                onClick={() => onNavigate('cashiers')}
                className="text-[11px] font-bold text-[#00529C] hover:underline cursor-pointer"
              >
                Buka di Manajemen Kasir →
              </button>
            </div>

            <div className="space-y-2 text-xs">
              {aiData.suggestedActions.map((action, idx) => (
                <div key={action.id} className="p-2.5 rounded-xl bg-purple-50/50 border border-purple-100 flex items-start gap-2.5">
                  <span className="w-5 h-5 rounded-full bg-[#EDE9FE] text-[#7C3AED] font-extrabold text-[10px] flex items-center justify-center shrink-0 aspect-square mt-0.5">
                    {idx + 1}
                  </span>
                  <span className="text-slate-700 leading-relaxed">{action.text}</span>
                </div>
              ))}
            </div>
          </div>

          {/* Catatan Frontend Disclaimer */}
          <div className="p-3 bg-slate-50 rounded-xl border border-dashed border-slate-200 text-[11px] text-slate-400 text-center">
            Analisis ini dihitung berdasarkan kompilasi data mutasi transaksi, rekonsiliasi kas, dan indikator operasional frontend yang tersedia pada Dashboard Owner.
          </div>

        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-100 flex items-center justify-between gap-3 shrink-0">
          <span className="text-[11px] text-slate-400">
            Terakhir dihitung {aiData.lastUpdated}
          </span>
          <button
            type="button"
            onClick={onClose}
            className="px-5 py-2 rounded-xl bg-[#001E36] text-white font-bold text-xs shadow-2xs hover:bg-[#002b4d] transition-colors cursor-pointer"
          >
            Tutup
          </button>
        </div>

      </div>
    </div>
  );
};
