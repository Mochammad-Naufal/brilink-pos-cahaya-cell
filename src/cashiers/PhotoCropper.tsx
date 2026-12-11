import { useEffect, useRef, useState } from 'react';
import { btnGhost } from '../schedule/fx.tsx';

const VIEW = 240; // sisi pratinjau di layar (px)
const OUT = 256; // sisi hasil (px)
const MAX_BYTES = 55 * 1024; // batas server 60 KB; sisakan ruang untuk base64

/** Memilih foto, menggeser dan zoom di dalam bingkai bulat, lalu mengecilkan menjadi persegi 256 px (WebP, cadangan JPEG). */
export function PhotoCropper({ onChange, disabled }: { onChange: (dataUrl: string | null) => void; disabled?: boolean }) {
  const [img, setImg] = useState<HTMLImageElement | null>(null);
  const [zoom, setZoom] = useState(1);
  const [pos, setPos] = useState({ x: 0, y: 0 }); // geser dalam piksel pratinjau
  const [error, setError] = useState<string | null>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const drag = useRef<{ x: number; y: number; px: number; py: number } | null>(null);

  const cover = img ? Math.max(VIEW / img.width, VIEW / img.height) : 1; // skala agar gambar menutup bingkai
  // Bingkai selalu tertutup penuh oleh gambar: geser dibatasi di rentang [VIEW - lebar, 0].
  const clamp = (p: { x: number; y: number }, z: number) => {
    if (!img) return p;
    const w = img.width * cover * z, h = img.height * cover * z;
    return { x: Math.min(0, Math.max(VIEW - w, p.x)), y: Math.min(0, Math.max(VIEW - h, p.y)) };
  };

  function draw(target: HTMLCanvasElement, size: number) {
    if (!img) return;
    const k = size / VIEW, ctx = target.getContext('2d')!;
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, size, size);
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, pos.x * k, pos.y * k, img.width * cover * zoom * k, img.height * cover * zoom * k);
  }

  // Gambar ulang pratinjau dan keluarkan hasil setiap ada perubahan.
  useEffect(() => {
    if (!img || !canvas.current) return;
    draw(canvas.current, VIEW);
    const out = document.createElement('canvas'); out.width = OUT; out.height = OUT; draw(out, OUT);
    let q = 0.85, url = out.toDataURL('image/webp', q);
    if (!url.startsWith('data:image/webp')) { url = out.toDataURL('image/jpeg', q); }
    const mime = url.startsWith('data:image/webp') ? 'image/webp' : 'image/jpeg';
    while (url.length * 0.75 > MAX_BYTES && q > 0.3) { q -= 0.1; url = out.toDataURL(mime, q); }
    if (url.length * 0.75 > MAX_BYTES) { setError('Foto masih terlalu besar setelah dikecilkan. Pilih foto lain.'); onChange(null); return; }
    setError(null); onChange(url);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [img, zoom, pos]);

  function pick(file: File | undefined) {
    if (!file) return;
    if (!/^image\/(png|jpe?g|webp)$/.test(file.type)) { setError('Gunakan foto PNG, JPEG, atau WebP.'); return; }
    const url = URL.createObjectURL(file);
    const el = new Image();
    el.onload = () => {
      URL.revokeObjectURL(url);
      if (el.width < 64 || el.height < 64) { setError('Foto terlalu kecil (minimal 64 piksel).'); return; }
      const c = Math.max(VIEW / el.width, VIEW / el.height);
      setError(null); setZoom(1); setImg(el);
      setPos({ x: (VIEW - el.width * c) / 2, y: (VIEW - el.height * c) / 2 }); // mulai di tengah
    };
    el.onerror = () => { URL.revokeObjectURL(url); setError('Foto tidak bisa dibaca. Coba foto lain.'); };
    el.src = url;
  }

  const setZ = (z: number) => {
    if (!img) return;
    // Zoom terhadap titik tengah bingkai.
    const ratio = z / zoom, cx = VIEW / 2;
    setPos(clamp({ x: cx - (cx - pos.x) * ratio, y: cx - (cx - pos.y) * ratio }, z));
    setZoom(z);
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        <label className={`${btnGhost} cursor-pointer ${disabled ? 'pointer-events-none opacity-60' : ''}`}>
          Pilih foto
          <input type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" disabled={disabled} onChange={(e) => { pick(e.target.files?.[0]); e.target.value = ''; }} />
        </label>
        <label className={`${btnGhost} cursor-pointer sm:hidden ${disabled ? 'pointer-events-none opacity-60' : ''}`}>
          Ambil dengan kamera
          <input type="file" accept="image/*" capture="user" className="sr-only" disabled={disabled} onChange={(e) => { pick(e.target.files?.[0]); e.target.value = ''; }} />
        </label>
      </div>
      {img && (
        <div className="fx-fade space-y-2">
          <div className="relative mx-auto touch-none select-none overflow-hidden rounded-full ring-2 ring-slate-300" style={{ width: VIEW, height: VIEW, maxWidth: '100%' }}
            onPointerDown={(e) => { (e.target as HTMLElement).setPointerCapture(e.pointerId); drag.current = { x: e.clientX, y: e.clientY, px: pos.x, py: pos.y }; }}
            onPointerMove={(e) => { if (drag.current) setPos(clamp({ x: drag.current.px + e.clientX - drag.current.x, y: drag.current.py + e.clientY - drag.current.y }, zoom)); }}
            onPointerUp={() => { drag.current = null; }} onPointerCancel={() => { drag.current = null; }}>
            <canvas ref={canvas} width={VIEW} height={VIEW} className="block cursor-grab active:cursor-grabbing" style={{ width: VIEW, height: VIEW }} aria-label="Pratinjau foto, geser untuk mengatur posisi" />
          </div>
          <label className="mx-auto block text-center text-[11px] text-slate-500" style={{ maxWidth: VIEW }}>
            Zoom
            <input type="range" min={1} max={3} step={0.05} value={zoom} onChange={(e) => setZ(Number(e.target.value))} className="mt-1 block w-full accent-[#FF6600]" aria-label="Zoom foto" />
          </label>
          <p className="text-center text-[11px] text-slate-400">Geser foto untuk mengatur posisi wajah.</p>
        </div>
      )}
      {error && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">{error}</p>}
    </div>
  );
}
