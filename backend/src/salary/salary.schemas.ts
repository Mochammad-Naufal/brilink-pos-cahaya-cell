import { z } from 'zod';

const rupiah = z.number().int('Nominal harus bilangan bulat').min(1, 'Nominal harus lebih dari 0').max(1_000_000_000, 'Nominal terlalu besar');
const month = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Bulan tidak valid');

export const setRateSchema = z.strictObject({ amount: rupiah, effectiveMonth: month });
export type SetRateDto = z.infer<typeof setRateSchema>;

export const paySalarySchema = z.strictObject({
  idempotencyKey: z.uuid('Kunci pembayaran tidak valid'),
  period: month,
  /** Gaji bulan itu sebelum potongan. Wajib bercatatan bila berbeda dari nominal yang ditetapkan. */
  grossAmount: rupiah,
  deduction: z.number().int('Potongan harus bilangan bulat').min(0, 'Potongan tidak boleh minus').max(1_000_000_000, 'Potongan terlalu besar'),
  /** Kelebihan gaji bulan lalu yang dipotong sekarang. */
  overpayDeduction: z.number().int('Potongan harus bilangan bulat').min(0, 'Potongan tidak boleh minus').max(1_000_000_000, 'Potongan terlalu besar').default(0),
  accountId: z.uuid('Kas atau rekening tidak valid'),
  note: z.string().trim().max(300, 'Catatan maksimal 300 karakter').optional(),
});
export type PaySalaryDto = z.infer<typeof paySalarySchema>;

/** Dibaca kasir, jadi harus menjelaskan. */
const reason = z.string().trim().min(10, 'Tulis alasan yang jelas, minimal 10 huruf.').max(300, 'Alasan maksimal 300 karakter');

export const correctSalarySchema = z.strictObject({
  idempotencyKey: z.uuid('Kunci koreksi tidak valid'),
  /** Jumlah koreksi yang dilihat Owner saat membuka form; menolak bila sudah ada koreksi lain. */
  expectedCorrections: z.number().int().min(0),
  grossAmount: rupiah,
  deduction: z.number().int('Potongan harus bilangan bulat').min(0, 'Potongan tidak boleh minus').max(1_000_000_000, 'Potongan terlalu besar'),
  handedAmount: z.number().int('Nominal harus bilangan bulat').min(0, 'Nominal tidak boleh minus').max(1_000_000_000, 'Nominal terlalu besar'),
  /** Wajib bila kasir menerima lebih. */
  overpaid: z.enum(['RETURNED_NOW', 'NEXT_SALARY']).optional(),
  /** Wajib bila ada uang yang berpindah sekarang. */
  accountId: z.uuid('Kas atau rekening tidak valid').optional(),
  reason,
});
export type CorrectSalaryDto = z.infer<typeof correctSalarySchema>;

export const seenSalarySchema = z.strictObject({ ids: z.array(z.uuid()).min(1).max(200) });
export type SeenSalaryDto = z.infer<typeof seenSalarySchema>;

export const reverseSalarySchema = z.strictObject({ reason });
export type ReverseSalaryDto = z.infer<typeof reverseSalarySchema>;
