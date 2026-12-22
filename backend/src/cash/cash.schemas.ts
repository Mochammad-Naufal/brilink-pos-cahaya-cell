import { z } from 'zod';

const rupiah = z.number().int('Nominal harus bilangan bulat').min(0, 'Nominal tidak boleh negatif').max(10_000_000_000_000, 'Nominal terlalu besar');
const text = (max: number) => z.string().trim().max(max, `Maksimal ${max} karakter`).optional();

export const createSafeSchema = z.strictObject({ openingBalance: rupiah });
export type CreateSafeDto = z.infer<typeof createSafeSchema>;

export const createTransferSchema = z.strictObject({
  /** Dibuat sekali per formulir; kirim ulang karena sinyal putus tidak menggandakan pemindahan. */
  idempotencyKey: z.uuid('Kunci pemindahan tidak valid'),
  fromAccountId: z.uuid('Kas asal tidak valid'),
  toAccountId: z.uuid('Kas tujuan tidak valid'),
  amount: rupiah.min(1, 'Nominal harus lebih dari 0'),
  notes: text(300),
});
export type CreateTransferDto = z.infer<typeof createTransferSchema>;

export const submitReconciliationSchema = z.strictObject({
  idempotencyKey: z.uuid('Kunci pencocokan tidak valid'),
  counts: z
    .array(z.strictObject({ accountId: z.uuid('Kas tidak valid'), actualBalance: rupiah }))
    .min(1, 'Isi hasil hitung uang tunai')
    .max(500, 'Terlalu banyak kas dan rekening dalam satu pencocokan'),
  note: text(300),
});
export type SubmitReconciliationDto = z.infer<typeof submitReconciliationSchema>;

export const grantPermitSchema = z.strictObject({
  cashierUserId: z.uuid('Kasir tidak valid'),
  note: text(300),
  validHours: z.number().int().min(1, 'Minimal 1 jam').max(72, 'Maksimal 72 jam').default(24),
});
export type GrantPermitDto = z.infer<typeof grantPermitSchema>;

export const reviewSchema = z.strictObject({ note: text(300) });
export type ReviewDto = z.infer<typeof reviewSchema>;
