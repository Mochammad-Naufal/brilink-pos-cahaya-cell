import React, { useState, useMemo, useRef, useEffect } from 'react';
import { 
  Search, 
  Filter, 
  Calendar, 
  Building2, 
  User, 
  CreditCard, 
  AlertTriangle, 
  CheckCircle2, 
  AlertCircle, 
  Clock, 
  ArrowUpRight, 
  ArrowDownLeft, 
  Copy, 
  Check, 
  Eye, 
  EyeOff, 
  X, 
  ChevronRight, 
  ChevronLeft, 
  Printer, 
  Download, 
  RotateCw, 
  Layers, 
  ShieldCheck, 
  ArrowRightLeft, 
  HelpCircle,
  FileSpreadsheet,
  ExternalLink,
  SlidersHorizontal,
  ChevronDown,
  Info,
  Receipt
} from 'lucide-react';
import { Transaction, Outlet, OperationalAccount } from '../../types/dashboard';
import { formatIDR } from '../../data/mockData';
import { SearchableDropdown, DropdownOption } from '../SearchableDropdown';

interface TransactionsViewProps {
  transactions: Transaction[];
  outlets: Outlet[];
  accounts: OperationalAccount[];
  selectedOutletId?: string;
  selectedPeriod?: string;
  isLoading?: boolean;
  navigationContext?: Record<string, string | number | boolean> | null;
}

