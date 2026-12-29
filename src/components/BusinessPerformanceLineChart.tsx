import React, { useState, useId, useEffect } from 'react';
import { DailyPerformancePoint } from '../types/dashboard';
import { formatIDR, formatNumber, formatShort } from '../utils/format';

interface BusinessPerformanceLineChartProps {
  data7Days: DailyPerformancePoint[];
  data30Days: DailyPerformancePoint[];
  isLoading?: boolean;
}

export const BusinessPerformanceLineChart: React.FC<BusinessPerformanceLineChartProps> = ({
  data7Days,
  data30Days,
  isLoading = false,
}) => {
  const gradientId = useId();
  const filterId = useId();
  const [activeRange, setActiveRange] = useState<'7d' | '30d'>('7d');
  const [metricMode, setMetricMode] = useState<'volume' | 'txCount'>('volume');
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);

  const activeData = activeRange === '7d' ? data7Days : data30Days;

  // Total calculations
  const totalVolume = activeData.reduce((acc, d) => acc + d.volume, 0);
  const totalTx = activeData.reduce((acc, d) => acc + d.txCount, 0);

  const isEmpty = totalTx === 0; // tanpa transaksi, garis bantu tidak diberi angka karangan

  // Responsive state for mobile viewport
  const [isMobile, setIsMobile] = useState<boolean>(() => {
    if (typeof window !== 'undefined') {
      return window.innerWidth < 768;
    }
    return false;
  });

  useEffect(() => {
    const handleResize = () => {
      setIsMobile(window.innerWidth < 768);
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  // SVG dimensions: Pada mobile dibuat khusus (385x275) agar grafik tampak besar, tinggi, dan terbaca jelas
  // Pada desktop tetap 720x330 untuk mengisi ruang widget yang terkunci
  const width = isMobile ? 385 : 720;
  const height = isMobile ? 275 : 330;
  const paddingLeft = isMobile ? 44 : 48;
  const paddingRight = isMobile ? 14 : 48;
  const paddingTop = isMobile ? 20 : 26;
  const paddingBottom = isMobile ? 30 : 34;
  const innerW = width - paddingLeft - paddingRight;
  const innerH = height - paddingTop - paddingBottom;

  // Skala vertikal otomatis: puncak data dibulatkan ke angka "bagus" dengan 4 garis bantu.
  const dynamicScale = React.useMemo(() => {
    const values = activeData.map((d) => (metricMode === 'volume' ? d.volume : d.txCount));
    const peak = Math.max(...values, 1);
    const rough = (peak * 1.15) / 4;
    const magnitude = Math.pow(10, Math.floor(Math.log10(rough)));
    const norm = rough / magnitude;
    const niceNorm = norm <= 1 ? 1 : norm <= 2 ? 2 : norm <= 2.5 ? 2.5 : norm <= 5 ? 5 : 10;
    const step = Math.max(niceNorm * magnitude, 1);
    const ceiling = step * 4;
    const ticks: number[] = [];
    for (let v = 0; v <= ceiling; v += step) ticks.push(v);
    return { maxVal: ceiling, minVal: 0, ticks, step };
  }, [activeData, metricMode]);

  // Calculate coordinates with dynamicScale
  const points = activeData.map((d, i) => {
    const val = metricMode === 'volume' ? d.volume : d.txCount;
    const x = paddingLeft + (i / (activeData.length - 1 || 1)) * innerW;
    const y = paddingTop + innerH - ((val - dynamicScale.minVal) / (dynamicScale.maxVal - dynamicScale.minVal || 1)) * innerH;
    return { x, y, data: d, val };
  });

  // Monotone Cubic Spline (Fritsch-Carlson) path generation
  // Ensures C1 continuity and 0-tangent at local extrema, meaning peaks and valleys
  // occur EXACTLY at the data point coordinate without sag or overshoot.
  const createMonotoneSplinePath = (pts: { x: number; y: number }[]): string => {
    const n = pts.length;
    if (n === 0) return '';
    if (n === 1) return `M ${pts[0].x} ${pts[0].y}`;
    if (n === 2) return `M ${pts[0].x} ${pts[0].y} L ${pts[1].x} ${pts[1].y}`;

    const dxs: number[] = [];
    const dys: number[] = [];
    const slopes: number[] = [];
    for (let i = 0; i < n - 1; i++) {
      const dx = pts[i + 1].x - pts[i].x;
      const dy = pts[i + 1].y - pts[i].y;
      dxs.push(dx);
      dys.push(dy);
      slopes.push(dx === 0 ? 0 : dy / dx);
    }

    const tangents: number[] = new Array(n);
    tangents[0] = slopes[0];
    tangents[n - 1] = slopes[n - 2];

    for (let i = 1; i < n - 1; i++) {
      const m0 = slopes[i - 1];
      const m1 = slopes[i];
      // Local peak or valley: horizontal tangent so apex sits directly on data point
      if (m0 * m1 <= 0) {
        tangents[i] = 0;
      } else {
        tangents[i] = (m0 + m1) / 2;
      }
    }

    // Fritsch-Carlson condition to prevent overshoot
    for (let i = 0; i < n - 1; i++) {
      const m = slopes[i];
      if (m === 0) {
        tangents[i] = 0;
        tangents[i + 1] = 0;
      } else {
        const alpha = tangents[i] / m;
        const beta = tangents[i + 1] / m;
        const s = alpha * alpha + beta * beta;
        if (s > 9) {
          const tau = 3 / Math.sqrt(s);
          tangents[i] = tau * alpha * m;
          tangents[i + 1] = tau * beta * m;
        }
      }
    }

    // Generate cubic Bezier commands
    let path = `M ${pts[0].x.toFixed(2)} ${pts[0].y.toFixed(2)}`;
    for (let i = 0; i < n - 1; i++) {
      const p1 = pts[i];
      const p2 = pts[i + 1];
      const dx = dxs[i];
      const cp1x = p1.x + dx / 3;
      const cp1y = p1.y + (tangents[i] * dx) / 3;
      const cp2x = p2.x - dx / 3;
      const cp2y = p2.y - (tangents[i + 1] * dx) / 3;

      path += ` C ${cp1x.toFixed(2)} ${cp1y.toFixed(2)}, ${cp2x.toFixed(2)} ${cp2y.toFixed(2)}, ${p2.x.toFixed(2)} ${p2.y.toFixed(2)}`;
    }

    return path;
  };

  const linePath = createMonotoneSplinePath(points);
  const areaPath = points.length
    ? `${linePath} L ${points[points.length - 1].x.toFixed(2)} ${paddingTop + innerH} L ${points[0].x.toFixed(2)} ${paddingTop + innerH} Z`
    : '';

  const activeHover = hoveredIndex !== null ? points[hoveredIndex] : points[points.length - 1];

  if (isLoading) {
    return (
      <div className="bg-white rounded-3xl p-5 border border-slate-200/90 shadow-2xs animate-pulse h-80 flex flex-col justify-between">
        <div className="flex justify-between items-center">
          <div className="h-4 bg-slate-200 rounded w-44"></div>
          <div className="h-7 bg-slate-200 rounded w-48"></div>
        </div>
        <div className="h-48 bg-slate-100 rounded-2xl"></div>
      </div>
    );
  }

  return (
    <div className="bg-white rounded-3xl p-4 sm:p-5 border border-slate-200/90 shadow-2xs flex flex-col relative h-full overflow-hidden">
      {/* Top Header: Title, Metric switcher, and Period Range Tabs */}
      <div className="shrink-0 flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-2 border-b border-slate-100/60 mb-1">
        <div>
          <div className="flex items-center gap-2">
            <h3 className="text-sm font-bold text-[#001E36]">Performa Bisnis</h3>
            <span className="text-[10px] font-bold text-[#00529C] bg-[#00529C]/10 px-2 py-0.5 rounded-full">
              Grafik Garis
            </span>
          </div>
          <div className="text-xl md:text-2xl font-extrabold text-[#001E36] tabular-nums mt-0.5">
            {metricMode === 'volume'
              ? formatIDR(totalVolume)
              : `${formatNumber(totalTx)} Tx`}
          </div>
        </div>

        {/* Right Controls: Metric switch & 7 Hari / 30 Hari / Custom Range */}
        {/* On Mobile: 2 dedicated clean rows with equal-width grid and zero text wrapping */}
        {/* On Desktop: Side-by-side neat pills on the right */}
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 w-full sm:w-auto">
          {/* 1. Metric toggle */}
          <div className="grid grid-cols-2 sm:flex sm:items-center bg-slate-100 p-0.5 rounded-xl sm:rounded-full text-xs sm:text-[11px] w-full sm:w-auto">
            <button
              type="button"
              onClick={() => setMetricMode('volume')}
              className={`px-3 py-1.5 sm:py-1 rounded-lg sm:rounded-full font-semibold whitespace-nowrap transition-all text-center cursor-pointer ${
                metricMode === 'volume'
                  ? 'bg-white text-[#001E36] shadow-2xs'
                  : 'text-slate-500 hover:text-[#001E36]'
              }`}
            >
              Volume (Rp)
            </button>
            <button
              type="button"
              onClick={() => setMetricMode('txCount')}
              className={`px-3 py-1.5 sm:py-1 rounded-lg sm:rounded-full font-semibold whitespace-nowrap transition-all text-center cursor-pointer ${
                metricMode === 'txCount'
                  ? 'bg-white text-[#001E36] shadow-2xs'
                  : 'text-slate-500 hover:text-[#001E36]'
              }`}
            >
              Frekuensi (Tx)
            </button>
          </div>

          {/* 2. Period Range Tabs */}
          <div className="grid grid-cols-2 sm:flex sm:items-center bg-slate-100 p-0.5 rounded-xl sm:rounded-full text-xs sm:text-[11px] w-full sm:w-auto relative">
            <button
              type="button"
              onClick={() => { setActiveRange('7d'); setHoveredIndex(null); }}
              className={`px-3 py-1.5 sm:py-1 rounded-lg sm:rounded-full font-semibold whitespace-nowrap transition-all text-center cursor-pointer ${
                activeRange === '7d'
                  ? 'bg-[#001E36] text-white shadow-2xs'
                  : 'text-slate-600 hover:text-[#001E36]'
              }`}
            >
              7 Hari
            </button>
            <button
              type="button"
              onClick={() => { setActiveRange('30d'); setHoveredIndex(null); }}
              className={`px-3 py-1.5 sm:py-1 rounded-lg sm:rounded-full font-semibold whitespace-nowrap transition-all text-center cursor-pointer ${
                activeRange === '30d'
                  ? 'bg-[#001E36] text-white shadow-2xs'
                  : 'text-slate-600 hover:text-[#001E36]'
              }`}
            >
              30 Hari
            </button>
          </div>
        </div>
      </div>

      {/* SVG Line Chart - tinggi mengikuti gambar, tanpa ruang kosong di atasnya */}
      <div className="flex-1 w-full flex flex-col justify-end relative select-none mt-2">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="w-full h-auto sm:h-full max-h-[380px] overflow-visible"
          onMouseLeave={() => setHoveredIndex(null)}
        >
          <defs>
            <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#00529C" stopOpacity="0.22" />
              <stop offset="100%" stopColor="#00529C" stopOpacity="0.0" />
            </linearGradient>

            {/* Filter Drop Shadow for Tooltip */}
            <filter id={filterId} x="-20%" y="-30%" width="140%" height="180%">
              <feDropShadow dx="0" dy="2.5" stdDeviation="3" floodColor="#001E36" floodOpacity="0.3" />
            </filter>
          </defs>

          {/* Horizontal dotted grid lines - Dinamis mengikuti dynamicScale */}
          {dynamicScale.ticks.map((tickVal, idx) => {
            const ratio = (tickVal - dynamicScale.minVal) / (dynamicScale.maxVal - dynamicScale.minVal || 1);
            const y = paddingTop + innerH * (1 - ratio);
            return (
              <g key={idx}>
                <line
                  x1={paddingLeft}
                  y1={y}
                  x2={width - paddingRight}
                  y2={y}
                  stroke="#E2E8F0"
                  strokeWidth="1"
                  strokeDasharray="3 3"
                />
                <text
                  x={paddingLeft - (isMobile ? 6 : 8)}
                  y={y + 3.5}
                  textAnchor="end"
                  fontSize={isMobile ? "11" : "10"}
                  className="fill-slate-500 font-mono font-medium tabular-nums"
                >
                  {metricMode === 'volume'
                    ? isEmpty && tickVal > 0 ? '' : formatShort(tickVal)
                    : isEmpty && tickVal > 0 ? '' : tickVal}
                </text>
              </g>
            );
          })}

          {/* Gradient Area under line */}
          <path d={areaPath} fill={`url(#${gradientId})`} />

          {/* Vertical guideline for active point (behind the line) */}
          {activeHover && (
            <line
              x1={activeHover.x}
              y1={paddingTop}
              x2={activeHover.x}
              y2={paddingTop + innerH}
              stroke="#00529C"
              strokeWidth="1.5"
              strokeDasharray="3 3"
              strokeOpacity="0.4"
            />
          )}

          {/* Smooth Line in Secondary Blue (#00529C) */}
          <path
            d={linePath}
            fill="none"
            stroke="#00529C"
            strokeWidth={isMobile ? "3.5" : "3.75"}
            strokeLinecap="round"
            strokeLinejoin="round"
          />

          {/* Vertical slice trigger bands for silky smooth mouse tracking and touch tapping */}
          {points.map((pt, idx) => {
            const stepX = innerW / (points.length - 1 || 1);
            const sliceX = idx === 0 ? paddingLeft : pt.x - stepX / 2;
            const sliceW =
              idx === 0 || idx === points.length - 1
                ? stepX / 2 + (idx === 0 ? stepX / 2 : paddingRight)
                : stepX;
            return (
              <rect
                key={`slice-${idx}`}
                x={sliceX}
                y={paddingTop - 10}
                width={sliceW}
                height={innerH + 30}
                fill="#000000"
                fillOpacity="0"
                style={{ pointerEvents: 'all' }}
                className="cursor-pointer"
                onMouseEnter={() => setHoveredIndex(idx)}
                onClick={() => setHoveredIndex(idx)}
                onTouchStart={() => setHoveredIndex(idx)}
              />
            );
          })}

          {/* Data Points */}
          {points.map((pt, idx) => {
            const isHovered = hoveredIndex === idx;
            const isSelected = activeHover === pt;
            const shouldShowLabel =
              activeRange === '7d'
                ? true
                : isMobile
                ? idx % 4 === 0 || idx === points.length - 1
                : idx % 2 === 0 || idx === points.length - 1;

            return (
              <g
                key={idx}
                onMouseEnter={() => setHoveredIndex(idx)}
                onClick={() => setHoveredIndex(idx)}
                onTouchStart={() => setHoveredIndex(idx)}
                className="cursor-pointer"
                style={{ pointerEvents: 'all' }}
              >
                {/* Large touch target */}
                <circle cx={pt.x} cy={pt.y} r={isMobile ? "24" : "22"} fill="#000000" fillOpacity="0" style={{ pointerEvents: 'all' }} />

                {/* Subtle outer halo for selected/hovered point */}
                {isSelected && (
                  <circle
                    cx={pt.x}
                    cy={pt.y}
                    r={isMobile ? "11" : "10.5"}
                    fill="#00529C"
                    fillOpacity="0.16"
                    className="pointer-events-none"
                  />
                )}

                {/* Point circle marker */}
                <circle
                  cx={pt.x}
                  cy={pt.y}
                  r={isSelected ? (isMobile ? 6 : 6) : (isMobile ? 4.5 : 4.5)}
                  fill="#FFFFFF"
                  stroke="#00529C"
                  strokeWidth={isSelected ? 3.5 : 2.5}
                  className="transition-all duration-150 pointer-events-none"
                />

                {/* X Axis Labels */}
                {shouldShowLabel && (
                  <text
                    x={pt.x}
                    y={paddingTop + innerH + (isMobile ? 18 : 20)}
                    textAnchor="middle"
                    fontSize={isMobile ? "10.5" : "10"}
                    className={`font-medium transition-colors pointer-events-none ${
                      isSelected ? 'fill-[#001E36] font-bold' : 'fill-slate-400'
                    }`}
                  >
                    {pt.data.date}
                  </text>
                )}
              </g>
            );
          })}

          {/* In-SVG Data Point Tooltip Callout: Auto-flips below if point is near top edge */}
          {activeHover && (() => {
            const isVolume = metricMode === 'volume';
            const valText = isVolume ? formatIDR(activeHover.data.volume) : `${formatNumber(activeHover.data.txCount)} Tx`;
            const dateText = `${activeHover.data.date}:`;
            
            // Tooltip dimensions
            const pillW = isVolume ? (isMobile ? 168 : 172) : (isMobile ? 122 : 122);
            const pillH = 28;
            const arrowH = 6;
            const arrowHalfW = 5;
            const gap = 10; // gap from circle center to arrow tip
            
            const isNearTop = activeHover.y < (isMobile ? 54 : 50);

            // Center the pill horizontally above the point by default
            let pillX = -pillW / 2;
            
            // Clamp within SVG boundary so pill never gets cut off
            const minX = (isMobile ? 8 : 14) - activeHover.x;
            const maxX = (width - (isMobile ? 8 : 14)) - activeHover.x - pillW;
            if (pillX < minX) pillX = minX;
            if (pillX > maxX) pillX = maxX;
            
            const pillY = isNearTop ? gap + arrowH : -gap - arrowH - pillH;

            return (
              <g
                transform={`translate(${activeHover.x}, ${activeHover.y})`}
                className="pointer-events-none transition-all duration-150"
              >
                {/* Tooltip Pill Box */}
                <rect
                  x={pillX}
                  y={pillY}
                  width={pillW}
                  height={pillH}
                  rx="10"
                  ry="10"
                  fill="#001E36"
                  filter={`url(#${filterId})`}
                />

                {/* Pointer Arrow */}
                {isNearTop ? (
                  <path
                    d={`M ${-arrowHalfW} ${gap + arrowH} L ${arrowHalfW} ${gap + arrowH} L 0 ${gap} Z`}
                    fill="#001E36"
                  />
                ) : (
                  <path
                    d={`M ${-arrowHalfW} ${-gap - arrowH} L ${arrowHalfW} ${-gap - arrowH} L 0 ${-gap} Z`}
                    fill="#001E36"
                  />
                )}

                {/* Tooltip Text: Date & Value */}
                <text
                  x={pillX + 11}
                  y={pillY + 18}
                  fill="#FFFFFF"
                  fontSize="11"
                  fontWeight="700"
                  fontFamily="ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace"
                >
                  {dateText}{' '}
                  <tspan fill="#FF6600" fontWeight="800">
                    {valText}
                  </tspan>
                </text>
              </g>
            );
          })()}
        </svg>
      </div>
    </div>
  );
};
