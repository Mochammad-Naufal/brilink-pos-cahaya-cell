import { z } from 'zod';

const rupiah = z.number().int('Nominal harus bilangan bulat').min(0, 'Nominal tidak boleh negatif').max(10_000_000_000_000, 'Nominal terlalu besar');
const text = (max: number) => z.string().trim().max(max).optional();

export const createTransactionSchema = z
  .strictObject({
    /** Dibuat sekali per formulir di layar kasir. Kirim ulang karena sinyal putus tidak menggandakan transaksi. */
    idempotencyKey: z.uuid('Kunci transaksi tidak valid'),
    serviceId: z.uuid('Layanan tidak valid'),
    /** HANDOVER = pelanggan serahkan tunai (alur biasa); SELF_TRANSFER = pelanggan transfer sendiri, hanya fee luar dicatat. */
    mode: z.enum(['HANDOVER', 'SELF_TRANSFER']).default('HANDOVER'),
    principalAccountId: z.uuid('Rekening tidak valid').optional(),
    principalAmount: rupiah.min(1, 'Nominal transaksi harus lebih dari 0'),
    cashSource: z.enum(['OWN_DRAWER', 'MAIN_CASH']).default('OWN_DRAWER'),
    feeMode: z.enum(['STANDARD', 'SPECIAL']).default('STANDARD'),
    specialFee: rupiah.optional(),
    specialFeeNote: text(300),
    feePaymentMethod: z.enum(['CASH', 'TRANSFER']).optional(),
    feeAccountId: z.uuid().optional(),
    refNumber: text(60),
    customerName: text(80),
    customerPhone: text(30),
    destinationAccount: text(60),
    destinationName: text(80),
    notes: text(300),
  })
  .superRefine((v, ctx) => {
    if (v.feeMode === 'SPECIAL') {
      if (v.specialFee === undefined) ctx.addIssue({ code: 'custom', path: ['specialFee'], message: 'Isi nominal fee khusus' });
      if (!v.specialFeeNote) ctx.addIssue({ code: 'custom', path: ['specialFeeNote'], message: 'Catatan wajib diisi untuk fee khusus' });
    }
  });
export type CreateTransactionDto = z.infer<typeof createTransactionSchema>;

export const closeShiftSchema = z.strictObject({
  closings: z
    .array(
      z.strictObject({
        accountId: z.uuid(),
        actualBalance: rupiah,
        note: text(300),
      }),
    )
    .min(1, 'Isi saldo akhir laci dan rekening yang dipakai')
    .max(50),
});
export type CloseShiftDto = z.infer<typeof closeShiftSchema>;

/** Hitungan awal kasir: laci sendiri, dan semua rekening bank/digital bila tidak ada kasir lain yang aktif. */
export const openShiftSchema = z.strictObject({
  counts: z
    .array(z.strictObject({ accountId: z.uuid(), actualBalance: rupiah, note: text(300) }))
    .min(1, 'Isi hasil hitung laci sebelum membuka shift')
    .max(200),
});
export type OpenShiftDto = z.infer<typeof openShiftSchema>;
