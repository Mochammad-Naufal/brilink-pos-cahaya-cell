# Satu wadah berisi tampilan dan API, untuk hosting pengujian (Railway) atau hosting lain yang mendukung Docker.
# Rahasia (DATABASE_URL, DIRECT_URL, JWT_ACCESS_SECRET) diisi di dashboard hosting, tidak pernah di sini.
FROM node:22-bookworm-slim

# Dipakai Prisma saat menjalankan migrasi; harus ada sebelum paket dipasang.
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates && rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --include=dev
COPY backend/package.json backend/package-lock.json backend/.npmrc ./backend/
# Alat migrasi Prisma diunduh saat paket dipasang; folder ini boleh ditulis supaya bisa diunduh ulang bila belum ada.
RUN cd backend && npm ci --include=dev && chown -R node node_modules/@prisma/engines
COPY . .
RUN npm run build && cd backend && npm run build

# SHIFT_SWEEP_MINUTES=0: shift terlewat tetap ditutup saat halaman dibuka, tetapi server tidak membangunkan database terus-menerus.
ENV NODE_ENV=production SHIFT_SWEEP_MINUTES=0
USER node
WORKDIR /app/backend
# Migrasi dijalankan dulu; bila gagal, server versi baru tidak menyala.
CMD ["sh", "-c", "npm run db:migrate && exec node dist/main.js"]
