import { useEffect, useRef, useState } from 'react';
import { RotateCw } from 'lucide-react';
import { SAVED_EVENT } from '../auth/api.ts';

const TRIGGER = 72;   // jarak tarikan (px, setelah diredam) yang memuat ulang
const MAX = 104;
const START = 10;     // gerakan awal sebelum arahnya ditentukan

type Pull = { at: number; blocked: boolean; loading?: boolean };

/** Semua area gulir di atas titik sentuh sudah berada di paling atas. */
function atTop(from: Element | null) {
  for (let el = from; el; el = el.parentElement) {
    if (el.scrollTop > 0 && el.scrollHeight > el.clientHeight) return false;
  }
  return true;
}

/**
 * Tarik layar ke bawah untuk memuat ulang, seperti kebiasaan di HP. Bawaan browser tidak bekerja di sini karena
 * halaman ini mengatur gulirannya sendiri. Tidak aktif saat pop-up terbuka, dan tidak memuat ulang bila ada isian yang belum disimpan.
 */
export function PullToRefresh() {
  const [pull, setPull] = useState<Pull | null>(null);
  const live = useRef<Pull | null>(null);

  useEffect(() => {
    const typed = new Set<HTMLInputElement | HTMLTextAreaElement>();
    let start: { x: number; y: number; id: number } | null = null;
    let active = false;
    const show = (p: Pull | null) => { live.current = p; setPull(p); };
    const unsaved = () => [...typed].some((el) => el.isConnected && el.value.trim() !== '');

    const onInput = (e: Event) => {
      const el = e.target as HTMLInputElement;
      if ((el.tagName === 'INPUT' || el.tagName === 'TEXTAREA') && el.type !== 'search' && !/^(cari|ketik)/i.test(el.placeholder)) typed.add(el);
    };
    const onSaved = () => typed.clear();
    const cancel = () => { start = null; active = false; if (!live.current?.loading) show(null); };
    const onStart = (e: TouchEvent) => {
      if (live.current?.loading) return;
      cancel();
      if (e.touches.length !== 1 || document.querySelector('[aria-modal="true"]') || !atTop(e.target as Element)) return;
      start = { x: e.touches[0].clientX, y: e.touches[0].clientY, id: e.touches[0].identifier };
    };
    const onMove = (e: TouchEvent) => {
      if (!start) return;
      const t = [...e.touches].find((x) => x.identifier === start!.id);
      if (!t || e.touches.length !== 1) { cancel(); return; }
      const dx = Math.abs(t.clientX - start.x), dy = t.clientY - start.y;
      if (!active) {
        if (Math.max(dx, Math.abs(dy)) < START) return;
        if (dy < dx * 1.5 || !atTop(e.target as Element)) { cancel(); return; } // geser ke samping atau ke atas: bukan tarikan
        active = true;
      }
      show({ at: Math.max(0, Math.min(MAX, (dy - START) * 0.5)), blocked: unsaved() });
    };
    const onEnd = () => {
      const p = live.current;
      if (active && p && p.at >= TRIGGER && !p.blocked) {
        start = null; active = false;
        show({ at: TRIGGER, blocked: false, loading: true });
        window.location.reload();
        return;
      }
      cancel();
    };
    document.addEventListener('input', onInput, true);
    window.addEventListener(SAVED_EVENT, onSaved);
    document.addEventListener('touchstart', onStart, { passive: true });
    document.addEventListener('touchmove', onMove, { passive: true });
    document.addEventListener('touchend', onEnd);
    document.addEventListener('touchcancel', cancel);
    return () => {
      document.removeEventListener('input', onInput, true);
      window.removeEventListener(SAVED_EVENT, onSaved);
      document.removeEventListener('touchstart', onStart);
      document.removeEventListener('touchmove', onMove);
      document.removeEventListener('touchend', onEnd);
      document.removeEventListener('touchcancel', cancel);
    };
  }, []);

  if (!pull || pull.at <= 0) return null;
  const ready = pull.at >= TRIGGER;
  return (
    <div className="pointer-events-none fixed inset-x-0 top-0 z-[95] flex justify-center" style={{ transform: `translateY(${pull.at - 44}px)`, opacity: Math.min(1, pull.at / 40) }}>
      <div role="status" className="flex h-11 items-center gap-2.5 rounded-full border border-slate-200 bg-white px-4 text-[13px] font-bold text-[#001E36] shadow-lg">
        {!pull.blocked && <RotateCw aria-hidden="true" className={`h-4 w-4 text-[#00529C] ${pull.loading ? 'fx-spin' : ''}`} style={pull.loading ? undefined : { transform: `rotate(${pull.at * 3}deg)` }} />}
        {pull.blocked ? 'Isian belum disimpan' : pull.loading ? 'Memuat ulang…' : ready ? 'Lepas untuk memuat ulang' : 'Tarik untuk memuat ulang'}
      </div>
    </div>
  );
}
