import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

/** Pesan sukses: hilang sendiri setelah `ms`; berhenti menghitung saat disorot atau difokus; bisa ditutup dengan ×. */
export function AutoNotice({ text, ms = 5000, onClose }: { text: string; ms?: number; onClose: () => void }) {
  const [paused, setPaused] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const remaining = useRef(ms);
  const startedAt = useRef(0);
  const close = useRef(onClose);
  useEffect(() => { close.current = onClose; });

  useEffect(() => {
    if (paused || leaving) return;
    startedAt.current = Date.now();
    const t = setTimeout(() => setLeaving(true), remaining.current);
    return () => { clearTimeout(t); remaining.current = Math.max(1500, remaining.current - (Date.now() - startedAt.current)); };
  }, [paused, leaving]);

  useEffect(() => {
    if (!leaving) return;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const t = setTimeout(() => close.current(), reduce ? 0 : 220);
    return () => clearTimeout(t);
  }, [leaving]);

  return (
    <div
      role="status"
      onMouseEnter={() => setPaused(true)} onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)} onBlur={() => setPaused(false)}
      className={`fx-fade flex items-start justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2 text-sm text-emerald-800 transition duration-200 motion-reduce:transition-none ${leaving ? '-translate-y-1 opacity-0' : ''}`}
    >
      <span>{text}</span>
      <button aria-label="Tutup pesan" onClick={() => setLeaving(true)} className="-mr-1 rounded-md px-1.5 text-base font-bold leading-none text-emerald-700/70 transition hover:bg-emerald-100 hover:text-emerald-900 active:scale-90">×</button>
    </div>
  );
}

/** Toast kegagalan di pojok kanan bawah. Tidak hilang sendiri; ditutup dengan ×. */
export function ErrorToast({ text, onClose }: { text: string; onClose: () => void }) {
  return createPortal(
    <div className="pointer-events-none fixed inset-x-4 bottom-4 z-[60] flex justify-end sm:left-auto sm:right-4">
      <div role="alert" className="fx-slide pointer-events-auto flex w-full max-w-sm items-start gap-3 rounded-xl border border-rose-200 bg-white px-4 py-3 text-sm text-rose-800 shadow-xl">
        <span aria-hidden className="mt-0.5 inline-block h-2 w-2 shrink-0 rounded-full bg-rose-500" />
        <span className="flex-1">{text}</span>
        <button aria-label="Tutup pesan kegagalan" onClick={onClose} className="-mr-1 rounded-md px-1.5 text-base font-bold leading-none text-rose-400 transition hover:bg-rose-50 hover:text-rose-700 active:scale-90">×</button>
      </div>
    </div>,
    document.body,
  );
}