export const TransactionsView: React.FC<TransactionsViewProps> = ({
  transactions,
  outlets,
  accounts,
  selectedOutletId = 'all',
  selectedPeriod = '7d',
  isLoading = false,
  navigationContext = null,
}) => {
  // Search & Basic Filter States
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [isSearchDropdownOpen, setIsSearchDropdownOpen] = useState<boolean>(false);
  const searchContainerRef = useRef<HTMLDivElement>(null);

  // Close search dropdown on click outside
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (searchContainerRef.current && !searchContainerRef.current.contains(e.target as Node)) {
        setIsSearchDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Compute search dropdown suggestions based on active query
  const searchSuggestions = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    if (!q) return { matchingCashiers: [], matchingServices: [], matchingCustomers: [], matchingTxs: [] };

    // Matching cashiers
    const matchingCashiers = Array.from(
      new Set(transactions.map(t => t.cashierName).filter(name => name.toLowerCase().includes(q)))
    ).slice(0, 3);

    // Matching services
    const matchingServices = Array.from(
      new Set(transactions.map(t => t.serviceName).filter(s => s.toLowerCase().includes(q)))
    ).slice(0, 3);

    // Matching customers
    const matchingCustomers = Array.from(
      new Set(transactions.map(t => t.customerName).filter(c => !!c && c.toLowerCase().includes(q)))
    ).slice(0, 3);

    // Matching transactions (top 5)
    const matchingTxs = transactions.filter(t => {
      const matchesId = t.id.toLowerCase().includes(q);
      const matchesRef = t.refNumber.toLowerCase().includes(q);
      const matchesDest = (t.destinationAccount || '').toLowerCase().includes(q);
      const matchesCustomer = (t.customerName || '').toLowerCase().includes(q);
      const matchesCashier = t.cashierName.toLowerCase().includes(q);
      const matchesService = t.serviceName.toLowerCase().includes(q);
      const matchesOutlet = t.outletName.toLowerCase().includes(q);
      return matchesId || matchesRef || matchesDest || matchesCustomer || matchesCashier || matchesService || matchesOutlet;
    }).slice(0, 5);

    return { matchingCashiers, matchingServices, matchingCustomers, matchingTxs };
  }, [searchQuery, transactions]);

  // Dropdown Filter States (Kasir, Jenis Layanan, Status, Rekening)
  const [selectedCashier, setSelectedCashier] = useState<string>('all');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [selectedStatus, setSelectedStatus] = useState<string>('all');
  const [selectedAccount, setSelectedAccount] = useState<string>('all');

  // Advanced Investigation Filters
  const [onlyRapidRepeat, setOnlyRapidRepeat] = useState<boolean>(false);
  const [onlyNeedsAudit, setOnlyNeedsAudit] = useState<boolean>(false);
  const [showAdvancedFilters, setShowAdvancedFilters] = useState<boolean>(false);
  const [highlightedGroupId, setHighlightedGroupId] = useState<string | null>(null);

  // Side-Over Drawer Detail State
  const [activeDrawerTx, setActiveDrawerTx] = useState<Transaction | null>(null);

  // Handle contextual navigation from Owner Attention Center
  useEffect(() => {
    if (!navigationContext) return;
    const targetRef = navigationContext.txRef as string | undefined;
    const targetId = navigationContext.txId as string | undefined;
    if (targetRef || targetId) {
      const found = transactions.find(t => 
        (targetRef && t.refNumber.toLowerCase() === targetRef.toLowerCase()) ||
        (targetId && t.id.toLowerCase() === targetId.toLowerCase())
      );
      if (found) {
        if (navigationContext.openDetail) {
          setActiveDrawerTx(found);
        }
        setSearchQuery(found.refNumber);
      }
    }
    if (navigationContext.statusFilter) {
      setSelectedStatus(navigationContext.statusFilter as string);
    }
    if (navigationContext.cashierName) {
      setSelectedCashier(navigationContext.cashierName as string);
    }
  }, [navigationContext, transactions]);

  // Masking states: store unmasked transaction IDs
  const [unmaskedAccounts, setUnmaskedAccounts] = useState<Record<string, boolean>>({});
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Simulation Modals
  const [showExportModal, setShowExportModal] = useState<boolean>(false);
  const [showPrintModal, setShowPrintModal] = useState<boolean>(false);
  const [auditNotesSubmitted, setAuditNotesSubmitted] = useState<Record<string, string>>({});
  const [isAuditing, setIsAuditing] = useState<boolean>(false);
  const [auditInputNote, setAuditInputNote] = useState<string>('');

  // Active labels synced from Header Dashboard
  const activeOutletLabel = useMemo(() => {
    if (selectedOutletId === 'all') return 'Semua Outlet (4 Gerai)';
    const found = outlets.find(o => o.id === selectedOutletId);
    return found ? found.name : 'Semua Outlet';
  }, [outlets, selectedOutletId]);

  const activePeriodLabel = useMemo(() => {
    switch (selectedPeriod) {
      case 'today': return 'Hari Ini (11 Okt)';
      case '7d': return '7 Hari Terakhir';
      case '30d': return '30 Hari Terakhir';
      case 'custom': return 'Rentang Kustom';
      case 'all': return 'Semua Periode';
      default: return '7 Hari Terakhir';
    }
  }, [selectedPeriod]);

  // Copy helper
  const handleCopy = (text: string, id: string) => {
    navigator.clipboard?.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  // Toggle mask helper
  const toggleMask = (id: string) => {
    setUnmaskedAccounts(prev => ({
      ...prev,
      [id]: !prev[id]
    }));
  };

  // Account string formatter (Unmasked / Visible by default)
  const formatAccountDisplay = (accountNum?: string, isUnmasked = true) => {
    if (!accountNum) return '-';
    if (isUnmasked) return accountNum;
    const clean = accountNum.trim();
    if (clean.length <= 8) return clean;
    const start = clean.slice(0, 4).replace(/-+$/, '');
    const end = clean.slice(-4).replace(/^-+/, '');
    return `${start}-****-${end}`;
  };

  // Unique lists for dropdowns
  const uniqueCashiers = useMemo(() => {
    const set = new Set<string>();
    transactions.forEach(t => {
      if (t.cashierName) set.add(t.cashierName);
    });
    return Array.from(set);
  }, [transactions]);

  // Dropdown options matching the search/floating style of header dropdowns
  const cashierOptions: DropdownOption[] = useMemo(() => [
    { id: 'all', label: `Semua Kasir (${uniqueCashiers.length})` },
    ...uniqueCashiers.map(c => ({
      id: c,
      label: c,
      sublabel: 'Kasir Gerai BRILink'
    }))
  ], [uniqueCashiers]);

  const serviceOptions: DropdownOption[] = useMemo(() => [
    { id: 'all', label: 'Semua Jenis Layanan' },
    { id: 'transfer', label: 'Transfer (BRI & Antar-Bank)', sublabel: 'Layanan Kirim Uang' },
    { id: 'tarik_tunai', label: 'Tarik Tunai Kartu Debit', sublabel: 'Penarikan Kasir' },
    { id: 'setor_tunai', label: 'Setor Tunai Tabungan', sublabel: 'Setoran Tunai' },
    { id: 'pln', label: 'PLN Pascabayar/Token', sublabel: 'Tagihan Listrik' },
    { id: 'bpjs', label: 'BPJS Kesehatan', sublabel: 'Iuran JKN' },
    { id: 'pulsa', label: 'Pulsa & Paket Data', sublabel: 'Voucher Telekomunikasi' },
    { id: 'qris', label: 'Pembayaran QRIS', sublabel: 'QR Merchant' },
  ], []);



  const accountOptions: DropdownOption[] = useMemo(() => [
    { id: 'all', label: 'Semua Rekening Operasional' },
    ...accounts.map(a => ({
      id: a.id,
      label: a.accountType,
      sublabel: a.maskedNumber,
      badge: a.bankName
    }))
  ], [accounts]);

  // Filtered dataset
  const filteredTransactions = useMemo(() => {
    return transactions.filter(t => {
      // 1. Search Query
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim();
        const matchesId = t.id.toLowerCase().includes(q);
        const matchesRef = t.refNumber.toLowerCase().includes(q);
        const matchesDest = (t.destinationAccount || '').toLowerCase().includes(q);
        const matchesCust = (t.customerName || '').toLowerCase().includes(q);
        const matchesCashier = t.cashierName.toLowerCase().includes(q);
        const matchesService = t.serviceName.toLowerCase().includes(q);
        const matchesOutlet = t.outletName.toLowerCase().includes(q);
        const matchesNotes = (t.notes || '').toLowerCase().includes(q);
        if (!matchesId && !matchesRef && !matchesDest && !matchesCust && !matchesCashier && !matchesService && !matchesOutlet && !matchesNotes) {
          return false;
        }
      }

      // 2. Outlet filter (Mengikuti Header Dashboard)
      if (selectedOutletId !== 'all' && t.outletId !== selectedOutletId) {
        return false;
      }

      // 3. Cashier filter
      if (selectedCashier !== 'all' && t.cashierName !== selectedCashier) {
        return false;
      }

      // 4. Category filter
      if (selectedCategory !== 'all' && t.category !== selectedCategory) {
        return false;
      }

      // 5. Status filter
      if (selectedStatus !== 'all') {
        if (selectedStatus === 'needs_audit') {
          if (!t.needsAudit && !t.rapidRepeat) return false;
        } else if (t.status !== selectedStatus) {
          return false;
        }
      }

      // 6. Operational Account filter
      if (selectedAccount !== 'all' && t.operationalAccountId !== selectedAccount) {
        return false;
      }

      // 7. Date / Period Filter (Mengikuti Header Dashboard)
      if (selectedPeriod === 'today' && t.date !== '11 Okt 2026') return false;
      if (selectedPeriod === 'yesterday' && t.date !== '10 Okt 2026') return false;
      if (selectedPeriod === '7d' && !['11 Okt 2026', '10 Okt 2026', '09 Okt 2026'].includes(t.date || '')) return false;

      // 8. Advanced: Only Rapid Repeat (< 1 min)
      if (onlyRapidRepeat && !t.rapidRepeat) return false;

      // 9. Advanced: Only Needs Audit
      if (onlyNeedsAudit && !t.needsAudit) return false;

      // 10. Specific Highlight Group Filter (if user clicked sister transaction)
      if (highlightedGroupId && t.rapidRepeat?.groupId !== highlightedGroupId) {
        return false;
      }

      return true;
    });
  }, [
    transactions, 
    searchQuery, 
    selectedOutletId, 
    selectedCashier, 
    selectedCategory, 
    selectedStatus, 
    selectedAccount, 
    selectedPeriod, 
    onlyRapidRepeat, 
    onlyNeedsAudit,
    highlightedGroupId
  ]);

  // Group filtered transactions by date (Pengelompokan Tanggal Transaksi)
  const groupedTransactions = useMemo(() => {
    const groups: { date: string; transactions: Transaction[] }[] = [];
    const dateMap = new Map<string, Transaction[]>();

    filteredTransactions.forEach((tx) => {
      const d = tx.date || '11 Okt 2026';
      if (!dateMap.has(d)) {
        const list: Transaction[] = [];
        dateMap.set(d, list);
        groups.push({ date: d, transactions: list });
      }
      dateMap.get(d)!.push(tx);
    });

    return groups;
  }, [filteredTransactions]);

  // Base filtered transactions (respects search, outlet header, cashier, category, account, period header, but NOT selectedStatus)
  // Ini menjaga agar angka metrik pada 4 kartu KPI tetap stabil dan informatif saat salah satu kartu diklik untuk filter
  const baseTransactionsForKpi = useMemo(() => {
    return transactions.filter((t) => {
      // 1. Search query
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim();
        const matchesId = t.id.toLowerCase().includes(q);
        const matchesRef = (t.refNumber || '').toLowerCase().includes(q);
        const matchesDest = (t.destinationAccount || '').toLowerCase().includes(q);
        const matchesCust = (t.customerName || '').toLowerCase().includes(q);
        const matchesCashier = t.cashierName.toLowerCase().includes(q);
        const matchesService = t.serviceName.toLowerCase().includes(q);
        const matchesOutlet = t.outletName.toLowerCase().includes(q);
        const matchesNotes = (t.notes || '').toLowerCase().includes(q);
        if (!matchesId && !matchesRef && !matchesDest && !matchesCust && !matchesCashier && !matchesService && !matchesOutlet && !matchesNotes) {
          return false;
        }
      }

      // 2. Outlet filter (Mengikuti Header Dashboard)
      if (selectedOutletId !== 'all' && t.outletId !== selectedOutletId) return false;

      // 3. Cashier filter
      if (selectedCashier !== 'all' && t.cashierName !== selectedCashier) return false;

      // 4. Category filter
      if (selectedCategory !== 'all' && t.category !== selectedCategory) return false;

      // 6. Operational Account filter
      if (selectedAccount !== 'all' && t.operationalAccountId !== selectedAccount) return false;

      // 7. Date / Period Filter (Mengikuti Header Dashboard)
      if (selectedPeriod === 'today' && t.date !== '11 Okt 2026') return false;
      if (selectedPeriod === 'yesterday' && t.date !== '10 Okt 2026') return false;
      if (selectedPeriod === '7d' && !['11 Okt 2026', '10 Okt 2026', '09 Okt 2026'].includes(t.date || '')) return false;

      return true;
    });
  }, [
    transactions,
    searchQuery,
    selectedOutletId,
    selectedCashier,
    selectedCategory,
    selectedAccount,
    selectedPeriod
  ]);

  // Metrics for 2 Summary Cards & Status Dropdown
  const kpiData = useMemo(() => {
    let totalCount = baseTransactionsForKpi.length;
    let totalVolume = baseTransactionsForKpi.reduce((acc, curr) => acc + (curr.amount || 0), 0);
    let successCount = baseTransactionsForKpi.filter((t) => t.status === 'sukses').length;
    let needsAuditCount = baseTransactionsForKpi.filter((t) => t.needsAudit || t.rapidRepeat).length;
    let pendingCount = baseTransactionsForKpi.filter((t) => t.status === 'proses').length;
    let failedCount = baseTransactionsForKpi.filter((t) => t.status === 'gagal').length;

    return { totalCount, totalVolume, successCount, needsAuditCount, pendingCount, failedCount };
  }, [baseTransactionsForKpi]);

  // Dropdown Options: Status Transaksi dengan Format Perbandingan Angka (misal 2/10 atau 10/10)
  const statusOptions: DropdownOption[] = useMemo(() => [
    { 
      id: 'all', 
      label: 'Semua Status', 
      badge: `${kpiData.totalCount}/${kpiData.totalCount}`,
      sublabel: 'Tampilkan seluruh status'
    },
    { 
      id: 'sukses', 
      label: 'Sukses (Berhasil)', 
      sublabel: 'Transaksi normal terverifikasi', 
      badge: `${kpiData.successCount}/${kpiData.totalCount}` 
    },
    { 
      id: 'needs_audit', 
      label: 'Perlu Pemeriksaan / Berulang', 
      sublabel: 'Perlu verifikasi atau jeda <1 menit', 
      badge: `${kpiData.needsAuditCount}/${kpiData.totalCount}` 
    },
    { 
      id: 'proses', 
      label: 'Dalam Proses (Pending)', 
      sublabel: 'Menunggu konfirmasi bank/kliring', 
      badge: `${kpiData.pendingCount}/${kpiData.totalCount}` 
    },
    { 
      id: 'gagal', 
      label: 'Gagal / Dibatalkan', 
      sublabel: 'Transaksi dibatalkan sistem/kasir', 
      badge: `${kpiData.failedCount}/${kpiData.totalCount}` 
    },
  ], [kpiData]);

  // Drawer Next / Prev Navigation
  const handleNavigateDrawer = (direction: 'prev' | 'next') => {
    if (!activeDrawerTx) return;
    const currentIndex = filteredTransactions.findIndex(t => t.id === activeDrawerTx.id);
    if (currentIndex === -1) return;

    if (direction === 'prev' && currentIndex > 0) {
      setActiveDrawerTx(filteredTransactions[currentIndex - 1]);
    } else if (direction === 'next' && currentIndex < filteredTransactions.length - 1) {
      setActiveDrawerTx(filteredTransactions[currentIndex + 1]);
    }
  };

  // Reset all filters
  const handleResetFilters = () => {
    setSearchQuery('');
    setSelectedCashier('all');
    setSelectedCategory('all');
    setSelectedStatus('all');
    setSelectedAccount('all');
    setOnlyRapidRepeat(false);
    setOnlyNeedsAudit(false);
    setHighlightedGroupId(null);
  };

  // Check if any internal filter is active
  const isFilterActive = searchQuery !== '' || 
    selectedCashier !== 'all' || selectedCategory !== 'all' || selectedStatus !== 'all' || 
    selectedAccount !== 'all' || onlyRapidRepeat || onlyNeedsAudit || highlightedGroupId !== null;

  return (
    <div className="space-y-6 pb-20">
      {/* ========================================================= */}
      {/* ========================================================= */}
      {/* SECTION 1: FINANCIAL LEDGER HERO (DARK NAVY EXECUTIVE)    */}
      {/* ========================================================= */}
      <div className="relative rounded-2xl md:rounded-3xl bg-gradient-to-br from-[#001E36] via-[#00284A] to-[#00172A] border border-[#002D52] shadow-md p-5 md:p-6 transition-all z-10">
        {/* Subtle decorative glowing background accents contained in dedicated overflow-hidden container */}
        <div className="absolute inset-0 overflow-hidden rounded-2xl md:rounded-3xl pointer-events-none z-0">
          <div className="absolute top-0 right-0 w-96 h-96 bg-[#FF6600]/10 rounded-full blur-3xl -mr-20 -mt-20"></div>
          <div className="absolute bottom-0 left-1/3 w-64 h-64 bg-[#00529C]/20 rounded-full blur-3xl"></div>
        </div>

        <div className="relative z-10 space-y-5">
          {/* Top Header Row: Title, Tagline, & Action Buttons (Pure Typography, Zero Icons) */}
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-white/10 pb-5">
            <div>
              <div className="flex items-center gap-2.5 flex-wrap">
                <h1 className="text-xl md:text-2xl font-black text-white tracking-tight">
                  Daftar Transaksi
                </h1>
              </div>
              <p className="text-xs md:text-sm text-slate-300 mt-1 leading-relaxed max-w-2xl font-normal">
                Pantau seluruh transaksi gerai, periksa catatan uang laci kasir, dan cek riwayat saat ada pertanyaan dari nasabah.
              </p>
            </div>

            {/* Action Buttons: Clean text-led buttons on Navy backdrop */}
            <div className="flex items-center gap-2.5 self-start md:self-center flex-wrap shrink-0">
              <button
                type="button"
                onClick={() => setShowExportModal(true)}
                className="px-4 py-2 text-xs font-bold text-white bg-white/10 hover:bg-white/15 active:bg-white/20 border border-white/20 rounded-xl transition-all shadow-sm active:scale-98 cursor-pointer tracking-tight"
                title="Simulasi ekspor laporan transaksi ke Excel/CSV"
              >
                Ekspor Data
              </button>
              <button
                type="button"
                onClick={() => setShowPrintModal(true)}
                className="px-4 py-2 text-xs font-bold text-white bg-[#FF6600] hover:bg-[#E55C00] active:scale-98 border border-[#FF6600] rounded-xl transition-all shadow-sm shadow-[#FF6600]/20 cursor-pointer tracking-tight"
                title="Simulasi cetak berkas rekapitulasi"
              >
                Cetak Rekap
              </button>
            </div>
          </div>

          {/* Omnisearch Input with Dropdown & Inline Count */}
          <div ref={searchContainerRef} className="relative z-20 space-y-2.5">
            <div className="relative flex items-center bg-white/95 hover:bg-white focus-within:bg-white border border-white/30 focus-within:border-[#FF6600] focus-within:ring-4 focus-within:ring-[#FF6600]/20 rounded-2xl px-3.5 py-1 transition-all shadow-lg">
              <span className="text-[11px] font-black text-[#001E36] uppercase tracking-wider pl-1 pr-2.5 select-none shrink-0">
                Cari
              </span>
              <span className="text-slate-300 mr-2.5 select-none font-light">|</span>
              <input
                type="text"
                value={searchQuery}
                onFocus={() => {
                  if (searchQuery.trim()) setIsSearchDropdownOpen(true);
                }}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setIsSearchDropdownOpen(true);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Escape' || e.key === 'Enter') {
                    setIsSearchDropdownOpen(false);
                  }
                }}
                placeholder="Ketik ID transaksi (TRX-), nomor referensi, rekening nasabah, nama kasir, atau jenis layanan..."
                className="w-full py-2.5 bg-transparent text-[#001E36] placeholder-slate-400 text-xs sm:text-sm font-semibold outline-none"
              />
              <div className="flex items-center gap-2 shrink-0 ml-2">
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => {
                      setSearchQuery('');
                      setIsSearchDropdownOpen(false);
                    }}
                    className="px-2 py-0.5 text-[11px] font-bold text-slate-500 hover:text-white bg-slate-200/80 hover:bg-[#001E36] rounded-md transition-colors cursor-pointer shrink-0"
                    title="Hapus kata kunci pencarian"
                  >
                    Hapus
                  </button>
                )}
                <span 
                  className="px-2.5 py-1 text-xs font-mono font-bold text-slate-700 bg-slate-100 border border-slate-200/90 rounded-lg tabular-nums shrink-0 select-none shadow-2xs"
                  title={`${filteredTransactions.length} dari ${transactions.length} transaksi ditampilkan`}
                >
                  {filteredTransactions.length}/{transactions.length}
                </span>
              </div>
            </div>

            {/* Dropdown Pilihan Pencarian Otomatis */}
            {isSearchDropdownOpen && searchQuery.trim() && (
              <div className="absolute top-full left-0 right-0 mt-2 z-50 bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden divide-y divide-slate-100 animate-in fade-in slide-in-from-top-2 duration-150">
                {/* Header Dropdown */}
                <div className="bg-slate-50/90 px-4 py-2.5 flex items-center justify-between text-[11px] font-bold text-slate-500">
                  <span className="flex items-center gap-1.5">
                    <span className="w-1.5 h-1.5 rounded-full bg-[#FF6600]"></span>
                    Pilihan &amp; Hasil Pencarian
                  </span>
                  <span className="text-[10px] text-slate-400 font-semibold tabular-nums">
                    {filteredTransactions.length} cocok ditemukan
                  </span>
                </div>

                <div className="max-h-80 overflow-y-auto divide-y divide-slate-100">
                  {/* Category Chips: Kasir, Layanan, Nasabah */}
                  {(searchSuggestions.matchingServices.length > 0 || 
                    searchSuggestions.matchingCashiers.length > 0 || 
                    searchSuggestions.matchingCustomers.length > 0) && (
                    <div className="p-3 bg-slate-50/60 space-y-2">
                      <div className="text-[10px] font-extrabold uppercase tracking-wider text-slate-400">
                        Filter Cepat Pilihan
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {searchSuggestions.matchingServices.map(service => (
                          <button
                            key={service}
                            type="button"
                            onClick={() => {
                              setSearchQuery(service);
                              setIsSearchDropdownOpen(false);
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold bg-white border border-slate-200 text-[#001E36] hover:border-[#FF6600] hover:text-[#FF6600] hover:bg-orange-50/30 transition-colors shadow-2xs cursor-pointer"
                          >
                            <span className="text-[9.5px] font-bold text-slate-400 uppercase">Layanan:</span>
                            <span>{service}</span>
                          </button>
                        ))}
                        {searchSuggestions.matchingCashiers.map(cashier => (
                          <button
                            key={cashier}
                            type="button"
                            onClick={() => {
                              setSearchQuery(cashier);
                              setIsSearchDropdownOpen(false);
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold bg-white border border-slate-200 text-[#001E36] hover:border-[#FF6600] hover:text-[#FF6600] hover:bg-orange-50/30 transition-colors shadow-2xs cursor-pointer"
                          >
                            <span className="text-[9.5px] font-bold text-slate-400 uppercase">Kasir:</span>
                            <span>{cashier}</span>
                          </button>
                        ))}
                        {searchSuggestions.matchingCustomers.map(customer => (
                          <button
                            key={customer}
                            type="button"
                            onClick={() => {
                              setSearchQuery(customer || '');
                              setIsSearchDropdownOpen(false);
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold bg-white border border-slate-200 text-[#001E36] hover:border-[#FF6600] hover:text-[#FF6600] hover:bg-orange-50/30 transition-colors shadow-2xs cursor-pointer"
                          >
                            <span className="text-[9.5px] font-bold text-slate-400 uppercase">Nasabah:</span>
                            <span>{customer}</span>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Matching Transactions List */}
                  {searchSuggestions.matchingTxs.length > 0 ? (
                    <div>
                      <div className="px-4 py-1.5 text-[10px] font-extrabold uppercase tracking-wider text-slate-400 bg-slate-50/40">
                        Transaksi Terkait ({searchSuggestions.matchingTxs.length} teratas)
                      </div>
                      {searchSuggestions.matchingTxs.map(tx => (
                        <div
                          key={tx.id}
                          onClick={() => {
                            setSearchQuery(tx.refNumber);
                            setIsSearchDropdownOpen(false);
                          }}
                          className="px-4 py-2.5 hover:bg-slate-50 flex items-center justify-between gap-3 cursor-pointer transition-colors group"
                        >
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2">
                              <span className="font-mono text-xs font-bold text-[#00529C] bg-blue-50 border border-blue-100 px-1.5 py-0.2 rounded">
                                {tx.refNumber}
                              </span>
                              <span className="font-bold text-xs text-[#001E36] truncate group-hover:text-[#FF6600] transition-colors">
                                {tx.serviceName}
                              </span>
                            </div>
                            <div className="text-[11px] text-slate-500 truncate mt-0.5 flex items-center gap-1.5">
                              <span>{tx.customerName || 'Pelanggan Umum'}</span>
                              <span className="text-slate-300">•</span>
                              <span className="font-mono text-[10.5px] text-slate-600">{tx.destinationAccount}</span>
                              <span className="text-slate-300">•</span>
                              <span>Kasir {tx.cashierName} ({tx.outletName})</span>
                            </div>
                          </div>
                          <div className="text-right shrink-0">
                            <div className="font-mono font-bold text-xs text-[#001E36]">
                              {formatIDR(tx.amount)}
                            </div>
                            <div className="text-[10px] font-medium text-emerald-600">
                              +Fee {formatIDR(tx.fee)}
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="p-6 text-center text-xs text-slate-500">
                      Tidak ada transaksi atau kasir yang cocok dengan <strong className="text-[#001E36]">"{searchQuery}"</strong>
                    </div>
                  )}
                </div>

                {/* Footer Dropdown */}
                <div className="bg-slate-50/90 px-4 py-2 flex items-center justify-between text-[10px] text-slate-400 font-medium">
                  <span>Klik pilihan untuk memfilter tabel langsung</span>
                  <span className="text-slate-400 font-mono">Esc untuk menutup</span>
                </div>
              </div>
            )}


          </div>
        </div>
      </div>

      {/* ========================================================= */}
      {/* SECTION 2: 2 KARTU RINGKASAN TRANSAKSI UTAMA (SUMMARY CARDS) */}
      {/* ========================================================= */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        {/* Card 1: Total Transaksi */}
        <div 
          onClick={() => {
            if (selectedStatus !== 'all') setSelectedStatus('all');
          }}
          className={`bg-white rounded-2xl border border-slate-200/80 p-5 sm:p-6 shadow-sm hover:shadow-md transition-all ${
            selectedStatus !== 'all' ? 'cursor-pointer hover:border-slate-300' : ''
          }`}
          title={selectedStatus !== 'all' ? "Klik untuk menampilkan semua transaksi" : undefined}
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
              Total Transaksi
            </span>
            <div className="w-10 h-10 rounded-xl bg-slate-100 flex items-center justify-center text-[#001E36]">
              <Layers className="w-5 h-5" />
            </div>
          </div>
          <div className="mt-3">
            <div className="text-2xl sm:text-3xl font-black text-[#001E36] tracking-tight">
              {kpiData.totalCount.toLocaleString('id-ID')}
              <span className="text-xs font-semibold text-slate-500 ml-1.5 font-normal">transaksi</span>
            </div>
            <div className="text-xs text-slate-400 mt-1 font-medium">
              Frekuensi transaksi tercatat pada periode ini
            </div>
          </div>
        </div>

        {/* Card 2: Total Volume Transaksi */}
        <div className="bg-white rounded-2xl border border-slate-200/80 p-5 sm:p-6 shadow-sm hover:shadow-md transition-all">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
              Total Perputaran Uang
            </span>
            <div className="w-10 h-10 rounded-xl bg-blue-50 flex items-center justify-center text-[#00529C]">
              <ArrowRightLeft className="w-5 h-5" />
            </div>
          </div>
          <div className="mt-3">
            <div className="text-2xl sm:text-3xl font-black text-[#00529C] tracking-tight">
              {formatIDR(kpiData.totalVolume)}
            </div>
            <div className="text-xs text-slate-400 mt-1 font-medium">
              Total omzet perputaran kas dan digital
            </div>
          </div>
        </div>
      </div>

      {/* ========================================================= */}
      {/* SECTION 3: FILTER TRANSAKSI (SINKRON DENGAN HEADER)       */}
      {/* ========================================================= */}
      <div className="bg-white rounded-2xl border border-slate-200/90 p-4 md:p-5 shadow-sm space-y-4">
        {/* Top Info Bar: Status Sinkronisasi Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-3.5">
          {/* Active Header Scope Badges */}
          <div className="flex items-center gap-2 flex-wrap text-xs">
            <span className="font-bold text-slate-500 uppercase tracking-wider text-[11px] flex items-center gap-1.5 mr-0.5">
              <SlidersHorizontal className="w-3.5 h-3.5 text-[#00529C]" />
              Filter Aktif:
            </span>

            {/* Gerai Chip (Sync with Header) */}
            <div 
              className="inline-flex items-center gap-1.5 px-3 py-1 rounded-xl bg-blue-50/80 border border-blue-200/70 text-[#00529C] font-semibold text-xs shadow-2xs"
              title="Gerai disinkronkan dari pilihan dropdown di header atas"
            >
              <Building2 className="w-3.5 h-3.5 text-[#00529C]" />
              <span>Gerai: <strong className="font-bold text-[#001E36]">{activeOutletLabel}</strong></span>
            </div>

            {/* Periode Chip (Sync with Header) */}
            <div 
              className="inline-flex items-center gap-1.5 px-3 py-1 rounded-xl bg-slate-100/90 border border-slate-200/80 text-slate-700 font-semibold text-xs shadow-2xs"
              title="Periode waktu disinkronkan dari pilihan dropdown di header atas"
            >
              <Calendar className="w-3.5 h-3.5 text-[#FF6600]" />
              <span>Periode: <strong className="font-bold text-[#001E36]">{activePeriodLabel}</strong></span>
            </div>

            {/* Status Chip (Jika Filter Status Aktif) */}
            {selectedStatus !== 'all' && (
              <div 
                className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-xl text-xs font-semibold shadow-2xs border ${
                  selectedStatus === 'needs_audit'
                    ? 'bg-orange-50 border-[#FF6600]/40 text-[#D04D00]'
                    : selectedStatus === 'gagal'
                    ? 'bg-rose-50 border-rose-300 text-rose-700'
                    : selectedStatus === 'sukses'
                    ? 'bg-emerald-50 border-emerald-300 text-emerald-800'
                    : 'bg-slate-100 border-slate-200 text-slate-700'
                }`}
              >
                <span>Status: <strong className="font-bold">{statusOptions.find((s) => s.id === selectedStatus)?.label}</strong></span>
                <button
                  type="button"
                  onClick={() => setSelectedStatus('all')}
                  className="hover:opacity-75 cursor-pointer ml-0.5 text-slate-400 hover:text-slate-700"
                  title="Hapus filter status"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
          </div>

          {/* Right Action: Reset Internal Filters if active */}
          <div className="flex items-center gap-2 self-start sm:self-auto">
            {isFilterActive && (
              <button
                type="button"
                onClick={handleResetFilters}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-rose-600 bg-rose-50 hover:bg-rose-100 border border-rose-200/80 rounded-xl transition-all cursor-pointer shadow-2xs active:scale-98"
                title="Hapus filter kasir, layanan, status, rekening, dan filter khusus"
              >
                <X className="w-3.5 h-3.5" />
                <span>Reset Parameter</span>
              </button>
            )}
          </div>
        </div>

        {/* 4 Filter Dropdowns: Kasir, Jenis Layanan, Status Transaksi, Rekening Operasional */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
          {/* 1. Kasir Bertugas */}
          <div className="relative group">
            <label className="flex items-center gap-1.5 text-[11px] font-bold text-slate-500 uppercase tracking-wider mb-1.5">
              <User className="w-3.5 h-3.5 text-[#00529C]" />
              <span>Kasir Bertugas</span>
            </label>
            <SearchableDropdown
              options={cashierOptions}
              selectedId={selectedCashier}
              onSelect={(id) => setSelectedCashier(id)}
              placeholder="Pilih Kasir..."
              searchPlaceholder="Cari nama kasir..."
              className="w-full"
              triggerClassName="w-full px-3.5 py-2.5 bg-slate-50 hover:bg-slate-100/70 border border-slate-200 hover:border-slate-300 rounded-xl text-xs font-semibold text-slate-800 transition-all flex items-center justify-between shadow-2xs cursor-pointer select-none focus:outline-none focus:ring-2 focus:ring-[#00529C]/20"
              menuClassName="w-full min-w-[240px]"
              align="left"
            />
          </div>

          {/* 2. Jenis Layanan */}
          <div className="relative group">
            <label className="flex items-center gap-1.5 text-[11px] font-bold text-slate-500 uppercase tracking-wider mb-1.5">
              <Layers className="w-3.5 h-3.5 text-[#00529C]" />
              <span>Jenis Layanan</span>
            </label>
            <SearchableDropdown
              options={serviceOptions}
              selectedId={selectedCategory}
              onSelect={(id) => setSelectedCategory(id)}
              placeholder="Pilih Layanan..."
              searchPlaceholder="Cari jenis layanan..."
              className="w-full"
              triggerClassName="w-full px-3.5 py-2.5 bg-slate-50 hover:bg-slate-100/70 border border-slate-200 hover:border-slate-300 rounded-xl text-xs font-semibold text-slate-800 transition-all flex items-center justify-between shadow-2xs cursor-pointer select-none focus:outline-none focus:ring-2 focus:ring-[#00529C]/20"
              menuClassName="w-full min-w-[250px]"
              align="left"
            />
          </div>

          {/* 3. Status Transaksi */}
          <div className="relative group">
            <label className="flex items-center gap-1.5 text-[11px] font-bold text-slate-500 uppercase tracking-wider mb-1.5">
              <ShieldCheck className="w-3.5 h-3.5 text-[#00529C]" />
              <span>Status Transaksi</span>
            </label>
            <SearchableDropdown
              options={statusOptions}
              selectedId={selectedStatus}
              onSelect={(id) => setSelectedStatus(id)}
              placeholder="Pilih Status..."
              searchPlaceholder="Cari status..."
              className="w-full"
              triggerClassName={`w-full px-3.5 py-2.5 border rounded-xl text-xs font-semibold transition-all flex items-center justify-between shadow-2xs cursor-pointer select-none focus:outline-none focus:ring-2 focus:ring-[#00529C]/20 ${
                selectedStatus === 'needs_audit'
                  ? 'bg-orange-50/90 border-[#FF6600] text-[#D04D00] ring-2 ring-[#FF6600]/20 font-bold'
                  : selectedStatus === 'gagal'
                  ? 'bg-rose-50/90 border-rose-400 text-rose-700 ring-2 ring-rose-300/30 font-bold'
                  : selectedStatus === 'sukses'
                  ? 'bg-emerald-50/80 border-emerald-300 text-emerald-800 font-bold'
                  : 'bg-slate-50 hover:bg-slate-100/70 border-slate-200 hover:border-slate-300 text-slate-800'
              }`}
              menuClassName="w-full min-w-[260px]"
              align="left"
              showSearch={false}
            />
          </div>

          {/* 4. Rekening Operasional */}
          <div className="relative group">
            <label className="flex items-center gap-1.5 text-[11px] font-bold text-slate-500 uppercase tracking-wider mb-1.5">
              <CreditCard className="w-3.5 h-3.5 text-[#00529C]" />
              <span>Rekening Operasional</span>
            </label>
            <SearchableDropdown
              options={accountOptions}
              selectedId={selectedAccount}
              onSelect={(id) => setSelectedAccount(id)}
              placeholder="Pilih Rekening..."
              searchPlaceholder="Cari rekening..."
              className="w-full"
              triggerClassName="w-full px-3.5 py-2.5 bg-slate-50 hover:bg-slate-100/70 border border-slate-200 hover:border-slate-300 rounded-xl text-xs font-semibold text-slate-800 transition-all flex items-center justify-between shadow-2xs cursor-pointer select-none focus:outline-none focus:ring-2 focus:ring-[#00529C]/20"
              menuClassName="w-full min-w-[260px]"
              align="right"
            />
          </div>
        </div>

        {/* 2 Checkbox Filter Khusus Langsung di Bagian Bawah (Tanpa Perlu Tombol Toggle) */}
        <div className="pt-3.5 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 sm:gap-4 flex-wrap">
            <span className="text-[11px] font-extrabold uppercase tracking-wider text-slate-400 mr-1 select-none">
              Filter Khusus:
            </span>

            {/* Checkbox 1: Transaksi Berulang */}
            <label className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-xl border text-xs font-semibold cursor-pointer transition-all select-none ${
              onlyRapidRepeat 
                ? 'bg-orange-50 border-[#FF6600] text-[#D04D00] shadow-2xs ring-2 ring-[#FF6600]/15' 
                : 'bg-slate-50 hover:bg-slate-100/80 border-slate-200/90 text-slate-700'
            }`}>
              <input
                type="checkbox"
                checked={onlyRapidRepeat}
                onChange={(e) => setOnlyRapidRepeat(e.target.checked)}
                className="w-4 h-4 rounded text-[#FF6600] focus:ring-[#FF6600]/30 border-slate-300 cursor-pointer accent-[#FF6600]"
              />
              <span className="font-bold">
                Hanya Transaksi Berulang Rekening Sama (&lt;1 Menit)
              </span>
            </label>

            {/* Checkbox 2: Catatan Audit */}
            <label className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-xl border text-xs font-semibold cursor-pointer transition-all select-none ${
              onlyNeedsAudit 
                ? 'bg-blue-50 border-[#00529C] text-[#00529C] shadow-2xs ring-2 ring-[#00529C]/15' 
                : 'bg-slate-50 hover:bg-slate-100/80 border-slate-200/90 text-slate-700'
            }`}>
              <input
                type="checkbox"
                checked={onlyNeedsAudit}
                onChange={(e) => setOnlyNeedsAudit(e.target.checked)}
                className="w-4 h-4 rounded text-[#00529C] focus:ring-[#00529C]/30 border-slate-300 cursor-pointer accent-[#00529C]"
              />
              <span className="font-bold">
                Hanya Transaksi dengan Catatan Audit
              </span>
            </label>
          </div>

          {/* Clear specific group filter if set */}
          {highlightedGroupId && (
            <div className="flex items-center gap-2">
              <span className="text-xs font-semibold text-[#FF6600] bg-orange-100/70 px-2.5 py-1 rounded-lg">
                Menyorot Grup Pasangan Berulang
              </span>
              <button
                type="button"
                onClick={() => setHighlightedGroupId(null)}
                className="text-xs text-slate-600 hover:text-slate-900 underline font-bold cursor-pointer"
              >
                Tampilkan Semua
              </button>
            </div>
          )}
        </div>
      </div>

      {/* ========================================================= */}
      {/* SECTION 4: TABEL TRANSAKSI UTAMA (MODERN FINANCIAL LEDGER)*/}
      {/* ========================================================= */}
      <div className="bg-white rounded-2xl md:rounded-3xl border border-slate-200/90 shadow-sm overflow-hidden transition-all">
        {/* Table Top Header Bar - Pure Typography, Label Real-Time Dihapus */}
        <div className="px-5 py-4 border-b border-slate-200/80 flex flex-wrap items-center justify-between gap-3 bg-gradient-to-r from-slate-50/90 via-slate-50/50 to-white">
          <div className="flex items-center gap-2.5">
            <h2 className="text-sm md:text-base font-extrabold text-[#001E36] tracking-tight">
              Daftar Rekaman Transaksi
            </h2>
            <span className="px-2.5 py-0.5 rounded-full bg-[#001E36]/5 text-[#001E36] border border-slate-200/80 text-xs font-bold tabular-nums">
              {filteredTransactions.length} Data
            </span>
          </div>
        </div>

        {/* Loading Skeleton */}
        {isLoading ? (
          <div className="p-6 space-y-4">
            {[1, 2, 3, 4, 5].map((i) => (
              <div key={i} className="animate-pulse flex items-center justify-between py-3 border-b border-slate-100">
                <div className="space-y-2 w-1/4">
                  <div className="h-4 bg-slate-200 rounded w-3/4"></div>
                  <div className="h-3 bg-slate-100 rounded w-1/2"></div>
                </div>
                <div className="h-4 bg-slate-200 rounded w-1/5"></div>
                <div className="h-4 bg-slate-200 rounded w-1/6"></div>
                <div className="h-8 bg-slate-200 rounded w-24"></div>
              </div>
            ))}
          </div>
        ) : filteredTransactions.length === 0 ? (
          /* Empty Search State */
          <div className="py-16 px-4 text-center">
            <div className="w-16 h-16 mx-auto rounded-2xl bg-slate-100 flex items-center justify-center text-slate-400 mb-4">
              <Search className="w-8 h-8" />
            </div>
            <h3 className="text-base font-bold text-[#001E36]">
              Tidak Ada Transaksi yang Cocok
            </h3>
            <p className="text-sm text-slate-500 max-w-md mx-auto mt-1 mb-5">
              Tidak ditemukan data transaksi yang memenuhi kriteria pencarian atau filter yang Anda tentukan.
            </p>
            <button
              onClick={handleResetFilters}
              className="inline-flex items-center gap-2 px-4 py-2 bg-[#001E36] text-white text-xs font-bold rounded-xl hover:bg-[#002b4d] transition-all shadow-sm active:scale-95"
            >
              <RotateCw className="w-3.5 h-3.5" />
              <span>Bersihkan Filter &amp; Muat Ulang</span>
            </button>
          </div>
        ) : (
          /* Konsep 2: Thin-Line Monochromatic Rows (5 Kolom Bersih, Minim Ikon & Warna) */
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200/80 bg-slate-50/70 text-[10.5px] font-extrabold text-slate-500 uppercase tracking-wider">
                  <th className="py-3 px-4 text-left min-w-[190px]">Waktu &amp; Layanan</th>
                  <th className="py-3 px-4 text-left min-w-[190px]">Pihak &amp; Kasir</th>
                  <th className="py-3 px-4 text-left min-w-[220px]">Rekening Transaksi</th>
                  <th className="py-3 px-4 text-right min-w-[150px]">Nominal &amp; Fee</th>
                  <th className="py-3 px-4 text-right min-w-[190px]">Status &amp; Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {groupedTransactions.map((group) => {
                  const groupTotal = group.transactions.reduce((acc, t) => acc + (t.amount || 0), 0);
                  const isToday = group.date.includes('11 Okt');
                  const isYesterday = group.date.includes('10 Okt');
                  const dateHeading = isToday ? `Hari Ini — ${group.date}` : isYesterday ? `Kemarin — ${group.date}` : group.date;

                  return (
                    <React.Fragment key={group.date}>
                      {/* Baris Pembagi Grup Tanggal Monokromatik Halus */}
                      <tr className="bg-slate-50/80 border-y border-slate-200/70 text-slate-700 select-none">
                        <td colSpan={5} className="py-2.5 px-4">
                          <div className="flex items-center justify-between">
                            <div className="flex items-center gap-2.5">
                              <span className="w-1.5 h-1.5 rounded-full bg-[#001E36]"></span>
                              <span className="font-extrabold text-xs text-[#001E36] tracking-tight">
                                {dateHeading}
                              </span>
                              <span className="text-[10px] font-bold text-slate-600 bg-white border border-slate-200 px-2 py-0.5 rounded-full tabular-nums">
                                {group.transactions.length} Transaksi
                              </span>
                            </div>
                            <div className="text-[11px] font-medium text-slate-500">
                              Total Volume: <strong className="text-[#001E36] font-mono tabular-nums">{formatIDR(groupTotal)}</strong>
                            </div>
                          </div>
                        </td>
                      </tr>

                      {/* Baris Transaksi Ramping (Thin-Line Monochromatic Row) */}
                      {group.transactions.map((tx) => {
                        const isRapid = !!tx.rapidRepeat;
                        const isSelected = activeDrawerTx?.id === tx.id;
                        const isGroupHighlighted = highlightedGroupId && tx.rapidRepeat?.groupId === highlightedGroupId;

                        return (
                          <tr
                            key={tx.id}
                            onClick={() => setActiveDrawerTx(tx)}
                            className={`group border-b border-slate-100/90 hover:bg-slate-50/70 cursor-pointer transition-colors duration-150 ${
                              isSelected 
                                ? 'bg-blue-50/70 border-l-4 border-l-[#00529C]' 
                                : isGroupHighlighted 
                                ? 'bg-orange-50/60 border-l-4 border-l-[#FF6600]' 
                                : ''
                            }`}
                          >
                            {/* Kolom 1: Waktu & Layanan */}
                            <td className="py-3 px-4 whitespace-nowrap">
                              <div className="flex items-center gap-2">
                                <span className="font-mono text-xs font-bold text-[#001E36] tabular-nums">
                                  {tx.timeExact || tx.timestamp}
                                </span>
                                <span className="text-slate-300">•</span>
                                <span className="font-bold text-[#001E36] text-[13px]">
                                  {tx.serviceName}
                                </span>
                              </div>
                              <div className="font-mono text-[10.5px] text-slate-400 mt-0.5">
                                {tx.refNumber}
                              </div>
                            </td>

                            {/* Kolom 2: Pihak & Kasir */}
                            <td className="py-3 px-4 whitespace-nowrap">
                              <div className="text-xs font-bold text-[#001E36]">
                                {tx.customerName || 'Pelanggan Umum'}
                              </div>
                              <div className="text-[11px] text-slate-400 mt-0.5 font-medium">
                                {tx.cashierName} <span className="text-slate-300">•</span> <span className="text-slate-500 font-semibold">{tx.outletName}</span>
                              </div>
                            </td>

                            {/* Kolom 3: Rekening Transaksi (Tombol Salin Muncul Halus Saat Hover) */}
                            <td className="py-3 px-4 whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                              <div className="flex items-center gap-1.5">
                                <span className="font-mono font-medium text-xs text-slate-700 select-all tabular-nums">
                                  {tx.destinationAccount || '-'}
                                </span>
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    e.preventDefault();
                                    handleCopy(tx.destinationAccount || '', tx.id);
                                  }}
                                  className="p-1 text-slate-300 hover:text-slate-700 hover:bg-slate-100 rounded transition-colors opacity-0 group-hover:opacity-100 cursor-pointer"
                                  title="Salin nomor rekening"
                                  aria-label="Salin nomor rekening"
                                >
                                  {copiedId === tx.id ? (
                                    <Check className="w-3.5 h-3.5 text-emerald-600" />
                                  ) : (
                                    <Copy className="w-3.5 h-3.5" />
                                  )}
                                </button>
                              </div>
                              <div className="text-[10.5px] text-slate-400 font-mono mt-0.5">
                                Agen: {accounts.find((a) => a.id === tx.operationalAccountId)?.fullNumber || '0206-01-002841-8492'}
                              </div>
                            </td>

                            {/* Kolom 4: Nominal & Fee (Rata Kanan) */}
                            <td className="py-3 px-4 whitespace-nowrap text-right">
                              <div className="font-black text-[#001E36] text-[13.5px] font-mono tabular-nums">
                                {formatIDR(tx.amount)}
                              </div>
                              <div className="text-[10.5px] text-slate-400 font-mono mt-0.5">
                                Fee: {formatIDR(tx.fee)}
                              </div>
                            </td>

                            {/* Kolom 5: Status & Aksi (Terpadu, Minim Warna & Ikon) */}
                            <td className="py-3 px-4 whitespace-nowrap text-right" onClick={(e) => e.stopPropagation()}>
                              <div className="flex items-center justify-end gap-2.5">
                                {isRapid ? (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      if (highlightedGroupId === tx.rapidRepeat?.groupId) {
                                        setHighlightedGroupId(null);
                                      } else {
                                        setHighlightedGroupId(tx.rapidRepeat?.groupId || null);
                                      }
                                    }}
                                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-all cursor-pointer ${
                                      highlightedGroupId === tx.rapidRepeat?.groupId
                                        ? 'bg-[#FF6600] text-white border-[#FF6600]'
                                        : 'bg-orange-50 text-[#D04D00] border-orange-200 hover:bg-orange-100'
                                    }`}
                                    title="Klik untuk filter pasangan transaksi berulang"
                                  >
                                    <span className="w-1.5 h-1.5 rounded-full bg-[#FF6600]"></span>
                                    <span>Berulang ({tx.rapidRepeat?.gapSeconds}s)</span>
                                  </button>
                                ) : tx.status === 'gagal' ? (
                                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-rose-600">
                                    <span className="w-1.5 h-1.5 rounded-full bg-rose-500"></span>
                                    Gagal
                                  </span>
                                ) : tx.needsAudit ? (
                                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-700">
                                    <span className="w-1.5 h-1.5 rounded-full bg-amber-500"></span>
                                    Perlu Cek
                                  </span>
                                ) : tx.status === 'proses' ? (
                                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-700">
                                    <span className="w-1.5 h-1.5 rounded-full bg-blue-500 animate-pulse"></span>
                                    Proses
                                  </span>
                                ) : (
                                  <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500">
                                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500"></span>
                                    Selesai
                                  </span>
                                )}

                                <button
                                  type="button"
                                  onClick={() => setActiveDrawerTx(tx)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-bold text-slate-600 hover:text-[#001E36] bg-slate-100 hover:bg-slate-200/90 rounded-lg transition-all cursor-pointer"
                                >
                                  <span>Detail</span>
                                  <ChevronRight className="w-3 h-3 text-slate-400" />
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {/* Table Footer Navigation */}
        <div className="px-5 py-3.5 border-t border-slate-200/80 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-slate-500 bg-slate-50/50">
          <div>
            Menampilkan <span className="font-bold text-[#001E36]">{filteredTransactions.length}</span> transaksi dari total {transactions.length} rekaman di sistem.
          </div>
          <div className="flex items-center gap-2">
            <span className="text-[11px] text-slate-400">Klik baris mana saja untuk melihat rincian &amp; audit transaksi</span>
          </div>
        </div>
      </div>

      {/* ========================================================= */}
      {/* SECTION 5: POPUP MODAL DETAIL TRANSAKSI (CENTERED MODAL)  */}
      {/* ========================================================= */}
      {activeDrawerTx && (
        <div className="fixed inset-0 z-50 overflow-y-auto flex items-center justify-center p-3 sm:p-6 bg-[#001E36]/60 backdrop-blur-sm animate-in fade-in duration-200">
          {/* Backdrop with click-outside to close */}
          <div 
            onClick={() => setActiveDrawerTx(null)}
            className="fixed inset-0 cursor-pointer" 
          />

          {/* Centered Modal Dialog Card */}
          <div className="relative w-full max-w-2xl bg-white rounded-3xl shadow-2xl border border-slate-200/90 overflow-hidden z-10 flex flex-col max-h-[90vh] animate-in zoom-in-95 duration-200">
            {/* Modal Header */}
            <div className="p-4 sm:p-5 bg-gradient-to-r from-[#001E36] via-[#00284A] to-[#00172A] text-white flex items-center justify-between border-b border-white/10 shrink-0">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-white/10 flex items-center justify-center text-[#FF6600] border border-white/10 shadow-2xs">
                  <ShieldCheck className="w-5 h-5" />
                </div>
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <h3 className="text-base sm:text-lg font-bold text-white tracking-tight">
                      Rincian &amp; Audit Transaksi
                    </h3>
                    <span className="font-mono text-[11px] font-bold text-[#FF944D] bg-[#FF6600]/20 border border-[#FF6600]/30 px-2 py-0.5 rounded-full">
                      {activeDrawerTx.refNumber}
                    </span>
                  </div>
                  <p className="text-xs text-slate-300 mt-0.5">
                    {activeDrawerTx.outletName} · {activeDrawerTx.date || '11 Okt 2026'}, {activeDrawerTx.timeExact || activeDrawerTx.timestamp}
                  </p>
                </div>
              </div>

              {/* Prev / Next & Close Buttons */}
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => handleNavigateDrawer('prev')}
                  className="p-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-white transition-colors cursor-pointer"
                  title="Transaksi sebelumnya"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => handleNavigateDrawer('next')}
                  className="p-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-white transition-colors cursor-pointer"
                  title="Transaksi berikutnya"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
                <div className="w-px h-5 bg-white/20 mx-1" />
                <button
                  type="button"
                  onClick={() => setActiveDrawerTx(null)}
                  className="p-1.5 rounded-xl bg-white/10 hover:bg-rose-600 text-white transition-colors cursor-pointer"
                  title="Tutup dialog"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Modal Scrollable Body */}
            <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-5 text-slate-800">
              
              {/* Alert: Transaksi Berulang < 1m */}
              {activeDrawerTx.rapidRepeat && (
                <div className="bg-orange-50 border border-orange-200 rounded-2xl p-4 shadow-2xs">
                  <div className="flex items-start gap-3">
                    <div className="p-2 bg-[#FF6600] text-white rounded-xl shrink-0 mt-0.5">
                      <AlertTriangle className="w-4 h-4" />
                    </div>
                    <div className="flex-1 text-xs">
                      <h4 className="font-bold text-[#FF6600] text-sm">
                        Indikator Transaksi Berulang (&lt; 1 Menit)
                      </h4>
                      <p className="text-slate-600 mt-1 leading-relaxed">
                        Transaksi ini terjadi dalam rentang waktu <strong className="text-slate-900">{activeDrawerTx.rapidRepeat.gapSeconds} detik</strong> pada nomor rekening yang sama (<code className="font-mono bg-orange-100/80 px-1 py-0.5 rounded text-orange-950 font-bold">{activeDrawerTx.rapidRepeat.account}</code>).
                      </p>
                      <div className="mt-2.5">
                        <button
                          type="button"
                          onClick={() => {
                            setHighlightedGroupId(activeDrawerTx.rapidRepeat?.groupId || null);
                            setActiveDrawerTx(null);
                          }}
                          className="inline-flex items-center gap-1.5 px-3 py-1 bg-[#FF6600] text-white text-[11px] font-bold rounded-lg hover:bg-orange-600 transition-colors cursor-pointer shadow-2xs"
                        >
                          <span>Saring &amp; Bandingkan Pasangan Ini di Tabel</span>
                          <ChevronRight className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* SEKAT 1: RINGKASAN NOMINAL & STATUS */}
              <div className="bg-gradient-to-br from-slate-50 to-slate-100/60 rounded-2xl p-4 sm:p-5 border border-slate-200/80 space-y-3">
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    Nilai Transaksi Pokok
                  </span>
                  {activeDrawerTx.status === 'sukses' ? (
                    <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-emerald-100 text-emerald-800 border border-emerald-200 flex items-center gap-1">
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                      Sukses Selesai
                    </span>
                  ) : activeDrawerTx.status === 'proses' ? (
                    <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-blue-100 text-blue-800 border border-blue-200 flex items-center gap-1">
                      <RotateCw className="w-3.5 h-3.5 animate-spin text-blue-600" />
                      Dalam Proses
                    </span>
                  ) : (
                    <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-rose-100 text-rose-800 border border-rose-200 flex items-center gap-1">
                      <X className="w-3.5 h-3.5 text-rose-600" />
                      Gagal / Terputus
                    </span>
                  )}
                </div>

                <div className="flex items-baseline gap-3 flex-wrap">
                  <div className="text-3xl font-black text-[#001E36] font-mono tracking-tight text-left">
                    {formatIDR(activeDrawerTx.amount)}
                  </div>
                  <div className="text-xs font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2.5 py-1 rounded-lg font-mono">
                    Fee Agen: +{formatIDR(activeDrawerTx.fee)}
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 pt-3 border-t border-slate-200/70 text-xs text-left">
                  <div>
                    <span className="text-slate-500 block text-[11px]">Layanan:</span>
                    <strong className="text-slate-900 mt-0.5 block">{activeDrawerTx.serviceName}</strong>
                  </div>
                  <div>
                    <span className="text-slate-500 block text-[11px]">Waktu Transaksi:</span>
                    <strong className="text-slate-900 mt-0.5 block">{activeDrawerTx.timeExact || activeDrawerTx.timestamp} WIB</strong>
                  </div>
                  <div>
                    <span className="text-slate-500 block text-[11px]">Total Nasabah:</span>
                    <strong className="text-slate-900 mt-0.5 block font-mono">
                      {formatIDR(activeDrawerTx.amount + (activeDrawerTx.category === 'tarik_tunai' ? 0 : activeDrawerTx.fee))}
                    </strong>
                  </div>
                </div>
              </div>

              {/* SEKAT 2: PIHAK TERLIBAT (NASABAH & REKENING AGEN) */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 text-xs">
                {/* Nasabah Card */}
                <div className="bg-white rounded-2xl p-4 border border-slate-200 shadow-2xs space-y-2 text-left">
                  <div className="flex items-center gap-1.5 text-slate-500 font-bold text-[11px] uppercase tracking-wider pb-1 border-b border-slate-100">
                    <User className="w-3.5 h-3.5 text-slate-400" />
                    <span>Identitas Nasabah</span>
                  </div>
                  <div>
                    <span className="text-slate-400 text-[11px]">Nama Nasabah:</span>
                    <div className="font-bold text-slate-900 text-sm mt-0.5">
                      {activeDrawerTx.customerName || 'Pelanggan Umum'}
                    </div>
                  </div>
                  <div>
                    <span className="text-slate-400 text-[11px]">Nomor Rekening Tujuan:</span>
                    <div className="flex items-center gap-1.5 mt-0.5">
                      <span className="font-mono font-bold text-slate-900 bg-slate-50 px-2 py-0.5 rounded border border-slate-200 text-xs tabular-nums select-all">
                        {activeDrawerTx.destinationAccount || '-'}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleCopy(activeDrawerTx.destinationAccount || '', 'modal-dest')}
                        className="p-1 text-slate-400 hover:text-[#00529C] hover:bg-slate-100 rounded transition-colors cursor-pointer"
                        title="Salin nomor rekening nasabah"
                      >
                        {copiedId === 'modal-dest' ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                      </button>
                    </div>
                  </div>
                </div>

                {/* Rekening Agen BRILink Card (Tanpa Sensor) */}
                <div className="bg-white rounded-2xl p-4 border border-slate-200 shadow-2xs space-y-2 text-left">
                  <div className="flex items-center gap-1.5 text-slate-500 font-bold text-[11px] uppercase tracking-wider pb-1 border-b border-slate-100">
                    <Building2 className="w-3.5 h-3.5 text-[#00529C]" />
                    <span>Rekening Agen Digunakan</span>
                  </div>
                  <div>
                    <span className="text-slate-400 text-[11px]">Nama Rekening Operasional:</span>
                    <div className="font-bold text-slate-900 text-sm mt-0.5">
                      {activeDrawerTx.operationalAccountName || 'Kas Utama BRILink Gerai 01'}
                    </div>
                  </div>
                  <div>
                    <span className="text-slate-400 text-[11px]">Nomor Rekening Agen (Tanpa Sensor):</span>
                    <div className="flex items-center gap-1.5 mt-0.5">
                      <span className="font-mono font-bold text-[#00529C] bg-blue-50/70 px-2 py-0.5 rounded border border-blue-200/60 text-xs tabular-nums select-all">
                        {accounts.find(a => a.id === activeDrawerTx.operationalAccountId)?.fullNumber || '0206-01-002841-8492'}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleCopy(accounts.find(a => a.id === activeDrawerTx.operationalAccountId)?.fullNumber || '0206-01-002841-8492', 'modal-agent')}
                        className="p-1 text-slate-400 hover:text-[#00529C] hover:bg-slate-100 rounded transition-colors cursor-pointer"
                        title="Salin nomor rekening agen"
                      >
                        {copiedId === 'modal-agent' ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                      </button>
                    </div>
                  </div>
                  <div className="text-[11px] text-slate-500 pt-0.5">
                    Kasir: <strong className="text-slate-700">{activeDrawerTx.cashierName}</strong> ({activeDrawerTx.outletName})
                  </div>
                </div>
              </div>

              {/* SEKAT 3: DAMPAK PENCATATAN ARUS KAS VS BANK */}
              <div className="bg-blue-50/60 rounded-2xl p-4 border border-blue-100 space-y-3 text-xs text-left">
                <span className="text-xs font-bold text-[#001E36] block">
                  Dampak Aliran Dana
                </span>
                {activeDrawerTx.accountingImpact ? (
                  <>
                    <div className="grid grid-cols-2 gap-3">
                      <div className="bg-white p-3 rounded-xl border border-blue-100 shadow-2xs">
                        <span className="text-[11px] text-slate-500 flex items-center gap-1">
                          {activeDrawerTx.accountingImpact.cashDrawerDelta >= 0 ? (
                            <ArrowDownLeft className="w-3.5 h-3.5 text-emerald-600" />
                          ) : (
                            <ArrowUpRight className="w-3.5 h-3.5 text-rose-600" />
                          )}
                          Kas Fisik di Laci:
                        </span>
                        <div className={`text-sm font-black font-mono mt-1 ${
                          activeDrawerTx.accountingImpact.cashDrawerDelta >= 0 ? 'text-emerald-600' : 'text-rose-600'
                        }`}>
                          {activeDrawerTx.accountingImpact.cashDrawerDelta >= 0 ? '+' : ''}
                          {formatIDR(activeDrawerTx.accountingImpact.cashDrawerDelta)}
                        </div>
                      </div>

                      <div className="bg-white p-3 rounded-xl border border-blue-100 shadow-2xs">
                        <span className="text-[11px] text-slate-500 flex items-center gap-1">
                          {activeDrawerTx.accountingImpact.bankBalanceDelta >= 0 ? (
                            <ArrowDownLeft className="w-3.5 h-3.5 text-emerald-600" />
                          ) : (
                            <ArrowUpRight className="w-3.5 h-3.5 text-rose-600" />
                          )}
                          Saldo Rekening Bank:
                        </span>
                        <div className={`text-sm font-black font-mono mt-1 ${
                          activeDrawerTx.accountingImpact.bankBalanceDelta >= 0 ? 'text-emerald-600' : 'text-rose-600'
                        }`}>
                          {activeDrawerTx.accountingImpact.bankBalanceDelta >= 0 ? '+' : ''}
                          {formatIDR(activeDrawerTx.accountingImpact.bankBalanceDelta)}
                        </div>
                      </div>
                    </div>

                    <div className="text-[11px] text-slate-700 bg-white p-2.5 rounded-xl border border-blue-100 leading-relaxed">
                      <strong className="text-[#00529C]">Penjelasan Aliran Dana:</strong> {activeDrawerTx.accountingImpact.flowDescription}
                    </div>
                  </>
                ) : (
                  <div className="text-slate-500 italic">
                    Dampak pencatatan kas dihitung otomatis saat penutupan shift kasir.
                  </div>
                )}
              </div>

              {/* SEKAT 4: RIWAYAT & CATATAN AUDIT */}
              <div className="bg-slate-50 rounded-2xl p-4 border border-slate-200/80 space-y-3 text-xs text-left">
                <span className="text-xs font-bold text-slate-700 block">
                  Catatan Pemeriksaan Owner
                </span>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={auditInputNote}
                    onChange={(e) => setAuditInputNote(e.target.value)}
                    placeholder="Contoh: Sudah dicek via mutasi BRImo, uang tunai pas."
                    className="flex-1 px-3 py-2 bg-white border border-slate-300 rounded-xl text-xs outline-none focus:border-[#00529C]"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      if (auditInputNote.trim()) {
                        setAuditNotesSubmitted(prev => ({
                          ...prev,
                          [activeDrawerTx.id]: auditInputNote.trim()
                        }));
                        setAuditInputNote('');
                      }
                    }}
                    className="px-4 py-2 bg-[#001E36] text-white text-xs font-bold rounded-xl hover:bg-[#002b4d] cursor-pointer transition-colors"
                  >
                    Simpan
                  </button>
                </div>
                {auditNotesSubmitted[activeDrawerTx.id] && (
                  <div className="text-[11px] bg-emerald-50 text-emerald-800 p-2.5 rounded-xl border border-emerald-200 flex items-center gap-1.5">
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                    <span>Catatan Owner tersimpan: "{auditNotesSubmitted[activeDrawerTx.id]}"</span>
                  </div>
                )}
              </div>

            </div>

            {/* Modal Footer Actions */}
            <div className="p-4 sm:p-5 bg-slate-50 border-t border-slate-200/80 flex flex-wrap items-center justify-between gap-3 shrink-0">
              <button
                type="button"
                onClick={() => setShowPrintModal(true)}
                className="inline-flex items-center gap-1.5 px-4 py-2 bg-white border border-slate-300 text-slate-700 text-xs font-bold rounded-xl hover:bg-slate-100 transition-all shadow-2xs cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>Cetak Struk Rekap</span>
              </button>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setActiveDrawerTx(null)}
                  className="px-4 py-2 bg-white border border-slate-200 text-slate-600 hover:text-slate-800 text-xs font-semibold rounded-xl hover:bg-slate-100 transition-colors cursor-pointer"
                >
                  Tutup
                </button>
                <button
                  type="button"
                  onClick={() => {
                    alert(`Transaksi ${activeDrawerTx.refNumber} telah ditandai selesai diperiksa.`);
                    setActiveDrawerTx(null);
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#00529C] hover:bg-[#003d73] text-white text-xs font-bold rounded-xl transition-all shadow-sm cursor-pointer"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>Tandai Selesai Audit</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================= */}
      {/* SIMULATION MODAL: EKSPOR LAPORAN                          */}
      {/* ========================================================= */}
      {showExportModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-xs animate-in fade-in">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-200 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2">
                <div className="p-2 bg-blue-50 text-[#00529C] rounded-xl">
                  <FileSpreadsheet className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-[#001E36]">Ekspor Laporan Transaksi</h3>
                  <p className="text-xs text-slate-500">Unduh data pemeriksaan untuk audit</p>
                </div>
              </div>
              <button 
                onClick={() => setShowExportModal(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-3 text-xs text-slate-600">
              <div className="bg-slate-50 p-3.5 rounded-xl border border-slate-200">
                <div className="flex justify-between py-1">
                  <span>Jumlah Baris Transaksi:</span>
                  <strong className="text-slate-900">{filteredTransactions.length} Data</strong>
                </div>
                <div className="flex justify-between py-1">
                  <span>Total Volume Nominal:</span>
                  <strong className="text-[#00529C]">{formatIDR(kpiData.totalVolume)}</strong>
                </div>
                <div className="flex justify-between py-1">
                  <span>Status Filter:</span>
                  <strong className="text-slate-900">{isFilterActive ? 'Filter Aktif' : 'Semua Data'}</strong>
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">
                  Pilih Format Berkas:
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <div className="border border-[#00529C] bg-blue-50/50 p-2.5 rounded-xl text-center cursor-pointer font-bold text-[#00529C]">
                    Microsoft Excel (.xlsx)
                  </div>
                  <div className="border border-slate-200 p-2.5 rounded-xl text-center cursor-pointer font-medium text-slate-600 hover:bg-slate-50">
                    File CSV Standar (.csv)
                  </div>
                </div>
              </div>

              <div className="text-[11px] text-amber-700 bg-amber-50 p-2.5 rounded-lg border border-amber-200">
                ℹ️ Berkas ekspor mencakup penanda visual transaksi berulang (&lt;1m) dan catatan selisih kasir.
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                onClick={() => setShowExportModal(false)}
                className="px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded-xl"
              >
                Batal
              </button>
              <button
                onClick={() => {
                  alert(`Simulasi ekspor ${filteredTransactions.length} baris transaksi ke berkas Excel berhasil diunduh.`);
                  setShowExportModal(false);
                }}
                className="px-4 py-2 text-xs font-bold text-white bg-[#001E36] hover:bg-[#002b4d] rounded-xl shadow-sm"
              >
                Unduh Berkas Sekarang
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================= */}
      {/* SIMULATION MODAL: CETAK REKAP LAPORAN                    */}
      {/* ========================================================= */}
      {showPrintModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-xs animate-in fade-in">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-200 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2">
                <div className="p-2 bg-orange-50 text-[#FF6600] rounded-xl">
                  <Printer className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-[#001E36]">Cetak Rekap Pemeriksaan</h3>
                  <p className="text-xs text-slate-500">Cetak dokumen rekapitulasi audit transaksi</p>
                </div>
              </div>
              <button 
                onClick={() => setShowPrintModal(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-3 text-xs text-slate-600">
              <p>
                Siapkan printer thermal kasir atau printer dokumen A4 untuk mencetak rangkuman investigasi transaksi.
              </p>
              <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 font-mono text-[11px] space-y-1">
                <div className="font-bold text-center border-b pb-1">AGEN BRILINK POS - REKAP TRANSAKSI</div>
                <div>Periode: 11 Okt 2026</div>
                <div>Total Transaksi: {filteredTransactions.length} Item</div>
                <div>Total Nominal: {formatIDR(kpiData.totalVolume)}</div>
                <div>Transaksi Anomali / Berulang: {kpiData.needsAuditCount} Item</div>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                onClick={() => setShowPrintModal(false)}
                className="px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded-xl"
              >
                Tutup
              </button>
              <button
                onClick={() => {
                  window.print();
                  setShowPrintModal(false);
                }}
                className="px-4 py-2 text-xs font-bold text-white bg-[#FF6600] hover:bg-orange-600 rounded-xl shadow-sm"
              >
                Kirim ke Printer
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
