import { SetMetadata } from '@nestjs/common';

export type Role = 'OWNER' | 'CASHIER';

export const IS_PUBLIC = 'auth:public';
export const ROLES = 'auth:roles';
export const ALLOW_PASSWORD_CHANGE = 'auth:allow-password-change';

/** Endpoint terbuka tanpa login (login, refresh, logout, health). */
export const Public = () => SetMetadata(IS_PUBLIC, true);

/** Membatasi endpoint ke peran tertentu. Tanpa dekorator ini, semua pengguna yang sudah login boleh. */
export const Roles = (...roles: Role[]) => SetMetadata(ROLES, roles);

/** Endpoint yang tetap boleh diakses saat pengguna WAJIB ganti sandi (me, ganti sandi). */
export const AllowWhenPasswordChangeRequired = () => SetMetadata(ALLOW_PASSWORD_CHANGE, true);

/** Identitas pengguna yang sudah lolos pemeriksaan, dipasang di request oleh AuthGuard. */
export interface AuthContext {
  userId: string;
  sessionId: string;
  businessId: string;
  outletId: string | null;
  role: Role;
  mustChangePassword: boolean;
}
