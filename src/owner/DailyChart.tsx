import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { formatShort } from '../utils/format.ts';

const HEIGHT = 300;
const PAD = { top: 16, right: 14, bottom: 30, left: 58 };

/** Jarak garis bantu dibulatkan ke 1, 2, 2,5, atau 5 kali kelipatan sepuluh. */
function niceStep(span: number, whole: boolean): number {
  const rough = span / 4;
  const mag = 10 ** Math.floor(Math.log10(rough));
  const step = (whole ? [1, 2, 5, 10] : [1, 2, 2.5, 5, 10]).find((m) => m * mag >= rough)! * mag;
  return Math.max(step, 1);
}

interface Props { points: Array<{ label: string; day: string; value: number }>; format: (v: number) => string; label: string; /** Nilainya hitungan, jadi garis bantu selalu bilangan bulat. */ whole?: boolean }

/** Grafik garis harian: ukuran mengikuti lebar wadah, nilai tiap hari muncul saat ditunjuk atau disentuh. */
export function DailyChart({ points, format, label, whole = false }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [hover, setHover] = useState<number | null>(null);

  useEffect(() => {
    if (!ref.current) return;
    const ro = new ResizeObserver(([e]) => setWidth(Math.round(e.contentRect.width)));
    ro.observe(ref.current);
    return () => ro.disconnect();
  }, []);
  useEffect(() => setHover(null), [points]);

  const values = points.map((p) => p.value);
  const empty = values.every((v) => v === 0);
  const low = Math.min(0, ...values), high = Math.max(empty ? 1 : 0, ...values);
  const step = niceStep(high - low, whole);
  const min = Math.floor(low / step) * step, max = Math.ceil(high / step) * step;
  const ticks = empty ? [0] : Array.from({ length: Math.round((max - min) / step) + 1 }, (_, i) => min + i * step);
  const innerW = Math.max(width - PAD.left - PAD.right, 1), innerH = HEIGHT - PAD.top - PAD.bottom;
  const x = (i: number) => PAD.left + (points.length === 1 ? innerW / 2 : (i / (points.length - 1)) * innerW);
  const y = (v: number) => PAD.top + innerH * (1 - (v - min) / (max - min));
  const every = Math.ceil(points.length / Math.max(Math.floor(innerW / 74), 1)); // label tanggal tidak saling bertabrakan
  const line = points.map((p, i) => `${i === 0 ? 'M' : 'L'}${x(i).toFixed(1)} ${y(p.value).toFixed(1)}`).join('');

  const onMove = (e: PointerEvent<SVGSVGElement>) => {
    const px = e.clientX - e.currentTarget.getBoundingClientRect().left;
    setHover(Math.min(points.length - 1, Math.max(0, Math.round(((px - PAD.left) / innerW) * (points.length - 1)))));
  };
  const h = hover === null ? null : points[hover];

  return (
    <div ref={ref} className="relative" style={{ height: HEIGHT }}>
      {width > 0 && (
        <svg role="img" aria-label={label} width={width} height={HEIGHT} className="absolute inset-0 touch-pan-y select-none" onPointerMove={onMove} onPointerDown={onMove} onPointerLeave={() => setHover(null)}>
          {ticks.map((t) => (
            <g key={t}>
              <line x1={PAD.left} x2={width - PAD.right} y1={y(t)} y2={y(t)} stroke="#DCE4EC" strokeDasharray={t === 0 ? undefined : '4 4'} />
              <text x={PAD.left - 10} y={y(t) + 4} textAnchor="end" className="fill-slate-600 text-xs tabular-nums">{formatShort(t)}</text>
            </g>
          ))}
          {points.map((p, i) => ((points.length - 1 - i) % every === 0) && (
            <text key={p.day} x={x(i)} y={HEIGHT - 8} textAnchor={i === points.length - 1 && points.length > 1 ? 'end' : i === 0 && points.length > 1 ? 'start' : 'middle'} className="fill-slate-600 text-xs">{p.label}</text>
          ))}
          <path d={`${line}L${x(points.length - 1).toFixed(1)} ${y(0)}L${x(0).toFixed(1)} ${y(0)}Z`} fill="#00529C" fillOpacity="0.08" />
          <path d={line} fill="none" stroke="#00529C" strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" />
          {points.length <= 14 && points.map((p, i) => <circle key={p.day} cx={x(i)} cy={y(p.value)} r="3.5" fill="#fff" stroke="#00529C" strokeWidth="2" />)}
          {h && hover !== null && (
            <>
              <line x1={x(hover)} x2={x(hover)} y1={PAD.top} y2={PAD.top + innerH} stroke="#001E36" strokeOpacity="0.35" />
              <circle cx={x(hover)} cy={y(h.value)} r="5" fill="#FF6600" stroke="#fff" strokeWidth="2" />
            </>
          )}
        </svg>
      )}
      {h && hover !== null && (
        <div className="pointer-events-none absolute top-0 whitespace-nowrap rounded-lg bg-[#001E36] px-3 py-2 text-xs text-white" style={{ left: x(hover), transform: `translateX(${x(hover) > width / 2 ? 'calc(-100% - 10px)' : '10px'})` }}>
          <span className="block text-[#C4D3E1]">{h.day}</span><b className="text-sm font-bold tabular-nums">{format(h.value)}</b>
        </div>
      )}
      {empty && <p className="pointer-events-none absolute inset-0 flex items-center justify-center text-sm text-slate-600">Belum ada transaksi pada rentang ini.</p>}
    </div>
  );
}
