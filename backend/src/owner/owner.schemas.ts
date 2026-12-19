import { z } from 'zod';

const ymd = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Format tanggal harus YYYY-MM-DD');

/** Rentang laporan yang dipilih Owner di header dashboard. */
export const rangeQuerySchema = z.object({
  period: z.enum(['today', '7d', '30d', 'month', 'custom']).default('7d'),
  from: ymd.optional(),
  to: ymd.optional(),
  outletId: z.string().uuid().optional(),
});
export type RangeQuery = z.infer<typeof rangeQuerySchema>;

/**
 * REVIEWED = tinjauan disimpan, selisih tetap dipantau. RESOLVED = keputusan akhir dan wajib menyebut hasilnya:
 * CASHIER_FAULT (dikonfirmasi sebagai selisih kasir) atau NOT_CASHIER_FAULT (bukan kesalahan kasir; catatan wajib).
 */
export const reviewShiftSchema = z
  .strictObject({
    status: z.enum(['REVIEWED', 'RESOLVED']),
    outcome: z.enum(['CASHIER_FAULT', 'NOT_CASHIER_FAULT']).optional(),
    note: z.string().trim().max(300).optional(),
  })
  .superRefine((v, ctx) => {
    if (v.status === 'RESOLVED' && !v.outcome) ctx.addIssue({ code: 'custom', path: ['outcome'], message: 'Pilih hasil tinjauan: selisih kasir atau bukan kesalahan kasir.' });
    if (v.status === 'REVIEWED' && v.outcome) ctx.addIssue({ code: 'custom', path: ['outcome'], message: 'Hasil hanya diisi saat menandai selesai.' });
    if (v.outcome === 'NOT_CASHIER_FAULT' && !v.note?.trim()) ctx.addIssue({ code: 'custom', path: ['note'], message: 'Isi alasan bahwa ini bukan kesalahan kasir.' });
  });
export type ReviewShiftDto = z.infer<typeof reviewShiftSchema>;
