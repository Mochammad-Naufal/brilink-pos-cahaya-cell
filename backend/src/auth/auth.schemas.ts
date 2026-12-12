import { z } from 'zod';

export const loginSchema = z.strictObject({
  username: z.string().trim().min(1, 'Username wajib diisi').max(64),
  password: z.string().min(1, 'Password wajib diisi').max(200),
});
export type LoginDto = z.infer<typeof loginSchema>;

export const forgotPasswordSchema = z.strictObject({
  username: z.string().trim().min(1, 'Username wajib diisi').max(64),
});
export type ForgotPasswordDto = z.infer<typeof forgotPasswordSchema>;

/** bcrypt hanya membaca 72 byte pertama, jadi batas dihitung dalam byte, bukan karakter. */
const newPassword = z
  .string()
  .min(10, 'Password baru minimal 10 karakter')
  .refine((v) => Buffer.byteLength(v, 'utf8') <= 72, 'Password baru terlalu panjang (maksimal 72 byte)');

export const changePasswordSchema = z
  .strictObject({
    currentPassword: z.string().min(1, 'Password saat ini wajib diisi').max(200),
    newPassword,
  })
  .refine((v) => v.currentPassword !== v.newPassword, {
    path: ['newPassword'],
    message: 'Password baru harus berbeda dari password saat ini',
  });
export type ChangePasswordDto = z.infer<typeof changePasswordSchema>;
