import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module.js';
import { configureApp } from './app.setup.js';

// Membaca file .env bila ada. Tanpa .env, nilai bawaan dipakai.
try {
  process.loadEnvFile();
} catch {
  // .env belum dibuat
}

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  configureApp(app);
  const port = Number(process.env.PORT ?? 3001);
  await app.listen(port);
  console.log(`API berjalan di http://localhost:${port}/api/v1`);
}
await bootstrap();
