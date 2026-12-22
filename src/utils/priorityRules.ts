import { OwnerActionItem } from '../types/dashboard';
import { formatIDR } from './format';

// =====================================================================
// KONFIGURASI PARAMETER OPERASIONAL PRIORITAS
// Terpusat & Siap Dikonfigurasi oleh Owner di Masa Mendatang (Requirement 2 & 9)
// =====================================================================

export interface OperationalPrioritySettings {
  /** Ambang batas minimum saldo kas fisik di laci kasir (default: Rp 2.000.000) */
  minCashDrawerThreshold: number;
  /** Ambang batas selisih kas fisik vs sistem yang memicu investigasi prioritas (default: Rp 0) */
  cashVarianceAlertThreshold: number;
  /** Batas nominal transaksi/koreksi/pengeluaran yang tergolong berdampak finansial besar (default: Rp 1.000.000) */
  largeAmountThreshold: number;
  /** Konfigurasi SLA waktu tunggu (dalam menit) untuk kesiapan eskalasi otomatis mendatang */
  slaThresholdMinutes: {
    high: number;    // Batas SLA urgensi Tinggi (e.g. 60 menit)
    medium: number;  // Batas SLA urgensi Sedang (e.g. 180 menit)
    low: number;     // Batas SLA urgensi Rutin (e.g. 360 menit)
  };
}

export const DEFAULT_PRIORITY_SETTINGS: OperationalPrioritySettings = {
  minCashDrawerThreshold: 2000000,
  cashVarianceAlertThreshold: 0,
  largeAmountThreshold: 1000000,
  slaThresholdMinutes: {
    high: 60,
    medium: 180,
    low: 360
  }
};

// =====================================================================
// STRUKTUR HASIL EVALUASI URGENSI SISTEM
// =====================================================================

export type PriorityLevel = 'high' | 'medium' | 'low';

export interface PriorityEvaluationResult {
  /** Tingkat urgensi yang dihasilkan otomatis oleh sistem */
  severity: PriorityLevel;
  /** Bobot prioritas untuk pengurutan: High = 3, Medium = 2, Low = 1 */
  priorityWeight: number;
  /** Label teks urgensi untuk UI */
  label: 'Tinggi' | 'Sedang' | 'Rutin';
  /** Alasan penetapan urgensi yang transparan dan dapat dijelaskan ke Owner */
  urgencyReason: string;
  /** Ringkasan kondisi operasional yang diperiksa */
  conditionSummary: string;
  /** Rincian metrik data pendukung */
  factors?: {
    currentCash?: number;
    thresholdMin?: number;
    cashDeficit?: number;
    varianceAmount?: number;
    correctionDelta?: number;
    category?: string;
    isDispute?: boolean;
    isUnderThreshold?: boolean;
  };
  /** Status SLA waktu tunggu */
  slaInfo?: {
    slaTargetMinutes: number;
    isOverdue: boolean;
  };
}

export interface EnrichedOwnerActionItem extends OwnerActionItem {
  evaluation: PriorityEvaluationResult;
}

// =====================================================================
// MESIN ATURAN URGENSI OTOMATIS (CENTRALIZED PRIORITY RULES ENGINE)
// Developer menentukan aturan, sistem menetapkan urgensi otomatis (Requirement 1 & 2)
// =====================================================================

