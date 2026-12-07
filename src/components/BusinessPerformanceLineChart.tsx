import React, { useState, useId, useRef, useEffect } from 'react';
import { DailyPerformancePoint } from '../types/dashboard';
import { formatIDR, formatNumber } from '../data/mockData';
import { Calendar, ChevronDown, Check, X } from 'lucide-react';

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
  const [activeRange, setActiveRange] = useState<'7d' | '30d' | 'custom'>('7d');
  const [metricMode, setMetricMode] = useState<'volume' | 'txCount'>('volume');
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);

  // Custom range dates
  const [customStartDate, setCustomStartDate] = useState('2026-10-01');
  const [customEndDate, setCustomEndDate] = useState('2026-10-10');
  const [showCustomModal, setShowCustomModal] = useState(false);
  const customPickerRef = useRef<HTMLDivElement>(null);

  // Close floating custom picker on click outside
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent | TouchEvent) => {
      if (customPickerRef.current && !customPickerRef.current.contains(e.target as Node)) {
        setShowCustomModal(false);
      }
    };
    if (showCustomModal) {
      document.addEventListener('mousedown', handleClickOutside);
      document.addEventListener('touchstart', handleClickOutside);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('touchstart', handleClickOutside);
    };
  }, [showCustomModal]);

  // Custom data generator from 30 days slice
  const customData = React.useMemo(() => {
    return data30Days.slice(-10);
  }, [data30Days]);

  const activeData =
    activeRange === '7d'
      ? data7Days
      : activeRange === '30d'
      ? data30Days
      : customData;

  // Total calculations
  const totalVolume = activeData.reduce((acc, d) => acc + d.volume, 0);
  const totalTx = activeData.reduce((acc, d) => acc + d.txCount, 0);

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

  // Rentang nominal vertikal lebih tinggi dan dinamis mengikuti performa
  const dynamicScale = React.useMemo(() => {
    const values = activeData.map((d) => (metricMode === 'volume' ? d.volume : d.txCount));
    const peak = Math.max(...values, 1);

    if (metricMode === 'volume') {
      let ceiling: number;
      let step: number;

      if (peak <= 25000000) {
        ceiling = 40000000;
        step = 10000000;
      } else if (peak <= 50000000) {
        ceiling = 80000000;
        step = 20000000;
      } else if (peak <= 85000000) {
        ceiling = 120000000;
        step = 30000000;
      } else if (peak <= 140000000) {
        // Peak saat ini (~118.45M) masuk di sini: Ceiling 200jt dengan step 50jt
        // Menghasilkan garis nominal: 0, 50jt, 100jt, 150jt, 200jt (jauh lebih tinggi dari 136jt sebelumnya)
        ceiling = 200000000;
        step = 50000000;
      } else if (peak <= 220000000) {
        ceiling = 300000000;
        step = 75000000;
      } else {
        const roughStep = (peak * 1.5) / 4;
        const magnitude = Math.pow(10, Math.floor(Math.log10(roughStep)));
        step = Math.ceil(roughStep / magnitude) * magnitude;
        ceiling = step * 4;
      }

      const ticks: number[] = [];
      for (let v = 0; v <= ceiling; v += step) {
        ticks.push(v);
      }
      return { maxVal: ceiling, minVal: 0, ticks, step };
    } else {
      // Frekuensi (Tx)
      let ceiling: number;
      let step: number;

      if (peak <= 50) {
        ceiling = 80;
        step = 20;
      } else if (peak <= 150) {
        ceiling = 200;
        step = 50;
      } else if (peak <= 380) {
        // Peak ~348 Tx masuk di sini: Ceiling 500 Tx dengan step 125 Tx (0, 125, 250, 375, 500)
        ceiling = 500;
        step = 125;
      } else if (peak <= 800) {
        ceiling = 1000;
        step = 250;
      } else {
        const roughStep = (peak * 1.4) / 4;
        const magnitude = Math.pow(10, Math.floor(Math.log10(roughStep)));
        step = Math.ceil(roughStep / magnitude) * magnitude;
        ceiling = step * 4;
      }

      const ticks: number[] = [];
      for (let v = 0; v <= ceiling; v += step) {
        ticks.push(v);
      }
      return { maxVal: ceiling, minVal: 0, ticks, step };
    }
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
          <div className="grid grid-cols-3 sm:flex sm:items-center bg-slate-100 p-0.5 rounded-xl sm:rounded-full text-xs sm:text-[11px] w-full sm:w-auto relative">
            <button
              type="button"
              onClick={() => { setActiveRange('7d'); setShowCustomModal(false); setHoveredIndex(null); }}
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
              onClick={() => { setActiveRange('30d'); setShowCustomModal(false); setHoveredIndex(null); }}
              className={`px-3 py-1.5 sm:py-1 rounded-lg sm:rounded-full font-semibold whitespace-nowrap transition-all text-center cursor-pointer ${
                activeRange === '30d'
                  ? 'bg-[#001E36] text-white shadow-2xs'
                  : 'text-slate-600 hover:text-[#001E36]'
              }`}
            >
              30 Hari
            </button>
            
            <div className="relative">
              <button
                type="button"
                onClick={() => { 
                  setShowCustomModal(!showCustomModal); 
                  setHoveredIndex(null); 
                }}
                className={`w-full px-3 py-1.5 sm:py-1 rounded-lg sm:rounded-full font-semibold whitespace-nowrap transition-all flex items-center justify-center gap-1 cursor-pointer ${
                  activeRange === 'custom'
                    ? 'bg-[#FF6600] text-white shadow-2xs'
                    : 'text-slate-600 hover:text-[#001E36]'
                }`}
              >
                <Calendar className="w-3.5 h-3.5" />
                <span>Custom</span>
              </button>

              {/* Floating Custom Date Range Popover - Tanpa menutupi / menghilangkan grafik */}
              {showCustomModal && (
                <div
                  ref={customPickerRef}
                  className="absolute right-0 top-full mt-2 w-[calc(100vw-3rem)] max-w-xs sm:w-80 bg-white rounded-2xl shadow-2xl border border-slate-200/90 p-4 z-40 animate-in fade-in zoom-in-95"
                >
                  {/* Popover Header */}
                  <div className="flex items-center justify-between pb-2 border-b border-slate-100 mb-2.5">
                    <div className="flex items-center gap-2">
                      <div className="w-6 h-6 rounded-lg bg-orange-100 text-[#FF6600] flex items-center justify-center">
                        <Calendar className="w-3.5 h-3.5" />
                      </div>
                      <div>
                        <h4 className="text-xs font-bold text-[#001E36]">Pilih Rentang Tanggal</h4>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setShowCustomModal(false)}
                      className="text-slate-400 hover:text-slate-600 p-1 rounded-lg hover:bg-slate-100 transition-colors cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  {/* Quick Preset Chips */}
                  <div className="flex items-center gap-1.5 mb-3 flex-wrap">
                    <button
                      type="button"
                      onClick={() => {
                        setCustomStartDate('2026-10-04');
                        setCustomEndDate('2026-10-10');
                      }}
                      className="px-2 py-0.5 text-[10px] font-medium bg-slate-100 hover:bg-slate-200 text-slate-600 rounded-md transition-colors cursor-pointer"
                    >
                      7 Hari Terakhir
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setCustomStartDate('2026-09-27');
                        setCustomEndDate('2026-10-10');
                      }}
                      className="px-2 py-0.5 text-[10px] font-medium bg-slate-100 hover:bg-slate-200 text-slate-600 rounded-md transition-colors cursor-pointer"
                    >
                      14 Hari
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setCustomStartDate('2026-10-01');
                        setCustomEndDate('2026-10-10');
                      }}
                      className="px-2 py-0.5 text-[10px] font-medium bg-slate-100 hover:bg-slate-200 text-slate-600 rounded-md transition-colors cursor-pointer"
                    >
                      Bulan Ini
                    </button>
                  </div>

                  {/* Date Input Pickers */}
                  <div className="grid grid-cols-2 gap-2 text-xs">
                    <div>
                      <label className="text-[10px] font-semibold text-slate-500 block mb-1">
                        Tanggal Mulai
                      </label>
                      <input
                        type="date"
                        value={customStartDate}
                        onChange={(e) => setCustomStartDate(e.target.value)}
                        className="w-full px-2 py-1.5 border border-slate-200 rounded-lg text-xs text-[#001E36] focus:outline-none focus:ring-1 focus:ring-[#FF6600] focus:border-[#FF6600] bg-slate-50/70"
                      />
                    </div>
                    <div>
                      <label className="text-[10px] font-semibold text-slate-500 block mb-1">
                        Tanggal Akhir
                      </label>
                      <input
                        type="date"
                        value={customEndDate}
                        onChange={(e) => setCustomEndDate(e.target.value)}
                        className="w-full px-2 py-1.5 border border-slate-200 rounded-lg text-xs text-[#001E36] focus:outline-none focus:ring-1 focus:ring-[#FF6600] focus:border-[#FF6600] bg-slate-50/70"
                      />
                    </div>
                  </div>

                  {/* Action Buttons */}
                  <div className="flex items-center justify-end gap-2 pt-2.5 border-t border-slate-100 mt-3">
                    <button
                      type="button"
                      onClick={() => setShowCustomModal(false)}
                      className="px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
                    >
                      Batal
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setActiveRange('custom');
                        setShowCustomModal(false);
                      }}
                      className="px-3.5 py-1.5 text-xs font-bold text-white bg-[#FF6600] hover:bg-[#E55C00] active:scale-98 rounded-lg transition-all shadow-2xs cursor-pointer"
                    >
                      Terapkan Rentang
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* SVG Line Chart - Tampilan Mobile Diperbesar (min-h-[260px]) & SVG ViewBox Responsif */}
      <div className="flex-1 min-h-[250px] sm:min-h-[280px] lg:min-h-0 w-full flex flex-col justify-end relative select-none mt-2">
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
                    ? tickVal === 0 ? '0' : `${Math.round(tickVal / 1000000)}jt`
                    : tickVal}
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
