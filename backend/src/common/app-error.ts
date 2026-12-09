import { HttpException } from '@nestjs/common';

/** Error bisnis dengan `code` stabil (dibaca frontend) dan pesan berbahasa Indonesia (dibaca pengguna). */
export function appError(status: number, code: string, message: string, extra: object = {}) {
  return new HttpException({ statusCode: status, code, message, ...extra }, status);
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Id yang bukan UUID dianggap "tidak ditemukan" (bukan error server). */
export function assertUuid(id: string, what: string): void {
  if (!UUID.test(id)) throw appError(404, 'NOT_FOUND', `${what} tidak ditemukan`);
}

/** Kode error PostgreSQL pelanggaran unique (23505). */
export const isUniqueViolation = (e: unknown): e is { code: string; constraint?: string } =>
  typeof e === 'object' && e !== null && (e as { code?: string }).code === '23505';
