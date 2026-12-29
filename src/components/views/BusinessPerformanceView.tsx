import { BackLayer } from '../../nav/BackLayer';
import React, { useState, useMemo, useRef, useEffect } from 'react';
import { 
  Download, 
  Calendar as CalendarIcon, 
  ChevronDown, 
  User, 
  X, 
  ArrowUpRight, 
  ArrowDownRight, 
  TrendingUp, 
  Clock, 
  AlertCircle, 
  ArrowUpDown, 
  ArrowUp,
  ArrowDown,
  Check, 
  FileSpreadsheet, 
  Info, 
  Filter,
  BarChart3,
  RotateCw,
  Building2,
  Sparkles,
  ShieldCheck,
  RotateCcw
} from 'lucide-react';
import { Outlet } from '../../types/dashboard';
import { formatIDR, formatNumber } from '../../utils/format';

export interface BusinessPerformanceViewProps {
  selectedOutletId: string;
  selectedPeriod: string;
  onPeriodChange?: (period: string) => void;
  outlets: Outlet[];
  isLoading?: boolean;
}

// Data model for services
export interface ServicePerformanceItem {
  id: string;
  name: string;
  category: 'transfer' | 'tarik_tunai' | 'setor_tunai' | 'tagihan' | 'topup' | 'pulsa';
  txCount: number;
  prevTxCount: number;
  totalVolume: number;
  feeRevenue: number;
  prevFeeRevenue: number;
  avgVolume: number;
  growthTxPercent: number;
  growthFeePercent: number;
}

// Data model for cashiers
export interface CashierPerformanceItem {
  id: string;
  name: string;
  outletId: string;
  outletName: string;
  shiftHours: string;
  weeklyHours: number;
  txCount: number;
  totalVolume: number;
  feeRevenue: number;
  correctionsCount: number;
  correctionsAmount: number;
  reconciliationStatus: 'reconciled' | 'pending';
}

// Data model for synchronized trend chart points
export interface TrendDataPoint {
  date: string;
  dayLabel: string;
  fullDate: string;
  feeRevenue: number;
  prevFeeRevenue: number;
  txCount: number;
  prevTxCount: number;
}

