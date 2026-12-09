import { type INestApplication, StandardSchemaValidationPipe } from '@nestjs/common';
import cookieParser from 'cookie-parser';

/**
 * Pengaturan aplikasi yang dipakai bersama oleh main.ts dan pengujian e2e,
 * supaya uji berjalan dengan konfigurasi yang sama seperti aplikasi asli.
 */
export function configureApp(app: INestApplication): void {
  app.setGlobalPrefix('api/v1');
  app.use(cookieParser());
  // Hanya parameter yang menyebutkan schema (zod) yang divalidasi; sisanya lewat apa adanya.
  app.useGlobalPipes(new StandardSchemaValidationPipe());
}
