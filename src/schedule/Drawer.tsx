import { BackLayer } from '../nav/BackLayer';
import { useEffect, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

/** Panel samping: Esc atau klik latar menutup. Isi digulir sendiri. */
export function Drawer({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  // Portal ke <body> supaya `fixed` selalu relatif ke layar, bukan ke wadah induk yang punya transform/overflow.
  return createPortal(
    <div className="fixed inset-0 z-50 flex justify-end">
      <BackLayer onBack={onClose} />
      <div className="fx-backdrop absolute inset-0 bg-slate-900/40" onClick={onClose} aria-hidden />
      <aside role="dialog" aria-modal="true" aria-label={title} className="fx-slide relative flex h-full w-full max-w-md flex-col bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
          <h2 className="text-base font-extrabold text-[#001E36]">{title}</h2>
          <button aria-label="Tutup panel" onClick={onClose} className="rounded-lg px-2 py-1 text-lg font-bold text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 active:scale-95">×</button>
        </div>
        <div className="flex-1 overflow-y-auto px-5 py-4">{children}</div>
      </aside>
    </div>,
    document.body,
  );
}
