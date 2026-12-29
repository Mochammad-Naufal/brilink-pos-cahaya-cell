import { useLayoutEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { CheckCircle2, ChevronDown, ChevronRight } from 'lucide-react';
import type { AttentionItem, OwnerActionItem, OwnerMonitoringItem } from '../types/dashboard.ts';
import { BackLayer } from '../nav/BackLayer.tsx';
import { useDialogFocus } from '../nav/dialogFocus.ts';
import { WatchList } from './ActionSlip.tsx';
import { splitMonitoring, type BellEntry } from './slipData.ts';

const GAP = 8;

/** Letak daftar: tepat di bawah lonceng yang sedang tampil (HP dan desktop memakai tombol yang berbeda). */
function useBelowBell() {
  const [box, setBox] = useState<{ top: number; right: number } | null>(null);
  useLayoutEffect(() => {
    const place = () => {
      const bell = [...document.querySelectorAll<HTMLElement>('[data-bell]')].find((b) => b.offsetParent !== null);
      if (!bell) return;
      const r = bell.getBoundingClientRect();
      setBox({ top: r.bottom + GAP, right: Math.max(12, document.documentElement.clientWidth - r.right) });
    };
    place();
    window.addEventListener('resize', place);
    return () => window.removeEventListener('resize', place);
  }, []);
  return box;
}

interface Props {
  entries: BellEntry[];
  monitoring: OwnerMonitoringItem[];
  /** Selisih yang sudah ditinjau Owner tetapi masih dipantau. */
  watched: OwnerActionItem[];
  onPick: (item: AttentionItem) => void;
  onPickWatched: (item: OwnerActionItem) => void;
  onClose: () => void;
}

/** Daftar garis waktu di bawah lonceng, yang terbaru di atas. Menutupnya tidak mengubah data apa pun. */
export function BellPanel({ entries, monitoring, watched, onPick, onPickWatched, onClose }: Props) {
  const box = useBelowBell();
  const { ref, onKeyDown } = useDialogFocus(onClose);
  const [showWatch, setShowWatch] = useState(false);
  const { shifts, fees } = splitMonitoring(monitoring);
  const watching = [
    watched.length > 0 && `${watched.length} selisih sudah ditinjau`, shifts.length > 0 && `${shifts.length} shift aktif`, fees.length > 0 && `${fees.length} fee khusus`,
  ].filter(Boolean).join(', ');

  return createPortal(
    <div className="fixed inset-0 z-[60]" style={{ visibility: box ? undefined : 'hidden' }}>
      <BackLayer onBack={onClose} form={false} />
      <div className="absolute inset-0" onClick={onClose} aria-hidden="true" />
      <div className="fx-backdrop pointer-events-none absolute inset-x-0 bottom-0 bg-[#001E36]/30 sm:hidden" style={{ top: box?.top }} aria-hidden="true" />
      <div
        ref={ref} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby="lonceng-judul" onKeyDown={onKeyDown}
        style={{ top: box?.top, maxHeight: `calc(100dvh - ${(box?.top ?? 0) + 12}px)`, ['--kanan' as string]: `${box?.right ?? 12}px` }}
        className="bell-drop absolute left-3 right-3 flex flex-col overflow-hidden rounded-[22px] border border-[#DCE3EB] bg-white text-[#001E36] shadow-[0_18px_44px_rgba(0,18,34,.26)] outline-none sm:left-auto sm:right-(--kanan) sm:w-[440px]"
      >
        <h2 id="lonceng-judul" className="shrink-0 px-4 pb-2 pt-[18px] text-lg font-extrabold leading-tight">
          {entries.length > 0 ? `${entries.length} menunggu keputusan` : 'Semua sudah ditangani'}
        </h2>

        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
          {entries.length === 0 ? (
            <p className="flex items-center gap-2 px-4 pb-5 pt-1 text-sm text-slate-700"><CheckCircle2 aria-hidden="true" className="h-5 w-5 shrink-0 text-emerald-700" />Tidak ada yang menunggu keputusan Anda.</p>
          ) : (
            <ol className="pb-2.5 pl-4 pr-3.5">
              {entries.map((e, i) => (
                <li key={e.item.id} className="grid grid-cols-[62px_22px_minmax(0,1fr)] items-center">
                  <div className="text-[13px] font-bold leading-[1.35] tabular-nums">{e.day}{e.time && <span className="block font-medium text-slate-600">{e.time}</span>}</div>
                  <div aria-hidden="true" className="relative self-stretch">
                    <span className="absolute left-1.5 w-0.5 bg-[#C9D5E0]" style={{ top: i === 0 ? '50%' : 0, bottom: i === entries.length - 1 ? '50%' : 0 }} />
                    <span className={`absolute left-0 top-1/2 h-3.5 w-3.5 -translate-y-1/2 rounded-full ${e.money ? 'bg-[#FF6600]' : 'border-[3px] border-[#00529C] bg-white'}`} />
                  </div>
                  <button
                    type="button" onClick={() => onPick(e.item)}
                    className={`my-1 flex min-h-[60px] cursor-pointer items-center gap-2 rounded-[14px] py-2 pl-3.5 pr-3 text-left transition-colors focus-visible:outline-3 focus-visible:-outline-offset-2 focus-visible:outline-[#FF6600] ${e.money ? 'bg-[#FFEDE1] hover:bg-[#FFE0CC]' : 'bg-[#F1F5F9] hover:bg-[#E3EBF3]'}`}
                  >
                    <span className="min-w-0 flex-1"><span className="block break-words text-[15px] font-bold leading-snug">{e.title}</span><span className="mt-0.5 block break-words text-[13px] text-slate-600">{e.by}</span></span>
                    <ChevronRight aria-hidden="true" className="h-[18px] w-[18px] shrink-0 text-slate-500" />
                  </button>
                </li>
              ))}
            </ol>
          )}

          {watching && (
            <div className="mx-4 border-t border-slate-200 pb-1.5">
              <button type="button" aria-expanded={showWatch} onClick={() => setShowWatch(!showWatch)} className="flex min-h-12 w-full cursor-pointer items-center justify-between gap-3 text-left text-[13px] text-slate-600 hover:text-[#001E36] focus-visible:outline-3 focus-visible:-outline-offset-2 focus-visible:outline-[#FF6600]">
                <span>Dipantau: {watching}</span>
                <ChevronDown aria-hidden="true" className={`h-4 w-4 shrink-0 transition-transform ${showWatch ? 'rotate-180' : ''}`} />
              </button>
              {showWatch && <WatchList monitoring={monitoring} watched={watched} startOpen onPickWatched={onPickWatched} />}
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}