export const BusinessPerformanceView: React.FC<BusinessPerformanceViewProps> = ({
  selectedOutletId,
  selectedPeriod: initialGlobalPeriod,
  onPeriodChange,
  outlets,
  isLoading = false,
}) => {
  // 1. Filter States
  const [period, setPeriod] = useState<string>(
    initialGlobalPeriod === 'today' ? 'today' :
    initialGlobalPeriod === '30d' ? '30d' : 
    initialGlobalPeriod === 'custom' ? 'custom' : '7d'
  );
  const [selectedCashierId, setSelectedCashierId] = useState<string>('all');
  const [isCashierDropdownOpen, setIsCashierDropdownOpen] = useState(false);
  const [isCustomDatePopoverOpen, setIsCustomDatePopoverOpen] = useState(false);

  // Custom date range state
  const [customStartDate, setCustomStartDate] = useState('2026-10-01');
  const [customEndDate, setCustomEndDate] = useState('2026-10-11');

  // Interactive Chart Tooltip State
  const [hoveredPointIndex, setHoveredPointIndex] = useState<number | null>(null);

  // Sinkronisasi rentang waktu otomatis jika rentang pada header global berubah
  useEffect(() => {
    if (!initialGlobalPeriod) return;
    setPeriod(initialGlobalPeriod);
    if (initialGlobalPeriod === 'custom') {
      setIsCustomDatePopoverOpen(true);
    }
  }, [initialGlobalPeriod]);

  // Handler pergantian periode dengan sinkronisasi ke header
  const handleSelectPeriod = (newPeriod: string) => {
    setPeriod(newPeriod);
    if (onPeriodChange) {
      if (newPeriod === 'this_month' || newPeriod === 'last_month') {
        onPeriodChange('30d');
      } else {
        onPeriodChange(newPeriod);
      }
    }
  };

  // Table Sorting States
  const [serviceSortKey, setServiceSortKey] = useState<keyof ServicePerformanceItem>('feeRevenue');
  const [serviceSortDir, setServiceSortDir] = useState<'asc' | 'desc'>('desc');
  const [cashierSortKey, setCashierSortKey] = useState<keyof CashierPerformanceItem>('feeRevenue');
  const [cashierSortDir, setCashierSortDir] = useState<'asc' | 'desc'>('desc');

  // Modals & Feedback
  const [selectedServiceDetail, setSelectedServiceDetail] = useState<ServicePerformanceItem | null>(null);
  const [showExportModal, setShowExportModal] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  // Real-time Refresh State
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [syncTime, setSyncTime] = useState('17 Oktober 2026, 14.00 WIB');

  const handleRefresh = () => {
    setIsRefreshing(true);
    setTimeout(() => {
      setIsRefreshing(false);
      setSyncTime('Baru saja');
      triggerToast('Data performa bisnis berhasil diperbarui secara realtime');
    }, 600);
  };

  // Dropdown click outside listeners
  const cashierDropdownRef = useRef<HTMLDivElement>(null);
  const customDateBtnRef = useRef<HTMLButtonElement>(null);
  const customDatePopoverRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (cashierDropdownRef.current && !cashierDropdownRef.current.contains(target)) {
        setIsCashierDropdownOpen(false);
      }
      if (
        customDatePopoverRef.current &&
        !customDatePopoverRef.current.contains(target) &&
        customDateBtnRef.current &&
        !customDateBtnRef.current.contains(target)
      ) {
        setIsCustomDatePopoverOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const triggerToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 3000);
  };

  // Resolve current active outlet info
  const currentOutlet = useMemo(() => {
    if (selectedOutletId === 'all') return null;
    return outlets.find((o) => o.id === selectedOutletId) || null;
  }, [selectedOutletId, outlets]);

  const outletDisplayName = currentOutlet ? currentOutlet.name : 'Semua Outlet (4 Gerai)';

  // Period label & comparison date display
  const periodDisplay = useMemo(() => {
    switch (period) {
      case 'today':
        return {
          label: 'Hari ini',
          actualRange: '11 Oktober 2026',
          compareRange: '10 Oktober 2026',
          shortCompare: 'vs kemarin',
        };
      case '7d':
        return {
          label: '7 hari terakhir',
          actualRange: '05 Okt – 11 Okt 2026',
          compareRange: '28 Sep – 04 Okt 2026',
          shortCompare: 'vs 7 hari lalu',
        };
      case '30d':
        return {
          label: '30 hari terakhir',
          actualRange: '11 Sep – 11 Okt 2026',
          compareRange: '11 Agu – 10 Sep 2026',
          shortCompare: 'vs 30 hari lalu',
        };
      case 'this_month':
        return {
          label: 'Bulan ini',
          actualRange: '01 Okt – 11 Okt 2026',
          compareRange: '01 Sep – 11 Sep 2026',
          shortCompare: 'vs bulan lalu (MTD)',
        };
      case 'last_month':
        return {
          label: 'Bulan sebelumnya',
          actualRange: '01 Sep – 30 Sep 2026',
          compareRange: '01 Agu – 31 Agu 2026',
          shortCompare: 'vs Agustus 2026',
        };
      case 'custom':
        return {
          label: 'Rentang khusus',
          actualRange: `${customStartDate} – ${customEndDate}`,
          compareRange: 'Periode ekuivalen sebelumnya',
          shortCompare: 'vs periode lalu',
        };
      default:
        return {
          label: '7 hari terakhir',
          actualRange: '05 Okt – 11 Okt 2026',
          compareRange: '28 Sep – 04 Okt 2026',
          shortCompare: 'vs periode lalu',
        };
    }
  }, [period, customStartDate, customEndDate]);

  // Available Cashiers list (filtered by outlet)
  const availableCashiers = useMemo(() => {
    const all = [
      { id: 'ksr-01', name: 'Budi Santoso', outletId: 'out-01', outletName: 'Outlet Pasar Minggu', shiftHours: 'Shift Pagi (07.00 – 15.00)' },
      { id: 'ksr-02', name: 'Ahmad Fauzi', outletId: 'out-01', outletName: 'Outlet Pasar Minggu', shiftHours: 'Shift Siang (15.00 – 23.00)' },
      { id: 'ksr-03', name: 'Siti Rahmawati', outletId: 'out-02', outletName: 'Outlet Tebet Raya', shiftHours: 'Shift Pagi (07.00 – 15.00)' },
      { id: 'ksr-04', name: 'Rian Pratama', outletId: 'out-03', outletName: 'Outlet Kebayoran Lama', shiftHours: 'Shift Normal (08.00 – 17.00)' },
      { id: 'ksr-05', name: 'Dewi Lestari', outletId: 'out-04', outletName: 'Outlet Depok Margonda', shiftHours: 'Shift Pagi (07.00 – 15.00)' },
    ];
    if (selectedOutletId === 'all') return all;
    return all.filter((k) => k.outletId === selectedOutletId);
  }, [selectedOutletId]);

  const activeCashierName = useMemo(() => {
    if (selectedCashierId === 'all') return null;
    const c = availableCashiers.find((item) => item.id === selectedCashierId);
    return c ? c.name : null;
  }, [selectedCashierId, availableCashiers]);

  // Dynamic Multiplier based on Outlet & Period
  const factor = useMemo(() => {
    let outletMult = selectedOutletId === 'all' ? 1.0 : 0.32;
    let periodMult = 1.0;
    if (period === 'today') periodMult = 0.16;
    if (period === '7d') periodMult = 1.0;
    if (period === '30d') periodMult = 3.6;
    if (period === 'this_month') periodMult = 1.85;
    if (period === 'last_month') periodMult = 3.6;
    if (period === 'custom') periodMult = 1.4;
    if (selectedCashierId !== 'all') outletMult *= 0.45;
    return outletMult * periodMult;
  }, [selectedOutletId, period, selectedCashierId]);

  // 2. Base Metrics for 4 Cards
  const kpiData = useMemo(() => {
    const baseFee = Math.round(16850000 * factor);
    const prevFee = Math.round(baseFee / 1.142);
    const feeGrowth = 14.2;

    const baseTx = Math.round(4366 * factor);
    const prevTx = Math.round(baseTx / 1.124);
    const txGrowth = 12.4;

    const baseVolume = Math.round(1673854000 * factor);
    const prevVolume = Math.round(baseVolume / 1.086);
    const volumeGrowth = 8.6;

    // Estimasi Keuntungan: Sesuai aturan user jika biaya belum tersedia lengkap
    const estimatedProfit = Math.round(baseFee * 0.74); // 74% estimasi margin kotor setelah komisi/operasional

    return {
      feeRevenue: baseFee,
      prevFeeRevenue: prevFee,
      feeGrowth,
      estimatedProfit,
      totalTx: baseTx,
      prevTotalTx: prevTx,
      txGrowth,
      totalVolume: baseVolume,
      prevTotalVolume: prevVolume,
      volumeGrowth,
    };
  }, [factor]);

  // 3. Trend Data for Synchronized Dual Chart (Mengikuti rentang waktu dari header secara presisi)
  const trendPoints: TrendDataPoint[] = useMemo(() => {
    // A. HARI INI: Data per jam (08.00 - 20.00 WIB)
    if (period === 'today') {
      const hours = ['08:00', '10:00', '12:00', '14:00', '16:00', '18:00', '20:00'];
      const hourlyMultipliers = [0.75, 1.15, 1.6, 1.1, 1.45, 1.85, 1.25];
      return hours.map((hr, idx) => {
        const mult = hourlyMultipliers[idx] || 1.0;
        const tx = Math.round((42 * mult) * factor * 2.5);
        const fee = Math.round(tx * 3850);
        const prevFee = Math.round(fee * 0.88);
        return {
          date: hr,
          dayLabel: 'WIB',
          fullDate: `Hari ini, 11 Okt 2026 pukul ${hr} WIB`,
          feeRevenue: fee,
          prevFeeRevenue: prevFee,
          txCount: tx,
          prevTxCount: Math.round(tx * 0.88),
        };
      });
    }

    // B. 30 HARI TERAKHIR (11 Sep – 11 Okt 2026): 9 titik interval waktu proporsional
    if (period === '30d') {
      const days30 = [
        { d: '12 Sep', day: 'Sab', full: 'Sabtu, 12 Sep 2026', tx: 395, fee: 1520000, pFee: 1350000 },
        { d: '16 Sep', day: 'Rab', full: 'Rabu, 16 Sep 2026', tx: 420, fee: 1640000, pFee: 1450000 },
        { d: '20 Sep', day: 'Min', full: 'Minggu, 20 Sep 2026', tx: 480, fee: 1880000, pFee: 1650000 },
        { d: '24 Sep', day: 'Kam', full: 'Kamis, 24 Sep 2026', tx: 450, fee: 1760000, pFee: 1560000 },
        { d: '28 Sep', day: 'Sen', full: 'Senin, 28 Sep 2026', tx: 510, fee: 2010000, pFee: 1780000 },
        { d: '02 Okt', day: 'Jum', full: 'Jumat, 02 Okt 2026', tx: 560, fee: 2210000, pFee: 1940000 },
        { d: '05 Okt', day: 'Sen', full: 'Senin, 05 Okt 2026', tx: 615, fee: 2420000, pFee: 2100000 },
        { d: '08 Okt', day: 'Kam', full: 'Kamis, 08 Okt 2026', tx: 670, fee: 2650000, pFee: 2320000 },
        { d: '11 Okt', day: 'Min', full: 'Minggu, 11 Okt 2026', tx: 730, fee: 2890000, pFee: 2480000 },
      ];
      return days30.map((pt) => ({
        date: pt.d,
        dayLabel: pt.day,
        fullDate: pt.full,
        feeRevenue: Math.round(pt.fee * factor),
        prevFeeRevenue: Math.round(pt.pFee * factor),
        txCount: Math.round(pt.tx * factor),
        prevTxCount: Math.round(pt.tx * 0.88 * factor),
      }));
    }

    // C. BULAN INI (01 Okt – 11 Okt 2026 MTD): Titik harian berjalan
    if (period === 'this_month') {
      const daysThisMonth = [
        { d: '01 Okt', day: 'Kam', full: 'Kamis, 01 Okt 2026', tx: 430, fee: 1680000, pFee: 1490000 },
        { d: '03 Okt', day: 'Sab', full: 'Sabtu, 03 Okt 2026', tx: 490, fee: 1920000, pFee: 1690000 },
        { d: '05 Okt', day: 'Sen', full: 'Senin, 05 Okt 2026', tx: 412, fee: 1580000, pFee: 1420000 },
        { d: '07 Okt', day: 'Rab', full: 'Rabu, 07 Okt 2026', tx: 520, fee: 2050000, pFee: 1810000 },
        { d: '08 Okt', day: 'Kam', full: 'Kamis, 08 Okt 2026', tx: 490, fee: 1910000, pFee: 1720000 },
        { d: '09 Okt', day: 'Jum', full: 'Jumat, 09 Okt 2026', tx: 615, fee: 2420000, pFee: 2100000 },
        { d: '10 Okt', day: 'Sab', full: 'Sabtu, 10 Okt 2026', tx: 685, fee: 2710000, pFee: 2350000 },
        { d: '11 Okt', day: 'Min', full: 'Minggu, 11 Okt 2026', tx: 730, fee: 2890000, pFee: 2480000 },
      ];
      return daysThisMonth.map((pt) => ({
        date: pt.d,
        dayLabel: pt.day,
        fullDate: pt.full,
        feeRevenue: Math.round(pt.fee * factor),
        prevFeeRevenue: Math.round(pt.pFee * factor),
        txCount: Math.round(pt.tx * factor),
        prevTxCount: Math.round(pt.tx * 0.88 * factor),
      }));
    }

    // D. BULAN LALU (01 Sep – 30 Sep 2026): Titik checkpoint September
    if (period === 'last_month') {
      const daysLastMonth = [
        { d: '05 Sep', day: 'Sab', full: '01–05 September 2026', tx: 380, fee: 1450000, pFee: 1310000 },
        { d: '10 Sep', day: 'Kam', full: '06–10 September 2026', tx: 410, fee: 1590000, pFee: 1420000 },
        { d: '15 Sep', day: 'Sel', full: '11–15 September 2026', tx: 450, fee: 1740000, pFee: 1540000 },
        { d: '20 Sep', day: 'Min', full: '16–20 September 2026', tx: 490, fee: 1900000, pFee: 1670000 },
        { d: '25 Sep', day: 'Jum', full: '21–25 September 2026', tx: 540, fee: 2110000, pFee: 1840000 },
        { d: '30 Sep', day: 'Rab', full: '26–30 September 2026', tx: 600, fee: 2350000, pFee: 2040000 },
      ];
      return daysLastMonth.map((pt) => ({
        date: pt.d,
        dayLabel: pt.day,
        fullDate: pt.full,
        feeRevenue: Math.round(pt.fee * factor),
        prevFeeRevenue: Math.round(pt.pFee * factor),
        txCount: Math.round(pt.tx * factor),
        prevTxCount: Math.round(pt.tx * 0.88 * factor),
      }));
    }

    // E. RENTANG KUSTOM: Dihasilkan secara dinamis berdasarkan input tanggal
    if (period === 'custom') {
      const start = new Date(customStartDate);
      const end = new Date(customEndDate);
      const dayNames = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];
      const fullDayNames = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
      const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];

      if (!isNaN(start.getTime()) && !isNaN(end.getTime()) && start <= end) {
        const diffDays = Math.ceil(Math.abs(end.getTime() - start.getTime()) / (1000 * 60 * 60 * 24)) + 1;
        const pts: TrendDataPoint[] = [];

        if (diffDays <= 8) {
          for (let i = 0; i < diffDays; i++) {
            const d = new Date(start);
            d.setDate(start.getDate() + i);
            const dateStr = `${String(d.getDate()).padStart(2, '0')} ${monthNames[d.getMonth()]}`;
            const dayLabel = dayNames[d.getDay()];
            const fullDate = `${fullDayNames[d.getDay()]}, ${dateStr} ${d.getFullYear()}`;
            const tx = Math.round((390 + (i * 35)) * factor);
            const fee = Math.round(tx * 3800);
            pts.push({
              date: dateStr,
              dayLabel,
              fullDate,
              feeRevenue: fee,
              prevFeeRevenue: Math.round(fee * 0.88),
              txCount: tx,
              prevTxCount: Math.round(tx * 0.88),
            });
          }
        } else {
          const stepCount = 7;
          for (let i = 0; i <= stepCount; i++) {
            const progress = i / stepCount;
            const pointTime = start.getTime() + progress * (end.getTime() - start.getTime());
            const d = new Date(pointTime);
            const dateStr = `${String(d.getDate()).padStart(2, '0')} ${monthNames[d.getMonth()]}`;
            const dayLabel = dayNames[d.getDay()];
            const fullDate = `${fullDayNames[d.getDay()]}, ${dateStr} ${d.getFullYear()}`;
            const tx = Math.round((410 + (i * 40)) * factor);
            const fee = Math.round(tx * 3800);
            pts.push({
              date: dateStr,
              dayLabel,
              fullDate,
              feeRevenue: fee,
              prevFeeRevenue: Math.round(fee * 0.88),
              txCount: tx,
              prevTxCount: Math.round(tx * 0.88),
            });
          }
        }
        return pts;
      }
    }

    // F. DEFAULT: 7 HARI TERAKHIR (05 Okt – 11 Okt 2026)
    const days = [
      { d: '05 Okt', day: 'Sen', full: 'Senin, 05 Okt 2026', tx: 412, fee: 1580000, pFee: 1420000 },
      { d: '06 Okt', day: 'Sel', full: 'Selasa, 06 Okt 2026', tx: 458, fee: 1740000, pFee: 1530000 },
      { d: '07 Okt', day: 'Rab', full: 'Rabu, 07 Okt 2026', tx: 520, fee: 2050000, pFee: 1810000 },
      { d: '08 Okt', day: 'Kam', full: 'Kamis, 08 Okt 2026', tx: 490, fee: 1910000, pFee: 1720000 },
      { d: '09 Okt', day: 'Jum', full: 'Jumat, 09 Okt 2026', tx: 615, fee: 2420000, pFee: 2100000 },
      { d: '10 Okt', day: 'Sab', full: 'Sabtu, 10 Okt 2026', tx: 685, fee: 2710000, pFee: 2350000 },
      { d: '11 Okt', day: 'Min', full: 'Minggu, 11 Okt 2026', tx: 730, fee: 2890000, pFee: 2480000 },
    ];

    return days.map((pt) => ({
      date: pt.d,
      dayLabel: pt.day,
      fullDate: pt.full,
      feeRevenue: Math.round(pt.fee * factor),
      prevFeeRevenue: Math.round(pt.pFee * factor),
      txCount: Math.round(pt.tx * factor),
      prevTxCount: Math.round(pt.tx * 0.88 * factor),
    }));
  }, [period, factor, customStartDate, customEndDate]);

  // Selalu arahkan highlight default ke titik data terakhir yang aktif
  useEffect(() => {
    if (trendPoints.length > 0) {
      setHoveredPointIndex(trendPoints.length - 1);
    }
  }, [trendPoints]);

  // Max values for chart coordinates
  const maxFeeRevenue = useMemo(() => {
    const maxVal = Math.max(...trendPoints.map((p) => Math.max(p.feeRevenue, p.prevFeeRevenue)));
    return Math.ceil(maxVal * 1.15);
  }, [trendPoints]);

  const maxTxCount = useMemo(() => {
    const maxVal = Math.max(...trendPoints.map((p) => p.txCount));
    return Math.ceil(maxVal * 1.2);
  }, [trendPoints]);

  // 5 Ticks for Y-Axis Fee Chart
  const feeYTicks = useMemo(() => {
    return [
      maxFeeRevenue,
      Math.round(maxFeeRevenue * 0.75),
      Math.round(maxFeeRevenue * 0.5),
      Math.round(maxFeeRevenue * 0.25),
      0,
    ];
  }, [maxFeeRevenue]);

  // Precomputed polyline coordinates for SVG lines (viewBox 0 0 1000 160)
  const activeFeePolyline = useMemo(() => {
    const count = trendPoints.length;
    if (count <= 1) return '0,160 1000,160';
    return trendPoints
      .map((pt, i) => {
        const x = (i / (count - 1)) * 1000;
        const y = Math.max(8, Math.min(152, 160 - (pt.feeRevenue / maxFeeRevenue) * 144));
        return `${x},${y}`;
      })
      .join(' ');
  }, [trendPoints, maxFeeRevenue]);

  const compareFeePolyline = useMemo(() => {
    const count = trendPoints.length;
    if (count <= 1) return '0,160 1000,160';
    return trendPoints
      .map((pt, i) => {
        const x = (i / (count - 1)) * 1000;
        const y = Math.max(8, Math.min(152, 160 - (pt.prevFeeRevenue / maxFeeRevenue) * 144));
        return `${x},${y}`;
      })
      .join(' ');
  }, [trendPoints, maxFeeRevenue]);

  // 4. Services Analysis Data (Kategori resmi BRILink POS)
  const rawServices: ServicePerformanceItem[] = useMemo(() => {
    const list: Omit<ServicePerformanceItem, 'growthTxPercent' | 'growthFeePercent'>[] = [
      {
        id: 'srv-01',
        name: 'Transfer Antar Bank Online',
        category: 'transfer',
        txCount: Math.round(1420 * factor),
        prevTxCount: Math.round(1105 * factor),
        totalVolume: Math.round(568000000 * factor),
        feeRevenue: Math.round(7100000 * factor),
        prevFeeRevenue: Math.round(5525000 * factor),
        avgVolume: 400000,
      },
      {
        id: 'srv-02',
        name: 'Transfer Sesama BRI',
        category: 'transfer',
        txCount: Math.round(1180 * factor),
        prevTxCount: Math.round(1020 * factor),
        totalVolume: Math.round(413000000 * factor),
        feeRevenue: Math.round(3540000 * factor),
        prevFeeRevenue: Math.round(3060000 * factor),
        avgVolume: 350000,
      },
      {
        id: 'srv-03',
        name: 'Tarik Tunai Kartu Debit BRI',
        category: 'tarik_tunai',
        txCount: Math.round(840 * factor),
        prevTxCount: Math.round(760 * factor),
        totalVolume: Math.round(378000000 * factor),
        feeRevenue: Math.round(2940000 * factor),
        prevFeeRevenue: Math.round(2660000 * factor),
        avgVolume: 450000,
      },
      {
        id: 'srv-04',
        name: 'Top Up Dompet Digital (DANA/OVO/GoPay)',
        category: 'topup',
        txCount: Math.round(460 * factor),
        prevTxCount: Math.round(390 * factor),
        totalVolume: Math.round(115000000 * factor),
        feeRevenue: Math.round(1380000 * factor),
        prevFeeRevenue: Math.round(1170000 * factor),
        avgVolume: 250000,
      },
      {
        id: 'srv-05',
        name: 'Setor Tunai Simpanan BRI',
        category: 'setor_tunai',
        txCount: Math.round(240 * factor),
        prevTxCount: Math.round(210 * factor),
        totalVolume: Math.round(144000000 * factor),
        feeRevenue: Math.round(960000 * factor),
        prevFeeRevenue: Math.round(840000 * factor),
        avgVolume: 600000,
      },
      {
        id: 'srv-06',
        name: 'Pembayaran Tagihan Listrik PLN',
        category: 'tagihan',
        txCount: Math.round(340 * factor),
        prevTxCount: Math.round(396 * factor),
        totalVolume: Math.round(85000000 * factor),
        feeRevenue: Math.round(680000 * factor),
        prevFeeRevenue: Math.round(792000 * factor),
        avgVolume: 250000,
      },
      {
        id: 'srv-07',
        name: 'Pembelian Pulsa & Paket Data',
        category: 'pulsa',
        txCount: Math.round(210 * factor),
        prevTxCount: Math.round(195 * factor),
        totalVolume: Math.round(18900000 * factor),
        feeRevenue: Math.round(315000 * factor),
        prevFeeRevenue: Math.round(292500 * factor),
        avgVolume: 90000,
      },
    ];

    return list.map((item) => ({
      ...item,
      growthTxPercent: Math.round(((item.txCount - item.prevTxCount) / (item.prevTxCount || 1)) * 1000) / 10,
      growthFeePercent: Math.round(((item.feeRevenue - item.prevFeeRevenue) / (item.prevFeeRevenue || 1)) * 1000) / 10,
    }));
  }, [factor]);

  // Sorted Services Table
  const sortedServices = useMemo(() => {
    return [...rawServices].sort((a, b) => {
      const aVal = a[serviceSortKey];
      const bVal = b[serviceSortKey];
      if (typeof aVal === 'string' && typeof bVal === 'string') {
        return serviceSortDir === 'asc' ? aVal.localeCompare(bVal) : bVal.localeCompare(aVal);
      }
      return serviceSortDir === 'asc' ? Number(aVal) - Number(bVal) : Number(bVal) - Number(aVal);
    });
  }, [rawServices, serviceSortKey, serviceSortDir]);

  // Toggle sorting on Service table
  const handleServiceSort = (key: keyof ServicePerformanceItem) => {
    if (serviceSortKey === key) {
      setServiceSortDir(serviceSortDir === 'asc' ? 'desc' : 'asc');
    } else {
      setServiceSortKey(key);
      setServiceSortDir('desc');
    }
  };


  // 5. Cashier Performance Data
  const rawCashiers: CashierPerformanceItem[] = useMemo(() => {
    const list: CashierPerformanceItem[] = [
      {
        id: 'ksr-01',
        name: 'Budi Santoso',
        outletId: 'out-01',
        outletName: 'Outlet Pasar Minggu',
        shiftHours: 'Shift Pagi (07.00 – 15.00) · 40 jam/minggu',
        weeklyHours: 40,
        txCount: Math.round(1350 * factor),
        totalVolume: Math.round(520000000 * factor),
        feeRevenue: Math.round(5420000 * factor),
        correctionsCount: 0,
        correctionsAmount: 0,
        reconciliationStatus: 'reconciled',
      },
      {
        id: 'ksr-02',
        name: 'Ahmad Fauzi',
        outletId: 'out-01',
        outletName: 'Outlet Pasar Minggu',
        shiftHours: 'Shift Siang (15.00 – 23.00) · 38 jam/minggu',
        weeklyHours: 38,
        txCount: Math.round(1120 * factor),
        totalVolume: Math.round(410000000 * factor),
        feeRevenue: Math.round(4350000 * factor),
        correctionsCount: 1,
        correctionsAmount: 25000,
        reconciliationStatus: 'reconciled',
      },
      {
        id: 'ksr-03',
        name: 'Siti Rahmawati',
        outletId: 'out-02',
        outletName: 'Outlet Tebet Raya',
        shiftHours: 'Shift Pagi (07.00 – 15.00) · 36 jam/minggu',
        weeklyHours: 36,
        txCount: Math.round(890 * factor),
        totalVolume: Math.round(330000000 * factor),
        feeRevenue: Math.round(3480000 * factor),
        correctionsCount: 2,
        correctionsAmount: 50000,
        reconciliationStatus: 'pending',
      },
      {
        id: 'ksr-04',
        name: 'Rian Pratama',
        outletId: 'out-03',
        outletName: 'Outlet Kebayoran Lama',
        shiftHours: 'Shift Normal (08.00 – 17.00) · 42 jam/minggu',
        weeklyHours: 42,
        txCount: Math.round(980 * factor),
        totalVolume: Math.round(380000000 * factor),
        feeRevenue: Math.round(3820000 * factor),
        correctionsCount: 0,
        correctionsAmount: 0,
        reconciliationStatus: 'reconciled',
      },
      {
        id: 'ksr-05',
        name: 'Dewi Lestari',
        outletId: 'out-04',
        outletName: 'Outlet Depok Margonda',
        shiftHours: 'Shift Pagi (07.00 – 15.00) · 35 jam/minggu',
        weeklyHours: 35,
        txCount: Math.round(780 * factor),
        totalVolume: Math.round(290000000 * factor),
        feeRevenue: Math.round(2980000 * factor),
        correctionsCount: 0,
        correctionsAmount: 0,
        reconciliationStatus: 'reconciled',
      },
    ];

    let filtered = list;
    if (selectedOutletId !== 'all') {
      filtered = filtered.filter((c) => c.outletId === selectedOutletId);
    }
    if (selectedCashierId !== 'all') {
      filtered = filtered.filter((c) => c.id === selectedCashierId);
    }
    return filtered;
  }, [factor, selectedOutletId, selectedCashierId]);

  // Sorted Cashiers Table
  const sortedCashiers = useMemo(() => {
    return [...rawCashiers].sort((a, b) => {
      const aVal = a[cashierSortKey];
      const bVal = b[cashierSortKey];
      if (typeof aVal === 'string' && typeof bVal === 'string') {
        return cashierSortDir === 'asc' ? aVal.localeCompare(bVal) : bVal.localeCompare(aVal);
      }
      return cashierSortDir === 'asc' ? Number(aVal) - Number(bVal) : Number(bVal) - Number(aVal);
    });
  }, [rawCashiers, cashierSortKey, cashierSortDir]);

  const handleCashierSort = (key: keyof CashierPerformanceItem) => {
    if (cashierSortKey === key) {
      setCashierSortDir(cashierSortDir === 'asc' ? 'desc' : 'asc');
    } else {
      setCashierSortKey(key);
      setCashierSortDir('desc');
    }
  };


  // Scroll to table smoothly
  const scrollToServicesTable = () => {
    const el = document.getElementById('services-table-section');
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const selectedPoint = (hoveredPointIndex !== null && trendPoints[hoveredPointIndex]) ? trendPoints[hoveredPointIndex] : (trendPoints[trendPoints.length - 1] || null);

  return (
    <div className="space-y-5 animate-in fade-in duration-200">
      {/* Toast Notification */}
      {toastMessage && (
        <div className="fixed bottom-6 right-6 z-50 bg-[#001E36] text-white px-4 py-2.5 rounded-lg shadow-xl text-xs font-semibold flex items-center gap-2 border border-slate-700 animate-in slide-in-from-bottom-2">
          <Check className="w-4 h-4 text-[#FF6600]" />
          <span>{toastMessage}</span>
        </div>
      )}

      {/* =========================================================================
          2. PEMBUKA HALAMAN: EXECUTIVE DEEP NAVY BANNER
          - Desain banner Deep Navy modern (#001E36)
          - Tanpa ikon di kiri teks Performa Bisnis
          - Tanpa label "Live Core Banking BRI" dan "Modul Analitik Eksekutif"
          - Tipografi judul putih tegas, deskripsi informatif, dan metadata pill
          - Tombol aksi refresh sinkronisasi dan Ekspor Laporan
          ========================================================================= */}
      <section className="relative overflow-hidden rounded-3xl bg-gradient-to-r from-[#001E36] via-[#002642] to-[#001E36] border border-slate-800 p-6 sm:p-7 shadow-md text-white">
        {/* Ambient Lighting Gradients */}
        <div className="absolute -right-16 -top-16 w-64 h-64 bg-[#00529C]/35 rounded-full blur-3xl pointer-events-none" />
        <div className="absolute right-48 -bottom-16 w-52 h-52 bg-[#FF6600]/20 rounded-full blur-2xl pointer-events-none" />

        <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-5">
          {/* Left: Title, Description, & Metadata Pills (Clean layout without icon or top badges) */}
          <div className="space-y-2">
            <div>
              <h1 className="text-2xl sm:text-3xl font-extrabold text-white tracking-tight leading-tight">
                Performa Bisnis
              </h1>
              <p className="text-xs sm:text-sm text-slate-300 mt-1 max-w-2xl leading-relaxed">
                Pantau perputaran omzet transaksi, pendapatan fee agen, dan produktivitas gerai secara terpusat.
              </p>
            </div>

            {/* Metadata Pills */}
            <div className="flex items-center gap-2 flex-wrap pt-1 text-xs">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/10 backdrop-blur-xs border border-white/15 text-slate-200 font-medium">
                <Building2 className="w-3.5 h-3.5 text-[#FF6600]" />
                <span>{outletDisplayName}</span>
              </span>
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/10 backdrop-blur-xs border border-white/15 text-slate-300 text-[11px]">
                <Clock className="w-3 h-3 text-slate-400" />
                <span>Update: {syncTime}</span>
              </span>
            </div>
          </div>

          {/* Right Action Buttons */}
          <div className="flex items-center gap-2.5 shrink-0 self-start md:self-center">
            <button
              type="button"
              onClick={handleRefresh}
              className={`p-2.5 rounded-xl bg-white/10 hover:bg-white/20 border border-white/20 text-white transition-all cursor-pointer shadow-xs ${
                isRefreshing ? 'animate-spin text-[#FF6600]' : ''
              }`}
              title="Perbarui data performa sekarang"
            >
              <RotateCw className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setShowExportModal(true)}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white hover:bg-slate-100 text-[#001E36] text-xs font-extrabold shadow-md hover:shadow-lg transition-all cursor-pointer active:scale-98"
            >
              <Download className="w-4 h-4 text-[#FF6600]" />
              <span>Ekspor Laporan</span>
            </button>
          </div>
        </div>
      </section>

      {/* =========================================================================
          3. BARIS KONTROL FILTER: DESAIN TAB KAPSUL CEPAT (SEGMENTED QUICK PILLS)
          - Kiri: Tab kapsul 1-klik (Hari ini, 7 Hari, Bulan ini, Bulan lalu, Kustom)
          - Kanan: Tombol pemilihan kasir, reset filter, dan chip kasir aktif
          - Label sinkronisasi dihapus sesuai permintaan
          ========================================================================= */}
      <section className="space-y-2">
        <div className="bg-white border border-slate-200/90 rounded-2xl p-2.5 sm:px-4 sm:py-3 shadow-2xs min-h-[50px] relative">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-3">
            {/* SISI KIRI: TAB KAPSUL PERIODE CEPAT (3-Kolom Sempurna di Mobile, Flex Inline di Desktop) */}
            <div className="w-full sm:w-auto">
              <div className="grid grid-cols-3 sm:flex sm:items-center p-1 bg-slate-100/90 rounded-xl border border-slate-200/80 shadow-2xs w-full sm:w-auto gap-1 sm:gap-0.5">
                {[
                  { id: 'today', label: 'Hari ini' },
                  { id: '7d', label: '7 Hari' },
                  { id: '30d', label: '30 Hari' },
                  { id: 'this_month', label: 'Bulan ini' },
                  { id: 'last_month', label: 'Bulan lalu' },
                ].map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => {
                      handleSelectPeriod(tab.id);
                      setIsCustomDatePopoverOpen(false);
                    }}
                    className={`px-2 sm:px-3 py-1.5 text-xs font-bold rounded-lg transition-all cursor-pointer text-center flex items-center justify-center whitespace-nowrap ${
                      period === tab.id
                        ? 'bg-[#001E36] text-white shadow-xs'
                        : 'text-slate-600 hover:text-slate-900 hover:bg-white/70'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
                <button
                  ref={customDateBtnRef}
                  type="button"
                  onClick={() => {
                    setIsCustomDatePopoverOpen(!isCustomDatePopoverOpen);
                  }}
                  className={`px-2 sm:px-3 py-1.5 text-xs font-bold rounded-lg transition-all cursor-pointer flex items-center justify-center gap-1 sm:gap-1.5 whitespace-nowrap ${
                    period === 'custom'
                      ? 'bg-[#001E36] text-white shadow-xs'
                      : 'text-slate-600 hover:text-slate-900 hover:bg-white/70'
                  }`}
                >
                  <span>Kustom</span>
                  <CalendarIcon className="w-3 h-3 opacity-70 shrink-0" />
                </button>
              </div>
            </div>

            {/* SISI KANAN / ROW 2 DI MOBILE: TOMBOL PEMILIHAN KASIR & KONTROL RESET */}
            <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 w-full sm:w-auto">
              {/* CHIP KASIR AKTIF (Desktop view) */}
              {selectedCashierId !== 'all' && activeCashierName && (
                <span className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-[#FFF0E6] text-[#001E36] border border-[#FF6600]/30 shadow-2xs">
                  <span>Kasir: {activeCashierName}</span>
                  <button
                    type="button"
                    onClick={() => setSelectedCashierId('all')}
                    className="hover:text-[#FF6600] cursor-pointer"
                    title="Hapus filter kasir"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </span>
              )}

              {/* CHIP RENTANG TANGGAL KUSTOM AKTIF (Desktop view) */}
              {period === 'custom' && (
                <span className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-sky-50 text-[#00529C] border border-sky-200 shadow-2xs">
                  <CalendarIcon className="w-3.5 h-3.5 text-[#00529C]" />
                  <span>{customStartDate} s/d {customEndDate}</span>
                  <button
                    type="button"
                    onClick={() => setIsCustomDatePopoverOpen(true)}
                    className="hover:text-[#001E36] cursor-pointer ml-0.5 text-[10px] underline font-bold"
                    title="Ubah rentang tanggal"
                  >
                    Ubah
                  </button>
                </span>
              )}

              {/* DROPDOWN KASIR & RESET */}
              <div className="flex items-center gap-2 w-full sm:w-auto">
                <div className="relative flex-1 sm:flex-initial" ref={cashierDropdownRef}>
                  <button
                    type="button"
                    onClick={() => setIsCashierDropdownOpen(!isCashierDropdownOpen)}
                    className={`h-9 sm:h-10 px-3 sm:px-3.5 flex items-center justify-between gap-2 rounded-lg border text-xs font-semibold cursor-pointer transition-all w-full sm:w-[195px] shadow-2xs ${
                      selectedCashierId !== 'all'
                        ? 'border-[#00529C]/40 bg-blue-50/50 text-[#00529C]'
                        : 'border-slate-200 bg-slate-50/90 hover:bg-slate-100 text-[#001E36]'
                    }`}
                    title="Filter berdasarkan petugas kasir"
                  >
                    <div className="flex items-center gap-2 truncate">
                      <User className={`w-3.5 h-3.5 shrink-0 ${selectedCashierId !== 'all' ? 'text-[#00529C]' : 'text-slate-500'}`} />
                      <span className="truncate">
                        {selectedCashierId === 'all' ? 'Semua kasir' : activeCashierName || 'Kasir'}
                      </span>
                    </div>
                    <ChevronDown className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  </button>

                  {isCashierDropdownOpen && (
                    <div className="absolute left-0 sm:left-auto right-0 mt-1.5 w-full sm:w-[220px] bg-white rounded-lg shadow-xl border border-slate-200 py-1.5 z-30 animate-in fade-in zoom-in-95">
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedCashierId('all');
                          setIsCashierDropdownOpen(false);
                        }}
                        className={`w-full px-3.5 py-2 text-left text-xs flex items-center justify-between hover:bg-slate-50 cursor-pointer transition-colors ${
                          selectedCashierId === 'all' ? 'font-bold text-[#00529C] bg-blue-50/60' : 'text-slate-700'
                        }`}
                      >
                        <span>Semua kasir</span>
                        {selectedCashierId === 'all' && <Check className="w-3.5 h-3.5 text-[#00529C]" />}
                      </button>
                      <div className="border-t border-slate-100 my-1"></div>
                      {availableCashiers.map((c) => (
                        <button
                          key={c.id}
                          type="button"
                          onClick={() => {
                            setSelectedCashierId(c.id);
                            setIsCashierDropdownOpen(false);
                          }}
                          className={`w-full px-3.5 py-2 text-left text-xs flex items-center justify-between hover:bg-slate-50 cursor-pointer transition-colors ${
                            selectedCashierId === c.id ? 'font-bold text-[#00529C] bg-blue-50/60' : 'text-slate-700'
                          }`}
                        >
                          <div className="truncate">
                            <div className="truncate font-medium">{c.name}</div>
                            <div className="text-[10px] text-slate-400 font-normal">{c.outletName}</div>
                          </div>
                          {selectedCashierId === c.id && <Check className="w-3.5 h-3.5 text-[#00529C]" />}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {/* TOMBOL RESET FILTER (Muncul saat filter aktif) */}
                {(period !== '7d' || selectedCashierId !== 'all') && (
                  <button
                    type="button"
                    onClick={() => {
                      handleSelectPeriod('7d');
                      setSelectedCashierId('all');
                      triggerToast('Filter telah dikembalikan ke standar (7 hari terakhir, semua kasir)');
                    }}
                    className="h-9 sm:h-10 px-3 flex items-center gap-1.5 rounded-lg border border-dashed border-slate-300 text-xs font-semibold text-slate-500 hover:text-[#FF6600] hover:border-[#FF6600]/40 hover:bg-orange-50/40 cursor-pointer transition-colors shrink-0"
                    title="Kembalikan semua filter ke kondisi awal"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">Reset</span>
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* CHIP FILTER AKTIF PADA TAMPILAN MOBILE */}
          {(selectedCashierId !== 'all' || period === 'custom') && (
            <div className="flex sm:hidden flex-wrap items-center gap-1.5 pt-2 border-t border-slate-100 mt-2">
              {selectedCashierId !== 'all' && activeCashierName && (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-semibold bg-[#FFF0E6] text-[#001E36] border border-[#FF6600]/30 shadow-2xs">
                  <span>Kasir: {activeCashierName}</span>
                  <button
                    type="button"
                    onClick={() => setSelectedCashierId('all')}
                    className="hover:text-[#FF6600] cursor-pointer"
                    title="Hapus filter kasir"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </span>
              )}

              {period === 'custom' && (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-semibold bg-sky-50 text-[#00529C] border border-sky-200 shadow-2xs">
                  <CalendarIcon className="w-3 h-3 text-[#00529C]" />
                  <span>{customStartDate} s/d {customEndDate}</span>
                  <button
                    type="button"
                    onClick={() => setIsCustomDatePopoverOpen(true)}
                    className="hover:text-[#001E36] cursor-pointer ml-0.5 text-[10px] underline font-bold"
                    title="Ubah rentang tanggal"
                  >
                    Ubah
                  </button>
                </span>
              )}
            </div>
          )}

          {/* Floating Popover Rentang Tanggal Kustom (Berada di dalam card relative toolbar) */}
          {isCustomDatePopoverOpen && (
            <div 
              ref={customDatePopoverRef}
              className="absolute left-2.5 right-2.5 sm:left-4 sm:right-auto top-[calc(100%+8px)] sm:top-full sm:mt-2 w-auto sm:w-[370px] max-w-[calc(100vw-24px)] z-50 animate-in fade-in zoom-in-95 duration-150"
            >
              {/* Popover Arrow Indicator menunjuk ke tombol Kustom pada desktop */}
              <div 
                className="hidden sm:block absolute -top-1.5 left-28 w-3.5 h-3.5 bg-white border-t border-l border-slate-200/90 rotate-45 z-20 rounded-tl-[2px] shadow-[-2px_-2px_4px_rgba(0,0,0,0.03)] pointer-events-none" 
                aria-hidden="true"
              />

              {/* Floating Card Body */}
              <div className="relative bg-white rounded-2xl shadow-2xl border border-slate-200/90 overflow-hidden z-10 p-4 sm:p-5">
                {/* Header Popover */}
                <div className="flex items-start justify-between pb-3 border-b border-slate-100">
                  <div className="flex items-center gap-2.5">
                    <div className="w-8 h-8 rounded-xl bg-[#FFF0E6] text-[#FF6600] flex items-center justify-center shrink-0 shadow-2xs font-bold">
                      <CalendarIcon className="w-4 h-4" />
                    </div>
                    <div>
                      <h3 className="text-xs sm:text-sm font-extrabold text-[#001E36]">Pilih Rentang Tanggal Kustom</h3>
                      <p className="text-[10px] text-slate-400 font-medium">Filter performa bisnis sesuai kebutuhan analisis</p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setIsCustomDatePopoverOpen(false)}
                    className="text-slate-400 hover:text-slate-700 hover:bg-slate-100 p-1 rounded-lg transition-colors cursor-pointer"
                    title="Tutup"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                {/* Pilihan Cepat (Quick Presets) */}
                <div className="my-3">
                  <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block mb-1.5">
                    Pilihan Rentang Cepat
                  </span>
                  <div className="flex items-center gap-1.5 flex-wrap">
                    {[
                      { label: 'Hari Ini', start: '2026-10-11', end: '2026-10-11' },
                      { label: '7 Hari Terakhir', start: '2026-10-04', end: '2026-10-11' },
                      { label: '14 Hari Terakhir', start: '2026-09-27', end: '2026-10-11' },
                      { label: 'Bulan Ini', start: '2026-10-01', end: '2026-10-11' },
                      { label: 'Bulan Lalu', start: '2026-09-01', end: '2026-09-30' },
                    ].map((preset, idx) => (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => {
                          setCustomStartDate(preset.start);
                          setCustomEndDate(preset.end);
                        }}
                        className={`px-2.5 py-1 text-[10px] sm:text-[11px] font-semibold rounded-lg border transition-all cursor-pointer ${
                          customStartDate === preset.start && customEndDate === preset.end
                            ? 'bg-[#001E36] text-white border-[#001E36] shadow-2xs'
                            : 'bg-slate-50 text-slate-600 border-slate-200/80 hover:bg-slate-100 hover:text-[#001E36]'
                        }`}
                      >
                        {preset.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Form Input Tanggal */}
                <div className="space-y-2.5 bg-slate-50/80 p-3 rounded-xl border border-slate-200/80">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                    <div>
                      <label className="text-[10px] sm:text-[11px] font-bold text-[#001E36] block mb-1">
                        Tanggal Mulai
                      </label>
                      <input
                        type="date"
                        value={customStartDate}
                        onChange={(e) => setCustomStartDate(e.target.value)}
                        className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg text-xs font-mono text-[#001E36] focus:outline-none focus:ring-2 focus:ring-[#00529C]/30 focus:border-[#00529C] transition-all shadow-2xs"
                      />
                    </div>
                    <div>
                      <label className="text-[10px] sm:text-[11px] font-bold text-[#001E36] block mb-1">
                        Tanggal Selesai
                      </label>
                      <input
                        type="date"
                        value={customEndDate}
                        onChange={(e) => setCustomEndDate(e.target.value)}
                        className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg text-xs font-mono text-[#001E36] focus:outline-none focus:ring-2 focus:ring-[#00529C]/30 focus:border-[#00529C] transition-all shadow-2xs"
                      />
                    </div>
                  </div>

                  <p className="text-[10px] text-slate-500 leading-tight">
                    Menampilkan data pendapatan fee, volume transaksi, dan kinerja kasir dalam rentang yang dipilih.
                  </p>
                </div>

                {/* Tombol Aksi */}
                <div className="flex items-center justify-end gap-2 pt-3 mt-1 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => setIsCustomDatePopoverOpen(false)}
                    className="px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
                  >
                    Batal
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      handleSelectPeriod('custom');
                      setIsCustomDatePopoverOpen(false);
                      triggerToast(`Rentang tanggal diterapkan: ${customStartDate} s/d ${customEndDate}`);
                    }}
                    className="flex items-center gap-1.5 px-4 py-1.5 text-xs font-bold text-white bg-gradient-to-r from-[#FF6600] to-[#E55C00] hover:from-[#E55C00] hover:to-[#CC5200] active:scale-98 rounded-lg transition-all shadow-2xs hover:shadow-xs cursor-pointer"
                  >
                    <Check className="w-3.5 h-3.5" />
                    <span>Terapkan Filter</span>
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </section>

      {/* =========================================================================
          4. EMPAT KARTU KPI: ANGKA MENJADI PUSAT PERHATIAN
          - 4 kartu putih berukuran setara, jarak 16px (grid-cols-4)
          - Radius 8px, border netral tipis, tanpa bayangan berat
          - min-h yang cukup & overflow-hidden agar tidak ada teks yang keluar dari kartu
          - Responsif: font nominal proporsional agar tidak menabrak batas kartu
          - Urutan: Pendapatan Fee (Prioritas 1) -> Estimasi Keuntungan -> Total Transaksi -> Total Nominal
          ========================================================================= */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 items-stretch">
        {/* KARTU 1: Pendapatan Fee (PRIORITAS PERTAMA) */}
        <div className="bg-white border border-slate-200/90 rounded-lg p-4 sm:p-4.5 shadow-xs flex flex-col justify-between h-full min-h-[190px] overflow-hidden">
          <div>
            <span className="text-sm font-semibold text-slate-500 block truncate">
              Pendapatan fee
            </span>
            <div 
              className="text-[25px] sm:text-[26px] xl:text-[28px] font-extrabold tabular-nums tracking-tight text-[#001E36] mt-1.5 leading-tight truncate"
              title={formatIDR(kpiData.feeRevenue)}
            >
              {formatIDR(kpiData.feeRevenue)}
            </div>
            <div className="flex items-center gap-1.5 mt-2">
              <span className="inline-flex items-center text-xs font-bold text-emerald-700 bg-emerald-50 px-1.5 py-0.5 rounded">
                <ArrowUpRight className="w-3.5 h-3.5 mr-0.5" />
                +{kpiData.feeGrowth}%
              </span>
              <span className="text-xs text-slate-400 font-medium">
                {periodDisplay.shortCompare}
              </span>
            </div>
          </div>
          <div className="pt-2.5 mt-3 border-t border-slate-100 text-[11px] text-slate-400 font-medium truncate">
            Total biaya jasa layanan diterima
          </div>
        </div>

        {/* KARTU 2: Estimasi Keuntungan (Dengan pesan Soft Orange yang proporsional di dalam kartu) */}
        <div className="bg-white border border-slate-200/90 rounded-lg p-4 sm:p-4.5 shadow-xs flex flex-col justify-between h-full min-h-[190px] overflow-hidden">
          <div>
            <div className="flex items-center justify-between gap-1">
              <span className="text-sm font-semibold text-slate-500 block truncate">
                Estimasi keuntungan
              </span>
              <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider shrink-0">
                KOTOR
              </span>
            </div>
            <div 
              className="text-[25px] sm:text-[26px] xl:text-[28px] font-extrabold tabular-nums tracking-tight text-[#001E36] mt-1.5 leading-tight truncate"
              title={formatIDR(kpiData.estimatedProfit)}
            >
              {formatIDR(kpiData.estimatedProfit)}
            </div>
            <div className="flex items-center gap-1.5 mt-2">
              <span className="inline-flex items-center text-xs font-bold text-emerald-700 bg-emerald-50 px-1.5 py-0.5 rounded">
                <ArrowUpRight className="w-3.5 h-3.5 mr-0.5" />
                +11.8%
              </span>
              <span className="text-xs text-slate-400 font-medium">
                {periodDisplay.shortCompare}
              </span>
            </div>
          </div>
          {/* Pesan singkat Soft Orange yang terkurung rapi di dalam kartu */}
          <div className="mt-3 px-2.5 py-2 rounded-md bg-[#FFF0E6] border border-[#FF6600]/25 text-[11px] text-[#001E36] leading-snug flex items-center gap-1.5 shrink-0">
            <Info className="w-3.5 h-3.5 text-[#FF6600] shrink-0" />
            <span className="truncate">Biaya riil laci belum terintegrasi; margin kotor.</span>
          </div>
        </div>

        {/* KARTU 3: Total Transaksi */}
        <div className="bg-white border border-slate-200/90 rounded-lg p-4 sm:p-4.5 shadow-xs flex flex-col justify-between h-full min-h-[190px] overflow-hidden">
          <div>
            <span className="text-sm font-semibold text-slate-500 block truncate">
              Total transaksi
            </span>
            <div className="text-[25px] sm:text-[26px] xl:text-[28px] font-extrabold tabular-nums tracking-tight text-[#001E36] mt-1.5 leading-tight truncate">
              {formatNumber(kpiData.totalTx)}{' '}
              <span className="text-base font-bold text-slate-400">Tx</span>
            </div>
            <div className="flex items-center gap-1.5 mt-2">
              <span className="inline-flex items-center text-xs font-bold text-emerald-700 bg-emerald-50 px-1.5 py-0.5 rounded">
                <ArrowUpRight className="w-3.5 h-3.5 mr-0.5" />
                +{kpiData.txGrowth}%
              </span>
              <span className="text-xs text-slate-400 font-medium">
                {periodDisplay.shortCompare}
              </span>
            </div>
          </div>
          <div className="pt-2.5 mt-3 border-t border-slate-100 text-[11px] text-slate-400 font-medium truncate">
            Aktivitas transaksi berhasil diproses
          </div>
        </div>

        {/* KARTU 4: Total Nominal Transaksi */}
        <div className="bg-white border border-slate-200/90 rounded-lg p-4 sm:p-4.5 shadow-xs flex flex-col justify-between h-full min-h-[190px] overflow-hidden">
          <div>
            <span className="text-sm font-semibold text-slate-500 block truncate">
              Total nominal transaksi
            </span>
            <div 
              className="text-[23px] sm:text-[24px] xl:text-[26px] font-extrabold tabular-nums tracking-tight text-[#001E36] mt-1.5 leading-tight truncate"
              title={formatIDR(kpiData.totalVolume)}
            >
              {formatIDR(kpiData.totalVolume)}
            </div>
            <div className="flex items-center gap-1.5 mt-2">
              <span className="inline-flex items-center text-xs font-bold text-emerald-700 bg-emerald-50 px-1.5 py-0.5 rounded">
                <ArrowUpRight className="w-3.5 h-3.5 mr-0.5" />
                +{kpiData.volumeGrowth}%
              </span>
              <span className="text-xs text-slate-400 font-medium">
                {periodDisplay.shortCompare}
              </span>
            </div>
          </div>
          <div className="pt-2.5 mt-3 border-t border-slate-100 text-[11px] text-slate-400 font-medium truncate">
            Volume dana yang diproses
          </div>
        </div>
      </section>

      {/* =========================================================================
          5. TREN PERFORMA: SATU PANEL LEBAR DENGAN DUA GRAFIK SELARAS
          - Panel putih lebar dengan padding yang aman (tidak overflow)
          - Tulisan Y-axis, bar values, dan X-axis memakai teks HTML murni (tidak gepeng)
          - Grafik garis (Atas): Solid biru #00529C vs Navy putus-putus
          - Grafik batang (Bawah): Batang vertikal proporsional, baseline jelas
          - Sumbu X dan titik data sejajar presisi 1:1
          ========================================================================= */}
      <section className="bg-white border border-slate-200/90 rounded-lg p-5 shadow-xs space-y-5 overflow-hidden">
        {/* Header Panel Grafik */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-100">
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-base font-bold text-[#001E36]">
                Tren performa
              </h2>
              <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-blue-50 text-[#00529C] border border-blue-200/80 shadow-2xs">
                {periodDisplay.label}
              </span>
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              Perubahan pendapatan fee dan aktivitas transaksi selama periode <strong className="text-[#00529C] font-semibold">{periodDisplay.label}</strong> ({periodDisplay.actualRange}).
            </p>
          </div>
          <div className="flex items-center gap-4">
            {/* Legend */}
            <div className="hidden sm:flex items-center gap-3 text-xs">
              <span className="inline-flex items-center gap-1.5 text-slate-600 font-medium">
                <span className="w-3.5 h-0.5 bg-[#00529C] inline-block rounded-full"></span>
                Fee Aktif
              </span>
              <span className="inline-flex items-center gap-1.5 text-slate-400 font-medium">
                <span className="w-3.5 h-0.5 border-b border-dashed border-[#001E36] inline-block"></span>
                Pembanding
              </span>
              <span className="inline-flex items-center gap-1.5 text-slate-600 font-medium">
                <span className="w-2.5 h-2.5 bg-[#00529C] inline-block rounded-xs"></span>
                Volume Tx
              </span>
            </div>
            {/* Tautan "Lihat data tabel" */}
            <button
              type="button"
              onClick={scrollToServicesTable}
              className="text-xs font-semibold text-[#00529C] hover:underline cursor-pointer"
            >
              Lihat data tabel &darr;
            </button>
          </div>
        </div>

        {/* Live Synchronized Tooltip Display */}
        {selectedPoint && (
          <div className="bg-slate-50/90 border border-slate-200/80 rounded-md px-3.5 py-2 flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="font-semibold text-slate-700 flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5 text-slate-400" />
              <span>{selectedPoint.fullDate}</span>
            </div>
            <div className="flex items-center gap-4 tabular-nums">
              <div>
                <span className="text-slate-400 text-[11px] mr-1.5">Fee Aktif:</span>
                <span className="font-bold text-[#00529C]">{formatIDR(selectedPoint.feeRevenue)}</span>
              </div>
              <div>
                <span className="text-slate-400 text-[11px] mr-1.5">Fee Pembanding:</span>
                <span className="font-medium text-slate-500">{formatIDR(selectedPoint.prevFeeRevenue)}</span>
              </div>
              <div>
                <span className="text-slate-400 text-[11px] mr-1.5">Transaksi:</span>
                <span className="font-extrabold text-[#001E36]">{selectedPoint.txCount} Tx</span>
              </div>
            </div>
          </div>
        )}

        {/* CONTAINER DUA GRAFIK SELARAS */}
        <div className="space-y-6 pt-1 select-none">
          {/* 1. GRAFIK GARIS (ATAS): PENDAPATAN FEE */}
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs font-bold text-slate-500">
              <span className="uppercase tracking-wider text-[10.5px] text-slate-400">
                Pendapatan Fee (Rp)
              </span>
              <span className="text-[11px] font-normal text-slate-400">
                Maksimal: {formatIDR(maxFeeRevenue)}
              </span>
            </div>

            <div className="flex h-[175px] w-full">
              {/* Y-Axis HTML Labels (Rata kanan, font normal, TANPA gepeng) */}
              <div className="w-20 sm:w-24 shrink-0 flex flex-col justify-between text-right text-[11px] font-medium text-slate-400 tabular-nums pr-3 select-none pb-1">
                {feeYTicks.map((val, idx) => (
                  <span key={idx}>{formatIDR(val)}</span>
                ))}
              </div>

              {/* Plot Canvas */}
              <div className="flex-1 relative h-full">
                {/* 5 Garis Grid Horizontal */}
                <div className="absolute inset-0 flex flex-col justify-between pointer-events-none pb-1">
                  {[0, 1, 2, 3, 4].map((idx) => (
                    <div key={idx} className="w-full border-b border-slate-100" />
                  ))}
                </div>

                {/* SVG HANYA Menggambar Garis (Tanpa Text sama sekali di dalam SVG) */}
                <svg
                  className="absolute inset-0 w-full h-full overflow-visible"
                  viewBox="0 0 1000 160"
                  preserveAspectRatio="none"
                >
                  {/* Garis Navy Putus-putus Pembanding */}
                  <polyline
                    fill="none"
                    stroke="#001E36"
                    strokeWidth="1.8"
                    strokeDasharray="5 5"
                    opacity="0.35"
                    points={compareFeePolyline}
                  />
                  {/* Garis Biru Solid Periode Aktif */}
                  <polyline
                    fill="none"
                    stroke="#00529C"
                    strokeWidth="2.8"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    points={activeFeePolyline}
                  />
                </svg>

                {/* HTML Marker Lingkaran Data (100% Bulat Sempurna, Tanpa Distorsi Oval) */}
                {trendPoints.map((pt, i) => {
                  const leftPercent = (i / (trendPoints.length - 1 || 1)) * 100;
                  const topPercent = Math.max(5, Math.min(95, 100 - (pt.feeRevenue / maxFeeRevenue) * 90 - 5));
                  const isHovered = hoveredPointIndex === i;

                  return (
                    <div
                      key={i}
                      style={{ left: `${leftPercent}%`, top: `${topPercent}%` }}
                      onMouseEnter={() => setHoveredPointIndex(i)}
                      className="absolute -translate-x-1/2 -translate-y-1/2 cursor-pointer z-10 p-2 group"
                    >
                      <div
                        className={`rounded-full transition-all duration-150 ${
                          isHovered
                            ? 'w-4 h-4 bg-[#FF6600] ring-3 ring-[#001E36] shadow-md scale-110'
                            : 'w-2.5 h-2.5 bg-[#00529C] ring-2 ring-white hover:scale-125'
                        }`}
                      />
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {/* 2. GRAFIK BATANG (BAWAH): JUMLAH TRANSAKSI */}
          <div className="space-y-2 pt-3 border-t border-slate-100">
            <div className="flex items-center justify-between text-xs font-bold text-slate-500">
              <span className="uppercase tracking-wider text-[10.5px] text-slate-400">
                Aktivitas Transaksi (Tx)
              </span>
              <span className="text-[11px] font-normal text-slate-400">
                Maksimal: {maxTxCount} Tx
              </span>
            </div>

            <div className="flex w-full">
              {/* Spacer Kolom Kiri (Menyelaraskan Sumbu X secara presisi dengan Garis di Atasnya) */}
              <div className="w-20 sm:w-24 shrink-0 pr-3 flex flex-col justify-between text-right text-[11px] font-medium text-slate-400 tabular-nums select-none pb-9 pt-1">
                <span>{maxTxCount} Tx</span>
                <span>{Math.round(maxTxCount * 0.5)} Tx</span>
                <span>0 Tx</span>
              </div>

              {/* Area Batang & Sumbu Tanggal (100% Terkurung dalam batas section) */}
              <div className="flex-1 flex flex-col min-w-0">
                {/* Track Batang dengan Garis Dasar (Baseline) */}
                <div className="flex items-end justify-between w-full h-[95px] border-b border-slate-200 pb-1">
                  {trendPoints.map((pt, i) => {
                    const isHovered = hoveredPointIndex === i;
                    // Tinggi batang maksimal 80% agar teks di atasnya selalu memiliki ruang yang lapang
                    const barHeightPercent = Math.max(12, Math.min(80, Math.round((pt.txCount / maxTxCount) * 80)));

                    return (
                      <div
                        key={i}
                        onMouseEnter={() => setHoveredPointIndex(i)}
                        className="flex-1 flex flex-col items-center justify-end h-full cursor-pointer group px-1"
                      >
                        {/* Angka di atas batang (Teks HTML murni - crisp & proporsional) */}
                        <span className={`text-[11px] tabular-nums font-bold mb-1 transition-all ${
                          isHovered ? 'text-[#001E36] scale-110 font-extrabold' : 'text-slate-500 group-hover:text-slate-700'
                        }`}>
                          {pt.txCount}
                        </span>

                        {/* Batang Vertikal (Elemen DIV terlindung - TIDAK AKAN KELUAR dari section) */}
                        <div
                          className={`w-full max-w-[42px] rounded-t-md transition-all duration-150 ${
                            isHovered
                              ? 'bg-[#FF6600] shadow-sm'
                              : 'bg-[#00529C] hover:bg-[#00529C]/90'
                          }`}
                          style={{ height: `${barHeightPercent}%` }}
                        />
                      </div>
                    );
                  })}
                </div>

                {/* Sumbu Tanggal X (Selaras persis di bawah masing-masing batang) */}
                <div className="flex justify-between w-full pt-2">
                  {trendPoints.map((pt, i) => {
                    const isHovered = hoveredPointIndex === i;
                    return (
                      <div
                        key={i}
                        onMouseEnter={() => setHoveredPointIndex(i)}
                        className={`flex-1 text-center cursor-pointer transition-colors px-1 ${
                          isHovered ? 'text-[#00529C]' : 'text-slate-500 hover:text-slate-800'
                        }`}
                      >
                        <div className={`text-[11.5px] ${isHovered ? 'font-bold' : 'font-semibold'}`}>
                          {pt.date}
                        </div>
                        <div className="text-[10px] text-slate-400 font-normal">
                          {pt.dayLabel}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* =========================================================================
          6. RINGKASAN INSIGHT: TIGA TEMUAN PENDEK
          - 3 panel kecil dalam satu baris (grid-cols-3)
          - Panel 1: Layanan bertumbuh (Putih)
          - Panel 2: Jam tersibuk (Putih)
          - Panel 3: Peluang peningkatan / Perlu diperiksa (Soft Orange #FFF0E6)
          - Satu temuan, satu bukti, satu tautan detail
          - Tanpa paragraf panjang / tanpa ikon lampu besar
          ========================================================================= */}
      <section className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {/* PANEL 1: Layanan Bertumbuh */}
        <div className="bg-white border border-slate-200/90 rounded-lg p-4 shadow-xs flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between text-xs font-semibold text-slate-400 mb-2">
              <span className="uppercase tracking-wider text-[10px] font-bold text-slate-400">Pertumbuhan Tertinggi</span>
              <TrendingUp className="w-3.5 h-3.5 text-emerald-600" />
            </div>
            <h3 className="text-sm font-bold text-[#001E36]">
              Transfer Antar Bank Online
            </h3>
            <p className="text-xs text-slate-600 mt-1.5 leading-relaxed">
              Meningkat <span className="font-bold text-emerald-700">+28.5%</span> (1.420 Tx vs 1.105 Tx) dan menyumbang kontribusi fee terbesar senilai {formatIDR(7100000 * factor)}.
            </p>
          </div>
          <div className="pt-3 mt-3 border-t border-slate-100">
            <button
              type="button"
              onClick={scrollToServicesTable}
              className="text-xs font-semibold text-[#00529C] hover:underline cursor-pointer flex items-center gap-1"
            >
              <span>Lihat rincian layanan</span>
              <span>&rarr;</span>
            </button>
          </div>
        </div>

        {/* PANEL 2: Jam Tersibuk */}
        <div className="bg-white border border-slate-200/90 rounded-lg p-4 shadow-xs flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between text-xs font-semibold text-slate-400 mb-2">
              <span className="uppercase tracking-wider text-[10px] font-bold text-slate-400">Aktivitas Puncak</span>
              <Clock className="w-3.5 h-3.5 text-blue-600" />
            </div>
            <h3 className="text-sm font-bold text-[#001E36]">
              Pukul 11.00 – 14.00 WIB
            </h3>
            <p className="text-xs text-slate-600 mt-1.5 leading-relaxed">
              Sebanyak <span className="font-bold text-[#001E36]">42% volume harian</span> diproses pada jendela jam istirahat kerja dan menjelang cut-off kliring perbankan.
            </p>
          </div>
          <div className="pt-3 mt-3 border-t border-slate-100">
            <button
              type="button"
              onClick={() => triggerToast('Menampilkan grafik densitas jam operasional kasir')}
              className="text-xs font-semibold text-[#00529C] hover:underline cursor-pointer flex items-center gap-1"
            >
              <span>Lihat distribusi jam</span>
              <span>&rarr;</span>
            </button>
          </div>
        </div>

        {/* PANEL 3: Peluang Peningkatan / Perlu Diperiksa (Berlatar #FFF0E6) */}
        <div className="bg-[#FFF0E6] border border-[#FF6600]/30 rounded-lg p-4 shadow-xs flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between text-xs font-semibold text-[#E55C00] mb-2">
              <span className="uppercase tracking-wider text-[10px] font-bold text-[#E55C00]">Perlu Diperiksa</span>
              <AlertCircle className="w-3.5 h-3.5 text-[#FF6600]" />
            </div>
            <h3 className="text-sm font-bold text-[#001E36]">
              Penurunan Transaksi Tagihan PLN
            </h3>
            <p className="text-xs text-slate-700 mt-1.5 leading-relaxed">
              Turun <span className="font-bold text-rose-700">-14.2%</span> (340 Tx vs 396 Tx) akibat gangguan sementara gateway biller PLN pada 08-09 Oktober.
            </p>
          </div>
          <div className="pt-3 mt-3 border-t border-[#FF6600]/20">
            <button
              type="button"
              onClick={() => triggerToast('Riwayat tiket gateway biller PLN: Sistem sudah kembali normal sejak 10 Okt')}
              className="text-xs font-bold text-[#E55C00] hover:underline cursor-pointer flex items-center gap-1"
            >
              <span>Periksa riwayat kendala</span>
              <span>&rarr;</span>
            </button>
          </div>
        </div>
      </section>

      {/* =========================================================================
          7. ANALISIS BERDASARKAN LAYANAN: TABEL TEMPAT PENELUSURAN
          - Panel putih selebar konten
          - Judul: "Performa layanan", Subtitle: "Kontribusi setiap layanan..."
          - Kolom: Layanan (rata kiri), Transaksi (rata kanan), Total nominal (rata kanan),
            Pendapatan fee (rata kanan, semibold), Rata-rata nominal (rata kanan)
          - Default sorting: Pendapatan fee terbesar
          - Tautan nama layanan membuka dialog detail
          ========================================================================= */}
      <section id="services-table-section" className="bg-white border border-slate-200/90 rounded-lg p-5 shadow-xs space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-2 border-b border-slate-100">
          <div>
            <h2 className="text-base font-bold text-[#001E36]">
              Performa layanan
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Kontribusi setiap layanan terhadap aktivitas dan pendapatan.
            </p>
          </div>
          <span className="text-[11px] font-medium text-slate-400 self-start sm:self-auto">
            {sortedServices.length} jenis layanan BRILink
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] text-xs">
            <thead>
              <tr className="border-b border-slate-200 text-slate-500 font-bold bg-slate-50/60 select-none">
                {/* 1. LAYANAN */}
                <th
                  onClick={() => handleServiceSort('name')}
                  className="py-2.5 px-3 text-left cursor-pointer select-none"
                  title="Urutkan berdasarkan nama layanan"
                >
                  <div
                    className={`inline-flex items-center gap-1.5 -ml-2 px-2 py-1 rounded-md transition-all ${
                      serviceSortKey === 'name'
                        ? 'bg-blue-50 text-[#00529C] font-bold border border-[#00529C]/30 shadow-2xs'
                        : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100/70 font-semibold'
                    }`}
                  >
                    <span>Layanan</span>
                    {serviceSortKey === 'name' ? (
                      <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-[#00529C]/10 text-[#00529C] text-[10px] font-bold">
                        {serviceSortDir === 'asc' ? <ArrowUp className="w-3 h-3" /> : <ArrowDown className="w-3 h-3" />}
                        <span>{serviceSortDir === 'asc' ? 'A→Z' : 'Z→A'}</span>
                      </span>
                    ) : (
                      <ArrowUpDown className="w-3 h-3 text-slate-400" />
                    )}
                  </div>
                </th>

                {/* 2. TRANSAKSI (Rata Kiri) */}
                <th
                  onClick={() => handleServiceSort('txCount')}
                  className="py-2.5 px-3 text-left cursor-pointer select-none"
                  title="Urutkan berdasarkan jumlah transaksi"
                >
                  <div
                    className={`inline-flex items-center gap-1.5 -ml-2 px-2 py-1 rounded-md transition-all ${
                      serviceSortKey === 'txCount'
                        ? 'bg-blue-50 text-[#00529C] font-bold border border-[#00529C]/30 shadow-2xs'
                        : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100/70 font-semibold'
                    }`}
                  >
                    <span>Transaksi</span>
                    {serviceSortKey === 'txCount' ? (
                      <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-[#00529C]/10 text-[#00529C] text-[10px] font-bold">
                        {serviceSortDir === 'desc' ? <ArrowDown className="w-3 h-3" /> : <ArrowUp className="w-3 h-3" />}
                        <span>{serviceSortDir === 'desc' ? 'Terbanyak' : 'Tersedikit'}</span>
                      </span>
                    ) : (
                      <ArrowUpDown className="w-3 h-3 text-slate-400" />
                    )}
                  </div>
                </th>

                {/* 3. TOTAL NOMINAL (Rata Kiri) */}
                <th
                  onClick={() => handleServiceSort('totalVolume')}
                  className="py-2.5 px-3 text-left cursor-pointer select-none"
                  title="Urutkan berdasarkan total perputaran uang"
                >
                  <div
                    className={`inline-flex items-center gap-1.5 -ml-2 px-2 py-1 rounded-md transition-all ${
                      serviceSortKey === 'totalVolume'
                        ? 'bg-blue-50 text-[#00529C] font-bold border border-[#00529C]/30 shadow-2xs'
                        : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100/70 font-semibold'
                    }`}
                  >
                    <span>Total nominal</span>
                    {serviceSortKey === 'totalVolume' ? (
                      <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-[#00529C]/10 text-[#00529C] text-[10px] font-bold">
                        {serviceSortDir === 'desc' ? <ArrowDown className="w-3 h-3" /> : <ArrowUp className="w-3 h-3" />}
                        <span>{serviceSortDir === 'desc' ? 'Terbesar' : 'Terkecil'}</span>
                      </span>
                    ) : (
                      <ArrowUpDown className="w-3 h-3 text-slate-400" />
                    )}
                  </div>
                </th>

                {/* 4. PENDAPATAN FEE (Rata Kiri) */}
                <th
                  onClick={() => handleServiceSort('feeRevenue')}
                  className="py-2.5 px-3 text-left cursor-pointer select-none"
                  title="Urutkan berdasarkan pendapatan komisi fee"
                >
                  <div
                    className={`inline-flex items-center gap-1.5 -ml-2 px-2 py-1 rounded-md transition-all ${
                      serviceSortKey === 'feeRevenue'
                        ? 'bg-blue-50 text-[#00529C] font-bold border border-[#00529C]/30 shadow-2xs'
                        : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100/70 font-semibold'
                    }`}
                  >
                    <span>Pendapatan fee</span>
                    {serviceSortKey === 'feeRevenue' ? (
                      <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-[#00529C]/10 text-[#00529C] text-[10px] font-bold">
                        {serviceSortDir === 'desc' ? <ArrowDown className="w-3 h-3" /> : <ArrowUp className="w-3 h-3" />}
                        <span>{serviceSortDir === 'desc' ? 'Tertinggi' : 'Terendah'}</span>
                      </span>
                    ) : (
                      <ArrowUpDown className="w-3 h-3 text-slate-400" />
                    )}
                  </div>
                </th>

                {/* 5. RATA-RATA NOMINAL (Rata Kiri) */}
                <th
                  onClick={() => handleServiceSort('avgVolume')}
                  className="py-2.5 px-3 text-left cursor-pointer select-none"
                  title="Urutkan berdasarkan rata-rata nominal per transaksi"
                >
                  <div
                    className={`inline-flex items-center gap-1.5 -ml-2 px-2 py-1 rounded-md transition-all ${
                      serviceSortKey === 'avgVolume'
                        ? 'bg-blue-50 text-[#00529C] font-bold border border-[#00529C]/30 shadow-2xs'
                        : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100/70 font-semibold'
                    }`}
                  >
                    <span>Rata-rata nominal</span>
                    {serviceSortKey === 'avgVolume' ? (
                      <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-[#00529C]/10 text-[#00529C] text-[10px] font-bold">
                        {serviceSortDir === 'desc' ? <ArrowDown className="w-3 h-3" /> : <ArrowUp className="w-3 h-3" />}
                        <span>{serviceSortDir === 'desc' ? 'Terbesar' : 'Terkecil'}</span>
                      </span>
                    ) : (
                      <ArrowUpDown className="w-3 h-3 text-slate-400" />
                    )}
                  </div>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-slate-700">
              {sortedServices.map((srv) => (
                <tr key={srv.id} className="hover:bg-slate-50/80 transition-colors">
                  {/* Layanan: Rata kiri, tautan biru interaktif */}
                  <td className="py-3 px-3 text-left">
                    <button
                      type="button"
                      onClick={() => setSelectedServiceDetail(srv)}
                      className="font-bold text-[#00529C] hover:underline cursor-pointer text-left block"
                      title="Klik untuk melihat rincian breakdown layanan"
                    >
                      {srv.name}
                    </button>
                    <span className="text-[10px] text-slate-400 font-mono">
                      {srv.category.replace('_', ' ').toUpperCase()}
                    </span>
                  </td>

                  {/* Transaksi: Rata kiri */}
                  <td className={`py-3 px-3 text-left tabular-nums ${serviceSortKey === 'txCount' ? 'font-bold text-[#001E36]' : 'font-semibold text-slate-700'}`}>
                    <div>{formatNumber(srv.txCount)} Tx</div>
                    <div className={`text-[10px] ${srv.growthTxPercent >= 0 ? 'text-emerald-600' : 'text-rose-600'}`}>
                      {srv.growthTxPercent >= 0 ? '+' : ''}{srv.growthTxPercent}%
                    </div>
                  </td>

                  {/* Total Nominal: Rata kiri */}
                  <td className={`py-3 px-3 text-left tabular-nums ${serviceSortKey === 'totalVolume' ? 'font-bold text-[#001E36]' : 'font-medium text-slate-600'}`}>
                    {formatIDR(srv.totalVolume)}
                  </td>

                  {/* Pendapatan Fee: Rata kiri */}
                  <td className={`py-3 px-3 text-left tabular-nums ${serviceSortKey === 'feeRevenue' ? 'font-bold text-[#001E36]' : 'font-semibold text-slate-700'}`}>
                    <div className="text-xs font-bold text-[#001E36]">{formatIDR(srv.feeRevenue)}</div>
                    <div className={`text-[10px] ${srv.growthFeePercent >= 0 ? 'text-emerald-600' : 'text-rose-600'}`}>
                      {srv.growthFeePercent >= 0 ? '+' : ''}{srv.growthFeePercent}% vs lalu
                    </div>
                  </td>

                  {/* Rata-rata Nominal: Rata kiri */}
                  <td className={`py-3 px-3 text-left tabular-nums ${serviceSortKey === 'avgVolume' ? 'font-bold text-[#001E36]' : 'font-medium text-slate-600'}`}>
                    {formatIDR(srv.avgVolume)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* =========================================================================
          8. PERFORMA KASIR: EVALUASI YANG MEMILIKI KONTEKS
          - Panel putih selebar konten
          - Judul: "Performa kasir" atau "Performa kasir: [Nama]" + "Tampilkan semua kasir"
          - Kolom: Kasir (rata kiri, nama + jam kerja), Transaksi (rata kanan),
            Total nominal (rata kanan), Fee (rata kanan), Koreksi (rata kanan),
            Status shift (badge Soft Orange dengan teks navy)
          - Tanpa foto besar, medali, atau podium
          ========================================================================= */}
      <section className="bg-white border border-slate-200/90 rounded-lg p-5 shadow-xs space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-2 border-b border-slate-100">
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-base font-bold text-[#001E36]">
                {selectedCashierId !== 'all' && activeCashierName
                  ? `Performa kasir: ${activeCashierName}`
                  : 'Performa kasir'}
              </h2>
              {selectedCashierId !== 'all' && (
                <button
                  type="button"
                  onClick={() => setSelectedCashierId('all')}
                  className="text-xs font-semibold text-[#00529C] hover:underline cursor-pointer ml-1"
                >
                  Tampilkan semua kasir
                </button>
              )}
            </div>
            <p className="text-xs text-slate-500 mt-1">
              Evaluasi aktivitas kerja, nominal dana yang diproses, dan kepatuhan operasional kasir.
            </p>
          </div>
          <span className="text-[11px] font-medium text-slate-400 self-start sm:self-auto">
            {sortedCashiers.length} kasir bertugas
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] text-xs">
            <thead>
              <tr className="border-b border-slate-200 text-slate-500 font-bold bg-slate-50/60 select-none">
                {/* 1. KASIR */}
                <th
                  onClick={() => handleCashierSort('name')}
                  className="py-2.5 px-3 text-left cursor-pointer select-none"
                  title="Urutkan berdasarkan nama kasir"
                >
                  <div
                    className={`inline-flex items-center gap-1.5 -ml-2 px-2 py-1 rounded-md transition-all ${
                      cashierSortKey === 'name'
                        ? 'bg-blue-50 text-[#00529C] font-bold border border-[#00529C]/30 shadow-2xs'
                        : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100/70 font-semibold'
                    }`}
                  >
                    <span>Kasir</span>
                    {cashierSortKey === 'name' ? (
                      <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-[#00529C]/10 text-[#00529C] text-[10px] font-bold">
                        {cashierSortDir === 'asc' ? <ArrowUp className="w-3 h-3" /> : <ArrowDown className="w-3 h-3" />}
                        <span>{cashierSortDir === 'asc' ? 'A→Z' : 'Z→A'}</span>
                      </span>
                    ) : (
                      <ArrowUpDown className="w-3 h-3 text-slate-400" />
                    )}
                  </div>
                </th>

                {/* 2. TRANSAKSI (Rata Kiri) */}
                <th
                  onClick={() => handleCashierSort('txCount')}
                  className="py-2.5 px-3 text-left cursor-pointer select-none"
                  title="Urutkan berdasarkan jumlah transaksi kasir"
                >
                  <div
                    className={`inline-flex items-center gap-1.5 -ml-2 px-2 py-1 rounded-md transition-all ${
                      cashierSortKey === 'txCount'
                        ? 'bg-blue-50 text-[#00529C] font-bold border border-[#00529C]/30 shadow-2xs'
                        : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100/70 font-semibold'
                    }`}
                  >
                    <span>Transaksi</span>
                    {cashierSortKey === 'txCount' ? (
                      <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-[#00529C]/10 text-[#00529C] text-[10px] font-bold">
                        {cashierSortDir === 'desc' ? <ArrowDown className="w-3 h-3" /> : <ArrowUp className="w-3 h-3" />}
                        <span>{cashierSortDir === 'desc' ? 'Terbanyak' : 'Tersedikit'}</span>
                      </span>
                    ) : (
                      <ArrowUpDown className="w-3 h-3 text-slate-400" />
                    )}
                  </div>
                </th>

                {/* 3. TOTAL NOMINAL (Rata Kiri) */}
                <th
                  onClick={() => handleCashierSort('totalVolume')}
                  className="py-2.5 px-3 text-left cursor-pointer select-none"
                  title="Urutkan berdasarkan total nominal yang diproses kasir"
                >
                  <div
                    className={`inline-flex items-center gap-1.5 -ml-2 px-2 py-1 rounded-md transition-all ${
                      cashierSortKey === 'totalVolume'
                        ? 'bg-blue-50 text-[#00529C] font-bold border border-[#00529C]/30 shadow-2xs'
                        : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100/70 font-semibold'
                    }`}
                  >
                    <span>Total nominal</span>
                    {cashierSortKey === 'totalVolume' ? (
                      <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-[#00529C]/10 text-[#00529C] text-[10px] font-bold">
                        {cashierSortDir === 'desc' ? <ArrowDown className="w-3 h-3" /> : <ArrowUp className="w-3 h-3" />}
                        <span>{cashierSortDir === 'desc' ? 'Terbesar' : 'Terkecil'}</span>
                      </span>
                    ) : (
                      <ArrowUpDown className="w-3 h-3 text-slate-400" />
                    )}
                  </div>
                </th>

                {/* 4. FEE (Rata Kiri) */}
                <th
                  onClick={() => handleCashierSort('feeRevenue')}
                  className="py-2.5 px-3 text-left cursor-pointer select-none"
                  title="Urutkan berdasarkan kontribusi fee kasir"
                >
                  <div
                    className={`inline-flex items-center gap-1.5 -ml-2 px-2 py-1 rounded-md transition-all ${
                      cashierSortKey === 'feeRevenue'
                        ? 'bg-blue-50 text-[#00529C] font-bold border border-[#00529C]/30 shadow-2xs'
                        : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100/70 font-semibold'
                    }`}
                  >
                    <span>Fee</span>
                    {cashierSortKey === 'feeRevenue' ? (
                      <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-[#00529C]/10 text-[#00529C] text-[10px] font-bold">
                        {cashierSortDir === 'desc' ? <ArrowDown className="w-3 h-3" /> : <ArrowUp className="w-3 h-3" />}
                        <span>{cashierSortDir === 'desc' ? 'Tertinggi' : 'Terendah'}</span>
                      </span>
                    ) : (
                      <ArrowUpDown className="w-3 h-3 text-slate-400" />
                    )}
                  </div>
                </th>

                {/* 5. KOREKSI (Rata Kiri) */}
                <th
                  onClick={() => handleCashierSort('correctionsCount')}
                  className="py-2.5 px-3 text-left cursor-pointer select-none"
                  title="Urutkan berdasarkan jumlah koreksi kasir"
                >
                  <div
                    className={`inline-flex items-center gap-1.5 -ml-2 px-2 py-1 rounded-md transition-all ${
                      cashierSortKey === 'correctionsCount'
                        ? 'bg-blue-50 text-[#00529C] font-bold border border-[#00529C]/30 shadow-2xs'
                        : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100/70 font-semibold'
                    }`}
                  >
                    <span>Koreksi</span>
                    {cashierSortKey === 'correctionsCount' ? (
                      <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-[#00529C]/10 text-[#00529C] text-[10px] font-bold">
                        {cashierSortDir === 'desc' ? <ArrowDown className="w-3 h-3" /> : <ArrowUp className="w-3 h-3" />}
                        <span>{cashierSortDir === 'desc' ? 'Terbanyak' : 'Tersedikit'}</span>
                      </span>
                    ) : (
                      <ArrowUpDown className="w-3 h-3 text-slate-400" />
                    )}
                  </div>
                </th>

                {/* 6. STATUS SHIFT */}
                <th className="py-2.5 px-3 text-center">
                  <span>Status shift</span>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-slate-700">
              {sortedCashiers.map((ksr) => (
                <tr
                  key={ksr.id}
                  className="hover:bg-slate-50/80 transition-colors cursor-pointer"
                  onClick={() => {
                    if (selectedCashierId !== ksr.id) {
                      setSelectedCashierId(ksr.id);
                      triggerToast(`Filter kasir difokuskan ke: ${ksr.name}`);
                    }
                  }}
                  title="Klik untuk memfilter analisis pada kasir ini"
                >
                  {/* Kasir: Nama rata kiri, jam bertugas di bawahnya */}
                  <td className="py-3 px-3 text-left">
                    <div className="font-bold text-[#001E36]">{ksr.name}</div>
                    <div className="text-[10.5px] text-slate-400 font-normal mt-0.5">
                      {ksr.shiftHours}
                    </div>
                  </td>

                  {/* Transaksi: Rata kiri */}
                  <td className={`py-3 px-3 text-left tabular-nums ${cashierSortKey === 'txCount' ? 'font-bold text-[#001E36]' : 'font-semibold text-slate-700'}`}>
                    {formatNumber(ksr.txCount)} Tx
                  </td>

                  {/* Total Nominal: Rata kiri */}
                  <td className={`py-3 px-3 text-left tabular-nums ${cashierSortKey === 'totalVolume' ? 'font-bold text-[#001E36]' : 'font-medium text-slate-600'}`}>
                    {formatIDR(ksr.totalVolume)}
                  </td>

                  {/* Fee: Rata kiri */}
                  <td className={`py-3 px-3 text-left tabular-nums ${cashierSortKey === 'feeRevenue' ? 'font-bold text-[#001E36]' : 'font-semibold text-slate-700'}`}>
                    {formatIDR(ksr.feeRevenue)}
                  </td>

                  {/* Koreksi: Rata kiri */}
                  <td className={`py-3 px-3 text-left tabular-nums ${cashierSortKey === 'correctionsCount' ? 'font-bold text-[#001E36]' : ''}`}>
                    {ksr.correctionsCount === 0 ? (
                      <span className="text-slate-400 text-xs">0 koreksi</span>
                    ) : (
                      <span className="text-rose-600 font-bold text-xs inline-flex items-center gap-1">
                        <span>{ksr.correctionsCount} koreksi</span>
                        <span className="text-[10px] text-slate-400 font-normal">
                          (-{formatIDR(ksr.correctionsAmount)})
                        </span>
                      </span>
                    )}
                  </td>

                  {/* Status Shift: Badge Soft Orange (#FFF0E6) dengan teks navy (#001E36) */}
                  <td className="py-3 px-3 text-center">
                    {ksr.reconciliationStatus === 'pending' ? (
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-bold bg-[#FFF0E6] text-[#001E36] border border-[#FF6600]/30 shadow-2xs">
                        <AlertCircle className="w-3 h-3 text-[#FF6600]" />
                        <span>Belum rekonsiliasi</span>
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-semibold bg-slate-100 text-[#001E36] border border-slate-200">
                        <Check className="w-3 h-3 text-emerald-600" />
                        <span>Selesai rekonsiliasi</span>
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* =========================================================================
          MODAL DETAIL LAYANAN
          ========================================================================= */}
      {selectedServiceDetail && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-xs animate-in fade-in">
          <BackLayer onBack={() => setSelectedServiceDetail(null)} form={false} />
          <div className="bg-white rounded-lg border border-slate-200 shadow-2xl w-full max-w-lg p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <span className="text-[10px] font-bold text-[#00529C] uppercase tracking-wider">
                  Rincian Layanan BRILink
                </span>
                <h3 className="text-base font-bold text-[#001E36]">
                  {selectedServiceDetail.name}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setSelectedServiceDetail(null)}
                className="w-8 h-8 rounded-md bg-slate-100 hover:bg-slate-200 flex items-center justify-center text-slate-600 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="p-3 bg-slate-50 rounded-md border border-slate-200/80">
                <span className="text-slate-400 block text-[11px]">Jumlah Transaksi</span>
                <span className="text-base font-bold text-[#001E36] mt-0.5 block tabular-nums">
                  {formatNumber(selectedServiceDetail.txCount)} Tx
                </span>
                <span className="text-[10px] text-emerald-600 font-semibold block mt-1">
                  +{selectedServiceDetail.growthTxPercent}% vs periode pembanding
                </span>
              </div>

              <div className="p-3 bg-slate-50 rounded-md border border-slate-200/80">
                <span className="text-slate-400 block text-[11px]">Total Pendapatan Fee</span>
                <span className="text-base font-bold text-[#00529C] mt-0.5 block tabular-nums">
                  {formatIDR(selectedServiceDetail.feeRevenue)}
                </span>
                <span className="text-[10px] text-slate-500 block mt-1">
                  Kontribusi {(Math.round((selectedServiceDetail.feeRevenue / kpiData.feeRevenue) * 1000) / 10)}% dari total fee
                </span>
              </div>

              <div className="p-3 bg-slate-50 rounded-md border border-slate-200/80">
                <span className="text-slate-400 block text-[11px]">Total Nominal Diproses</span>
                <span className="text-sm font-bold text-[#001E36] mt-0.5 block tabular-nums">
                  {formatIDR(selectedServiceDetail.totalVolume)}
                </span>
              </div>

              <div className="p-3 bg-slate-50 rounded-md border border-slate-200/80">
                <span className="text-slate-400 block text-[11px]">Rata-rata Nilai per Transaksi</span>
                <span className="text-sm font-bold text-[#001E36] mt-0.5 block tabular-nums">
                  {formatIDR(selectedServiceDetail.avgVolume)}
                </span>
              </div>
            </div>

            <div className="p-3 rounded-md bg-[#FFF0E6] border border-[#FF6600]/20 text-xs text-[#001E36]">
              <span className="font-bold text-[#E55C00] block mb-0.5">Catatan Operasional:</span>
              Layanan ini beroperasi dengan kuota likuiditas otomatis EDC dan terkoneksi langsung ke server settlement BRI pusat tanpa jeda mutasi manual.
            </div>

            <button
              type="button"
              onClick={() => setSelectedServiceDetail(null)}
              className="w-full py-2 bg-slate-100 hover:bg-slate-200 text-[#001E36] font-semibold text-xs rounded-md cursor-pointer transition-colors"
            >
              Tutup
            </button>
          </div>
        </div>
      )}

      {/* =========================================================================
          MODAL EKSPOR LAPORAN
          ========================================================================= */}
      {showExportModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-xs animate-in fade-in">
          <BackLayer onBack={() => setShowExportModal(false)} />
          <div className="bg-white rounded-lg border border-slate-200 shadow-2xl w-full max-w-md p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2">
                <FileSpreadsheet className="w-5 h-5 text-[#00529C]" />
                <h3 className="text-sm font-bold text-[#001E36]">Ekspor Laporan Performa Bisnis</h3>
              </div>
              <button
                type="button"
                onClick={() => setShowExportModal(false)}
                className="w-7 h-7 rounded-md bg-slate-100 hover:bg-slate-200 flex items-center justify-center text-slate-600 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="space-y-3 text-xs text-slate-600">
              <p>Pilih format berkas untuk mengekspor data performa transaksi dan pendapatan:</p>
              <div className="p-3 bg-slate-50 rounded border border-slate-200 text-[11px] space-y-1">
                <div><span className="font-semibold text-slate-700">Cakupan Outlet:</span> {outletDisplayName}</div>
                <div><span className="font-semibold text-slate-700">Periode:</span> {periodDisplay.actualRange}</div>
                <div><span className="font-semibold text-slate-700">Filter Kasir:</span> {activeCashierName || 'Semua Kasir'}</div>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => {
                  setShowExportModal(false);
                  triggerToast('Mengunduh laporan format Microsoft Excel (.xlsx)...');
                }}
                className="py-2.5 px-3 bg-[#001E36] hover:bg-[#002b4d] text-white text-xs font-bold rounded cursor-pointer flex items-center justify-center gap-1.5 transition-colors"
              >
                <FileSpreadsheet className="w-4 h-4 text-emerald-400" />
                <span>Unduh Excel (.xlsx)</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowExportModal(false);
                  triggerToast('Mengunduh laporan format CSV (.csv)...');
                }}
                className="py-2.5 px-3 bg-white hover:bg-slate-50 border border-slate-300 text-[#001E36] text-xs font-bold rounded cursor-pointer flex items-center justify-center gap-1.5 transition-colors"
              >
                <Download className="w-4 h-4 text-slate-600" />
                <span>Unduh CSV (.csv)</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
