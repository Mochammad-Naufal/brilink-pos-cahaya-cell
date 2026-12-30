import React, { useState, useMemo, useRef, useEffect } from 'react';
import { addDays, greeting, longDate, rangeLabel, todayIso } from './utils/dates';
import { ownerApi, type ReviewDecision } from './owner/ownerApi';
import { useOwnerData } from './owner/useOwnerData';
import { useRoute } from './nav/history';
import { ActionSlip } from './owner/ActionSlip';
import { BellPanel } from './owner/BellPanel';
import { buildBell, buildSlip, markSlipSeen, shouldShowSlip } from './owner/slipData';

import { AttentionItem, Transaction, OwnerActionItem } from './types/dashboard';

// Lucide Icons
import { 
  Bell, 
  Store, 
  Calendar, 
  Menu
} from 'lucide-react';

// Specialized Components
import { SearchableDropdown, DropdownOption } from './components/SearchableDropdown';
import { SummarySwipe } from './owner/SummarySwipe';
import { SummaryBoard } from './owner/SummaryBoard';
import { buildSummary } from './owner/summaryData';
import { BusinessPerformanceLineChart } from './components/BusinessPerformanceLineChart';
import { LiquidityDonutChart } from './components/LiquidityDonutChart';
import { AasthaTransactionsTable } from './components/AasthaTransactionsTable';
import { AasthaOperationalWidgets } from './components/AasthaRightWidgets';
import { CashReportView } from './components/views/CashReportView';
import { BusinessPerformanceView } from './components/views/BusinessPerformanceView';
import { CashierManagementView } from './components/views/CashierManagementView';
import { AdaptiveNavigationRail } from './components/AdaptiveNavigationRail';

// Modals
import { TransactionDetailModal } from './components/TransactionDetailModal';
import { ReviewSheet } from './owner/ReviewSheet';
import { CustomDateRangeModal } from './components/CustomDateRangeModal';
import { useAuth } from './auth/AuthContext.tsx';
import { SettingsView } from './settings/SettingsView.tsx';
import { SETTINGS_BG } from './settings/ticket.tsx';
import { ProfileMenu } from './components/ProfileMenu.tsx';
import { useOwnerProfile } from './owner/profileApi.ts';
import { FinanceView } from './finance/FinanceView.tsx';

/** Halaman di luar cakupan MVP yang masih memakai angka contoh. */
function SampleDataNotice() {
  return (
    <div role="note" className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
      Halaman ini masih memakai <b>data contoh</b> dan belum terhubung ke data sungguhan. Kasir nyata ada di menu Manajemen Kasir, layanan dan rekening di menu Pengaturan.
    </div>
  );
}

/** Alamat tiap halaman Owner, supaya tombol kembali dan muat ulang tetap di halaman yang benar. */
const PAGE_PATH: Record<string, string> = {
  dashboard: '/', reports: '/laporan-kas', cashiers: '/kasir', analytics: '/performa-bisnis', finance: '/keuangan',
  transactions: '/transaksi', activity: '/aktivitas', settings: '/pengaturan',
};

