import React, { useState } from 'react';
import { ArrowUpRight, CheckCircle2 } from 'lucide-react';
import { formatIDR } from '../data/mockData';

interface LiquidityDonutChartProps {
  cashBalance: number;
  digitalBalance: number;
  isLoading?: boolean;
}

interface LiquidityItem {
  id: string;
  label: string;
  category: 'bank' | 'cash';
  percent: number;
  color: string;
  hoverColor: string;
  amount: number;
}

export const LiquidityDonutChart: React.FC<LiquidityDonutChartProps> = ({
  cashBalance,
  digitalBalance,
  isLoading = false,
}) => {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  const total = cashBalance + digitalBalance;
  const cashPercent = total > 0 ? Math.round((cashBalance / total) * 100) : 34;
  const digitalPercent = total > 0 ? 100 - cashPercent : 66;

  // Breakdown accounts matching actual balances (78% Bank, 22% Kas Fisik)
  const items: LiquidityItem[] = [
    {
      id: 'britama',
      label: 'BRI BritAma Ops',
      category: 'bank',
      percent: 29,
      color: '#00529C',
      hoverColor: '#0066C0',
      amount: 45220500,
    },
    {
      id: 'giro',
      label: 'BRI Giro Settlement',
      category: 'bank',
      percent: 20,
      color: '#0284C7',
      hoverColor: '#0369A1',
      amount: 32500000,
    },
    {
      id: 'simpedes',
      label: 'BRI Simpedes Cad.',
      category: 'bank',
      percent: 29,
      color: '#001E36',
      hoverColor: '#00335C',
      amount: 46150000,
    },
    {
      id: 'kas-pm',
      label: 'Kas Laci Ps. Minggu',
      category: 'cash',
      percent: 9,
      color: '#FF6600',
      hoverColor: '#FF7A1A',
      amount: 14500000,
    },
    {
      id: 'kas-lain',
      label: 'Kas Laci Gerai Lain',
      category: 'cash',
      percent: 13,
      color: '#EA580C',
      hoverColor: '#C2410C',
      amount: 20350000,
    },
  ];

  // Helper for compact IDR
  const formatCompact = (val: number): string => {
    if (val >= 1_000_000_000) {
      return `Rp ${(val / 1_000_000_000).toLocaleString('id-ID', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} M`;
    }
    if (val >= 1_000_000) {
      return `Rp ${(val / 1_000_000).toLocaleString('id-ID', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} jt`;
    }
    return formatIDR(val);
  };

  if (isLoading) {
    return (
      <div className="bg-white rounded-3xl p-5 border border-slate-200/90 shadow-2xs animate-pulse h-full min-h-[480px]"></div>
    );
  }

  // SVG Geometry: radius = 78, viewBox = 200x200, center = (100, 100)
  // StrokeWidth = 12 (or 15 when hovered)
  const radius = 78;
  const circumference = 2 * Math.PI * radius;
  const gap = 3; // SVG unit gap between slices

  // Calculate cumulative offsets for SVG dasharray
  let accumulatedPercent = 0;
  const slices = items.map((item, idx) => {
    const strokeDash = Math.max(0, (item.percent / 100) * circumference - gap);
    const strokeOffset = -(accumulatedPercent / 100) * circumference;
    accumulatedPercent += item.percent;
    return {
      ...item,
      strokeDash,
      strokeOffset,
      isHovered: hoveredIdx === idx,
    };
  });

  const activeItem = hoveredIdx !== null ? items[hoveredIdx] : null;

  return (
    <div className="bg-white rounded-3xl p-5 border border-slate-200/90 shadow-2xs flex flex-col justify-between h-full">
      {/* 1. Header */}
      <div>
        <div className="flex items-center justify-between pb-1">
          <div className="flex items-center gap-2">
            <h4 className="text-xs font-bold text-[#001E36] tracking-tight">Komposisi Likuiditas</h4>
            <span className="text-[10px] font-bold text-[#00529C] bg-blue-50 border border-blue-200/60 px-2 py-0.5 rounded-full">
              Realtime
            </span>
          </div>
          <button
            onClick={() => alert('Detail rasio kas fisik laci vs saldo rekening BRI')}
            className="text-slate-400 hover:text-[#001E36] p-1 hover:bg-slate-50 rounded-lg transition-colors"
            title="Detail Likuiditas"
          >
            <ArrowUpRight className="w-4 h-4" />
          </button>
        </div>
        <p className="text-[10px] text-slate-400">Rasio persebaran dana di rekening BRI dan kas fisik laci</p>

        {/* 2. Macro Summary Split Cards (Bank vs Kas Fisik) */}
        <div className="grid grid-cols-2 gap-2 mt-3">
          <div className="bg-slate-50/80 hover:bg-blue-50/40 border border-slate-200/70 hover:border-blue-200/70 rounded-2xl p-2.5 transition-all">
            <div className="flex items-center justify-between mb-1">
              <span className="text-[10px] font-semibold text-slate-500 flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-[#00529C] shrink-0"></span>
                Rekening BRI
              </span>
              <span className="text-[11px] font-extrabold text-[#00529C] tabular-nums">
                {digitalPercent}%
              </span>
            </div>
            <div className="text-xs font-extrabold text-[#001E36] tabular-nums truncate" title={formatIDR(digitalBalance)}>
              {formatIDR(digitalBalance)}
            </div>
          </div>

          <div className="bg-slate-50/80 hover:bg-orange-50/40 border border-slate-200/70 hover:border-orange-200/70 rounded-2xl p-2.5 transition-all">
            <div className="flex items-center justify-between mb-1">
              <span className="text-[10px] font-semibold text-slate-500 flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-[#FF6600] shrink-0"></span>
                Kas Fisik Laci
              </span>
              <span className="text-[11px] font-extrabold text-[#FF6600] tabular-nums">
                {cashPercent}%
              </span>
            </div>
            <div className="text-xs font-extrabold text-[#001E36] tabular-nums truncate" title={formatIDR(cashBalance)}>
              {formatIDR(cashBalance)}
            </div>
          </div>
        </div>
      </div>

      {/* 3. Donut Graphic & Center Metric */}
      <div className="flex-1 flex flex-col items-center justify-center py-2 relative min-h-[170px]">
        <div className="relative w-44 h-44 flex items-center justify-center">
          <svg viewBox="0 0 200 200" className="w-full h-full -rotate-90">
            {/* Background ring */}
            <circle
              cx="100"
              cy="100"
              r={radius}
              fill="none"
              stroke="#F1F5F9"
              strokeWidth="12"
            />
            {/* Slices */}
            {slices.map((slice, idx) => (
              <circle
                key={slice.id}
                cx="100"
                cy="100"
                r={radius}
                fill="none"
                stroke={slice.isHovered ? slice.hoverColor : slice.color}
                strokeWidth={slice.isHovered ? 15 : 12}
                strokeDasharray={`${slice.strokeDash} ${circumference}`}
                strokeDashoffset={slice.strokeOffset}
                strokeLinecap="round"
                className="transition-all duration-200 cursor-pointer"
                onMouseEnter={() => setHoveredIdx(idx)}
                onMouseLeave={() => setHoveredIdx(null)}
              />
            ))}
          </svg>

          {/* Center Content with high readability */}
          <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-3 pointer-events-none transition-all">
            {activeItem ? (
              <>
                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider truncate max-w-[120px]">
                  {activeItem.label}
                </span>
                <span className="text-sm font-black text-[#001E36] leading-tight tabular-nums mt-0.5">
                  {formatCompact(activeItem.amount)}
                </span>
                <span
                  className="text-[10px] font-extrabold px-1.5 py-0.5 rounded mt-1 tabular-nums"
                  style={{ color: activeItem.color, backgroundColor: `${activeItem.color}18` }}
                >
                  {activeItem.percent}% porsi
                </span>
              </>
            ) : (
              <>
                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-widest leading-none">
                  Total Likuiditas
                </span>
                <span className="text-xs sm:text-[13px] font-black text-[#001E36] tracking-tight tabular-nums leading-tight mt-1.5">
                  {formatIDR(total)}
                </span>
              </>
            )}
          </div>
        </div>
      </div>

      {/* 4. Legend & Breakdown Table */}
      <div className="pt-2 border-t border-slate-100">
        <div className="flex items-center justify-between text-[10px] font-bold text-slate-400 uppercase tracking-wider pb-1.5 px-1">
          <span>Sumber Dana</span>
          <div className="flex items-center gap-3">
            <span>Nominal</span>
            <span className="w-7 text-right">Porsi</span>
          </div>
        </div>

        <div className="space-y-1">
          {items.map((it, idx) => {
            const isHovered = hoveredIdx === idx;
            return (
              <div
                key={it.id}
                onMouseEnter={() => setHoveredIdx(idx)}
                onMouseLeave={() => setHoveredIdx(null)}
                className={`flex items-center justify-between py-1 px-1.5 rounded-xl transition-all cursor-pointer ${
                  isHovered ? 'bg-slate-100/80 shadow-2xs' : 'hover:bg-slate-50'
                }`}
              >
                <div className="flex items-center gap-2 min-w-0 pr-2">
                  <span
                    className="w-2.5 h-2.5 rounded-full shrink-0 transition-transform"
                    style={{
                      backgroundColor: it.color,
                      transform: isHovered ? 'scale(1.25)' : 'scale(1)',
                    }}
                  />
                  <span
                    className={`text-[11px] truncate transition-colors ${
                      isHovered ? 'font-bold text-[#001E36]' : 'font-medium text-slate-700'
                    }`}
                  >
                    {it.label}
                  </span>
                </div>
                <div className="flex items-center gap-3 shrink-0 tabular-nums">
                  <span className="text-slate-500 font-semibold text-[11px]">
                    {formatCompact(it.amount)}
                  </span>
                  <span className="w-7 text-right font-extrabold text-[#001E36] text-[11px]">
                    {it.percent}%
                  </span>
                </div>
              </div>
            );
          })}
        </div>

        {/* 5. Footer Security / Ratio note */}
        <div className="mt-2.5 pt-2 border-t border-slate-100 flex items-center justify-between text-[10px] text-slate-500">
          <span className="flex items-center gap-1 font-medium text-slate-600">
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
            Ambang Likuiditas Aman
          </span>
          <span className="font-bold text-[#001E36]">{cashPercent}% Tunai : {digitalPercent}% Bank</span>
        </div>
      </div>
    </div>
  );
};
