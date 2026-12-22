import { z } from 'zod';

const text = z.string().trim().max(300).optional();
export const phaseSchema = z.enum(['OPENING', 'CLOSING']);
export type Phase = z.infer<typeof phaseSchema>;

export const requestRecountSchema = z.strictObject({ phase: phaseSchema, message: text });
export type RequestRecountDto = z.infer<typeof requestRecountSchema>;

export const submitRecountSchema = z.strictObject({
  actualBalance: z.number().int('Nominal harus bilangan bulat').min(0, 'Nominal tidak boleh negatif').max(10_000_000_000_000, 'Nominal terlalu besar'),
  note: text,
});
export type SubmitRecountDto = z.infer<typeof submitRecountSchema>;

/** apply = saldo laci disamakan dengan hasil hitung ulang; bila tidak, alasannya wajib. */
export const decideRecountSchema = z.strictObject({ apply: z.boolean(), note: text })
  .refine((v) => v.apply || !!v.note, { path: ['note'], message: 'Isi alasan hasil hitung ulang tidak dipakai.' });
export type DecideRecountDto = z.infer<typeof decideRecountSchema>;