export function evaluateActionPriority(
  item: OwnerActionItem,
  settings: OperationalPrioritySettings = DEFAULT_PRIORITY_SETTINGS
): PriorityEvaluationResult {
  switch (item.type) {
    // -----------------------------------------------------------------
    // 1. SELISIH KAS LACI TUTUP SHIFT
    // Kondisi: Ditemukan ketidaksesuaian kas saat tutup shift
    // Urgensi: TINGGI (Dampak langsung kerugian kas & rekonsiliasi harian)
    // -----------------------------------------------------------------
    case 'cash_variance': {
      if (item.closeType === 'AUTO') {
        return {
          severity: 'high',
          priorityWeight: 3,
          label: 'Tinggi',
          conditionSummary: 'Kasir tidak menutup shift sampai batas waktu',
          urgencyReason: `${item.shiftName || 'Shift'} ditutup otomatis oleh sistem karena kasir tidak menutupnya. Kas laci belum dihitung fisik, jadi kekurangan atau kelebihan uang belum diketahui. Hitung kas laci dan tinjau.`,
          factors: { category: 'Shift Lupa Ditutup' },
        };
      }
      const variance = item.variance ?? item.amount ?? 0;
      const formattedVariance = formatIDR(Math.abs(variance));
      const varianceDirection = variance < 0 ? 'kekurangan fisik kas' : 'kelebihan fisik kas';

      return {
        severity: 'high',
        priorityWeight: 3,
        label: 'Tinggi',
        conditionSummary: `Hitungan kasir berbeda dari saldo sistem saat ${item.phase === 'OPENING' ? 'buka' : 'tutup'} shift`,
        urgencyReason: `Ditemukan ${varianceDirection} sebesar ${formattedVariance} terhadap catatan sistem POS saat ${item.phase === 'OPENING' ? 'buka' : 'tutup'} ${item.shiftName || 'shift'}. Memerlukan audit dan investigasi segera oleh Owner sebelum pembukuan resmi ditutup.`,
        factors: {
          varianceAmount: variance,
          currentCash: item.actualCash,
          category: 'Selisih Kas Fisik'
        },
        slaInfo: {
          slaTargetMinutes: settings.slaThresholdMinutes.high,
          isOverdue: false
        }
      };
    }

    // -----------------------------------------------------------------
    // 2. DEFAULT / FALLBACK CLASSIFICATION
    // Aturan: Jika informasi belum cukup, gunakan default Sedang dan
    // tandai bahwa klasifikasi masih memerlukan pemeriksaan Owner
    // -----------------------------------------------------------------
    default: {
      return {
        severity: 'medium',
        priorityWeight: 2,
        label: 'Sedang',
        conditionSummary: 'Aktivitas umum memerlukan pemeriksaan data oleh Owner',
        urgencyReason: 'Aktivitas operasional memerlukan verifikasi data langsung oleh Owner (Klasifikasi default sistem: menunggu konfirmasi data lengkap).',
        factors: {},
        slaInfo: {
          slaTargetMinutes: settings.slaThresholdMinutes.medium,
          isOverdue: false
        }
      };
    }
  }
}

// =====================================================================
// HELPER PENGIKAYATAN ITEM DENGAN EVALUASI PRIORITAS
// =====================================================================

export function enrichActionWithPriority(
  item: OwnerActionItem,
  settings: OperationalPrioritySettings = DEFAULT_PRIORITY_SETTINGS
): EnrichedOwnerActionItem {
  const evaluation = evaluateActionPriority(item, settings);
  return {
    ...item,
    severity: evaluation.severity, // Menggantikan severity dengan hasil kalkulasi sistem
    evaluation
  };
}

// =====================================================================
// PENGURUTAN PRIORITAS TERPUSAT (PRIORITY-BASED SORTING)
// Aturan:
// 1. Urgensi Tinggi > Sedang > Rutin
// 2. Jika urgensi sama: Lebih lama menunggu (submittedAt lebih awal) didahulukan
// 3. Jika waktu sama: ID konsisten
// =====================================================================

export function sortActionsByPriority(
  items: (EnrichedOwnerActionItem | OwnerActionItem)[],
  settings: OperationalPrioritySettings = DEFAULT_PRIORITY_SETTINGS
): EnrichedOwnerActionItem[] {
  // 1. Pastikan setiap item telah diperkaya dengan evaluasi otomatis
  const enrichedList: EnrichedOwnerActionItem[] = items.map(it => {
    if ('evaluation' in it && it.evaluation) {
      return it as EnrichedOwnerActionItem;
    }
    return enrichActionWithPriority(it, settings);
  });

  const weightMap: Record<PriorityLevel, number> = {
    high: 3,
    medium: 2,
    low: 1
  };

  return [...enrichedList].sort((a, b) => {
    // Kriteria 1: Tingkat Urgensi (Tinggi > Sedang > Rutin)
    const weightDiff = weightMap[b.severity] - weightMap[a.severity];
    if (weightDiff !== 0) return weightDiff;

    // Kriteria 2: Waktu Menunggu (submittedAt lebih awal = lebih lama menunggu)
    const timeA = a.submittedAt || '';
    const timeB = b.submittedAt || '';
    const timeDiff = timeA.localeCompare(timeB);
    if (timeDiff !== 0) return timeDiff;

    // Kriteria 3: ID konsisten jika waktu sama
    return a.id.localeCompare(b.id);
  });
}

