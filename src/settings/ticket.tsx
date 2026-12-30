import { useId, useLayoutEffect, useRef, type MutableRefObject, type ReactNode } from 'react';
import { BackLayer } from '../nav/BackLayer.tsx';
import { digitsOnly } from './ui.tsx';

/**
 * Gaya "karcis" khusus Pengaturan: kartu putih dengan garis sobekan dan lekukan di sisinya.
 * Lekukan digambar sebagai lingkaran sewarna latar halaman, jadi latar Pengaturan harus selalu SETTINGS_BG (dipasang di App).
 */
export const SETTINGS_BG = 'bg-[#EAF0F6]';
const NOTCH = `absolute h-[22px] w-[22px] rounded-full ${SETTINGS_BG}`;
export const softBtn = 'h-11 shrink-0 cursor-pointer rounded-full bg-[#DCEAF6] px-4 text-[15px] font-bold text-[#00529C] transition-colors hover:bg-[#CBDFF1]';
export const mainBtn = 'h-[54px] cursor-pointer rounded-full bg-[#FF6600] px-7 text-base font-extrabold text-[#001E36] hover:bg-[#F25F00]';

export function Ticket({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <section className={`relative overflow-hidden rounded-2xl bg-white ${className}`}>{children}</section>;
}

/** Garis sobekan mendatar dengan lekukan di kiri dan kanan. Ditaruh langsung di dalam Ticket. */
export function Tear() {
  return (
    <div aria-hidden="true" className="relative mx-5 h-0 border-t-2 border-dashed border-[#A9C3DB]">
      <span className={`${NOTCH} -left-[31px] -top-3`} />
      <span className={`${NOTCH} -right-[31px] -top-3`} />
    </div>
  );
}

/** Karcis pendek: nama di kiri, keterangan di potongan kanan. Tanpa `onClick`, karcis hanya untuk dibaca. */
export function StubTicket({ name, hint, value, unit, wide, dim, onClick, expanded }: {
  name: string; hint: string; value: string; unit?: string; wide?: boolean; dim?: boolean; onClick?: () => void; expanded?: boolean;
}) {
  const inside = (
    <>
      <span className={`min-w-0 flex-1 self-center py-3 pl-[18px] pr-4 ${dim ? 'opacity-60' : ''}`}>
        <span className="block break-words text-[17px] font-extrabold leading-snug text-[#001E36]">{name}</span>
        <span className="mt-0.5 block text-sm text-slate-600">{hint}</span>
      </span>
      <span className={`relative flex shrink-0 flex-col justify-center self-stretch bg-[#DCEAF6] px-2 text-center text-[#00529C] ${wide ? 'w-[140px]' : 'w-[108px] md:w-[140px]'}`}>
        <span aria-hidden="true" className="absolute -left-px bottom-3.5 top-3.5 border-l-2 border-dashed border-[#7FA6C9]" />
        <span aria-hidden="true" className={`${NOTCH} -left-[11px] -top-[11px]`} />
        <span aria-hidden="true" className={`${NOTCH} -bottom-[11px] -left-[11px]`} />
        <b className={`whitespace-nowrap font-extrabold leading-tight tabular-nums ${value.length <= 2 ? 'text-[22px]' : value.length > (wide ? 12 : 10) ? 'text-[15px]' : 'text-[17px]'}`}>{value}</b>
        {unit && <span className="text-[13px] font-semibold">{unit}</span>}
      </span>
    </>
  );
  const box = 'relative flex min-h-[76px] w-full overflow-hidden rounded-2xl bg-white text-left';
  return onClick
    ? <button type="button" aria-expanded={expanded} onClick={onClick} className={`${box} cursor-pointer transition-transform active:scale-[0.985]`}>{inside}</button>
    : <div className={box}>{inside}</div>;
}

export const GroupTitle = ({ children }: { children: ReactNode }) => <h3 className="px-0.5 text-base font-extrabold text-[#001E36]">{children}</h3>;
export const Loading = () => <p className="px-0.5 text-[15px] text-slate-600">Memuat…</p>;

export interface PageAction { label: string; busyLabel?: string; busy?: boolean; disabled?: boolean; onClick?: () => void; form?: string }

/**
 * Halaman di dalam Pengaturan. Tombol Kembali menempel di tepi kiri layar (HP). Tombol utamanya menetap di bawah layar HP;
 * di layar lebar berada di kanan judul, atau di bawah isian bila tombol itu menyimpan formulir (`form`).
 * `footer`: hal yang jarang dipakai, di bawah tombol simpan. `onLayerBack` diisi untuk halaman isian: tombol kembali HP memanggilnya, dan isian yang belum disimpan ditanyakan dulu.
 */
export function Page({ title, sub, onBack, onLayerBack, action, narrow, keep, footer, children }: {
  title: string; sub?: string; onBack: () => void; onLayerBack?: () => boolean | void; action?: PageAction; narrow?: boolean;
  keep?: MutableRefObject<number>; footer?: ReactNode; children: ReactNode;
}) {
  const box = useRef<HTMLDivElement>(null);
  // Halaman baru dibuka dari atas; daftar yang ditinggal sebentar (`keep`) kembali ke posisi gulirannya.
  useLayoutEffect(() => {
    const scroller = box.current?.closest<HTMLElement>('.overflow-y-auto');
    if (!scroller) return;
    scroller.scrollTop = keep?.current ?? 0;
    return () => { if (keep) keep.current = scroller.scrollTop; };
  }, [keep]);
  const button = (cls: string) => action && (
    <button type={action.form ? 'submit' : 'button'} form={action.form} onClick={action.onClick} disabled={action.busy || action.disabled} className={`${mainBtn} ${cls}`}>
      {action.busy ? action.busyLabel ?? 'Menyimpan…' : action.label}
    </button>
  );
  return (
    <>
      <div ref={box} className={`fx-slide mx-auto w-full pb-24 md:pb-6 ${narrow ? 'max-w-2xl' : ''}`}>
        {onLayerBack && <BackLayer onBack={onLayerBack} />}
        <div className="md:flex md:items-center md:gap-5">
          <button type="button" onClick={onBack} className="-ml-4 h-[46px] shrink-0 cursor-pointer rounded-r-full bg-[#00529C] pl-4 pr-6 text-[15px] font-extrabold text-white hover:bg-[#003E78] sm:-ml-6 sm:pl-6 md:ml-0 md:rounded-full">Kembali</button>
          <h2 className="mt-3.5 break-words text-[27px] font-extrabold leading-tight tracking-tight text-[#001E36] md:mt-0">{title}</h2>
          {action && !action.form && button('ml-auto hidden shrink-0 md:block')}
        </div>
        {sub && <p className="mt-1.5 text-[15px] leading-relaxed text-slate-600 md:mt-3">{sub}</p>}
        <div className="mt-4 md:mt-6">{children}</div>
        {action?.form && button('mt-5 hidden md:block')}
        {footer}
      </div>
      {action && (
        <div className="fixed inset-x-0 bottom-0 z-30 border-t border-[#D3DEE9] bg-[#EAF0F6] px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3 md:hidden">{button('w-full')}</div>
      )}
    </>
  );
}

// ── Isian ──
const boxCls = 'flex h-[50px] items-center gap-1.5 rounded-xl border-[1.5px] bg-white px-3.5 focus-within:border-[#00529C] focus-within:ring-2 focus-within:ring-[#00529C]/20';
const inCls = 'h-full w-full min-w-0 flex-1 bg-transparent text-[17px] font-bold text-[#001E36] outline-none placeholder:font-medium placeholder:text-slate-500';

export function Input({ label, hint, value, onChange, prefix, suffix, bad, end, ...rest }: {
  label: string; hint?: string; value: string; onChange: (v: string) => void; prefix?: string; suffix?: string; bad?: boolean; end?: ReactNode;
  type?: string; placeholder?: string; required?: boolean; maxLength?: number; inputMode?: 'numeric' | 'decimal'; autoComplete?: string; autoFocus?: boolean;
}) {
  const id = useId();
  return (
    <div className="min-w-0">
      <label htmlFor={id} className="mb-1.5 block text-sm font-bold text-[#001E36]">{label}</label>
      <div className={`${boxCls} ${bad ? 'border-red-500' : 'border-[#A9C3DB]'}`}>
        {prefix && <span className="text-[17px] font-medium text-slate-600">{prefix}</span>}
        <input id={id} className={inCls} value={value} onChange={(e) => onChange(e.target.value)} aria-invalid={bad || undefined} aria-describedby={hint ? `${id}-h` : undefined} {...rest} />
        {suffix && <span className="text-[17px] font-medium text-slate-600">{suffix}</span>}
        {end}
      </div>
      {hint && <p id={`${id}-h`} className="mt-1.5 text-[13px] leading-snug text-slate-600">{hint}</p>}
    </div>
  );
}

/** Isian Rupiah: hanya angka, ditampilkan dengan titik ribuan. Nilainya tetap teks angka tanpa titik. */
export const Money = ({ value, onChange, ...rest }: { label: string; hint?: string; value: string; onChange: (v: string) => void; bad?: boolean; autoFocus?: boolean }) => (
  <Input prefix="Rp" inputMode="numeric" placeholder="0" value={value === '' ? '' : Number(value).toLocaleString('id-ID')} onChange={(v) => onChange(digitsOnly(v).slice(0, 13))} {...rest} />
);

/** Pilihan satu dari beberapa, tiap pilihan satu kotak yang bisa ditekan. */
export function Choice<T extends string>({ label, value, options, onChange, columns }: {
  label: string; value: T; options: { id: T; title: string; hint?: string }[]; onChange: (v: T) => void; columns?: boolean;
}) {
  const name = useId();
  return (
    <fieldset>
      <legend className="mb-2 text-sm font-bold text-[#001E36]">{label}</legend>
      <div className={columns ? 'grid grid-cols-2 gap-2.5' : 'grid gap-2.5'}>
        {options.map((o) => {
          const on = o.id === value;
          return (
            <label key={o.id} className={`flex cursor-pointer items-center gap-3.5 rounded-[14px] border-2 focus-within:ring-2 focus-within:ring-[#00529C]/30 ${columns ? 'h-[52px] justify-center px-2 text-center' : 'min-h-[72px] px-4 py-2.5'} ${on ? 'border-[#00529C] bg-[#DCEAF6]' : 'border-[#C9DAE9] bg-white'}`}>
              <input type="radio" name={name} checked={on} onChange={() => onChange(o.id)} className={columns ? 'sr-only' : 'h-5 w-5 shrink-0 accent-[#00529C]'} />
              <span>
                <b className={`block text-[#001E36] ${columns ? 'text-[15px] font-bold' : 'text-base font-extrabold'}`}>{o.title}</b>
                {o.hint && <span className="mt-0.5 block text-sm leading-snug text-slate-600">{o.hint}</span>}
              </span>
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}
