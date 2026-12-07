import type { INestApplication } from '@nestjs/common';

/**
 * Pengaturan aplikasi yang dipakai bersama oleh main.ts dan pengujian e2e,
 * supaya uji berjalan dengan konfigurasi yang sama seperti aplikasi asli.
 * Validasi, cookie sesi, dan pengaturan keamanan ditambahkan di sini pada tahap berikutnya.
 */
export function configureApp(app: INestApplication): void {
  app.setGlobalPrefix('api/v1');
}
