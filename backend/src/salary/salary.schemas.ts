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
  accountId: z.uuid('Kas atau rekening tidak valid'),
  note: z.string().trim().max(300, 'Catatan maksimal 300 karakter').optional(),
});
export type PaySalaryDto = z.infer<typeof paySalarySchema>;

export const reverseSalarySchema = z.strictObject({ reason: z.string().trim().min(1, 'Isi alasan pembatalan.').max(300) });
export type ReverseSalaryDto = z.infer<typeof reverseSalarySchema>;
