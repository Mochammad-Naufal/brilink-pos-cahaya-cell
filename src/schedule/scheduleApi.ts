import { apiJson } from '../auth/api.ts';

export interface ShiftTemplate { id: string; name: string; startTime: string; endTime: string; crossesMidnight: boolean; isActive: boolean }
export type AssignmentStatus = 'PRESENT' | 'LATE' | 'ABSENT' | 'WAITING' | 'UPCOMING';
export interface Assignment {
  id: string; cashierUserId: string; cashierName: string; username: string; name: string; workDate: string;
  startAt: string; endAt: string; source: 'SCHEDULE' | 'AD_HOC'; note: string | null; status: AssignmentStatus;
  checkedInAt: string | null; lateMinutes: number; shiftId: string | null; shiftStatus: 'OPEN' | 'CLOSED' | null; closeType: 'MANUAL' | 'AUTO' | null;
}
export type DayOffKind = 'LIBUR' | 'CUTI' | 'SAKIT' | 'IZIN';
export interface DayOff { id: string; cashierUserId: string; cashierName: string; date: string; kind: DayOffKind; note: string | null }
export type TodayStatus = AssignmentStatus | 'DAY_OFF' | 'NO_SCHEDULE';
export interface CashierOverview {
  id: string; username: string; fullName: string; phone: string | null; accountStatus: 'ACTIVE' | 'INACTIVE' | 'LOCKED'; joinedAt: string;
  next: { name: string; startAt: string; endAt: string } | null;
  todayStatus: TodayStatus; todayDayOff: DayOffKind | null;
  lastShift: { openedAt: string; closedAt: string | null; status: 'OPEN' | 'CLOSED'; closeType: 'MANUAL' | 'AUTO' } | null;
  pendingReview: number;
  /** Sisa tanggungan selisih yang belum diganti atau dibebaskan. */
  debtRemaining: number;
  transactionCount: number; photo: string | null; resetRequestedAt: string | null;
}
type ReviewStatus = 'NOT_REVIEWED' | 'REVIEWED' | 'RESOLVED';
/** Hitungan satu kas/rekening saat buka atau tutup shift. */
export interface ShiftCountLine { name: string; expected: number; actual: number; variance: number; note: string | null }
export interface CashierShift {
  id: string; openedAt: string; closedAt: string | null; status: 'OPEN' | 'CLOSED'; closeType: 'MANUAL' | 'AUTO'; openingCash: number;
  /** Saat tutup shift. */
  hasVariance: boolean; reviewStatus: ReviewStatus; variance: number | null; closing: ShiftCountLine[] | null;
  /** Saat buka shift; null untuk shift sebelum kasir menghitung sendiri. */
  hasOpeningVariance: boolean; openingReviewStatus: ReviewStatus; openingVariance: number | null; opening: ShiftCountLine[] | null;
}
export const KIND_LABEL: Record<DayOffKind, string> = { LIBUR: 'Libur', CUTI: 'Cuti', SAKIT: 'Sakit', IZIN: 'Izin' };
export interface AttendanceSummary { cashierUserId: string; cashierName: string; scheduled: number; present: number; late: number; absent: number; totalLateMinutes: number }

export const scheduleApi = {
  templates: () => apiJson<ShiftTemplate[]>('/owner/shift-templates'),
  createTemplate: (b: { name: string; startTime: string; endTime: string }) => apiJson<ShiftTemplate>('/owner/shift-templates', { method: 'POST', body: b }),
  updateTemplate: (id: string, b: Partial<{ name: string; startTime: string; endTime: string; isActive: boolean }>) =>
    apiJson<ShiftTemplate>(`/owner/shift-templates/${id}`, { method: 'PATCH', body: b }),
  setPhoto: (cashierId: string, image: string) => apiJson<{ id: string }>(`/owner/cashiers/${cashierId}/photo`, { method: 'PUT', body: { image } }),
  deletePhoto: (cashierId: string) => apiJson<{ id: string }>(`/owner/cashiers/${cashierId}/photo`, { method: 'DELETE' }),
  cashierShifts: (cashierId: string, offset = 0) => apiJson<{ hasMore: boolean; shifts: CashierShift[] }>(`/owner/cashiers/${cashierId}/shifts?offset=${offset}`),
  cashiersOverview: () => apiJson<{ today: string; cashiers: CashierOverview[] }>('/owner/cashiers-overview'),
  schedule: (from: string, to: string, cashierUserId?: string) =>
    apiJson<{ assignments: Assignment[] }>(`/owner/schedule?from=${from}&to=${to}${cashierUserId ? `&cashierUserId=${cashierUserId}` : ''}`),
  dayOffs: (from: string, to: string, cashierUserId?: string) =>
    apiJson<{ dayOffs: DayOff[] }>(`/owner/day-offs?from=${from}&to=${to}${cashierUserId ? `&cashierUserId=${cashierUserId}` : ''}`),
  createDayOffs: (b: { cashierUserId: string; dates: string[]; kind: DayOffKind; note?: string }) =>
    apiJson<{ created: number }>('/owner/day-offs', { method: 'POST', body: b }),
  deleteDayOff: (id: string) => apiJson<{ id: string }>(`/owner/day-offs/${id}`, { method: 'DELETE' }),
  assign: (b: { cashierUserId: string; templateId: string; dates: string[] }) =>
    apiJson<{ created: number }>('/owner/schedule/assignments', { method: 'POST', body: b }),
  cancel: (id: string) => apiJson<{ id: string }>(`/owner/schedule/assignments/${id}`, { method: 'DELETE' }),
  adHoc: (b: { cashierUserId: string; durationMinutes: number; note: string }) =>
    apiJson<{ id: string; startAt: string; endAt: string }>('/owner/schedule/ad-hoc', { method: 'POST', body: b }),
  attendance: (from: string, to: string, cashierUserId?: string) =>
    apiJson<{ items: Assignment[]; dayOffs: DayOff[]; summary: AttendanceSummary[] }>(`/owner/attendance?from=${from}&to=${to}${cashierUserId ? `&cashierUserId=${cashierUserId}` : ''}`),
};

export const STATUS_LABEL: Record<AssignmentStatus, string> = { PRESENT: 'Hadir', LATE: 'Telat', ABSENT: 'Tidak hadir', WAITING: 'Menunggu absen', UPCOMING: 'Mendatang' };
export const STATUS_CLS: Record<AssignmentStatus, string> = {
  PRESENT: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  LATE: 'bg-amber-50 text-amber-700 border-amber-200',
  ABSENT: 'bg-red-50 text-red-700 border-red-200',
  WAITING: 'bg-sky-50 text-sky-700 border-sky-200',
  UPCOMING: 'bg-slate-50 text-slate-600 border-slate-200',
};
/** "07.00" (Jakarta) dari ISO. */
export const hm = (iso: string) => new Date(iso).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: 'Asia/Jakarta' });
