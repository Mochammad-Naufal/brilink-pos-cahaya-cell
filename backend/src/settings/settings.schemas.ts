import { z } from 'zod';

/** Rupiah bulat, tanpa pecahan. Batas atas menjaga angka tetap aman sebagai bilangan JavaScript. */
const rupiah = z.number().int('Nominal harus bilangan bulat').min(0, 'Nominal tidak boleh negatif').max(10_000_000_000_000, 'Nominal terlalu besar');
const name = (label: string) => z.string().trim().min(2, `${label} minimal 2 karakter`).max(80, `${label} maksimal 80 karakter`);

const percent = z
  .number()
  .min(0, 'Komisi tidak boleh negatif')
  .max(100, 'Komisi maksimal 100%')
  .refine((v) => Math.abs(Math.round(v * 100) - v * 100) < 1e-6, 'Komisi maksimal 2 angka di belakang koma');

export const feeTierSchema = z.strictObject({
  minAmount: rupiah,
  maxAmount: rupiah.nullable(),
  /** Fee luar: tarif jasa agen, dibayar tunai oleh nasabah. */
  feeAmount: rupiah,
  /** Fee dalam: admin sistem BRI, dipotong dari rekening agen. */
  systemFee: rupiah.default(0),
  /** Komisi BRI untuk agen, persen dari fee dalam. */
  commissionPercent: percent.default(0),
});
export type FeeTierDto = z.infer<typeof feeTierSchema>;

export const settleCommissionSchema = z.strictObject({
  amount: rupiah.min(1, 'Nominal harus lebih dari 0'),
  accountId: z.uuid('Rekening tidak valid'),
  settledOn: z.iso.date('Tanggal tidak valid').optional(),
  note: z.string().trim().max(200).optional(),
});
export type SettleCommissionDto = z.infer<typeof settleCommissionSchema>;

export const feeTiersSchema = z.strictObject({
  tiers: z.array(feeTierSchema).min(1, 'Minimal satu jenjang fee').max(30, 'Maksimal 30 jenjang'),
});
export type FeeTiersDto = z.infer<typeof feeTiersSchema>;

export const createServiceSchema = z.strictObject({
  name: name('Nama layanan'),
  fundFlow: z.enum(['CASH_IN_ACCOUNT_OUT', 'ACCOUNT_IN_CASH_OUT']),
  feeFollowsPrincipalAccount: z.boolean().default(false),
  tiers: z.array(feeTierSchema).min(1, 'Minimal satu jenjang fee').max(30),
});
export type CreateServiceDto = z.infer<typeof createServiceSchema>;

export const updateServiceSchema = z.strictObject({
  name: name('Nama layanan').optional(),
  feeFollowsPrincipalAccount: z.boolean().optional(),
  isActive: z.boolean().optional(),
  sortOrder: z.number().int().min(0).max(1000).optional(),
});
export type UpdateServiceDto = z.infer<typeof updateServiceSchema>;

export const createAccountSchema = z.strictObject({
  category: z.enum(['BANK_ACCOUNT', 'DIGITAL_ACCOUNT']),
  name: name('Nama rekening'),
  institutionName: z.string().trim().max(80).optional(),
  openingBalance: rupiah.default(0),
});
export type CreateAccountDto = z.infer<typeof createAccountSchema>;

export const updateAccountSchema = z.strictObject({
  name: name('Nama rekening').optional(),
  institutionName: z.string().trim().max(80).nullable().optional(),
  isActive: z.boolean().optional(),
});
export type UpdateAccountDto = z.infer<typeof updateAccountSchema>;

export const createCashierSchema = z.strictObject({
  fullName: name('Nama lengkap'),
  username: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9._]{3,32}$/, 'Username 3-32 karakter: huruf kecil, angka, titik, atau garis bawah'),
  phone: z.string().trim().max(30).optional(),
  openingCash: rupiah.default(0),
});
export type CreateCashierDto = z.infer<typeof createCashierSchema>;

export const updateCashierSchema = z.strictObject({
  fullName: name('Nama lengkap').optional(),
  phone: z.string().trim().max(30).nullable().optional(),
  accountStatus: z.enum(['ACTIVE', 'INACTIVE']).optional(),
});
export type UpdateCashierDto = z.infer<typeof updateCashierSchema>;

/** Langkah kedua verifikasi hapus akun: username harus diketik ulang dan dicocokkan di server. */
export const deleteCashierSchema = z.strictObject({ confirmUsername: z.string().trim().min(1, 'Ketik username kasir untuk konfirmasi') });
export type DeleteCashierDto = z.infer<typeof deleteCashierSchema>;
