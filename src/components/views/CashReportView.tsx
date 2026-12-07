import React, { useState, useMemo, useRef, useEffect } from 'react';
import { 
  Building2, 
  CreditCard, 
  Download, 
  Printer, 
  FileSpreadsheet, 
  Calendar,
  Wallet, 
  Clock, 
  AlertTriangle, 
  CheckCircle2, 
  ArrowUpRight, 
  ArrowDownLeft, 
  Search, 
  Filter, 
  Store, 
  ChevronRight, 
  ShieldCheck, 
  AlertCircle,
  Hourglass,
  AlarmClock,
  TrendingUp,
  Activity,
  Sparkles,
  ChevronDown,
  Check,
  X,
  Send,
  Eye,
  Globe,
} from 'lucide-react';
import { Outlet, OperationalAccount, ShiftAuditRecord } from '../../types/dashboard';
import { formatIDR, mockShiftAuditRecords, mockAccountMutations } from '../../data/mockData';

interface CashReportViewProps {
  selectedOutletId: string;
  selectedPeriod: string;
  outlets: Outlet[];
  accounts: OperationalAccount[];
  isLoading?: boolean;
  navigationContext?: Record<string, string | number | boolean> | null;
}

export const CashReportView: React.FC<CashReportViewProps> = ({
  selectedOutletId,
  selectedPeriod,
  outlets,
  accounts,
  isLoading = false,
  navigationContext = null,
}) => {
  // Sub-filter internal halaman (HANYA Rekening, Status Audit, & Pencarian - Tanpa Filter Outlet Kedua sesuai Aturan 15)
  const [selectedAccountId, setSelectedAccountId] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'discrepancy' | 'pending' | 'balanced' | 'overdue'>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [activeTab, setActiveTab] = useState<'shifts' | 'global' | 'mutations'>('shifts');

  // State untuk perbaikan audit kas (UI Only Modal & Toast)
  const [remediationModalType, setRemediationModalType] = useState<'discrepancy' | 'overdue' | null>(null);
  const [selectedRemediationAction, setSelectedRemediationAction] = useState<string>('adjust_expense');
  const [remediationNotes, setRemediationNotes] = useState<string>('Ditemukan selisih fisik kas vs pencatatan sistem POS EDC 2 (-Rp 50.000). Tiket investigasi dibuat.');
  const [selectedDetailShift, setSelectedDetailShift] = useState<ShiftAuditRecord | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const shiftsSectionRef = useRef<HTMLDivElement>(null);

  // Handle contextual navigation from Owner Attention Center
  useEffect(() => {
    if (!navigationContext) return;
    if (navigationContext.targetTab) {
      setActiveTab(navigationContext.targetTab as any);
    } else if (navigationContext.tab) {
      setActiveTab(navigationContext.tab as any);
    }
    if (navigationContext.statusFilter) {
      setStatusFilter(navigationContext.statusFilter as any);
    }
    if (navigationContext.shiftId) {
      const shift = mockShiftAuditRecords.find(s => s.id === navigationContext.shiftId);
      if (shift) {
        setSelectedDetailShift(shift);
      }
    }
    if (navigationContext.openRemediation) {
      setRemediationModalType('discrepancy');
    }
    if (navigationContext.cashierName) {
      setSearchQuery(navigationContext.cashierName as string);
    }
  }, [navigationContext]);

  const scrollToShifts = () => {
    if (shiftsSectionRef.current) {
      shiftsSectionRef.current.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const handleStatusButtonClick = (status: 'balanced' | 'discrepancy' | 'pending' | 'overdue') => {
    if (status === 'discrepancy') {
      setStatusFilter('discrepancy');
      setActiveTab('shifts');
      setRemediationModalType('discrepancy');
    } else if (status === 'overdue') {
      setStatusFilter('overdue');
      setActiveTab('shifts');
      setRemediationModalType('overdue');
    } else if (status === 'balanced') {
      setStatusFilter(statusFilter === 'balanced' ? 'all' : 'balanced');
      setActiveTab('shifts');
      scrollToShifts();
    } else if (status === 'pending') {
      setStatusFilter(statusFilter === 'pending' ? 'all' : 'pending');
      setActiveTab('shifts');
      scrollToShifts();
    }
  };

  // State untuk custom interactive popover dropdowns
  const [isAccountDropdownOpen, setIsAccountDropdownOpen] = useState(false);
  const [isStatusDropdownOpen, setIsStatusDropdownOpen] = useState(false);
  const accountDropdownRef = useRef<HTMLDivElement>(null);
  const statusDropdownRef = useRef<HTMLDivElement>(null);

  // Tutup dropdown saat klik di luar area
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      const target = event.target as Node;
      if (accountDropdownRef.current && !accountDropdownRef.current.contains(target)) {
        setIsAccountDropdownOpen(false);
      }
      if (statusDropdownRef.current && !statusDropdownRef.current.contains(target)) {
        setIsStatusDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Identifikasi mode tampilan
  const isAllOutlets = selectedOutletId === 'all';
  const currentOutlet = useMemo(() => {
    if (!selectedOutletId || isAllOutlets) return null;
    return outlets.find((o) => o.id === selectedOutletId) || null;
  }, [selectedOutletId, isAllOutlets, outlets]);

  // Hitung jumlah shift aktual untuk setiap status berdasarkan filter outlet saat ini
  const statusCounts = useMemo(() => {
    const shifts = isAllOutlets 
      ? mockShiftAuditRecords 
      : mockShiftAuditRecords.filter((s) => s.outletId === currentOutlet?.id);
    
    return {
      all: shifts.length,
      discrepancy: shifts.filter((s) => s.status === 'closed' && (s.variance || 0) !== 0).length,
      pending: shifts.filter((s) => s.status === 'open' || s.status === 'overdue').length,
      overdue: shifts.filter((s) => s.status === 'overdue').length,
      balanced: shifts.filter((s) => s.status === 'closed' && s.variance === 0).length,
    };
  }, [isAllOutlets, currentOutlet]);

  // Opsi Status Shift untuk custom dropdown dengan Clean White Minimalist & Elevated Icon Pod
  const statusOptions = [
    { 
      id: 'all' as const, 
      label: 'Semua Status Shift', 
      desc: 'Seluruh rekapitulasi shift kasir',
      icon: <Activity className="w-4 h-4 text-slate-600" />,
      iconPodStyle: 'bg-slate-100 border-slate-200/80 text-slate-600',
      badge: { text: 'Semua', color: 'bg-slate-100 text-slate-600 border-slate-200' }
    },
    { 
      id: 'discrepancy' as const, 
      label: 'Hanya Ada Selisih Kas', 
      desc: 'Terdapat selisih kas fisik vs log POS',
      icon: <AlertTriangle className="w-4 h-4 text-amber-600" />,
      iconPodStyle: 'bg-amber-50 border-amber-200/80 text-amber-600',
      badge: { text: 'Perlu Review', color: 'bg-amber-50 text-amber-700 border-amber-200/80' }
    },
    { 
      id: 'pending' as const, 
      label: 'Shift Belum Ditutup', 
      desc: 'Shift aktif berjalan di gerai',
      icon: <Clock className="w-4 h-4 text-blue-600" />,
      iconPodStyle: 'bg-blue-50 border-blue-200/80 text-blue-600',
      badge: { text: 'Berjalan', color: 'bg-blue-50 text-blue-700 border-blue-200/80' }
    },
    { 
      id: 'overdue' as const, 
      label: 'Shift Terlambat (Overdue)', 
      desc: 'Melewati batas toleransi serah terima',
      icon: <Sparkles className="w-4 h-4 text-orange-600" />,
      iconPodStyle: 'bg-orange-50 border-orange-200/80 text-orange-600',
      badge: { text: 'Overdue', color: 'bg-orange-50 text-orange-700 border-orange-200/80' }
    },
    { 
      id: 'balanced' as const, 
      label: 'Shift Seimbang (Rp 0)', 
      desc: 'Fisik dan log sistem klop',
      icon: <CheckCircle2 className="w-4 h-4 text-emerald-600" />,
      iconPodStyle: 'bg-emerald-50 border-emerald-200/80 text-emerald-600',
      badge: { text: 'Klop', color: 'bg-emerald-50 text-emerald-700 border-emerald-200/80' }
    },
  ];

  const currentStatusObj = useMemo(() => {
    return statusOptions.find((s) => s.id === statusFilter) || statusOptions[0];
  }, [statusFilter]);

  const selectedAccount = useMemo(() => {
    if (selectedAccountId === 'all') return null;
    return accounts.find((a) => a.id === selectedAccountId) || null;
  }, [selectedAccountId, accounts]);

  // Reset filter internal
  const handleResetFilters = () => {
    setSelectedAccountId('all');
    setStatusFilter('all');
    setSearchQuery('');
  };

  const hasActiveFilters = selectedAccountId !== 'all' || statusFilter !== 'all' || searchQuery.trim() !== '';

  // =========================================================================
  // DATA DAN AGREGASI (Bento Model)
  // =========================================================================

  // 1. Data shift terfilter
  const displayShifts = useMemo(() => {
    return mockShiftAuditRecords.filter((s) => {
      // Filter outlet jika mode single outlet
      if (!isAllOutlets && currentOutlet) {
        if (s.outletId !== currentOutlet.id) return false;
      }

      // Filter status
      let matchStatus = true;
      if (statusFilter === 'discrepancy') {
        matchStatus = s.status === 'closed' && (s.variance || 0) !== 0;
      } else if (statusFilter === 'pending') {
        matchStatus = s.status === 'open' || s.status === 'overdue';
      } else if (statusFilter === 'overdue') {
        matchStatus = s.status === 'overdue';
      } else if (statusFilter === 'balanced') {
        matchStatus = s.status === 'closed' && s.variance === 0;
      }

      // Filter pencarian teks
      let matchSearch = true;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        matchSearch = 
          s.cashierName.toLowerCase().includes(q) ||
          s.outletName.toLowerCase().includes(q) ||
          s.shiftName.toLowerCase().includes(q) ||
          s.cashierCode.toLowerCase().includes(q);
      }

      return matchStatus && matchSearch;
    });
  }, [isAllOutlets, currentOutlet, statusFilter, searchQuery]);

  // 2. Data mutasi terfilter
  const displayMutations = useMemo(() => {
    return mockAccountMutations.filter((m) => {
      if (!isAllOutlets && currentOutlet) {
        if (m.outletId !== currentOutlet.id) return false;
      }

      const matchAccount = selectedAccountId === 'all' || m.accountId === selectedAccountId;
      let matchSearch = true;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const outletName = outlets.find((o) => o.id === m.outletId)?.name || '';
        matchSearch = 
          m.refNumber.toLowerCase().includes(q) ||
          m.description.toLowerCase().includes(q) ||
          m.accountName.toLowerCase().includes(q) ||
          outletName.toLowerCase().includes(q);
      }

      return matchAccount && matchSearch;
    });
  }, [isAllOutlets, currentOutlet, selectedAccountId, searchQuery, outlets]);

  // 3. Ringkasan Finansial untuk Bento Grid
  const auditSummary = useMemo(() => {
    if (isAllOutlets) {
      const totalSystemCash = outlets.reduce((acc, o) => acc + o.cashBalance, 0);
      const totalDigitalBalance = accounts.reduce((acc, a) => acc + a.balance, 0);

      const allClosed = mockShiftAuditRecords.filter((s) => s.status === 'closed');
      const totalVariance = allClosed.reduce((acc, s) => acc + (s.variance || 0), 0);
      const totalActualCash = totalSystemCash + totalVariance;

      const totalCashIn = mockShiftAuditRecords.reduce((acc, s) => acc + s.cashIn, 0);
      const totalCashOut = mockShiftAuditRecords.reduce((acc, s) => acc + s.cashOut, 0);
      const totalStartingCash = mockShiftAuditRecords.reduce((acc, s) => acc + s.startingCash, 0);

      const closedBalancedCount = allClosed.filter((s) => s.variance === 0).length;
      const closedDiscrepancyCount = allClosed.filter((s) => (s.variance || 0) !== 0).length;
      const openShiftsCount = mockShiftAuditRecords.filter((s) => s.status === 'open').length;
      const overdueShiftsCount = mockShiftAuditRecords.filter((s) => s.status === 'overdue').length;

      return {
        systemCash: totalSystemCash,
        actualCash: totalActualCash,
        variance: totalVariance,
        hasDiscrepancy: totalVariance !== 0,
        digitalBalance: totalDigitalBalance,
        startingCash: totalStartingCash,
        endingCash: totalSystemCash,
        cashIn: totalCashIn,
        cashOut: totalCashOut,
        netCashflow: totalCashIn - totalCashOut,
        closedBalancedCount,
        closedDiscrepancyCount,
        openShiftsCount,
        overdueShiftsCount,
        totalShifts: mockShiftAuditRecords.length,
      };
    }

    if (!currentOutlet) return null;

    const outletShifts = mockShiftAuditRecords.filter((s) => s.outletId === currentOutlet.id);
    const totalStarting = outletShifts.reduce((acc, s) => acc + s.startingCash, 0);
    const totalCashIn = outletShifts.reduce((acc, s) => acc + s.cashIn, 0);
    const totalCashOut = outletShifts.reduce((acc, s) => acc + s.cashOut, 0);
    const systemCash = currentOutlet.cashBalance;

    const closedShifts = outletShifts.filter((s) => s.status === 'closed');
    const variance = closedShifts.reduce((acc, s) => acc + (s.variance || 0), 0);
    const actualCash = systemCash + variance;

    const closedBalancedCount = closedShifts.filter((s) => s.variance === 0).length;
    const closedDiscrepancyCount = closedShifts.filter((s) => (s.variance || 0) !== 0).length;
    const openShiftsCount = outletShifts.filter((s) => s.status === 'open').length;
    const overdueShiftsCount = outletShifts.filter((s) => s.status === 'overdue').length;

    return {
      systemCash,
      actualCash,
      variance,
      hasDiscrepancy: variance !== 0,
      digitalBalance: currentOutlet.digitalBalance,
      startingCash: totalStarting > 0 ? totalStarting : systemCash * 0.8,
      endingCash: systemCash,
      cashIn: totalCashIn > 0 ? totalCashIn : currentOutlet.todayVolume * 0.55,
      cashOut: totalCashOut > 0 ? totalCashOut : currentOutlet.todayVolume * 0.45,
      netCashflow: totalCashIn - totalCashOut,
      closedBalancedCount,
      closedDiscrepancyCount,
      openShiftsCount,
      overdueShiftsCount,
      totalShifts: outletShifts.length,
    };
  }, [isAllOutlets, currentOutlet, outlets, accounts]);

  // 4. Matriks ringkasan per outlet (Khusus Mode Semua Outlet)
  const outletMatrixData = useMemo(() => {
    return outlets.map((outlet) => {
      const outletShifts = mockShiftAuditRecords.filter((s) => s.outletId === outlet.id);
      const closedShifts = outletShifts.filter((s) => s.status === 'closed');
      const outletVariance = closedShifts.reduce((acc, s) => acc + (s.variance || 0), 0);
      const hasOverdue = outletShifts.some((s) => s.status === 'overdue');
      const hasOpen = outletShifts.some((s) => s.status === 'open');

      return {
        ...outlet,
        variance: outletVariance,
        hasDiscrepancy: outletVariance !== 0,
        hasOverdue,
        hasOpen,
        shiftCount: outletShifts.length,
      };
    });
  }, [outlets]);

  // 5. Data Rekap Global (Konsolidasi Gerai & Performa Kas)
  const globalOutletSummary = useMemo(() => {
    const targetOutlets = isAllOutlets ? outlets : outlets.filter((o) => o.id === selectedOutletId);
    return targetOutlets.map((outlet) => {
      const outletShifts = mockShiftAuditRecords.filter((s) => s.outletId === outlet.id);
      const closedShifts = outletShifts.filter((s) => s.status === 'closed');
      const openShifts = outletShifts.filter((s) => s.status === 'open');
      const overdueShifts = outletShifts.filter((s) => s.status === 'overdue');

      const totalCashIn = outletShifts.reduce((acc, s) => acc + s.cashIn, 0);
      const totalCashOut = outletShifts.reduce((acc, s) => acc + s.cashOut, 0);
      const totalVariance = closedShifts.reduce((acc, s) => acc + (s.variance || 0), 0);
      const openingBalance = outletShifts.reduce((acc, s) => acc + s.startingCash, 0);
      const systemCash = outlet.cashBalance;
      const actualCash = outlet.cashBalance + totalVariance;

      const activeCashier = outletShifts.find((s) => s.status === 'open')?.cashierName 
        || outletShifts[0]?.cashierName 
        || 'Kasir Operasional';

      const currentShiftName = outletShifts.find((s) => s.status === 'open')?.shiftName 
        || (openShifts.length === 0 && closedShifts.length > 0 ? 'Semua Shift Tutup' : 'Shift 1');

      return {
        ...outlet,
        totalShifts: outletShifts.length,
        openCount: openShifts.length,
        closedCount: closedShifts.length,
        overdueCount: overdueShifts.length,
        totalCashIn,
        totalCashOut,
        openingBalance,
        systemCash,
        actualCash,
        variance: totalVariance,
        hasDiscrepancy: totalVariance !== 0,
        activeCashier,
        currentShiftName,
      };
    });
  }, [isAllOutlets, selectedOutletId, outlets]);

  const globalTotals = useMemo(() => {
    return globalOutletSummary.reduce(
      (acc, item) => ({
        systemCash: acc.systemCash + item.systemCash,
        actualCash: acc.actualCash + item.actualCash,
        cashIn: acc.cashIn + item.totalCashIn,
        cashOut: acc.cashOut + item.totalCashOut,
        variance: acc.variance + item.variance,
        totalShifts: acc.totalShifts + item.totalShifts,
        openShifts: acc.openShifts + item.openCount,
        overdueShifts: acc.overdueShifts + item.overdueCount,
      }),
      { systemCash: 0, actualCash: 0, cashIn: 0, cashOut: 0, variance: 0, totalShifts: 0, openShifts: 0, overdueShifts: 0 }
    );
  }, [globalOutletSummary]);

  // Handler Export & Print
  const handleExport = (type: 'pdf' | 'excel' | 'print') => {
    const target = isAllOutlets ? 'Semua Outlet (Konsolidasi)' : currentOutlet?.name || 'Gerai';
    alert(`Laporan kas & rekonsiliasi untuk ${target} berhasil disiapkan dalam format ${type.toUpperCase()}.`);
  };

  // =========================================================================
  // KONDISI 1: OUTLET BELUM DIPILIH SAMA SEKALI (Unselected / Null)
  // Sesuai Aturan 15, jika unselected maka placeholder informatif dimunculkan.
  // =========================================================================
  if (!selectedOutletId) {
    return (
      <div className="w-full py-16 px-4 flex flex-col items-center justify-center text-center animate-in fade-in duration-300">
        <div className="w-20 h-20 squircle-card bento-glass-card flex items-center justify-center text-[#00529C] mb-5 shadow-lg">
          <Building2 className="w-10 h-10" />
        </div>

        <h3 className="text-xl sm:text-2xl font-extrabold text-[#001E36] tracking-tight">
          Pilih Outlet pada Header Terlebih Dahulu
        </h3>
        
        <p className="max-w-xl text-slate-500 text-sm mt-2 leading-relaxed">
          Silakan tentukan gerai fisik atau pilih opsi <strong>Semua Outlet (Konsolidasi)</strong> melalui menu dropdown di bar navigasi atas.
        </p>

        <div className="mt-6 flex items-center gap-2 px-5 py-2.5 bento-pod text-amber-800 text-xs font-semibold shadow-xs">
          <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
          <span>Navigasi: Bar Atas &gt; Pemilih Outlet &gt; Pilih Gerai atau &quot;Semua Outlet&quot;.</span>
        </div>
      </div>
    );
  }

  if (!auditSummary) return null;

  // =========================================================================
  // TAMPILAN BENTO GRID & FROSTED GLASSMORPHISM (BENTUK SQUIRCLE)
  // =========================================================================
  return (
    <div className="relative w-full max-w-full space-y-6 animate-in fade-in duration-300">
      {/* Pendaran Cahaya Ambient Halus (Luminous Ambient Aura) */}
      <div className="absolute inset-0 overflow-hidden pointer-events-none -z-10">
        <div className="absolute -top-12 -right-12 w-96 h-96 bg-gradient-to-br from-[#00529C]/10 via-[#001E36]/5 to-transparent rounded-full blur-3xl" />
        <div className="absolute top-1/2 -left-12 w-80 h-80 bg-gradient-to-tr from-[#FF6600]/8 via-transparent to-transparent rounded-full blur-3xl" />
      </div>

      {/* 1. Executive Deep Navy Hero Banner with Luminous Radial Accents */}
      <div className="relative overflow-hidden squircle-card bg-gradient-to-br from-[#001424] via-[#001E36] to-[#002D52] p-4 sm:p-7 text-white shadow-xl border border-white/10 transition-all">
        {/* Luminous Glow Orbs inside the card */}
        <div className="absolute -top-16 -right-16 w-72 h-72 bg-[#00529C]/35 rounded-full blur-3xl pointer-events-none" />
        <div className="absolute -bottom-16 right-1/4 w-60 h-44 bg-[#FF6600]/18 rounded-full blur-3xl pointer-events-none" />
        <div className="absolute top-0 left-0 w-48 h-48 bg-white/5 rounded-full blur-2xl pointer-events-none" />

        <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-3.5 sm:gap-5">
          <div className="min-w-0">
            {/* Unified Glass Status Dock: Responsif Tanpa Terpotong di Berbagai Ukuran Mobile */}
            <div className="flex flex-wrap items-center gap-1.5 sm:gap-0 sm:inline-flex sm:flex-nowrap sm:divide-x sm:divide-white/10 sm:rounded-full sm:p-0.5 sm:bg-white/[0.08] sm:border sm:border-white/15 sm:backdrop-blur-xl sm:shadow-inner max-w-full">
              {isAllOutlets ? (
                <>
                  {/* Segment 1: Gabungan Semua Gerai */}
                  <div className="flex items-center gap-1.5 sm:gap-2 px-2.5 sm:px-3.5 py-1 sm:py-0.5 text-[10px] sm:text-[11px] font-extrabold text-cyan-300 shrink-0 whitespace-nowrap bg-white/[0.08] sm:bg-transparent backdrop-blur-md sm:backdrop-blur-none border border-white/15 sm:border-0 rounded-full">
                    <span className="relative flex h-1.5 w-1.5 sm:h-2 sm:w-2">
                      <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-cyan-400 opacity-75"></span>
                      <span className="relative inline-flex rounded-full h-1.5 w-1.5 sm:h-2 sm:w-2 bg-cyan-400"></span>
                    </span>
                    <span><span className="hidden sm:inline">Gabungan </span>Semua Gerai</span>
                  </div>

                  {/* Segment 2: Gerai Aktif with Emerald Shield */}
                  <div className="flex items-center gap-1 sm:gap-1.5 px-2.5 sm:px-3.5 py-1 sm:py-0.5 text-[10px] sm:text-xs font-bold text-emerald-300 shrink-0 whitespace-nowrap bg-white/[0.08] sm:bg-transparent backdrop-blur-md sm:backdrop-blur-none border border-white/15 sm:border-0 rounded-full">
                    <ShieldCheck className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-emerald-400" />
                    <span>{outlets.length} Gerai Aktif<span className="hidden sm:inline"> Terhubung</span></span>
                  </div>
                </>
              ) : (
                <>
                  <div className="flex items-center gap-1.5 sm:gap-2 px-2.5 sm:px-3.5 py-1 sm:py-0.5 text-[10px] sm:text-[11px] font-extrabold text-cyan-300 shrink-0 whitespace-nowrap bg-white/[0.08] sm:bg-transparent backdrop-blur-md sm:backdrop-blur-none border border-white/15 sm:border-0 rounded-full">
                    <span className="relative flex h-1.5 w-1.5 sm:h-2 sm:w-2">
                      <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-cyan-400 opacity-75"></span>
                      <span className="relative inline-flex rounded-full h-1.5 w-1.5 sm:h-2 sm:w-2 bg-cyan-400"></span>
                    </span>
                    <span>Gerai Fisik</span>
                  </div>
                  <div className="px-2.5 sm:px-3.5 py-1 sm:py-0.5 text-[10px] sm:text-xs font-mono font-bold text-slate-200 shrink-0 whitespace-nowrap bg-white/[0.08] sm:bg-transparent backdrop-blur-md sm:backdrop-blur-none border border-white/15 sm:border-0 rounded-full">
                    {currentOutlet?.code}
                  </div>
                </>
              )}

              {/* Segment 3: Periode Aktif */}
              <div className="flex items-center gap-1 sm:gap-1.5 px-2.5 sm:px-3.5 py-1 sm:py-0.5 text-[10px] sm:text-xs font-medium text-slate-300 shrink-0 whitespace-nowrap bg-white/[0.08] sm:bg-transparent backdrop-blur-md sm:backdrop-blur-none border border-white/15 sm:border-0 rounded-full">
                <Calendar className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-slate-400" />
                <span><span className="hidden sm:inline">Periode: </span>{selectedPeriod === 'today' ? 'Hari Ini' : selectedPeriod === '7d' ? '7 Hari Terakhir' : '30 Hari Terakhir'}</span>
              </div>
            </div>

            {/* Main Heading: Skala Proporsional 1 Baris */}
            <h2 className="text-lg sm:text-2xl lg:text-3xl font-extrabold text-white tracking-tight mt-2 sm:mt-3 leading-snug truncate">
              {isAllOutlets ? 'Laporan Kas — Semua Gerai' : currentOutlet?.name}
            </h2>
            <p className="text-[11px] sm:text-sm text-slate-300/90 mt-1 sm:mt-1.5 leading-relaxed max-w-2xl font-normal line-clamp-2 sm:line-clamp-none">
              {isAllOutlets 
                ? 'Pantau saldo kas laci, rekening bank BRI, dan kecocokan serah terima shift kasir di semua gerai.'
                : `${currentOutlet?.address} · Kasir Aktif: ${currentOutlet?.activeCashier}`}
            </p>
          </div>

          {/* Action Buttons: Tetap 1 Baris Sejajar Skala Proporsional */}
          <div className="flex items-center gap-1.5 sm:gap-2.5 flex-nowrap w-full sm:w-auto shrink-0 pt-1 md:pt-0">
            <button
              onClick={() => handleExport('excel')}
              className="flex-1 sm:flex-initial justify-center bg-white/10 hover:bg-white/20 active:scale-95 text-white border border-white/20 px-2.5 sm:px-4 py-2 sm:py-2.5 rounded-xl sm:rounded-2xl text-[11px] sm:text-xs font-bold transition-all hover:shadow-md backdrop-blur-md flex items-center gap-1.5 sm:gap-2 cursor-pointer shadow-xs shrink-0"
              title="Unduh laporan dalam format Excel"
            >
              <FileSpreadsheet className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-emerald-400" />
              <span>Excel</span>
            </button>

            <button
              onClick={() => handleExport('pdf')}
              className="flex-1 sm:flex-initial justify-center bg-white/10 hover:bg-white/20 active:scale-95 text-white border border-white/20 px-2.5 sm:px-4 py-2 sm:py-2.5 rounded-xl sm:rounded-2xl text-[11px] sm:text-xs font-bold transition-all hover:shadow-md backdrop-blur-md flex items-center gap-1.5 sm:gap-2 cursor-pointer shadow-xs shrink-0"
              title="Unduh laporan dalam format PDF"
            >
              <Download className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-rose-400" />
              <span>PDF</span>
            </button>

            <button
              onClick={() => handleExport('print')}
              className="flex-[1.3] sm:flex-initial justify-center bg-gradient-to-r from-[#FF6600] to-[#FF7A1C] hover:from-[#E65C00] hover:to-[#FF6600] text-white px-3 sm:px-5 py-2 sm:py-2.5 rounded-xl sm:rounded-2xl text-[11px] sm:text-xs font-extrabold transition-all hover:shadow-lg active:scale-95 flex items-center gap-1.5 sm:gap-2 shadow-md cursor-pointer border border-[#FFA366]/40 shrink-0"
              title="Cetak laporan langsung"
            >
              <Printer className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-white" />
              <span>Cetak Laporan</span>
            </button>
          </div>
        </div>
      </div>

      {/* 2. Elevated Clean Bento Filter Toolbar (Sesuai Aturan 15 - Tanpa Dropdown Outlet Kedua) */}
      <div className="relative z-20 bg-white border border-slate-200/90 shadow-[0_4px_20px_-4px_rgba(0,30,54,0.06),0_1px_3px_rgba(0,0,0,0.03)] rounded-2xl p-3 sm:px-4 sm:py-2.5 flex flex-col md:flex-row md:items-center justify-between gap-3 text-xs">
        {/* Sisi Kiri: Label Toolbar */}
        <div className="flex items-center gap-2 shrink-0">
          <div className="w-7 h-7 rounded-lg bg-[#00529C]/10 text-[#00529C] flex items-center justify-center shrink-0">
            <Filter className="w-3.5 h-3.5 text-[#00529C]" />
          </div>
          <span className="text-xs font-extrabold text-[#001E36] tracking-tight whitespace-nowrap">Filter Laporan</span>
        </div>

        {/* Sisi Kanan: Kluster Kontrol Filter */}
        {/* Pada Mobile: Baris 1 = 2 Dropdown Seimbang (50%-50%), Baris 2 = Search Bar Lebar Penuh */}
        {/* Pada Desktop: Sejajar Rapi Mendatar */}
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 w-full md:w-auto">
          {/* Sub-group Dropdowns: 2 Kolom Seimbang di Mobile */}
          <div className="grid grid-cols-2 gap-2 sm:flex sm:items-center w-full sm:w-auto">
            {/* Custom Popover Dropdown: Rekening Operasional BRI */}
            <div className="relative w-full sm:w-auto" ref={accountDropdownRef}>
              <button
                type="button"
                onClick={() => {
                  setIsAccountDropdownOpen((prev) => !prev);
                  setIsStatusDropdownOpen(false);
                }}
                className={`w-full sm:w-auto flex items-center justify-between gap-2 px-3 py-2 sm:py-1.5 rounded-xl border text-xs font-bold transition-all shadow-2xs cursor-pointer select-none whitespace-nowrap ${
                  selectedAccountId !== 'all'
                    ? 'bg-blue-50/80 border-[#00529C]/40 text-[#00529C] ring-2 ring-[#00529C]/10'
                    : 'bg-slate-50 hover:bg-slate-100/90 border-slate-200 text-[#001E36]'
                }`}
                title="Pilih Rekening Bank"
              >
                <div className="flex items-center gap-1.5 min-w-0">
                  <CreditCard className={`w-3.5 h-3.5 shrink-0 ${selectedAccountId !== 'all' ? 'text-[#00529C]' : 'text-slate-500'}`} />
                  <span className="truncate max-w-[100px] sm:max-w-[140px] text-left">
                    {selectedAccount ? `${selectedAccount.bankName === 'Bank BRI' ? 'BRI' : selectedAccount.bankName} ${selectedAccount.accountType}` : 'Semua Rekening'}
                  </span>
                </div>
                <ChevronDown className={`w-3.5 h-3.5 text-slate-400 transition-transform duration-200 shrink-0 ${isAccountDropdownOpen ? 'rotate-180 text-[#00529C]' : ''}`} />
              </button>

              {/* Custom Popover Menu untuk Rekening */}
              {isAccountDropdownOpen && (
                <div className="absolute left-0 mt-2 w-[calc(100vw-2.5rem)] max-w-xs sm:w-80 bg-white rounded-2xl shadow-xl border border-slate-200/90 p-2 z-50 animate-in fade-in zoom-in-95">
                  {/* Header Menu */}
                  <div className="flex items-center justify-between px-2.5 py-2 border-b border-slate-100 mb-1.5">
                    <div className="flex items-center gap-1.5">
                      <Building2 className="w-3.5 h-3.5 text-[#00529C]" />
                      <p className="text-[11px] font-extrabold text-[#001E36] uppercase tracking-wider">Rekening Operasional</p>
                    </div>
                    <span className="text-[10px] font-bold text-slate-500 bg-slate-100 px-2 py-0.5 rounded-full">
                      {accounts.length} Rekening
                    </span>
                  </div>

                  <div className="flex flex-col gap-1 max-h-60 overflow-y-auto">
                    {/* Opsi Semua Rekening */}
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedAccountId('all');
                        setIsAccountDropdownOpen(false);
                      }}
                      className={`w-full flex items-center justify-between px-2.5 py-2 rounded-xl text-left transition-all duration-150 cursor-pointer ${
                        selectedAccountId === 'all'
                          ? 'bg-blue-50/70 text-[#00529C] font-bold ring-1 ring-[#00529C]/25 shadow-2xs'
                          : 'hover:bg-slate-50 text-slate-700'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${
                          selectedAccountId === 'all' ? 'bg-[#00529C] text-white' : 'bg-slate-100 text-slate-500'
                        }`}>
                          <Building2 className="w-3.5 h-3.5" />
                        </div>
                        <span className="text-xs font-bold truncate">Semua Rekening Operasional</span>
                      </div>
                      {selectedAccountId === 'all' ? (
                        <div className="w-4 h-4 rounded-full bg-[#00529C] text-white flex items-center justify-center shrink-0">
                          <Check className="w-2.5 h-2.5 stroke-[3]" />
                        </div>
                      ) : (
                        <div className="w-4 h-4" />
                      )}
                    </button>

                    <div className="my-0.5 border-t border-slate-100"></div>

                    {/* List Rekening Individual */}
                    {accounts.map((acc) => {
                      const isSelected = selectedAccountId === acc.id;
                      return (
                        <button
                          key={acc.id}
                          type="button"
                          onClick={() => {
                            setSelectedAccountId(acc.id);
                            setIsAccountDropdownOpen(false);
                          }}
                          className={`w-full flex items-center justify-between px-2.5 py-2 rounded-xl text-left transition-all duration-150 cursor-pointer ${
                            isSelected
                              ? 'bg-blue-50/70 text-[#00529C] font-bold ring-1 ring-[#00529C]/25 shadow-2xs'
                              : 'hover:bg-slate-50 text-slate-700'
                          }`}
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <div className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${
                              isSelected ? 'bg-[#00529C] text-white' : 'bg-slate-100 text-slate-500'
                            }`}>
                              <CreditCard className="w-3.5 h-3.5" />
                            </div>
                            <span className="text-xs font-bold truncate">
                              {acc.bankName === 'Bank BRI' ? 'BRI' : acc.bankName} {acc.accountType}
                            </span>
                          </div>
                          {isSelected ? (
                            <div className="w-4 h-4 rounded-full bg-[#00529C] text-white flex items-center justify-center shrink-0">
                              <Check className="w-2.5 h-2.5 stroke-[3]" />
                            </div>
                          ) : (
                            <div className="w-4 h-4" />
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            {/* Custom Popover Dropdown: Status Shift Audit */}
            <div className="relative w-full sm:w-auto" ref={statusDropdownRef}>
              <button
                type="button"
                onClick={() => {
                  setIsStatusDropdownOpen((prev) => !prev);
                  setIsAccountDropdownOpen(false);
                }}
                className={`w-full sm:w-auto flex items-center justify-between gap-1.5 px-3 py-2 sm:py-1.5 rounded-xl border text-xs font-bold transition-all shadow-2xs cursor-pointer select-none whitespace-nowrap ${
                  statusFilter !== 'all'
                    ? 'bg-blue-50/80 border-[#00529C]/40 text-[#00529C] ring-2 ring-[#00529C]/10'
                    : 'bg-slate-50 hover:bg-slate-100/90 border-slate-200 text-[#001E36]'
                }`}
                title="Pilih Status Rekonsiliasi"
              >
                <div className="flex items-center gap-1.5 min-w-0">
                  <div className="shrink-0">{currentStatusObj.icon}</div>
                  <span className="truncate max-w-[90px] sm:max-w-[130px] text-left">
                    {statusFilter === 'all' 
                      ? 'Semua Shift' 
                      : statusFilter === 'discrepancy' 
                      ? 'Ada Selisih' 
                      : statusFilter === 'pending' 
                      ? 'Belum Tutup' 
                      : statusFilter === 'overdue' 
                      ? 'Terlambat' 
                      : 'Kas Cocok'}
                  </span>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <span className="text-[10px] font-mono font-bold px-1.5 py-0.2 rounded-md bg-white border border-slate-200/90 text-slate-500 shadow-2xs">
                    {statusCounts[statusFilter]}
                  </span>
                  <ChevronDown className={`w-3.5 h-3.5 text-slate-400 transition-transform duration-200 shrink-0 ${isStatusDropdownOpen ? 'rotate-180 text-[#00529C]' : ''}`} />
                </div>
              </button>

              {/* Custom Popover Menu untuk Status Shift */}
              {isStatusDropdownOpen && (
                <div className="absolute right-0 mt-2 w-[calc(100vw-2.5rem)] max-w-sm sm:w-[380px] bg-white rounded-2xl shadow-xl border border-slate-200/90 p-2.5 z-50 animate-in fade-in zoom-in-95">
                  {/* Header Menu Popover */}
                  <div className="flex items-center justify-between px-2.5 py-2 border-b border-slate-100 mb-2">
                    <div>
                      <p className="text-[11px] font-extrabold text-[#001E36] uppercase tracking-wider">Status Rekonsiliasi Shift</p>
                      <p className="text-[10px] text-slate-400">Pilih status untuk menyaring audit kas</p>
                    </div>
                    <span className="text-[10px] font-bold text-slate-500 bg-slate-100 px-2 py-0.5 rounded-full">
                      {statusCounts.all} Total Shift
                    </span>
                  </div>

                  {/* List Opsi Status */}
                  <div className="flex flex-col gap-1.5 max-h-72 overflow-y-auto">
                    {statusOptions.map((opt) => {
                      const isSelected = statusFilter === opt.id;
                      const count = statusCounts[opt.id];
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => {
                            setStatusFilter(opt.id);
                            setIsStatusDropdownOpen(false);
                          }}
                          className={`w-full flex items-center justify-between p-2.5 rounded-xl border text-left transition-all duration-150 cursor-pointer ${
                            isSelected
                              ? 'bg-blue-50/60 border-[#00529C] ring-2 ring-[#00529C]/15 shadow-2xs'
                              : 'bg-white hover:bg-slate-50/90 border-slate-200/80 hover:border-slate-300 shadow-2xs'
                          }`}
                        >
                          <div className="flex items-center gap-3 min-w-0 pr-2">
                            <div className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 border ${opt.iconPodStyle}`}>
                              {opt.icon}
                            </div>
                            <div className="min-w-0">
                              <span className={`text-xs font-bold leading-tight block truncate ${isSelected ? 'text-[#00529C]' : 'text-[#001E36]'}`}>
                                {opt.label}
                              </span>
                              <p className="text-[10px] text-slate-400 font-normal leading-tight mt-0.5 truncate">
                                {opt.desc}
                              </p>
                            </div>
                          </div>

                          <div className="flex items-center gap-2 shrink-0">
                            <div className="flex flex-col items-end gap-1">
                              {opt.badge && (
                                <span className={`text-[9px] px-2 py-0.5 rounded-full font-bold border ${opt.badge.color}`}>
                                  {opt.badge.text}
                                </span>
                              )}
                              <span className="text-[10px] font-mono font-semibold text-slate-500 bg-slate-100 px-1.5 py-0.2 rounded-md">
                                {count} Shift
                              </span>
                            </div>
                            {isSelected && (
                              <div className="w-5 h-5 rounded-full bg-[#00529C] text-white flex items-center justify-center shrink-0 ml-1 shadow-2xs">
                                <Check className="w-3 h-3 stroke-[3]" />
                              </div>
                            )}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Input Pencarian: Lebar Penuh di Mobile, Proporsional di Desktop */}
          <div className="relative w-full sm:w-auto shrink-0">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              placeholder="Cari kasir atau nomor referensi..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full sm:w-44 lg:w-52 pl-8 pr-7 py-2 sm:py-1.5 bg-slate-50 hover:bg-slate-100/50 focus:bg-white border border-slate-200 rounded-xl font-medium text-[#001E36] placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-[#00529C]/30 focus:border-[#00529C] text-xs transition-all shadow-2xs"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 p-0.5 rounded cursor-pointer"
                title="Bersihkan pencarian"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>
      </div>

      {/* 3. BENTO GRID MODULAR AREA (Hierarki Asimetris dengan Bentuk Squircle) */}
      <div className="grid grid-cols-1 md:grid-cols-12 gap-5 items-stretch">
        
        {/* MODUL BENTO 1 (DOMINAN 6-KOLOM): Kas Fisik Laci & Audit Rekonsiliasi */}
        <div className="md:col-span-12 lg:col-span-6 bg-white rounded-2xl border border-slate-200/90 shadow-xs hover:shadow-sm transition-all p-5 flex flex-col justify-between">
          <div>
            {/* Header Konsisten: [Ikon + Judul/Subjudul di kiri, Status Badge di kanan] */}
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-8 h-8 rounded-xl bg-[#00529C]/10 text-[#00529C] flex items-center justify-center font-bold shrink-0">
                  <Wallet className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <h3 className="text-sm font-extrabold text-[#001E36] truncate">
                    {isAllOutlets ? 'Total Kas Fisik Seluruh Laci Gerai' : 'Kas Fisik Laci Kasir'}
                  </h3>
                </div>
              </div>

              {auditSummary.hasDiscrepancy ? (
                <span className="text-[11px] font-extrabold text-rose-700 bg-rose-50 border border-rose-200/80 px-2 py-0.5 rounded-md shadow-2xs shrink-0">
                  Ada Selisih Kas
                </span>
              ) : (
                <span className="text-[11px] font-extrabold text-emerald-700 bg-emerald-50 border border-emerald-200/80 px-2 py-0.5 rounded-md shadow-2xs shrink-0">
                  Semua Laci Seimbang
                </span>
              )}
            </div>

            {/* Dua Pod Berdampingan (Sistem POS vs Fisik Terverifikasi) dengan rounded-xl dan border bersih */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mt-4">
              <div className="bg-slate-50/80 border border-slate-200/80 rounded-xl p-3.5">
                <span className="text-[10px] text-slate-500 font-extrabold uppercase tracking-wider block">
                  Tercatat Sistem POS
                </span>
                <span className="text-xl font-extrabold text-[#001E36] tabular-nums block mt-1 tracking-tight">
                  {formatIDR(auditSummary.systemCash)}
                </span>
                <span className="text-[10px] text-slate-400 mt-0.5 block">
                  Data otomatis transaksi kasir
                </span>
              </div>

              <div className="bg-blue-50/40 border border-blue-200/80 rounded-xl p-3.5">
                <span className="text-[10px] text-[#00529C] font-extrabold uppercase tracking-wider block">
                  Fisik Terverifikasi (Shift Ditutup)
                </span>
                <span className="text-xl font-extrabold text-[#00529C] tabular-nums block mt-1 tracking-tight">
                  {formatIDR(auditSummary.actualCash)}
                </span>
                <span className="text-[10px] text-slate-500 mt-0.5 block">
                  Hasil hitung serah terima kas
                </span>
              </div>
            </div>
          </div>

          {/* Footer: Hapus kapsul merah kedua, gunakan teks angka tebal tanpa kotak kapsul pembungkus */}
          <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between text-xs">
            <span className="text-slate-500 font-medium">Akumulasi Selisih Laci:</span>
            <div className="flex items-center gap-2">
              <span className={`text-sm font-extrabold tabular-nums whitespace-nowrap ${
                auditSummary.variance < 0 ? 'text-rose-600' : 'text-emerald-600'
              }`}>
                {auditSummary.variance < 0
                  ? `- ${formatIDR(Math.abs(auditSummary.variance))}`
                  : 'Rp 0 (Seimbang)'}
              </span>
              {auditSummary.variance < 0 && (
                <span className="text-[11px] text-slate-500 font-medium hidden sm:inline">
                  (1 Gerai Perlu Investigasi)
                </span>
              )}
            </div>
          </div>
        </div>

        {/* MODUL BENTO 2 (3-KOLOM): Likuiditas Bank Operasional BRI */}
        <div className="md:col-span-6 lg:col-span-3 bg-white rounded-2xl border border-slate-200/90 shadow-xs hover:shadow-sm transition-all p-5 flex flex-col justify-between">
          <div>
            {/* Header Konsisten: [Ikon + Judul/Subjudul di kiri, Status Badge di kanan] */}
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-8 h-8 rounded-xl bg-[#00529C]/10 text-[#00529C] flex items-center justify-center font-bold shrink-0">
                  <CreditCard className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <h3 className="text-sm font-extrabold text-[#001E36] truncate">
                    Rekening BRI
                  </h3>
                </div>
              </div>
              <span className="text-[10px] font-extrabold text-[#00529C] bg-blue-50 border border-[#00529C]/20 px-2 py-0.5 rounded-md shrink-0 shadow-2xs whitespace-nowrap">
                Sesuai POS
              </span>
            </div>

            {/* Nominal Utama */}
            <div className="mt-3.5">
              <span className="text-[10px] text-slate-400 font-bold uppercase tracking-wider block">
                Total Saldo Digital
              </span>
              <div className="text-2xl font-extrabold text-[#00529C] tabular-nums tracking-tight mt-0.5">
                {formatIDR(auditSummary.digitalBalance)}
              </div>
            </div>

            {/* Rincian Baris Bersih: Hapus kapsul bento-pod, ganti baris teks divide-y divide-slate-100 */}
            <div className="mt-3 divide-y divide-slate-100 text-xs">
              <div className="py-2 flex items-center justify-between">
                <span className="text-slate-500 font-medium">BritAma Bisnis</span>
                <span className="font-extrabold text-[#001E36] tabular-nums whitespace-nowrap">
                  Rp 45.220.500
                </span>
              </div>
              <div className="py-2 flex items-center justify-between">
                <span className="text-slate-500 font-medium">Simpedes Cadangan</span>
                <span className="font-extrabold text-[#001E36] tabular-nums whitespace-nowrap">
                  Rp 23.200.000
                </span>
              </div>
            </div>
          </div>

          {/* Footer Validasi */}
          <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between text-xs">
            <span className="text-slate-500 font-medium">Validasi:</span>
            <span className="font-bold text-slate-700 text-[11px] truncate">Tervalidasi POS &amp; EDC</span>
          </div>
        </div>

        {/* MODUL BENTO 3 (3-KOLOM): Arus Kas Operasional Netto */}
        <div className="md:col-span-6 lg:col-span-3 bg-white rounded-2xl border border-slate-200/90 shadow-xs hover:shadow-sm transition-all p-5 flex flex-col justify-between">
          <div>
            {/* Header Konsisten: [Ikon + Judul/Subjudul di kiri, Status Badge di kanan] */}
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-8 h-8 rounded-xl bg-emerald-500/10 text-emerald-600 flex items-center justify-center font-bold shrink-0">
                  <TrendingUp className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <h3 className="text-sm font-extrabold text-[#001E36] truncate">
                    Arus Kas Harian
                  </h3>
                </div>
              </div>
              <span className="text-[10px] font-extrabold text-emerald-700 bg-emerald-50 border border-emerald-200/80 px-2 py-0.5 rounded-md shrink-0 shadow-2xs whitespace-nowrap">
                Net Positif
              </span>
            </div>

            {/* Rincian Baris Bersih: Hapus kapsul bento-pod, ganti baris teks divide-y divide-slate-100 */}
            <div className="mt-3.5 divide-y divide-slate-100 text-xs">
              <div className="py-2 flex items-center justify-between">
                <span className="text-slate-500 font-medium flex items-center gap-1.5">
                  <ArrowDownLeft className="w-3.5 h-3.5 text-[#00529C] shrink-0" />
                  <span>Kas Masuk</span>
                </span>
                <span className="font-extrabold text-[#00529C] tabular-nums whitespace-nowrap">
                  +{formatIDR(auditSummary.cashIn)}
                </span>
              </div>

              <div className="py-2 flex items-center justify-between">
                <span className="text-slate-500 font-medium flex items-center gap-1.5">
                  <ArrowUpRight className="w-3.5 h-3.5 text-[#FF6600] shrink-0" />
                  <span>Kas Keluar</span>
                </span>
                <span className="font-extrabold text-[#FF6600] tabular-nums whitespace-nowrap">
                  -{formatIDR(auditSummary.cashOut)}
                </span>
              </div>
            </div>

            {/* Dual Progress Bar Tipis: Biru (Kas Masuk) vs Oranye (Kas Keluar) untuk mengisi ruang kosong mengambang */}
            <div className="mt-2.5 pt-2 border-t border-slate-100 space-y-1.5">
              <div className="flex items-center justify-between text-[10px] text-slate-400 font-medium">
                <span>Rasio Masuk / Keluar:</span>
                <span className="font-semibold text-slate-600">
                  {Math.round((auditSummary.cashIn / (auditSummary.cashIn + auditSummary.cashOut || 1)) * 100)}% · {Math.round((auditSummary.cashOut / (auditSummary.cashIn + auditSummary.cashOut || 1)) * 100)}%
                </span>
              </div>
              <div className="h-1.5 w-full bg-slate-100 rounded-full overflow-hidden flex">
                <div 
                  className="bg-[#00529C] h-full transition-all duration-300" 
                  style={{ width: `${Math.round((auditSummary.cashIn / (auditSummary.cashIn + auditSummary.cashOut || 1)) * 100)}%` }} 
                  title={`Kas Masuk: ${Math.round((auditSummary.cashIn / (auditSummary.cashIn + auditSummary.cashOut || 1)) * 100)}%`}
                />
                <div 
                  className="bg-[#FF6600] h-full transition-all duration-300" 
                  style={{ width: `${Math.round((auditSummary.cashOut / (auditSummary.cashIn + auditSummary.cashOut || 1)) * 100)}%` }} 
                  title={`Kas Keluar: ${Math.round((auditSummary.cashOut / (auditSummary.cashIn + auditSummary.cashOut || 1)) * 100)}%`}
                />
              </div>
            </div>
          </div>

          {/* Footer Net Arus Kas */}
          <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between text-xs">
            <span className="text-slate-500 font-medium">Net Arus Kas:</span>
            <span className="font-extrabold text-[#001E36] tabular-nums text-sm whitespace-nowrap">
              +{formatIDR(auditSummary.netCashflow)}
            </span>
          </div>
        </div>
      </div>

      {/* 4. Matriks Komparasi Kas per Gerai (Khusus Mode Semua Outlet - Bento Glass Table) */}
      {isAllOutlets && (
        <div className="bg-white rounded-2xl border border-slate-200/90 shadow-xs overflow-hidden transition-all">
          <div className="px-6 py-4 border-b border-slate-200/80 flex items-center justify-between flex-wrap gap-2">
            <div>
              <h3 className="text-sm font-extrabold text-[#001E36] flex items-center gap-2">
                <Store className="w-4 h-4 text-[#00529C]" />
                <span>Pantauan Kas Laci &amp; Shift Kasir per Gerai</span>
              </h3>
              <p className="text-[11px] text-slate-500 mt-0.5">
                Pantau jumlah uang di laci kasir, kasir yang sedang bertugas, dan kecocokan saldo kas di seluruh gerai.
              </p>
            </div>
            <span className="text-[11px] font-bold text-slate-500 bg-slate-100 border border-slate-200/80 px-2.5 py-1 rounded-md whitespace-nowrap">
              Total {outlets.length} Gerai Aktif
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50/90 text-slate-600 font-extrabold border-b border-slate-200/80">
                <tr>
                  <th className="py-3 px-5 text-left font-extrabold text-slate-600">Nama Gerai &amp; Kode</th>
                  <th className="py-3 px-5 text-left font-extrabold text-slate-600">Kasir Bertugas Saat Ini</th>
                  <th className="py-3 px-5 text-right font-extrabold text-slate-600">Kas Fisik Laci (Sistem)</th>
                  <th className="py-3 px-5 text-left font-extrabold text-slate-600">Status Shift Berjalan</th>
                  <th className="py-3 px-5 text-left font-extrabold text-slate-600">Status Audit Kas</th>
                  <th className="py-3 px-5 text-right font-extrabold text-slate-600">Tindakan</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-slate-700">
                {outletMatrixData.map((outlet) => {
                  return (
                    <tr key={outlet.id} className="hover:bg-slate-50/70 transition-colors">
                      {/* Gerai & Kode */}
                      <td className="py-3.5 px-5 text-left">
                        <div className="font-bold text-[#001E36] flex items-center gap-2">
                          <span className="whitespace-nowrap">{outlet.name}</span>
                          <span className="text-[10px] font-mono px-2 py-0.5 rounded-md bg-slate-100 border border-slate-200/80 text-slate-600 font-semibold whitespace-nowrap shrink-0">
                            {outlet.code}
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-500 truncate max-w-[280px] mt-0.5">
                          {outlet.address}
                        </div>
                      </td>

                      {/* Kasir Aktif */}
                      <td className="py-3.5 px-5 text-left">
                        <div className="font-extrabold text-[#001E36] whitespace-nowrap">{outlet.activeCashier}</div>
                        <div className="text-[10px] text-slate-500 whitespace-nowrap">
                          {outlet.todayTxCount} transaksi hari ini
                        </div>
                      </td>

                      {/* Kas Fisik Laci */}
                      <td className="py-3.5 px-5 text-right">
                        <div className="font-extrabold text-[#001E36] tabular-nums text-sm whitespace-nowrap">
                          {formatIDR(outlet.cashBalance)}
                        </div>
                        <div className="text-[10px] text-slate-400 whitespace-nowrap">
                          Batas Maks: Rp 20.000.000
                        </div>
                      </td>

                      {/* Status Shift Berjalan */}
                      <td className="py-3.5 px-5 text-left">
                        {outlet.shiftStatus === 'overdue' ? (
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium whitespace-nowrap text-rose-700 bg-rose-50 border border-rose-200/80">
                            <AlertTriangle className="w-3.5 h-3.5 text-rose-600 shrink-0" />
                            <span>Overdue</span>
                          </span>
                        ) : outlet.shiftStatus === 'open' ? (
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium whitespace-nowrap text-[#00529C] bg-blue-50 border border-blue-200/80">
                            <Clock className="w-3.5 h-3.5 text-[#00529C] shrink-0" />
                            <span>Shift Aktif</span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium whitespace-nowrap text-slate-700 bg-slate-100 border border-slate-200/80">
                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                            <span>Shift Ditutup</span>
                          </span>
                        )}
                      </td>

                      {/* Status Audit Kas */}
                      <td className="py-3.5 px-5 text-left">
                        {outlet.hasDiscrepancy ? (
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold whitespace-nowrap text-rose-700 bg-rose-50 border border-rose-200/80">
                            <AlertTriangle className="w-3.5 h-3.5 text-rose-600 shrink-0" />
                            <span>{formatIDR(outlet.variance)}</span>
                          </span>
                        ) : outlet.hasOverdue || outlet.hasOpen ? (
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium whitespace-nowrap text-amber-800 bg-amber-50 border border-amber-200/80">
                            <Clock className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                            <span>Menunggu Hitung</span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium whitespace-nowrap text-emerald-700 bg-emerald-50 border border-emerald-200/80">
                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                            <span>Seimbang (Rp 0)</span>
                          </span>
                        )}
                      </td>

                      {/* Tindakan Cepat */}
                      <td className="py-3.5 px-5 text-right">
                        <button
                          onClick={() => {
                            setSearchQuery(outlet.name.split(' ')[1] || outlet.code);
                            setActiveTab('shifts');
                            scrollToShifts();
                          }}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200/90 hover:border-[#00529C]/40 bg-white hover:bg-slate-50 text-xs font-semibold text-[#00529C] hover:text-[#001E36] transition-all shadow-2xs whitespace-nowrap cursor-pointer group"
                          title={`Lihat shift khusus ${outlet.name}`}
                        >
                          <span>Filter Shift</span>
                          <ChevronRight className="w-3.5 h-3.5 text-slate-400 group-hover:text-[#00529C] group-hover:translate-x-0.5 transition-transform" />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* 5. Status Shift Kasir Seluruh Gerai (Clean Modern Bento Pod) */}
      <div className="w-full bg-white border border-slate-200/90 shadow-[0_4px_20px_-4px_rgba(0,30,54,0.06),0_1px_3px_rgba(0,0,0,0.03)] rounded-2xl p-4 sm:px-5 sm:py-3.5 flex flex-col xl:flex-row xl:items-center justify-between gap-4 transition-all">
        {/* Sisi Kiri: Icon Squircle Pod & Header */}
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#001E36] text-white flex items-center justify-center font-bold shrink-0 shadow-sm">
            <Clock className="w-5 h-5 text-slate-100" />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h4 className="text-sm font-extrabold text-[#001E36] tracking-tight">
                Status Shift Kasir
              </h4>
              <span className="text-[10px] font-mono font-bold text-slate-500 bg-slate-100 px-2 py-0.5 rounded-md border border-slate-200/80">
                Total {auditSummary.totalShifts} Shift
              </span>
            </div>
            <p className="text-[11px] text-slate-500 mt-0.5">
              Pantau kecocokan kas laci dan status tutup shift kasir.
            </p>
          </div>
        </div>

        {/* Sisi Kanan: 4 Tombol Status - Elevated Micro-Card with Squircle Icon Pod (Dimensi 20% Lebih Ringkas) */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 w-full xl:w-[440px] shrink-0">
          {/* Tombol 1: Ditutup Seimbang */}
          <button
            type="button"
            onClick={() => handleStatusButtonClick('balanced')}
            className={`group w-full h-8 px-2.5 rounded-lg border text-[11px] font-semibold flex items-center justify-between transition-all duration-150 active:scale-[0.98] cursor-pointer text-left shadow-2xs ${
              statusFilter === 'balanced'
                ? 'bg-emerald-50/80 border-emerald-300 ring-1.5 ring-emerald-500/20 text-emerald-950 font-bold'
                : 'bg-white hover:bg-emerald-50/30 border-slate-200/90 hover:border-emerald-200 text-slate-700 hover:shadow-xs'
            }`}
            title="Filter shift dengan kas laci fisik seimbang"
          >
            <div className="flex items-center gap-1.5 min-w-0">
              <div className="w-5 h-5 rounded-[5px] bg-emerald-50 border border-emerald-200/80 text-emerald-600 flex items-center justify-center shrink-0">
                <ShieldCheck className="w-3.5 h-3.5" />
              </div>
              <span className="truncate">Ditutup Seimbang</span>
            </div>
            <div className="flex items-center gap-1 shrink-0 ml-1">
              <span className="text-[10px] font-mono font-extrabold text-emerald-700 bg-emerald-50/90 border border-emerald-200/60 px-1.5 py-0.5 rounded leading-none">
                {auditSummary.closedBalancedCount} Shift
              </span>
              <ChevronRight className="w-3 h-3 text-slate-400 group-hover:text-emerald-600 group-hover:translate-x-0.5 transition-transform" />
            </div>
          </button>

          {/* Tombol 2: Ada Selisih Audit (Perbaikan Selisih) */}
          <button
            type="button"
            onClick={() => handleStatusButtonClick('discrepancy')}
            className={`group w-full h-8 px-2.5 rounded-lg border text-[11px] font-semibold flex items-center justify-between transition-all duration-150 active:scale-[0.98] cursor-pointer text-left shadow-2xs ${
              statusFilter === 'discrepancy'
                ? 'bg-rose-50/80 border-rose-300 ring-1.5 ring-rose-500/20 text-rose-950 font-bold'
                : 'bg-white hover:bg-rose-50/30 border-slate-200/90 hover:border-rose-200 text-slate-800 hover:shadow-xs'
            }`}
            title="Hubungkan ke perbaikan & investigasi selisih kas fisik"
          >
            <div className="flex items-center gap-1.5 min-w-0">
              <div className="w-5 h-5 rounded-[5px] bg-rose-50 border border-rose-200/80 text-rose-600 flex items-center justify-center shrink-0">
                <AlertCircle className="w-3.5 h-3.5" />
              </div>
              <span className="truncate">Ada Selisih Audit</span>
            </div>
            <div className="flex items-center gap-1 shrink-0 ml-1">
              <span className="text-[10px] font-mono font-extrabold text-rose-700 bg-rose-50/90 border border-rose-200/60 px-1.5 py-0.5 rounded leading-none">
                {auditSummary.closedDiscrepancyCount} Shift
              </span>
              <ChevronRight className="w-3 h-3 text-slate-400 group-hover:text-rose-600 group-hover:translate-x-0.5 transition-transform" />
            </div>
          </button>

          {/* Tombol 3: Belum Ditutup */}
          <button
            type="button"
            onClick={() => handleStatusButtonClick('pending')}
            className={`group w-full h-8 px-2.5 rounded-lg border text-[11px] font-semibold flex items-center justify-between transition-all duration-150 active:scale-[0.98] cursor-pointer text-left shadow-2xs ${
              statusFilter === 'pending'
                ? 'bg-amber-50/80 border-amber-300 ring-1.5 ring-amber-500/20 text-amber-950 font-bold'
                : 'bg-white hover:bg-amber-50/30 border-slate-200/90 hover:border-amber-200 text-slate-700 hover:shadow-xs'
            }`}
            title="Filter shift kasir aktif yang belum serah terima"
          >
            <div className="flex items-center gap-1.5 min-w-0">
              <div className="w-5 h-5 rounded-[5px] bg-amber-50 border border-amber-200/80 text-amber-600 flex items-center justify-center shrink-0">
                <Hourglass className="w-3.5 h-3.5" />
              </div>
              <span className="truncate">Belum Ditutup</span>
            </div>
            <div className="flex items-center gap-1 shrink-0 ml-1">
              <span className="text-[10px] font-mono font-extrabold text-amber-700 bg-amber-50/90 border border-amber-200/60 px-1.5 py-0.5 rounded leading-none">
                {auditSummary.openShiftsCount + auditSummary.overdueShiftsCount} Shift
              </span>
              <ChevronRight className="w-3 h-3 text-slate-400 group-hover:text-amber-600 group-hover:translate-x-0.5 transition-transform" />
            </div>
          </button>

          {/* Tombol 4: Shift Terlambat (Overdue) */}
          <button
            type="button"
            onClick={() => handleStatusButtonClick('overdue')}
            className={`group w-full h-8 px-2.5 rounded-lg border text-[11px] font-semibold flex items-center justify-between transition-all duration-150 active:scale-[0.98] cursor-pointer text-left shadow-2xs ${
              statusFilter === 'overdue'
                ? 'bg-orange-50/80 border-orange-300 ring-1.5 ring-orange-500/20 text-orange-950 font-bold'
                : 'bg-white hover:bg-orange-50/30 border-slate-200/90 hover:border-orange-200 text-slate-800 hover:shadow-xs'
            }`}
            title="Hubungkan ke tindak lanjut shift terlambat ditutup"
          >
            <div className="flex items-center gap-1.5 min-w-0">
              <div className="w-5 h-5 rounded-[5px] bg-orange-50 border border-orange-200/80 text-[#FF6600] flex items-center justify-center shrink-0">
                <AlarmClock className="w-3.5 h-3.5" />
              </div>
              <span className="truncate">Shift Terlambat</span>
            </div>
            <div className="flex items-center gap-1 shrink-0 ml-1">
              <span className="text-[10px] font-mono font-extrabold text-[#E65500] bg-orange-100/90 border border-orange-300/80 px-1.5 py-0.5 rounded leading-none">
                {auditSummary.overdueShiftsCount} Shift
              </span>
              <ChevronRight className="w-3 h-3 text-slate-400 group-hover:text-orange-600 group-hover:translate-x-0.5 transition-transform" />
            </div>
          </button>
        </div>
      </div>

      {/* 6. Tab Navigasi Segmented Glass Capsule */}
      <div ref={shiftsSectionRef} id="audit-table-section" className="squircle-card bento-glass-card overflow-hidden transition-all scroll-mt-6">
        <div className="px-3 sm:px-6 py-2.5 sm:py-3.5 border-b border-slate-200/80 flex flex-col sm:flex-row sm:items-center justify-between gap-2 sm:gap-3">
          {/* Segmented Capsule Control - Compact & Responsive for Mobile */}
          <div className="w-full sm:w-auto inline-flex items-center gap-1 bg-slate-100/90 rounded-xl sm:rounded-2xl p-1 border border-slate-200/70 shadow-2xs overflow-x-auto no-scrollbar">
            <button
              onClick={() => setActiveTab('shifts')}
              className={`px-2.5 sm:px-3.5 py-1.5 sm:py-2 rounded-lg sm:rounded-xl text-[11px] sm:text-xs font-bold sm:font-extrabold whitespace-nowrap shrink-0 transition-all cursor-pointer ${
                activeTab === 'shifts'
                  ? 'bg-[#001E36] text-white bento-glow-navy shadow-sm'
                  : 'text-slate-600 hover:text-[#001E36] hover:bg-slate-200/50'
              }`}
            >
              Rekap Kasir ({displayShifts.length})
            </button>
            <button
              onClick={() => setActiveTab('global')}
              className={`px-2.5 sm:px-3.5 py-1.5 sm:py-2 rounded-lg sm:rounded-xl text-[11px] sm:text-xs font-bold sm:font-extrabold whitespace-nowrap shrink-0 transition-all cursor-pointer ${
                activeTab === 'global'
                  ? 'bg-[#001E36] text-white bento-glow-navy shadow-sm'
                  : 'text-slate-600 hover:text-[#001E36] hover:bg-slate-200/50'
              }`}
            >
              Rekap Global ({globalOutletSummary.length})
            </button>
            <button
              onClick={() => setActiveTab('mutations')}
              className={`px-2.5 sm:px-3.5 py-1.5 sm:py-2 rounded-lg sm:rounded-xl text-[11px] sm:text-xs font-bold sm:font-extrabold whitespace-nowrap shrink-0 transition-all cursor-pointer ${
                activeTab === 'mutations'
                  ? 'bg-[#001E36] text-white bento-glow-navy shadow-sm'
                  : 'text-slate-600 hover:text-[#001E36] hover:bg-slate-200/50'
              }`}
            >
              <span className="hidden sm:inline">Buku Mutasi Rekening Bank</span>
              <span className="sm:hidden">Mutasi Bank</span> ({displayMutations.length})
            </button>
          </div>

          <span className="hidden sm:inline-flex text-[11px] font-semibold text-slate-500 px-3 py-1 rounded-full bento-pod shrink-0">
            {isAllOutlets ? 'Mencakup seluruh gerai aktif' : `Gerai: ${currentOutlet?.name}`}
          </span>
        </div>

        {/* TAB 1: TABEL REKAP SHIFT KASIR */}
        {activeTab === 'shifts' && (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[1200px] text-left text-xs">
              <thead className="bg-slate-100/70 text-slate-600 font-extrabold border-b border-slate-200/80">
                <tr>
                  <th className="py-3 px-5 whitespace-nowrap">Shift &amp; Waktu</th>
                  <th className="py-3 px-5 whitespace-nowrap">Kasir</th>
                  <th className="py-3 px-5 text-left whitespace-nowrap">Saldo Awal</th>
                  <th className="py-3 px-5 text-left whitespace-nowrap">Kas Masuk</th>
                  <th className="py-3 px-5 text-left whitespace-nowrap">Kas Keluar</th>
                  <th className="py-3 px-5 text-left bg-slate-200/40 font-extrabold text-[#001E36] whitespace-nowrap">Saldo Sistem</th>
                  <th className="py-3 px-5 text-left bg-[#00529C]/10 font-extrabold text-[#00529C] whitespace-nowrap">Saldo Aktual Fisik</th>
                  <th className="py-3 px-5 text-center whitespace-nowrap">Status</th>
                  <th className="py-3 px-5 text-left whitespace-nowrap">Catatan</th>
                  <th className="py-3 px-5 text-center whitespace-nowrap">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-slate-700">
                {displayShifts.length === 0 ? (
                  <tr>
                    <td colSpan={10} className="py-10 text-center text-slate-400">
                      Tidak ada rekaman shift yang sesuai dengan filter yang dipilih.
                    </td>
                  </tr>
                ) : (
                  displayShifts.map((shift) => {
                    const isClosed = shift.status === 'closed';

                    return (
                      <tr key={shift.id} className="hover:bg-slate-50/70 transition-colors">
                        {/* Shift & Waktu */}
                        <td className="py-4 px-5 font-bold text-[#001E36] whitespace-nowrap">
                          <div className="text-xs font-bold text-[#001E36] whitespace-nowrap">{shift.shiftName}</div>
                          <div className="text-[11px] text-slate-400 font-normal mt-0.5 whitespace-nowrap">
                            {shift.date} · {shift.startTime} - {shift.endTime}
                          </div>
                        </td>

                        {/* Kasir */}
                        <td className="py-4 px-5 font-bold text-[#001E36] whitespace-nowrap">
                          <div className="text-xs font-bold text-[#001E36] whitespace-nowrap">{shift.cashierName}</div>
                          <div className="text-[11px] font-mono text-slate-400 font-medium whitespace-nowrap">{shift.cashierCode}</div>
                        </td>

                        {/* Saldo Awal */}
                        <td className="py-4 px-5 text-left font-semibold tabular-nums text-slate-600 whitespace-nowrap">
                          {formatIDR(shift.startingCash)}
                        </td>

                        {/* Kas Masuk */}
                        <td className="py-4 px-5 text-left font-extrabold tabular-nums text-[#00529C] whitespace-nowrap">
                          +{formatIDR(shift.cashIn)}
                        </td>

                        {/* Kas Keluar */}
                        <td className="py-4 px-5 text-left font-extrabold tabular-nums text-[#FF6600] whitespace-nowrap">
                          -{formatIDR(shift.cashOut)}
                        </td>

                        {/* Saldo Sistem POS */}
                        <td className="py-4 px-5 text-left font-extrabold tabular-nums text-[#001E36] bg-slate-100/50 whitespace-nowrap">
                          {formatIDR(shift.systemCash)}
                        </td>

                        {/* Saldo Aktual Fisik (Aturan 16) */}
                        <td className="py-4 px-5 text-left font-extrabold tabular-nums text-[#00529C] bg-[#00529C]/5 whitespace-nowrap">
                          {isClosed && shift.actualCash !== null ? (
                            formatIDR(shift.actualCash)
                          ) : (
                            <span className="text-slate-400 text-[11px] font-normal italic whitespace-nowrap">
                              — (Menunggu Hitung Fisik)
                            </span>
                          )}
                        </td>

                        {/* Status */}
                        <td className="py-4 px-5 text-center whitespace-nowrap">
                          {!isClosed ? (
                            <span className="w-[120px] h-7 whitespace-nowrap px-2.5 rounded-full text-xs font-semibold inline-flex items-center justify-center gap-1.5 text-amber-800 bg-amber-500/15 border border-amber-300 shadow-2xs">
                              <Clock className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                              <span>Belum Ditutup</span>
                            </span>
                          ) : shift.variance === 0 ? (
                            <span className="w-[120px] h-7 whitespace-nowrap px-2.5 rounded-full text-xs font-semibold inline-flex items-center justify-center gap-1.5 text-emerald-800 bg-emerald-500/15 border border-emerald-300 shadow-2xs">
                              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                              <span>Seimbang</span>
                            </span>
                          ) : (
                            <span className="w-[120px] h-7 whitespace-nowrap px-2.5 rounded-full text-xs font-semibold inline-flex items-center justify-center gap-1.5 text-rose-800 bg-rose-500/15 border border-rose-300 shadow-2xs">
                              <AlertTriangle className="w-3.5 h-3.5 text-rose-600 shrink-0" />
                              <span>Selisih</span>
                            </span>
                          )}
                        </td>

                        {/* Catatan */}
                        <td className="py-4 px-5 text-left min-w-[200px] max-w-[240px]">
                          <p className="line-clamp-2 text-xs text-slate-600 leading-relaxed" title={shift.notes || undefined}>
                            {shift.notes || '—'}
                          </p>
                          {shift.status === 'closed' && (shift.variance || 0) !== 0 && (
                            <button
                              type="button"
                              onClick={() => setRemediationModalType('discrepancy')}
                              className="mt-1.5 inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 transition-all cursor-pointer shadow-2xs active:scale-95 whitespace-nowrap"
                            >
                              <AlertTriangle className="w-3 h-3 text-rose-600" />
                              <span>Perbaiki Selisih</span>
                            </button>
                          )}
                          {shift.status === 'overdue' && (
                            <button
                              type="button"
                              onClick={() => setRemediationModalType('overdue')}
                              className="mt-1.5 inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold text-orange-700 bg-orange-50 hover:bg-orange-100 border border-orange-200 transition-all cursor-pointer shadow-2xs active:scale-95 whitespace-nowrap"
                            >
                              <Clock className="w-3 h-3 text-orange-600" />
                              <span>Tindak Lanjut</span>
                            </button>
                          )}
                        </td>

                        {/* Kolom Aksi / Lihat Detail */}
                        <td className="py-4 px-5 text-center whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => setSelectedDetailShift(shift)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold text-[#00529C] bg-[#00529C]/10 hover:bg-[#00529C] hover:text-white border border-[#00529C]/20 transition-all cursor-pointer shadow-2xs active:scale-95 whitespace-nowrap"
                            title="Lihat Detail Rekap Audit Kas"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            <span>Lihat Detail</span>
                          </button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        )}

        {/* TAB 2: REKAP KAS GLOBAL (KONSOLIDASI GERAI) */}
        {activeTab === 'global' && (
          <div className="space-y-0">
            {/* KPI Strip Rekap Global */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-4 p-3.5 sm:p-5 bg-slate-50/70 border-b border-slate-200/80">
              <div className="bento-pod rounded-xl p-3 sm:p-3.5 bg-white/80 border border-slate-200/80 shadow-2xs">
                <div className="text-[10px] sm:text-[11px] font-bold text-slate-500 uppercase tracking-wider mb-1 flex items-center justify-between">
                  <span>Gerai Dipantau</span>
                  <Building2 className="w-3.5 h-3.5 text-[#00529C]" />
                </div>
                <div className="text-base sm:text-lg font-black text-[#001E36]">
                  {globalOutletSummary.length} Gerai
                </div>
                <div className="text-[10px] sm:text-[11px] text-slate-500 mt-0.5">
                  {globalTotals.totalShifts} shift tercatat hari ini
                </div>
              </div>

              <div className="bento-pod rounded-xl p-3 sm:p-3.5 bg-white/80 border border-slate-200/80 shadow-2xs">
                <div className="text-[10px] sm:text-[11px] font-bold text-slate-500 uppercase tracking-wider mb-1 flex items-center justify-between">
                  <span>Kas Fisik Konsolidasi</span>
                  <Wallet className="w-3.5 h-3.5 text-emerald-600" />
                </div>
                <div className="text-base sm:text-lg font-black text-emerald-600 tabular-nums">
                  {formatIDR(globalTotals.actualCash)}
                </div>
                <div className="text-[10px] sm:text-[11px] text-slate-500 mt-0.5">
                  Sistem: {formatIDR(globalTotals.systemCash)}
                </div>
              </div>

              <div className="bento-pod rounded-xl p-3 sm:p-3.5 bg-white/80 border border-slate-200/80 shadow-2xs">
                <div className="text-[10px] sm:text-[11px] font-bold text-slate-500 uppercase tracking-wider mb-1 flex items-center justify-between">
                  <span>Arus Kas Masuk</span>
                  <ArrowDownLeft className="w-3.5 h-3.5 text-emerald-600" />
                </div>
                <div className="text-base sm:text-lg font-black text-[#001E36] tabular-nums">
                  +{formatIDR(globalTotals.cashIn)}
                </div>
                <div className="text-[10px] sm:text-[11px] text-slate-500 mt-0.5">
                  Keluar: -{formatIDR(globalTotals.cashOut)}
                </div>
              </div>

              <div className="bento-pod rounded-xl p-3 sm:p-3.5 bg-white/80 border border-slate-200/80 shadow-2xs">
                <div className="text-[10px] sm:text-[11px] font-bold text-slate-500 uppercase tracking-wider mb-1 flex items-center justify-between">
                  <span>Audit Kepatuhan Kas</span>
                  <ShieldCheck className={`w-3.5 h-3.5 ${globalTotals.variance === 0 ? 'text-emerald-600' : 'text-rose-600'}`} />
                </div>
                <div className={`text-base sm:text-lg font-black tabular-nums ${globalTotals.variance === 0 ? 'text-emerald-600' : 'text-rose-600'}`}>
                  {globalTotals.variance === 0 ? 'Seimbang (100%)' : formatIDR(globalTotals.variance)}
                </div>
                <div className="text-[10px] sm:text-[11px] text-slate-500 mt-0.5">
                  {globalTotals.variance === 0 ? 'Kas laci klop dengan fisik' : 'Memerlukan investigasi'}
                </div>
              </div>
            </div>

            {/* Tabel Rekap Global */}
            <div className="overflow-x-auto">
              <table className="w-full min-w-[980px] text-left text-xs">
                <thead className="bg-slate-100/70 text-slate-600 font-extrabold border-b border-slate-200/80">
                  <tr>
                    <th className="py-3 px-5 whitespace-nowrap">Gerai / Lokasi</th>
                    <th className="py-3 px-5 whitespace-nowrap">Kasir Aktif</th>
                    <th className="py-3 px-5 whitespace-nowrap">Shift Operasional</th>
                    <th className="py-3 px-5 text-left whitespace-nowrap">Saldo Awal</th>
                    <th className="py-3 px-5 text-left whitespace-nowrap">Kas Masuk (+)</th>
                    <th className="py-3 px-5 text-left whitespace-nowrap">Kas Keluar (-)</th>
                    <th className="py-3 px-5 text-left bg-slate-200/40 font-extrabold text-[#001E36] whitespace-nowrap">Saldo Sistem</th>
                    <th className="py-3 px-5 text-left bg-[#00529C]/10 font-extrabold text-[#00529C] whitespace-nowrap">Saldo Fisik</th>
                    <th className="py-3 px-5 text-center whitespace-nowrap">Status Selisih</th>
                    <th className="py-3 px-5 text-center whitespace-nowrap">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-slate-700">
                  {globalOutletSummary.map((item) => (
                    <tr key={item.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="py-4 px-5">
                        <div className="font-extrabold text-[#001E36]">{item.name}</div>
                        <div className="text-[10px] text-slate-400 truncate max-w-[200px]">{item.address}</div>
                      </td>
                      <td className="py-4 px-5 font-semibold text-slate-700 whitespace-nowrap">
                        <div className="flex items-center gap-1.5">
                          <div className="w-5 h-5 rounded-full bg-slate-100 text-slate-600 font-bold flex items-center justify-center text-[10px] border border-slate-200">
                            {item.activeCashier.charAt(0)}
                          </div>
                          <span>{item.activeCashier}</span>
                        </div>
                      </td>
                      <td className="py-4 px-5 whitespace-nowrap">
                        <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold ${
                          item.openCount > 0 
                            ? 'bg-blue-50 text-[#00529C] border border-blue-200' 
                            : 'bg-slate-100 text-slate-600 border border-slate-200'
                        }`}>
                          <Clock className="w-2.5 h-2.5" />
                          {item.currentShiftName} ({item.totalShifts} Shift)
                        </span>
                      </td>
                      <td className="py-4 px-5 text-left font-mono font-medium text-slate-600 whitespace-nowrap">
                        {formatIDR(item.openingBalance)}
                      </td>
                      <td className="py-4 px-5 text-left font-mono font-bold text-emerald-600 whitespace-nowrap">
                        +{formatIDR(item.totalCashIn)}
                      </td>
                      <td className="py-4 px-5 text-left font-mono font-bold text-rose-600 whitespace-nowrap">
                        -{formatIDR(item.totalCashOut)}
                      </td>
                      <td className="py-4 px-5 text-left font-mono font-extrabold text-[#001E36] bg-slate-100/50 whitespace-nowrap">
                        {formatIDR(item.systemCash)}
                      </td>
                      <td className="py-4 px-5 text-left font-mono font-extrabold text-[#00529C] bg-[#00529C]/5 whitespace-nowrap">
                        {formatIDR(item.actualCash)}
                      </td>
                      <td className="py-4 px-5 text-center whitespace-nowrap">
                        {item.variance === 0 ? (
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-extrabold bg-emerald-500/15 text-emerald-800 border border-emerald-300">
                            <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                            Seimbang (Rp 0)
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-extrabold bg-rose-500/15 text-rose-800 border border-rose-300">
                            <AlertTriangle className="w-3 h-3 text-rose-600" />
                            Selisih {formatIDR(item.variance)}
                          </span>
                        )}
                      </td>
                      <td className="py-4 px-5 text-center whitespace-nowrap">
                        <button
                          onClick={() => {
                            setActiveTab('shifts');
                            scrollToShifts();
                          }}
                          className="px-2.5 py-1 rounded-lg bg-white border border-slate-200 text-[#00529C] hover:bg-slate-50 font-bold text-[11px] shadow-2xs transition-all inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Eye className="w-3 h-3" />
                          <span>Detail Shift</span>
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* TAB 3: TABEL BUKU MUTASI REKENING BANK */}
        {activeTab === 'mutations' && (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[1000px] text-left text-xs">
              <thead className="bg-slate-100/70 text-slate-600 font-extrabold border-b border-slate-200/80">
                <tr>
                  <th className="py-3 px-5 whitespace-nowrap">Waktu</th>
                  {isAllOutlets && <th className="py-3 px-5 whitespace-nowrap">Gerai Terkait</th>}
                  <th className="py-3 px-5 whitespace-nowrap">No. Referensi</th>
                  <th className="py-3 px-5 whitespace-nowrap">Rekening / Channel</th>
                  <th className="py-3 px-5">Deskripsi Mutasi</th>
                  <th className="py-3 px-5 text-center whitespace-nowrap">Tipe</th>
                  <th className="py-3 px-5 text-left whitespace-nowrap">Nominal</th>
                  <th className="py-3 px-5 text-left whitespace-nowrap">Saldo Berjalan</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-slate-700">
                {displayMutations.length === 0 ? (
                  <tr>
                    <td colSpan={isAllOutlets ? 8 : 7} className="py-10 text-center text-slate-400">
                      Tidak ada mutasi rekening tercatat untuk filter ini.
                    </td>
                  </tr>
                ) : (
                  displayMutations.map((mut) => {
                    const outlet = outlets.find((o) => o.id === mut.outletId);

                    return (
                      <tr key={mut.id} className="hover:bg-slate-50/70 transition-colors">
                        <td className="py-4 px-5 text-slate-500 whitespace-nowrap">
                          {mut.timestamp}
                        </td>

                        {isAllOutlets && (
                          <td className="py-4 px-5 font-bold text-[#001E36] whitespace-nowrap">
                            <span className="text-[11px] px-2 py-0.5 rounded-md bento-pod text-slate-600 font-semibold whitespace-nowrap">
                              {outlet ? outlet.name.replace('Outlet ', '') : 'Semua Gerai'}
                            </span>
                          </td>
                        )}

                        <td className="py-4 px-5 font-mono font-bold text-[#001E36] whitespace-nowrap">
                          {mut.refNumber}
                        </td>

                        <td className="py-4 px-5 whitespace-nowrap">
                          <div className="font-extrabold text-[#001E36]">{mut.accountName}</div>
                          <div className="text-[10px] text-slate-400">{mut.channel}</div>
                        </td>

                        <td className="py-4 px-5 font-medium text-slate-700 min-w-[180px]">
                          {mut.description}
                        </td>

                        <td className="py-4 px-5 text-center whitespace-nowrap">
                          <span className={`whitespace-nowrap px-2.5 py-0.5 rounded-full text-[10px] font-extrabold shadow-2xs ${
                            mut.type === 'credit'
                              ? 'bg-emerald-500/15 text-emerald-800 border border-emerald-300'
                              : 'bg-rose-500/15 text-rose-800 border border-rose-300'
                          }`}>
                            {mut.type === 'credit' ? 'KREDIT (MASUK)' : 'DEBIT (KELUAR)'}
                          </span>
                        </td>

                        <td className={`py-4 px-5 text-left font-extrabold tabular-nums whitespace-nowrap ${
                          mut.type === 'credit' ? 'text-emerald-600' : 'text-[#001E36]'
                        }`}>
                          {mut.type === 'credit' ? '+' : '-'}{formatIDR(mut.amount)}
                        </td>

                        <td className="py-4 px-5 text-left font-extrabold tabular-nums text-[#00529C] whitespace-nowrap">
                          {formatIDR(mut.runningBalance)}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* MODAL DIALOG INVESTIGASI & PERBAIKAN SELISIH KASIR (UI ONLY) */}
      {remediationModalType === 'discrepancy' && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4 animate-in fade-in duration-200">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200/90 w-full max-w-xl overflow-hidden animate-in zoom-in-95 duration-200">
            {/* Header Modal */}
            <div className="px-6 py-4 border-b border-slate-200/80 flex items-center justify-between bg-slate-50/70">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-rose-100 text-rose-700 flex items-center justify-center font-bold border border-rose-200/80 shadow-2xs">
                  <AlertTriangle className="w-5 h-5" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="text-sm font-extrabold text-[#001E36]">
                      Investigasi &amp; Perbaikan Selisih Kas
                    </h3>
                    <span className="text-[10px] font-bold text-rose-700 bg-rose-50 border border-rose-200 px-2 py-0.5 rounded-full">
                      Perlu Tindakan Owner
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    Rekonsiliasi fisik laci kasir vs pencatatan transaksi POS
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setRemediationModalType(null)}
                className="w-8 h-8 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 flex items-center justify-center transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Konten Modal */}
            <div className="p-6 space-y-4 max-h-[75vh] overflow-y-auto">
              {/* Ringkasan Shift Berselisih */}
              <div className="bg-slate-50 rounded-xl p-4 border border-slate-200/80 space-y-3">
                <div className="flex items-center justify-between text-xs">
                  <div>
                    <span className="text-slate-500 block text-[10px] font-bold uppercase tracking-wider">
                      Gerai &amp; Kasir
                    </span>
                    <span className="font-extrabold text-[#001E36]">
                      Outlet Kebayoran Lama (BRT-KL-03)
                    </span>
                    <span className="text-slate-600 block text-[11px]">
                      Kasir: Rian Pratama (KSR-KL-01) — Shift 1 Pagi
                    </span>
                  </div>
                  <div className="text-right">
                    <span className="text-slate-500 block text-[10px] font-bold uppercase tracking-wider">
                      Status Rekonsiliasi
                    </span>
                    <span className="inline-flex items-center gap-1 font-extrabold text-rose-700 text-xs">
                      <AlertTriangle className="w-3.5 h-3.5" />
                      Kurang Rp 50.000
                    </span>
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2 pt-2 border-t border-slate-200/80 text-center">
                  <div className="bg-white p-2 rounded-lg border border-slate-200/70">
                    <span className="text-[10px] text-slate-400 block font-medium">Sistem POS</span>
                    <span className="font-bold text-xs text-[#001E36] tabular-nums">Rp 6.950.000</span>
                  </div>
                  <div className="bg-white p-2 rounded-lg border border-slate-200/70">
                    <span className="text-[10px] text-slate-400 block font-medium">Fisik Laci Kasir</span>
                    <span className="font-bold text-xs text-[#00529C] tabular-nums">Rp 6.900.000</span>
                  </div>
                  <div className="bg-rose-50 p-2 rounded-lg border border-rose-200/80">
                    <span className="text-[10px] text-rose-600 block font-bold">Selisih Kas</span>
                    <span className="font-extrabold text-xs text-rose-700 tabular-nums">- Rp 50.000</span>
                  </div>
                </div>
              </div>

              {/* Pilihan Opsi Tindakan Perbaikan */}
              <div>
                <label className="text-xs font-extrabold text-[#001E36] block mb-2">
                  Pilih Skema Perbaikan &amp; Rekonsiliasi:
                </label>
                <div className="space-y-2">
                  <label className={`flex items-start gap-3 p-3 rounded-xl border text-xs cursor-pointer transition-all ${
                    selectedRemediationAction === 'adjust_expense'
                      ? 'border-[#00529C] bg-blue-50/40 ring-1 ring-[#00529C]'
                      : 'border-slate-200 hover:border-slate-300 bg-white'
                  }`}>
                    <input
                      type="radio"
                      name="remediation_action"
                      checked={selectedRemediationAction === 'adjust_expense'}
                      onChange={() => setSelectedRemediationAction('adjust_expense')}
                      className="mt-0.5 text-[#00529C] focus:ring-[#00529C]"
                    />
                    <div>
                      <span className="font-bold text-[#001E36] block">
                        Koreksi Pembukuan Kas (Beban Selisih Operasional)
                      </span>
                      <span className="text-slate-500 text-[11px] block mt-0.5">
                        Membukukan selisih -Rp 50.000 ke pos beban operasional selisih kas gerai agar saldo laci sinkron dengan kas fisik.
                      </span>
                    </div>
                  </label>

                  <label className={`flex items-start gap-3 p-3 rounded-xl border text-xs cursor-pointer transition-all ${
                    selectedRemediationAction === 'charge_cashier'
                      ? 'border-[#00529C] bg-blue-50/40 ring-1 ring-[#00529C]'
                      : 'border-slate-200 hover:border-slate-300 bg-white'
                  }`}>
                    <input
                      type="radio"
                      name="remediation_action"
                      checked={selectedRemediationAction === 'charge_cashier'}
                      onChange={() => setSelectedRemediationAction('charge_cashier')}
                      className="mt-0.5 text-[#00529C] focus:ring-[#00529C]"
                    />
                    <div>
                      <span className="font-bold text-[#001E36] block">
                        Bebankan ke Kasir Bertugas (Ganti Kasir)
                      </span>
                      <span className="text-slate-500 text-[11px] block mt-0.5">
                        Kekurangan kas akan ditagihkan dan dipotong dari insentif/serah terima kasir Rian Pratama pada shift berikutnya.
                      </span>
                    </div>
                  </label>

                  <label className={`flex items-start gap-3 p-3 rounded-xl border text-xs cursor-pointer transition-all ${
                    selectedRemediationAction === 'investigate_supervisor'
                      ? 'border-[#00529C] bg-blue-50/40 ring-1 ring-[#00529C]'
                      : 'border-slate-200 hover:border-slate-300 bg-white'
                  }`}>
                    <input
                      type="radio"
                      name="remediation_action"
                      checked={selectedRemediationAction === 'investigate_supervisor'}
                      onChange={() => setSelectedRemediationAction('investigate_supervisor')}
                      className="mt-0.5 text-[#00529C] focus:ring-[#00529C]"
                    />
                    <div>
                      <span className="font-bold text-[#001E36] block">
                        Terbitkan Tiket Investigasi ke Supervisor Gerai
                      </span>
                      <span className="text-slate-500 text-[11px] block mt-0.5">
                        Kirim formulir audit ulang fisik dan pemeriksaan log transaksi EDC/POS kepada penanggung jawab gerai.
                      </span>
                    </div>
                  </label>
                </div>
              </div>

              {/* Catatan Investigasi */}
              <div>
                <label className="text-xs font-extrabold text-[#001E36] block mb-1.5">
                  Catatan Rekonsiliasi &amp; Investigasi:
                </label>
                <textarea
                  value={remediationNotes}
                  onChange={(e) => setRemediationNotes(e.target.value)}
                  rows={2}
                  className="w-full text-xs rounded-xl border border-slate-200 p-2.5 focus:border-[#00529C] focus:ring-1 focus:ring-[#00529C] focus:outline-none"
                  placeholder="Tuliskan catatan tindak lanjut..."
                />
              </div>
            </div>

            {/* Footer Modal */}
            <div className="px-6 py-3.5 border-t border-slate-200/80 bg-slate-50/70 flex items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => {
                  setRemediationModalType(null);
                  scrollToShifts();
                }}
                className="text-xs font-bold text-slate-600 hover:text-[#001E36] px-3 py-2 rounded-lg hover:bg-slate-200/50 transition-colors cursor-pointer"
              >
                Lihat di Tabel Shift
              </button>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setRemediationModalType(null)}
                  className="text-xs font-semibold text-slate-600 px-3.5 py-2 rounded-lg border border-slate-300 hover:bg-slate-100 transition-colors cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setRemediationModalType(null);
                    setToastMessage('Perbaikan rekonsiliasi kas selisih -Rp 50.000 berhasil diterapkan secara administratif.');
                    setTimeout(() => setToastMessage(null), 4000);
                  }}
                  className="text-xs font-bold text-white bg-[#00529C] hover:bg-[#003d75] px-4 py-2 rounded-lg shadow-sm transition-all active:scale-95 cursor-pointer flex items-center gap-1.5"
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>Terapkan Perbaikan</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MODAL DIALOG TINDAK LANJUT SHIFT TERLAMBAT (UI ONLY) */}
      {remediationModalType === 'overdue' && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4 animate-in fade-in duration-200">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200/90 w-full max-w-lg overflow-hidden animate-in zoom-in-95 duration-200">
            {/* Header Modal */}
            <div className="px-6 py-4 border-b border-slate-200/80 flex items-center justify-between bg-slate-50/70">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-orange-100 text-[#E65500] flex items-center justify-center font-bold border border-orange-200/80 shadow-2xs">
                  <Clock className="w-5 h-5" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="text-sm font-extrabold text-[#001E36]">
                      Tindak Lanjut Shift Terlambat (Overdue)
                    </h3>
                    <span className="text-[10px] font-bold text-orange-700 bg-orange-50 border border-orange-200 px-2 py-0.5 rounded-full">
                      Terlambat 2 Jam
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    Peringatan disiplin serah terima kasir kas laci
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setRemediationModalType(null)}
                className="w-8 h-8 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 flex items-center justify-center transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Konten Modal */}
            <div className="p-6 space-y-4">
              <div className="bg-slate-50 rounded-xl p-4 border border-slate-200/80 space-y-2 text-xs">
                <div className="flex justify-between">
                  <span className="text-slate-500">Gerai:</span>
                  <span className="font-extrabold text-[#001E36]">Outlet Tebet Raya (BRI-TB-02)</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Kasir:</span>
                  <span className="font-bold text-slate-800">Siti Rahmawati (KSR-TB-01)</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Jadwal Shift:</span>
                  <span className="font-medium text-slate-700">Shift 1 — Pagi (07:00 - 15:00 WIB)</span>
                </div>
                <div className="flex justify-between pt-2 border-t border-slate-200">
                  <span className="text-slate-500">Estimasi Saldo Kas Fisik Sistem:</span>
                  <span className="font-extrabold text-[#001E36] tabular-nums">Rp 8.250.000</span>
                </div>
              </div>

              <div>
                <label className="text-xs font-extrabold text-[#001E36] block mb-2">
                  Tindakan Perbaikan / Resolusi:
                </label>
                <div className="space-y-2 text-xs">
                  <div className="p-3 rounded-xl border border-slate-200 bg-white flex items-center justify-between">
                    <div>
                      <span className="font-bold text-[#001E36] block">Kirim Peringatan Notifikasi Kasir</span>
                      <span className="text-slate-500 text-[11px] block">Kirim pesan pengingat ke aplikasi POS kasir untuk segera tutup shift.</span>
                    </div>
                  </div>
                  <div className="p-3 rounded-xl border border-slate-200 bg-white flex items-center justify-between">
                    <div>
                      <span className="font-bold text-[#001E36] block">Minta Serah Terima Darurat</span>
                      <span className="text-slate-500 text-[11px] block">Tugaskan kasir shift berikutnya mengambil alih laci kas.</span>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Footer Modal */}
            <div className="px-6 py-3.5 border-t border-slate-200/80 bg-slate-50/70 flex items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => {
                  setRemediationModalType(null);
                  scrollToShifts();
                }}
                className="text-xs font-bold text-slate-600 hover:text-[#001E36] px-3 py-2 rounded-lg hover:bg-slate-200/50 transition-colors cursor-pointer"
              >
                Lihat di Tabel Shift
              </button>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setRemediationModalType(null)}
                  className="text-xs font-semibold text-slate-600 px-3.5 py-2 rounded-lg border border-slate-300 hover:bg-slate-100 transition-colors cursor-pointer"
                >
                  Tutup
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setRemediationModalType(null);
                    setToastMessage('Notifikasi peringatan tutup shift berhasil dikirim ke kasir Siti Rahmawati.');
                    setTimeout(() => setToastMessage(null), 4000);
                  }}
                  className="text-xs font-bold text-white bg-[#FF6600] hover:bg-[#e05a00] px-4 py-2 rounded-lg shadow-sm transition-all active:scale-95 cursor-pointer flex items-center gap-1.5"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>Kirim Notifikasi Kasir</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MODAL DETAIL REKAP AUDIT KAS SHIFT */}
      {selectedDetailShift && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 animate-in fade-in duration-200">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200/90 w-full max-w-lg max-h-[90vh] flex flex-col overflow-hidden animate-in zoom-in-95 duration-200">
            {/* Header Modal */}
            <div className="shrink-0 px-4 sm:px-6 py-3.5 sm:py-4 border-b border-slate-200/80 flex items-center justify-between bg-slate-50/80">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-[#00529C]/10 text-[#00529C] flex items-center justify-center font-bold border border-[#00529C]/20 shadow-2xs shrink-0">
                  <Wallet className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <h3 className="text-sm sm:text-base font-extrabold text-[#001E36] tracking-tight truncate">
                    Detail Rekap Audit Kas Shift
                  </h3>
                  <p className="text-[11px] text-slate-500 mt-0.5 truncate">
                    {selectedDetailShift.outletName} · {selectedDetailShift.shiftName}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedDetailShift(null)}
                className="w-8 h-8 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 flex items-center justify-center transition-colors cursor-pointer shrink-0 ml-2"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Konten Modal Scrollable */}
            <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-4">
              {/* Info Kasir & Status Shift Card */}
              <div className="bg-gradient-to-br from-slate-50 to-slate-100/60 rounded-xl p-3.5 sm:p-4 border border-slate-200/90 space-y-2.5">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-10 h-10 rounded-full bg-[#00529C]/10 text-[#00529C] border border-[#00529C]/20 font-black text-sm flex items-center justify-center shrink-0 shadow-2xs">
                      {selectedDetailShift.cashierName.split(' ').map(n => n[0]).slice(0, 2).join('')}
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="font-extrabold text-[#001E36] text-sm truncate">
                          {selectedDetailShift.cashierName}
                        </span>
                        <span className="text-[10px] font-mono font-bold text-slate-500 bg-white px-1.5 py-0.5 rounded border border-slate-200 shadow-2xs">
                          {selectedDetailShift.cashierCode}
                        </span>
                      </div>
                      <span className="text-[11px] text-slate-500 block truncate">
                        Kasir Bertugas · {selectedDetailShift.shiftName.split('(')[0].trim()}
                      </span>
                    </div>
                  </div>

                  <div className="shrink-0 text-right">
                    {selectedDetailShift.status !== 'closed' ? (
                      <span className="whitespace-nowrap px-2.5 py-1 rounded-full text-[11px] font-bold inline-flex items-center gap-1 text-amber-800 bg-amber-500/15 border border-amber-300 shadow-2xs">
                        <Clock className="w-3 h-3 text-amber-600 shrink-0" />
                        <span>Belum Ditutup</span>
                      </span>
                    ) : selectedDetailShift.variance === 0 ? (
                      <span className="whitespace-nowrap px-2.5 py-1 rounded-full text-[11px] font-bold inline-flex items-center gap-1 text-emerald-800 bg-emerald-500/15 border border-emerald-300 shadow-2xs">
                        <CheckCircle2 className="w-3 h-3 text-emerald-600 shrink-0" />
                        <span>Seimbang</span>
                      </span>
                    ) : (
                      <span className="whitespace-nowrap px-2.5 py-1 rounded-full text-[11px] font-bold inline-flex items-center gap-1 text-rose-800 bg-rose-500/15 border border-rose-300 shadow-2xs">
                        <AlertTriangle className="w-3 h-3 text-rose-600 shrink-0" />
                        <span>Ada Selisih</span>
                      </span>
                    )}
                  </div>
                </div>

                <div className="pt-2 border-t border-slate-200/70 flex items-center justify-between text-[11px] text-slate-500">
                  <div className="flex items-center gap-1.5">
                    <Calendar className="w-3.5 h-3.5 text-slate-400" />
                    <span>{selectedDetailShift.date}</span>
                  </div>
                  <div className="flex items-center gap-1.5 font-medium text-slate-700">
                    <Clock className="w-3.5 h-3.5 text-slate-400" />
                    <span>{selectedDetailShift.startTime} - {selectedDetailShift.endTime}</span>
                  </div>
                </div>
              </div>

              {/* Rincian Finansial Kas Shift */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-black text-[#001E36] uppercase tracking-wider flex items-center gap-1.5">
                    <Wallet className="w-3.5 h-3.5 text-[#00529C]" />
                    <span>Rincian Perputaran Kas Laci</span>
                  </h4>
                  <span className="text-[10px] font-bold text-slate-400">
                    Buku Kas Sesi
                  </span>
                </div>

                {/* Mutasi Kas: Saldo Awal, Kas Masuk, Kas Keluar */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <div className="bg-slate-50/80 p-2.5 sm:p-3 rounded-xl border border-slate-200/90 flex sm:flex-col justify-between items-center sm:items-start">
                    <div className="flex items-center gap-1.5 text-slate-500">
                      <span className="w-2 h-2 rounded-full bg-slate-400"></span>
                      <span className="text-[10px] sm:text-[11px] font-bold uppercase tracking-wider">Saldo Awal</span>
                    </div>
                    <span className="font-extrabold text-xs sm:text-sm text-slate-800 tabular-nums sm:mt-1 whitespace-nowrap">
                      {formatIDR(selectedDetailShift.startingCash)}
                    </span>
                  </div>

                  <div className="bg-emerald-50/40 p-2.5 sm:p-3 rounded-xl border border-emerald-200/80 flex sm:flex-col justify-between items-center sm:items-start">
                    <div className="flex items-center gap-1.5 text-emerald-700">
                      <ArrowDownLeft className="w-3 h-3 text-emerald-600" />
                      <span className="text-[10px] sm:text-[11px] font-bold uppercase tracking-wider">Kas Masuk</span>
                    </div>
                    <span className="font-extrabold text-xs sm:text-sm text-emerald-600 tabular-nums sm:mt-1 whitespace-nowrap">
                      +{formatIDR(selectedDetailShift.cashIn)}
                    </span>
                  </div>

                  <div className="bg-rose-50/40 p-2.5 sm:p-3 rounded-xl border border-rose-200/80 flex sm:flex-col justify-between items-center sm:items-start">
                    <div className="flex items-center gap-1.5 text-rose-700">
                      <ArrowUpRight className="w-3 h-3 text-rose-600" />
                      <span className="text-[10px] sm:text-[11px] font-bold uppercase tracking-wider">Kas Keluar</span>
                    </div>
                    <span className="font-extrabold text-xs sm:text-sm text-rose-600 tabular-nums sm:mt-1 whitespace-nowrap">
                      -{formatIDR(selectedDetailShift.cashOut)}
                    </span>
                  </div>
                </div>

                {/* Komparasi Saldo Sistem POS vs Saldo Fisik */}
                <div className="grid grid-cols-2 gap-2 sm:gap-2.5">
                  <div className="bg-slate-100/70 p-3 rounded-xl border border-slate-200/90">
                    <span className="text-[10px] sm:text-[11px] text-slate-500 font-bold uppercase tracking-wider block">
                      Saldo Sistem POS
                    </span>
                    <span className="font-black text-sm sm:text-base text-[#001E36] tabular-nums block mt-1 whitespace-nowrap">
                      {formatIDR(selectedDetailShift.systemCash)}
                    </span>
                    <span className="text-[10px] text-slate-400 block mt-0.5 truncate">
                      Kalkulasi transaksi kasir
                    </span>
                  </div>

                  <div className="bg-blue-50/70 p-3 rounded-xl border border-blue-200/90">
                    <span className="text-[10px] sm:text-[11px] text-[#00529C] font-bold uppercase tracking-wider block">
                      Fisik Terverifikasi
                    </span>
                    <span className="font-black text-sm sm:text-base text-[#00529C] tabular-nums block mt-1 whitespace-nowrap">
                      {selectedDetailShift.actualCash !== null ? formatIDR(selectedDetailShift.actualCash) : '— (Belum Dihitung)'}
                    </span>
                    <span className="text-[10px] text-slate-500 block mt-0.5 truncate">
                      Hasil hitung serah terima kas
                    </span>
                  </div>
                </div>

                {/* Banner Status Selisih Kas */}
                {selectedDetailShift.status === 'closed' ? (
                  <div className={`p-3 rounded-xl border flex items-center justify-between text-xs transition-all ${
                    selectedDetailShift.variance === 0 
                      ? 'bg-emerald-500/10 border-emerald-300/90 text-emerald-950' 
                      : 'bg-rose-500/10 border-rose-300/90 text-rose-950'
                  }`}>
                    <div className="flex items-center gap-2 min-w-0">
                      {selectedDetailShift.variance === 0 ? (
                        <div className="w-6 h-6 rounded-full bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
                          <CheckCircle2 className="w-4 h-4" />
                        </div>
                      ) : (
                        <div className="w-6 h-6 rounded-full bg-rose-100 text-rose-700 flex items-center justify-center shrink-0">
                          <AlertTriangle className="w-4 h-4" />
                        </div>
                      )}
                      <div className="min-w-0">
                        <span className="font-extrabold text-xs block">
                          {selectedDetailShift.variance === 0 ? 'Kas Seimbang (Sesuai POS)' : 'Selisih Kas Ditemukan'}
                        </span>
                        <span className="text-[10px] text-slate-500 block truncate">
                          {selectedDetailShift.variance === 0 ? 'Fisik kas laci klop 100%' : 'Fisik laci berbeda dengan POS'}
                        </span>
                      </div>
                    </div>
                    <span className={`font-black tabular-nums text-sm shrink-0 whitespace-nowrap ${
                      selectedDetailShift.variance === 0 ? 'text-emerald-700' : 'text-rose-700'
                    }`}>
                      {selectedDetailShift.variance === 0 
                        ? 'Rp 0' 
                        : (selectedDetailShift.variance || 0) < 0 
                          ? `- ${formatIDR(Math.abs(selectedDetailShift.variance || 0))}` 
                          : `+ ${formatIDR(selectedDetailShift.variance || 0)}`}
                    </span>
                  </div>
                ) : (
                  <div className="p-3 rounded-xl border border-amber-200/90 bg-amber-50/60 flex items-center justify-between text-xs">
                    <div className="flex items-center gap-2">
                      <div className="w-6 h-6 rounded-full bg-amber-100 text-amber-700 flex items-center justify-center shrink-0">
                        <Clock className="w-4 h-4" />
                      </div>
                      <div>
                        <span className="font-extrabold text-amber-900 text-xs block">
                          Shift Belum Selesai Ditutup
                        </span>
                        <span className="text-[10px] text-amber-700 block">
                          Perhitungan selisih dilakukan saat serah terima
                        </span>
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* Catatan Sesi Shift */}
              <div className="p-3.5 bg-slate-50/80 rounded-xl border border-slate-200/90 text-xs">
                <div className="flex items-center gap-1.5 text-slate-500 font-bold text-[10px] uppercase tracking-wider mb-1.5">
                  <Activity className="w-3 h-3 text-slate-400" />
                  <span>Catatan Sesi Shift</span>
                </div>
                <p className="text-slate-700 leading-relaxed font-medium text-xs bg-white p-2.5 rounded-lg border border-slate-200/60">
                  {selectedDetailShift.notes || 'Tidak ada catatan serah terima yang ditambahkan oleh kasir.'}
                </p>
              </div>
            </div>

            {/* Footer Modal */}
            <div className="shrink-0 px-4 sm:px-6 py-3 sm:py-3.5 border-t border-slate-200/80 bg-slate-50/90 flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => {
                  setToastMessage(`Bukti audit kas ${selectedDetailShift.shiftName} siap dicetak.`);
                  setTimeout(() => setToastMessage(null), 3000);
                }}
                className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-700 hover:text-[#001E36] px-3 py-2 rounded-xl bg-white border border-slate-200 shadow-2xs hover:bg-slate-100 transition-all cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5 text-slate-500" />
                <span className="hidden sm:inline">Cetak Lembar Audit</span>
                <span className="sm:hidden">Cetak</span>
              </button>

              <div className="flex items-center gap-2">
                {selectedDetailShift.status === 'closed' && (selectedDetailShift.variance || 0) !== 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedDetailShift(null);
                      setRemediationModalType('discrepancy');
                    }}
                    className="text-xs font-bold text-white bg-rose-600 hover:bg-rose-700 px-3.5 py-2 rounded-xl transition-all cursor-pointer shadow-xs flex items-center gap-1.5 active:scale-95"
                  >
                    <AlertTriangle className="w-3.5 h-3.5" />
                    <span>Perbaiki Selisih</span>
                  </button>
                )}
                {selectedDetailShift.status === 'overdue' && (
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedDetailShift(null);
                      setRemediationModalType('overdue');
                    }}
                    className="text-xs font-bold text-white bg-[#FF6600] hover:bg-[#e05a00] px-3.5 py-2 rounded-xl transition-all cursor-pointer shadow-xs flex items-center gap-1.5 active:scale-95"
                  >
                    <Clock className="w-3.5 h-3.5" />
                    <span>Tindak Lanjut</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setSelectedDetailShift(null)}
                  className="text-xs font-bold text-slate-700 bg-white hover:bg-slate-100 px-4 py-2 rounded-xl border border-slate-300 shadow-2xs transition-all cursor-pointer"
                >
                  Tutup
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TOAST FEEDBACK NOTIFICATION (UI ONLY) */}
      {toastMessage && (
        <div className="fixed bottom-6 right-6 z-50 bg-[#001E36] text-white px-4 py-3 rounded-xl shadow-2xl border border-slate-700 flex items-center gap-3 text-xs font-semibold animate-in slide-in-from-bottom-3 duration-200">
          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>{toastMessage}</span>
          <button 
            type="button"
            onClick={() => setToastMessage(null)}
            className="ml-2 text-slate-400 hover:text-white transition-colors cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
    </div>
  );
};
