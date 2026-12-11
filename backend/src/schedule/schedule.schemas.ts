import { z } from 'zod';

const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Format jam harus HH:MM (00:00–23:59)');
const ymd = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Format tanggal harus YYYY-MM-DD').refine((v) => {
  const d = new Date(`${v}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
}, 'Tanggal tidak valid');
const name = z.string().trim().min(1, 'Nama shift wajib diisi').max(40, 'Nama shift maksimal 40 karakter');

export const createTemplateSchema = z
  .strictObject({ name, startTime: hhmm, endTime: hhmm })
  .refine((v) => v.startTime !== v.endTime, { path: ['endTime'], message: 'Jam selesai tidak boleh sama dengan jam mulai' });
export type CreateTemplateDto = z.infer<typeof createTemplateSchema>;

export const updateTemplateSchema = z
  .strictObject({ name: name.optional(), startTime: hhmm.optional(), endTime: hhmm.optional(), isActive: z.boolean().optional() })
  .refine((v) => Object.keys(v).length > 0, { message: 'Tidak ada yang diubah' });
export type UpdateTemplateDto = z.infer<typeof updateTemplateSchema>;

export const createAssignmentsSchema = z.strictObject({
  cashierUserId: z.uuid('Kasir tidak valid'),
  templateId: z.uuid('Shift tidak valid'),
  dates: z.array(ymd).min(1, 'Pilih minimal satu tanggal').max(31, 'Maksimal 31 tanggal sekaligus'),
});
export type CreateAssignmentsDto = z.infer<typeof createAssignmentsSchema>;

/** Izin dadakan: kasir diberi jendela kerja mulai sekarang selama `durationMinutes`. Catatan alasan wajib (audit). */
export const adHocSchema = z.strictObject({
  cashierUserId: z.uuid('Kasir tidak valid'),
  durationMinutes: z.number().int().min(30, 'Minimal 30 menit').max(720, 'Maksimal 12 jam').default(480),
  note: z.string().trim().min(3, 'Isi alasan izin dadakan').max(200),
});
export type AdHocDto = z.infer<typeof adHocSchema>;

export const DAY_OFF_KINDS = ['LIBUR', 'CUTI', 'SAKIT', 'IZIN'] as const;
export const createDayOffsSchema = z.strictObject({
  cashierUserId: z.uuid('Kasir tidak valid'),
  dates: z.array(ymd).min(1, 'Pilih minimal satu tanggal').max(31, 'Maksimal 31 tanggal sekaligus'),
  kind: z.enum(DAY_OFF_KINDS, 'Jenis libur tidak valid').default('LIBUR'),
  note: z.string().trim().max(200, 'Catatan maksimal 200 karakter').optional(),
});
export type CreateDayOffsDto = z.infer<typeof createDayOffsSchema>;

export const scheduleRangeSchema = z
  .object({ from: ymd, to: ymd, cashierUserId: z.uuid().optional() })
  .refine((v) => v.from <= v.to, { path: ['to'], message: 'Tanggal akhir tidak boleh sebelum tanggal awal' })
  .refine((v) => (Date.parse(v.to) - Date.parse(v.from)) / 86_400_000 <= 92, { path: ['to'], message: 'Rentang maksimal 93 hari' });
export type ScheduleRange = z.infer<typeof scheduleRangeSchema>;

export const PHOTO_MAX_BYTES = 60 * 1024;
export const setPhotoSchema = z.strictObject({
  image: z.string().max(90_000, 'Foto terlalu besar').regex(/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/, 'Format foto tidak didukung (PNG, JPEG, atau WebP)'),
});
export type SetPhotoDto = z.infer<typeof setPhotoSchema>;
