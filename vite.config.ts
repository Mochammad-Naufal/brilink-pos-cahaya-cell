import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import {defineConfig} from 'vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, 'src'),
    },
  },
  server: {
    // Saat pengembangan, permintaan ke /api diteruskan ke backend NestJS.
    // Dengan begitu browser hanya berbicara ke satu alamat (tanpa masalah CORS)
    // dan cookie sesi nanti bisa dipakai dengan aman.
    proxy: {
      '/api': {
        target: 'http://localhost:3001',
        changeOrigin: true,
      },
    },
  },
});
