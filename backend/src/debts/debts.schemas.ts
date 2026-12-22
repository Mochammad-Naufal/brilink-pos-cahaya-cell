import { z } from 'zod';

const text = z.string().trim().max(300).optional();

/** PAID = diganti kasir ke accountId; WAIVED = dibebaskan (alasan wajib). Potong gaji lewat rencana potongan, lalu lunas saat gaji dibayar. */
export const settleSchema = z
  .strictObject({
    idempotencyKey: z.uuid('Kunci penyelesaian tidak valid'),
    method: z.enum(['PAID', 'WAIVED']),
    amount: z.number().int('Nominal harus bilangan bulat').min(1, 'Nominal harus lebih dari 0').max(10_000_000_000_000, 'Nominal terlalu besar'),
    accountId: z.uuid('Kas atau rekening tidak valid').optional(),
    note: text,
  })
  .superRefine((v, ctx) => {
    const bad = (path: string, message: string) => ctx.addIssue({ code: 'custom', path: [path], message });
    if ((v.method === 'PAID') !== !!v.accountId) bad('accountId', v.accountId ? 'Kas atau rekening hanya diisi bila uangnya diganti kasir.' : 'Pilih ke mana uang pengganti dimasukkan.');
    if (v.method === 'WAIVED' && !v.note) bad('note', 'Isi alasan membebaskan tanggungan.');
  });
export type SettleDto = z.infer<typeof settleSchema>;

/** Nominal yang akan dipotong dari gaji berikutnya; 0 membatalkan rencana. */
export const salaryPlanSchema = z.strictObject({ amount: z.number().int('Nominal harus bilangan bulat').min(0, 'Nominal tidak boleh minus').max(10_000_000_000_000, 'Nominal terlalu besar') });
export type SalaryPlanDto = z.infer<typeof salaryPlanSchema>;

export const reverseSettlementSchema = z.strictObject({ reason: z.string().trim().min(1, 'Isi alasan pembatalan.').max(300) });
export type ReverseSettlementDto = z.infer<typeof reverseSettlementSchema>;

export const respondSchema = z.strictObject({ response: z.enum(['ACKNOWLEDGED', 'OBJECTED']), note: text })
  .refine((v) => v.response === 'ACKNOWLEDGED' || !!v.note, { path: ['note'], message: 'Tulis alasan keberatan Anda.' });
export type RespondDto = z.infer<typeof respondSchema>;
