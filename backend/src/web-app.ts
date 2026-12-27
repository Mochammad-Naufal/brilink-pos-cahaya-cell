import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { NestExpressApplication } from '@nestjs/platform-express';
import type { NextFunction, Request, Response } from 'express';

/** Hasil `npm run build` frontend, di folder dist/ utama repo. */
const WEB_DIR = fileURLToPath(new URL('../../dist/', import.meta.url));

/**
 * Dipakai saat aplikasi berjalan di hosting (NODE_ENV=production): tampilan dan API disajikan dari satu alamat,
 * sehingga cookie sesi (SameSite=Strict) tetap berfungsi. Saat pengembangan, tampilan dilayani Vite.
 */
export function configureHosting(app: NestExpressApplication, webDir: string = WEB_DIR): void {
  const index = join(webDir, 'index.html');
  if (!existsSync(index)) throw new Error('Tampilan belum dibangun. Jalankan "npm run build" di folder utama repo.');
  app.disable('x-powered-by');
  app.set('trust proxy', 1); // hosting meneruskan permintaan lewat proxy; dipakai untuk catatan alamat IP
  app.use((_req: Request, res: Response, next: NextFunction) => {
    res.set({
      'Strict-Transport-Security': 'max-age=15552000',
      'X-Content-Type-Options': 'nosniff',
      'X-Frame-Options': 'DENY',
      'Referrer-Policy': 'no-referrer',
      'X-Robots-Tag': 'noindex, nofollow', // jangan muncul di mesin pencari
    });
    next();
  });
  app.useStaticAssets(webDir, {
    index: false,
    setHeaders: (res, path) => {
      // Nama file di assets/ berubah setiap kali isinya berubah, jadi aman disimpan lama oleh browser.
      if (path.includes('/assets/')) res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    },
  });
  app.use((req: Request, res: Response, next: NextFunction) => {
    const isPage = (req.method === 'GET' || req.method === 'HEAD') && !req.path.startsWith('/api/') && !/\.[a-z0-9]+$/i.test(req.path);
    if (!isPage) return next();
    res.set('Cache-Control', 'no-cache'); // supaya versi terbaru langsung terlihat setelah pemasangan ulang
    res.sendFile(index, next);
  });
}
