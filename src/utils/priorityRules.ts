import { OwnerActionItem, OwnerActionType } from '../types/dashboard';
import { formatIDR } from '../data/mockData';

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
      const variance = item.variance ?? item.amount ?? 0;
      const formattedVariance = formatIDR(Math.abs(variance));
      const varianceDirection = variance < 0 ? 'kekurangan fisik kas' : 'kelebihan fisik kas';

      return {
        severity: 'high',
        priorityWeight: 3,
        label: 'Tinggi',
        conditionSummary: 'Ditemukan ketidaksesuaian fisik kas saat tutup shift',
        urgencyReason: `Ditemukan ${varianceDirection} sebesar ${formattedVariance} terhadap catatan sistem POS pada rekonsiliasi ${item.shiftName || 'tutup shift'}. Memerlukan audit dan investigasi segera oleh Owner sebelum pembukuan resmi ditutup.`,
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
    // 2. PERMINTAAN TAMBAHAN MODAL KASIR
    // Kondisi A: Saldo laci < batas minimum operasional (Rp 2.000.000) -> TINGGI
    // Kondisi B: Saldo laci >= batas minimum (antisipatif normal) -> SEDANG
    // -----------------------------------------------------------------
    case 'modal_request': {
      const currentCash = item.systemCash ?? item.actualCash ?? 0;
      const minThreshold = settings.minCashDrawerThreshold;
      const isUnderThreshold = currentCash < minThreshold;
      const requestedAmt = item.requestedAmount ?? item.amount ?? 0;

      if (isUnderThreshold) {
        const deficit = minThreshold - currentCash;
        return {
          severity: 'high',
          priorityWeight: 3,
          label: 'Tinggi',
          conditionSummary: 'Saldo kas laci di bawah batas minimum dan berpotensi mengganggu pelayanan',
          urgencyReason: `Saldo kas laci saat ini (${formatIDR(currentCash)}) berada di bawah batas minimum operasional (${formatIDR(minThreshold)}) dengan defisit ${formatIDR(deficit)}. Kasir berisiko kehabisan uang tunai untuk melayani penarikan tunai nasabah.`,
          factors: {
            currentCash,
            thresholdMin: minThreshold,
            cashDeficit: deficit,
            isUnderThreshold: true
          },
          slaInfo: {
            slaTargetMinutes: settings.slaThresholdMinutes.high,
            isOverdue: false
          }
        };
      }

      return {
        severity: 'medium',
        priorityWeight: 2,
        label: 'Sedang',
        conditionSummary: 'Pengajuan modal kerja dalam kondisi operasional normal',
        urgencyReason: `Pengajuan tambahan modal kasir sebesar ${formatIDR(requestedAmt)} diajukan untuk antisipasi transaksi mendatang. Saldo kas laci saat ini (${formatIDR(currentCash)}) masih memenuhi batas aman operasional.`,
        factors: {
          currentCash,
          thresholdMin: minThreshold,
          isUnderThreshold: false
        },
        slaInfo: {
          slaTargetMinutes: settings.slaThresholdMinutes.medium,
          isOverdue: false
        }
      };
    }

    // -----------------------------------------------------------------
    // 3. PERMINTAAN KOREKSI TRANSAKSI
    // Kondisi A: Selisih nominal koreksi >= Rp 1.000.000 -> TINGGI
    // Kondisi B: Selisih nominal koreksi < Rp 1.000.000 -> SEDANG
    // -----------------------------------------------------------------
    case 'tx_correction': {
      const originalAmount = item.amount ?? 0;
      const correctedAmount = item.requestedAmount ?? 0;
      const delta = Math.abs(originalAmount - correctedAmount);
      const isSignificant = delta >= settings.largeAmountThreshold;

      if (isSignificant) {
        return {
          severity: 'high',
          priorityWeight: 3,
          label: 'Tinggi',
          conditionSummary: 'Koreksi transaksi berdampak signifikan terhadap pencatatan dan saldo',
          urgencyReason: `Pengajuan koreksi nominal transaksi ${item.serviceName || 'layanan'} melibatkan selisih finansial signifikan sebesar ${formatIDR(delta)} (${formatIDR(originalAmount)} → ${formatIDR(correctedAmount)}). Memerlukan otorisasi Owner untuk penyesuaian mutasi saldo.`,
          factors: {
            correctionDelta: delta,
            category: item.serviceName
          },
          slaInfo: {
            slaTargetMinutes: settings.slaThresholdMinutes.high,
            isOverdue: false
          }
        };
      }

      return {
        severity: 'medium',
        priorityWeight: 2,
        label: 'Sedang',
        conditionSummary: 'Koreksi transaksi administratif dengan selisih nominal minor',
        urgencyReason: `Pengajuan koreksi data administratif transaksi ${item.serviceName || ''} (${formatIDR(originalAmount)} → ${formatIDR(correctedAmount)}, selisih ${formatIDR(delta)}). Tidak menimbulkan gangguan likuiditas kas besar.`,
        factors: {
          correctionDelta: delta,
          category: item.serviceName
        },
        slaInfo: {
          slaTargetMinutes: settings.slaThresholdMinutes.medium,
          isOverdue: false
        }
      };
    }

    // -----------------------------------------------------------------
    // 5. PERMINTAAN PENGHAPUSAN / PEMBATALAN TRANSAKSI (VOID)
    // Kondisi: Transaksi ganda / kegagalan switching yang berisiko debit ganda
    // Urgensi: SEDANG (Perlu verifikasi mutasi rekening pihak ketiga)
    // -----------------------------------------------------------------
    case 'tx_deletion': {
      const amount = item.amount ?? 0;
      const isLargeVoid = amount >= settings.largeAmountThreshold;

      return {
        severity: isLargeVoid ? 'high' : 'medium',
        priorityWeight: isLargeVoid ? 3 : 2,
        label: isLargeVoid ? 'Tinggi' : 'Sedang',
        conditionSummary: 'Terdapat transaksi ganda atau kegagalan yang memerlukan pemeriksaan pembatalan',
        urgencyReason: `Permintaan pembatalan tiket transaksi ${item.serviceName || ''} sebesar ${formatIDR(amount)} akibat kegagalan host. Memerlukan konfirmasi pembatalan agar saldo buku agen tidak terdebit ganda.`,
        factors: {
          varianceAmount: amount,
          category: item.serviceName
        },
        slaInfo: {
          slaTargetMinutes: isLargeVoid ? settings.slaThresholdMinutes.high : settings.slaThresholdMinutes.medium,
          isOverdue: false
        }
      };
    }

    // -----------------------------------------------------------------
    // 6. PERMINTAAN PENGELUARAN OPERASIONAL KAS LACI
    // Kondisi A: Nilai >= Rp 1.000.000 atau kategori mendesak -> TINGGI
    // Kondisi B: Pengeluaran rutin (perlengkapan, ATK, roll struk EDC) -> RUTIN (LOW)
    // -----------------------------------------------------------------
    case 'expense_request': {
      const amount = item.requestedAmount ?? item.amount ?? 0;
      const category = item.expenseCategory || 'Operasional Toko';
      const isUrgentOrLarge = amount >= settings.largeAmountThreshold || category.toLowerCase().includes('darurat');

      if (isUrgentOrLarge) {
        return {
          severity: 'high',
          priorityWeight: 3,
          label: 'Tinggi',
          conditionSummary: 'Pengeluaran operasional bernilai besar atau kebutuhan mendesak',
          urgencyReason: `Klaim pengeluaran kas laci bernilai signifikan sebesar ${formatIDR(amount)} untuk ${category}. Memerlukan otorisasi langsung Owner sebelum dana kas fisik diserahkan.`,
          factors: {
            varianceAmount: amount,
            category
          },
          slaInfo: {
            slaTargetMinutes: settings.slaThresholdMinutes.high,
            isOverdue: false
          }
        };
      }

      return {
        severity: 'low',
        priorityWeight: 1,
        label: 'Rutin',
        conditionSummary: 'Pengeluaran rutin operasional toko',
        urgencyReason: `Klaim pengeluaran kas laci untuk kebutuhan rutin operasional (${category}: ${formatIDR(amount)}). Tidak menimbulkan gangguan pelayanan mendesak.`,
        factors: {
          varianceAmount: amount,
          category
        },
        slaInfo: {
          slaTargetMinutes: settings.slaThresholdMinutes.low,
          isOverdue: false
        }
      };
    }

    // -----------------------------------------------------------------
    // 7. DEFAULT / FALLBACK CLASSIFICATION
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

