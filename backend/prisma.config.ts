import { defineConfig } from 'prisma/config';

try {
  process.loadEnvFile();
} catch {
  // .env tidak wajib (mis. di CI)
}

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: { path: 'prisma/migrations' },
  datasource: {
    // Migrasi memakai koneksi langsung (bukan pooled).
    url: process.env.DIRECT_URL ?? process.env.DATABASE_URL ?? '',
  },
});
