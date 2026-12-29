import { useRef } from 'react';
import { createPortal } from 'react-dom';
import { dismissNotice, useBackLayer, useNotice } from './history.ts';

/**
 * Ditaruh langsung di dalam bungkus terluar sebuah pop-up: selama pop-up tampil, tombol kembali HP menutupnya.
 * `form={false}` untuk pop-up tanpa isian yang perlu dijaga (pencarian, rincian).
 */
export function BackLayer({ onBack, form = true }: { onBack: () => boolean | void; form?: boolean }) {
  const ref = useRef<HTMLSpanElement>(null);
  useBackLayer(true, onBack, form ? ref : undefined);
  return <span ref={ref} hidden />;
}

/** Pesan dari tombol kembali: tekan sekali lagi untuk keluar, dan isian yang belum disimpan. */
export function BackNotices() {
  const notice = useNotice();
  if (!notice) return null;
  if (notice.kind === 'exit') {
    return createPortal(
      <div role="status" className="fx-fade pointer-events-none fixed inset-x-4 bottom-24 z-[90] flex justify-center">
        <span className="rounded-full bg-[#001E36] px-5 py-3 text-sm font-semibold text-white shadow-xl">Tekan sekali lagi untuk keluar</span>
      </div>,
      document.body,
    );
  }
  return createPortal(
    <div className="fixed inset-0 z-[90] flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-[#001E36]/60" onClick={dismissNotice} aria-hidden="true" />
      <div role="alertdialog" aria-modal="true" aria-labelledby="back-title" className="fx-fade relative w-full max-w-sm rounded-2xl bg-white p-5 text-[#001E36] shadow-2xl">
        <h2 id="back-title" className="text-lg font-extrabold">Isian belum disimpan</h2>
        <p className="mt-1 text-sm text-slate-600">Kalau ditutup sekarang, yang sudah Anda isi akan hilang.</p>
        <div className="mt-5 grid grid-cols-2 gap-2.5">
          <button type="button" onClick={notice.discard} className="h-12 cursor-pointer rounded-xl bg-slate-100 text-sm font-bold hover:bg-slate-200">Tutup saja</button>
          <button type="button" autoFocus onClick={dismissNotice} className="h-12 cursor-pointer rounded-xl bg-[#00529C] text-sm font-bold text-white hover:bg-[#003E78]">Lanjut mengisi</button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
