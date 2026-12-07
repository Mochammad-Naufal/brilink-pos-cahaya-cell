import React, { useState, useMemo, useEffect } from 'react';
import { 
  Users, 
  Clock, 
  AlertTriangle, 
  FileText, 
  Plus, 
  Search, 
  Filter, 
  ChevronRight, 
  X, 
  Check, 
  CheckCircle2, 
  Calendar as CalendarIcon, 
  ShieldAlert, 
  RotateCcw, 
  Phone, 
  Mail, 
  ArrowRight, 
  ArrowLeft,
  AlertCircle, 
  UserCheck, 
  Lock, 
  CalendarRange, 
  Info, 
  ArrowUpRight, 
  ArrowDownLeft, 
  Wallet, 
  Building2, 
  Coffee,
  UserX, 
  MoreVertical, 
  History, 
  Eye, 
  EyeOff,
  Camera,
  Upload,
  RefreshCw,
  SlidersHorizontal,
  ChevronLeft,
  ChevronDown,
  DollarSign,
  Activity,
  FileCheck2,
  HelpCircle,
  TrendingDown,
  Sparkles,
  ShieldCheck,
  Award,
  CreditCard,
  MapPin,
  TrendingUp
} from 'lucide-react';
import { Outlet } from '../../types/dashboard';
import { formatIDR, formatNumber } from '../../data/mockData';

// Types for Cashier Management
export interface CashierAccount {
  id: string;
  name: string;
  nickname?: string;
  code: string;
  email: string;
  phone: string;
  role: 'Kasir Senior' | 'Kasir Reguler' | 'Kasir Junior';
  outletId: string;
  outletName: string;
  accountStatus: 'active' | 'inactive';
  todayStatus: 'working' | 'not_started' | 'completed' | 'off';
  nextSchedule: string;
  lastShift: {
    date: string;
    shiftName: string;
    startTime: string;
    endTime?: string;
    isUnclosed?: boolean;
    duration?: string;
    notes?: string;
  };
  operationalIssueCount: number;
  unresolvedDiscrepancyCount: number;
  joinDate: string;
  avatarUrl?: string;
  kpiPercentage?: number;
  totalTxCount?: number;
  totalTxAmount?: number;
}

export interface ShiftRecord {
  id: string;
  cashierId: string;
  cashierName: string;
  outletId: string;
  outletName: string;
  date: string;
  scheduledShift: string; // e.g. "Shift Pagi (07:00 - 15:00)"
  actualStartTime?: string;
  actualEndTime?: string;
  duration?: string;
  status: 'running' | 'completed' | 'unclosed' | 'discrepancy' | 'unreconciled';
  earlyLeaveReason?: string;
  initialCash: number;
  cashIn: number;
  cashOut: number;
  systemCash: number;
  actualPhysicalCash?: number;
  discrepancyAmount?: number;
  discrepancyNote?: string;
  ownerReviewStatus: 'approved' | 'pending_review' | 'clarification_requested' | 'reconciled_admin';
  ownerNotes?: string;
  scenarioType?: 'normal' | 'forgot_morning' | 'forgot_night' | 'with_discrepancy' | 'reopened';
}

export interface CashierRequest {
  id: string;
  cashierId: string;
  cashierName: string;
  outletName: string;
  requestType: 'izin' | 'pergantian_shift';
  targetDate: string;
  targetShift: string;
  reason: string;
  substituteCashierId?: string;
  substituteCashierName?: string;
  submittedAt: string;
  status: 'menunggu' | 'disetujui' | 'ditolak';
  ownerNotes?: string;
}

export interface ScheduleCardItem {
  id: string;
  cashierId: string;
  cashierName: string;
  outletName: string;
  dayIndex: number; // 0 = Sen (06), 1 = Sel (07), ..., 5 = Sab (11), 6 = Min (12)
  cardType: 'shift_ontime' | 'shift_solid' | 'out_orange' | 'ooo_peach' | 'holiday_green' | 'shift_late';
  title: string;
  subTitle: string;
  statusLabel?: string;
  dotColor?: 'green' | 'red';
  notes?: string;
}

export interface RotaShiftItem {
  id: string;
  cashierId: string;
  cashierName: string;
  outletName: string;
  shiftName: string;
  dayIndex: number;
  timeRange: string;
  cardStyle: 'teal_working' | 'amber_leave' | 'warning_unclosed' | 'danger_discrepancy' | 'blue_active';
  leaveTypeLabel?: string;
  statusBadge?: string;
  actualDuration?: string;
  discrepancyNote?: string;
  shiftRecordId?: string;
}

interface CashierManagementViewProps {
  selectedOutletId?: string;
  outlets?: Outlet[];
  isLoading?: boolean;
  navigationContext?: Record<string, string | number | boolean> | null;
}

