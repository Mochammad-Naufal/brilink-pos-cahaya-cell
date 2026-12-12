import { z } from 'zod';

const kind = z.enum(['INCOME', 'EXPENSE']);
const rupiah = z.number().int('Nominal harus bilangan bulat').min(1, 'Nominal harus lebih dari 0').max(10_000_000_000_000, 'Nominal terlalu besar');
const date = z.iso.date('Tanggal tidak valid');

export const createCategorySchema = z.strictObject({
  kind,
  name: z.string().trim().min(2, 'Nama kategori minimal 2 karakter').max(60, 'Nama kategori maksimal 60 karakter'),
});
export type CreateCategoryDto = z.infer<typeof createCategorySchema>;

export const updateCategorySchema = z
  .strictObject({
    name: z.string().trim().min(2, 'Nama kategori minimal 2 karakter').max(60, 'Nama kategori maksimal 60 karakter').optional(),
    isActive: z.boolean().optional(),
  })
  .refine((v) => v.name !== undefined || v.isActive !== undefined, 'Tidak ada yang diubah');
export type UpdateCategoryDto = z.infer<typeof updateCategorySchema>;

export const createEntrySchema = z.strictObject({
  kind,
  categoryId: z.uuid('Kategori tidak valid'),
  accountId: z.uuid('Rekening tidak valid'),
  amount: rupiah,
  entryDate: date.optional(),
  note: z.string().trim().max(300, 'Catatan maksimal 300 karakter').optional(),
});
export type CreateEntryDto = z.infer<typeof createEntrySchema>;

export const reverseEntrySchema = z.strictObject({
  reason: z.string().trim().min(3, 'Alasan pembatalan minimal 3 karakter').max(300, 'Alasan maksimal 300 karakter'),
});
export type ReverseEntryDto = z.infer<typeof reverseEntrySchema>;

export const periodQuerySchema = z.strictObject({
  from: date,
  to: date,
  kind: kind.optional(),
});
export type PeriodQuery = z.infer<typeof periodQuerySchema>;