export default function App() {
  const { user, signOut } = useAuth();
  const displayName = user?.fullName ?? 'Owner';
  const firstName = displayName.split(' ')[0];
  const ownerProfile = useOwnerProfile();
  const [settingsKey, setSettingsKey] = useState(0);
  const openProfile = () => { setActiveNav('settings'); setSettingsKey((k) => k + 1); };
  // Navigation & States
  const [activeNav, setActiveNav] = useRoute<string>(PAGE_PATH, 'dashboard');
  const [isMobileNavOpen, setIsMobileNavOpen] = useState(false);

  // Filters (satu gerai: filter outlet tidak dipakai)
  const selectedOutletId = 'all';
  const [selectedPeriod, setSelectedPeriod] = useState<string>('7d');
  const [customStartDate, setCustomStartDate] = useState<string>(() => addDays(todayIso(), -6));
  const [customEndDate, setCustomEndDate] = useState<string>(() => todayIso());
  const [isCustomDateModalOpen, setIsCustomDateModalOpen] = useState<boolean>(false);

  // Data nyata dari server (diperbarui otomatis tiap menit)
  const { data, loading, error: dataError, reload } = useOwnerData({ period: selectedPeriod, from: customStartDate, to: customEndDate, outletId: selectedOutletId });
  const outlets = data.overview?.outlets ?? [];
  const accounts = data.overview?.accounts ?? [];
  const transactions = data.transactions;
  const attentionItems = data.attention.attentionItems;
  const actionItems = data.attention.actionItems;
  const [notice, setNotice] = useState<string | null>(null);

  // Active Modals
  const [selectedTransaction, setSelectedTransaction] = useState<Transaction | null>(null);
  // Outlet identity for single-outlet operational scope
  const currentOutletName = outlets[0]?.name || 'Cahaya Cell';

  // Helper to format short date for custom range display: e.g. "01 Okt - 11 Okt 2026"
  const formattedCustomDateLabel = useMemo(() => {
    try {
      const [, m1, d1] = customStartDate.split('-').map(Number);
      const [y2, m2, d2] = customEndDate.split('-').map(Number);
      const months = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
      return `${String(d1).padStart(2, '0')} ${months[m1 - 1] || 'Okt'} - ${String(d2).padStart(2, '0')} ${months[m2 - 1] || 'Okt'} ${y2 || 2026}`;
    } catch {
      return `${customStartDate} - ${customEndDate}`;
    }
  }, [customStartDate, customEndDate]);

  // Searchable Dropdown Options: Period (tanggal mengikuti hari ini)
  const periodOptions: DropdownOption[] = useMemo(() => {
    const t = todayIso();
    return [
      { id: 'today', label: 'Hari Ini', sublabel: longDate(t), icon: <Calendar className="w-3.5 h-3.5 text-[#FF6600]" /> },
      { id: '7d', label: '7 Hari Terakhir', sublabel: rangeLabel(addDays(t, -6), t), icon: <Calendar className="w-3.5 h-3.5 text-[#00529C]" /> },
      { id: '30d', label: '30 Hari Terakhir', sublabel: rangeLabel(addDays(t, -29), t), icon: <Calendar className="w-3.5 h-3.5 text-slate-600" /> },
      {
        id: 'custom',
        label: 'Rentang Kustom (Custom Range)',
        sublabel: selectedPeriod === 'custom' ? formattedCustomDateLabel : 'Pilih rentang tanggal bebas',
        badge: selectedPeriod === 'custom' ? 'Kustom' : undefined,
        icon: <Calendar className="w-3.5 h-3.5 text-slate-600" />,
      },
    ];
  }, [selectedPeriod, formattedCustomDateLabel]);


  const filteredTransactions = transactions;
  const summary = useMemo(() => (data.overview ? buildSummary(data.overview) : null), [data.overview]);

  const failMessage = (e: unknown) => (e instanceof Error ? e.message : 'Terjadi kesalahan. Coba lagi.');

  /** Keputusan Owner atas selisih shift. Mengembalikan true bila tersimpan. Pembukuan tidak berubah. */
  const handleReviewShift = async (shiftId: string, decision: ReviewDecision, phase?: 'OPENING' | 'CLOSING'): Promise<boolean> => {
    try {
      await ownerApi.reviewShift(shiftId, decision, phase);
      setNotice(null);
      await reload();
      return true;
    } catch (e) {
      setNotice(failMessage(e));
      return false;
    }
  };

  /** Untuk pop-up tinjauan: kesalahan ditampilkan di pop-upnya, bukan di belakangnya. */
  const decideVariance = async (shiftId: string, decision: ReviewDecision, phase?: 'OPENING' | 'CLOSING'): Promise<string | null> => {
    try { await ownerApi.reviewShift(shiftId, decision, phase); } catch (e) { return failMessage(e); }
    void reload();
    return null;
  };

  const [reviewingVariance, setReviewingVariance] = useState<OwnerActionItem | null>(null);
  const [navigationContext, setNavigationContext] = useState<Record<string, string | number | boolean> | null>(null);

  const handleOwnerNavigate = (page: string, payload?: Record<string, string | number | boolean>) => {
    setNavigationContext(payload || null);
    setActiveNav(page);
  };

  // ── Struk "Perlu keputusan Anda": muncul sendiri di Dashboard; lonceng menampilkan hal yang sama sebagai daftar ──
  const slipGroups = useMemo(() => buildSlip(attentionItems, actionItems), [attentionItems, actionItems]);
  const bellEntries = useMemo(() => buildBell(slipGroups, actionItems), [slipGroups, actionItems]);
  const pendingCount = slipGroups.reduce((a, g) => a + g.entries.length, 0);
  const [slip, setSlip] = useState<'auto' | 'bell' | null>(null);
  const backToSlip = useRef<'auto' | 'bell' | null>(null); // struk atau daftar lonceng dibuka lagi setelah modal Tinjau selesai
  const userId = user?.id ?? '';

  // Diperiksa sekali tiap Dashboard dibuka (termasuk saat kembali ke aplikasi), bukan tiap penyegaran data, supaya tidak menyela Owner.
  const [checkSlip, setCheckSlip] = useState(true);
  useEffect(() => { if (activeNav === 'dashboard') setCheckSlip(true); }, [activeNav]);
  useEffect(() => {
    const onVisible = () => { if (document.visibilityState === 'visible') void reload().then(() => setCheckSlip(true)); };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [reload]);
  useEffect(() => {
    if (!checkSlip || activeNav !== 'dashboard' || !data.overview) return;
    setCheckSlip(false);
    const busy = slip || reviewingVariance || selectedTransaction || isCustomDateModalOpen || isMobileNavOpen;
    if (!busy && shouldShowSlip(userId, slipGroups)) setSlip('auto');
  }, [checkSlip, activeNav, data.overview, slipGroups, slip, reviewingVariance, selectedTransaction, isCustomDateModalOpen, isMobileNavOpen, userId]);

  const closeSlip = () => { markSlipSeen(userId, slipGroups); setSlip(null); };
  const pickSlipItem = (item: AttentionItem) => {
    const from = slip;
    closeSlip();
    if (item.type === 'password_reset' || item.type === 'cashier_objection') {
      handleOwnerNavigate('cashiers', { targetTab: 'cashiers', focusCashierId: item.cashierId ?? '' });
      return;
    }
    const action = actionItems.find((a) => `att-${a.id}` === item.id);
    if (action) { backToSlip.current = from; setReviewingVariance(action); }
    else handleOwnerNavigate('reports', { targetTab: 'shifts' }); // shift yang belum ditutup: lihat di Laporan Kas
  };
  const closeReview = () => {
    setReviewingVariance(null);
    if (backToSlip.current) setSlip(backToSlip.current);
    backToSlip.current = null;
  };

  const bellButton = (
    <button
      type="button"
      data-bell
      onClick={() => setSlip('bell')}
      className={`w-9 h-9 rounded-full border flex items-center justify-center transition-colors shadow-2xs relative cursor-pointer ${slip === 'bell' ? 'bg-[#001E36] border-[#001E36] text-white' : 'bg-slate-50 hover:bg-slate-100 border-slate-200 text-slate-600'}`}
      aria-haspopup="dialog"
      aria-expanded={slip === 'bell'}
      aria-label={pendingCount > 0 ? `Perlu keputusan, ${pendingCount} menunggu` : 'Perlu keputusan, tidak ada yang menunggu'}
    >
      <Bell className="w-4 h-4" />
      {pendingCount > 0 && (
        <span className="absolute -top-1.5 -right-1.5 min-w-5 h-5 px-1 rounded-full bg-[#FF6600] text-[#001E36] text-[11px] leading-5 font-extrabold text-center tabular-nums ring-2 ring-white">{pendingCount > 99 ? '99+' : pendingCount}</span>
      )}
    </button>
  );

  return (
    <div className="h-dvh w-full max-w-full bg-[#F4F6F9] text-[#001E36] flex flex-col antialiased overflow-hidden">
      {/* 1. Header & Navigasi: Full-Width Top Navigation Bar (Edge-to-Edge) */}
      <header className="shrink-0 relative z-50 w-full bg-white border-b border-slate-200/90 px-3.5 sm:px-6 lg:px-8 py-2.5 sm:py-3.5 shadow-xs select-none">
        <div className="w-full flex flex-col lg:flex-row lg:items-center justify-between gap-2.5 lg:gap-4">
          
          {/* BARIS UTAMA (Top Row di Mobile, Sisi Kiri di Desktop) */}
          <div className="flex items-center justify-between gap-2.5 sm:gap-4 w-full lg:w-auto">
            {/* Left Lockup: Brand Icon, Hamburger & Title */}
            <div className="flex items-center gap-2 sm:gap-3.5 min-w-0">
              {/* Mobile Menu Trigger Button (Buka Adaptive Rail) */}
              <button
                type="button"
                onClick={() => setIsMobileNavOpen(true)}
                className="md:hidden w-9 h-9 rounded-xl bg-slate-50 hover:bg-slate-100 border border-slate-200 text-slate-700 flex items-center justify-center cursor-pointer transition-colors shadow-2xs shrink-0"
                aria-label="Buka menu navigasi"
              >
                <Menu className="w-4.5 h-4.5 text-[#001E36]" />
              </button>

              {/* Logo BRI */}
              <div className="flex items-center gap-2 shrink-0">
                <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl sm:rounded-2xl bg-[#001E36] flex items-center justify-center font-black text-white text-sm sm:text-base shadow-sm border border-slate-700/20">
                  <span className="text-[#FF6600]">B</span>RI
                </div>
                <div className="hidden sm:flex flex-col">
                  <span className="font-extrabold text-xs text-[#001E36] tracking-tight leading-none">BRILink POS</span>
                  <span className="text-[10px] text-slate-400 font-semibold mt-0.5">Owner Portal</span>
                </div>
              </div>

              {/* Greeting / Page Title */}
              {activeNav !== 'analytics' && (
                <h1 className="text-base sm:text-xl lg:text-2xl font-extrabold text-[#001E36] tracking-tight truncate pl-0.5 sm:pl-2">
                  {activeNav === 'reports' ? 'Laporan Kas' : activeNav === 'cashiers' ? 'Manajemen Kasir' : activeNav === 'transactions' || activeNav === 'finance' ? 'Keuangan' : activeNav === 'settings' ? 'Pengaturan' : `${greeting()}, ${firstName}!`}
                </h1>
              )}
            </div>

            {/* Mobile Actions: Notification & Profile Avatar diposisikan di pojok kanan atas pada Mobile */}
            <div className="flex lg:hidden items-center gap-2 shrink-0">
              {bellButton}

              <ProfileMenu name={displayName} photo={ownerProfile.profile?.photo ?? null} onOpenProfile={openProfile} onSignOut={() => void signOut()} />
            </div>
          </div>

          {/* BARIS KEDUA PADA MOBILE / KONTROL FILTER (Row 2 di Mobile, Bersebelahan di Desktop) */}
          <div className={`${activeNav === 'settings' ? 'hidden lg:flex' : 'flex'} items-center justify-between lg:justify-end gap-2 sm:gap-2.5 w-full lg:w-auto`}>
            {/* Filter Dropdowns Container: Grid 2 kolom di Mobile (50%-50%), flex biasa di Desktop */}
            <div className="grid grid-cols-2 lg:flex items-center gap-2 sm:gap-2.5 w-full lg:w-auto">
              {/* Identitas Outlet (Statis - Non-Interactive) */}
              <div 
                className="w-full lg:w-auto min-h-[38px] flex items-center gap-1.5 sm:gap-2 px-3 sm:px-3.5 py-1.5 sm:py-2 bg-slate-50 border border-slate-200/90 rounded-full text-xs font-semibold text-[#001E36] shadow-2xs select-none min-w-0"
                title={currentOutletName}
              >
                <Store className="w-3.5 h-3.5 text-[#00529C] shrink-0" />
                <span className="truncate">{currentOutletName}</span>
              </div>

              {/* Searchable Dropdown: Period (Filter Satu-satunya). Tidak tampil di Pengaturan karena tidak berpengaruh di sana. */}
              {activeNav !== 'settings' && <SearchableDropdown
                options={periodOptions}
                selectedId={selectedPeriod}
                onSelect={(id) => {
                  if (id === 'custom') {
                    setIsCustomDateModalOpen(true);
                  } else {
                    setSelectedPeriod(id);
                  }
                }}
                placeholder="Pilih Periode..."
                searchPlaceholder="Ketik periode..."
                className="w-full lg:w-auto"
                align="right"
              />}
            </div>

            {/* Desktop Actions: Notification & Profile Avatar di sisi kanan saat Desktop */}
            <div className="hidden lg:flex items-center gap-2.5 shrink-0">
              {bellButton}

              {/* Owner Profile Avatar */}
              <ProfileMenu name={displayName} photo={ownerProfile.profile?.photo ?? null} onOpenProfile={openProfile} onSignOut={() => void signOut()} />
            </div>
          </div>

        </div>
      </header>

      {/* 2. Main Work Area: Scrollable Content Canvas + Sticky Dock */}
      <div className={`flex-1 w-full overflow-y-auto overflow-x-hidden ${activeNav === 'settings' ? SETTINGS_BG : ''}`}>
        <div className="w-full max-w-full px-4 sm:px-6 lg:px-8 py-5 sm:py-6 flex gap-4 md:gap-5 items-start">
          {/* Adaptive Floating Navigation Rail (84px -> 232px Floating Overlay) */}
          <AdaptiveNavigationRail
            activeNav={activeNav === 'transactions' ? 'finance' : activeNav}
            onNavChange={(id) => {
              setNavigationContext(null);
              setActiveNav(id);
            }}
            isMobileOpen={isMobileNavOpen}
            onMobileClose={() => setIsMobileNavOpen(false)}
            onLogout={() => void signOut()}
          />

          {/* Main Dashboard Canvas */}
          <main className="flex-1 min-w-0 max-w-full space-y-5 sm:space-y-6">
            {dataError && (
              <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
                Data belum bisa dimuat: {dataError}
              </div>
            )}
            {notice && (
              <div role="alert" className="flex items-start justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
                <span>{notice}</span>
                <button type="button" className="font-bold" onClick={() => setNotice(null)}>Tutup</button>
              </div>
            )}
            {activeNav === 'settings' ? (
              <SettingsView key={settingsKey} profile={ownerProfile} fallbackName={displayName} />
            ) : activeNav === 'reports' ? (
              <CashReportView
                selectedOutletId={selectedOutletId}
                selectedPeriod={selectedPeriod}
                outlets={outlets}
                accounts={accounts}
                drawerCash={data.overview?.kpis.cashDetail.drawer ?? 0}
                navigationContext={navigationContext}
                shifts={data.shifts}
                mutations={data.mutations}
                isLoading={loading}
                onReviewShift={handleReviewShift}
              />
            ) : activeNav === 'analytics' ? (
              <>
                <SampleDataNotice />
                <BusinessPerformanceView
                  selectedOutletId={selectedOutletId}
                  selectedPeriod={selectedPeriod}
                  onPeriodChange={(p) => setSelectedPeriod(p)}
                  outlets={outlets}
                />
              </>
            ) : activeNav === 'transactions' || activeNav === 'finance' ? (
              <FinanceView
                key={activeNav}
                initialTab={activeNav === 'transactions' ? 'transactions' : 'cash'}
                transactionsProps={{
                  transactions, outlets, accounts, selectedOutletId, selectedPeriod, navigationContext, isLoading: loading,
                }}
              />
            ) : activeNav === 'cashiers' ? (
              <CashierManagementView
                selectedOutletId={selectedOutletId}
                outlets={outlets}
                navigationContext={navigationContext}
              />
            ) : !data.overview || !summary ? (
              <p className="text-sm text-slate-500">{loading ? 'Memuat data…' : 'Data belum tersedia.'}</p>
            ) : (
              <>
                {/* 1. Ringkasan. HP: kartu geser, lalu grafik garis. Tablet dan desktop: satu papan, angka di kiri dan rincian di kanan. */}
                <div className="space-y-5 md:hidden">
                  <SummarySwipe items={summary} />
                  <BusinessPerformanceLineChart data7Days={data.overview.performance7} data30Days={data.overview.performance30} />
                </div>
                <div className="hidden md:block">
                  <SummaryBoard items={summary} chart={data.overview.chart} />
                </div>

                {/* Row 2: Komposisi Likuiditas, Transaksi Terbaru & Rekening Operasional / Arus Kas (Sejajar Sempurna Atas & Bawah) */}
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
                  {/* Left & Center: Komposisi Likuiditas (5 cols) & Transaksi Terbaru (7 cols) dalam 8 cols */}
                  <div className="lg:col-span-8 grid grid-cols-1 md:grid-cols-12 gap-5 items-stretch">
                    {/* Donut Chart (Komposisi Likuiditas) */}
                    <div className="md:col-span-5 flex flex-col">
                      <LiquidityDonutChart
                        cashBalance={data.overview.kpis.cashBalance}
                        digitalBalance={data.overview.kpis.digitalBalance}
                        accounts={(data.overview?.accounts ?? []).map((a) => ({
                          id: a.id,
                          label: `${a.bankName} ${a.accountType}`.trim(),
                          amount: a.balance,
                        }))}
                      />
                    </div>

                    {/* Transaksi Terbaru Table */}
                    <div className="md:col-span-7 flex flex-col">
                      <AasthaTransactionsTable
                        transactions={filteredTransactions}
                        onSelectTransaction={(tx) => setSelectedTransaction(tx)}
                        onViewAll={() => setActiveNav('transactions')}
                      />
                    </div>
                  </div>

                  {/* Right Column: Rekening Operasional & Ringkasan Arus Kas (4 cols in 12-col grid) */}
                  <div className="lg:col-span-4 flex flex-col">
                    <AasthaOperationalWidgets
                      accounts={accounts}
                      outletId={selectedOutletId}
                      onOpenMutations={() => handleOwnerNavigate('reports', { targetTab: 'mutations' })}
                    />
                  </div>
                </div>
              </>
            )}
          </main>
        </div>
      </div>

      {/* Interactive Modals */}
      <TransactionDetailModal
        transaction={selectedTransaction}
        onClose={() => setSelectedTransaction(null)}
      />

      {reviewingVariance?.shiftId && (
        <ReviewSheet
          key={reviewingVariance.id}
          item={reviewingVariance}
          onDecide={decideVariance}
          onChanged={() => void reload()}
          onClose={closeReview}
          backLabel="Kembali ke daftar"
          waiting={bellEntries.length}
        />
      )}

      {slip === 'bell' && (
        <BellPanel
          entries={bellEntries}
          monitoring={data.attention.monitoringItems}
          watched={actionItems.filter((a) => a.status === 'investigated')}
          onPick={pickSlipItem}
          onPickWatched={(a) => { backToSlip.current = slip; closeSlip(); setReviewingVariance(a); }}
          onClose={closeSlip}
        />
      )}

      {slip === 'auto' && (
        <ActionSlip
          groups={slipGroups}
          monitoring={data.attention.monitoringItems}
          watched={actionItems.filter((a) => a.status === 'investigated')}
          onPick={pickSlipItem}
          onPickWatched={(a) => { backToSlip.current = slip; closeSlip(); setReviewingVariance(a); }}
          onClose={closeSlip}
        />
      )}

      {/* Custom Date Range Picker Modal */}
      <CustomDateRangeModal
        isOpen={isCustomDateModalOpen}
        onClose={() => setIsCustomDateModalOpen(false)}
        initialStartDate={customStartDate}
        initialEndDate={customEndDate}
        onApply={(start, end) => {
          setCustomStartDate(start);
          setCustomEndDate(end);
          setSelectedPeriod('custom');
        }}
      />
    </div>
  );
}