export const CashierManagementView: React.FC<CashierManagementViewProps> = ({
  selectedOutletId = 'all',
  outlets = [],
  isLoading = false,
  navigationContext = null,
}) => {
  // Navigation internal (5 Tab Utama)
  const [activeTab, setActiveTab] = useState<'overview' | 'cashiers' | 'schedule' | 'requests' | 'closing'>(
    'overview'
  );

  // Search & Filter States
  const [cashierSearch, setCashierSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');
  const [scheduleViewMode, setScheduleViewMode] = useState<'weekly' | 'monitoring'>('weekly');
  const [shiftStatusFilter, setShiftStatusFilter] = useState<string>('all');
  const [requestStatusFilter, setRequestStatusFilter] = useState<'all' | 'menunggu' | 'disetujui' | 'ditolak'>('all');
  const [currentWeekOffset, setCurrentWeekOffset] = useState<number>(0);

  // Handle contextual navigation from Owner Attention Center
  useEffect(() => {
    if (!navigationContext) return;
    if (navigationContext.targetTab) {
      setActiveTab(navigationContext.targetTab as any);
    } else if (navigationContext.tab) {
      setActiveTab(navigationContext.tab as any);
    }
    if (navigationContext.cashierName) {
      setCashierSearch(navigationContext.cashierName as string);
    }
  }, [navigationContext]);

  // Hubstaff Schedule Calendar States
  const [scheduleSubTab, setScheduleSubTab] = useState<'members' | 'week' | 'day'>('members');
  const [scheduleCashierFilter, setScheduleCashierFilter] = useState<string>('all');
  const [showUnscheduled, setShowUnscheduled] = useState<boolean>(true);
  const [selectedScheduleCard, setSelectedScheduleCard] = useState<ScheduleCardItem | null>(null);
  const [isAddScheduleModalOpen, setIsAddScheduleModalOpen] = useState<boolean>(false);
  const [newScheduleData, setNewScheduleData] = useState<{
    cashierId: string;
    cashierName: string;
    outletName: string;
    dayIndex: number;
    cardType: 'shift_ontime' | 'shift_solid' | 'out_orange' | 'ooo_peach' | 'holiday_green' | 'shift_late';
    title: string;
    subTitle: string;
    notes: string;
  }>({
    cashierId: 'KSR-001',
    cashierName: 'Siti Rahmawati',
    outletName: 'Gerai 01 - Simpang Lima',
    dayIndex: 5,
    cardType: 'shift_solid',
    title: 'Shift Pagi',
    subTitle: '07:00 - 15:00',
    notes: '',
  });

  // Hubstaff Schedule Roster Cards Data
  const [scheduleCards, setScheduleCards] = useState<ScheduleCardItem[]>([
    // Siti Rahmawati (SR)
    {
      id: 'sc-1',
      cashierId: 'KSR-001',
      cashierName: 'Siti Rahmawati',
      outletName: 'Gerai 01 - Simpang Lima',
      dayIndex: 0,
      cardType: 'ooo_peach',
      title: 'Siti OOO',
      subTitle: '08:00 - 09:30',
      statusLabel: 'Izin Cuti (OOO)',
      notes: 'Pemeriksaan tensi rutin di puskesmas pagi',
    },
    {
      id: 'sc-2',
      cashierId: 'KSR-001',
      cashierName: 'Siti Rahmawati',
      outletName: 'Gerai 01 - Simpang Lima',
      dayIndex: 0,
      cardType: 'shift_ontime',
      title: 'Shift',
      subTitle: '09:30 - 15:00',
      statusLabel: 'On time',
      dotColor: 'green',
      notes: 'Lanjutan shift pagi setelah izin OOO',
    },
    {
      id: 'sc-3',
      cashierId: 'KSR-001',
      cashierName: 'Siti Rahmawati',
      outletName: 'Gerai 01 - Simpang Lima',
      dayIndex: 1,
      cardType: 'shift_ontime',
      title: 'Shift',
      subTitle: '07:00 - 15:00',
      statusLabel: 'Early',
      dotColor: 'green',
    },
    {
      id: 'sc-4',
      cashierId: 'KSR-001',
      cashierName: 'Siti Rahmawati',
      outletName: 'Gerai 01 - Simpang Lima',
      dayIndex: 2,
      cardType: 'shift_solid',
      title: 'Shift',
      subTitle: '07:00 - 15:00',
    },
    {
      id: 'sc-5',
      cashierId: 'KSR-001',
      cashierName: 'Siti Rahmawati',
      outletName: 'Gerai 01 - Simpang Lima',
      dayIndex: 3,
      cardType: 'shift_solid',
      title: 'Shift',
      subTitle: '07:00 - 15:00',
    },
    {
      id: 'sc-6',
      cashierId: 'KSR-001',
      cashierName: 'Siti Rahmawati',
      outletName: 'Gerai 01 - Simpang Lima',
      dayIndex: 4,
      cardType: 'holiday_green',
      title: 'Seasoned Holiday',
      subTitle: 'All day',
      notes: 'Libur operasional pekanan terjadwal',
    },
    {
      id: 'sc-7',
      cashierId: 'KSR-001',
      cashierName: 'Siti Rahmawati',
      outletName: 'Gerai 01 - Simpang Lima',
      dayIndex: 5,
      cardType: 'shift_solid',
      title: 'Shift (Aktif)',
      subTitle: '07:00 - 15:00',
      notes: 'Sedang bertugas hari ini di meja kasir Gerai 01',
    },

    // Budi Santoso (BS)
    {
      id: 'sc-8',
      cashierId: 'KSR-002',
      cashierName: 'Budi Santoso',
      outletName: 'Gerai 01 - Simpang Lima',
      dayIndex: 0,
      cardType: 'shift_ontime',
      title: 'Shift',
      subTitle: '14:30 - 22:00',
      statusLabel: 'On time',
      dotColor: 'green',
    },
    {
      id: 'sc-9',
      cashierId: 'KSR-002',
      cashierName: 'Budi Santoso',
      outletName: 'Gerai 01 - Simpang Lima',
      dayIndex: 1,
      cardType: 'shift_late',
      title: 'Shift',
      subTitle: '14:30 - 22:00',
      statusLabel: 'Late',
      dotColor: 'red',
      notes: 'Terlambat 12 menit kemacetan pasar',
    },
    {
      id: 'sc-10',
      cashierId: 'KSR-002',
      cashierName: 'Budi Santoso',
      outletName: 'Gerai 01 - Simpang Lima',
      dayIndex: 2,
      cardType: 'shift_solid',
      title: 'Shift',
      subTitle: '14:30 - 22:00',
    },
    {
      id: 'sc-11',
      cashierId: 'KSR-002',
      cashierName: 'Budi Santoso',
      outletName: 'Gerai 01 - Simpang Lima',
      dayIndex: 3,
      cardType: 'out_orange',
      title: 'Budi Out',
      subTitle: 'All day',
      notes: 'Izin urusan keluarga mendesak',
    },
    {
      id: 'sc-12',
      cashierId: 'KSR-002',
      cashierName: 'Budi Santoso',
      outletName: 'Gerai 01 - Simpang Lima',
      dayIndex: 4,
      cardType: 'holiday_green',
      title: 'Seasoned Holiday',
      subTitle: 'All day',
    },
    {
      id: 'sc-13',
      cashierId: 'KSR-002',
      cashierName: 'Budi Santoso',
      outletName: 'Gerai 01 - Simpang Lima',
      dayIndex: 5,
      cardType: 'shift_solid',
      title: 'Shift',
      subTitle: '14:30 - 22:00',
      notes: 'Shift sore hari ini pukul 14:30 WIB',
    },

    // Dewi Lestari (DL)
    {
      id: 'sc-14',
      cashierId: 'KSR-003',
      cashierName: 'Dewi Lestari',
      outletName: 'Gerai 02 - Pasar Anyar',
      dayIndex: 0,
      cardType: 'shift_ontime',
      title: 'Shift',
      subTitle: '07:00 - 15:00',
      statusLabel: 'On time',
      dotColor: 'green',
    },
    {
      id: 'sc-15',
      cashierId: 'KSR-003',
      cashierName: 'Dewi Lestari',
      outletName: 'Gerai 02 - Pasar Anyar',
      dayIndex: 2,
      cardType: 'shift_solid',
      title: 'Shift',
      subTitle: '07:00 - 15:00',
    },
    {
      id: 'sc-16',
      cashierId: 'KSR-003',
      cashierName: 'Dewi Lestari',
      outletName: 'Gerai 02 - Pasar Anyar',
      dayIndex: 3,
      cardType: 'shift_solid',
      title: 'Shift',
      subTitle: '07:00 - 15:00',
    },
    {
      id: 'sc-17',
      cashierId: 'KSR-003',
      cashierName: 'Dewi Lestari',
      outletName: 'Gerai 02 - Pasar Anyar',
      dayIndex: 4,
      cardType: 'holiday_green',
      title: 'Seasoned Holiday',
      subTitle: 'All day',
    },

    // Ahmad Fauzi (AF)
    {
      id: 'sc-18',
      cashierId: 'KSR-005',
      cashierName: 'Ahmad Fauzi',
      outletName: 'Gerai 02 - Pasar Anyar',
      dayIndex: 0,
      cardType: 'shift_ontime',
      title: 'Shift',
      subTitle: '14:30 - 22:00',
      statusLabel: 'On time',
      dotColor: 'green',
    },
    {
      id: 'sc-19',
      cashierId: 'KSR-005',
      cashierName: 'Ahmad Fauzi',
      outletName: 'Gerai 02 - Pasar Anyar',
      dayIndex: 1,
      cardType: 'shift_ontime',
      title: 'Shift',
      subTitle: '14:30 - 22:00',
      statusLabel: 'On time',
      dotColor: 'green',
    },
    {
      id: 'sc-20',
      cashierId: 'KSR-005',
      cashierName: 'Ahmad Fauzi',
      outletName: 'Gerai 02 - Pasar Anyar',
      dayIndex: 2,
      cardType: 'shift_solid',
      title: 'Shift',
      subTitle: '14:30 - 22:00',
    },
    {
      id: 'sc-21',
      cashierId: 'KSR-005',
      cashierName: 'Ahmad Fauzi',
      outletName: 'Gerai 02 - Pasar Anyar',
      dayIndex: 3,
      cardType: 'shift_solid',
      title: 'Shift',
      subTitle: '14:30 - 22:00',
    },
    {
      id: 'sc-22',
      cashierId: 'KSR-005',
      cashierName: 'Ahmad Fauzi',
      outletName: 'Gerai 02 - Pasar Anyar',
      dayIndex: 4,
      cardType: 'holiday_green',
      title: 'Seasoned Holiday',
      subTitle: 'All day',
    },
    {
      id: 'sc-23',
      cashierId: 'KSR-005',
      cashierName: 'Ahmad Fauzi',
      outletName: 'Gerai 02 - Pasar Anyar',
      dayIndex: 5,
      cardType: 'shift_solid',
      title: 'Shift',
      subTitle: '14:30 - 22:00',
    },

    // Nadia Putri (NP)
    {
      id: 'sc-24',
      cashierId: 'KSR-006',
      cashierName: 'Nadia Putri',
      outletName: 'Gerai 01 - Simpang Lima',
      dayIndex: 1,
      cardType: 'ooo_peach',
      title: 'Nadia OOO',
      subTitle: '09:00 - 11:30',
      notes: 'Orientasi sistem kasir POS',
    },
    {
      id: 'sc-25',
      cashierId: 'KSR-006',
      cashierName: 'Nadia Putri',
      outletName: 'Gerai 01 - Simpang Lima',
      dayIndex: 2,
      cardType: 'shift_solid',
      title: 'Shift',
      subTitle: '07:00 - 15:00',
    },
    {
      id: 'sc-26',
      cashierId: 'KSR-006',
      cashierName: 'Nadia Putri',
      outletName: 'Gerai 01 - Simpang Lima',
      dayIndex: 3,
      cardType: 'out_orange',
      title: 'Nadia Out',
      subTitle: 'All day',
      notes: 'Izin praktikum kuliah',
    },
    {
      id: 'sc-27',
      cashierId: 'KSR-006',
      cashierName: 'Nadia Putri',
      outletName: 'Gerai 01 - Simpang Lima',
      dayIndex: 4,
      cardType: 'holiday_green',
      title: 'Seasoned Holiday',
      subTitle: 'All day',
    },
    {
      id: 'sc-28',
      cashierId: 'KSR-006',
      cashierName: 'Nadia Putri',
      outletName: 'Gerai 01 - Simpang Lima',
      dayIndex: 5,
      cardType: 'shift_ontime',
      title: 'Shift',
      subTitle: '07:00 - 15:00',
      statusLabel: 'On time',
      dotColor: 'green',
    },

    // Rian Hidayat (RH - Nonaktif)
    {
      id: 'sc-29',
      cashierId: 'KSR-004',
      cashierName: 'Rian Hidayat',
      outletName: 'Gerai 03 - Stasiun',
      dayIndex: 4,
      cardType: 'holiday_green',
      title: 'Seasoned Holiday',
      subTitle: 'All day',
    },
  ]);

  // Drawer & Modal States
  const [selectedCashierForDrawer, setSelectedCashierForDrawer] = useState<CashierAccount | null>(null);
  const [drawerActiveTab, setDrawerActiveTab] = useState<'profile' | 'schedule' | 'history' | 'discrepancies' | 'activity'>(
    'profile'
  );
  const [selectedShiftForDetail, setSelectedShiftForDetail] = useState<ShiftRecord | null>(null);
  const [selectedAuditForAction, setSelectedAuditForAction] = useState<ShiftRecord | null>(null);
  const [selectedRequestForAction, setSelectedRequestForAction] = useState<CashierRequest | null>(null);
  const [isAddCashierModalOpen, setIsAddCashierModalOpen] = useState(false);
  const [isResetPasswordModalOpen, setIsResetPasswordModalOpen] = useState<CashierAccount | null>(null);

  // Live Active Shifts Slider State
  const [activeShiftIndex, setActiveShiftIndex] = useState<number>(0);
  const [cashierRosterSlidePage, setCashierRosterSlidePage] = useState<number>(0);

  // Rota Board & Pemantauan Shift States
  const [monitoringDisplayMode, setMonitoringDisplayMode] = useState<'rota' | 'table'>('rota');
  const [selectedRotaCard, setSelectedRotaCard] = useState<RotaShiftItem | null>(null);
  const [isAddManualShiftModalOpen, setIsAddManualShiftModalOpen] = useState<boolean>(false);
  const [newManualShiftData, setNewManualShiftData] = useState<{
    cashierId: string;
    dayIndex: number;
    shiftName: string;
    timeRange: string;
    cardStyle: 'teal_working' | 'amber_leave' | 'warning_unclosed' | 'danger_discrepancy' | 'blue_active';
    statusBadge: string;
    notes: string;
  }>({
    cashierId: 'KSR-001',
    dayIndex: 5,
    shiftName: 'Shift Pagi',
    timeRange: '07:00 WIB → 15:00 WIB',
    cardStyle: 'teal_working',
    statusBadge: 'Tepat Waktu',
    notes: '',
  });

  // Rota Board Shift Items Data
  const [rotaShiftItems, setRotaShiftItems] = useState<RotaShiftItem[]>([
    // Mon 06 Okt (SEN)
    {
      id: 'rota-1',
      cashierId: 'KSR-001',
      cashierName: 'Siti Rahmawati',
      outletName: 'Gerai 01 - Simpang Lima',
      shiftName: 'Shift Pagi',
      dayIndex: 0,
      timeRange: '07:00 WIB → 15:00 WIB',
      cardStyle: 'teal_working',
      statusBadge: 'Selesai (8j)',
    },
    {
      id: 'rota-2',
      cashierId: 'KSR-002',
      cashierName: 'Budi Santoso',
      outletName: 'Gerai 01 - Simpang Lima',
      shiftName: 'Shift Sore',
      dayIndex: 0,
      timeRange: '14:30 WIB → 22:00 WIB',
      cardStyle: 'teal_working',
      statusBadge: 'Selesai (7.5j)',
    },
    {
      id: 'rota-3',
      cashierId: 'KSR-003',
      cashierName: 'Dewi Lestari',
      outletName: 'Gerai 02 - Pasar Anyar',
      shiftName: 'Shift Pagi',
      dayIndex: 0,
      timeRange: '07:00 WIB → 15:00 WIB',
      cardStyle: 'teal_working',
    },
    {
      id: 'rota-4',
      cashierId: 'KSR-005',
      cashierName: 'Ahmad Fauzi',
      outletName: 'Gerai 02 - Pasar Anyar',
      shiftName: 'Shift Sore',
      dayIndex: 0,
      timeRange: '14:30 WIB → 22:00 WIB',
      cardStyle: 'teal_working',
    },
    {
      id: 'rota-5',
      cashierId: 'KSR-006',
      cashierName: 'Nadia Putri',
      outletName: 'Gerai 01 - Simpang Lima',
      shiftName: 'Orientasi POS',
      dayIndex: 0,
      timeRange: '09:00 WIB → 12:00 WIB',
      cardStyle: 'amber_leave',
      leaveTypeLabel: 'Orientasi Kasir Baru',
    },
    {
      id: 'rota-6',
      cashierId: 'KSR-004',
      cashierName: 'Rian Hidayat',
      outletName: 'Gerai 03 - Stasiun',
      shiftName: 'Off / Nonaktif',
      dayIndex: 0,
      timeRange: 'Nonaktif',
      cardStyle: 'amber_leave',
      leaveTypeLabel: 'Akun Nonaktif',
    },

    // Tue 07 Okt (SEL)
    {
      id: 'rota-7',
      cashierId: 'KSR-001',
      cashierName: 'Siti Rahmawati',
      outletName: 'Gerai 01 - Simpang Lima',
      shiftName: 'Shift Pagi',
      dayIndex: 1,
      timeRange: '07:00 WIB → 15:00 WIB',
      cardStyle: 'teal_working',
    },
    {
      id: 'rota-8',
      cashierId: 'KSR-002',
      cashierName: 'Budi Santoso',
      outletName: 'Gerai 01 - Simpang Lima',
      shiftName: 'Shift Sore',
      dayIndex: 1,
      timeRange: '14:30 WIB → 22:00 WIB',
      cardStyle: 'teal_working',
      statusBadge: 'Terlambat 12m',
    },
    {
      id: 'rota-9',
      cashierId: 'KSR-005',
      cashierName: 'Ahmad Fauzi',
      outletName: 'Gerai 02 - Pasar Anyar',
      shiftName: 'Shift Sore',
      dayIndex: 1,
      timeRange: '14:30 WIB → 22:00 WIB',
      cardStyle: 'teal_working',
    },
    {
      id: 'rota-10',
      cashierId: 'KSR-003',
      cashierName: 'Dewi Lestari',
      outletName: 'Gerai 02 - Pasar Anyar',
      shiftName: 'Izin Pribadi',
      dayIndex: 1,
      timeRange: 'All day',
      cardStyle: 'amber_leave',
      leaveTypeLabel: 'Izin Pribadi',
    },
    {
      id: 'rota-11',
      cashierId: 'KSR-006',
      cashierName: 'Nadia Putri',
      outletName: 'Gerai 01 - Simpang Lima',
      shiftName: 'Shift Pagi',
      dayIndex: 1,
      timeRange: '09:00 WIB → 15:00 WIB',
      cardStyle: 'teal_working',
    },
    {
      id: 'rota-12',
      cashierId: 'KSR-004',
      cashierName: 'Rian Hidayat',
      outletName: 'Gerai 03 - Stasiun',
      shiftName: 'Off / Nonaktif',
      dayIndex: 1,
      timeRange: 'Nonaktif',
      cardStyle: 'amber_leave',
      leaveTypeLabel: 'Akun Nonaktif',
    },

    // Wed 08 Okt (RAB)
    {
      id: 'rota-13',
      cashierId: 'KSR-001',
      cashierName: 'Siti Rahmawati',
      outletName: 'Gerai 01 - Simpang Lima',
      shiftName: 'Shift Pagi',
      dayIndex: 2,
      timeRange: '07:00 WIB → 15:00 WIB',
      cardStyle: 'teal_working',
    },
    {
      id: 'rota-14',
      cashierId: 'KSR-003',
      cashierName: 'Dewi Lestari',
      outletName: 'Gerai 02 - Pasar Anyar',
      shiftName: 'Shift Pagi',
      dayIndex: 2,
      timeRange: '07:05 WIB → 15:10 WIB',
      cardStyle: 'teal_working',
      statusBadge: 'Tepat Waktu',
      shiftRecordId: 'SHF-20261008-04',
    },
    {
      id: 'rota-15',
      cashierId: 'KSR-002',
      cashierName: 'Budi Santoso',
      outletName: 'Gerai 01 - Simpang Lima',
      shiftName: 'Shift Sore',
      dayIndex: 2,
      timeRange: '14:30 WIB → 22:00 WIB',
      cardStyle: 'teal_working',
    },
    {
      id: 'rota-16',
      cashierId: 'KSR-005',
      cashierName: 'Ahmad Fauzi',
      outletName: 'Gerai 02 - Pasar Anyar',
      shiftName: 'Shift Sore',
      dayIndex: 2,
      timeRange: '14:30 WIB → 22:00 WIB',
      cardStyle: 'teal_working',
    },
    {
      id: 'rota-17',
      cashierId: 'KSR-006',
      cashierName: 'Nadia Putri',
      outletName: 'Gerai 01 - Simpang Lima',
      shiftName: 'Shift Pagi',
      dayIndex: 2,
      timeRange: '07:00 WIB → 15:00 WIB',
      cardStyle: 'teal_working',
    },
    {
      id: 'rota-18',
      cashierId: 'KSR-004',
      cashierName: 'Rian Hidayat',
      outletName: 'Gerai 03 - Stasiun',
      shiftName: 'Off / Nonaktif',
      dayIndex: 2,
      timeRange: 'Nonaktif',
      cardStyle: 'amber_leave',
      leaveTypeLabel: 'Akun Nonaktif',
    },

    // Thu 09 Okt (KAM)
    {
      id: 'rota-19',
      cashierId: 'KSR-001',
      cashierName: 'Siti Rahmawati',
      outletName: 'Gerai 01 - Simpang Lima',
      shiftName: 'Shift Pagi',
      dayIndex: 3,
      timeRange: '06:58 WIB → 15:02 WIB',
      cardStyle: 'teal_working',
      statusBadge: 'Kas Sesuai (100%)',
      shiftRecordId: 'SHF-20261009-01',
    },
    {
      id: 'rota-20',
      cashierId: 'KSR-002',
      cashierName: 'Budi Santoso',
      outletName: 'Gerai 01 - Simpang Lima',
      shiftName: 'Shift Sore',
      dayIndex: 3,
      timeRange: '14:28 WIB → 22:05 WIB',
      cardStyle: 'danger_discrepancy',
      statusBadge: 'Selisih -Rp 150.000',
      discrepancyNote: 'Salah hitung uang kembalian saat transaksi transfer antrean padat',
      shiftRecordId: 'SHF-20261009-03',
    },
    {
      id: 'rota-21',
      cashierId: 'KSR-003',
      cashierName: 'Dewi Lestari',
      outletName: 'Gerai 02 - Pasar Anyar',
      shiftName: 'Shift Pagi',
      dayIndex: 3,
      timeRange: '07:00 WIB → 15:00 WIB',
      cardStyle: 'teal_working',
    },
    {
      id: 'rota-22',
      cashierId: 'KSR-005',
      cashierName: 'Ahmad Fauzi',
      outletName: 'Gerai 02 - Pasar Anyar',
      shiftName: 'Shift Sore',
      dayIndex: 3,
      timeRange: '14:30 WIB → 22:00 WIB',
      cardStyle: 'teal_working',
    },
    {
      id: 'rota-23',
      cashierId: 'KSR-006',
      cashierName: 'Nadia Putri',
      outletName: 'Gerai 01 - Simpang Lima',
      shiftName: 'Izin Kuliah',
      dayIndex: 3,
      timeRange: 'All day',
      cardStyle: 'amber_leave',
      leaveTypeLabel: 'Izin Kuliah',
    },
    {
      id: 'rota-24',
      cashierId: 'KSR-004',
      cashierName: 'Rian Hidayat',
      outletName: 'Gerai 03 - Stasiun',
      shiftName: 'Off / Nonaktif',
      dayIndex: 3,
      timeRange: 'Nonaktif',
      cardStyle: 'amber_leave',
      leaveTypeLabel: 'Akun Nonaktif',
    },

    // Fri 10 Okt (JUM)
    {
      id: 'rota-25',
      cashierId: 'KSR-001',
      cashierName: 'Siti Rahmawati',
      outletName: 'Gerai 01 - Simpang Lima',
      shiftName: 'Libur Terjadwal',
      dayIndex: 4,
      timeRange: 'All day',
      cardStyle: 'amber_leave',
      leaveTypeLabel: 'Libur Terjadwal',
    },
    {
      id: 'rota-26',
      cashierId: 'KSR-002',
      cashierName: 'Budi Santoso',
      outletName: 'Gerai 01 - Simpang Lima',
      shiftName: 'Libur Terjadwal',
      dayIndex: 4,
      timeRange: 'All day',
      cardStyle: 'amber_leave',
      leaveTypeLabel: 'Libur Terjadwal',
    },
    {
      id: 'rota-27',
      cashierId: 'KSR-003',
      cashierName: 'Dewi Lestari',
      outletName: 'Gerai 02 - Pasar Anyar',
      shiftName: 'Shift Malam (10 Okt)',
      dayIndex: 4,
      timeRange: '14:30 WIB → Belum Tutup',
      cardStyle: 'warning_unclosed',
      statusBadge: 'Belum Ditutup (+14 jam)',
      discrepancyNote: 'Kasir logout dari aplikasi POS tanpa melakukan proses input uang fisik tutup kasir',
      shiftRecordId: 'SHF-20261010-02',
    },
    {
      id: 'rota-28',
      cashierId: 'KSR-005',
      cashierName: 'Ahmad Fauzi',
      outletName: 'Gerai 02 - Pasar Anyar',
      shiftName: 'Libur Terjadwal',
      dayIndex: 4,
      timeRange: 'All day',
      cardStyle: 'amber_leave',
      leaveTypeLabel: 'Libur Terjadwal',
    },
    {
      id: 'rota-29',
      cashierId: 'KSR-006',
      cashierName: 'Nadia Putri',
      outletName: 'Gerai 01 - Simpang Lima',
      shiftName: 'Libur Terjadwal',
      dayIndex: 4,
      timeRange: 'All day',
      cardStyle: 'amber_leave',
      leaveTypeLabel: 'Libur Terjadwal',
    },
    {
      id: 'rota-30',
      cashierId: 'KSR-004',
      cashierName: 'Rian Hidayat',
      outletName: 'Gerai 03 - Stasiun',
      shiftName: 'Off / Nonaktif',
      dayIndex: 4,
      timeRange: 'Nonaktif',
      cardStyle: 'amber_leave',
      leaveTypeLabel: 'Akun Nonaktif',
    },

    // Sat 11 Okt (SAB - TODAY! Circular solid blue badge on 11)
    {
      id: 'rota-31',
      cashierId: 'KSR-001',
      cashierName: 'Siti Rahmawati',
      outletName: 'Gerai 01 - Simpang Lima',
      shiftName: 'Shift Pagi (Hari Ini)',
      dayIndex: 5,
      timeRange: '07:00 WIB → Berjalan',
      cardStyle: 'blue_active',
      statusBadge: 'Sedang Berjalan (6j 15m)',
      shiftRecordId: 'SHF-20261011-01',
    },
    {
      id: 'rota-32',
      cashierId: 'KSR-002',
      cashierName: 'Budi Santoso',
      outletName: 'Gerai 01 - Simpang Lima',
      shiftName: 'Shift Sore (Hari Ini)',
      dayIndex: 5,
      timeRange: '14:30 WIB → 22:00 WIB',
      cardStyle: 'teal_working',
      statusBadge: 'Siap Pergantian (14:30)',
    },
    {
      id: 'rota-33',
      cashierId: 'KSR-005',
      cashierName: 'Ahmad Fauzi',
      outletName: 'Gerai 02 - Pasar Anyar',
      shiftName: 'Shift Sore',
      dayIndex: 5,
      timeRange: '14:30 WIB → 22:00 WIB',
      cardStyle: 'teal_working',
      statusBadge: 'Jadwal Sore',
    },
    {
      id: 'rota-34',
      cashierId: 'KSR-003',
      cashierName: 'Dewi Lestari',
      outletName: 'Gerai 02 - Pasar Anyar',
      shiftName: 'Off Hari Ini',
      dayIndex: 5,
      timeRange: 'All day',
      cardStyle: 'amber_leave',
      leaveTypeLabel: 'Libur / Off',
    },
    {
      id: 'rota-35',
      cashierId: 'KSR-006',
      cashierName: 'Nadia Putri',
      outletName: 'Gerai 01 - Simpang Lima',
      shiftName: 'Izin Ujian',
      dayIndex: 5,
      timeRange: 'All day',
      cardStyle: 'amber_leave',
      leaveTypeLabel: 'Izin Sakit / Ujian',
    },
    {
      id: 'rota-36',
      cashierId: 'KSR-004',
      cashierName: 'Rian Hidayat',
      outletName: 'Gerai 03 - Stasiun',
      shiftName: 'Off / Nonaktif',
      dayIndex: 5,
      timeRange: 'Nonaktif',
      cardStyle: 'amber_leave',
      leaveTypeLabel: 'Akun Nonaktif',
    },

    // Sun 12 Okt (MIN)
    {
      id: 'rota-37',
      cashierId: 'KSR-003',
      cashierName: 'Dewi Lestari',
      outletName: 'Gerai 02 - Pasar Anyar',
      shiftName: 'Shift Pagi (Besok)',
      dayIndex: 6,
      timeRange: '07:00 WIB → 15:00 WIB',
      cardStyle: 'teal_working',
    },
    {
      id: 'rota-38',
      cashierId: 'KSR-001',
      cashierName: 'Siti Rahmawati',
      outletName: 'Gerai 01 - Simpang Lima',
      shiftName: 'Libur Terjadwal',
      dayIndex: 6,
      timeRange: 'All day',
      cardStyle: 'amber_leave',
      leaveTypeLabel: 'Libur Terjadwal',
    },
    {
      id: 'rota-39',
      cashierId: 'KSR-002',
      cashierName: 'Budi Santoso',
      outletName: 'Gerai 01 - Simpang Lima',
      shiftName: 'Libur Terjadwal',
      dayIndex: 6,
      timeRange: 'All day',
      cardStyle: 'amber_leave',
      leaveTypeLabel: 'Libur Terjadwal',
    },
    {
      id: 'rota-40',
      cashierId: 'KSR-005',
      cashierName: 'Ahmad Fauzi',
      outletName: 'Gerai 02 - Pasar Anyar',
      shiftName: 'Libur Terjadwal',
      dayIndex: 6,
      timeRange: 'All day',
      cardStyle: 'amber_leave',
      leaveTypeLabel: 'Libur Terjadwal',
    },
    {
      id: 'rota-41',
      cashierId: 'KSR-006',
      cashierName: 'Nadia Putri',
      outletName: 'Gerai 01 - Simpang Lima',
      shiftName: 'Libur Terjadwal',
      dayIndex: 6,
      timeRange: 'All day',
      cardStyle: 'amber_leave',
      leaveTypeLabel: 'Libur Terjadwal',
    },
    {
      id: 'rota-42',
      cashierId: 'KSR-004',
      cashierName: 'Rian Hidayat',
      outletName: 'Gerai 03 - Stasiun',
      shiftName: 'Off / Nonaktif',
      dayIndex: 6,
      timeRange: 'Nonaktif',
      cardStyle: 'amber_leave',
      leaveTypeLabel: 'Akun Nonaktif',
    },
  ]);

  // Toast feedback state
  const [actionSuccessNotice, setActionSuccessNotice] = useState<string | null>(null);

  // Notification helper
  const showToast = (msg: string) => {
    setActionSuccessNotice(msg);
    setTimeout(() => setActionSuccessNotice(null), 3500);
  };

  // Mock Data: Cashier Accounts
  const [cashiers, setCashiers] = useState<CashierAccount[]>([
    {
      id: 'KSR-001',
      name: 'Siti Rahmawati',
      nickname: 'Siti',
      code: 'SR-01',
      email: 'siti.rahmawati@brilink.id',
      phone: '0812-3456-7890',
      role: 'Kasir Senior',
      outletId: 'out-1',
      outletName: 'Gerai 01 - Simpang Lima',
      accountStatus: 'active',
      todayStatus: 'working',
      nextSchedule: 'Besok, Shift Pagi (07:00 - 15:00)',
      lastShift: {
        date: 'Hari Ini (11 Okt 2026)',
        shiftName: 'Shift Pagi',
        startTime: '07:00 WIB',
        isUnclosed: false,
        duration: 'Sedang Berjalan (6j 15m)',
        notes: 'Tutup kasir tepat waktu & saldo fisik kas 100% klop',
      },
      operationalIssueCount: 0,
      unresolvedDiscrepancyCount: 0,
      joinDate: '15 Januari 2024',
      avatarUrl: 'https://images.unsplash.com/photo-1573496359142-b8d87734a5a2?w=200&auto=format&fit=crop&q=80',
      kpiPercentage: 98.5,
      totalTxCount: 1428,
      totalTxAmount: 586450000,
    },
    {
      id: 'KSR-002',
      name: 'Budi Santoso',
      nickname: 'Budi',
      code: 'BS-02',
      email: 'budi.santoso@brilink.id',
      phone: '0813-9876-5432',
      role: 'Kasir Junior',
      outletId: 'out-1',
      outletName: 'Gerai 01 - Simpang Lima',
      accountStatus: 'active',
      todayStatus: 'not_started',
      nextSchedule: 'Hari Ini, Shift Sore (14:30 - 22:00)',
      lastShift: {
        date: 'Kemarin (10 Okt 2026)',
        shiftName: 'Shift Sore',
        startTime: '14:30 WIB',
        endTime: '22:00 WIB',
        isUnclosed: false,
        duration: '7j 30m',
        notes: 'Keterlambatan shift 12m & terdapat selisih kas kecil Rp 15.000',
      },
      operationalIssueCount: 1,
      unresolvedDiscrepancyCount: 1,
      joinDate: '01 Maret 2025',
      avatarUrl: 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=200&auto=format&fit=crop&q=80',
      kpiPercentage: 94.0,
      totalTxCount: 1120,
      totalTxAmount: 412300000,
    },
    {
      id: 'KSR-003',
      name: 'Dewi Lestari',
      nickname: 'Dewi',
      code: 'DL-03',
      email: 'dewi.lestari@brilink.id',
      phone: '0857-1234-5678',
      role: 'Kasir Reguler',
      outletId: 'out-2',
      outletName: 'Gerai 02 - Pasar Anyar',
      accountStatus: 'active',
      todayStatus: 'completed',
      nextSchedule: 'Besok, Shift Sore (14:30 - 22:00)',
      lastShift: {
        date: '10 Okt 2026',
        shiftName: 'Shift Malam',
        startTime: '14:30 WIB',
        endTime: undefined,
        isUnclosed: true,
        duration: 'Belum Ditutup (+14 jam)',
        notes: 'Shift malam belum ditutup (+14 jam). Menunggu serah terima kas.',
      },
      operationalIssueCount: 1,
      unresolvedDiscrepancyCount: 0,
      joinDate: '10 Juni 2024',
      avatarUrl: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=200&auto=format&fit=crop&q=80',
      kpiPercentage: 89.2,
      totalTxCount: 980,
      totalTxAmount: 348900000,
    },
    {
      id: 'KSR-004',
      name: 'Rian Hidayat',
      nickname: 'Rian',
      code: 'RH-04',
      email: 'rian.hidayat@brilink.id',
      phone: '0821-4567-8901',
      role: 'Kasir Reguler',
      outletId: 'out-3',
      outletName: 'Gerai 03 - Stasiun',
      accountStatus: 'inactive',
      todayStatus: 'off',
      nextSchedule: 'Tidak Terjadwal (Akun Nonaktif)',
      lastShift: {
        date: '28 Sep 2026',
        shiftName: 'Shift Pagi',
        startTime: '07:00 WIB',
        endTime: '15:00 WIB',
        isUnclosed: false,
        duration: '8j 00m',
        notes: 'Akun sementara dinonaktifkan (cuti operasional gerai)',
      },
      operationalIssueCount: 0,
      unresolvedDiscrepancyCount: 0,
      joinDate: '18 November 2023',
      avatarUrl: 'https://images.unsplash.com/photo-1500648767791-00dcc994a43e?w=200&auto=format&fit=crop&q=80',
      kpiPercentage: 85.0,
      totalTxCount: 650,
      totalTxAmount: 210500000,
    },
    {
      id: 'KSR-005',
      name: 'Ahmad Fauzi',
      nickname: 'Fauzi',
      code: 'AF-05',
      email: 'ahmad.fauzi@brilink.id',
      phone: '0812-8899-7711',
      role: 'Kasir Reguler',
      outletId: 'out-2',
      outletName: 'Gerai 02 - Pasar Anyar',
      accountStatus: 'active',
      todayStatus: 'working',
      nextSchedule: 'Besok, Shift Pagi (07:30 - 15:30)',
      lastShift: {
        date: 'Hari Ini (11 Okt 2026)',
        shiftName: 'Shift Pagi',
        startTime: '07:30 WIB',
        isUnclosed: false,
        duration: 'Sedang Berjalan (5j 45m)',
        notes: 'Sedang bertugas aktif tanpa riwayat keluhan kasir',
      },
      operationalIssueCount: 0,
      unresolvedDiscrepancyCount: 0,
      joinDate: '10 Mei 2024',
      avatarUrl: 'https://images.unsplash.com/photo-1472099645785-5658abf4ff4e?w=200&auto=format&fit=crop&q=80',
      kpiPercentage: 96.8,
      totalTxCount: 1240,
      totalTxAmount: 492800000,
    },
    {
      id: 'KSR-006',
      name: 'Nadia Putri',
      nickname: 'Nadia',
      code: 'NP-06',
      email: 'nadia.putri@brilink.id',
      phone: '0877-6543-2109',
      role: 'Kasir Junior',
      outletId: 'out-3',
      outletName: 'Gerai 03 - Stasiun',
      accountStatus: 'active',
      todayStatus: 'working',
      nextSchedule: 'Besok, Shift Pagi (08:00 - 16:00)',
      lastShift: {
        date: 'Hari Ini (11 Okt 2026)',
        shiftName: 'Shift Pagi',
        startTime: '08:00 WIB',
        isUnclosed: false,
        duration: 'Sedang Berjalan (5j 15m)',
        notes: 'Shift pagi berjalan lancar dengan volume QRIS tinggi',
      },
      operationalIssueCount: 0,
      unresolvedDiscrepancyCount: 0,
      joinDate: '01 Juli 2025',
      avatarUrl: 'https://images.unsplash.com/photo-1494790108377-be9c29b29330?w=200&auto=format&fit=crop&q=80',
      kpiPercentage: 97.5,
      totalTxCount: 890,
      totalTxAmount: 315600000,
    },
  ]);

  // Form Tambah Kasir Baru State & Handlers
  const [newCashierData, setNewCashierData] = useState<{
    name: string;
    phone: string;
    email: string;
    outletId: string;
    outletName: string;
    pin: string;
    avatarUrl: string;
    avatarSizeInfo?: string;
  }>({
    name: '',
    phone: '',
    email: '',
    outletId: 'out-1',
    outletName: 'Gerai 01 - Simpang Lima',
    pin: '',
    avatarUrl: '',
    avatarSizeInfo: '',
  });
  const [showCashierPin, setShowCashierPin] = useState(false);

  // Auto-generate ID Karyawan Kasir Baru
  const nextCashierCode = useMemo(() => {
    const maxNum = cashiers.reduce((max, c) => {
      const num = parseInt(c.id.replace(/\D/g, ''), 10);
      return isNaN(num) ? max : Math.max(max, num);
    }, 0);
    const nextNum = maxNum + 1;
    return `KSR-${nextNum < 10 ? '00' : nextNum < 100 ? '0' : ''}${nextNum}`;
  }, [cashiers]);

  // Handle Photo Upload with Auto-compress to .webp
  const handlePhotoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const originalSizeKb = (file.size / 1024).toFixed(1);
    const reader = new FileReader();
    reader.onload = (event) => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        const MAX_DIM = 400;
        let width = img.width;
        let height = img.height;

        if (width > height) {
          if (width > MAX_DIM) {
            height = Math.round((height * MAX_DIM) / width);
            width = MAX_DIM;
          }
        } else {
          if (height > MAX_DIM) {
            width = Math.round((width * MAX_DIM) / height);
            height = MAX_DIM;
          }
        }

        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.drawImage(img, 0, 0, width, height);
          // Compress into image/webp format
          const webpDataUrl = canvas.toDataURL('image/webp', 0.82);
          const head = 'data:image/webp;base64,';
          const compressedBytes = Math.round(((webpDataUrl.length - head.length) * 3) / 4);
          const compressedSizeKb = (compressedBytes / 1024).toFixed(1);

          setNewCashierData((prev) => ({
            ...prev,
            avatarUrl: webpDataUrl,
            avatarSizeInfo: `${compressedSizeKb} KB (.webp) - Hemat ${Math.max(0, Math.round((1 - compressedBytes / file.size) * 100))}%`,
          }));
          showToast(`Foto kasir berhasil dikompresi ke format .webp (${compressedSizeKb} KB)`);
        }
      };
      img.src = event.target?.result as string;
    };
    reader.readAsDataURL(file);
  };

  // Handle Name Change & Auto-generate (nama kasir)@brilink.com
  const handleNameChange = (nameVal: string) => {
    const cleanPrefix = nameVal
      .toLowerCase()
      .trim()
      .replace(/\s+/g, '')
      .replace(/[^a-z0-9]/g, '');

    const autoEmail = cleanPrefix ? `${cleanPrefix}@brilink.com` : '';
    setNewCashierData((prev) => ({
      ...prev,
      name: nameVal,
      email: autoEmail,
    }));
  };

  // Generate Random 6-digit PIN
  const handleGenerateRandomPin = () => {
    const randomPin = Math.floor(100000 + Math.random() * 900000).toString();
    setNewCashierData((prev) => ({ ...prev, pin: randomPin }));
    setShowCashierPin(true);
    showToast(`PIN acak ${randomPin} dibuat`);
  };

  // Submit New Cashier
  const handleSaveCashier = () => {
    if (!newCashierData.name.trim()) {
      showToast('Nama lengkap kasir wajib diisi');
      return;
    }
    if (newCashierData.pin.length < 6) {
      showToast('PIN kasir harus 6 digit angka');
      return;
    }

    const newId = nextCashierCode;
    const nameParts = newCashierData.name.trim().split(' ');
    const codePrefix =
      nameParts.length > 1
        ? `${nameParts[0][0]}${nameParts[1][0]}`.toUpperCase()
        : nameParts[0].slice(0, 2).toUpperCase();
    const newCode = `${codePrefix}-${cashiers.length + 1 < 10 ? '0' : ''}${cashiers.length + 1}`;

    const createdCashier: CashierAccount = {
      id: newId,
      name: newCashierData.name.trim(),
      nickname: nameParts[0],
      code: newCode,
      email: newCashierData.email || `${newCashierData.name.toLowerCase().replace(/\s+/g, '')}@brilink.com`,
      phone: newCashierData.phone || '0812-3456-7890',
      role: 'Kasir Reguler',
      outletId: newCashierData.outletId,
      outletName: newCashierData.outletName,
      accountStatus: 'active',
      todayStatus: 'not_started',
      nextSchedule: 'Shift Pagi (07:00 - 15:00)',
      lastShift: {
        date: 'Baru Didaftarkan',
        shiftName: 'Belum Ada Shift',
        startTime: '-',
        isUnclosed: false,
      },
      operationalIssueCount: 0,
      unresolvedDiscrepancyCount: 0,
      joinDate: new Date().toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' }),
      avatarUrl:
        newCashierData.avatarUrl ||
        'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=200&auto=format&fit=crop&q=80',
      kpiPercentage: 100,
      totalTxCount: 0,
      totalTxAmount: 0,
    };

    setCashiers((prev) => [createdCashier, ...prev]);
    setIsAddCashierModalOpen(false);
    showToast(`Akun kasir ${createdCashier.name} (${createdCashier.id}) berhasil didaftarkan`);

    // Reset Form
    setNewCashierData({
      name: '',
      phone: '',
      email: '',
      outletId: 'out-1',
      outletName: 'Gerai 01 - Simpang Lima',
      pin: '',
      avatarUrl: '',
      avatarSizeInfo: '',
    });
    setShowCashierPin(false);
  };

  // Mock Data: Shift Records (for Shift Monitoring & Closing Audit)
  const [shiftRecords, setShiftRecords] = useState<ShiftRecord[]>([
    {
      id: 'SHF-20261011-01',
      cashierId: 'KSR-001',
      cashierName: 'Siti Rahmawati',
      outletId: 'out-1',
      outletName: 'Gerai 01 - Simpang Lima',
      date: '11 Okt 2026',
      scheduledShift: 'Shift Pagi (07:00 - 15:00)',
      actualStartTime: '07:00 WIB',
      duration: '6j 15m (Berjalan)',
      status: 'running',
      initialCash: 3000000,
      cashIn: 18450000,
      cashOut: 12100000,
      systemCash: 9350000,
      ownerReviewStatus: 'pending_review',
      scenarioType: 'normal',
    },
    {
      id: 'SHF-20261011-02',
      cashierId: 'KSR-005',
      cashierName: 'Ahmad Fauzi',
      outletId: 'out-2',
      outletName: 'Gerai 02 - Pasar Anyar',
      date: '11 Okt 2026',
      scheduledShift: 'Shift Pagi (07:30 - 15:30)',
      actualStartTime: '07:30 WIB',
      duration: '5j 45m (Berjalan)',
      status: 'running',
      initialCash: 2500000,
      cashIn: 15200000,
      cashOut: 10580000,
      systemCash: 7120000,
      ownerReviewStatus: 'pending_review',
      scenarioType: 'normal',
    },
    {
      id: 'SHF-20261011-03',
      cashierId: 'KSR-006',
      cashierName: 'Nadia Putri',
      outletId: 'out-3',
      outletName: 'Gerai 03 - Stasiun',
      date: '11 Okt 2026',
      scheduledShift: 'Shift Pagi (08:00 - 16:00)',
      actualStartTime: '08:00 WIB',
      duration: '5j 15m (Berjalan)',
      status: 'running',
      initialCash: 2000000,
      cashIn: 11850000,
      cashOut: 8400000,
      systemCash: 5450000,
      ownerReviewStatus: 'pending_review',
      scenarioType: 'normal',
    },
    {
      id: 'SHF-20261010-02',
      cashierId: 'KSR-003',
      cashierName: 'Dewi Lestari',
      outletId: 'out-2',
      outletName: 'Gerai 02 - Pasar Anyar',
      date: '10 Okt 2026',
      scheduledShift: 'Shift Malam (14:30 - 22:00)',
      actualStartTime: '14:30 WIB',
      actualEndTime: undefined,
      duration: 'Belum Ditutup (+14 jam)',
      status: 'unclosed',
      initialCash: 2500000,
      cashIn: 14800000,
      cashOut: 11200000,
      systemCash: 6100000,
      actualPhysicalCash: undefined,
      discrepancyAmount: undefined,
      discrepancyNote: 'Kasir logout dari aplikasi POS tanpa melakukan proses input uang fisik tutup kasir.',
      ownerReviewStatus: 'pending_review',
      scenarioType: 'forgot_night',
    },
    {
      id: 'SHF-20261009-03',
      cashierId: 'KSR-002',
      cashierName: 'Budi Santoso',
      outletId: 'out-1',
      outletName: 'Gerai 01 - Simpang Lima',
      date: '09 Okt 2026',
      scheduledShift: 'Shift Sore (14:30 - 22:00)',
      actualStartTime: '14:28 WIB',
      actualEndTime: '22:05 WIB',
      duration: '7j 37m',
      status: 'discrepancy',
      initialCash: 3000000,
      cashIn: 16500000,
      cashOut: 14500000,
      systemCash: 5000000,
      actualPhysicalCash: 4850000,
      discrepancyAmount: -150000, // Minus: Kas fisik kurang
      discrepancyNote: 'Salah hitung uang kembalian saat transaksi transfer terburu-buru antrean padat pukul 19:40 WIB.',
      ownerReviewStatus: 'clarification_requested',
      ownerNotes: 'Kasir telah diwawancarai. Menunggu persetujuan Owner untuk potong insentif atau kompensasi kas operasional.',
      scenarioType: 'with_discrepancy',
    },
    {
      id: 'SHF-20261009-01',
      cashierId: 'KSR-001',
      cashierName: 'Siti Rahmawati',
      outletId: 'out-1',
      outletName: 'Gerai 01 - Simpang Lima',
      date: '09 Okt 2026',
      scheduledShift: 'Shift Pagi (07:00 - 15:00)',
      actualStartTime: '06:58 WIB',
      actualEndTime: '15:02 WIB',
      duration: '8j 04m',
      status: 'completed',
      initialCash: 3000000,
      cashIn: 22100000,
      cashOut: 17400000,
      systemCash: 7700000,
      actualPhysicalCash: 7700000,
      discrepancyAmount: 0,
      ownerReviewStatus: 'approved',
      ownerNotes: 'Selesai dan sesuai. Kas fisik akurat 100%.',
      scenarioType: 'normal',
    },
    {
      id: 'SHF-20261008-04',
      cashierId: 'KSR-003',
      cashierName: 'Dewi Lestari',
      outletId: 'out-2',
      outletName: 'Gerai 02 - Pasar Anyar',
      date: '08 Okt 2026',
      scheduledShift: 'Shift Pagi (07:00 - 15:00)',
      actualStartTime: '07:05 WIB',
      actualEndTime: '15:10 WIB',
      duration: '8j 05m',
      status: 'unreconciled',
      initialCash: 2500000,
      cashIn: 13200000,
      cashOut: 9800000,
      systemCash: 5900000,
      actualPhysicalCash: 5900000,
      discrepancyAmount: 0,
      ownerReviewStatus: 'reconciled_admin',
      ownerNotes: 'Rekonsiliasi berkala mingguan.',
      scenarioType: 'normal',
    },
  ]);

  // Mock Data: Cashier Requests (Permintaan Kasir)
  const [requests, setRequests] = useState<CashierRequest[]>([
    {
      id: 'REQ-001',
      cashierId: 'KSR-002',
      cashierName: 'Budi Santoso',
      outletName: 'Gerai 01 - Simpang Lima',
      requestType: 'pergantian_shift',
      targetDate: '12 Okt 2026',
      targetShift: 'Shift Sore (14:30 - 22:00)',
      reason: 'Ada acara keluarga mendesak (hajatan adik kandung). Sudah konfirmasi bersedia digantikan oleh Siti Rahmawati.',
      substituteCashierId: 'KSR-001',
      substituteCashierName: 'Siti Rahmawati',
      submittedAt: '10 Okt 2026, 16:30 WIB',
      status: 'menunggu',
    },
    {
      id: 'REQ-002',
      cashierId: 'KSR-001',
      cashierName: 'Siti Rahmawati',
      outletName: 'Gerai 01 - Simpang Lima',
      requestType: 'izin',
      targetDate: '05 Okt 2026',
      targetShift: 'Shift Pagi (07:00 - 15:00)',
      reason: 'Pemeriksaan kesehatan rutin ke puskesmas.',
      submittedAt: '03 Okt 2026, 09:12 WIB',
      status: 'disetujui',
      ownerNotes: 'Disetujui. Digantikan sementara oleh Budi Santoso.',
    },
    {
      id: 'REQ-003',
      cashierId: 'KSR-003',
      cashierName: 'Dewi Lestari',
      outletName: 'Gerai 02 - Pasar Anyar',
      requestType: 'pergantian_shift',
      targetDate: '29 Sep 2026',
      targetShift: 'Shift Pagi (07:00 - 15:00)',
      reason: 'Kendaraan motor mogok servis darurat.',
      substituteCashierId: 'KSR-004',
      substituteCashierName: 'Rian Hidayat',
      submittedAt: '28 Sep 2026, 20:45 WIB',
      status: 'disetujui',
      ownerNotes: 'Disetujui oleh Owner.',
    },
  ]);

  // Filtered Cashier List
  const filteredCashiers = useMemo(() => {
    return cashiers.filter((c) => {
      // Outlet filter
      if (selectedOutletId !== 'all' && c.outletId !== selectedOutletId) return false;
      // Status filter
      if (statusFilter !== 'all' && c.accountStatus !== statusFilter) return false;
      // Search query
      if (cashierSearch.trim()) {
        const q = cashierSearch.toLowerCase();
        const match = `${c.name} ${c.nickname || ''} ${c.id} ${c.code} ${c.email} ${c.phone} ${c.outletName}`.toLowerCase().includes(q);
        if (!match) return false;
      }
      return true;
    });
  }, [cashiers, selectedOutletId, statusFilter, cashierSearch]);

  // Filtered Shift Records
  const filteredShiftRecords = useMemo(() => {
    return shiftRecords.filter((s) => {
      if (selectedOutletId !== 'all' && s.outletId !== selectedOutletId) return false;
      if (shiftStatusFilter !== 'all' && s.status !== shiftStatusFilter) return false;
      return true;
    });
  }, [shiftRecords, selectedOutletId, shiftStatusFilter]);

  // Filtered Cashier Requests
  const filteredRequests = useMemo(() => {
    return requests.filter((r) => {
      if (requestStatusFilter !== 'all' && r.status !== requestStatusFilter) return false;
      return true;
    });
  }, [requests, requestStatusFilter]);

  // Computed KPI Summary
  const kpiData = useMemo(() => {
    const activeCount = cashiers.filter((c) => c.accountStatus === 'active').length;
    const runningShifts = shiftRecords.filter((s) => s.status === 'running').length;
    const pendingReviewCases = shiftRecords.filter(
      (s) => s.status === 'unclosed' || s.status === 'discrepancy'
    ).length;
    const pendingRequests = requests.filter((r) => r.status === 'menunggu').length;

    return {
      activeCashiers: activeCount,
      runningShifts,
      pendingReviewCases,
      pendingRequests,
    };
  }, [cashiers, shiftRecords, requests]);

  // Active running shifts across outlets (for the Live Shift widget slider)
  const activeRunningShifts = useMemo(() => {
    const running = shiftRecords.filter((s) => s.status === 'running');
    if (selectedOutletId !== 'all') {
      const filtered = running.filter((s) => s.outletId === selectedOutletId);
      return filtered.length > 0 ? filtered : running;
    }
    return running;
  }, [shiftRecords, selectedOutletId]);

  const safeShiftIndex = Math.min(activeShiftIndex, Math.max(0, activeRunningShifts.length - 1));
  const currentRunningShift = activeRunningShifts[safeShiftIndex] || activeRunningShifts[0];

  const currentCashierAccount = useMemo(() => {
    if (!currentRunningShift) return null;
    return cashiers.find((c) => c.id === currentRunningShift.cashierId);
  }, [cashiers, currentRunningShift]);

  const currentCashierInitials = useMemo(() => {
    if (!currentRunningShift?.cashierName) return 'KS';
    return currentRunningShift.cashierName
      .split(' ')
      .map((part) => part[0])
      .join('')
      .slice(0, 2)
      .toUpperCase();
  }, [currentRunningShift]);

  // Cashier Roster Widget Pagination / Slider (Batasi tampilan 3 akun per slide)
  const CASHIER_ROSTER_PER_PAGE = 3;
  const totalCashierRosterPages = Math.ceil(cashiers.length / CASHIER_ROSTER_PER_PAGE);
  const safeCashierRosterPage = Math.min(cashierRosterSlidePage, Math.max(0, totalCashierRosterPages - 1));
  const visibleRosterCashiers = useMemo(() => {
    const start = safeCashierRosterPage * CASHIER_ROSTER_PER_PAGE;
    return cashiers.slice(start, start + CASHIER_ROSTER_PER_PAGE);
  }, [cashiers, safeCashierRosterPage]);

  // Identifikasi mode tampilan outlet
  const isAllOutlets = selectedOutletId === 'all';
  const currentOutlet = useMemo(() => {
    if (!selectedOutletId || isAllOutlets) return null;
    return outlets.find((o) => o.id === selectedOutletId) || null;
  }, [selectedOutletId, isAllOutlets, outlets]);

  const outletDisplayName = useMemo(() => {
    if (isAllOutlets) return 'Gabungan Semua Gerai';
    return currentOutlet ? currentOutlet.name : 'Semua Gerai';
  }, [isAllOutlets, currentOutlet]);

  // Week dates calculation based on currentWeekOffset (Base week: Mon 06 Oct - Sun 12 Oct 2026)
  const scheduleWeekDays = useMemo(() => {
    const baseDates = [
      { dayIndex: 0, dayNum: 6, dayName: 'SEN', dayNameFull: 'Senin', month: 'Okt', isToday: false },
      { dayIndex: 1, dayNum: 7, dayName: 'SEL', dayNameFull: 'Selasa', month: 'Okt', isToday: false },
      { dayIndex: 2, dayNum: 8, dayName: 'RAB', dayNameFull: 'Rabu', month: 'Okt', isToday: false },
      { dayIndex: 3, dayNum: 9, dayName: 'KAM', dayNameFull: 'Kamis', month: 'Okt', isToday: false },
      { dayIndex: 4, dayNum: 10, dayName: 'JUM', dayNameFull: 'Jumat', month: 'Okt', isToday: false },
      { dayIndex: 5, dayNum: 11, dayName: 'SAB', dayNameFull: 'Sabtu', month: 'Okt', isToday: currentWeekOffset === 0 },
      { dayIndex: 6, dayNum: 12, dayName: 'MIN', dayNameFull: 'Minggu', month: 'Okt', isToday: false },
    ];

    if (currentWeekOffset === 0) return baseDates;

    return baseDates.map((d) => {
      const offsetDays = currentWeekOffset * 7;
      let newDay = d.dayNum + offsetDays;
      let month = 'Okt';
      if (newDay > 31) {
        newDay = newDay - 31;
        month = 'Nov';
      } else if (newDay <= 0) {
        newDay = 30 + newDay;
        month = 'Sep';
      }
      return {
        ...d,
        dayNum: newDay,
        month,
        isToday: false,
      };
    });
  }, [currentWeekOffset]);

  const dateRangeLabel = useMemo(() => {
    if (currentWeekOffset === 0) return '06 Okt - 12 Okt 2026';
    if (currentWeekOffset === 1) return '13 Okt - 19 Okt 2026';
    if (currentWeekOffset === -1) return '29 Sep - 05 Okt 2026';
    const firstDay = scheduleWeekDays[0];
    const lastDay = scheduleWeekDays[6];
    return `${firstDay.dayNum < 10 ? '0' : ''}${firstDay.dayNum} ${firstDay.month} - ${lastDay.dayNum < 10 ? '0' : ''}${lastDay.dayNum} ${lastDay.month} 2026`;
  }, [currentWeekOffset, scheduleWeekDays]);

  // Schedule Members roster
  const scheduleRosterMembers = useMemo(() => {
    const members = [
      {
        id: 'KSR-001',
        name: 'Siti Rahmawati',
        role: 'Kasir Senior',
        outlet: 'Gerai 01',
        avatarBg: 'bg-emerald-100 text-emerald-800',
        initials: 'SR',
        isUnscheduled: false,
      },
      {
        id: 'KSR-002',
        name: 'Budi Santoso',
        role: 'Kasir Junior',
        outlet: 'Gerai 01',
        avatarBg: 'bg-blue-100 text-blue-800',
        initials: 'BS',
        isUnscheduled: false,
      },
      {
        id: 'KSR-003',
        name: 'Dewi Lestari',
        role: 'Kasir Reguler',
        outlet: 'Gerai 02',
        avatarBg: 'bg-purple-100 text-purple-800',
        initials: 'DL',
        isUnscheduled: false,
      },
      {
        id: 'KSR-005',
        name: 'Ahmad Fauzi',
        role: 'Kasir Junior',
        outlet: 'Gerai 02',
        avatarBg: 'bg-amber-100 text-amber-800',
        initials: 'AF',
        isUnscheduled: false,
      },
      {
        id: 'KSR-006',
        name: 'Nadia Putri',
        role: 'Kasir Baru',
        outlet: 'Gerai 01',
        avatarBg: 'bg-pink-100 text-pink-800',
        initials: 'NP',
        isUnscheduled: false,
      },
      {
        id: 'KSR-004',
        name: 'Rian Hidayat',
        role: 'Kasir Reguler (Nonaktif)',
        outlet: 'Gerai 03',
        avatarBg: 'bg-slate-200 text-slate-700',
        initials: 'RH',
        isUnscheduled: true,
      },
    ];

    return members.filter((m) => {
      if (!showUnscheduled && m.isUnscheduled) return false;
      if (scheduleCashierFilter !== 'all' && m.id !== scheduleCashierFilter) return false;
      return true;
    });
  }, [showUnscheduled, scheduleCashierFilter]);

  // Hubstaff Card Renderer
  const renderHubstaffCard = (card: ScheduleCardItem) => {
    switch (card.cardType) {
      case 'shift_ontime':
        return (
          <button
            key={card.id}
            type="button"
            onClick={() => setSelectedScheduleCard(card)}
            className="w-full text-left bg-[#EEF2FF] border border-[#C7D2FE] text-[#1E1B4B] rounded-lg p-2 transition-all hover:border-[#818CF8] hover:shadow-2xs cursor-pointer group"
          >
            <div className="flex items-center justify-between text-[11px] font-bold leading-tight">
              <span>{card.title}</span>
              <span className="flex items-center gap-1 text-[10px] text-slate-500 font-semibold">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 shrink-0"></span>
                {card.statusLabel || 'On time'}
              </span>
            </div>
            <div className="text-[11px] text-slate-600 font-medium mt-1">
              {card.subTitle}
            </div>
          </button>
        );

      case 'shift_late':
        return (
          <button
            key={card.id}
            type="button"
            onClick={() => setSelectedScheduleCard(card)}
            className="w-full text-left bg-[#EEF2FF] border border-[#C7D2FE] text-[#1E1B4B] rounded-lg p-2 transition-all hover:border-[#818CF8] hover:shadow-2xs cursor-pointer group"
          >
            <div className="flex items-center justify-between text-[11px] font-bold leading-tight">
              <span>{card.title}</span>
              <span className="flex items-center gap-1 text-[10px] text-rose-600 font-semibold">
                <span className="w-1.5 h-1.5 rounded-full bg-rose-500 shrink-0"></span>
                {card.statusLabel || 'Late'}
              </span>
            </div>
            <div className="text-[11px] text-slate-600 font-medium mt-1">
              {card.subTitle}
            </div>
          </button>
        );

      case 'shift_solid':
        return (
          <button
            key={card.id}
            type="button"
            onClick={() => setSelectedScheduleCard(card)}
            className="w-full text-left bg-[#2563EB] text-white rounded-lg p-2 transition-all hover:bg-[#1D4ED8] hover:shadow-xs cursor-pointer group"
          >
            <div className="text-[11px] font-bold leading-tight">
              {card.title}
            </div>
            <div className="text-[11px] text-blue-100 font-medium mt-1">
              {card.subTitle}
            </div>
          </button>
        );

      case 'out_orange':
        return (
          <button
            key={card.id}
            type="button"
            onClick={() => setSelectedScheduleCard(card)}
            className="w-full text-left bg-[#F97316] text-white rounded-lg p-2 transition-all hover:bg-[#EA580C] hover:shadow-xs cursor-pointer group"
          >
            <div className="text-[11px] font-bold leading-tight">
              {card.title}
            </div>
            <div className="text-[11px] text-orange-100 font-medium mt-1">
              {card.subTitle}
            </div>
          </button>
        );

      case 'ooo_peach':
        return (
          <button
            key={card.id}
            type="button"
            onClick={() => setSelectedScheduleCard(card)}
            className="w-full text-left bg-[#FFEDD5] border border-[#FED7AA] text-[#9A3412] rounded-lg p-2 transition-all hover:border-[#FDBA74] hover:shadow-2xs cursor-pointer group"
          >
            <div className="text-[11px] font-bold leading-tight">
              {card.title}
            </div>
            <div className="text-[11px] text-[#C2410C] font-semibold mt-1">
              {card.subTitle}
            </div>
          </button>
        );

      case 'holiday_green':
        return (
          <button
            key={card.id}
            type="button"
            onClick={() => setSelectedScheduleCard(card)}
            className="w-full text-left bg-[#10B981] text-white rounded-lg p-2 transition-all hover:bg-[#059669] hover:shadow-xs cursor-pointer group"
          >
            <div className="text-[11px] font-bold leading-tight">
              {card.title}
            </div>
            <div className="text-[11px] text-emerald-100 font-medium mt-1">
              {card.subTitle}
            </div>
          </button>
        );

      default:
        return null;
    }
  };

  // Filtered Rota Items for Monitoring Board
  const filteredRotaItems = useMemo(() => {
    return rotaShiftItems.filter((item) => {
      if (selectedOutletId !== 'all') {
        const outletMatch = item.outletName
          .toLowerCase()
          .includes(selectedOutletId === 'out-1' ? 'gerai 01' : selectedOutletId === 'out-2' ? 'gerai 02' : 'gerai 03');
        if (!outletMatch) return false;
      }
      if (cashierSearch.trim()) {
        const q = cashierSearch.toLowerCase();
        const match = item.cashierName.toLowerCase().includes(q) ||
                      item.shiftName.toLowerCase().includes(q) ||
                      item.cashierId.toLowerCase().includes(q) ||
                      item.outletName.toLowerCase().includes(q);
        if (!match) return false;
      }
      if (shiftStatusFilter === 'all') return true;
      if (shiftStatusFilter === 'running') return item.cardStyle === 'blue_active';
      if (shiftStatusFilter === 'unclosed') return item.cardStyle === 'warning_unclosed';
      if (shiftStatusFilter === 'discrepancy') return item.cardStyle === 'danger_discrepancy';
      if (shiftStatusFilter === 'completed') return item.cardStyle === 'teal_working';
      return true;
    });
  }, [rotaShiftItems, selectedOutletId, shiftStatusFilter, cashierSearch]);

  // Handler membuka detail komprehensif saat card shift diklik
  const handleOpenRotaDetail = (item: RotaShiftItem) => {
    const matchedShift = shiftRecords.find((s) => s.id === item.shiftRecordId);
    if (matchedShift) {
      setSelectedShiftForDetail(matchedShift);
    } else {
      const isRunning = item.cardStyle === 'blue_active';
      const isUnclosed = item.cardStyle === 'warning_unclosed';
      const isDiscrepancy = item.cardStyle === 'danger_discrepancy';
      const isLeave = item.cardStyle === 'amber_leave';

      const syntheticShift: ShiftRecord = {
        id: item.shiftRecordId || `SHF-${item.id.replace('rota-', '202610-0')}`,
        cashierId: item.cashierId,
        cashierName: item.cashierName,
        outletId: item.outletName.toLowerCase().includes('gerai 01') ? 'out-1' : item.outletName.toLowerCase().includes('gerai 02') ? 'out-2' : 'out-3',
        outletName: item.outletName,
        scheduledShift: item.shiftName,
        date: `${scheduleWeekDays[item.dayIndex]?.dayNameFull || 'Hari Kerja'}, ${scheduleWeekDays[item.dayIndex]?.dayNum || '11'} Okt 2026`,
        actualStartTime: isRunning ? '07:00 WIB' : !isLeave ? '06:58 WIB' : undefined,
        actualEndTime: isRunning ? undefined : isUnclosed ? undefined : !isLeave ? '15:02 WIB' : undefined,
        duration: isRunning ? '6j 15m (Berjalan)' : isUnclosed ? '14j (Belum Tutup)' : !isLeave ? '8j 4m' : '-',
        status: isRunning ? 'running' : isUnclosed ? 'unclosed' : isDiscrepancy ? 'discrepancy' : 'completed',
        initialCash: 3000000,
        cashIn: 4250000,
        cashOut: 2250000,
        systemCash: 5000000,
        actualPhysicalCash: isDiscrepancy ? 4850000 : isUnclosed ? undefined : 5000000,
        discrepancyAmount: isDiscrepancy ? -150000 : 0,
        discrepancyNote: item.discrepancyNote || (isLeave ? item.leaveTypeLabel : undefined),
        ownerReviewStatus: isDiscrepancy ? 'pending_review' : 'approved',
      };
      setSelectedShiftForDetail(syntheticShift);
    }
  };

  // Rota Card Renderer (Ringkasan singkat, membedakan Semua Outlet vs Satu Outlet)
  const renderRotaCard = (item: RotaShiftItem) => {
    // 1. Shift Aktif Berjalan (Border Biru + Live Pulse)
    if (item.cardStyle === 'blue_active') {
      return (
        <div
          key={item.id}
          onClick={() => handleOpenRotaDetail(item)}
          className="rounded-2xl border-2 border-[#00529C] bg-gradient-to-b from-blue-50/40 to-white p-3 shadow-2xs hover:shadow-md transition-all cursor-pointer group relative hover:-translate-y-0.5"
          title="Klik untuk membuka detail lengkap shift & absensi"
        >
          <div className="flex items-center justify-between gap-1">
            <div className="flex items-center gap-1.5 min-w-0">
              <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse shrink-0"></span>
              <span className="text-xs font-black text-[#001E36] truncate group-hover:text-[#00529C]">
                {item.cashierName}
              </span>
            </div>
            {!isAllOutlets && (
              <span className="text-[10px] font-mono text-[#00529C] font-bold shrink-0">
                {item.cashierId}
              </span>
            )}
          </div>

          {/* Perbedaan Informasi: Tampilkan Badge Gerai jika Semua Outlet, atau Status Jam Masuk jika 1 Outlet */}
          {isAllOutlets ? (
            <div className="mt-1">
              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-bold bg-blue-100/70 text-[#00529C] border border-blue-200/60 truncate max-w-full">
                <Building2 className="w-2.5 h-2.5 shrink-0" />
                <span>{item.outletName.split(' - ')[0]}</span>
              </span>
            </div>
          ) : (
            <div className="text-[10px] text-blue-700 font-bold mt-1 truncate">
              Masuk: 07:00 • Berjalan 6j 15m
            </div>
          )}

          <div className="text-[11px] text-slate-600 font-medium mt-1 truncate">
            {item.shiftName}
          </div>
          <div className="text-[10px] font-mono text-slate-500 mt-0.5">
            {item.timeRange.replace(' WIB', '')}
          </div>

          <div className="mt-2 flex items-center justify-between">
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-black bg-blue-100 text-[#00529C]">
              <span className="w-1.5 h-1.5 rounded-full bg-[#00529C] animate-ping"></span>
              Berjalan
            </span>
            <span className="text-[9px] font-bold text-[#00529C] opacity-0 group-hover:opacity-100 transition-opacity">
              Detail →
            </span>
          </div>
        </div>
      );
    }

    // 2. Shift Belum Ditutup (Border Amber/Warning)
    if (item.cardStyle === 'warning_unclosed') {
      return (
        <div
          key={item.id}
          onClick={() => handleOpenRotaDetail(item)}
          className="rounded-2xl border-2 border-amber-500 bg-gradient-to-b from-amber-50/50 to-white p-3 shadow-2xs hover:shadow-md transition-all cursor-pointer group relative hover:-translate-y-0.5"
          title="Klik untuk menindaklanjuti shift yang belum ditutup"
        >
          <div className="flex items-center justify-between gap-1">
            <div className="flex items-center gap-1.5 min-w-0">
              <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
              <span className="text-xs font-black text-[#001E36] truncate group-hover:text-amber-800">
                {item.cashierName}
              </span>
            </div>
            {!isAllOutlets && (
              <span className="text-[10px] font-mono text-amber-700 font-bold shrink-0">
                {item.cashierId}
              </span>
            )}
          </div>

          {/* Perbedaan Informasi: Tampilkan Badge Gerai jika Semua Outlet, atau Alert Keterlambatan jika 1 Outlet */}
          {isAllOutlets ? (
            <div className="mt-1">
              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-bold bg-amber-100/80 text-amber-900 border border-amber-200 truncate max-w-full">
                <Building2 className="w-2.5 h-2.5 shrink-0" />
                <span>{item.outletName.split(' - ')[0]}</span>
              </span>
            </div>
          ) : (
            <div className="text-[10px] text-amber-800 font-bold mt-1 truncate">
              Keterlambatan: +14 Jam Belum Tutup
            </div>
          )}

          <div className="text-[11px] text-slate-700 font-medium mt-1 truncate">
            {item.shiftName}
          </div>
          <div className="text-[10px] font-mono text-amber-800 font-semibold mt-0.5">
            {item.timeRange.replace(' WIB', '')}
          </div>

          <div className="mt-2 flex items-center justify-between">
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-black bg-amber-100 text-amber-900">
              Belum Ditutup
            </span>
            <span className="text-[9px] font-bold text-amber-800 opacity-0 group-hover:opacity-100 transition-opacity">
              Tinjau →
            </span>
          </div>
        </div>
      );
    }

    // 3. Selisih Kas Fisik (Border Merah/Rose)
    if (item.cardStyle === 'danger_discrepancy') {
      return (
        <div
          key={item.id}
          onClick={() => handleOpenRotaDetail(item)}
          className="rounded-2xl border-2 border-rose-400 bg-gradient-to-b from-rose-50/50 to-white p-3 shadow-2xs hover:shadow-md transition-all cursor-pointer group relative hover:-translate-y-0.5"
          title="Klik untuk membuka rekonsiliasi selisih kas fisik"
        >
          <div className="flex items-center justify-between gap-1">
            <div className="flex items-center gap-1.5 min-w-0">
              <AlertCircle className="w-3.5 h-3.5 text-rose-600 shrink-0" />
              <span className="text-xs font-black text-[#001E36] truncate group-hover:text-rose-800">
                {item.cashierName}
              </span>
            </div>
            {!isAllOutlets && (
              <span className="text-[10px] font-mono text-rose-700 font-bold shrink-0">
                {item.cashierId}
              </span>
            )}
          </div>

          {/* Perbedaan Informasi: Tampilkan Badge Gerai jika Semua Outlet, atau Nominal Selisih jika 1 Outlet */}
          {isAllOutlets ? (
            <div className="mt-1">
              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-bold bg-rose-100 text-rose-800 border border-rose-200 truncate max-w-full">
                <Building2 className="w-2.5 h-2.5 shrink-0" />
                <span>{item.outletName.split(' - ')[0]}</span>
              </span>
            </div>
          ) : (
            <div className="text-[10px] text-rose-700 font-mono font-bold mt-1 truncate">
              Selisih Fisik: -Rp 150.000
            </div>
          )}

          <div className="text-[11px] text-slate-700 font-medium mt-1 truncate">
            {item.shiftName}
          </div>
          <div className="text-[10px] font-mono text-slate-500 mt-0.5">
            {item.timeRange.replace(' WIB', '')}
          </div>

          <div className="mt-2 flex items-center justify-between">
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-black bg-rose-100 text-rose-700 font-mono">
              Selisih -Rp 150rb
            </span>
            <span className="text-[9px] font-bold text-rose-700 opacity-0 group-hover:opacity-100 transition-opacity">
              Audit →
            </span>
          </div>
        </div>
      );
    }

    // 4. Izin / Cuti Kasir (Border Amber Pastel)
    if (item.cardStyle === 'amber_leave') {
      return (
        <div
          key={item.id}
          onClick={() => handleOpenRotaDetail(item)}
          className="rounded-2xl border-2 border-amber-300/80 bg-white p-3 shadow-2xs hover:border-amber-400 hover:shadow-md transition-all cursor-pointer group relative hover:-translate-y-0.5"
          title="Klik untuk melihat detail izin/cuti kasir"
        >
          <div className="flex items-center justify-between gap-1">
            <div className="flex items-center gap-1.5 min-w-0">
              <CalendarIcon className="w-3.5 h-3.5 text-amber-500 shrink-0" />
              <span className="text-xs font-bold text-slate-800 truncate group-hover:text-amber-800">
                {item.cashierName}
              </span>
            </div>
            {!isAllOutlets && (
              <span className="text-[10px] font-mono text-slate-400 font-semibold shrink-0">
                {item.cashierId}
              </span>
            )}
          </div>

          {/* Perbedaan Informasi: Tampilkan Badge Gerai jika Semua Outlet */}
          {isAllOutlets && (
            <div className="mt-1">
              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-medium bg-slate-100 text-slate-600 border border-slate-200 truncate max-w-full">
                <Building2 className="w-2.5 h-2.5 shrink-0" />
                <span>{item.outletName.split(' - ')[0]}</span>
              </span>
            </div>
          )}

          <div className="text-[11px] text-amber-700 font-semibold mt-1 truncate">
            {item.leaveTypeLabel || item.shiftName}
          </div>
          <div className="text-[10px] text-slate-400 font-medium mt-0.5">
            {item.timeRange === 'Nonaktif' ? 'Akun Dibatasi' : 'Bebas Tugas'}
          </div>

          <div className="mt-2 flex items-center justify-between">
            <span className="inline-block px-1.5 py-0.5 rounded text-[10px] font-bold bg-amber-50 text-amber-800 border border-amber-200">
              Izin / Libur
            </span>
            <span className="text-[9px] font-bold text-slate-400 opacity-0 group-hover:opacity-100 transition-opacity">
              Rincian →
            </span>
          </div>
        </div>
      );
    }

    // 5. Default: Shift Reguler Selesai / Terjadwal (Border Teal)
    return (
      <div
        key={item.id}
        onClick={() => handleOpenRotaDetail(item)}
        className="rounded-2xl border-2 border-teal-400/90 bg-white p-3 shadow-2xs hover:border-teal-500 hover:shadow-md transition-all cursor-pointer group relative hover:-translate-y-0.5"
        title="Klik untuk rincian shift dan pencatatan kasir"
      >
        <div className="flex items-center justify-between gap-1">
          <div className="flex items-center gap-1.5 min-w-0">
            <span className="w-2 h-2 rounded-full bg-emerald-500 shrink-0"></span>
            <span className="text-xs font-bold text-slate-900 truncate group-hover:text-teal-700">
              {item.cashierName}
            </span>
          </div>
          {!isAllOutlets && (
            <span className="text-[10px] font-mono text-slate-400 font-semibold shrink-0">
              {item.cashierId}
            </span>
          )}
        </div>

        {/* Perbedaan Informasi: Tampilkan Lokasi Gerai jika Semua Outlet, atau Realisasi Kas jika 1 Outlet */}
        {isAllOutlets ? (
          <div className="mt-1">
            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-semibold bg-slate-100 text-slate-600 border border-slate-200 truncate max-w-full">
              <Building2 className="w-2.5 h-2.5 shrink-0" />
              <span>{item.outletName.split(' - ')[0]}</span>
            </span>
          </div>
        ) : (
          <div className="text-[10px] text-emerald-600 font-semibold mt-1 truncate">
            {item.statusBadge || 'Tepat Waktu • Kas Sinkron'}
          </div>
        )}

        <div className="text-[11px] text-slate-600 font-medium mt-1 truncate">
          {item.shiftName}
        </div>
        <div className="text-[10px] font-mono text-slate-400 mt-0.5">
          {item.timeRange.replace(' WIB', '')}
        </div>

        <div className="mt-2 flex items-center justify-between">
          <span className="inline-block text-[10px] font-semibold text-emerald-700 bg-emerald-50 px-1.5 py-0.5 rounded border border-emerald-200">
            {item.statusBadge ? (item.statusBadge.includes('Selesai') ? 'Selesai (8j)' : item.statusBadge) : 'Selesai'}
          </span>
          <span className="text-[9px] font-bold text-teal-700 opacity-0 group-hover:opacity-100 transition-opacity">
            Detail →
          </span>
        </div>
      </div>
    );
  };

  // Handle Approve Request
  const handleApproveRequest = (requestId: string, notes?: string) => {
    setRequests((prev) =>
      prev.map((r) => (r.id === requestId ? { ...r, status: 'disetujui', ownerNotes: notes || 'Disetujui oleh Owner' } : r))
    );
    setSelectedRequestForAction(null);
    showToast('Permintaan kasir berhasil disetujui');
  };

  // Handle Reject Request
  const handleRejectRequest = (requestId: string, notes?: string) => {
    setRequests((prev) =>
      prev.map((r) => (r.id === requestId ? { ...r, status: 'ditolak', ownerNotes: notes || 'Ditolak oleh Owner' } : r))
    );
    setSelectedRequestForAction(null);
    showToast('Permintaan kasir telah ditolak');
  };

  // Handle Shift Administrative Reconciliation
  const handleReconcileShift = (shiftId: string, resolutionType: string, notes: string) => {
    setShiftRecords((prev) =>
      prev.map((s) => {
        if (s.id === shiftId) {
          return {
            ...s,
            status: 'completed',
            actualPhysicalCash: s.actualPhysicalCash ?? s.systemCash,
            discrepancyAmount: 0,
            ownerReviewStatus: 'reconciled_admin',
            ownerNotes: `[${resolutionType}] ${notes}`,
          };
        }
        return s;
      })
    );
    setSelectedAuditForAction(null);
    showToast('Shift berhasil diselesaikan secara administratif');
  };

  // Status Shift Visual Badge Helper (Mengikuti aturan visual prompt)
  const renderShiftStatusBadge = (status: ShiftRecord['status']) => {
    switch (status) {
      case 'running':
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold bg-blue-50 text-blue-700 border border-blue-200">
            <span className="w-1.5 h-1.5 rounded-full bg-blue-500 animate-pulse"></span>
            Berjalan
          </span>
        );
      case 'completed':
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
            Selesai dan sesuai
          </span>
        );
      case 'unclosed':
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold bg-amber-50 text-amber-700 border border-amber-200">
            <Clock className="w-3.5 h-3.5 text-amber-600" />
            Belum ditutup
          </span>
        );
      case 'discrepancy':
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold bg-rose-50 text-rose-700 border border-rose-200">
            <AlertTriangle className="w-3.5 h-3.5 text-rose-600" />
            Selisih kas perlu ditinjau
          </span>
        );
      case 'unreconciled':
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold bg-slate-100 text-slate-700 border border-slate-200">
            <HelpCircle className="w-3.5 h-3.5 text-slate-500" />
            Belum direkonsiliasi
          </span>
        );
      default:
        return null;
    }
  };

  return (
    <div className="space-y-6 animate-in fade-in duration-200 pb-12">
      {/* Toast Alert Success */}
      {actionSuccessNotice && (
        <div className="fixed top-20 right-6 z-50 bg-[#001E36] text-white px-4 py-3 rounded-2xl shadow-xl flex items-center gap-3 border border-emerald-500/40 animate-in slide-in-from-top duration-200 text-xs font-medium">
          <div className="w-6 h-6 rounded-full bg-emerald-500/20 text-emerald-400 flex items-center justify-center shrink-0">
            <Check className="w-3.5 h-3.5" />
          </div>
          <span>{actionSuccessNotice}</span>
          <button
            type="button"
            onClick={() => setActionSuccessNotice(null)}
            className="text-slate-400 hover:text-white ml-2"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* 01. EXECUTIVE DEEP NAVY HERO BANNER (SESUAI DENGAN HALAMAN LAINNYA) */}
      <section className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-[#001424] via-[#001E36] to-[#002D52] p-4 sm:p-7 text-white shadow-xl border border-white/10 transition-all">
        {/* Luminous Glow Orbs inside the card */}
        <div className="absolute -top-16 -right-16 w-72 h-72 bg-[#00529C]/35 rounded-full blur-3xl pointer-events-none" />
        <div className="absolute -bottom-16 right-1/4 w-60 h-44 bg-[#FF6600]/18 rounded-full blur-3xl pointer-events-none" />
        <div className="absolute top-0 left-0 w-48 h-48 bg-white/5 rounded-full blur-2xl pointer-events-none" />

        <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-4 sm:gap-6">
          <div className="min-w-0">
            {/* Unified Glass Status Dock: Responsif Tanpa Terpotong di Berbagai Ukuran Mobile */}
            <div className="flex flex-wrap items-center gap-1.5 sm:gap-0 sm:inline-flex sm:flex-nowrap sm:divide-x sm:divide-white/10 sm:rounded-full sm:p-0.5 sm:bg-white/[0.08] sm:border sm:border-white/15 sm:backdrop-blur-xl sm:shadow-inner max-w-full">
              {/* Segment 1: Outlet */}
              <div className="flex items-center gap-1.5 sm:gap-2 px-2.5 sm:px-3.5 py-1 sm:py-0.5 text-[10px] sm:text-[11px] font-extrabold text-cyan-300 shrink-0 whitespace-nowrap bg-white/[0.08] sm:bg-transparent backdrop-blur-md sm:backdrop-blur-none border border-white/15 sm:border-0 rounded-full">
                <span className="relative flex h-1.5 w-1.5 sm:h-2 sm:w-2">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-cyan-400 opacity-75"></span>
                  <span className="relative inline-flex rounded-full h-1.5 w-1.5 sm:h-2 sm:w-2 bg-cyan-400"></span>
                </span>
                <span className="truncate max-w-[150px] sm:max-w-none">
                  {isAllOutlets ? (
                    <>
                      <span className="hidden sm:inline">Gabungan </span>Semua Gerai
                    </>
                  ) : (
                    outletDisplayName
                  )}
                </span>
              </div>

              {/* Segment 2: Kasir Aktif */}
              <div className="flex items-center gap-1 sm:gap-1.5 px-2.5 sm:px-3.5 py-1 sm:py-0.5 text-[10px] sm:text-xs font-bold text-emerald-300 shrink-0 whitespace-nowrap bg-white/[0.08] sm:bg-transparent backdrop-blur-md sm:backdrop-blur-none border border-white/15 sm:border-0 rounded-full">
                <ShieldCheck className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-emerald-400" />
                <span>{kpiData.activeCashiers} Kasir<span className="hidden sm:inline"> Aktif</span></span>
              </div>

              {/* Segment 3: Shift Berjalan */}
              <div className="flex items-center gap-1 sm:gap-1.5 px-2.5 sm:px-3.5 py-1 sm:py-0.5 text-[10px] sm:text-xs font-medium text-slate-300 shrink-0 whitespace-nowrap bg-white/[0.08] sm:bg-transparent backdrop-blur-md sm:backdrop-blur-none border border-white/15 sm:border-0 rounded-full">
                <Clock className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-slate-400" />
                <span>{kpiData.runningShifts} Shift<span className="hidden sm:inline"> Berjalan</span></span>
              </div>
            </div>

            {/* Main Heading */}
            <h1 className="text-xl sm:text-2xl lg:text-3xl font-extrabold text-white tracking-tight mt-2.5 sm:mt-3 leading-snug">
              Manajemen Kasir
            </h1>
            <p className="text-[11px] sm:text-sm text-slate-300/90 mt-1 sm:mt-1.5 leading-relaxed max-w-2xl font-normal">
              Kelola akun, jadwal, aktivitas, dan penyelesaian shift kasir di semua gerai operasional.
            </p>
          </div>

          {/* Action Buttons: Tambah Kasir */}
          <div className="flex items-center gap-2.5 shrink-0 self-start md:self-center">
            <button
              type="button"
              onClick={() => {
                setNewCashierData({
                  name: '',
                  phone: '',
                  email: '',
                  outletId: 'out-1',
                  outletName: 'Gerai 01 - Simpang Lima',
                  pin: '',
                  avatarUrl: '',
                  avatarSizeInfo: '',
                });
                setShowCashierPin(false);
                setIsAddCashierModalOpen(true);
              }}
              className="bg-gradient-to-r from-[#FF6600] to-[#FF7A1C] hover:from-[#E65C00] hover:to-[#FF6600] text-white px-4 sm:px-5 py-2.5 sm:py-3 rounded-xl sm:rounded-2xl text-xs sm:text-sm font-extrabold transition-all hover:shadow-lg active:scale-95 flex items-center gap-2 shadow-md cursor-pointer border border-[#FFA366]/40 shrink-0"
            >
              <Plus className="w-4 h-4 text-white" />
              <span>Tambah Kasir</span>
            </button>
          </div>
        </div>
      </section>

      {/* 02. UNIFIED EXECUTIVE STATUS STRIP (KONSOLIDASI 4 METRIK KE DALAM 1 BILAH ELEGAN & HEMAT RUANG) */}
      <div className="bg-white rounded-2xl sm:rounded-3xl border border-slate-200/90 shadow-2xs overflow-hidden">
        <div className="grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 divide-x-0 sm:divide-x divide-slate-100">
          {/* Segmen 1: Kasir Aktif */}
          <div 
            onClick={() => setActiveTab('cashiers')}
            className="p-3.5 sm:p-4 hover:bg-slate-50/80 transition-all cursor-pointer group flex items-center justify-between gap-3"
            title="Buka daftar akun kasir aktif"
          >
            <div className="min-w-0">
              <span className="flex items-center gap-1.5 text-[10px] sm:text-[11px] font-bold text-slate-500 uppercase tracking-wider whitespace-nowrap">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 shrink-0"></span>
                <span>Kasir Aktif</span>
              </span>
              <div className="flex items-baseline gap-1.5 sm:gap-2 mt-1">
                <span className="text-xl sm:text-2xl font-black text-[#001E36] tracking-tight tabular-nums">
                  {kpiData.activeCashiers}
                </span>
                <span className="text-[10px] sm:text-[11px] text-slate-400 font-medium whitespace-nowrap truncate">
                  3 dari 4 akun aktif
                </span>
              </div>
            </div>
            <div className="w-8 h-8 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform">
              <Users className="w-4 h-4" />
            </div>
          </div>

          {/* Segmen 2: Shift Berjalan */}
          <div 
            onClick={() => {
              setActiveTab('schedule');
              setScheduleViewMode('monitoring');
              setShiftStatusFilter('running');
            }}
            className="p-3.5 sm:p-4 hover:bg-slate-50/80 transition-all cursor-pointer group flex items-center justify-between gap-3"
            title="Buka pengawasan shift yang sedang berjalan"
          >
            <div className="min-w-0">
              <span className="flex items-center gap-1.5 text-[10px] sm:text-[11px] font-bold text-slate-500 uppercase tracking-wider whitespace-nowrap">
                <span className="w-1.5 h-1.5 rounded-full bg-blue-500 animate-pulse shrink-0"></span>
                <span>Shift Berjalan</span>
              </span>
              <div className="flex items-baseline gap-1.5 sm:gap-2 mt-1">
                <span className="text-xl sm:text-2xl font-black text-[#001E36] tracking-tight tabular-nums">
                  {kpiData.runningShifts}
                </span>
                <span className="text-[10px] sm:text-[11px] text-slate-400 font-medium whitespace-nowrap truncate">
                  Gerai aktif bertugas
                </span>
              </div>
            </div>
            <div className="w-8 h-8 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform">
              <Clock className="w-4 h-4" />
            </div>
          </div>

          {/* Segmen 3: Perlu Ditinjau (Actionable - Selisih & Belum Tutup) */}
          <div 
            onClick={() => setActiveTab('closing')}
            className="p-3.5 sm:p-4 hover:bg-rose-50/40 transition-all cursor-pointer group flex items-center justify-between gap-3"
            title="Buka audit selisih kas dan shift belum ditutup"
          >
            <div className="min-w-0">
              <span className="flex items-center gap-1.5 text-[10px] sm:text-[11px] font-bold text-rose-600 uppercase tracking-wider whitespace-nowrap">
                <span className="w-1.5 h-1.5 rounded-full bg-rose-500 shrink-0"></span>
                <span>Perlu Ditinjau</span>
              </span>
              <div className="flex items-baseline gap-1.5 sm:gap-2 mt-1">
                <span className="text-xl sm:text-2xl font-black text-rose-600 tracking-tight tabular-nums">
                  {kpiData.pendingReviewCases}
                </span>
                <span className="text-[10px] sm:text-[11px] text-rose-600/80 font-medium whitespace-nowrap truncate">
                  1 selisih & 1 belum tutup
                </span>
              </div>
            </div>
            <div className="w-8 h-8 rounded-xl bg-rose-50 text-rose-600 flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform">
              <AlertTriangle className="w-4 h-4" />
            </div>
          </div>

          {/* Segmen 4: Permintaan Izin / Shift */}
          <div 
            onClick={() => setActiveTab('requests')}
            className="p-3.5 sm:p-4 hover:bg-orange-50/40 transition-all cursor-pointer group flex items-center justify-between gap-3"
            title="Buka antrean permohonan izin dan pergantian shift"
          >
            <div className="min-w-0">
              <span className="flex items-center gap-1.5 text-[10px] sm:text-[11px] font-bold text-[#FF6600] uppercase tracking-wider whitespace-nowrap">
                <span className="w-1.5 h-1.5 rounded-full bg-[#FF6600] shrink-0"></span>
                <span>Permintaan Izin</span>
              </span>
              <div className="flex items-baseline gap-1.5 sm:gap-2 mt-1">
                <span className="text-xl sm:text-2xl font-black text-[#001E36] tracking-tight tabular-nums">
                  {kpiData.pendingRequests}
                </span>
                <span className="text-[10px] sm:text-[11px] text-amber-700/80 font-medium whitespace-nowrap truncate">
                  Tukar shift menunggu
                </span>
              </div>
            </div>
            <div className="w-8 h-8 rounded-xl bg-orange-50 text-[#FF6600] flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform">
              <UserCheck className="w-4 h-4" />
            </div>
          </div>
        </div>
      </div>

      {/* 03. PERINGATAN PRIORITAS (Shift belum ditutup & selisih perlu ditinjau) */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* Peringatan 1: Shift Belum Ditutup */}
        <div className="p-4 sm:p-5 rounded-3xl bg-gradient-to-br from-amber-50/90 to-orange-50/50 border border-amber-200/90 flex flex-col justify-between shadow-2xs">
          <div className="flex items-start gap-3.5 mb-3">
            <div className="w-9 h-9 rounded-2xl bg-amber-500 text-white flex items-center justify-center shrink-0 shadow-sm shadow-amber-500/20">
              <Clock className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-xs font-extrabold uppercase tracking-wider text-amber-700 bg-amber-100/80 px-2 py-0.5 rounded-md">
                  Peringatan Shift
                </span>
                <span className="text-xs text-amber-600 font-medium">Terlambat +14 Jam</span>
              </div>
              <h4 className="text-sm font-black text-[#001E36] mt-1">
                Shift Malam Belum Ditutup — Dewi Lestari
              </h4>
              <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                Kasir keluar (*logout*) tanpa rekonsiliasi kas fisik di Gerai 02. Shift sebelumnya masih terbuka secara administratif.
              </p>
            </div>
          </div>
          <div className="flex items-center justify-end gap-2 pt-2 border-t border-amber-200/60">
            <button
              type="button"
              onClick={() => {
                const shift = shiftRecords.find((s) => s.id === 'SHF-20261010-02');
                if (shift) setSelectedAuditForAction(shift);
              }}
              className="px-3.5 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold transition-all shadow-xs flex items-center gap-1.5 cursor-pointer"
            >
              <FileCheck2 className="w-3.5 h-3.5" />
              <span>Periksa Shift</span>
            </button>
          </div>
        </div>

        {/* Peringatan 2: Selisih Kas Perlu Ditinjau */}
        <div className="p-4 sm:p-5 rounded-3xl bg-gradient-to-br from-rose-50/90 to-red-50/50 border border-rose-200/90 flex flex-col justify-between shadow-2xs">
          <div className="flex items-start gap-3.5 mb-3">
            <div className="w-9 h-9 rounded-2xl bg-rose-600 text-white flex items-center justify-center shrink-0 shadow-sm shadow-rose-600/20">
              <AlertTriangle className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-xs font-extrabold uppercase tracking-wider text-rose-700 bg-rose-100/80 px-2 py-0.5 rounded-md">
                  Selisih Kas Fisik
                </span>
                <span className="text-xs font-bold text-rose-600 font-mono">-Rp 150.000</span>
              </div>
              <h4 className="text-sm font-black text-[#001E36] mt-1">
                Selisih Kas Perlu Ditinjau — Budi Santoso
              </h4>
              <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                Shift Sore 09 Okt di Gerai 01: Kas Fisik Rp 4.850.000 vs Sistem Rp 5.000.000. Alasan: Salah hitung uang kembalian saat jam sibuk.
              </p>
            </div>
          </div>
          <div className="flex items-center justify-end gap-2 pt-2 border-t border-rose-200/60">
            <button
              type="button"
              onClick={() => {
                const shift = shiftRecords.find((s) => s.id === 'SHF-20261009-03');
                if (shift) setSelectedAuditForAction(shift);
              }}
              className="px-3.5 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold transition-all shadow-xs flex items-center gap-1.5 cursor-pointer"
            >
              <ShieldAlert className="w-3.5 h-3.5" />
              <span>Tinjau Selisih</span>
            </button>
          </div>
        </div>
      </div>

      {/* 04. NAVIGASI INTERNAL (5 TAB UTAMA) */}
      <div className="bg-white p-2 rounded-2xl border border-slate-200 shadow-2xs overflow-x-auto scrollbar-none">
        <div className="flex items-center gap-1.5 min-w-max">
          {[
            { id: 'overview', label: '1. Ringkasan Operasional', icon: Activity },
            { id: 'cashiers', label: '2. Data Kasir', icon: Users, badge: cashiers.length },
            { id: 'schedule', label: '3. Jadwal dan Shift', icon: CalendarRange },
            { id: 'requests', label: '4. Permintaan Kasir', icon: UserCheck, badge: kpiData.pendingRequests, badgeColor: 'orange' },
            { id: 'closing', label: '5. Penutupan dan Selisih Kas', icon: ShieldAlert, badge: kpiData.pendingReviewCases, badgeColor: 'rose' },
          ].map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id as any)}
                className={`flex items-center gap-2 px-3.5 py-2.5 rounded-xl text-xs font-extrabold transition-all cursor-pointer ${
                  isActive
                    ? 'bg-[#001E36] text-white shadow-sm'
                    : 'text-slate-600 hover:text-[#001E36] hover:bg-slate-100/80'
                }`}
              >
                <Icon className={`w-4 h-4 ${isActive ? 'text-[#FF6600]' : 'text-slate-400'}`} />
                <span>{tab.label}</span>
                {tab.badge !== undefined && (
                  <span
                    className={`text-[10px] font-bold px-1.5 py-0.2 rounded-full ${
                      isActive
                        ? 'bg-white/20 text-white'
                        : tab.badgeColor === 'rose'
                        ? 'bg-rose-100 text-rose-700'
                        : tab.badgeColor === 'orange'
                        ? 'bg-orange-100 text-orange-700'
                        : 'bg-slate-200 text-slate-700'
                    }`}
                  >
                    {tab.badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* 05. KONTEN TAB TERPILIH */}

      {/* TAB 1: RINGKASAN OPERASIONAL */}
      {activeTab === 'overview' && (
        <div className="space-y-6 animate-in fade-in duration-200">
          {/* Baris 1: Live Shift Berjalan & Status Kasir Hari Ini */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            {/* Shift Berjalan Card (5 Cols) - With Multiple Cashiers Slider */}
            <div className="lg:col-span-5 bg-white p-4 sm:p-5 rounded-3xl border border-slate-200 shadow-2xs flex flex-col">
              <div>
                <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                  <div className="flex items-center gap-2">
                    <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-pulse"></span>
                    <span className="text-xs font-extrabold uppercase tracking-wider text-slate-400">
                      Shift Sedang Berjalan
                    </span>
                  </div>

                  {/* Slider Navigation Controls (menggantikan posisi label gerai) */}
                  {activeRunningShifts.length > 1 && (
                    <div className="flex items-center gap-1 bg-slate-50 border border-slate-200/80 px-2 py-0.5 rounded-xl">
                      <button
                        type="button"
                        onClick={() =>
                          setActiveShiftIndex((prev) => (prev > 0 ? prev - 1 : activeRunningShifts.length - 1))
                        }
                        className="w-6 h-6 rounded-lg flex items-center justify-center text-slate-500 hover:text-[#001E36] hover:bg-white transition-all cursor-pointer"
                        title="Kasir Sebelumnya"
                      >
                        <ChevronLeft className="w-3.5 h-3.5" />
                      </button>
                      <span className="text-[11px] font-extrabold text-[#001E36] px-1 select-none tabular-nums">
                        {safeShiftIndex + 1} / {activeRunningShifts.length}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setActiveShiftIndex((prev) => (prev < activeRunningShifts.length - 1 ? prev + 1 : 0))
                        }
                        className="w-6 h-6 rounded-lg flex items-center justify-center text-slate-500 hover:text-[#001E36] hover:bg-white transition-all cursor-pointer"
                        title="Kasir Berikutnya"
                      >
                        <ChevronRight className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                </div>

                {currentRunningShift ? (
                  <div key={currentRunningShift.id} className="animate-in fade-in duration-200">
                    <div className="mt-4 flex items-center gap-3.5">
                      <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-[#00529C] to-[#001E36] text-white flex items-center justify-center font-black text-base shadow-sm shrink-0">
                        {currentCashierInitials}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center flex-wrap gap-2">
                          <h4 className="text-base font-extrabold text-[#001E36] truncate">
                            {currentRunningShift.cashierName}
                          </h4>
                          {/* Label Gerai dipindah ke sebelah kanan nama kasir */}
                          <span className="text-[11px] font-bold text-[#00529C] bg-blue-50 px-2.5 py-0.5 rounded-full border border-blue-200 shrink-0">
                            {currentRunningShift.outletName}
                          </span>
                        </div>
                        <p className="text-xs text-slate-400 font-medium mt-0.5 truncate">
                          {currentCashierAccount?.role || 'Kasir'} • {currentRunningShift.scheduledShift}
                        </p>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-3 mt-5 p-3.5 bg-slate-50 rounded-2xl border border-slate-100">
                      <div>
                        <span className="text-[11px] text-slate-400 block font-medium">Mulai Shift</span>
                        <span className="text-xs font-bold text-[#001E36]">{currentRunningShift.actualStartTime}</span>
                      </div>
                      <div>
                        <span className="text-[11px] text-slate-400 block font-medium">Durasi Kerja</span>
                        <span className="text-xs font-bold text-[#00529C]">{currentRunningShift.duration || '-'}</span>
                      </div>
                      <div>
                        <span className="text-[11px] text-slate-400 block font-medium">Uang Awal Kasir</span>
                        <span className="text-xs font-bold text-slate-700">{formatIDR(currentRunningShift.initialCash)}</span>
                      </div>
                      <div>
                        <span className="text-[11px] text-slate-400 block font-medium">Estimasi Saldo Sistem</span>
                        <span className="text-xs font-bold text-emerald-600">{formatIDR(currentRunningShift.systemCash)}</span>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="p-8 text-center text-xs text-slate-400">
                    Tidak ada shift yang sedang berjalan saat ini
                  </div>
                )}
              </div>

              {/* Footer: Hapus label Sesi aman (pindah ke popup modal), tampilkan dots slider & tombol Detail Kasir */}
              <div className="mt-4 pt-3.5 border-t border-slate-100 flex items-center justify-between">
                {activeRunningShifts.length > 1 ? (
                  <div className="flex items-center gap-1.5">
                    {activeRunningShifts.map((_, idx) => (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => setActiveShiftIndex(idx)}
                        className={`h-1.5 rounded-full transition-all cursor-pointer ${
                          idx === safeShiftIndex
                            ? 'w-6 bg-[#00529C]'
                            : 'w-2 bg-slate-200 hover:bg-slate-300'
                        }`}
                        title={`Kasir ${idx + 1}`}
                      />
                    ))}
                    <span className="text-[10px] text-slate-400 font-semibold ml-1">
                      {activeRunningShifts.length} kasir aktif
                    </span>
                  </div>
                ) : (
                  <div />
                )}

                <button
                  type="button"
                  onClick={() => {
                    if (currentRunningShift) setSelectedShiftForDetail(currentRunningShift);
                  }}
                  className="px-3.5 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold transition-colors cursor-pointer flex items-center gap-1.5"
                >
                  <span>Detail Kasir</span>
                  <ChevronRight className="w-3.5 h-3.5 text-slate-500" />
                </button>
              </div>
            </div>

            {/* Status Setiap Kasir Hari Ini (7 Cols) - Slider & Batasan 3 Akun per Slide */}
            <div className="lg:col-span-7 bg-white p-4 sm:p-5 rounded-3xl border border-slate-200 shadow-2xs flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between gap-3 mb-4 pb-3 border-b border-slate-100">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <h3 className="text-sm font-extrabold text-[#001E36] leading-snug">
                        Status Penugasan Kasir <span className="hidden sm:inline font-normal text-slate-400">Hari Ini (11 Oktober 2026)</span>
                      </h3>
                      <span className="text-[11px] text-slate-500 font-semibold bg-slate-100 px-2 py-0.5 rounded-md whitespace-nowrap shrink-0">
                        {cashiers.length} Akun
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-400 mt-0.5 font-medium sm:hidden">
                      Hari Ini (11 Oktober 2026)
                    </p>
                  </div>

                  {/* Slider Navigation Controls */}
                  {totalCashierRosterPages > 1 && (
                    <div className="flex items-center gap-1 bg-slate-50 border border-slate-200/80 px-2 py-0.5 rounded-xl shrink-0">
                      <button
                        type="button"
                        disabled={safeCashierRosterPage === 0}
                        onClick={() => setCashierRosterSlidePage((prev) => Math.max(0, prev - 1))}
                        className="w-6 h-6 rounded-lg flex items-center justify-center text-slate-500 hover:text-[#001E36] hover:bg-white disabled:opacity-30 disabled:cursor-not-allowed transition-all cursor-pointer"
                        title="Halaman Sebelumnya"
                      >
                        <ChevronLeft className="w-3.5 h-3.5" />
                      </button>
                      <span className="text-[11px] font-extrabold text-[#001E36] px-1 select-none tabular-nums">
                        {safeCashierRosterPage + 1} / {totalCashierRosterPages}
                      </span>
                      <button
                        type="button"
                        disabled={safeCashierRosterPage >= totalCashierRosterPages - 1}
                        onClick={() => setCashierRosterSlidePage((prev) => Math.min(totalCashierRosterPages - 1, prev + 1))}
                        className="w-6 h-6 rounded-lg flex items-center justify-center text-slate-500 hover:text-[#001E36] hover:bg-white disabled:opacity-30 disabled:cursor-not-allowed transition-all cursor-pointer"
                        title="Halaman Berikutnya"
                      >
                        <ChevronRight className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                </div>

                <div className="space-y-3">
                  {visibleRosterCashiers.map((c) => (
                    <div
                      key={c.id}
                      className="p-3 sm:p-3.5 rounded-2xl bg-slate-50 hover:bg-slate-100/70 border border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-3 transition-colors cursor-pointer"
                      onClick={() => {
                        setActiveTab('cashiers');
                        setSelectedCashierForDrawer(c);
                      }}
                    >
                      {/* Left Block / Mobile Top Row: Code + Name & Outlet + Mobile Badge */}
                      <div className="flex items-center justify-between gap-2.5 min-w-0 flex-1">
                        <div className="flex items-center gap-2.5 sm:gap-3 min-w-0 flex-1">
                          {/* Cashier Code Badge: w-11, whitespace-nowrap, never breaks into 2 lines */}
                          <div className="w-11 h-10 rounded-xl bg-white border border-slate-200 text-[#001E36] flex items-center justify-center font-black text-xs shadow-2xs shrink-0 whitespace-nowrap select-none px-1 tracking-tight">
                            {c.code}
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5 min-w-0">
                              <span className="text-xs font-extrabold text-[#001E36] truncate">{c.name}</span>
                              <span className="text-[10px] text-slate-400 font-medium truncate hidden xs:inline sm:inline">• {c.outletName}</span>
                            </div>
                            <div className="text-[11px] text-slate-500 mt-0.5 truncate hidden sm:block">
                              Jadwal: {c.nextSchedule}
                            </div>
                            <div className="text-[10px] text-slate-400 font-medium truncate sm:hidden">
                              {c.outletName}
                            </div>
                          </div>
                        </div>

                        {/* Mobile Status Badge (aligned with top row) */}
                        <div className="sm:hidden shrink-0">
                          {c.todayStatus === 'working' ? (
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-50 text-blue-700 border border-blue-200 flex items-center gap-1 whitespace-nowrap">
                              <span className="w-1.5 h-1.5 rounded-full bg-blue-600 animate-pulse shrink-0"></span>
                              <span>Bertugas</span>
                            </span>
                          ) : c.todayStatus === 'not_started' ? (
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-50 text-amber-700 border border-amber-200 whitespace-nowrap">
                              Belum Mulai
                            </span>
                          ) : c.todayStatus === 'completed' ? (
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-600 border border-slate-200 whitespace-nowrap">
                              Selesai Shift
                            </span>
                          ) : (
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-400 whitespace-nowrap">
                              Tidak Bertugas
                            </span>
                          )}
                        </div>
                      </div>

                      {/* Right Block / Mobile Bottom Row: Schedule + Arrow / Desktop Full Badge */}
                      <div className="flex items-center justify-between sm:justify-end gap-2 sm:gap-2.5 sm:shrink-0 pt-2 sm:pt-0 border-t border-slate-200/60 sm:border-0">
                        {/* Mobile Schedule Line */}
                        <div className="flex items-center gap-1.5 text-[10px] sm:hidden text-slate-500 font-medium min-w-0 flex-1 truncate">
                          <Clock className="w-3 h-3 text-slate-400 shrink-0" />
                          <span className="truncate">Jadwal: {c.nextSchedule}</span>
                        </div>

                        {/* Desktop Status Badge */}
                        <div className="hidden sm:flex items-center gap-2.5 shrink-0">
                          {c.todayStatus === 'working' ? (
                            <span className="px-2.5 py-1 rounded-full text-[11px] font-bold bg-blue-50 text-blue-700 border border-blue-200 flex items-center gap-1.5 whitespace-nowrap">
                              <span className="w-1.5 h-1.5 rounded-full bg-blue-600 animate-pulse"></span>
                              Sedang Bertugas
                            </span>
                          ) : c.todayStatus === 'not_started' ? (
                            <span className="px-2.5 py-1 rounded-full text-[11px] font-bold bg-amber-50 text-amber-700 border border-amber-200 whitespace-nowrap">
                              Belum Mulai (Shift Sore)
                            </span>
                          ) : c.todayStatus === 'completed' ? (
                            <span className="px-2.5 py-1 rounded-full text-[11px] font-bold bg-slate-100 text-slate-600 border border-slate-200 whitespace-nowrap">
                              Selesai Shift
                            </span>
                          ) : (
                            <span className="px-2.5 py-1 rounded-full text-[11px] font-bold bg-slate-100 text-slate-400 whitespace-nowrap">
                              Tidak Bertugas
                            </span>
                          )}
                        </div>

                        <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Footer Widget: Dots Indicator & Tombol Lihat Semua */}
              <div className="mt-4 pt-3.5 border-t border-slate-100 flex items-center justify-between gap-2 flex-wrap sm:flex-nowrap">
                <div className="flex items-center gap-1.5 shrink-0">
                  {Array.from({ length: totalCashierRosterPages }).map((_, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => setCashierRosterSlidePage(idx)}
                      className={`h-1.5 rounded-full transition-all cursor-pointer ${
                        idx === safeCashierRosterPage
                          ? 'w-6 bg-[#00529C]'
                          : 'w-2 bg-slate-200 hover:bg-slate-300'
                      }`}
                      title={`Halaman ${idx + 1}`}
                    />
                  ))}
                  <span className="text-[10px] text-slate-400 font-semibold ml-1 whitespace-nowrap">
                    Hal {safeCashierRosterPage + 1} dari {totalCashierRosterPages}
                  </span>
                </div>

                <button
                  type="button"
                  onClick={() => setActiveTab('cashiers')}
                  className="text-xs font-bold text-[#00529C] hover:text-[#001E36] transition-colors flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0 ml-auto"
                >
                  <span>Lihat Semua Kasir ({cashiers.length})</span>
                  <ChevronRight className="w-3.5 h-3.5 shrink-0" />
                </button>
              </div>
            </div>
          </div>

          {/* Baris 2: Quick Antrean Permintaan & Selisih Kas yang Belum Selesai */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {/* Permintaan Menunggu Persetujuan */}
            <div className="bg-white p-5 rounded-3xl border border-slate-200 shadow-2xs">
              <div className="flex items-center justify-between mb-3 pb-3 border-b border-slate-100">
                <div className="flex items-center gap-2">
                  <UserCheck className="w-4 h-4 text-[#FF6600]" />
                  <h3 className="text-sm font-extrabold text-[#001E36]">
                    Permintaan Menunggu Persetujuan Owner
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveTab('requests')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold text-slate-700 bg-slate-50 hover:bg-slate-100 border border-slate-200/90 transition-all cursor-pointer group shadow-2xs hover:border-slate-300"
                >
                  <span>Lihat Semua</span>
                  <span className="text-[10.5px] font-extrabold px-1.5 py-0.2 rounded-full bg-orange-100 text-[#D04D00] tabular-nums">
                    {kpiData.pendingRequests}
                  </span>
                  <ChevronRight className="w-3.5 h-3.5 text-slate-400 group-hover:text-slate-700 group-hover:translate-x-0.5 transition-transform" />
                </button>
              </div>

              {requests.filter((r) => r.status === 'menunggu').length === 0 ? (
                <div className="py-8 text-center text-xs text-slate-400">
                  Tidak ada permintaan kasir yang menunggu
                </div>
              ) : (
                <div className="space-y-3">
                  {requests
                    .filter((r) => r.status === 'menunggu')
                    .map((req) => (
                      <div
                        key={req.id}
                        className="p-3.5 rounded-2xl bg-orange-50/50 border border-orange-200/60 flex flex-col justify-between"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <span className="text-[10px] font-extrabold uppercase px-2 py-0.5 rounded-md bg-orange-100 text-[#D04D00]">
                              {req.requestType === 'pergantian_shift' ? 'Pergantian Shift' : 'Izin'}
                            </span>
                            <h4 className="text-xs font-extrabold text-[#001E36] mt-1.5">
                              {req.cashierName} — {req.targetShift}
                            </h4>
                            <p className="text-xs text-slate-600 mt-0.5 line-clamp-2">
                              {req.reason}
                            </p>
                          </div>
                          <span className="text-[10px] text-slate-400 font-mono shrink-0">
                            {req.submittedAt}
                          </span>
                        </div>

                        <div className="mt-3 pt-2.5 border-t border-orange-200/50 flex items-center justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => handleRejectRequest(req.id)}
                            className="px-2.5 py-1 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100 text-xs font-bold transition-colors cursor-pointer"
                          >
                            Tolak
                          </button>
                          <button
                            type="button"
                            onClick={() => handleApproveRequest(req.id)}
                            className="px-3 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition-colors cursor-pointer"
                          >
                            Setujui
                          </button>
                        </div>
                      </div>
                    ))}
                </div>
              )}
            </div>

            {/* Selisih & Penutupan Tertunda */}
            <div className="bg-white p-5 rounded-3xl border border-slate-200 shadow-2xs">
              <div className="flex items-center justify-between mb-3 pb-3 border-b border-slate-100">
                <div className="flex items-center gap-2">
                  <ShieldAlert className="w-4 h-4 text-rose-600" />
                  <h3 className="text-sm font-extrabold text-[#001E36]">
                    Kasus Shift & Selisih Belum Direkonsiliasi
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveTab('closing')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold text-slate-700 bg-slate-50 hover:bg-slate-100 border border-slate-200/90 transition-all cursor-pointer group shadow-2xs hover:border-slate-300"
                >
                  <span>Buka Pengawasan</span>
                  <span className="text-[10.5px] font-extrabold px-1.5 py-0.2 rounded-full bg-rose-100 text-rose-700 tabular-nums">
                    {kpiData.pendingReviewCases}
                  </span>
                  <ChevronRight className="w-3.5 h-3.5 text-slate-400 group-hover:text-slate-700 group-hover:translate-x-0.5 transition-transform" />
                </button>
              </div>

              <div className="space-y-3">
                {shiftRecords
                  .filter((s) => s.status === 'unclosed' || s.status === 'discrepancy')
                  .map((shift) => (
                    <div
                      key={shift.id}
                      className={`p-3.5 rounded-2xl border flex items-center justify-between ${
                        shift.status === 'unclosed'
                          ? 'bg-amber-50/60 border-amber-200'
                          : 'bg-rose-50/60 border-rose-200'
                      }`}
                    >
                      <div>
                        <div className="flex items-center gap-2">
                          <span
                            className={`text-[10px] font-extrabold px-2 py-0.5 rounded-md ${
                              shift.status === 'unclosed'
                                ? 'bg-amber-100 text-amber-800'
                                : 'bg-rose-100 text-rose-800'
                            }`}
                          >
                            {shift.status === 'unclosed' ? 'Shift Belum Ditutup' : 'Selisih Kas'}
                          </span>
                          <span className="text-xs text-slate-500 font-medium">
                            {shift.cashierName} • {shift.outletName}
                          </span>
                        </div>
                        <div className="text-xs font-bold text-[#001E36] mt-1">
                          {shift.status === 'unclosed' ? (
                            'Kasir belum input fisik'
                          ) : (
                            <span className="text-rose-600 font-mono">
                              Selisih: {formatIDR(shift.discrepancyAmount || 0)}
                            </span>
                          )}
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => setSelectedAuditForAction(shift)}
                        className="px-3 py-1.5 rounded-xl bg-white border border-slate-200 text-[#001E36] hover:bg-slate-50 text-xs font-bold transition-all shadow-2xs cursor-pointer shrink-0"
                      >
                        Tindak Lanjut
                      </button>
                    </div>
                  ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: DATA KASIR (INLINE SPLIT-VIEW) */}
      {activeTab === 'cashiers' && (
        <div className="bg-white rounded-3xl border border-slate-200 shadow-2xs overflow-hidden animate-in fade-in duration-200">
          {selectedCashierForDrawer ? (
            /* ==============================================================
               FULL-SECTION DETAIL KASIR (MENGGANTIKAN TABEL DAFTAR KASIR)
               ============================================================== */
            <div className="w-full flex flex-col bg-white animate-in fade-in duration-200">
              {/* Header Navigasi Detail Kasir */}
              <div className="p-4 sm:p-5 border-b border-slate-200/90 bg-white">
                {/* Baris Tombol di Tepi: Kiri (Kembali) & Kanan (Aksi), TIDAK di tengah */}
                <div className="flex items-center justify-between gap-2.5 pb-3.5 sm:pb-4 border-b border-slate-100">
                  <button
                    type="button"
                    onClick={() => setSelectedCashierForDrawer(null)}
                    className="inline-flex items-center gap-2 px-3 sm:px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-[#001E36] font-bold text-xs transition-all cursor-pointer shadow-2xs active:scale-98 shrink-0"
                    title="Kembali ke Daftar Kasir"
                  >
                    <ArrowLeft className="w-4 h-4 text-[#00529C]" />
                    <span className="hidden sm:inline">Kembali ke Daftar Kasir</span>
                    <span className="sm:hidden">Kembali</span>
                  </button>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => setIsResetPasswordModalOpen(selectedCashierForDrawer)}
                      className="px-3 sm:px-3.5 py-2 rounded-xl bg-amber-50 hover:bg-amber-100 border border-amber-200 text-amber-800 text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer shadow-2xs active:scale-98 shrink-0"
                      title="Reset PIN Kasir ini"
                    >
                      <Lock className="w-3.5 h-3.5 text-amber-600" />
                      <span className="hidden sm:inline">Reset PIN Kasir</span>
                      <span className="sm:hidden">Reset PIN</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setSelectedCashierForDrawer(null)}
                      className="w-9 h-9 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 border border-slate-200 flex items-center justify-center transition-colors cursor-pointer shrink-0 aspect-square"
                      title="Tutup & Kembali ke Daftar"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {/* Bagian Teks & Identitas di Tengah (Centered) */}
                <div className="pt-3.5 sm:pt-4 flex flex-col items-center justify-center text-center">
                  <div className="w-10 h-10 sm:w-11 sm:h-11 rounded-2xl bg-blue-50 text-[#00529C] border border-blue-200/80 flex items-center justify-center font-bold shadow-2xs mb-2 shrink-0 aspect-square">
                    <Users className="w-5 h-5 sm:w-5.5 sm:h-5.5" />
                  </div>

                  <div className="flex items-center justify-center gap-2 flex-wrap">
                    <h3 className="text-sm sm:text-base md:text-lg font-extrabold text-[#001E36]">
                      Detail Kasir: {selectedCashierForDrawer.name}
                    </h3>
                    <span className="font-mono text-xs font-bold text-[#00529C] bg-blue-50 border border-blue-200 px-2.5 py-0.5 rounded-md whitespace-nowrap shrink-0">
                      {selectedCashierForDrawer.code}
                    </span>
                    {selectedCashierForDrawer.accountStatus === 'active' ? (
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 whitespace-nowrap shrink-0">
                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"></span>
                        Akun Aktif
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-500 border border-slate-200 whitespace-nowrap shrink-0">
                        Nonaktif
                      </span>
                    )}
                  </div>

                  <p className="text-[11px] sm:text-xs text-slate-400 mt-1.5 max-w-lg mx-auto leading-relaxed">
                    Informasi lengkap identitas profil, shift kerja, keamanan PIN & metrik performa kasir
                  </p>
                </div>
              </div>

              {/* Full Width Body Grid */}
              <div className="p-4 sm:p-6 space-y-5 bg-slate-50/60">
                {/* BARIS 1: IDENTITAS & PROFIL (KIRI) + KEAMANAN & RESET PIN KASIR (KANAN) */}
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
                  {/* Card 1: Informasi Identitas & Profil Kasir */}
                  <div className="lg:col-span-7 bg-white rounded-2xl p-4 sm:p-5 border border-slate-200/90 shadow-2xs space-y-4 flex flex-col justify-between">
                    <div>
                      <div className="flex items-center justify-between pb-3 border-b border-slate-100 gap-2 flex-wrap">
                        <div className="flex items-center gap-2">
                          <span className="w-2 h-2 rounded-full bg-[#00529C] shrink-0" />
                          <h4 className="text-xs font-black uppercase tracking-wider text-[#001E36]">
                            1. Informasi Identitas & Profil Kasir
                          </h4>
                        </div>
                        <span className="text-[10px] text-slate-400 font-medium whitespace-nowrap shrink-0">Data Akun Sistem</span>
                      </div>

                      {/* Foto Kasir & Nama Lengkap */}
                      <div className="flex items-center gap-3.5 sm:gap-4 pt-3">
                        <div className="relative shrink-0 aspect-square">
                          {selectedCashierForDrawer.avatarUrl ? (
                            <img
                              src={selectedCashierForDrawer.avatarUrl}
                              alt={selectedCashierForDrawer.name}
                              className="w-16 h-16 sm:w-20 sm:h-20 rounded-2xl object-cover ring-2 ring-[#00529C]/10 border border-slate-200 shadow-sm shrink-0 aspect-square"
                            />
                          ) : (
                            <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-2xl bg-gradient-to-br from-[#001E36] to-[#00529C] text-white flex items-center justify-center font-black text-2xl shadow-sm shrink-0 aspect-square">
                              {selectedCashierForDrawer.code}
                            </div>
                          )}
                          <span
                            className={`absolute -bottom-1 -right-1 w-4 h-4 sm:w-4.5 sm:h-4.5 rounded-full border-2 border-white shrink-0 aspect-square ${
                              selectedCashierForDrawer.accountStatus === 'active' ? 'bg-emerald-500' : 'bg-slate-400'
                            }`}
                          />
                        </div>

                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2 flex-wrap">
                            <h5 className="text-base sm:text-lg font-black text-[#001E36] truncate">
                              {selectedCashierForDrawer.name}
                            </h5>
                            {selectedCashierForDrawer.nickname && (
                              <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-600 font-bold text-xs border border-slate-200 whitespace-nowrap shrink-0">
                                Panggilan: {selectedCashierForDrawer.nickname}
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-2 mt-1.5 flex-wrap">
                            <span className="text-xs font-bold text-[#00529C] bg-blue-50 px-2.5 py-0.5 rounded-md border border-blue-200 whitespace-nowrap shrink-0">
                              {selectedCashierForDrawer.role}
                            </span>
                            <span className="text-xs text-slate-400 whitespace-nowrap shrink-0">
                              Bergabung: {selectedCashierForDrawer.joinDate}
                            </span>
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* Grid Detail Identitas 4 Kolom */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 text-xs">
                      {/* ID Akun & Kode Kasir */}
                      <div className="p-3 bg-slate-50/90 rounded-xl border border-slate-100">
                        <span className="text-[10px] text-slate-400 font-medium block whitespace-nowrap">
                          ID Akun / Kode Kasir
                        </span>
                        <div className="flex items-center gap-1.5 mt-0.5">
                          <span className="font-mono font-bold text-[#001E36] bg-white px-2 py-0.5 rounded border border-slate-200 text-xs whitespace-nowrap shrink-0">
                            {selectedCashierForDrawer.id}
                          </span>
                          <span className="text-slate-400 text-xs">•</span>
                          <span className="font-mono font-bold text-[#00529C] whitespace-nowrap shrink-0">
                            {selectedCashierForDrawer.code}
                          </span>
                        </div>
                        <span className="text-[9px] text-slate-400 mt-1 block whitespace-nowrap">Audit & cetak receipt POS</span>
                      </div>

                      {/* Penempatan Gerai */}
                      <div className="p-3 bg-slate-50/90 rounded-xl border border-slate-100">
                        <span className="text-[10px] text-slate-400 font-medium block whitespace-nowrap">
                          Penempatan Gerai (Branch Location)
                        </span>
                        <div className="flex items-center gap-1.5 mt-0.5 min-w-0">
                          <Building2 className="w-3.5 h-3.5 text-[#00529C] shrink-0" />
                          <span className="font-bold text-[#001E36] truncate text-xs">
                            {selectedCashierForDrawer.outletName}
                          </span>
                        </div>
                        <span className="text-[9px] text-emerald-600 font-medium mt-1 block whitespace-nowrap">Lokasi Tugas Utama</span>
                      </div>

                      {/* Nomor Kontak */}
                      <div className="p-3 bg-slate-50/90 rounded-xl border border-slate-100">
                        <span className="text-[10px] text-slate-400 font-medium block whitespace-nowrap">
                          Nomor Kontak / Telepon
                        </span>
                        <div className="flex items-center justify-between gap-1 mt-0.5">
                          <span className="font-bold text-[#001E36] font-mono text-xs whitespace-nowrap">
                            {selectedCashierForDrawer.phone}
                          </span>
                          <a
                            href={`https://wa.me/${selectedCashierForDrawer.phone.replace(/[^0-9]/g, '')}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-[10px] text-emerald-700 bg-emerald-50 hover:bg-emerald-100 font-bold px-2 py-0.5 rounded border border-emerald-200 transition-colors whitespace-nowrap shrink-0"
                          >
                            WhatsApp
                          </a>
                        </div>
                        <span className="text-[9px] text-slate-400 mt-1 block whitespace-nowrap">Komunikasi darurat / operasional</span>
                      </div>

                      {/* Status Akun & Email */}
                      <div className="p-3 bg-slate-50/90 rounded-xl border border-slate-100">
                        <span className="text-[10px] text-slate-400 font-medium block whitespace-nowrap">
                          Status Akun & Kredensial
                        </span>
                        <div className="flex items-center gap-1.5 mt-0.5">
                          <ShieldCheck className="w-3.5 h-3.5 text-[#00529C] shrink-0" />
                          <span className="font-bold text-[#001E36] text-xs whitespace-nowrap">
                            {selectedCashierForDrawer.accountStatus === 'active' ? 'Aktif Beroperasi' : 'Nonaktif / Dibatasi'}
                          </span>
                        </div>
                        <span className="text-[9px] text-slate-400 mt-1 block truncate">
                          Email: {selectedCashierForDrawer.email}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Card Khusus: Keamanan PIN Kasir & Akses Mesin POS */}
                  <div className="lg:col-span-5 bg-white rounded-2xl p-4 sm:p-5 border border-slate-200/90 shadow-2xs flex flex-col justify-between space-y-4">
                    <div>
                      <div className="flex items-center justify-between pb-3 border-b border-slate-100 gap-2 flex-wrap">
                        <div className="flex items-center gap-2">
                          <span className="w-2 h-2 rounded-full bg-amber-500 shrink-0" />
                          <h4 className="text-xs font-black uppercase tracking-wider text-[#001E36]">
                            Keamanan & Akses PIN Kasir
                          </h4>
                        </div>
                        <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-amber-50 text-amber-700 border border-amber-200 whitespace-nowrap shrink-0">
                          Otentikasi POS
                        </span>
                      </div>

                      <div className="pt-3 space-y-3">
                        <div className="p-4 bg-gradient-to-br from-amber-50/80 via-orange-50/20 to-slate-50 rounded-xl border border-amber-200/80 space-y-3">
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2.5 min-w-0">
                              <div className="w-9 h-9 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center font-bold border border-amber-300/60 shadow-2xs shrink-0 aspect-square">
                                <Lock className="w-4.5 h-4.5 shrink-0" />
                              </div>
                              <div className="min-w-0">
                                <span className="text-xs font-black text-[#001E36] block whitespace-nowrap">PIN Operasional Kasir</span>
                                <span className="text-[10px] text-slate-500 whitespace-nowrap">6 Digit Rahasia Kasir</span>
                              </div>
                            </div>
                            <span className="px-2.5 py-1 rounded-md text-xs font-mono font-black bg-white border border-amber-200 text-slate-700 tracking-widest shadow-2xs whitespace-nowrap shrink-0">
                              ••••••
                            </span>
                          </div>

                          <p className="text-[11px] text-slate-600 leading-relaxed">
                            PIN kasir digunakan sebagai kunci otentikasi login pada mesin EDC / aplikasi POS BRILink serta otorisasi pembukaan laci kas fisik setiap awal dan akhir shift.
                          </p>

                          <div className="pt-1 border-t border-amber-200/60 flex items-center justify-between text-[10px] text-slate-500 gap-2 flex-wrap">
                            <span className="whitespace-nowrap">Status PIN: <strong className="text-emerald-700">Aktif & Terenkripsi</strong></span>
                            <span className="whitespace-nowrap">Kekuatan: <strong className="text-[#00529C]">Standar POS BRI</strong></span>
                          </div>
                        </div>

                        <div className="p-3 bg-slate-50 rounded-xl border border-slate-100 text-[11px] text-slate-500 space-y-1">
                          <div className="font-bold text-[#001E36] flex items-center gap-1.5">
                            <Info className="w-3.5 h-3.5 text-[#00529C] shrink-0" />
                            <span>Prosedur Reset PIN Kasir</span>
                          </div>
                          <p className="text-[10px] text-slate-500 leading-snug">
                            Jika kasir lupa PIN atau akun terkunci, Anda dapat me-reset PIN sementara ke <code className="bg-white px-1 py-0.5 rounded font-mono font-bold text-[#FF6600] border border-slate-200">123456</code>. Kasir akan diminta membuat PIN baru saat login berikutnya.
                          </p>
                        </div>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => setIsResetPasswordModalOpen(selectedCashierForDrawer)}
                      className="w-full py-2.5 px-4 rounded-xl bg-amber-500 hover:bg-amber-600 active:scale-98 text-white font-extrabold text-xs transition-all cursor-pointer flex items-center justify-center gap-2 shadow-sm hover:shadow-md shrink-0"
                    >
                      <RotateCcw className="w-4 h-4 shrink-0" />
                      <span>Reset PIN Kasir Sekarang</span>
                    </button>
                  </div>
                </div>

                {/* BARIS 2: JADWAL & KEHADIRAN (KIRI) + PERFORMA FINANSIAL KPI (KANAN) */}
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-stretch">
                  {/* Card 2: Jadwal & Status Kehadiran (Shift Management) */}
                  <div className="bg-white rounded-2xl p-4 sm:p-5 border border-slate-200/90 shadow-2xs space-y-3.5 flex flex-col justify-between">
                    <div>
                      <div className="flex items-center justify-between pb-3 border-b border-slate-100 gap-2 flex-wrap">
                        <div className="flex items-center gap-2">
                          <span className="w-2 h-2 rounded-full bg-[#FF6600] shrink-0" />
                          <h4 className="text-xs font-black uppercase tracking-wider text-[#001E36]">
                            2. Jadwal & Status Kehadiran
                          </h4>
                        </div>
                        <span className="text-[10px] text-slate-400 font-medium whitespace-nowrap shrink-0">Shift Management</span>
                      </div>

                      <div className="space-y-3 pt-2">
                        {/* Status Hari Ini */}
                        <div className="p-3.5 bg-slate-50 rounded-xl border border-slate-100 flex items-center justify-between">
                          <div className="flex items-center gap-3 min-w-0">
                            <div className="w-9 h-9 rounded-xl bg-blue-50 text-[#00529C] flex items-center justify-center font-bold shrink-0 aspect-square border border-blue-200/60">
                              <Clock className="w-4.5 h-4.5 shrink-0" />
                            </div>
                            <div className="min-w-0">
                              <span className="text-[10px] text-slate-400 font-medium block whitespace-nowrap">Status Kehadiran Hari Ini (Real-time)</span>
                              <div className="font-extrabold text-xs sm:text-sm text-[#001E36] mt-0.5">
                                {selectedCashierForDrawer.todayStatus === 'working' ? (
                                  <span className="text-blue-700 flex items-center gap-1.5 whitespace-nowrap">
                                    <span className="w-2 h-2 rounded-full bg-blue-600 animate-pulse shrink-0" />
                                    Sedang Bertugas ({selectedCashierForDrawer.lastShift.duration || 'Aktif'})
                                  </span>
                                ) : selectedCashierForDrawer.todayStatus === 'not_started' ? (
                                  <span className="text-amber-700 whitespace-nowrap">Belum Bertugas (Shift Mendatang)</span>
                                ) : selectedCashierForDrawer.todayStatus === 'completed' ? (
                                  <span className="text-emerald-700 whitespace-nowrap">Selesai Bertugas (Shift Ditutup)</span>
                                ) : (
                                  <span className="text-slate-500 whitespace-nowrap">Tidak Bertugas Hari Ini (Off)</span>
                                )}
                              </div>
                            </div>
                          </div>
                        </div>

                        {/* Jadwal Kerja Berikutnya */}
                        <div className="p-3.5 bg-slate-50 rounded-xl border border-slate-100 flex items-center justify-between">
                          <div className="flex items-center gap-3 min-w-0">
                            <div className="w-9 h-9 rounded-xl bg-orange-50 text-[#FF6600] flex items-center justify-center font-bold shrink-0 aspect-square border border-orange-200/60">
                              <CalendarIcon className="w-4.5 h-4.5 shrink-0" />
                            </div>
                            <div className="min-w-0">
                              <span className="text-[10px] text-slate-400 font-medium block whitespace-nowrap">Jadwal Kerja Berikutnya</span>
                              <span className="font-extrabold text-xs sm:text-sm text-[#001E36] mt-0.5 block whitespace-nowrap">
                                {selectedCashierForDrawer.nextSchedule}
                              </span>
                            </div>
                          </div>
                        </div>

                        {/* Riwayat Shift Terakhir */}
                        <div className="p-3.5 bg-slate-50 rounded-xl border border-slate-100 space-y-2.5">
                          <div className="flex items-center justify-between gap-2 flex-wrap">
                            <div className="flex items-center gap-2">
                              <History className="w-4 h-4 text-slate-500 shrink-0" />
                              <span className="text-xs font-extrabold text-[#001E36]">Riwayat Shift Terakhir</span>
                            </div>
                            {selectedCashierForDrawer.lastShift.isUnclosed ? (
                              <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-rose-50 text-rose-700 border border-rose-200 flex items-center gap-1 whitespace-nowrap shrink-0">
                                <AlertCircle className="w-3 h-3 shrink-0" />
                                Belum Ditutup (+14 jam)
                              </span>
                            ) : (
                              <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 flex items-center gap-1 whitespace-nowrap shrink-0">
                                <Check className="w-3 h-3 shrink-0" />
                                Tutup Shift Sesuai
                              </span>
                            )}
                          </div>

                          <div className="grid grid-cols-2 gap-3 text-xs pt-1">
                            <div>
                              <span className="text-[10px] text-slate-400 block whitespace-nowrap">Waktu & Sesi</span>
                              <span className="font-bold text-slate-800 text-xs whitespace-nowrap">
                                {selectedCashierForDrawer.lastShift.date}
                              </span>
                              <span className="text-[11px] text-slate-500 block truncate">
                                {selectedCashierForDrawer.lastShift.shiftName}
                              </span>
                            </div>
                            <div>
                              <span className="text-[10px] text-slate-400 block whitespace-nowrap">Durasi Kerja</span>
                              <span className="font-bold text-[#00529C] text-xs font-mono whitespace-nowrap">
                                {selectedCashierForDrawer.lastShift.duration || selectedCashierForDrawer.lastShift.startTime}
                              </span>
                            </div>
                          </div>

                          {selectedCashierForDrawer.lastShift.notes && (
                            <div className="mt-1 p-2.5 rounded-lg bg-white border border-slate-200 text-xs text-slate-600">
                              <span className="font-bold text-slate-800">Catatan Shift: </span>
                              {selectedCashierForDrawer.lastShift.notes}
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Card 3: Performa & Metrik Finansial Transaksi */}
                  <div className="bg-white rounded-2xl p-4 sm:p-5 border border-slate-200/90 shadow-2xs space-y-3.5 flex flex-col justify-between">
                    <div>
                      <div className="flex items-center justify-between pb-3 border-b border-slate-100 gap-2 flex-wrap">
                        <div className="flex items-center gap-2">
                          <span className="w-2 h-2 rounded-full bg-emerald-500 shrink-0" />
                          <h4 className="text-xs font-black uppercase tracking-wider text-[#001E36]">
                            3. Performa & Metrik Finansial
                          </h4>
                        </div>
                        <span className="text-[10px] text-emerald-600 font-bold bg-emerald-50 px-2 py-0.5 rounded-md border border-emerald-200 whitespace-nowrap shrink-0">
                          KPI & Omset
                        </span>
                      </div>

                      <div className="space-y-3 pt-2">
                        {/* Persentase KPI Kasir Card */}
                        <div className="p-4 bg-gradient-to-br from-slate-50 to-blue-50/40 rounded-xl border border-blue-100 space-y-2.5">
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2">
                              <Award className="w-4.5 h-4.5 text-[#FF6600] shrink-0" />
                              <span className="text-xs font-extrabold text-[#001E36] whitespace-nowrap">Persentase KPI Kasir</span>
                            </div>
                            <div className="flex items-center gap-2 shrink-0">
                              <span className="text-xl font-black text-[#00529C] font-mono">
                                {selectedCashierForDrawer.kpiPercentage || 96.5}%
                              </span>
                              <span className="text-[10px] font-bold text-emerald-700 bg-emerald-100/70 px-2 py-0.5 rounded whitespace-nowrap shrink-0">
                                {(selectedCashierForDrawer.kpiPercentage || 96.5) >= 95 ? 'Sangat Baik' : 'Cukup Baik'}
                              </span>
                            </div>
                          </div>

                          {/* Progress Bar */}
                          <div className="w-full bg-slate-200 rounded-full h-3 overflow-hidden">
                            <div
                              className="bg-gradient-to-r from-[#00529C] to-emerald-500 h-3 rounded-full transition-all duration-500"
                              style={{ width: `${selectedCashierForDrawer.kpiPercentage || 96.5}%` }}
                            />
                          </div>

                          <div className="grid grid-cols-3 gap-1.5 text-[10px] sm:text-[11px] text-slate-500 pt-1 text-center sm:text-left">
                            <span className="whitespace-nowrap">Akurasi Kas: <strong className="text-slate-800 font-mono">99.1%</strong></span>
                            <span className="whitespace-nowrap">Disiplin: <strong className="text-slate-800 font-mono">97.4%</strong></span>
                            <span className="whitespace-nowrap">SOP POS: <strong className="text-slate-800 font-mono">98.0%</strong></span>
                          </div>
                        </div>

                        {/* Total Transaksi dan Nominal Total Transaksi Kasir */}
                        <div className="grid grid-cols-2 gap-3">
                          <div className="p-3.5 sm:p-4 bg-slate-50 rounded-xl border border-slate-100">
                            <span className="text-[10px] text-slate-400 font-medium block whitespace-nowrap">
                              Total Transaksi Kasir
                            </span>
                            <div className="text-base sm:text-lg font-black text-[#001E36] mt-1 font-mono whitespace-nowrap">
                              {formatNumber(selectedCashierForDrawer.totalTxCount || 1200)} Tx
                            </div>
                            <span className="text-[10px] text-slate-400 mt-1 block whitespace-nowrap">Akumulasi transaksi valid</span>
                          </div>

                          <div className="p-3.5 sm:p-4 bg-slate-50 rounded-xl border border-slate-100">
                            <span className="text-[10px] text-slate-400 font-medium block whitespace-nowrap">
                              Nominal Total Transaksi
                            </span>
                            <div className="text-xs sm:text-sm font-black text-[#00529C] mt-1 font-mono whitespace-nowrap overflow-x-auto no-scrollbar">
                              {formatIDR(selectedCashierForDrawer.totalTxAmount || 450000000)}
                            </div>
                            <span className="text-[10px] text-slate-400 mt-1 block whitespace-nowrap">Volume transaksi kasir</span>
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* Panel Footer Actions */}
              <div className="p-4 sm:p-5 border-t border-slate-200/90 bg-white flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={() => setSelectedCashierForDrawer(null)}
                  className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-[#001E36] font-bold text-xs transition-colors cursor-pointer shadow-2xs active:scale-98"
                >
                  <ArrowLeft className="w-4 h-4 text-[#00529C]" />
                  <span>Kembali ke Daftar Kasir</span>
                </button>

                <div className="flex items-center justify-end gap-2.5">
                  <button
                    type="button"
                    onClick={() => setIsResetPasswordModalOpen(selectedCashierForDrawer)}
                    className="flex-1 sm:flex-initial justify-center px-4 py-2.5 rounded-xl bg-amber-50 hover:bg-amber-100 border border-amber-200 text-amber-800 font-bold text-xs transition-colors cursor-pointer flex items-center gap-2 shadow-2xs active:scale-98"
                  >
                    <Lock className="w-3.5 h-3.5 text-amber-600" />
                    <span>Reset PIN Kasir</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setSelectedCashierForDrawer(null)}
                    className="px-5 py-2.5 rounded-xl bg-[#001E36] hover:bg-[#002B4D] text-white font-bold text-xs transition-colors cursor-pointer shadow-2xs active:scale-98"
                  >
                    Tutup Detail
                  </button>
                </div>
              </div>
            </div>
          ) : (
            /* ==============================================================
               DAFTAR KASIR TABLE VIEW (KETIKA TIDAK MEMILIH DETAIL KASIR)
               ============================================================== */
            <>
              {/* Header Filter & Search */}
              <div className="p-4 sm:p-5 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white">
                <div className="relative flex-1 max-w-md">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={cashierSearch}
                    onChange={(e) => setCashierSearch(e.target.value)}
                    placeholder="Cari kasir, ID akun, telepon..."
                    className="w-full pl-9 pr-4 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-[#001E36] placeholder:text-slate-400 focus:outline-none focus:ring-1 focus:ring-[#00529C] focus:bg-white transition-all"
                  />
                </div>

                <div className="flex items-center gap-3">
                  <div className="flex items-center gap-2">
                    <span className="text-xs text-slate-400 font-medium hidden sm:inline">Status:</span>
                    <div className="flex items-center bg-slate-100 p-0.5 rounded-xl text-xs font-bold">
                      {[
                        { id: 'all', label: 'Semua' },
                        { id: 'active', label: 'Aktif' },
                        { id: 'inactive', label: 'Nonaktif' },
                      ].map((s) => (
                        <button
                          key={s.id}
                          type="button"
                          onClick={() => setStatusFilter(s.id as any)}
                          className={`px-3 py-1.5 rounded-lg transition-all cursor-pointer ${
                            statusFilter === s.id
                              ? 'bg-white text-[#001E36] shadow-2xs'
                              : 'text-slate-500 hover:text-slate-800'
                          }`}
                        >
                          {s.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              </div>

              {/* Tabel Kasir */}
              <div className="min-w-0 overflow-x-auto w-full min-h-[560px]">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50/80 text-slate-400 font-bold uppercase tracking-wider text-[10px] border-b border-slate-100 sticky top-0 z-10 backdrop-blur-xs">
                    <tr>
                      <th className="px-5 py-3">Kasir</th>
                      <th className="px-4 py-3 whitespace-nowrap">Status Akun</th>
                      <th className="px-4 py-3 whitespace-nowrap">Jadwal Berikutnya</th>
                      <th className="px-4 py-3 whitespace-nowrap">Status Hari Ini</th>
                      <th className="px-4 py-3 whitespace-nowrap">Shift Terakhir</th>
                      <th className="px-5 py-3 whitespace-nowrap">Ringkasan Operasional</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredCashiers.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="px-5 py-12 text-center text-slate-400">
                          Tidak ada akun kasir yang cocok dengan filter
                        </td>
                      </tr>
                    ) : (
                      filteredCashiers.map((c) => {
                        return (
                          <tr
                            key={c.id}
                            className="transition-colors group cursor-pointer border-l-4 border-l-transparent hover:bg-blue-50/50 hover:border-l-[#00529C]"
                            onClick={() => setSelectedCashierForDrawer(c)}
                            title="Klik baris kasir untuk melihat detail lengkap"
                          >
                            {/* Kasir */}
                            <td className="px-5 py-3.5">
                              <div className="flex items-center gap-3">
                                {c.avatarUrl ? (
                                  <img
                                    src={c.avatarUrl}
                                    alt={c.name}
                                    className="w-9 h-9 rounded-xl object-cover shrink-0 border border-slate-200 shadow-2xs"
                                  />
                                ) : (
                                  <div className="w-10 h-9 rounded-xl bg-slate-100 text-[#001E36] font-black text-xs flex items-center justify-center shrink-0 border border-slate-200 whitespace-nowrap select-none px-1 tracking-tight">
                                    {c.code}
                                  </div>
                                )}
                                <div className="min-w-0">
                                  <div className="font-extrabold text-[#001E36] flex items-center gap-1.5 flex-wrap">
                                    <span className="truncate">{c.name}</span>
                                    {c.nickname && (
                                      <span className="text-[10px] text-slate-400 font-semibold shrink-0">
                                        ({c.nickname})
                                      </span>
                                    )}
                                  </div>
                                  <div className="text-[11px] text-slate-400 font-mono mt-0.5 truncate">
                                    {c.id} • {c.outletName}
                                  </div>
                                </div>
                              </div>
                            </td>

                            {/* Status Akun */}
                            <td className="px-4 py-3.5 whitespace-nowrap">
                              {c.accountStatus === 'active' ? (
                                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500"></span>
                                  Aktif
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-slate-100 text-slate-500 border border-slate-200">
                                  Nonaktif
                                </span>
                              )}
                            </td>

                            {/* Jadwal Berikutnya */}
                            <td className="px-4 py-3.5 font-medium text-slate-700 whitespace-nowrap">
                              {c.nextSchedule}
                            </td>

                            {/* Status Hari Ini */}
                            <td className="px-4 py-3.5 whitespace-nowrap">
                              {c.todayStatus === 'working' ? (
                                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-blue-50 text-blue-700 border border-blue-200">
                                  <span className="w-1.5 h-1.5 rounded-full bg-blue-500 animate-pulse"></span>
                                  Sedang Bertugas
                                </span>
                              ) : c.todayStatus === 'not_started' ? (
                                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-slate-100 text-slate-600">
                                  Belum Bertugas
                                </span>
                              ) : c.todayStatus === 'completed' ? (
                                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                                  Selesai
                                </span>
                              ) : (
                                <span className="text-slate-400 font-medium text-[11px]">
                                  Tidak Bertugas
                                </span>
                              )}
                            </td>

                            {/* Shift Terakhir */}
                            <td className="px-4 py-3.5 whitespace-nowrap">
                              <div className="text-slate-800 font-medium">
                                {c.lastShift.date} ({c.lastShift.shiftName})
                              </div>
                              <div className="text-[11px] text-slate-400 mt-0.5">
                                {c.lastShift.duration || c.lastShift.startTime}
                              </div>
                            </td>

                            {/* Ringkasan Operasional */}
                            <td className="px-5 py-3.5 whitespace-nowrap">
                              <div className="flex items-center justify-between gap-3">
                                <div>
                                  {c.operationalIssueCount > 0 ? (
                                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-bold bg-rose-50 text-rose-700 border border-rose-200">
                                      <AlertCircle className="w-3 h-3" />
                                      {c.operationalIssueCount} Kendala Shift
                                    </span>
                                  ) : (
                                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-600">
                                      <Check className="w-3 h-3" />
                                      Bersih & Sesuai
                                    </span>
                                  )}
                                </div>
                                <div className="flex items-center gap-1.5 text-[11px] font-bold text-slate-400 group-hover:text-[#00529C] transition-colors">
                                  <span className="hidden sm:inline text-[11px] text-[#00529C] opacity-0 group-hover:opacity-100 transition-opacity">
                                    Lihat Detail
                                  </span>
                                  <ChevronRight className="w-4 h-4 group-hover:translate-x-0.5 transition-transform" />
                                </div>
                              </div>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      )}

      {/* TAB 3: JADWAL DAN SHIFT */}
      {activeTab === 'schedule' && (
        <div className="bg-white rounded-3xl border border-slate-200 shadow-2xs overflow-hidden animate-in fade-in duration-200">
          {/* Sub-Nav Switcher: Jadwal Mingguan vs Pemantauan Shift */}
          <div className="p-4 sm:p-5 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-slate-50/50">
            <div className="flex items-center bg-slate-200/70 p-1 rounded-2xl">
              <button
                type="button"
                onClick={() => setScheduleViewMode('weekly')}
                className={`px-4 py-2 rounded-xl text-xs font-extrabold transition-all cursor-pointer ${
                  scheduleViewMode === 'weekly'
                    ? 'bg-white text-[#001E36] shadow-xs'
                    : 'text-slate-600 hover:text-[#001E36]'
                }`}
              >
                A. Jadwal Mingguan
              </button>
              <button
                type="button"
                onClick={() => setScheduleViewMode('monitoring')}
                className={`px-4 py-2 rounded-xl text-xs font-extrabold transition-all cursor-pointer ${
                  scheduleViewMode === 'monitoring'
                    ? 'bg-white text-[#001E36] shadow-xs'
                    : 'text-slate-600 hover:text-[#001E36]'
                }`}
              >
                B. Pemantauan Shift
              </button>
            </div>

            {scheduleViewMode === 'weekly' ? (
              <div className="flex items-center gap-2">
                <span className="px-3 py-1 bg-blue-50 text-[#00529C] font-extrabold text-xs rounded-xl border border-blue-200/60 flex items-center gap-1.5">
                  <CalendarIcon className="w-3.5 h-3.5" />
                  Kalender Roster Terpadu
                </span>
              </div>
            ) : (
              <div className="flex items-center gap-2.5 flex-wrap">
                <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-100 text-slate-700 text-xs font-bold border border-slate-200">
                  <Building2 className="w-3.5 h-3.5 text-[#00529C]" />
                  <span>{isAllOutlets ? 'Semua Gerai (4 Gerai)' : currentOutlet?.name || 'Gerai Terpilih'}</span>
                </div>
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={cashierSearch}
                    onChange={(e) => setCashierSearch(e.target.value)}
                    placeholder="Cari kasir / shift..."
                    className="pl-8 pr-7 py-1.5 bg-white border border-slate-200 rounded-xl text-xs text-[#001E36] placeholder:text-slate-400 focus:outline-none focus:ring-1 focus:ring-[#00529C] w-40 sm:w-48 transition-all"
                  />
                  {cashierSearch && (
                    <button
                      type="button"
                      onClick={() => setCashierSearch('')}
                      className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* VIEW A: JADWAL MINGGUAN (HUBSTAFF CALENDAR DESIGN) */}
          {scheduleViewMode === 'weekly' && (
            <div className="p-4 sm:p-6 space-y-5">
              {/* Hubstaff Header Row: Title & View Pills */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h2 className="text-2xl font-black text-[#001E36] tracking-tight">
                    Schedules
                  </h2>
                  <p className="text-xs text-slate-400 font-medium mt-0.5">
                    Alokasi roster kasir, shift berjalan, dan pemantauan hari libur
                  </p>
                </div>

                {/* View Switcher Capsule (Members / Week / Day) */}
                <div className="inline-flex items-center bg-slate-100 p-1 rounded-full border border-slate-200/70 self-start sm:self-auto">
                  {(['members', 'week', 'day'] as const).map((view) => (
                    <button
                      key={view}
                      type="button"
                      onClick={() => setScheduleSubTab(view)}
                      className={`px-4 py-1.5 rounded-full text-xs font-bold transition-all cursor-pointer ${
                        scheduleSubTab === view
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-500 hover:text-slate-900'
                      }`}
                    >
                      {view === 'members' ? 'Members' : view === 'week' ? 'Week' : 'Day'}
                    </button>
                  ))}
                </div>
              </div>

              {/* Hubstaff Control Toolbar: Date Nav, Range, Today, Member Filter, Add Button */}
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pt-1">
                {/* Left Date Controls */}
                <div className="flex flex-wrap items-center gap-2.5">
                  <div className="flex items-center rounded-xl border border-slate-200 bg-white shadow-2xs overflow-hidden">
                    <button
                      type="button"
                      onClick={() => setCurrentWeekOffset((prev) => prev - 1)}
                      className="p-2.5 text-slate-600 hover:bg-slate-50 hover:text-slate-900 border-r border-slate-100 transition-colors cursor-pointer"
                      title="Pekan Sebelumnya"
                    >
                      <ChevronLeft className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setCurrentWeekOffset((prev) => prev + 1)}
                      className="p-2.5 text-slate-600 hover:bg-slate-50 hover:text-slate-900 transition-colors cursor-pointer"
                      title="Pekan Berikutnya"
                    >
                      <ChevronRight className="w-4 h-4" />
                    </button>
                  </div>

                  <div className="px-4 py-2 bg-white rounded-xl border border-slate-200 text-xs font-bold text-slate-700 flex items-center gap-2.5 shadow-2xs">
                    <span>{dateRangeLabel}</span>
                    <CalendarIcon className="w-4 h-4 text-sky-500 shrink-0" />
                  </div>

                  <button
                    type="button"
                    onClick={() => setCurrentWeekOffset(0)}
                    className="px-4 py-2 bg-white rounded-xl border border-slate-200 text-xs font-bold text-slate-700 hover:bg-slate-50 shadow-2xs transition-colors cursor-pointer"
                  >
                    Today
                  </button>
                </div>

                {/* Right: Member Filter Dropdown & Add Schedule Button */}
                <div className="flex items-center gap-3">
                  <div className="flex flex-col">
                    <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-400 mb-0.5">
                      MEMBER
                    </span>
                    <div className="relative">
                      <select
                        value={scheduleCashierFilter}
                        onChange={(e) => setScheduleCashierFilter(e.target.value)}
                        className="text-xs font-bold text-slate-700 bg-white border border-slate-200 rounded-xl pl-3 pr-8 py-2 shadow-2xs focus:outline-none focus:border-[#00529C] cursor-pointer appearance-none"
                      >
                        <option value="all">All members</option>
                        {cashiers.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.name}
                          </option>
                        ))}
                      </select>
                      <ChevronDown className="w-3.5 h-3.5 text-slate-400 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    </div>
                  </div>

                  <div className="pt-3.5">
                    <button
                      type="button"
                      onClick={() => {
                        setNewScheduleData({
                          cashierId: cashiers[0]?.id || 'KSR-001',
                          cashierName: cashiers[0]?.name || 'Siti Rahmawati',
                          outletName: cashiers[0]?.outletName || 'Gerai 01 - Simpang Lima',
                          dayIndex: 5,
                          cardType: 'shift_solid',
                          title: 'Shift Pagi',
                          subTitle: '07:00 - 15:00',
                          notes: '',
                        });
                        setIsAddScheduleModalOpen(true);
                      }}
                      className="px-4 py-2 rounded-xl bg-[#00529C] hover:bg-[#00427D] text-white text-xs font-bold shadow-xs hover:shadow-sm transition-all flex items-center gap-1.5 cursor-pointer"
                    >
                      <Plus className="w-4 h-4" />
                      <span>Add a schedule</span>
                    </button>
                  </div>
                </div>
              </div>

              {/* Info Aturan Jadwal Pekan Berikutnya (Ketentuan Wajib) */}
              <div className="p-3 bg-blue-50/70 border border-blue-200/70 rounded-2xl flex items-center gap-2.5 text-xs text-[#00529C]">
                <Info className="w-4 h-4 shrink-0" />
                <span>
                  Jadwal pekan berikutnya ditampilkan pada hari Senin sesuai ketentuan operasional yang telah direncanakan.
                </span>
              </div>

              {/* Hubstaff Schedule Grid Table */}
              <div className="overflow-x-auto border border-slate-200/90 rounded-2xl shadow-2xs bg-white">
                <table className="w-full text-left text-xs border-collapse min-w-[960px]">
                  <thead>
                    <tr className="border-b border-slate-200 bg-white">
                      {/* First Column: Members + Show Unscheduled Toggle */}
                      <th className="p-3.5 w-52 min-w-[200px] border-r border-slate-200/80 align-top">
                        <div className="text-xs font-bold text-slate-900">Members</div>
                        <div className="flex items-center gap-2 mt-1.5">
                          <span className="text-[11px] text-slate-500 font-medium">Show unscheduled</span>
                          <button
                            type="button"
                            onClick={() => setShowUnscheduled(!showUnscheduled)}
                            className={`w-8 h-4.5 rounded-full transition-colors relative cursor-pointer ${
                              showUnscheduled ? 'bg-[#00529C]' : 'bg-slate-300'
                            }`}
                          >
                            <span
                              className={`absolute top-0.5 w-3.5 h-3.5 rounded-full bg-white transition-transform ${
                                showUnscheduled ? 'left-4' : 'left-0.5'
                              }`}
                            />
                          </button>
                        </div>
                      </th>

                      {/* 7 Days of the Week Columns */}
                      {scheduleWeekDays.map((day) => (
                        <th
                          key={day.dayIndex}
                          className={`p-3 border-r border-slate-200/80 last:border-r-0 align-top transition-colors ${
                            day.isToday ? 'bg-blue-50/50 text-[#00529C]' : 'text-slate-800'
                          }`}
                        >
                          <div className="flex items-baseline gap-2">
                            <span
                              className={`text-2xl font-black tracking-tight ${
                                day.isToday ? 'text-[#00529C]' : 'text-slate-900'
                              }`}
                            >
                              {day.dayNum < 10 ? `0${day.dayNum}` : day.dayNum}
                            </span>
                            <div className="flex flex-col text-left">
                              <span
                                className={`text-[11px] font-extrabold uppercase leading-none ${
                                  day.isToday ? 'text-[#00529C]' : 'text-slate-600'
                                }`}
                              >
                                {day.dayName}
                              </span>
                              <span
                                className={`text-[10px] font-medium leading-none mt-0.5 ${
                                  day.isToday ? 'text-[#00529C]/80' : 'text-slate-400'
                                }`}
                              >
                                {day.month}
                              </span>
                            </div>
                          </div>
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {scheduleRosterMembers.length === 0 ? (
                      <tr>
                        <td colSpan={8} className="py-12 text-center text-xs text-slate-400">
                          Tidak ada anggota kasir yang cocok dengan filter yang dipilih
                        </td>
                      </tr>
                    ) : (
                      scheduleRosterMembers.map((member) => (
                        <tr key={member.id} className="hover:bg-slate-50/25 transition-colors">
                          {/* Member Cell */}
                          <td className="p-3.5 border-r border-slate-200/80 bg-white align-top">
                            <div className="flex items-center gap-2.5">
                              <div
                                className={`w-8 h-8 rounded-full ${member.avatarBg} font-extrabold text-xs flex items-center justify-center shrink-0 shadow-2xs`}
                              >
                                {member.initials}
                              </div>
                              <div className="min-w-0">
                                <div className="text-xs font-bold text-slate-900 truncate">
                                  {member.name}
                                </div>
                                <div className="text-[10px] text-slate-400 font-medium truncate">
                                  {member.outlet} • {member.role}
                                </div>
                              </div>
                            </div>
                          </td>

                          {/* 7 Days Cells for Member */}
                          {scheduleWeekDays.map((day) => {
                            const cellCards = scheduleCards.filter(
                              (c) => c.cashierId === member.id && c.dayIndex === day.dayIndex
                            );

                            return (
                              <td
                                key={day.dayIndex}
                                className={`p-2 border-r border-slate-200/80 last:border-r-0 align-top min-w-[125px] transition-colors relative group/cell ${
                                  day.isToday ? 'bg-blue-50/25' : ''
                                }`}
                              >
                                <div className="space-y-1.5 min-h-[64px] flex flex-col justify-start">
                                  {cellCards.map((card) => renderHubstaffCard(card))}
                                  {cellCards.length === 0 && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        const matched = cashiers.find((c) => c.id === member.id) || cashiers[0];
                                        setNewScheduleData({
                                          cashierId: member.id,
                                          cashierName: member.name,
                                          outletName: matched?.outletName || 'Gerai 01 - Simpang Lima',
                                          dayIndex: day.dayIndex,
                                          cardType: 'shift_solid',
                                          title: 'Shift',
                                          subTitle: '07:00 - 15:00',
                                          notes: '',
                                        });
                                        setIsAddScheduleModalOpen(true);
                                      }}
                                      className="w-full h-full min-h-[50px] rounded-lg border border-transparent group-hover/cell:border-dashed group-hover/cell:border-slate-300 flex items-center justify-center text-slate-300 group-hover/cell:text-slate-500 group-hover/cell:bg-white/80 transition-all cursor-pointer opacity-0 group-hover/cell:opacity-100"
                                      title={`Tambah shift untuk ${member.name} (${day.dayNameFull})`}
                                    >
                                      <Plus className="w-4 h-4" />
                                    </button>
                                  )}
                                </div>
                              </td>
                            );
                          })}
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>

              {/* Sub-Tab Extra View: Week Summary */}
              {scheduleSubTab === 'week' && (
                <div className="p-4 bg-slate-50/80 border border-slate-200/80 rounded-2xl animate-in fade-in duration-200">
                  <div className="flex items-center justify-between mb-3">
                    <h3 className="text-xs font-extrabold text-[#001E36] uppercase tracking-wider">
                      Ringkasan Alokasi Jam Kerja Pekan Ini (Week Overview)
                    </h3>
                    <span className="text-[11px] text-slate-500 font-semibold">
                      Target Minimum: 35 jam / kasir
                    </span>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
                    {[
                      { name: 'Siti Rahmawati', hours: 40, status: 'Optimal', color: 'emerald' },
                      { name: 'Budi Santoso', hours: 38, status: 'Optimal', color: 'emerald' },
                      { name: 'Dewi Lestari', hours: 32, status: 'Standar', color: 'blue' },
                      { name: 'Ahmad Fauzi', hours: 40, status: 'Optimal', color: 'emerald' },
                      { name: 'Nadia Putri', hours: 24, status: 'Part-time', color: 'amber' },
                    ].map((st, idx) => (
                      <div key={idx} className="bg-white p-3 rounded-xl border border-slate-200/80 shadow-2xs">
                        <div className="text-xs font-bold text-slate-900 truncate">{st.name}</div>
                        <div className="text-lg font-black text-[#001E36] mt-1">{st.hours} Jam</div>
                        <div className="text-[10px] text-slate-500 font-medium mt-0.5">
                          Status Roster: <span className="font-bold text-slate-700">{st.status}</span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Sub-Tab Extra View: Day Focused View */}
              {scheduleSubTab === 'day' && (
                <div className="p-4 bg-blue-50/40 border border-blue-200/80 rounded-2xl animate-in fade-in duration-200">
                  <div className="flex items-center justify-between mb-3">
                    <div>
                      <h3 className="text-xs font-extrabold text-[#00529C] uppercase tracking-wider">
                        Agenda Shift Hari Ini: Sabtu, 11 Okt 2026 (Day Focus)
                      </h3>
                      <p className="text-[11px] text-slate-500">
                        Monitoring pergantian kasir dan kesiapan operasional gerai
                      </p>
                    </div>
                    <span className="px-2.5 py-1 bg-emerald-100 text-emerald-800 font-bold text-xs rounded-lg">
                      Gerai Buka: 07:00 - 22:00
                    </span>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                    <div className="bg-white p-3 rounded-xl border border-slate-200 shadow-2xs">
                      <div className="flex items-center justify-between">
                        <span className="text-[10px] font-bold text-slate-400 uppercase">Shift Pagi (07:00 - 15:00)</span>
                        <span className="w-2 h-2 rounded-full bg-emerald-500"></span>
                      </div>
                      <div className="text-xs font-extrabold text-[#001E36] mt-1">Siti Rahmawati</div>
                      <div className="text-[11px] text-slate-500">Gerai 01 - Simpang Lima (Sedang Berjalan)</div>
                    </div>
                    <div className="bg-white p-3 rounded-xl border border-slate-200 shadow-2xs">
                      <div className="flex items-center justify-between">
                        <span className="text-[10px] font-bold text-slate-400 uppercase">Shift Sore (14:30 - 22:00)</span>
                        <span className="w-2 h-2 rounded-full bg-blue-500"></span>
                      </div>
                      <div className="text-xs font-extrabold text-[#001E36] mt-1">Budi Santoso</div>
                      <div className="text-[11px] text-slate-500">Gerai 01 - Siap pergantian shift</div>
                    </div>
                    <div className="bg-white p-3 rounded-xl border border-slate-200 shadow-2xs">
                      <div className="flex items-center justify-between">
                        <span className="text-[10px] font-bold text-slate-400 uppercase">Shift Sore (14:30 - 22:00)</span>
                        <span className="w-2 h-2 rounded-full bg-blue-500"></span>
                      </div>
                      <div className="text-xs font-extrabold text-[#001E36] mt-1">Ahmad Fauzi</div>
                      <div className="text-[11px] text-slate-500">Gerai 02 - Pasar Anyar (Shift Sore)</div>
                    </div>
                  </div>
                </div>
              )}

              {/* Action Buttons & Card Badges Legend */}
              <div className="pt-3 border-t border-slate-100 flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div className="flex flex-wrap items-center gap-3.5 text-xs">
                  <div className="flex items-center gap-1.5">
                    <span className="w-3 h-3 rounded bg-[#EEF2FF] border border-[#C7D2FE] flex items-center justify-center">
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-500"></span>
                    </span>
                    <span className="text-slate-600 font-medium">Shift Tepat Waktu</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span className="w-3 h-3 rounded bg-[#2563EB]"></span>
                    <span className="text-slate-600 font-medium">Shift Reguler</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span className="w-3 h-3 rounded bg-[#F97316]"></span>
                    <span className="text-slate-600 font-medium">Izin Keluar (Out)</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span className="w-3 h-3 rounded bg-[#FFEDD5] border border-[#FED7AA]"></span>
                    <span className="text-slate-600 font-medium">Izin Cuti (OOO)</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span className="w-3 h-3 rounded bg-[#10B981]"></span>
                    <span className="text-slate-600 font-medium">Libur Terjadwal</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span className="w-3 h-3 rounded bg-[#EEF2FF] border border-[#C7D2FE] flex items-center justify-center">
                      <span className="w-1.5 h-1.5 rounded-full bg-rose-500"></span>
                    </span>
                    <span className="text-slate-600 font-medium">Terlambat</span>
                  </div>
                </div>

                <div className="flex items-center gap-2 self-end md:self-auto">
                  <button
                    type="button"
                    onClick={() => setActiveTab('requests')}
                    className="px-3.5 py-1.5 rounded-xl border border-slate-200 text-slate-700 font-bold text-xs hover:bg-slate-50 transition-colors cursor-pointer"
                  >
                    Tinjau Permintaan Pergantian
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setNewScheduleData({
                        cashierId: cashiers[0]?.id || 'KSR-001',
                        cashierName: cashiers[0]?.name || 'Siti Rahmawati',
                        outletName: cashiers[0]?.outletName || 'Gerai 01 - Simpang Lima',
                        dayIndex: 5,
                        cardType: 'shift_solid',
                        title: 'Shift Pagi',
                        subTitle: '07:00 - 15:00',
                        notes: '',
                      });
                      setIsAddScheduleModalOpen(true);
                    }}
                    className="px-3.5 py-1.5 rounded-xl bg-[#001E36] hover:bg-[#002B4D] text-white font-bold text-xs transition-colors cursor-pointer"
                  >
                    Atur Roster
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* VIEW B: PEMANTAUAN SHIFT (ROTA SCHEDULE SMARTER BOARD DESIGN) */}
          {scheduleViewMode === 'monitoring' && (
            <div className="p-4 sm:p-6 space-y-5">
              {/* Interactive Live Status Control Panel */}
              <div className="bg-gradient-to-r from-blue-50/90 via-slate-50 to-amber-50/40 border border-blue-200/80 rounded-2xl p-4 sm:p-5 space-y-3.5 shadow-2xs">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                  <div className="flex items-center gap-2">
                    <span className="relative flex h-3 w-3">
                      <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-blue-500 opacity-75"></span>
                      <span className="relative inline-flex rounded-full h-3 w-3 bg-[#00529C]"></span>
                    </span>
                    <h3 className="text-xs font-black uppercase tracking-wider text-[#001E36]">
                      Pemantauan Shift Langsung (Live Roster Control)
                    </h3>
                    <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-blue-100 text-[#00529C]">
                      Real-time
                    </span>
                  </div>

                  <button
                    type="button"
                    onClick={() => setActiveTab('closing')}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white border border-blue-200 text-[#00529C] hover:bg-blue-50 font-bold text-xs transition-colors shadow-2xs cursor-pointer self-start sm:self-auto"
                  >
                    <ShieldAlert className="w-3.5 h-3.5 text-amber-600" />
                    <span>Buka Pengawasan Tutup Kasir & Selisih →</span>
                  </button>
                </div>

                {/* 3 Clickable Filter/Action Cards */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  {/* Card 1: Shift Berjalan */}
                  <button
                    type="button"
                    onClick={() => setShiftStatusFilter(shiftStatusFilter === 'running' ? 'all' : 'running')}
                    className={`p-3 rounded-xl border text-left transition-all cursor-pointer flex items-center justify-between group ${
                      shiftStatusFilter === 'running'
                        ? 'bg-[#00529C] text-white border-[#00427D] shadow-sm'
                        : 'bg-white hover:bg-blue-50/60 border-slate-200/90 hover:border-blue-300'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className={`w-8 h-8 rounded-lg flex items-center justify-center font-bold shrink-0 ${
                        shiftStatusFilter === 'running' ? 'bg-white/20 text-white' : 'bg-blue-50 text-[#00529C]'
                      }`}>
                        <Clock className="w-4 h-4" />
                      </div>
                      <div className="min-w-0">
                        <span className={`text-[10px] uppercase font-bold block ${
                          shiftStatusFilter === 'running' ? 'text-blue-100' : 'text-slate-400'
                        }`}>
                          Shift Aktif Berjalan
                        </span>
                        <span className={`text-xs font-black block truncate ${
                          shiftStatusFilter === 'running' ? 'text-white' : 'text-[#001E36]'
                        }`}>
                          1 Kasir Bertugas
                        </span>
                        <span className={`text-[10px] block truncate ${
                          shiftStatusFilter === 'running' ? 'text-blue-100' : 'text-slate-500'
                        }`}>
                          Siti Rahmawati (Gerai 01)
                        </span>
                      </div>
                    </div>
                    <span className={`text-[10px] font-bold px-2 py-0.5 rounded-md shrink-0 ml-1.5 ${
                      shiftStatusFilter === 'running' ? 'bg-white/25 text-white' : 'bg-blue-50 text-[#00529C]'
                    }`}>
                      {shiftStatusFilter === 'running' ? 'Aktif' : 'Filter'}
                    </span>
                  </button>

                  {/* Card 2: Shift Belum Ditutup */}
                  <button
                    type="button"
                    onClick={() => setShiftStatusFilter(shiftStatusFilter === 'unclosed' ? 'all' : 'unclosed')}
                    className={`p-3 rounded-xl border text-left transition-all cursor-pointer flex items-center justify-between group ${
                      shiftStatusFilter === 'unclosed'
                        ? 'bg-amber-600 text-white border-amber-700 shadow-sm'
                        : 'bg-white hover:bg-amber-50/60 border-slate-200/90 hover:border-amber-300'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className={`w-8 h-8 rounded-lg flex items-center justify-center font-bold shrink-0 ${
                        shiftStatusFilter === 'unclosed' ? 'bg-white/20 text-white' : 'bg-amber-50 text-amber-700'
                      }`}>
                        <AlertTriangle className="w-4 h-4" />
                      </div>
                      <div className="min-w-0">
                        <span className={`text-[10px] uppercase font-bold block ${
                          shiftStatusFilter === 'unclosed' ? 'text-amber-100' : 'text-slate-400'
                        }`}>
                          Peringatan Shift
                        </span>
                        <span className={`text-xs font-black block truncate ${
                          shiftStatusFilter === 'unclosed' ? 'text-white' : 'text-[#001E36]'
                        }`}>
                          1 Belum Tutup Buku
                        </span>
                        <span className={`text-[10px] block truncate ${
                          shiftStatusFilter === 'unclosed' ? 'text-amber-100' : 'text-amber-700 font-medium'
                        }`}>
                          Dewi Lestari (+14 jam)
                        </span>
                      </div>
                    </div>
                    <span className={`text-[10px] font-bold px-2 py-0.5 rounded-md shrink-0 ml-1.5 ${
                      shiftStatusFilter === 'unclosed' ? 'bg-white/25 text-white' : 'bg-amber-50 text-amber-800'
                    }`}>
                      {shiftStatusFilter === 'unclosed' ? 'Aktif' : 'Tinjau'}
                    </span>
                  </button>

                  {/* Card 3: Selisih Kas */}
                  <button
                    type="button"
                    onClick={() => setShiftStatusFilter(shiftStatusFilter === 'discrepancy' ? 'all' : 'discrepancy')}
                    className={`p-3 rounded-xl border text-left transition-all cursor-pointer flex items-center justify-between group ${
                      shiftStatusFilter === 'discrepancy'
                        ? 'bg-rose-600 text-white border-rose-700 shadow-sm'
                        : 'bg-white hover:bg-rose-50/60 border-slate-200/90 hover:border-rose-300'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className={`w-8 h-8 rounded-lg flex items-center justify-center font-bold shrink-0 ${
                        shiftStatusFilter === 'discrepancy' ? 'bg-white/20 text-white' : 'bg-rose-50 text-rose-700'
                      }`}>
                        <AlertCircle className="w-4 h-4" />
                      </div>
                      <div className="min-w-0">
                        <span className={`text-[10px] uppercase font-bold block ${
                          shiftStatusFilter === 'discrepancy' ? 'text-rose-100' : 'text-slate-400'
                        }`}>
                          Selisih Uang Fisik
                        </span>
                        <span className={`text-xs font-black block truncate ${
                          shiftStatusFilter === 'discrepancy' ? 'text-white' : 'text-[#001E36]'
                        }`}>
                          1 Kasus Selisih Kas
                        </span>
                        <span className={`text-[10px] block truncate font-mono ${
                          shiftStatusFilter === 'discrepancy' ? 'text-rose-100 font-bold' : 'text-rose-600 font-bold'
                        }`}>
                          Budi Santoso (-Rp 150rb)
                        </span>
                      </div>
                    </div>
                    <span className={`text-[10px] font-bold px-2 py-0.5 rounded-md shrink-0 ml-1.5 ${
                      shiftStatusFilter === 'discrepancy' ? 'bg-white/25 text-white' : 'bg-rose-50 text-rose-700'
                    }`}>
                      {shiftStatusFilter === 'discrepancy' ? 'Aktif' : 'Rekonsiliasi'}
                    </span>
                  </button>
                </div>
              </div>

              {/* Header Bar: Judul Bahasa Indonesia & Tombol Tambah Shift (Tanpa Duplikasi Icon) */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h2 className="text-2xl font-black text-[#001E36] tracking-tight">
                    Pemantauan Shift Kasir
                  </h2>
                  <p className="text-xs text-slate-400 font-medium mt-0.5">
                    Monitoring absensi masuk/pulang real-time, jadwal mingguan, dan kepatuhan tutup shift gerai
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => setIsAddManualShiftModalOpen(true)}
                  className="px-4 py-2 rounded-xl bg-[#00529C] hover:bg-[#00427D] text-white text-xs font-bold shadow-xs hover:shadow-sm transition-all flex items-center gap-1.5 self-start sm:self-auto cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>Tambah Shift Manual</span>
                </button>
              </div>

              {/* Rota Control Toolbar: Navigasi Pekan, Status Filter Chips, Switcher Tampilan */}
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pt-1">
                {/* Navigasi Pekan (Format Baku Bahasa Indonesia, tanpa duplikasi tahun) */}
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setCurrentWeekOffset((prev) => prev - 1)}
                    className="w-8 h-8 rounded-full border border-slate-200 bg-white hover:bg-slate-50 flex items-center justify-center text-slate-600 transition-colors cursor-pointer shadow-2xs"
                    title="Pekan Sebelumnya"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                  <span className="text-sm font-extrabold text-[#001E36] px-1">
                    Pekan: {dateRangeLabel}
                  </span>
                  <button
                    type="button"
                    onClick={() => setCurrentWeekOffset((prev) => prev + 1)}
                    className="w-8 h-8 rounded-full border border-slate-200 bg-white hover:bg-slate-50 flex items-center justify-center text-slate-600 transition-colors cursor-pointer shadow-2xs"
                    title="Pekan Berikutnya"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>

                {/* Right: Filter Status Chips & View Switcher (Kalender vs Tabel) */}
                <div className="flex flex-wrap items-center gap-2.5">
                  {/* Status Chips */}
                  <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-xl border border-slate-200/70">
                    {[
                      { id: 'all', label: 'Semua' },
                      { id: 'running', label: 'Sedang Berjalan' },
                      { id: 'unclosed', label: 'Belum Ditutup' },
                      { id: 'discrepancy', label: 'Ada Selisih' },
                      { id: 'completed', label: 'Selesai' },
                    ].map((st) => (
                      <button
                        key={st.id}
                        type="button"
                        onClick={() => setShiftStatusFilter(st.id)}
                        className={`px-2.5 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                          shiftStatusFilter === st.id
                            ? 'bg-white text-[#001E36] shadow-2xs'
                            : 'text-slate-500 hover:text-slate-900'
                        }`}
                      >
                        {st.label}
                      </button>
                    ))}
                  </div>

                  {/* View Mode Toggle: Kalender Mingguan vs Tabel Audit */}
                  <div className="inline-flex items-center bg-slate-100 p-1 rounded-full border border-slate-200/70">
                    <button
                      type="button"
                      onClick={() => setMonitoringDisplayMode('rota')}
                      className={`px-3.5 py-1.5 rounded-full text-xs font-bold transition-all cursor-pointer ${
                        monitoringDisplayMode === 'rota'
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-500 hover:text-slate-900'
                      }`}
                    >
                      Kalender Mingguan
                    </button>
                    <button
                      type="button"
                      onClick={() => setMonitoringDisplayMode('table')}
                      className={`px-3.5 py-1.5 rounded-full text-xs font-bold transition-all cursor-pointer ${
                        monitoringDisplayMode === 'table'
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-500 hover:text-slate-900'
                      }`}
                    >
                      Tabel Audit Shift
                    </button>
                  </div>
                </div>
              </div>

              {/* ROTA BOARD VIEW (7 KOLOM SENIN - MINGGU) */}
              {monitoringDisplayMode === 'rota' && (
                <div className="overflow-x-auto pb-2">
                  <div className="grid grid-cols-7 gap-3 min-w-[1050px]">
                    {scheduleWeekDays.map((day) => {
                      const dayCards = filteredRotaItems.filter((c) => c.dayIndex === day.dayIndex);

                      return (
                        <div key={day.dayIndex} className="flex flex-col">
                          {/* Column Header */}
                          <div className="text-center pb-3">
                            <span className="text-[11px] font-extrabold uppercase text-slate-400 tracking-wider block">
                              {day.dayName}
                            </span>
                            <div className="mt-1 flex items-center justify-center">
                              {day.isToday ? (
                                <span className="w-7 h-7 rounded-full bg-[#00529C] text-white font-black text-xs flex items-center justify-center shadow-xs">
                                  {day.dayNum}
                                </span>
                              ) : (
                                <span className="text-sm font-bold text-slate-800">
                                  {day.dayNum}
                                </span>
                              )}
                            </div>
                          </div>

                          {/* Column Cards Stack */}
                          <div className="space-y-3 flex-1 min-h-[350px]">
                            {dayCards.map((item) => renderRotaCard(item))}
                            {dayCards.length === 0 && (
                              <div className="h-32 rounded-2xl border border-dashed border-slate-200/90 bg-slate-50/50 p-3 flex flex-col items-center justify-center text-center">
                                <Coffee className="w-5 h-5 text-slate-300 mb-1" />
                                <span className="font-bold text-slate-600 text-xs block">
                                  Tidak Ada Shift
                                </span>
                                <span className="text-[10px] text-slate-400 block mt-0.5 leading-tight">
                                  Hari libur / jadwal kosong
                                </span>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setNewManualShiftData((prev) => ({ ...prev, dayIndex: day.dayIndex }));
                                    setIsAddManualShiftModalOpen(true);
                                  }}
                                  className="mt-2 inline-flex items-center gap-1 text-[10px] font-bold text-[#00529C] hover:text-[#00386B] bg-blue-50 hover:bg-blue-100/70 px-2 py-0.5 rounded-md transition-colors cursor-pointer"
                                >
                                  <Plus className="w-3 h-3" />
                                  <span>Jadwalkan</span>
                                </button>
                              </div>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* TABLE VIEW (TABEL AUDIT DETAIL) */}
              {monitoringDisplayMode === 'table' && (
                <div className="overflow-x-auto border border-slate-200 rounded-2xl shadow-2xs bg-white">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 text-slate-400 font-bold uppercase tracking-wider text-[10px] border-b border-slate-100">
                      <tr>
                        <th className="px-5 py-3">Kasir & Jadwal</th>
                        <th className="px-4 py-3">Waktu Mulai Aktual</th>
                        <th className="px-4 py-3">Waktu Selesai</th>
                        <th className="px-4 py-3">Durasi Kerja</th>
                        <th className="px-4 py-3">Status Shift</th>
                        <th className="px-4 py-3">Catatan / Alasan</th>
                        <th className="px-5 py-3 text-right">Aksi</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {filteredShiftRecords.map((shift) => (
                        <tr key={shift.id} className="hover:bg-slate-50/70 transition-colors">
                          <td className="px-5 py-3.5">
                            <div className="font-extrabold text-[#001E36]">{shift.cashierName}</div>
                            <div className="text-[11px] text-slate-400 mt-0.5">
                              {shift.scheduledShift} • {shift.outletName}
                            </div>
                          </td>
                          <td className="px-4 py-3.5 font-medium text-slate-700">
                            {shift.actualStartTime || '-'}
                          </td>
                          <td className="px-4 py-3.5 font-medium text-slate-700">
                            {shift.actualEndTime || <span className="text-amber-600 font-bold">Belum Tutup</span>}
                          </td>
                          <td className="px-4 py-3.5 font-bold text-slate-700">
                            {shift.duration || '-'}
                          </td>
                          <td className="px-4 py-3.5">
                            {renderShiftStatusBadge(shift.status)}
                          </td>
                          <td className="px-4 py-3.5 max-w-xs truncate text-slate-500">
                            {shift.discrepancyNote || shift.earlyLeaveReason || '-'}
                          </td>
                          <td className="px-5 py-3.5 text-right">
                            <button
                              type="button"
                              onClick={() => setSelectedShiftForDetail(shift)}
                              className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-[#001E36] font-bold text-xs transition-colors cursor-pointer"
                            >
                              Detail Shift
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {/* Legend Summary */}
              <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3 text-xs">
                <div className="flex flex-wrap items-center gap-3.5">
                  <div className="flex items-center gap-1.5">
                    <span className="w-3 h-3 rounded-lg border-2 border-teal-400 bg-white"></span>
                    <span className="text-slate-600 font-medium">Shift Kerja Reguler</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span className="w-3 h-3 rounded-lg border-2 border-[#00529C] bg-blue-50"></span>
                    <span className="text-slate-600 font-medium">Shift Sedang Berjalan (Aktif)</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span className="w-3 h-3 rounded-lg border-2 border-amber-400 bg-white"></span>
                    <span className="text-slate-600 font-medium">Izin / Cuti / Libur</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span className="w-3 h-3 rounded-lg border-2 border-amber-500 bg-amber-50"></span>
                    <span className="text-slate-600 font-medium">Shift Belum Ditutup</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span className="w-3 h-3 rounded-lg border-2 border-rose-400 bg-rose-50"></span>
                    <span className="text-slate-600 font-medium">Selisih Kas</span>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setActiveTab('closing')}
                    className="text-xs font-bold text-[#00529C] hover:underline cursor-pointer"
                  >
                    Buka Laporan Penutupan & Selisih Kas →
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 4: PERMINTAAN KASIR */}
      {activeTab === 'requests' && (
        <div className="bg-white rounded-3xl border border-slate-200 shadow-2xs overflow-hidden animate-in fade-in duration-200">
          {/* Header & Filter Bar */}
          <div className="p-5 border-b border-slate-100 flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div>
              <div className="flex items-center gap-2.5">
                <h3 className="text-base font-extrabold text-[#001E36]">
                  Antrean Permintaan Izin &amp; Pergantian Shift
                </h3>
                {requests.filter((r) => r.status === 'menunggu').length > 0 && (
                  <span className="text-[11px] font-extrabold px-2.5 py-0.5 rounded-full bg-orange-100 text-[#D04D00] border border-orange-200/80">
                    {requests.filter((r) => r.status === 'menunggu').length} Menunggu Persetujuan
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-500 mt-1">
                Tinjau dan tindaklanjuti permohonan pertukaran shift serta izin ketidakhadiran kasir secara terpusat
              </p>
            </div>

            {/* Filter Status Tabs */}
            <div className="flex items-center gap-1 bg-slate-50 p-1 rounded-2xl border border-slate-200/80 self-start md:self-auto">
              {[
                { id: 'all', label: 'Semua', count: requests.length },
                { id: 'menunggu', label: 'Menunggu', count: requests.filter((r) => r.status === 'menunggu').length, isPending: true },
                { id: 'disetujui', label: 'Disetujui', count: requests.filter((r) => r.status === 'disetujui').length },
                { id: 'ditolak', label: 'Ditolak', count: requests.filter((r) => r.status === 'ditolak').length },
              ].map((f) => {
                const isActive = requestStatusFilter === f.id;
                return (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setRequestStatusFilter(f.id as any)}
                    className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                      isActive
                        ? 'bg-white text-[#001E36] shadow-2xs border border-slate-200/80'
                        : 'text-slate-500 hover:text-[#001E36]'
                    }`}
                  >
                    <span>{f.label}</span>
                    <span
                      className={`text-[10px] font-extrabold px-1.5 py-0.2 rounded-full tabular-nums ${
                        isActive
                          ? f.isPending && f.count > 0
                            ? 'bg-orange-100 text-[#D04D00]'
                            : 'bg-slate-100 text-slate-700'
                          : f.isPending && f.count > 0
                          ? 'bg-orange-100 text-[#D04D00]'
                          : 'text-slate-400'
                      }`}
                    >
                      {f.count}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* List Permintaan Kontemporer (Executive Streamlined Layout) */}
          <div className="overflow-x-auto">
            {filteredRequests.length === 0 ? (
              <div className="py-16 text-center text-xs text-slate-400">
                Tidak ada permohonan kasir pada kategori filter ini.
              </div>
            ) : (
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="border-b border-slate-200/80 bg-slate-50/70 text-[10.5px] font-extrabold text-slate-500 uppercase tracking-wider">
                    <th className="py-3 px-5 text-left min-w-[200px]">Kasir Pengaju</th>
                    <th className="py-3 px-4 text-left min-w-[170px]">Jenis &amp; Shift Terkait</th>
                    <th className="py-3 px-4 text-left min-w-[170px]">Kasir Pengganti</th>
                    <th className="py-3 px-4 text-left min-w-[280px]">Alasan Permohonan</th>
                    <th className="py-3 px-4 text-center min-w-[120px]">Status</th>
                    <th className="py-3 px-5 text-right min-w-[180px]">Tindakan Owner</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredRequests.map((req) => {
                    const isPending = req.status === 'menunggu';
                    const initials = req.cashierName
                      .split(' ')
                      .map((n) => n[0])
                      .join('')
                      .slice(0, 2)
                      .toUpperCase();

                    return (
                      <tr
                        key={req.id}
                        className={`transition-colors ${
                          isPending
                            ? 'bg-orange-50/25 hover:bg-orange-50/40 border-l-4 border-l-[#FF6600]'
                            : 'hover:bg-slate-50/70'
                        }`}
                      >
                        {/* Kolom 1: Kasir Pengaju & Waktu */}
                        <td className="py-3.5 px-5 whitespace-nowrap">
                          <div className="flex items-center gap-3">
                            <div
                              className={`w-9 h-9 rounded-xl flex items-center justify-center font-bold text-xs shrink-0 ${
                                isPending
                                  ? 'bg-[#001E36] text-white shadow-2xs'
                                  : 'bg-slate-100 text-slate-600 border border-slate-200/60'
                              }`}
                            >
                              {initials}
                            </div>
                            <div>
                              <div className="font-extrabold text-[#001E36] text-xs">
                                {req.cashierName}
                              </div>
                              <div className="text-[10.5px] text-slate-400 font-mono mt-0.5">
                                Diajukan {req.submittedAt}
                              </div>
                            </div>
                          </div>
                        </td>

                        {/* Kolom 2: Jenis Permintaan & Tanggal Shift */}
                        <td className="py-3.5 px-4 whitespace-nowrap">
                          <div className="flex items-center gap-1.5">
                            <span className="text-xs font-bold text-[#001E36]">
                              {req.targetDate}
                            </span>
                            <span className="text-slate-300">•</span>
                            <span className="text-[11px] font-semibold text-slate-500">
                              {req.targetShift}
                            </span>
                          </div>
                          <div className="mt-1">
                            {req.requestType === 'pergantian_shift' ? (
                              <span className="inline-block text-[10.5px] font-bold text-[#00529C] bg-blue-50 border border-blue-200/60 px-2 py-0.5 rounded-md">
                                Pergantian Shift
                              </span>
                            ) : (
                              <span className="inline-block text-[10.5px] font-bold text-slate-700 bg-slate-100 border border-slate-200/70 px-2 py-0.5 rounded-md">
                                Izin Tidak Masuk
                              </span>
                            )}
                          </div>
                        </td>

                        {/* Kolom 3: Kasir Pengganti */}
                        <td className="py-3.5 px-4 whitespace-nowrap">
                          {req.substituteCashierName ? (
                            <div>
                              <div className="text-xs font-bold text-[#001E36] flex items-center gap-1.5">
                                <span>{req.substituteCashierName}</span>
                              </div>
                              <span className="text-[10px] text-emerald-700 font-medium">
                                Konfirmasi bersedia
                              </span>
                            </div>
                          ) : (
                            <span className="text-xs text-slate-400 italic">Tidak ada (Izin)</span>
                          )}
                        </td>

                        {/* Kolom 4: Alasan Permohonan */}
                        <td className="py-3.5 px-4">
                          <p className="text-xs text-slate-600 line-clamp-2 leading-relaxed">
                            "{req.reason}"
                          </p>
                        </td>

                        {/* Kolom 5: Status */}
                        <td className="py-3.5 px-4 whitespace-nowrap text-center">
                          {req.status === 'menunggu' ? (
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold bg-amber-50 text-amber-800 border border-amber-200/80">
                              <span className="w-1.5 h-1.5 rounded-full bg-amber-500 animate-pulse"></span>
                              Menunggu
                            </span>
                          ) : req.status === 'disetujui' ? (
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200/70">
                              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500"></span>
                              Disetujui
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold text-rose-700 bg-rose-50 border border-rose-200/70">
                              <span className="w-1.5 h-1.5 rounded-full bg-rose-500"></span>
                              Ditolak
                            </span>
                          )}
                        </td>

                        {/* Kolom 6: Tindakan Owner */}
                        <td className="py-3.5 px-5 whitespace-nowrap text-right">
                          {req.status === 'menunggu' ? (
                            <div className="flex items-center justify-end gap-2">
                              <button
                                type="button"
                                onClick={() => handleRejectRequest(req.id)}
                                className="px-3 py-1.5 rounded-xl border border-slate-200 hover:border-rose-300 hover:bg-rose-50 text-slate-600 hover:text-rose-700 font-bold text-xs transition-all cursor-pointer"
                              >
                                Tolak
                              </button>
                              <button
                                type="button"
                                onClick={() => handleApproveRequest(req.id)}
                                className="px-3.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs transition-all shadow-xs flex items-center gap-1.5 cursor-pointer"
                              >
                                <Check className="w-3.5 h-3.5" />
                                <span>Setujui</span>
                              </button>
                            </div>
                          ) : (
                            <span className="text-[11px] text-slate-400 font-medium">
                              Tuntas ({req.ownerNotes || 'Tercatat'})
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
        </div>
      )}

      {/* TAB 5: PENUTUPAN DAN SELISIH KAS */}
      {activeTab === 'closing' && (
        <div className="space-y-6 animate-in fade-in duration-200">
          {/* Rumus Konsisten Selisih Kas Banner */}
          <div className="p-5 rounded-3xl bg-gradient-to-r from-[#001E36] to-[#00335C] text-white shadow-md flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div>
              <div className="flex items-center gap-2 text-xs font-bold text-[#FF6600] uppercase tracking-wider mb-1">
                <Sparkles className="w-4 h-4" />
                Standar Rumus Audit Kas Fisik Shift
              </div>
              <div className="text-lg sm:text-xl font-mono font-black tracking-tight text-white">
                Selisih Kas = Kas Aktual (Fisik) - Kas Sistem
              </div>
              <p className="text-xs text-slate-300 mt-1">
                Nilai negatif (-) berarti kas fisik kurang • Nilai positif (+) berarti fisik lebih • Nilai nol (0) berarti seimbang sempurna
              </p>
            </div>

            <div className="flex items-center gap-3 shrink-0">
              <div className="px-3 py-2 rounded-xl bg-white/10 backdrop-blur-sm border border-white/15 text-center">
                <span className="text-[10px] text-slate-300 block uppercase">Kas Fisik Kurang</span>
                <span className="text-xs font-bold text-rose-400 font-mono">Minus (-)</span>
              </div>
              <div className="px-3 py-2 rounded-xl bg-white/10 backdrop-blur-sm border border-white/15 text-center">
                <span className="text-[10px] text-slate-300 block uppercase">Kas Seimbang</span>
                <span className="text-xs font-bold text-emerald-400 font-mono">Rp 0</span>
              </div>
              <div className="px-3 py-2 rounded-xl bg-white/10 backdrop-blur-sm border border-white/15 text-center">
                <span className="text-[10px] text-slate-300 block uppercase">Belum Ditutup</span>
                <span className="text-xs font-bold text-amber-300 font-mono">Pending</span>
              </div>
            </div>
          </div>

          {/* Skenario Khusus & Daftar Shift yang Perlu Ditindaklanjuti */}
          <div className="bg-white rounded-3xl border border-slate-200 shadow-2xs overflow-hidden">
            <div className="p-4 sm:p-5 border-b border-slate-100 flex items-center justify-between">
              <div>
                <h3 className="text-base font-extrabold text-[#001E36]">
                  Daftar Pemeriksaan Shift & Selisih Kas
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Shift yang belum ditutup, memiliki selisih fisik, atau menunggu rekonsiliasi administratif
                </p>
              </div>
              <span className="text-xs font-bold text-rose-700 bg-rose-50 border border-rose-200 px-3 py-1 rounded-full">
                {shiftRecords.filter((s) => s.status !== 'completed').length} Kasus Perlu Ditindaklanjuti
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-slate-400 font-bold uppercase tracking-wider text-[10px] border-b border-slate-100">
                  <tr>
                    <th className="px-5 py-3 whitespace-nowrap">Shift & Kasir</th>
                    <th className="px-4 py-3 whitespace-nowrap">Kas Awal Modal</th>
                    <th className="px-4 py-3 whitespace-nowrap">Kas Masuk / Keluar</th>
                    <th className="px-4 py-3 whitespace-nowrap">Saldo Sistem</th>
                    <th className="px-4 py-3 whitespace-nowrap min-w-[130px]">Fisik Aktual Kasir</th>
                    <th className="px-4 py-3 whitespace-nowrap min-w-[140px]">Selisih Kas</th>
                    <th className="px-4 py-3 whitespace-nowrap">Status Pemeriksaan</th>
                    <th className="px-5 py-3 whitespace-nowrap text-right">Tindak Lanjut</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {shiftRecords.map((shift) => {
                    const isUnclosed = shift.status === 'unclosed';
                    const isRunning = shift.status === 'running';
                    const hasDiscrepancy = shift.discrepancyAmount !== undefined && shift.discrepancyAmount !== 0;

                    return (
                      <tr key={shift.id} className="hover:bg-slate-50/70 transition-colors">
                        {/* Shift & Kasir */}
                        <td className="px-5 py-3.5 whitespace-nowrap">
                          <div className="font-extrabold text-[#001E36]">{shift.cashierName}</div>
                          <div className="text-[11px] text-slate-400 mt-0.5">
                            {shift.date} • {shift.scheduledShift}
                          </div>
                        </td>

                        {/* Kas Awal Modal */}
                        <td className="px-4 py-3.5 font-medium text-slate-700 whitespace-nowrap tabular-nums">
                          {formatIDR(shift.initialCash)}
                        </td>

                        {/* Kas Masuk / Keluar */}
                        <td className="px-4 py-3.5 whitespace-nowrap">
                          <div className="text-emerald-600 font-semibold tabular-nums">
                            +{formatIDR(shift.cashIn)}
                          </div>
                          <div className="text-rose-600 font-semibold mt-0.5 tabular-nums">
                            -{formatIDR(shift.cashOut)}
                          </div>
                        </td>

                        {/* Saldo Sistem */}
                        <td className="px-4 py-3.5 font-bold text-[#001E36] whitespace-nowrap tabular-nums">
                          {formatIDR(shift.systemCash)}
                        </td>

                        {/* Fisik Aktual Kasir */}
                        <td className="px-4 py-3.5 font-bold whitespace-nowrap">
                          {isRunning ? (
                            <span className="inline-flex items-center text-blue-700 bg-blue-50 px-2.5 py-0.5 rounded-md border border-blue-200 text-[11px] font-semibold whitespace-nowrap">
                              Shift Berjalan
                            </span>
                          ) : isUnclosed ? (
                            <span className="inline-flex items-center text-amber-600 bg-amber-50 px-2.5 py-0.5 rounded-md border border-amber-200 text-[11px] font-semibold whitespace-nowrap">
                              Belum Dihitung
                            </span>
                          ) : (
                            <span className="text-slate-800 font-mono tabular-nums whitespace-nowrap">
                              {formatIDR(shift.actualPhysicalCash !== undefined ? shift.actualPhysicalCash : shift.systemCash)}
                            </span>
                          )}
                        </td>

                        {/* Selisih Kas */}
                        <td className="px-4 py-3.5 whitespace-nowrap">
                          {isRunning ? (
                            <span className="text-slate-400 font-mono text-xs whitespace-nowrap">-</span>
                          ) : isUnclosed ? (
                            <span className="text-slate-400 font-mono text-xs whitespace-nowrap">-</span>
                          ) : hasDiscrepancy ? (
                            <span className="inline-flex items-center px-2.5 py-1 rounded-md text-xs font-mono font-bold whitespace-nowrap tabular-nums text-rose-600 bg-rose-50 border border-rose-200">
                              {shift.discrepancyAmount && shift.discrepancyAmount < 0
                                ? `-Rp ${formatNumber(Math.abs(shift.discrepancyAmount))}`
                                : shift.discrepancyAmount && shift.discrepancyAmount > 0
                                ? `+Rp ${formatNumber(shift.discrepancyAmount)}`
                                : formatIDR(shift.discrepancyAmount || 0)}
                            </span>
                          ) : (
                            <span className="inline-flex items-center px-2.5 py-1 rounded-md text-xs font-mono font-bold whitespace-nowrap tabular-nums text-emerald-600 bg-emerald-50 border border-emerald-200">
                              Rp 0 (Sesuai)
                            </span>
                          )}
                        </td>

                        {/* Status Pemeriksaan */}
                        <td className="px-4 py-3.5 whitespace-nowrap">
                          {renderShiftStatusBadge(shift.status)}
                        </td>

                        {/* Tindak Lanjut */}
                        <td className="px-5 py-3.5 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => setSelectedAuditForAction(shift)}
                            className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all shadow-2xs cursor-pointer whitespace-nowrap ${
                              shift.status === 'unclosed'
                                ? 'bg-amber-600 hover:bg-amber-700 text-white'
                                : shift.status === 'discrepancy'
                                ? 'bg-rose-600 hover:bg-rose-700 text-white'
                                : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
                            }`}
                          >
                            {shift.status === 'unclosed' ? 'Tutup Administratif' : shift.status === 'discrepancy' ? 'Rekonsiliasi' : 'Detail Kas'}
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Catatan: Panel detail kasir lama dengan fixed backdrop popup modal telah digantikan sepenuhnya oleh Inline Slide-in Panel (Inline Split-View) pada TAB 2 */}

      {/* MODAL: DETAIL PEMANTAUAN SHIFT KOMPREHENSIF */}
      {selectedShiftForDetail && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-2.5 sm:p-4 bg-[#001E36]/65 backdrop-blur-sm overflow-y-auto animate-in fade-in duration-200">
          <div className="bg-white rounded-2xl sm:rounded-3xl shadow-2xl border border-slate-200 w-full max-w-2xl overflow-hidden flex flex-col max-h-[calc(100dvh-1.5rem)] sm:max-h-[88vh] my-auto animate-in zoom-in-95 duration-200">
            {/* Modal Header */}
            <div className="px-4 py-3.5 sm:px-6 sm:py-4.5 border-b border-slate-100 bg-slate-50/80 shrink-0">
              <div className="flex items-start sm:items-center justify-between gap-2.5 sm:gap-3">
                <div className="flex items-start sm:items-center gap-2.5 sm:gap-3 min-w-0 flex-1">
                  <div className={`w-10 h-10 rounded-2xl flex items-center justify-center font-bold text-white shadow-2xs shrink-0 aspect-square ${
                    selectedShiftForDetail.status === 'discrepancy'
                      ? 'bg-rose-600'
                      : selectedShiftForDetail.status === 'unclosed'
                      ? 'bg-amber-500'
                      : selectedShiftForDetail.status === 'running'
                      ? 'bg-[#00529C]'
                      : 'bg-teal-600'
                  }`}>
                    {selectedShiftForDetail.status === 'discrepancy' ? (
                      <AlertCircle className="w-5 h-5 text-white shrink-0" />
                    ) : selectedShiftForDetail.status === 'unclosed' ? (
                      <AlertTriangle className="w-5 h-5 text-white shrink-0" />
                    ) : selectedShiftForDetail.status === 'running' ? (
                      <Clock className="w-5 h-5 text-white shrink-0" />
                    ) : (
                      <ShieldCheck className="w-5 h-5 text-white shrink-0" />
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <h3 className="text-sm sm:text-base font-extrabold text-[#001E36] leading-snug">
                        Detail Pemantauan Shift Kasir
                      </h3>
                      {/* Mobile Status Badge */}
                      <div className="sm:hidden">
                        {selectedShiftForDetail.status === 'running' ? (
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-blue-100 text-[#00529C] border border-blue-200 whitespace-nowrap shrink-0">
                            <span className="w-1.5 h-1.5 rounded-full bg-[#00529C] animate-ping" />
                            <span>Sedang Berjalan</span>
                          </span>
                        ) : selectedShiftForDetail.status === 'discrepancy' ? (
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-rose-100 text-rose-700 border border-rose-200 whitespace-nowrap shrink-0">
                            <AlertCircle className="w-3 h-3" />
                            <span>Perlu Rekonsiliasi</span>
                          </span>
                        ) : selectedShiftForDetail.status === 'unclosed' ? (
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-900 border border-amber-200 whitespace-nowrap shrink-0">
                            <AlertTriangle className="w-3 h-3" />
                            <span>Belum Tutup</span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-200 whitespace-nowrap shrink-0">
                            <CheckCircle2 className="w-3 h-3" />
                            <span>Selesai</span>
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="text-[11px] sm:text-xs text-slate-400 mt-0.5 flex items-center gap-1.5 flex-wrap">
                      <span>ID Shift:</span>
                      <strong className="font-mono text-slate-600 whitespace-nowrap shrink-0">{selectedShiftForDetail.id}</strong>
                      <span className="text-slate-300">•</span>
                      <span className="whitespace-nowrap shrink-0">{selectedShiftForDetail.date}</span>
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2.5 shrink-0">
                  <div className="hidden sm:block">
                    {selectedShiftForDetail.status === 'running' ? (
                      <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-black bg-blue-100 text-[#00529C] border border-blue-200 whitespace-nowrap">
                        <span className="w-2 h-2 rounded-full bg-[#00529C] animate-ping" />
                        Sedang Berjalan
                      </span>
                    ) : selectedShiftForDetail.status === 'discrepancy' ? (
                      <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-black bg-rose-100 text-rose-700 border border-rose-200 whitespace-nowrap">
                        <AlertCircle className="w-3.5 h-3.5" />
                        Perlu Rekonsiliasi Kas
                      </span>
                    ) : selectedShiftForDetail.status === 'unclosed' ? (
                      <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-black bg-amber-100 text-amber-900 border border-amber-200 whitespace-nowrap">
                        <AlertTriangle className="w-3.5 h-3.5" />
                        Belum Tutup Buku
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-black bg-emerald-100 text-emerald-800 border border-emerald-200 whitespace-nowrap">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Selesai & Sinkron
                      </span>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => setSelectedShiftForDetail(null)}
                    className="w-8 h-8 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 flex items-center justify-center cursor-pointer transition-colors shrink-0 aspect-square"
                    aria-label="Tutup popup detail shift"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>
              </div>
            </div>

            {/* Modal Body */}
            <div className="p-4 sm:p-6 space-y-4 overflow-y-auto flex-1 min-h-0">
              {/* Profil Kasir & Penempatan Tugas */}
              <div className="p-3.5 sm:p-4 rounded-2xl bg-slate-50 border border-slate-200/90 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-11 h-11 rounded-2xl bg-[#001E36] text-white flex items-center justify-center font-black text-sm shrink-0 shadow-2xs aspect-square">
                    {selectedShiftForDetail.cashierName.split(' ').map(n => n[0]).slice(0, 2).join('')}
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-sm font-extrabold text-[#001E36] truncate">
                        {selectedShiftForDetail.cashierName}
                      </span>
                      <span className="font-mono text-[11px] font-bold text-[#00529C] bg-white px-2 py-0.5 rounded border border-slate-200 whitespace-nowrap shrink-0">
                        {selectedShiftForDetail.cashierId}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5 text-slate-500 mt-0.5 truncate">
                      <Building2 className="w-3.5 h-3.5 text-[#00529C] shrink-0" />
                      <span className="font-medium text-slate-700 truncate">{selectedShiftForDetail.outletName}</span>
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2 self-start sm:self-auto shrink-0">
                  <a
                    href="https://wa.me/6281234567890"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 font-bold text-xs transition-colors shrink-0"
                  >
                    <Phone className="w-3.5 h-3.5 text-emerald-600" />
                    <span>WhatsApp Kasir</span>
                  </a>
                </div>
              </div>

              {/* SECTION 1: JADWAL VS REALISASI WAKTU KERJA */}
              <div>
                <div className="flex items-center gap-2 mb-2">
                  <span className="w-1.5 h-1.5 rounded-full bg-[#00529C]"></span>
                  <h4 className="text-xs font-black uppercase tracking-wider text-[#001E36]">
                    1. Jam Kerja & Kehadiran
                  </h4>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
                  <div className="p-2.5 sm:p-3 bg-slate-50 rounded-xl border border-slate-200/80">
                    <span className="text-[10px] text-slate-400 font-bold uppercase block">Shift Terjadwal</span>
                    <span className="font-bold text-[#001E36] block mt-0.5 text-xs truncate">{selectedShiftForDetail.scheduledShift}</span>
                    <span className="text-[10px] text-slate-500 block mt-0.5">Sesuai Roster</span>
                  </div>

                  <div className="p-2.5 sm:p-3 bg-slate-50 rounded-xl border border-slate-200/80">
                    <span className="text-[10px] text-slate-400 font-bold uppercase block">Masuk Aktual</span>
                    <span className="font-bold text-[#001E36] block mt-0.5 font-mono text-xs whitespace-nowrap">
                      {selectedShiftForDetail.actualStartTime || 'Belum Masuk'}
                    </span>
                    <span className="text-[10px] text-emerald-600 font-semibold block mt-0.5">
                      {selectedShiftForDetail.actualStartTime ? '✓ Sesuai Jadwal' : '-'}
                    </span>
                  </div>

                  <div className="p-2.5 sm:p-3 bg-slate-50 rounded-xl border border-slate-200/80">
                    <span className="text-[10px] text-slate-400 font-bold uppercase block">Waktu Selesai</span>
                    <span className="font-bold text-[#001E36] block mt-0.5 font-mono text-xs whitespace-nowrap">
                      {selectedShiftForDetail.actualEndTime || (
                        selectedShiftForDetail.status === 'running' ? (
                          <span className="text-[#00529C]">Sedang Berjalan</span>
                        ) : (
                          <span className="text-amber-700">Belum Tutup</span>
                        )
                      )}
                    </span>
                    <span className="text-[10px] text-slate-400 block mt-0.5">
                      {selectedShiftForDetail.actualEndTime ? 'Shift Berakhir' : 'Menunggu Input'}
                    </span>
                  </div>

                  <div className="p-2.5 sm:p-3 bg-slate-50 rounded-xl border border-slate-200/80">
                    <span className="text-[10px] text-slate-400 font-bold uppercase block">Durasi Kerja</span>
                    <span className="font-bold text-[#00529C] block mt-0.5 font-mono text-xs whitespace-nowrap">
                      {selectedShiftForDetail.duration || '6j 15m (Berjalan)'}
                    </span>
                    <span className="text-[10px] text-slate-400 block mt-0.5">Akumulasi sesi</span>
                  </div>
                </div>
              </div>

              {/* SECTION 2: CEK UANG KAS LACI */}
              <div>
                <div className="flex items-center gap-2 mb-2">
                  <span className="w-1.5 h-1.5 rounded-full bg-[#FF6600]"></span>
                  <h4 className="text-xs font-black uppercase tracking-wider text-[#001E36]">
                    2. Cek Uang Kas Laci
                  </h4>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                  {/* Saldo Sistem */}
                  <div className="p-3.5 bg-blue-50/60 rounded-xl border border-blue-200/70">
                    <span className="text-[10px] text-[#00529C] font-bold uppercase block">Saldo Kas Sistem POS</span>
                    <span className="text-base font-black text-[#001E36] mt-1 block font-mono">
                      {formatIDR(selectedShiftForDetail.systemCash)}
                    </span>
                    <div className="text-[10px] text-slate-500 mt-1 space-y-0.5">
                      <div>Modal Awal: <strong className="text-slate-700">{formatIDR(selectedShiftForDetail.initialCash)}</strong></div>
                      <div>Cash In: <strong className="text-emerald-600">+{formatIDR(selectedShiftForDetail.cashIn)}</strong></div>
                      <div>Cash Out: <strong className="text-rose-600">-{formatIDR(selectedShiftForDetail.cashOut)}</strong></div>
                    </div>
                  </div>

                  {/* Kas Fisik Aktual */}
                  <div className="p-3.5 bg-slate-50 rounded-xl border border-slate-200">
                    <span className="text-[10px] text-slate-500 font-bold uppercase block">Uang Fisik di Laci POS</span>
                    <span className="text-base font-black text-[#001E36] mt-1 block font-mono">
                      {selectedShiftForDetail.actualPhysicalCash !== undefined
                        ? formatIDR(selectedShiftForDetail.actualPhysicalCash)
                        : 'Belum Dihitung'}
                    </span>
                    <span className="text-[10px] text-slate-400 mt-1 block">
                      {selectedShiftForDetail.actualPhysicalCash !== undefined
                        ? 'Dihitung kasir saat tutup shift'
                        : 'Kasir belum input uang fisik'}
                    </span>
                  </div>

                  {/* Selisih Kas */}
                  <div className={`p-3.5 rounded-xl border ${
                    (selectedShiftForDetail.discrepancyAmount || 0) < 0
                      ? 'bg-rose-50/80 border-rose-200 text-rose-900'
                      : (selectedShiftForDetail.discrepancyAmount || 0) > 0
                      ? 'bg-amber-50/80 border-amber-200 text-amber-900'
                      : 'bg-emerald-50/80 border-emerald-200 text-emerald-900'
                  }`}>
                    <span className="text-[10px] font-bold uppercase block opacity-80">
                      Status Selisih Kas
                    </span>
                    <span className={`text-base font-black mt-1 block font-mono ${
                      (selectedShiftForDetail.discrepancyAmount || 0) < 0
                        ? 'text-rose-600'
                        : (selectedShiftForDetail.discrepancyAmount || 0) > 0
                        ? 'text-amber-700'
                        : 'text-emerald-700'
                    }`}>
                      {selectedShiftForDetail.discrepancyAmount !== undefined && selectedShiftForDetail.discrepancyAmount !== 0
                        ? formatIDR(selectedShiftForDetail.discrepancyAmount)
                        : selectedShiftForDetail.status === 'unclosed'
                        ? 'Belum Ditutup'
                        : '✓ Sinkron (Rp 0)'}
                    </span>
                    <span className="text-[10px] font-medium mt-1 block">
                      {(selectedShiftForDetail.discrepancyAmount || 0) < 0
                        ? 'Minus uang fisik kasir'
                        : (selectedShiftForDetail.discrepancyAmount || 0) > 0
                        ? 'Kelebihan uang fisik'
                        : selectedShiftForDetail.status === 'unclosed'
                        ? 'Laci fisik belum direkonsiliasi'
                        : 'Kas fisik 100% pas dengan sistem'}
                    </span>
                  </div>
                </div>

                {/* Catatan Masalah Kasir */}
                {selectedShiftForDetail.discrepancyNote && (
                  <div className="mt-2.5 p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-950">
                    <span className="font-bold text-amber-900 block mb-0.5">Catatan Kasir / Keterangan Sesi:</span>
                    <span>"{selectedShiftForDetail.discrepancyNote}"</span>
                  </div>
                )}
              </div>

              {/* SECTION 3: TINDAK LANJUT & KEPUTUSAN OWNER (JIKA SHIFT BERMASALAH ATAU BELUM DITUTUP) */}
              {(selectedShiftForDetail.status === 'discrepancy' || selectedShiftForDetail.status === 'unclosed') && (
                <div className="p-4 rounded-2xl bg-gradient-to-br from-amber-50/90 via-orange-50/30 to-white border border-amber-200/90 space-y-3">
                  <div className="flex items-center gap-2">
                    <ShieldAlert className="w-4 h-4 text-amber-600 shrink-0" />
                    <h4 className="text-xs font-black uppercase tracking-wider text-[#001E36]">
                      3. Tindak Lanjut Selisih Kas
                    </h4>
                  </div>

                  <div>
                    <label className="text-[11px] font-bold text-[#001E36] block mb-1">
                      Pilih Tindakan Penyelesaian:
                    </label>
                    <select className="w-full text-xs font-semibold text-[#001E36] bg-white px-3 py-2 rounded-xl border border-slate-200 focus:outline-none focus:ring-1 focus:ring-[#00529C] cursor-pointer shadow-2xs">
                      <option value="Tutup Administratif">Tutup Shift Kasir (Selesaikan Sesi Otomatis)</option>
                      <option value="Potong Insentif Kasir">Bebankan Selisih ke Kasir (Potong Insentif)</option>
                      <option value="Kompensasi Kas Toko">Kompensasi Selisih Ditanggung Gerai</option>
                      <option value="Koreksi Sistem">Koreksi Transaksi Tertunda / EDC</option>
                    </select>
                  </div>

                  <div>
                    <label className="text-[11px] font-bold text-[#001E36] block mb-1">
                      Catatan / Pesan untuk Kasir:
                    </label>
                    <textarea
                      rows={2}
                      defaultValue={selectedShiftForDetail.ownerNotes || ''}
                      placeholder="Ketik catatan tindak lanjut atau pesan untuk kasir..."
                      className="w-full text-xs text-[#001E36] bg-white p-2.5 rounded-xl border border-slate-200 focus:outline-none focus:ring-1 focus:ring-[#00529C] shadow-2xs"
                    />
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      showToast('Keputusan shift berhasil disimpan');
                      setSelectedShiftForDetail(null);
                    }}
                    className="w-full py-2.5 px-4 rounded-xl bg-amber-500 hover:bg-amber-600 text-white font-black text-xs transition-colors cursor-pointer shadow-xs active:scale-98 flex items-center justify-center gap-2"
                  >
                    <Check className="w-4 h-4" />
                    <span>Simpan Keputusan & Selesaikan Shift</span>
                  </button>
                </div>
              )}
            </div>

            {/* Modal Footer */}
            <div className="px-4 py-3 sm:px-6 sm:py-4 border-t border-slate-100 flex items-center justify-between bg-slate-50/80 shrink-0 gap-2 flex-wrap sm:flex-nowrap">
              <button
                type="button"
                onClick={() => {
                  setSelectedShiftForDetail(null);
                  setActiveTab('closing');
                }}
                className="text-xs font-bold text-[#00529C] hover:underline cursor-pointer flex items-center gap-1 whitespace-nowrap"
              >
                <span>Buka Pengawasan Selisih Kas →</span>
              </button>

              <button
                type="button"
                onClick={() => setSelectedShiftForDetail(null)}
                className="px-4 sm:px-5 py-2 rounded-xl bg-[#001E36] hover:bg-[#002B4D] text-white text-xs font-bold cursor-pointer transition-colors whitespace-nowrap shrink-0 ml-auto"
              >
                Tutup Detail
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: TINDAK LANJUT REKONSILIASI & TUTUP ADMINISTRATIF */}
      {selectedAuditForAction && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-2.5 sm:p-4 bg-[#001E36]/65 backdrop-blur-sm overflow-y-auto animate-in fade-in duration-200">
          <div className="bg-white rounded-2xl sm:rounded-3xl shadow-2xl border border-slate-200 w-full max-w-lg overflow-hidden flex flex-col max-h-[calc(100dvh-1.5rem)] sm:max-h-[85vh] my-auto animate-in zoom-in-95 duration-200">
            <div className="px-4 py-3.5 sm:px-6 sm:py-4.5 border-b border-slate-100 flex items-center justify-between bg-slate-50/70 shrink-0">
              <div className="flex items-center gap-2.5 min-w-0 flex-1">
                <div className="w-10 h-10 rounded-2xl bg-[#001E36] text-white flex items-center justify-center font-bold shrink-0 aspect-square shadow-2xs">
                  <ShieldAlert className="w-5 h-5 text-[#FF6600] shrink-0" />
                </div>
                <div className="min-w-0 flex-1">
                  <h3 className="text-sm sm:text-base font-extrabold text-[#001E36] truncate">
                    Tindak Lanjut & Rekonsiliasi Owner
                  </h3>
                  <span className="text-xs text-slate-400 font-mono">Shift: {selectedAuditForAction.id}</span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedAuditForAction(null)}
                className="w-8 h-8 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 flex items-center justify-center cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 space-y-4 max-h-[75vh] overflow-y-auto">
              <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-100 text-xs space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-slate-400">Kasir:</span>
                  <span className="font-bold text-[#001E36]">{selectedAuditForAction.cashierName}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-400">Saldo Kas Sistem:</span>
                  <span className="font-bold text-[#001E36]">{formatIDR(selectedAuditForAction.systemCash)}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-400">Kas Fisik Aktual:</span>
                  <span className="font-bold text-slate-700">
                    {selectedAuditForAction.actualPhysicalCash !== undefined
                      ? formatIDR(selectedAuditForAction.actualPhysicalCash)
                      : 'Belum Dihitung'}
                  </span>
                </div>
                {selectedAuditForAction.discrepancyAmount !== undefined && (
                  <div className="flex items-center justify-between">
                    <span className="text-slate-400">Selisih Kas:</span>
                    <span className="font-mono font-bold text-rose-600">
                      {formatIDR(selectedAuditForAction.discrepancyAmount)}
                    </span>
                  </div>
                )}
              </div>

              <div>
                <label className="text-xs font-bold text-[#001E36] block mb-1.5">
                  Pilih Tindakan Penyelesaian Owner:
                </label>
                <select className="w-full text-xs font-semibold text-[#001E36] bg-slate-50 px-3 py-2.5 rounded-xl border border-slate-200 focus:outline-none focus:bg-white cursor-pointer">
                  <option value="Tutup Administratif">Tutup Shift Administratif (Rekonsiliasi Sesi)</option>
                  <option value="Potong Insentif Kasir">Bebankan Selisih ke Kasir (Potong Insentif)</option>
                  <option value="Kompensasi Kas Toko">Kompensasi Kerugian Operasional Cahaya Cell</option>
                  <option value="Koreksi Sistem">Koreksi Transaksi Tertunda / Gagal Sistem</option>
                </select>
              </div>

              <div>
                <label className="text-xs font-bold text-[#001E36] block mb-1.5">
                  Catatan Klarifikasi & Keputusan Owner:
                </label>
                <textarea
                  rows={3}
                  defaultValue={selectedAuditForAction.ownerNotes || ''}
                  placeholder="Ketik catatan hasil investigasi atau persetujuan penyelesaian..."
                  className="w-full text-xs text-[#001E36] bg-slate-50 p-3 rounded-xl border border-slate-200 focus:outline-none focus:bg-white"
                />
              </div>
            </div>

            <div className="px-6 py-4 border-t border-slate-100 flex items-center justify-between bg-slate-50/70">
              <button
                type="button"
                onClick={() => setSelectedAuditForAction(null)}
                className="px-4 py-2 rounded-xl border border-slate-200 text-slate-700 text-xs font-bold hover:bg-slate-100 cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={() => handleReconcileShift(selectedAuditForAction.id, 'Telah Ditinjau', 'Selesai rekonsiliasi oleh Owner')}
                className="px-4 py-2 rounded-xl bg-gradient-to-r from-[#FF6600] to-[#E55C00] text-white text-xs font-bold hover:from-[#E55C00] hover:to-[#D04D00] shadow-sm cursor-pointer"
              >
                Selesaikan & Rekonsiliasi
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: TAMBAH KASIR BARU */}
      {isAddCashierModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-2.5 sm:p-4 bg-[#001E36]/65 backdrop-blur-sm overflow-y-auto animate-in fade-in duration-200">
          <div className="bg-white rounded-2xl sm:rounded-3xl shadow-2xl border border-slate-200 w-full max-w-lg overflow-hidden flex flex-col max-h-[calc(100dvh-1.5rem)] sm:max-h-[85vh] my-auto animate-in zoom-in-95 duration-200">
            {/* Modal Header */}
            <div className="px-4 py-3.5 sm:px-6 sm:py-4.5 border-b border-slate-100 flex items-center justify-between bg-slate-50/70 shrink-0">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-2xl bg-[#001E36] text-white flex items-center justify-center font-bold shadow-xs shrink-0 aspect-square">
                  <Plus className="w-4.5 h-4.5 text-[#FF6600] stroke-[2.5]" />
                </div>
                <div className="min-w-0">
                  <h3 className="text-base font-extrabold text-[#001E36] truncate">Tambah Akun Kasir Baru</h3>
                  <p className="text-xs text-slate-400 mt-0.5 truncate">
                    Buat akun kasir operasional
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsAddCashierModalOpen(false)}
                className="w-8 h-8 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 flex items-center justify-center cursor-pointer transition-colors shrink-0 ml-2 aspect-square"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Modal Body with 2 Distinct IA Groups */}
            <form
              autoComplete="off"
              onSubmit={(e) => {
                e.preventDefault();
                handleSaveCashier();
              }}
              className="p-4 sm:p-6 space-y-5 overflow-y-auto flex-1 min-h-0 text-xs"
            >
              {/* Anti-Browser Autofill Honeypot Fields */}
              <input type="text" name="brilink_fake_username_honeypot" style={{ display: 'none' }} tabIndex={-1} autoComplete="off" />
              <input type="password" name="brilink_fake_password_honeypot" style={{ display: 'none' }} tabIndex={-1} autoComplete="off" />

              {/* ======================================================== */}
              {/* GRUP 1: PROFIL KASIR */}
              {/* ======================================================== */}
              <div className="space-y-3.5">
                <div className="flex items-center gap-2">
                  <span className="w-1.5 h-1.5 rounded-full bg-[#00529C]"></span>
                  <h4 className="text-xs font-black uppercase tracking-wider text-[#001E36]">
                    1. Profil Kasir
                  </h4>
                </div>

                {/* Upload Foto Kasir dengan Auto Compress ke format .webp */}
                <div className="p-3.5 bg-slate-50 rounded-2xl border border-slate-200 flex items-center gap-4">
                  <div className="relative shrink-0">
                    <div className="w-16 h-16 rounded-2xl bg-slate-200 border-2 border-dashed border-slate-300 flex items-center justify-center overflow-hidden">
                      {newCashierData.avatarUrl ? (
                        <img src={newCashierData.avatarUrl} alt="Preview Kasir" className="w-full h-full object-cover" />
                      ) : (
                        <Camera className="w-6 h-6 text-slate-400" />
                      )}
                    </div>
                    {newCashierData.avatarUrl && (
                      <span className="absolute -bottom-1 -right-1 bg-emerald-500 text-white rounded-full p-0.5 shadow-xs">
                        <Check className="w-3 h-3" />
                      </span>
                    )}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <label className="text-xs font-bold text-[#001E36]">
                        Foto Kasir
                      </label>
                      <span className="text-[10px] bg-emerald-50 text-emerald-700 font-bold px-1.5 py-0.5 rounded border border-emerald-200">
                        Auto Compress .webp
                      </span>
                    </div>
                    <div className="mt-2 flex items-center gap-2 flex-wrap">
                      <label className="file-upload-label btn-press-outlined px-3 py-1.5 bg-white border border-slate-200 hover:border-[#00529C] hover:text-[#00529C] rounded-xl text-xs font-bold text-slate-700 cursor-pointer transition-all shadow-2xs inline-flex items-center gap-1.5 active:scale-97">
                        <Upload className="w-3.5 h-3.5 text-slate-500" />
                        <span>{newCashierData.avatarUrl ? 'Ganti Foto' : 'Unggah Foto'}</span>
                        <input
                          type="file"
                          accept="image/*"
                          onChange={handlePhotoUpload}
                          className="hidden"
                        />
                      </label>
                      {newCashierData.avatarSizeInfo && (
                        <span className="text-[10px] text-emerald-700 font-semibold truncate">
                          ✓ {newCashierData.avatarSizeInfo}
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                {/* ID Karyawan & Nama Lengkap Kasir */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="sm:col-span-1">
                    <label className="font-bold text-[#001E36] block mb-1">ID Karyawan</label>
                    <input
                      type="text"
                      readOnly
                      value={nextCashierCode}
                      className="w-full text-xs font-mono font-bold text-[#00529C] bg-slate-100 px-3 py-2.5 rounded-xl border border-slate-200 cursor-not-allowed select-none"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="font-bold text-[#001E36] block mb-1">
                      Nama Lengkap Kasir <span className="text-red-500">*</span>
                    </label>
                    <input
                      type="text"
                      value={newCashierData.name}
                      onChange={(e) => handleNameChange(e.target.value)}
                      placeholder="Contoh: Ahmad Fauzi"
                      autoComplete="off"
                      name="cashier_fullname_unique"
                      className="w-full text-xs font-medium text-[#001E36] bg-slate-50 px-3 py-2.5 rounded-xl border border-slate-200 focus:outline-none focus:bg-white focus:ring-1 focus:ring-[#00529C]"
                    />
                  </div>
                </div>

                {/* Nomor WhatsApp & Email Akun Kasir */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="font-bold text-[#001E36] block mb-1">
                      Nomor WhatsApp / HP <span className="text-red-500">*</span>
                    </label>
                    <input
                      type="tel"
                      value={newCashierData.phone}
                      onChange={(e) => setNewCashierData((prev) => ({ ...prev, phone: e.target.value }))}
                      placeholder="0812-xxxx-xxxx"
                      autoComplete="off"
                      name="cashier_wa_phone_unique"
                      className="w-full text-xs font-medium text-[#001E36] bg-slate-50 px-3 py-2.5 rounded-xl border border-slate-200 focus:outline-none focus:bg-white focus:ring-1 focus:ring-[#00529C]"
                    />
                  </div>
                  <div>
                    <label className="font-bold text-[#001E36] block mb-1">
                      Email Akun Kasir
                    </label>
                    <input
                      type="email"
                      value={newCashierData.email}
                      onChange={(e) => setNewCashierData((prev) => ({ ...prev, email: e.target.value }))}
                      placeholder="ahmadfauzi@brilink.com"
                      autoComplete="off"
                      name="cashier_sys_email_unique"
                      className="w-full text-xs font-medium text-[#001E36] bg-slate-50 px-3 py-2.5 rounded-xl border border-slate-200 focus:outline-none focus:bg-white focus:ring-1 focus:ring-[#00529C]"
                    />
                    <span className="text-[10px] text-slate-400 mt-1 block">
                      Format: (nama kasir)@brilink.com
                    </span>
                  </div>
                </div>
              </div>

              {/* ======================================================== */}
              {/* GRUP 2: PENEMPATAN & KREDENSIAL POS */}
              {/* ======================================================== */}
              <div className="space-y-3.5 pt-4 border-t border-slate-100">
                <div className="flex items-center gap-2">
                  <span className="w-1.5 h-1.5 rounded-full bg-[#FF6600]"></span>
                  <h4 className="text-xs font-black uppercase tracking-wider text-[#001E36]">
                    2. Penempatan & Kredensial POS
                  </h4>
                </div>

                {/* Gerai Tempat Jaga */}
                <div>
                  <label className="font-bold text-[#001E36] block mb-1">
                    Gerai Tempat Jaga <span className="text-red-500">*</span>
                  </label>
                  <select
                    value={newCashierData.outletId}
                    onChange={(e) => {
                      const outId = e.target.value;
                      const outObj = outlets.find((o) => o.id === outId);
                      const outName = outObj
                        ? outObj.name
                        : outId === 'out-1'
                        ? 'Gerai 01 - Simpang Lima'
                        : outId === 'out-2'
                        ? 'Gerai 02 - Pasar Anyar'
                        : outId === 'out-3'
                        ? 'Gerai 03 - Stasiun'
                        : 'Gerai 04 - Terminal';
                      setNewCashierData((prev) => ({ ...prev, outletId: outId, outletName: outName }));
                    }}
                    className="w-full text-xs font-semibold text-[#001E36] bg-slate-50 px-3 py-2.5 rounded-xl border border-slate-200 focus:outline-none focus:bg-white cursor-pointer"
                  >
                    {outlets && outlets.length > 0 ? (
                      outlets.map((o) => (
                        <option key={o.id} value={o.id}>
                          {o.name}
                        </option>
                      ))
                    ) : (
                      <>
                        <option value="out-1">Gerai 01 - Simpang Lima</option>
                        <option value="out-2">Gerai 02 - Pasar Anyar</option>
                        <option value="out-3">Gerai 03 - Stasiun</option>
                        <option value="out-4">Gerai 04 - Terminal</option>
                      </>
                    )}
                  </select>
                </div>

                {/* Info Hak Akses Seragam: Role Kasir Semua Sama Aksesnya */}
                <div className="p-3 bg-blue-50/60 rounded-xl border border-blue-200/70 flex items-start gap-2.5">
                  <ShieldCheck className="w-4 h-4 text-[#00529C] shrink-0 mt-0.5" />
                  <div>
                    <span className="font-bold text-[#001E36] block text-xs">Hak Akses Standar POS Kasir</span>
                    <p className="text-[11px] text-slate-500 mt-0.5 leading-snug">
                      Seluruh akun kasir memiliki hak akses operasional POS yang sama (transaksi harian, cek saldo transaksi, dan tutup shift kasir).
                    </p>
                  </div>
                </div>

                {/* PIN Kasir (6 Digit Angka) dengan Tombol Visible & Generator Acak */}
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="font-bold text-[#001E36] block">
                      PIN Kasir POS (6 Digit Angka) <span className="text-red-500">*</span>
                    </label>
                    <button
                      type="button"
                      onClick={handleGenerateRandomPin}
                      className="text-[11px] font-bold text-[#00529C] hover:underline flex items-center gap-1 cursor-pointer"
                    >
                      <RefreshCw className="w-3 h-3" />
                      <span>Acak PIN Otomatis</span>
                    </button>
                  </div>
                  {/* Textbox Input PIN dengan Tombol Mata Terintegrasi di Dalam Sebelah Kanan */}
                  <div className="flex items-center bg-slate-50 border border-slate-200 rounded-xl focus-within:bg-white focus-within:border-[#00529C] focus-within:ring-2 focus-within:ring-[#00529C]/15 transition-all px-2.5">
                    {/* Spacer penyeimbang kiri agar teks PIN tetap tepat di tengah */}
                    <div className="w-8 shrink-0" />

                    <input
                      type={showCashierPin ? 'text' : 'password'}
                      maxLength={6}
                      value={newCashierData.pin}
                      onFocus={(e) => e.target.select()}
                      onClick={(e) => (e.target as HTMLInputElement).select()}
                      onChange={(e) => {
                        const numeric = e.target.value.replace(/\D/g, '').slice(0, 6);
                        setNewCashierData((prev) => ({ ...prev, pin: numeric }));
                      }}
                      placeholder="123456"
                      inputMode="numeric"
                      pattern="[0-9]*"
                      autoComplete="new-password"
                      name="cashier_security_pin_field"
                      className="w-full text-sm font-mono font-black text-[#001E36] bg-transparent py-2.5 tracking-widest text-center focus:outline-none select-all"
                    />

                    {/* Tombol Visible Eye di Dalam Textbox Sebelah Kanan */}
                    <button
                      type="button"
                      onClick={() => setShowCashierPin(!showCashierPin)}
                      className="w-8 h-8 rounded-lg text-slate-400 hover:text-[#00529C] hover:bg-slate-200/60 active:scale-90 flex items-center justify-center transition-all cursor-pointer shrink-0 aspect-square"
                      title={showCashierPin ? 'Sembunyikan PIN' : 'Tampilkan PIN'}
                      aria-label={showCashierPin ? 'Sembunyikan PIN' : 'Tampilkan PIN'}
                    >
                      {showCashierPin ? (
                        <EyeOff className="w-4.5 h-4.5 text-[#00529C] shrink-0" />
                      ) : (
                        <Eye className="w-4.5 h-4.5 text-slate-500 shrink-0" />
                      )}
                    </button>
                  </div>
                  <span className="text-[10px] text-slate-400 mt-1 block">
                    *PIN 6 digit angka digunakan kasir saat membuka shift di aplikasi POS gerai.
                  </span>
                </div>
              </div>

              {/* Modal Footer: Evaluasi Tombol Aksi (Right-aligned Action Cluster) */}
              <div className="pt-4 border-t border-slate-100 flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setIsAddCashierModalOpen(false)}
                  className="px-4 py-2.5 rounded-xl border border-slate-200 text-slate-700 text-xs font-bold hover:bg-slate-100 cursor-pointer transition-colors"
                >
                  Batal
                </button>
                <button
                  type="button"
                  onClick={handleSaveCashier}
                  disabled={!newCashierData.name.trim() || newCashierData.pin.length < 6}
                  className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#FF6600] to-[#E55C00] text-white text-xs font-bold hover:from-[#E55C00] hover:to-[#D04D00] shadow-sm disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer transition-all flex items-center gap-2"
                >
                  <Check className="w-4 h-4" />
                  <span>Simpan Akun Kasir</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: RESET PASSWORD / PIN */}
      {isResetPasswordModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#001E36]/65 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="bg-white rounded-3xl shadow-2xl border border-slate-200 w-full max-w-sm overflow-hidden animate-in zoom-in-95 duration-200">
            <div className="p-6 text-center space-y-3">
              <div className="w-12 h-12 rounded-2xl bg-amber-50 text-amber-600 flex items-center justify-center mx-auto">
                <Lock className="w-6 h-6" />
              </div>
              <h3 className="text-base font-extrabold text-[#001E36]">
                Reset PIN Kasir?
              </h3>
              <p className="text-xs text-slate-500">
                PIN untuk kasir <strong className="text-[#001E36] font-bold">{isResetPasswordModalOpen.name}</strong> akan di-reset ke PIN sementara <code className="bg-slate-100 px-1.5 py-0.5 rounded font-mono font-bold text-[#FF6600]">123456</code>.
              </p>
            </div>

            <div className="p-4 border-t border-slate-100 flex items-center justify-end gap-2 bg-slate-50/70">
              <button
                type="button"
                onClick={() => setIsResetPasswordModalOpen(null)}
                className="px-3.5 py-1.5 rounded-xl border border-slate-200 text-slate-700 text-xs font-bold hover:bg-slate-100 cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={() => {
                  setIsResetPasswordModalOpen(null);
                  showToast(`PIN ${isResetPasswordModalOpen.name} berhasil di-reset ke 123456`);
                }}
                className="px-4 py-1.5 rounded-xl bg-[#001E36] hover:bg-[#002B4D] text-white text-xs font-bold transition-colors cursor-pointer"
              >
                Ya, Reset PIN
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: DETAIL JADWAL SHIFT (CLICKED CARD) */}
      {selectedScheduleCard && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#001E36]/65 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="bg-white rounded-3xl shadow-2xl border border-slate-200 w-full max-w-md overflow-hidden animate-in zoom-in-95 duration-200">
            <div className="px-6 py-4.5 border-b border-slate-100 flex items-center justify-between bg-slate-50/70">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-xl bg-[#00529C] text-white flex items-center justify-center font-bold">
                  <CalendarIcon className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-base font-extrabold text-[#001E36]">Detail Jadwal Shift</h3>
                  <span className="text-xs text-slate-400">Informasi penugasan jadwal kasir</span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedScheduleCard(null)}
                className="w-8 h-8 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 flex items-center justify-center cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 space-y-4 text-xs">
              {/* Cashier Info Card */}
              <div className="p-3.5 bg-slate-50 rounded-2xl border border-slate-100 flex items-center justify-between">
                <div>
                  <div className="text-[10px] font-extrabold text-slate-400 uppercase tracking-wider">Kasir Ditugaskan</div>
                  <div className="text-sm font-black text-[#001E36] mt-0.5">{selectedScheduleCard.cashierName}</div>
                  <div className="text-xs text-slate-500 font-medium">{selectedScheduleCard.outletName}</div>
                </div>
                <div className="text-right">
                  <div className="text-[10px] font-extrabold text-slate-400 uppercase tracking-wider">Status</div>
                  <span className="inline-block mt-1 px-2.5 py-0.5 rounded-md font-bold text-[11px] bg-blue-100 text-[#00529C]">
                    {selectedScheduleCard.statusLabel || selectedScheduleCard.title}
                  </span>
                </div>
              </div>

              {/* Day & Shift Timing */}
              <div className="grid grid-cols-2 gap-3">
                <div className="p-3 bg-slate-50 rounded-xl border border-slate-100">
                  <span className="text-[10px] font-bold text-slate-400 uppercase block">Hari & Tanggal</span>
                  <span className="text-xs font-black text-[#001E36] mt-1 block">
                    {scheduleWeekDays[selectedScheduleCard.dayIndex]?.dayNameFull}, {scheduleWeekDays[selectedScheduleCard.dayIndex]?.dayNum} {scheduleWeekDays[selectedScheduleCard.dayIndex]?.month} 2026
                  </span>
                </div>
                <div className="p-3 bg-slate-50 rounded-xl border border-slate-100">
                  <span className="text-[10px] font-bold text-slate-400 uppercase block">Jam Shift / Waktu</span>
                  <span className="text-xs font-black text-[#001E36] mt-1 block">
                    {selectedScheduleCard.subTitle}
                  </span>
                </div>
              </div>

              {selectedScheduleCard.notes && (
                <div className="p-3 bg-blue-50/70 rounded-xl border border-blue-200/60 text-xs text-[#00529C]">
                  <span className="font-extrabold block mb-0.5">Catatan Operasional:</span>
                  <span>{selectedScheduleCard.notes}</span>
                </div>
              )}
            </div>

            <div className="px-6 py-4 border-t border-slate-100 flex items-center justify-between bg-slate-50/70">
              <button
                type="button"
                onClick={() => {
                  const cardId = selectedScheduleCard.id;
                  setScheduleCards((prev) => prev.filter((c) => c.id !== cardId));
                  setSelectedScheduleCard(null);
                  showToast('Jadwal shift berhasil dihapus dari roster');
                }}
                className="px-3.5 py-2 rounded-xl border border-red-200 text-red-600 text-xs font-bold hover:bg-red-50 cursor-pointer"
              >
                Hapus Jadwal
              </button>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setSelectedScheduleCard(null);
                    setActiveTab('requests');
                  }}
                  className="px-3.5 py-2 rounded-xl border border-slate-200 text-slate-700 text-xs font-bold hover:bg-slate-100 cursor-pointer"
                >
                  Tukar Shift
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedScheduleCard(null)}
                  className="px-4 py-2 rounded-xl bg-[#001E36] hover:bg-[#002B4D] text-white text-xs font-bold cursor-pointer"
                >
                  Tutup
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: TAMBAH / ATUR JADWAL KASIR */}
      {isAddScheduleModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#001E36]/65 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="bg-white rounded-3xl shadow-2xl border border-slate-200 w-full max-w-md overflow-hidden animate-in zoom-in-95 duration-200">
            <div className="px-6 py-4.5 border-b border-slate-100 flex items-center justify-between bg-slate-50/70">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-8 h-8 rounded-xl bg-[#00529C] text-white flex items-center justify-center font-bold shrink-0 aspect-square">
                  <Plus className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-base font-extrabold text-[#001E36]">Atur Jadwal Kasir</h3>
                  <span className="text-xs text-slate-400">Tambahkan penugasan shift pada roster mingguan</span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsAddScheduleModalOpen(false)}
                className="w-8 h-8 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 flex items-center justify-center cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 space-y-3.5 text-xs">
              {/* Cashier Select */}
              <div>
                <label className="font-bold text-[#001E36] block mb-1">Pilih Kasir</label>
                <select
                  value={newScheduleData.cashierId}
                  onChange={(e) => {
                    const selectedC = cashiers.find((c) => c.id === e.target.value);
                    setNewScheduleData((prev) => ({
                      ...prev,
                      cashierId: e.target.value,
                      cashierName: selectedC ? selectedC.name : prev.cashierName,
                      outletName: selectedC ? selectedC.outletName : prev.outletName,
                    }));
                  }}
                  className="w-full text-xs font-semibold text-[#001E36] bg-slate-50 px-3 py-2.5 rounded-xl border border-slate-200 focus:outline-none focus:bg-white cursor-pointer"
                >
                  {cashiers.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} ({c.outletName.split(' - ')[0]})
                    </option>
                  ))}
                </select>
              </div>

              {/* Day & Shift Type */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-bold text-[#001E36] block mb-1">Hari Kerja</label>
                  <select
                    value={newScheduleData.dayIndex}
                    onChange={(e) => setNewScheduleData((prev) => ({ ...prev, dayIndex: parseInt(e.target.value) }))}
                    className="w-full text-xs font-semibold text-[#001E36] bg-slate-50 px-3 py-2.5 rounded-xl border border-slate-200 focus:outline-none focus:bg-white cursor-pointer"
                  >
                    {scheduleWeekDays.map((d) => (
                      <option key={d.dayIndex} value={d.dayIndex}>
                        {d.dayNameFull} ({d.dayNum} {d.month})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="font-bold text-[#001E36] block mb-1">Tipe Jadwal</label>
                  <select
                    value={newScheduleData.cardType}
                    onChange={(e) => {
                      const val = e.target.value as any;
                      let title = 'Shift';
                      let subTitle = '07:00 - 15:00';
                      if (val === 'shift_ontime') {
                        title = 'Shift';
                        subTitle = '07:00 - 15:00';
                      } else if (val === 'shift_solid') {
                        title = 'Shift';
                        subTitle = '14:30 - 22:00';
                      } else if (val === 'out_orange') {
                        title = `${newScheduleData.cashierName.split(' ')[0]} Out`;
                        subTitle = 'All day';
                      } else if (val === 'ooo_peach') {
                        title = `${newScheduleData.cashierName.split(' ')[0]} OOO`;
                        subTitle = '09:00 - 12:00';
                      } else if (val === 'holiday_green') {
                        title = 'Seasoned Holiday';
                        subTitle = 'All day';
                      } else if (val === 'shift_late') {
                        title = 'Shift';
                        subTitle = '14:30 - 22:00';
                      }
                      setNewScheduleData((prev) => ({
                        ...prev,
                        cardType: val,
                        title,
                        subTitle,
                      }));
                    }}
                    className="w-full text-xs font-semibold text-[#001E36] bg-slate-50 px-3 py-2.5 rounded-xl border border-slate-200 focus:outline-none focus:bg-white cursor-pointer"
                  >
                    <option value="shift_ontime">Shift On Time (Lavender)</option>
                    <option value="shift_solid">Shift Reguler (Biru)</option>
                    <option value="out_orange">Izin Keluar / Out (Orange)</option>
                    <option value="ooo_peach">Izin Cuti / OOO (Peach)</option>
                    <option value="holiday_green">Libur Terjadwal (Hijau)</option>
                    <option value="shift_late">Shift Terlambat (Merah)</option>
                  </select>
                </div>
              </div>

              {/* Shift Hours */}
              <div>
                <label className="font-bold text-[#001E36] block mb-1">Jam / Durasi Kerja</label>
                <input
                  type="text"
                  value={newScheduleData.subTitle}
                  onChange={(e) => setNewScheduleData((prev) => ({ ...prev, subTitle: e.target.value }))}
                  placeholder="Contoh: 07:00 - 15:00 atau All day"
                  className="w-full text-xs font-medium text-[#001E36] bg-slate-50 px-3 py-2.5 rounded-xl border border-slate-200 focus:outline-none focus:bg-white"
                />
              </div>

              {/* Notes */}
              <div>
                <label className="font-bold text-[#001E36] block mb-1">Catatan Tambahan (Opsional)</label>
                <input
                  type="text"
                  value={newScheduleData.notes}
                  onChange={(e) => setNewScheduleData((prev) => ({ ...prev, notes: e.target.value }))}
                  placeholder="Contoh: Penggantian sementara, pelatihan, dll."
                  className="w-full text-xs font-medium text-[#001E36] bg-slate-50 px-3 py-2.5 rounded-xl border border-slate-200 focus:outline-none focus:bg-white"
                />
              </div>
            </div>

            <div className="px-6 py-4 border-t border-slate-100 flex items-center justify-between bg-slate-50/70">
              <button
                type="button"
                onClick={() => setIsAddScheduleModalOpen(false)}
                className="px-4 py-2 rounded-xl border border-slate-200 text-slate-700 text-xs font-bold hover:bg-slate-100 cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={() => {
                  const matchedCashier = cashiers.find((c) => c.id === newScheduleData.cashierId) || cashiers[0];
                  const newCard: ScheduleCardItem = {
                    id: `sc-${Date.now()}`,
                    cashierId: newScheduleData.cashierId,
                    cashierName: matchedCashier.name,
                    outletName: matchedCashier.outletName,
                    dayIndex: newScheduleData.dayIndex,
                    cardType: newScheduleData.cardType,
                    title: newScheduleData.title || 'Shift',
                    subTitle: newScheduleData.subTitle || '07:00 - 15:00',
                    statusLabel:
                      newScheduleData.cardType === 'shift_ontime'
                        ? 'On time'
                        : newScheduleData.cardType === 'shift_late'
                        ? 'Late'
                        : undefined,
                    dotColor:
                      newScheduleData.cardType === 'shift_ontime'
                        ? 'green'
                        : newScheduleData.cardType === 'shift_late'
                        ? 'red'
                        : undefined,
                    notes: newScheduleData.notes,
                  };
                  setScheduleCards((prev) => [...prev, newCard]);
                  setIsAddScheduleModalOpen(false);
                  showToast(`Jadwal baru berhasil ditambahkan untuk ${matchedCashier.name}`);
                }}
                className="px-4 py-2 rounded-xl bg-[#00529C] hover:bg-[#00427D] text-white text-xs font-bold shadow-xs cursor-pointer"
              >
                Simpan ke Roster
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: DETAIL ROTA SHIFT CARD */}
      {selectedRotaCard && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#001E36]/65 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="bg-white rounded-3xl shadow-2xl border border-slate-200 w-full max-w-md overflow-hidden animate-in zoom-in-95 duration-200">
            <div className="px-6 py-4.5 border-b border-slate-100 flex items-center justify-between bg-slate-50/70">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-xl bg-teal-600 text-white flex items-center justify-center font-bold">
                  <Clock className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-base font-extrabold text-[#001E36]">Detail Pemantauan Shift</h3>
                  <span className="text-xs text-slate-400">Pemeriksaan absensi dan status penugasan</span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedRotaCard(null)}
                className="w-8 h-8 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 flex items-center justify-center cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 space-y-4 text-xs">
              {/* Member & Outlet Box */}
              <div className="p-3.5 bg-slate-50 rounded-2xl border border-slate-100 flex items-center justify-between">
                <div>
                  <div className="text-[10px] font-extrabold text-slate-400 uppercase tracking-wider">Kasir</div>
                  <div className="text-sm font-black text-[#001E36] mt-0.5">{selectedRotaCard.cashierName}</div>
                  <div className="text-xs text-slate-500 font-medium">{selectedRotaCard.outletName}</div>
                </div>
                <div className="text-right">
                  <div className="text-[10px] font-extrabold text-slate-400 uppercase tracking-wider">Tipe</div>
                  <span
                    className={`inline-block mt-1 px-2.5 py-0.5 rounded-md font-bold text-[11px] ${
                      selectedRotaCard.cardStyle === 'amber_leave'
                        ? 'bg-amber-100 text-amber-800'
                        : selectedRotaCard.cardStyle === 'warning_unclosed'
                        ? 'bg-amber-100 text-amber-900'
                        : selectedRotaCard.cardStyle === 'danger_discrepancy'
                        ? 'bg-rose-100 text-rose-700'
                        : selectedRotaCard.cardStyle === 'blue_active'
                        ? 'bg-blue-100 text-blue-900'
                        : 'bg-teal-100 text-teal-800'
                    }`}
                  >
                    {selectedRotaCard.leaveTypeLabel || selectedRotaCard.shiftName}
                  </span>
                </div>
              </div>

              {/* Day & Time Range */}
              <div className="grid grid-cols-2 gap-3">
                <div className="p-3 bg-slate-50 rounded-xl border border-slate-100">
                  <span className="text-[10px] font-bold text-slate-400 uppercase block">Hari Kerja</span>
                  <span className="text-xs font-black text-[#001E36] mt-1 block">
                    {scheduleWeekDays[selectedRotaCard.dayIndex]?.dayNameFull},{' '}
                    {scheduleWeekDays[selectedRotaCard.dayIndex]?.dayNum}{' '}
                    {scheduleWeekDays[selectedRotaCard.dayIndex]?.month} 2026
                  </span>
                </div>
                <div className="p-3 bg-slate-50 rounded-xl border border-slate-100">
                  <span className="text-[10px] font-bold text-slate-400 uppercase block">Jadwal / Waktu</span>
                  <span className="text-xs font-black text-[#001E36] mt-1 block font-mono">
                    {selectedRotaCard.timeRange}
                  </span>
                </div>
              </div>

              {selectedRotaCard.discrepancyNote && (
                <div className="p-3 bg-rose-50/80 rounded-xl border border-rose-200/80 text-xs text-rose-900">
                  <span className="font-extrabold block mb-0.5">Catatan Masalah Shift:</span>
                  <span>{selectedRotaCard.discrepancyNote}</span>
                </div>
              )}
            </div>

            <div className="px-6 py-4 border-t border-slate-100 flex items-center justify-between bg-slate-50/70">
              <button
                type="button"
                onClick={() => {
                  const cardId = selectedRotaCard.id;
                  setRotaShiftItems((prev) => prev.filter((c) => c.id !== cardId));
                  setSelectedRotaCard(null);
                  showToast('Shift berhasil dihapus dari pemantauan');
                }}
                className="px-3.5 py-2 rounded-xl border border-red-200 text-red-600 text-xs font-bold hover:bg-red-50 cursor-pointer"
              >
                Hapus
              </button>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setSelectedRotaCard(null);
                    setActiveTab('requests');
                  }}
                  className="px-3.5 py-2 rounded-xl border border-slate-200 text-slate-700 text-xs font-bold hover:bg-slate-100 cursor-pointer"
                >
                  Tukar Shift
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedRotaCard(null)}
                  className="px-4 py-2 rounded-xl bg-[#001E36] hover:bg-[#002B4D] text-white text-xs font-bold cursor-pointer"
                >
                  Tutup
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: ADD SCHEDULE (ROTA MODAL) */}
      {isAddManualShiftModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#001E36]/65 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="bg-white rounded-3xl shadow-2xl border border-slate-200 w-full max-w-md overflow-hidden animate-in zoom-in-95 duration-200">
            <div className="px-6 py-4.5 border-b border-slate-100 flex items-center justify-between bg-slate-50/70">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-8 h-8 rounded-xl bg-[#00529C] text-white flex items-center justify-center font-bold shrink-0 aspect-square">
                  <Plus className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-base font-extrabold text-[#001E36]">Tambah Shift Manual Kasir</h3>
                  <span className="text-xs text-slate-400">Catat penugasan shift kasir pada Rota Board</span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsAddManualShiftModalOpen(false)}
                className="w-8 h-8 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 flex items-center justify-center cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 space-y-3.5 text-xs">
              {/* Cashier Select */}
              <div>
                <label className="font-bold text-[#001E36] block mb-1">Kasir</label>
                <select
                  value={newManualShiftData.cashierId}
                  onChange={(e) => setNewManualShiftData((prev) => ({ ...prev, cashierId: e.target.value }))}
                  className="w-full text-xs font-semibold text-[#001E36] bg-slate-50 px-3 py-2.5 rounded-xl border border-slate-200 focus:outline-none focus:bg-white cursor-pointer"
                >
                  {cashiers.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} ({c.outletName.split(' - ')[0]})
                    </option>
                  ))}
                </select>
              </div>

              {/* Day & Shift Type */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-bold text-[#001E36] block mb-1">Hari</label>
                  <select
                    value={newManualShiftData.dayIndex}
                    onChange={(e) => setNewManualShiftData((prev) => ({ ...prev, dayIndex: parseInt(e.target.value) }))}
                    className="w-full text-xs font-semibold text-[#001E36] bg-slate-50 px-3 py-2.5 rounded-xl border border-slate-200 focus:outline-none focus:bg-white cursor-pointer"
                  >
                    {scheduleWeekDays.map((d) => (
                      <option key={d.dayIndex} value={d.dayIndex}>
                        {d.dayNameFull} ({d.dayNum} {d.month})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="font-bold text-[#001E36] block mb-1">Tipe Rota</label>
                  <select
                    value={newManualShiftData.cardStyle}
                    onChange={(e) => {
                      const val = e.target.value as any;
                      let shiftName = 'Shift Pagi';
                      let timeRange = '07:00 WIB → 15:00 WIB';
                      if (val === 'amber_leave') {
                        shiftName = 'Libur Terjadwal';
                        timeRange = 'Sepanjang Hari';
                      } else if (val === 'blue_active') {
                        shiftName = 'Shift Berjalan';
                        timeRange = '07:00 WIB → Sedang Berjalan';
                      }
                      setNewManualShiftData((prev) => ({
                        ...prev,
                        cardStyle: val,
                        shiftName,
                        timeRange,
                      }));
                    }}
                    className="w-full text-xs font-semibold text-[#001E36] bg-slate-50 px-3 py-2.5 rounded-xl border border-slate-200 focus:outline-none focus:bg-white cursor-pointer"
                  >
                    <option value="teal_working">Shift Reguler (Border Teal)</option>
                    <option value="blue_active">Shift Aktif (Border Biru)</option>
                    <option value="amber_leave">Izin / Cuti / Off (Border Amber)</option>
                    <option value="warning_unclosed">Belum Ditutup (Border Kuning)</option>
                    <option value="danger_discrepancy">Selisih Kas (Border Merah)</option>
                  </select>
                </div>
              </div>

              {/* Shift Name & Time Range */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-bold text-[#001E36] block mb-1">Nama Shift</label>
                  <input
                    type="text"
                    value={newManualShiftData.shiftName}
                    onChange={(e) => setNewManualShiftData((prev) => ({ ...prev, shiftName: e.target.value }))}
                    placeholder="Contoh: Shift Pagi"
                    className="w-full text-xs font-medium text-[#001E36] bg-slate-50 px-3 py-2.5 rounded-xl border border-slate-200 focus:outline-none focus:bg-white"
                  />
                </div>
                <div>
                  <label className="font-bold text-[#001E36] block mb-1">Jam / Durasi</label>
                  <input
                    type="text"
                    value={newManualShiftData.timeRange}
                    onChange={(e) => setNewManualShiftData((prev) => ({ ...prev, timeRange: e.target.value }))}
                    placeholder="Contoh: 07:00 → 15:00"
                    className="w-full text-xs font-medium text-[#001E36] bg-slate-50 px-3 py-2.5 rounded-xl border border-slate-200 focus:outline-none focus:bg-white"
                  />
                </div>
              </div>

              {/* Notes */}
              <div>
                <label className="font-bold text-[#001E36] block mb-1">Catatan Tambahan</label>
                <input
                  type="text"
                  value={newManualShiftData.notes}
                  onChange={(e) => setNewManualShiftData((prev) => ({ ...prev, notes: e.target.value }))}
                  placeholder="Catatan penugasan opsional"
                  className="w-full text-xs font-medium text-[#001E36] bg-slate-50 px-3 py-2.5 rounded-xl border border-slate-200 focus:outline-none focus:bg-white"
                />
              </div>
            </div>

            <div className="px-6 py-4 border-t border-slate-100 flex items-center justify-between bg-slate-50/70">
              <button
                type="button"
                onClick={() => setIsAddManualShiftModalOpen(false)}
                className="px-4 py-2 rounded-xl border border-slate-200 text-slate-700 text-xs font-bold hover:bg-slate-100 cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={() => {
                  const matchedC = cashiers.find((c) => c.id === newManualShiftData.cashierId) || cashiers[0];
                  const newRota: RotaShiftItem = {
                    id: `rota-${Date.now()}`,
                    cashierId: newManualShiftData.cashierId,
                    cashierName: matchedC.name,
                    outletName: matchedC.outletName,
                    shiftName: newManualShiftData.shiftName,
                    dayIndex: newManualShiftData.dayIndex,
                    timeRange: newManualShiftData.timeRange,
                    cardStyle: newManualShiftData.cardStyle,
                    leaveTypeLabel: newManualShiftData.cardStyle === 'amber_leave' ? 'Izin / Cuti Terjadwal' : undefined,
                    statusBadge: newManualShiftData.cardStyle === 'teal_working' ? 'Terjadwal' : undefined,
                  };
                  setRotaShiftItems((prev) => [...prev, newRota]);
                  setIsAddManualShiftModalOpen(false);
                  showToast(`Shift baru berhasil ditambahkan untuk ${matchedC.name}`);
                }}
                className="px-4 py-2 rounded-xl bg-[#00529C] hover:bg-[#00427D] text-white text-xs font-bold shadow-xs cursor-pointer"
              >
                Simpan Jadwal Shift
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
