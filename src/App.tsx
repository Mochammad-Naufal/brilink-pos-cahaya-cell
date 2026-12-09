import React, { useState, useMemo, useRef, useEffect } from 'react';
import { 
  initialOutlets, 
  initialAccounts, 
  initialAttentionItems, 
  initialActionItems,
  initialMonitoringItems,
  performanceData7Days, 
  performanceData30Days, 
  initialTransactions,
  formatIDR
} from './data/mockData';
import { 
  Period, 
  Transaction, 
  AttentionItem, 
  Outlet, 
  OperationalAccount,
  OwnerActionItem,
  OwnerMonitoringItem,
  OwnerActionStatus
} from './types/dashboard';

// Lucide Icons
import { 
  Bell, 
  Store, 
  Calendar, 
  CheckCircle2, 
  AlertTriangle, 
  Menu, 
  X, 
  Clock, 
  ShieldAlert, 
  ArrowUpRight, 
  ReceiptText 
} from 'lucide-react';

// Specialized Components
import { SearchableDropdown, DropdownOption } from './components/SearchableDropdown';
import { AasthaKpiCards } from './components/AasthaKpiCards';
import { BusinessPerformanceLineChart } from './components/BusinessPerformanceLineChart';
import { LiquidityDonutChart } from './components/LiquidityDonutChart';
import { AasthaTransactionsTable } from './components/AasthaTransactionsTable';
import { AasthaOperationalWidgets } from './components/AasthaRightWidgets';
import { OwnerAttentionCenter } from './components/OwnerAttentionCenter';
import { CashReportView } from './components/views/CashReportView';
import { BusinessPerformanceView } from './components/views/BusinessPerformanceView';
import { TransactionsView } from './components/views/TransactionsView';
import { CashierManagementView } from './components/views/CashierManagementView';
import { AdaptiveNavigationRail } from './components/AdaptiveNavigationRail';

// Modals
import { TransactionDetailModal } from './components/TransactionDetailModal';
import { AttentionActionModal } from './components/AttentionActionModal';
import { QuickActionModal } from './components/QuickActionModal';
import { CustomDateRangeModal } from './components/CustomDateRangeModal';
import { useAuth } from './auth/AuthContext.tsx';
import { SettingsView } from './settings/SettingsView.tsx';

