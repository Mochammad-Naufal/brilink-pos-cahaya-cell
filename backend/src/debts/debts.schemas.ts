import { z } from 'zod';

const text = z.string().trim().max(300).optional();

/** PAID = diganti kasir ke accountId; SALARY = dipotong gaji, dibebankan ke categoryId; WAIVED = dibebaskan (alasan wajib). */
export const settleSchema = z
  .strictObject({
    idempotencyKey: z.uuid('Kunci penyelesaian tidak valid'),
    method: z.enum(['PAID', 'SALARY', 'WAIVED']),
    amount: z.number().int('Nominal harus bilangan bulat').min(1, 'Nominal harus lebih dari 0').max(10_000_000_000_000, 'Nominal terlalu besar'),
    accountId: z.uuid('Kas atau rekening tidak valid').optional(),
    categoryId: z.uuid('Kategori tidak valid').optional(),
    note: text,
  })
  .superRefine((v, ctx) => {
    const bad = (path: string, message: string) => ctx.addIssue({ code: 'custom', path: [path], message });
    if ((v.method === 'PAID') !== !!v.accountId) bad('accountId', v.accountId ? 'Kas atau rekening hanya diisi bila uangnya diganti kasir.' : 'Pilih ke mana uang pengganti dimasukkan.');
    if ((v.method === 'SALARY') !== !!v.categoryId) bad('categoryId', v.categoryId ? 'Kategori hanya diisi untuk potong gaji.' : 'Pilih kategori pengeluaran gaji.');
    if (v.method === 'WAIVED' && !v.note) bad('note', 'Isi alasan membebaskan tanggungan.');
  });
export type SettleDto = z.infer<typeof settleSchema>;

export const reverseSettlementSchema = z.strictObject({ reason: z.string().trim().min(1, 'Isi alasan pembatalan.').max(300) });
export type ReverseSettlementDto = z.infer<typeof reverseSettlementSchema>;

export const respondSchema = z.strictObject({ response: z.enum(['ACKNOWLEDGED', 'OBJECTED']), note: text })
  .refine((v) => v.response === 'ACKNOWLEDGED' || !!v.note, { path: ['note'], message: 'Tulis alasan keberatan Anda.' });
export type RespondDto = z.infer<typeof respondSchema>;
