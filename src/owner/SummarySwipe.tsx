import { useRef, useState } from 'react';
import { formatIDR } from '../utils/format.ts';
import type { SummaryItem, SummaryRow } from './summaryData.ts';

const GAP = 10;

/** Paling banyak tiga baris supaya semua kartu sama tinggi; sisanya dijumlahkan dalam satu baris. */
function shortRows(rows: SummaryRow[]): SummaryRow[] {
  if (rows.length <= 3) return rows;
  const rest = rows.slice(2);
  const amount = rest.reduce((a, r) => a + r.amount, 0);
  return [...rows.slice(0, 2), { label: `${rest.length} rekening lain`, amount, value: formatIDR(amount) }];
}

/** Kartu ringkasan HP: satu kartu tampil, digeser ke samping atau dipilih lewat titik di bawahnya. */
export function SummarySwipe({ items }: { items: SummaryItem[] }) {
  const ref = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(0);

  const step = () => ((ref.current?.firstElementChild as HTMLElement | null)?.offsetWidth ?? 1) + GAP;
  const onScroll = () => {
    const el = ref.current;
    if (!el) return;
    // Kartu terakhir berhenti sebelum tepi kiri, jadi ujung gulir dianggap kartu terakhir.
    const atEnd = el.scrollLeft + el.clientWidth >= el.scrollWidth - 2;
    setActive(atEnd ? items.length - 1 : Math.round(el.scrollLeft / step()));
  };
  const goTo = (i: number) => ref.current?.scrollTo({
    left: i * step(), behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
  });

  return (
    <section aria-label="Ringkasan usaha">
      <div
        ref={ref} onScroll={onScroll}
        className="no-scrollbar -mx-4 flex snap-x snap-mandatory scroll-px-4 overflow-x-auto px-4 sm:-mx-6 sm:scroll-px-6 sm:px-6"
        style={{ gap: GAP }}
      >
        {items.map((k, i) => (
          <article key={k.key} aria-label={k.name} className={`flex w-[calc(100%-28px)] shrink-0 snap-start flex-col rounded-3xl p-5 text-white ${i % 2 === 0 ? 'bg-[#001E36]' : 'bg-[#00529C]'}`}>
            <div className="flex items-baseline justify-between gap-3">
              <h2 className="text-sm font-bold">{k.name}</h2>
              <span className="text-right text-[13px] text-[#D6E3EF]">{k.when}</span>
            </div>
            <div className="mt-4 break-words text-[clamp(26px,8.6vw,34px)] font-extrabold leading-tight tracking-tight tabular-nums">{k.value}</div>
            {k.change && <div className="mt-1 text-[13px] font-semibold">{k.change.text} dari periode sebelumnya</div>}
            <dl className="mt-auto space-y-2 pt-5 text-[13px]">
              {shortRows(k.rows).map((r) => (
                <div key={r.label} className="flex justify-between gap-3">
                  <dt className="min-w-0 truncate text-[#D6E3EF]">{r.label}</dt>
                  <dd className="shrink-0 font-semibold tabular-nums">{r.value}</dd>
                </div>
              ))}
            </dl>
          </article>
        ))}
      </div>
      <div className="mt-1 flex justify-center">
        {items.map((k, i) => (
          <button key={k.key} type="button" onClick={() => goTo(i)} aria-label={`Tampilkan ${k.name}`} aria-current={i === active} className="flex h-9 min-w-9 cursor-pointer items-center justify-center">
            <span className={`h-2 rounded-full transition-all duration-200 motion-reduce:transition-none ${i === active ? 'w-6 bg-[#00529C]' : 'w-2 bg-[#93A5B7]'}`} />
          </button>
        ))}
      </div>
    </section>
  );
}
