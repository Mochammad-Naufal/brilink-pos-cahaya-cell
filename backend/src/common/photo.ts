import { appError } from './app-error.js';
import { imageInfo } from '../schedule/image-info.js';
import { PHOTO_MAX_BYTES } from '../schedule/schedule.schemas.js';

export interface ParsedPhoto { buf: Buffer; mime: 'image/png' | 'image/jpeg' | 'image/webp'; width: number; height: number }

/** Membaca foto data URL base64. Jenis dan ukuran dibaca dari byte gambar, bukan dari yang diklaim klien. */
export function parsePhotoDataUrl(dataUrl: string): ParsedPhoto {
  const comma = dataUrl.indexOf(',');
  const header = dataUrl.slice(0, comma);
  const buf = Buffer.from(dataUrl.slice(comma + 1), 'base64');
  if (buf.length === 0 || buf.length > PHOTO_MAX_BYTES) throw appError(400, 'PHOTO_TOO_LARGE', `Foto maksimal ${PHOTO_MAX_BYTES / 1024} KB setelah dikecilkan.`);
  const info = imageInfo(buf);
  if (!info || !header.includes(info.mime)) throw appError(400, 'PHOTO_INVALID', 'Isi file bukan gambar PNG, JPEG, atau WebP yang valid.');
  if (info.width < 64 || info.height < 64 || info.width > 512 || info.height > 512) throw appError(400, 'PHOTO_DIMENSION', 'Ukuran foto harus antara 64 dan 512 piksel.');
  return { buf, mime: info.mime, width: info.width, height: info.height };
}