export default function App() {
  const { user, signOut } = useAuth();
  const displayName = user?.fullName ?? 'Owner';
  const firstName = displayName.split(' ')[0];
  const initials = displayName.split(' ').map((w) => w[0]).slice(0, 2).join('').toUpperCase();
  // Navigation & States
  const [activeNav, setActiveNav] = useState<string>('dashboard');
  const [isMobileNavOpen, setIsMobileNavOpen] = useState(false);

  // Filters
  const [selectedOutletId, setSelectedOutletId] = useState<string>('all');
  const [selectedPeriod, setSelectedPeriod] = useState<string>('7d');
  const [customStartDate, setCustomStartDate] = useState<string>('2026-10-01');
  const [customEndDate, setCustomEndDate] = useState<string>('2026-10-11');
  const [isCustomDateModalOpen, setIsCustomDateModalOpen] = useState<boolean>(false);

  // Core Data
  const [outlets, setOutlets] = useState<Outlet[]>(initialOutlets);
  const [accounts, setAccounts] = useState<OperationalAccount[]>(initialAccounts);
  const [attentionItems, setAttentionItems] = useState<AttentionItem[]>(initialAttentionItems);
  const [transactions, setTransactions] = useState<Transaction[]>(initialTransactions);

  // Pusat Perhatian Owner States (One Source of Truth)
  const [actionItems, setActionItems] = useState<OwnerActionItem[]>(initialActionItems);
  const [monitoringItems, setMonitoringItems] = useState<OwnerMonitoringItem[]>(initialMonitoringItems);

  // Active Modals
  const [selectedTransaction, setSelectedTransaction] = useState<Transaction | null>(null);
  const [selectedAttentionItem, setSelectedAttentionItem] = useState<AttentionItem | null>(null);
  const [quickActionType, setQuickActionType] = useState<'withdraw' | 'transfer' | null>(null);
  const [showNotifications, setShowNotifications] = useState(false);
  const desktopNotificationRef = useRef<HTMLDivElement>(null);
  const mobileNotificationRef = useRef<HTMLDivElement>(null);

  // Close notifications on outside click
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      const target = event.target as Node;
      const insideDesktop = desktopNotificationRef.current && desktopNotificationRef.current.contains(target);
      const insideMobile = mobileNotificationRef.current && mobileNotificationRef.current.contains(target);
      if (!insideDesktop && !insideMobile) {
        setShowNotifications(false);
      }
    };

    if (showNotifications) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [showNotifications]);

  // Outlet identity for single-outlet operational scope
  const currentOutletName = outlets[0]?.name || 'Outlet Utama';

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

  // Searchable Dropdown Options: Period
  const periodOptions: DropdownOption[] = useMemo(() => [
    { id: 'today', label: 'Hari Ini', sublabel: '11 Oktober 2026', icon: <Calendar className="w-3.5 h-3.5 text-[#FF6600]" /> },
    { id: '7d', label: '7 Hari Terakhir', sublabel: '04 Okt - 11 Okt 2026', icon: <Calendar className="w-3.5 h-3.5 text-[#00529C]" /> },
    { id: '30d', label: '30 Hari Terakhir', sublabel: '11 Sep - 11 Okt 2026', icon: <Calendar className="w-3.5 h-3.5 text-slate-600" /> },
    { 
      id: 'custom', 
      label: 'Rentang Kustom (Custom Range)', 
      sublabel: selectedPeriod === 'custom' ? formattedCustomDateLabel : 'Pilih rentang tanggal bebas', 
      badge: selectedPeriod === 'custom' ? 'Kustom' : undefined,
      icon: <Calendar className="w-3.5 h-3.5 text-slate-600" /> 
    },
  ], [selectedPeriod, formattedCustomDateLabel]);


  // Filtered Transactions
  const filteredTransactions = useMemo(() => {
    return selectedOutletId === 'all'
      ? transactions
      : transactions.filter((t) => t.outletId === selectedOutletId);
  }, [selectedOutletId, transactions]);

  // Financial KPIs
  const kpis = useMemo(() => {
    if (selectedOutletId === 'all') {
      const cash = outlets.reduce((acc, o) => acc + o.cashBalance, 0);
      const digital = accounts.reduce((acc, a) => acc + a.balance, 0);
      const txCount = outlets.reduce((acc, o) => acc + o.todayTxCount, 0);
      const volume = outlets.reduce((acc, o) => acc + o.todayVolume, 0);
      const profit = outlets.reduce((acc, o) => acc + o.todayProfit, 0);
      let mult = 1;
      if (selectedPeriod === 'today') mult = 1;
      else if (selectedPeriod === '7d') mult = 3.4;
      else if (selectedPeriod === '30d') mult = 9.8;
      else if (selectedPeriod === 'custom') {
        const s = new Date(customStartDate).getTime();
        const e = new Date(customEndDate).getTime();
        const diff = Math.max(1, Math.round(Math.abs(e - s) / (1000 * 60 * 60 * 24)) + 1);
        mult = Number(Math.max(1, (diff * 0.48)).toFixed(2));
      }

      return {
        cashBalance: cash,
        digitalBalance: digital,
        totalTransactions: Math.round(txCount * mult),
        totalVolume: Math.round(volume * mult),
        estimatedProfit: Math.round(profit * mult),
        cashLimit: 50000000,
        growthTx: 12.4,
        growthProfit: 8.6,
      };
    }

    const current = outlets.find((o) => o.id === selectedOutletId);
    if (!current) {
      return {
        cashBalance: 0,
        digitalBalance: 0,
        totalTransactions: 0,
        totalVolume: 0,
        estimatedProfit: 0,
        cashLimit: 50000000,
        growthTx: 0,
        growthProfit: 0,
      };
    }

    const digital = accounts.reduce((acc, a) => acc + a.balance, 0);
    let mult = 1;
    if (selectedPeriod === 'today') mult = 1;
    else if (selectedPeriod === '7d') mult = 3.2;
    else if (selectedPeriod === '30d') mult = 9.5;
    else if (selectedPeriod === 'custom') {
      const s = new Date(customStartDate).getTime();
      const e = new Date(customEndDate).getTime();
      const diff = Math.max(1, Math.round(Math.abs(e - s) / (1000 * 60 * 60 * 24)) + 1);
      mult = Number(Math.max(1, (diff * 0.45)).toFixed(2));
    }

    return {
      cashBalance: current.cashBalance,
      digitalBalance: digital,
      totalTransactions: Math.round(current.todayTxCount * mult),
      totalVolume: Math.round(current.todayVolume * mult),
      estimatedProfit: Math.round(current.todayProfit * mult),
      cashLimit: 20000000,
      growthTx: 9.8,
      growthProfit: 7.2,
    };
  }, [selectedOutletId, selectedPeriod, customStartDate, customEndDate, outlets, accounts]);

  // Filtered Attention Items
  const filteredAttention = useMemo(() => {
    if (selectedOutletId === 'all') return attentionItems;
    return attentionItems.filter((i) => i.outletId === selectedOutletId);
  }, [selectedOutletId, attentionItems]);

  // Action handlers
  const handleResolveAttention = (itemId: string, note: string) => {
    setAttentionItems((prev) =>
      prev.map((it) => (it.id === itemId ? { ...it, resolved: true } : it))
    );
  };

  // Pusat Perhatian Owner Action Handlers
  const handleOwnerActionUpdate = (id: string, status: OwnerActionStatus, note?: string) => {
    setActionItems((prev) =>
      prev.map((item) => {
        if (item.id === id) {
          return {
            ...item,
            status,
            reason: note ? `${item.reason || ''} [Catatan Owner: ${note}]` : item.reason
          };
        }
        return item;
      })
    );
  };

  const [navigationContext, setNavigationContext] = useState<Record<string, string | number | boolean> | null>(null);

  const handleOwnerMonitoringUpdate = (id: string) => {
    setMonitoringItems((prev) =>
      prev.map((item) => (item.id === id ? { ...item, resolved: true } : item))
    );
  };

  const handleOwnerNavigate = (page: string, payload?: Record<string, string | number | boolean>) => {
    setNavigationContext(payload || null);
    setActiveNav(page);
  };

  const handleQuickActionSubmit = (
    type: 'withdraw' | 'transfer',
    amount: number,
    sourceAccId: string,
    targetId: string
  ) => {
    if (type === 'withdraw') {
      setAccounts((prev) =>
        prev.map((a) => (a.id === sourceAccId ? { ...a, balance: a.balance - amount } : a))
      );
      setOutlets((prev) =>
        prev.map((o) => (o.id === targetId ? { ...o, cashBalance: o.cashBalance + amount } : o))
      );
    } else {
      setAccounts((prev) =>
        prev.map((a) => {
          if (a.id === sourceAccId) return { ...a, balance: a.balance - amount };
          if (a.id === targetId) return { ...a, balance: a.balance + amount };
          return a;
        })
      );
    }
  };

  const renderNotificationPopover = () => {
    const unresolved = filteredAttention.filter((i) => !i.resolved);

    return (
      <div className="absolute right-0 mt-2 sm:mt-3 w-[290px] xs:w-[310px] sm:w-96 max-w-[calc(100vw-20px)] z-50 animate-in fade-in zoom-in-95 duration-150">
        {/* Popover Arrow Indicator (Presisi menunjuk ke tengah tombol lonceng) */}
        <div 
          className="absolute -top-1.5 right-[11px] w-3 h-3 sm:w-3.5 sm:h-3.5 bg-white border-t border-l border-slate-200/90 rotate-45 z-20 rounded-tl-[2px] shadow-[-2px_-2px_4px_rgba(0,0,0,0.03)] pointer-events-none" 
          aria-hidden="true"
        />

        {/* Card Body dengan Rounded yang rapi dan proporsional di mobile */}
        <div className="relative bg-white rounded-2xl sm:rounded-3xl shadow-2xl border border-slate-200/90 overflow-hidden z-10">
          {/* Header */}
          <div className="p-2.5 sm:p-4 bg-gradient-to-r from-slate-50 to-white border-b border-slate-100 flex items-center justify-between">
            <div className="flex items-center gap-2 sm:gap-2.5">
              <div className="w-6 h-6 sm:w-8 sm:h-8 rounded-lg sm:rounded-xl bg-gradient-to-br from-[#FF6600] to-[#E55C00] text-white flex items-center justify-center font-bold shadow-2xs shrink-0">
                <Bell className="w-3 h-3 sm:w-4 sm:h-4" />
              </div>
              <div>
                <h4 className="text-[11px] sm:text-sm font-extrabold text-[#001E36] leading-tight">Notifikasi Operasional</h4>
                <p className="text-[9px] sm:text-[10px] text-slate-400 font-medium">Pemberitahuan mendesak gerai</p>
              </div>
            </div>
            <div className="flex items-center gap-1 sm:gap-1.5">
              {unresolved.length > 0 && (
                <span className="text-[9px] sm:text-xs font-bold text-white bg-gradient-to-r from-[#FF6600] to-[#E55C00] px-1.5 sm:px-2.5 py-0.5 rounded-full shadow-2xs">
                  {unresolved.length} Perhatian
                </span>
              )}
              <button
                type="button"
                onClick={() => setShowNotifications(false)}
                className="w-6 h-6 sm:w-7 sm:h-7 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 flex items-center justify-center cursor-pointer transition-colors"
                title="Tutup Notifikasi"
              >
                <X className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
              </button>
            </div>
          </div>

          {/* Content list */}
          <div className="p-2 sm:p-3 max-h-[280px] sm:max-h-[360px] overflow-y-auto no-scrollbar space-y-1.5 sm:space-y-2">
            {unresolved.length === 0 ? (
              <div className="py-6 sm:py-8 px-3 sm:px-4 text-center">
                <div className="w-10 h-10 sm:w-12 sm:h-12 rounded-xl sm:rounded-2xl bg-emerald-50 text-emerald-600 flex items-center justify-center mx-auto mb-2 shadow-2xs">
                  <CheckCircle2 className="w-5 h-5 sm:w-6 sm:h-6" />
                </div>
                <p className="text-[11px] sm:text-xs font-bold text-[#001E36]">Semua Notifikasi Selesai</p>
                <p className="text-[10px] sm:text-[11px] text-slate-400 mt-1 max-w-[200px] sm:max-w-[220px] mx-auto">
                  Tidak ada shift tertunda, selisih kas, atau anomali yang perlu ditindaklanjuti.
                </p>
              </div>
            ) : (
              unresolved.map((item) => {
                const isShift = item.type === 'shift';
                const isRecon = item.type === 'reconciliation';
                const isCashLimit = item.type === 'cash_limit';

                const badgeColor = isShift
                  ? 'bg-amber-50 text-amber-800 border-amber-200'
                  : isRecon
                  ? 'bg-rose-50 text-rose-800 border-rose-200'
                  : isCashLimit
                  ? 'bg-sky-50 text-[#00529C] border-sky-200'
                  : 'bg-orange-50 text-orange-800 border-orange-200';

                const borderAccent = isShift
                  ? 'border-l-amber-500'
                  : isRecon
                  ? 'border-l-rose-500'
                  : isCashLimit
                  ? 'border-l-[#00529C]'
                  : 'border-l-orange-500';

                const categoryLabel = isShift
                  ? 'Shift Kasir'
                  : isRecon
                  ? 'Selisih Kas'
                  : isCashLimit
                  ? 'Kas Laci'
                  : 'Operasional';

                const CategoryIcon = isShift ? Clock : isRecon ? ReceiptText : isCashLimit ? ShieldAlert : AlertTriangle;

                const nominalLabel = isRecon ? 'Selisih:' : 'Kas Laci:';
                const nominalValue = item.amount
                  ? isRecon && item.amount < 0
                    ? `-${formatIDR(Math.abs(item.amount))}`
                    : formatIDR(item.amount)
                  : null;

                return (
                  <div
                    key={item.id}
                    className={`p-2 sm:p-3 rounded-xl sm:rounded-2xl border-l-3 sm:border-l-4 ${borderAccent} border-y border-r border-slate-200/90 bg-white hover:bg-slate-50/60 transition-all shadow-2xs space-y-1 sm:space-y-1.5`}
                  >
                    <div className="flex items-center justify-between gap-1.5 sm:gap-2">
                      <span className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[9px] sm:text-[10px] font-bold border whitespace-nowrap ${badgeColor}`}>
                        <CategoryIcon className="w-2.5 h-2.5 sm:w-3 sm:h-3 shrink-0" />
                        <span>{categoryLabel}</span>
                      </span>
                      <span className="text-[9px] sm:text-[10px] text-slate-400 font-medium whitespace-nowrap truncate max-w-[130px] sm:max-w-none">
                        {item.outletName} · {item.timestamp}
                      </span>
                    </div>

                    <div>
                      <h5 className="text-[11px] sm:text-xs font-bold text-[#001E36] leading-snug line-clamp-1">{item.title}</h5>
                      <p className="text-[10px] sm:text-[11px] text-slate-600 line-clamp-2 mt-0.5 leading-tight sm:leading-relaxed">
                        {item.description}
                      </p>
                    </div>

                    <div className="pt-1.5 sm:pt-2 border-t border-slate-100 flex items-center justify-between gap-1.5 sm:gap-2">
                      {nominalValue ? (
                        <div className="flex items-center gap-1 min-w-0">
                          <span className="text-[9px] sm:text-[10px] text-slate-400 font-medium">{nominalLabel}</span>
                          <span className={`text-[10px] sm:text-[11px] font-bold tabular-nums px-1 sm:px-1.5 py-0.2 rounded border ${badgeColor}`}>
                            {nominalValue}
                          </span>
                        </div>
                      ) : <div />}

                      <button
                        type="button"
                        onClick={() => {
                          setSelectedAttentionItem(item);
                          setShowNotifications(false);
                        }}
                        className="px-2 py-0.5 sm:px-2.5 sm:py-1 text-[10px] sm:text-[11px] font-bold text-white bg-[#FF6600] hover:bg-[#E55C00] active:scale-95 rounded-md sm:rounded-lg transition-all inline-flex items-center gap-1 shadow-2xs cursor-pointer ml-auto shrink-0"
                      >
                        <span>Tinjau</span>
                        <ArrowUpRight className="w-2.5 h-2.5 sm:w-3.5 sm:h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {/* Footer */}
          {unresolved.length > 0 && (
            <div className="p-2 sm:p-2.5 bg-slate-50 border-t border-slate-100 flex items-center justify-between text-[10px] sm:text-[11px]">
              <span className="text-slate-500 font-medium">
                Menampilkan {unresolved.length} kendala aktif
              </span>
              <button
                type="button"
                onClick={() => {
                  setAttentionItems((prev) => prev.map((a) => ({ ...a, resolved: true })));
                  setShowNotifications(false);
                }}
                className="text-[#FF6600] hover:text-[#E55C00] font-bold cursor-pointer transition-colors"
              >
                Tandai Semua Selesai
              </button>
            </div>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="h-screen w-full max-w-full bg-[#F4F6F9] text-[#001E36] flex flex-col antialiased overflow-hidden">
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
                  {activeNav === 'reports' ? 'Laporan Kas' : activeNav === 'cashiers' ? 'Manajemen Kasir' : activeNav === 'transactions' ? 'Daftar Transaksi' : activeNav === 'settings' ? 'Pengaturan' : `Selamat Pagi, ${firstName}!`}
                </h1>
              )}
            </div>

            {/* Mobile Actions: Notification & Profile Avatar diposisikan di pojok kanan atas pada Mobile */}
            <div className="flex lg:hidden items-center gap-2 shrink-0">
              <div ref={mobileNotificationRef} className="relative">
                <button
                  type="button"
                  onClick={() => setShowNotifications(!showNotifications)}
                  className="w-9 h-9 rounded-full bg-slate-50 hover:bg-slate-100 border border-slate-200 flex items-center justify-center text-slate-600 transition-colors shadow-2xs relative cursor-pointer"
                  aria-label="Notifikasi"
                >
                  <Bell className="w-4 h-4" />
                  {filteredAttention.filter((i) => !i.resolved).length > 0 && (
                    <span className="absolute top-1.5 right-1.5 w-2 h-2 bg-[#FF6600] rounded-full ring-2 ring-white"></span>
                  )}
                </button>

                {showNotifications && renderNotificationPopover()}
              </div>

              <div 
                className="w-9 h-9 rounded-full bg-[#001E36] text-white flex items-center justify-center font-extrabold text-xs shadow-xs border-2 border-white ring-1 ring-slate-200 select-none cursor-pointer shrink-0"
                title={`${displayName} (Owner)`}
              >
                {initials}
              </div>
            </div>
          </div>

          {/* BARIS KEDUA PADA MOBILE / KONTROL FILTER (Row 2 di Mobile, Bersebelahan di Desktop) */}
          <div className="flex items-center justify-between lg:justify-end gap-2 sm:gap-2.5 w-full lg:w-auto">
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

              {/* Searchable Dropdown: Period (Filter Satu-satunya) */}
              <SearchableDropdown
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
              />
            </div>

            {/* Desktop Actions: Notification & Profile Avatar di sisi kanan saat Desktop */}
            <div className="hidden lg:flex items-center gap-2.5 shrink-0">
              <div ref={desktopNotificationRef} className="relative">
                <button
                  type="button"
                  onClick={() => setShowNotifications(!showNotifications)}
                  className="w-9 h-9 rounded-full bg-slate-50 hover:bg-slate-100 border border-slate-200 flex items-center justify-center text-slate-600 transition-colors shadow-2xs relative cursor-pointer"
                  aria-label="Notifikasi"
                >
                  <Bell className="w-4 h-4" />
                  {filteredAttention.filter((i) => !i.resolved).length > 0 && (
                    <span className="absolute top-1.5 right-1.5 w-2 h-2 bg-[#FF6600] rounded-full ring-2 ring-white"></span>
                  )}
                </button>

                {showNotifications && renderNotificationPopover()}
              </div>

              {/* Owner Profile Avatar */}
              <div 
                className="w-9 h-9 rounded-full bg-[#001E36] text-white flex items-center justify-center font-extrabold text-xs shadow-xs border-2 border-white ring-1 ring-slate-200 select-none cursor-pointer shrink-0"
                title={`${displayName} (Owner)`}
              >
                {initials}
              </div>
            </div>
          </div>

        </div>
      </header>

      {/* 2. Main Work Area: Scrollable Content Canvas + Sticky Dock */}
      <div className="flex-1 w-full overflow-y-auto overflow-x-hidden">
        <div className="w-full max-w-full px-4 sm:px-6 lg:px-8 py-5 sm:py-6 flex gap-4 md:gap-5 items-start">
          {/* Adaptive Floating Navigation Rail (84px -> 232px Floating Overlay) */}
          <AdaptiveNavigationRail
            activeNav={activeNav}
            onNavChange={(id) => {
              setActiveNav(id);
            }}
            isMobileOpen={isMobileNavOpen}
            onMobileClose={() => setIsMobileNavOpen(false)}
            onLogout={() => void signOut()}
          />

          {/* Main Dashboard Canvas */}
          <main className="flex-1 min-w-0 max-w-full space-y-5 sm:space-y-6">
            {activeNav === 'settings' ? (
              <SettingsView />
            ) : activeNav === 'reports' ? (
              <CashReportView
                selectedOutletId={selectedOutletId}
                selectedPeriod={selectedPeriod}
                outlets={outlets}
                accounts={accounts}
                navigationContext={navigationContext}
              />
            ) : activeNav === 'analytics' ? (
              <BusinessPerformanceView
                selectedOutletId={selectedOutletId}
                selectedPeriod={selectedPeriod}
                onPeriodChange={(p) => setSelectedPeriod(p)}
                outlets={outlets}
              />
            ) : activeNav === 'transactions' ? (
              <TransactionsView
                transactions={transactions}
                outlets={outlets}
                accounts={accounts}
                selectedOutletId={selectedOutletId}
                selectedPeriod={selectedPeriod}
                navigationContext={navigationContext}
              />
            ) : activeNav === 'cashiers' ? (
              <CashierManagementView
                selectedOutletId={selectedOutletId}
                outlets={outlets}
                navigationContext={navigationContext}
              />
            ) : (
              <>
                {/* 1. PUSAT PERHATIAN OWNER (Tepat setelah Header & Global Filter, Sebelum 4 Kartu KPI) */}
                <OwnerAttentionCenter
                  actionItems={actionItems}
                  monitoringItems={monitoringItems}
                  selectedPeriod={selectedPeriod}
                  onActionUpdate={handleOwnerActionUpdate}
                  onMonitoringUpdate={handleOwnerMonitoringUpdate}
                  onNavigate={handleOwnerNavigate}
                />

                {/* 2. Financial KPI: 4 Kartu Ringkasan (Cash Balance, Digital Balance, Total Transaksi, Estimasi Profit) */}
                <AasthaKpiCards kpis={kpis} />

                {/* 3. Row 1: Business Performance Line Chart (Full Width) */}
                <div className="w-full flex flex-col h-[480px]">
                  <BusinessPerformanceLineChart
                    data7Days={performanceData7Days}
                    data30Days={performanceData30Days}
                  />
                </div>

                {/* Row 2: Komposisi Likuiditas, Transaksi Terbaru & Rekening Operasional / Arus Kas (Sejajar Sempurna Atas & Bawah) */}
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
                  {/* Left & Center: Komposisi Likuiditas (5 cols) & Transaksi Terbaru (7 cols) dalam 8 cols */}
                  <div className="lg:col-span-8 grid grid-cols-1 md:grid-cols-12 gap-5 items-stretch">
                    {/* Donut Chart (Komposisi Likuiditas) */}
                    <div className="md:col-span-5 flex flex-col">
                      <LiquidityDonutChart
                        cashBalance={kpis.cashBalance}
                        digitalBalance={kpis.digitalBalance}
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
                      onQuickAction={(type) => setQuickActionType(type)}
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

      <AttentionActionModal
        item={selectedAttentionItem}
        onClose={() => setSelectedAttentionItem(null)}
        onResolve={handleResolveAttention}
      />

      <QuickActionModal
        actionType={quickActionType}
        accounts={accounts}
        outlets={outlets}
        onClose={() => setQuickActionType(null)}
        onSubmit={handleQuickActionSubmit}
      />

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
