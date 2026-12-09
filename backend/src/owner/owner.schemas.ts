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

export const reviewShiftSchema = z.strictObject({
  status: z.enum(['REVIEWED', 'RESOLVED']),
  note: z.string().trim().max(300).optional(),
});
export type ReviewShiftDto = z.infer<typeof reviewShiftSchema>;
