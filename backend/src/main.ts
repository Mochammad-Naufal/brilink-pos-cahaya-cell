import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module.js';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { configureApp } from './app.setup.js';
import { configureHosting } from './web-app.js';

// Membaca file .env bila ada. Tanpa .env, nilai bawaan dipakai.
try {
  process.loadEnvFile();
} catch {
  // .env belum dibuat
}

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule);
  if (process.env.NODE_ENV === 'production') configureHosting(app);
  configureApp(app);
  const port = Number(process.env.PORT ?? 3001);
  await app.listen(port);
  console.log(`API berjalan di http://localhost:${port}/api/v1`);
}
await bootstrap();
