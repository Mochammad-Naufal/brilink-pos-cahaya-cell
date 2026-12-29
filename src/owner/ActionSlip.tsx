import { BackLayer } from '../nav/BackLayer.tsx';
import { useDialogFocus } from '../nav/dialogFocus.ts';
import { useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { CheckCircle2, ChevronDown, ChevronRight } from 'lucide-react';
import type { AttentionItem, OwnerActionItem, OwnerMonitoringItem } from '../types/dashboard.ts';
import { formatIDR } from '../utils/format.ts';
import { splitMonitoring, type SlipEntry, type SlipGroup } from './slipData.ts';

const today = new Intl.DateTimeFormat('id-ID', { timeZone: 'Asia/Jakarta', weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });

const btn = 'flex h-11 min-w-20 shrink-0 cursor-pointer items-center justify-center rounded-[10px] px-4 text-sm transition-colors focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-[#FF6600]';
const btnFirst = `${btn} bg-[#FF6600] font-extrabold text-[#001E36] hover:bg-[#FF7A1F]`;
const btnRest = `${btn} bg-[#E1EDF8] font-bold text-[#004380] hover:bg-[#CFE2F4]`;
const lineBtn = 'flex min-h-11 w-full cursor-pointer items-center justify-between gap-3 text-left focus-visible:outline-3 focus-visible:-outline-offset-2 focus-visible:outline-[#FF6600]';

/** Satu baris "dipantau": angka di kanan, rinciannya terbuka saat ditekan. */
function WatchRow({ label, count, startOpen = false, children }: { label: string; count: number; startOpen?: boolean; children: ReactNode }) {
  const [open, setOpen] = useState(startOpen);
  return (
    <div>
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className={`${lineBtn} text-[13px] text-slate-600 hover:text-[#001E36]`}>
        <span>{label}, dipantau</span>
        <span className="flex items-center gap-1.5 tabular-nums">{count}<ChevronDown aria-hidden="true" className={`h-4 w-4 transition-transform ${open ? 'rotate-180' : ''}`} /></span>
      </button>
      {open && <ul className="mb-2 space-y-1 border-l-2 border-dashed border-[#B9C6D3] pl-3 text-[13px] text-slate-600">{children}</ul>}
    </div>
  );
}

const Detail = ({ left, right }: { left: string; right: string }) => (
  <li className="flex items-baseline justify-between gap-3 py-1"><span className="min-w-0 break-words">{left}</span><span className="shrink-0 tabular-nums text-[#001E36]">{right}</span></li>
);

/** Hal yang dipantau saja, tanpa perlu keputusan. Dipakai struk dan daftar lonceng. */
export function WatchList({ monitoring, watched, startOpen, onPickWatched }: { monitoring: OwnerMonitoringItem[]; watched: OwnerActionItem[]; startOpen?: boolean; onPickWatched: (item: OwnerActionItem) => void }) {
  const { shifts, fees } = splitMonitoring(monitoring);
  return (
    <>
      {watched.length > 0 && (
        <WatchRow label="Selisih sudah ditinjau" count={watched.length} startOpen={startOpen}>
          {watched.map((w) => (
            <li key={w.id}>
              <button type="button" onClick={() => onPickWatched(w)} className={`${lineBtn} hover:text-[#00529C]`}>
                <span className="min-w-0 truncate">{w.cashierName}, {w.submittedAt.replace(' WIB', '')}</span>
                <span className="flex shrink-0 items-center gap-1 text-[#00529C]">Buka<ChevronRight aria-hidden="true" className="h-4 w-4" /></span>
              </button>
            </li>
          ))}
        </WatchRow>
      )}
      {shifts.length > 0 && (
        <WatchRow label="Shift aktif" count={shifts.length} startOpen={startOpen}>
          {shifts.map((s) => <Detail key={s.id} left={`${s.cashierName}, ${s.timestamp.replace(' WIB', '').toLowerCase()}`} right={`Laci ${formatIDR(s.amount ?? 0)}`} />)}
        </WatchRow>
      )}
      {fees.length > 0 && (
        <WatchRow label="Fee khusus hari ini" count={fees.length} startOpen={startOpen}>
          {fees.map((f) => <Detail key={f.id} left={`${f.serviceName}, ${f.cashierName}`} right={`${formatIDR(f.customFee)} dari ${formatIDR(f.defaultFee)}`} />)}
        </WatchRow>
      )}
    </>
  );
}

interface Props {
  groups: SlipGroup[];
  monitoring: OwnerMonitoringItem[];
  /** Selisih yang sudah ditinjau Owner tetapi masih dipantau. */
  watched: OwnerActionItem[];
  onPick: (item: AttentionItem) => void;
  onPickWatched: (item: OwnerActionItem) => void;
  onClose: () => void;
}

/** Struk "Perlu keputusan Anda" yang muncul sendiri di Dashboard. Menutupnya tidak mengubah data apa pun. */
export function ActionSlip({ groups, monitoring, watched, onPick, onPickWatched, onClose }: Props) {
  const { ref, onKeyDown } = useDialogFocus(onClose);
  const [openKind, setOpenKind] = useState<string | null>(null);
  const total = groups.reduce((a, g) => a + g.entries.length, 0);

  const child = (e: SlipEntry) => (
    <li key={e.item.id}>
      <button type="button" onClick={() => onPick(e.item)} className={`${lineBtn} border-t border-slate-200 text-sm hover:text-[#00529C]`}>
        <span className="min-w-0"><b className="block truncate font-bold">{e.name}</b>{e.detail && <span className="block text-[13px] text-slate-600">{e.detail}</span>}</span>
        <span className="flex shrink-0 items-center gap-1 text-[13px] tabular-nums text-slate-600">{e.when}<ChevronRight aria-hidden="true" className="h-4 w-4" /></span>
      </button>
    </li>
  );

  return createPortal(
    <div className="fixed inset-0 z-[70] flex items-center justify-center p-4">
      <BackLayer onBack={onClose} form={false} />
      <div className="fx-backdrop absolute inset-0 bg-[#001E36]/75" onClick={onClose} aria-hidden="true" />
      <div
        ref={ref} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby="struk-judul" onKeyDown={onKeyDown}
        className="slip-in relative flex max-h-full w-full max-w-[360px] flex-col gap-4 text-[#001E36] outline-none sm:max-w-[450px]"
      >
        <div className="flex min-h-0 flex-col">
          <div className="flex min-h-0 flex-col rounded-t-md bg-white px-5 pb-2 pt-5 sm:px-7 sm:pt-6">
            <h2 id="struk-judul" className="text-center text-xl font-extrabold leading-tight sm:text-[22px]">{total > 0 ? 'Perlu keputusan Anda' : 'Semua sudah ditangani'}</h2>
            <p className="mt-1 text-center text-[13px] text-slate-600">{today.format(new Date())}</p>
            <div className="mt-4 border-t-2 border-dashed border-[#B9C6D3]" />

            <div className="min-h-0 flex-1 overflow-y-auto">
              {total === 0 ? (
                <p className="flex items-center justify-center gap-2 py-6 text-sm text-slate-700"><CheckCircle2 aria-hidden="true" className="h-5 w-5 text-emerald-700" />Tidak ada yang menunggu.</p>
              ) : (
                <ul className="divide-y divide-slate-200">
                  {groups.map((g, i) => {
                    const one = g.entries.length === 1;
                    const e = g.entries[0];
                    const open = openKind === g.kind;
                    return (
                      <li key={g.kind} className="py-3">
                        <div className="flex items-center justify-between gap-3">
                          <div className="min-w-0">
                            <div className="text-[15px] font-bold leading-snug sm:text-base">{g.title}</div>
                            <div className="mt-0.5 break-words text-[13px] text-slate-600">{one ? `${e.name}, ${e.when}` : `Terlama ${e.name}, ${e.when.slice(0, 6)}`}</div>
                          </div>
                          {one ? (
                            <button type="button" aria-label={`Tinjau ${g.title}, ${e.name}`} onClick={() => onPick(e.item)} className={i === 0 ? btnFirst : btnRest}>Tinjau</button>
                          ) : (
                            <button type="button" aria-expanded={open} aria-label={`${open ? 'Ringkas' : 'Lihat'} ${g.title}`} onClick={() => setOpenKind(open ? null : g.kind)} className={i === 0 ? btnFirst : btnRest}>
                              {open ? 'Ringkas' : 'Lihat'}
                            </button>
                          )}
                        </div>
                        {!one && open && <ul className="mt-3">{g.entries.map(child)}</ul>}
                      </li>
                    );
                  })}
                </ul>
              )}

              {(monitoring.length > 0 || watched.length > 0 || total > 0) && <div className="border-t-2 border-dashed border-[#B9C6D3]" />}
              {total > 0 && <div className="flex items-baseline justify-between pt-3"><span className="text-[15px] font-bold">Total menunggu</span><span className="text-[26px] font-extrabold leading-none tabular-nums">{total}</span></div>}
              <div className="py-1"><WatchList monitoring={monitoring} watched={watched} onPickWatched={onPickWatched} /></div>
            </div>
          </div>
          <div aria-hidden="true" className="slip-edge -mt-px shrink-0" />
        </div>
        <button type="button" onClick={onClose} className="h-[52px] w-full shrink-0 cursor-pointer rounded-[10px] border-[1.5px] border-[#B9CADB] bg-[#001E36]/60 text-[15px] font-bold text-white transition-colors hover:bg-[#001E36] focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-[#FF6600]">
          {total > 0 ? 'Nanti saja' : 'Tutup'}
        </button>
      </div>
    </div>,
    document.body,
  );
}
