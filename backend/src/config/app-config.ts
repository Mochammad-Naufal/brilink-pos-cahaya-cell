import { z } from 'zod';

/** Token injeksi untuk konfigurasi aplikasi yang sudah divalidasi. */
export const APP_CONFIG = Symbol('APP_CONFIG');

const configSchema = z.object({
  /** Koneksi pooled (aplikasi berjalan). Migrasi memakai DIRECT_URL di prisma.config.ts. */
  DATABASE_URL: z.string().min(1, 'DATABASE_URL belum diisi di backend/.env'),
  /** Kunci penanda tangan access token. Minimal 32 karakter, acak, rahasia. */
  JWT_ACCESS_SECRET: z.string().min(32, 'JWT_ACCESS_SECRET minimal 32 karakter'),
  NODE_ENV: z.string().default('development'),
  DB_POOL_MAX: z.coerce.number().int().positive().default(10),
  /** Umur access token (detik). Pendek, karena disimpan di memori browser. */
  ACCESS_TOKEN_TTL_SECONDS: z.coerce.number().int().positive().default(15 * 60),
  /** Batas mutlak umur sesi (detik). */
  SESSION_MAX_AGE_SECONDS: z.coerce.number().int().positive().default(30 * 24 * 3600),
  /** Sesi kasir mati bila tidak ada aktivitas selama ini (spesifikasi: 8 jam). */
  SESSION_INACTIVITY_SECONDS: z.coerce.number().int().positive().default(8 * 3600),
  /** Sama, untuk Owner: 7 hari, karena dibuka dari HP pribadi dan tidak setiap hari. */
  OWNER_SESSION_INACTIVITY_SECONDS: z.coerce.number().int().positive().default(7 * 24 * 3600),
  /** Jeda penutupan otomatis shift terlewat (menit). 0 = hanya saat halaman dibuka, supaya database gratis bisa tertidur. */
  SHIFT_SWEEP_MINUTES: z.coerce.number().int().min(0).default(5),
  /** Gagal login berturut-turut sebelum akun dikunci sementara. */
  LOGIN_MAX_ATTEMPTS: z.coerce.number().int().positive().default(5),
  LOGIN_LOCK_SECONDS: z.coerce.number().int().positive().default(15 * 60),
  /** Biaya bcrypt. 12 = aman untuk produksi; tes boleh menurunkannya. */
  BCRYPT_COST: z.coerce.number().int().min(4).max(15).default(12),
});

export type AppConfig = z.infer<typeof configSchema> & { COOKIE_SECURE: boolean };

/** Batas tidak aktif (milidetik) menurut peran. Dipakai saat refresh dan di setiap permintaan. */
export const inactivityMs = (config: AppConfig, role: 'OWNER' | 'CASHIER') =>
  (role === 'OWNER' ? config.OWNER_SESSION_INACTIVITY_SECONDS : config.SESSION_INACTIVITY_SECONDS) * 1000;

export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const parsed = configSchema.safeParse(env);
  if (!parsed.success) {
    const detail = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ');
    throw new Error(`Konfigurasi tidak valid: ${detail}`);
  }
  return { ...parsed.data, COOKIE_SECURE: parsed.data.NODE_ENV === 'production' };
}
