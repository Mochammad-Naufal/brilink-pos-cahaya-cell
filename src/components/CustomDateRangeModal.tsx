import { BackLayer } from '../nav/BackLayer';
import React, { useState, useEffect, useMemo } from 'react';
import { 
  Calendar as CalendarIcon, 
  X, 
  Check, 
  Info
} from 'lucide-react';
import { addDays, todayIso } from '../utils/dates';

interface CustomDateRangeModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialStartDate?: string;
  initialEndDate?: string;
  onApply: (startDate: string, endDate: string) => void;
}

export const CustomDateRangeModal: React.FC<CustomDateRangeModalProps> = ({
  isOpen,
  onClose,
  initialStartDate = addDays(todayIso(), -6),
  initialEndDate = todayIso(),
  onApply,
}) => {
  const [startDate, setStartDate] = useState<string>(initialStartDate);
  const [endDate, setEndDate] = useState<string>(initialEndDate);
  const [activePreset, setActivePreset] = useState<string>('month');
  const [viewMonth, setViewMonth] = useState<string>(initialEndDate.slice(0, 7)); // YYYY-MM

  // Interactive Calendar Selection States
  const [rangeAnchor, setRangeAnchor] = useState<string | null>(null);
  const [hoveredDate, setHoveredDate] = useState<string | null>(null);

  // Synchronize initial dates when opening
  useEffect(() => {
    if (isOpen) {
      setStartDate(initialStartDate);
      setEndDate(initialEndDate);
      setViewMonth(initialEndDate.slice(0, 7));
      setRangeAnchor(null);
      setHoveredDate(null);
    }
  }, [isOpen, initialStartDate, initialEndDate]);

  if (!isOpen) return null;

  // Preset handlers
  const applyPreset = (presetKey: string) => {
    setActivePreset(presetKey);
    setRangeAnchor(null);
    setHoveredDate(null);

    const t = todayIso();
    const firstOfMonth = `${t.slice(0, 8)}01`;
    const prevMonthEnd = addDays(firstOfMonth, -1);
    const presets: Record<string, [string, string]> = {
      today: [t, t],
      '3d': [addDays(t, -2), t],
      '7d': [addDays(t, -6), t],
      '14d': [addDays(t, -13), t],
      month: [firstOfMonth, t],
      prev_month: [`${prevMonthEnd.slice(0, 8)}01`, prevMonthEnd],
    };
    const range = presets[presetKey];
    if (range) {
      setStartDate(range[0]);
      setEndDate(range[1]);
    }
  };

  // Helper formatting for DD/MM/YYYY display
  const formatDateDDMMYYYY = (dateStr: string) => {
    try {
      const [year, month, day] = dateStr.split('-');
      return `${day.padStart(2, '0')}/${month.padStart(2, '0')}/${year}`;
    } catch {
      return dateStr;
    }
  };

  // Calculate day difference
  const calculateDays = () => {
    try {
      const s = new Date(startDate).getTime();
      const e = new Date(endDate).getTime();
      const diffTime = Math.abs(e - s);
      const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24)) + 1;
      return diffDays;
    } catch {
      return 1;
    }
  };

  // Calendar click handler for range selection
  const handleCalendarDateClick = (dayDateStr: string) => {
    setActivePreset('custom');
    if (!rangeAnchor) {
      // Step 1: Click first date -> set as start & end, wait for second date
      setRangeAnchor(dayDateStr);
      setStartDate(dayDateStr);
      setEndDate(dayDateStr);
    } else {
      // Step 2: Click second date -> finalize range
      if (dayDateStr < rangeAnchor) {
        setStartDate(dayDateStr);
        setEndDate(rangeAnchor);
      } else {
        setStartDate(rangeAnchor);
        setEndDate(dayDateStr);
      }
      setRangeAnchor(null);
      setHoveredDate(null);
    }
  };

  // Dynamic range preview during hover
  const effectiveStart = useMemo(() => {
    if (rangeAnchor && hoveredDate) {
      return hoveredDate < rangeAnchor ? hoveredDate : rangeAnchor;
    }
    return startDate;
  }, [rangeAnchor, hoveredDate, startDate]);

  const effectiveEnd = useMemo(() => {
    if (rangeAnchor && hoveredDate) {
      return hoveredDate > rangeAnchor ? hoveredDate : rangeAnchor;
    }
    return endDate;
  }, [rangeAnchor, hoveredDate, endDate]);

  const handleApply = () => {
    // Validate start <= end
    if (new Date(startDate) > new Date(endDate)) {
      onApply(endDate, startDate);
    } else {
      onApply(startDate, endDate);
    }
    onClose();
  };

  const daysCount = calculateDays();

  // Kalender bulan yang sedang dilihat
  const MONTH_NAMES = ['Januari','Februari','Maret','April','Mei','Juni','Juli','Agustus','September','Oktober','November','Desember'];
  const [viewY, viewM] = viewMonth.split('-').map(Number);
  const daysInViewMonth = new Date(Date.UTC(viewY, viewM, 0)).getUTCDate();
  const leadingBlanks = new Date(Date.UTC(viewY, viewM - 1, 1)).getUTCDay(); // 0 = Minggu
  const monthDays = Array.from({ length: daysInViewMonth }, (_, i) => i + 1);
  const shiftMonth = (delta: number) => {
    const d = new Date(Date.UTC(viewY, viewM - 1 + delta, 1));
    setViewMonth(`${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`);
  };
  const today = todayIso();
  const firstOfMonth = `${today.slice(0, 8)}01`;
  const prevMonthEnd = addDays(firstOfMonth, -1);
  const short = (iso: string) => { const [, m, d] = iso.split('-').map(Number); return `${String(d).padStart(2, '0')} ${MONTH_NAMES[m - 1].slice(0, 3)}`; };
  const presetSub: Record<string, string> = {
    today: short(today),
    '3d': `${short(addDays(today, -2))} - ${short(today)}`,
    '7d': `${short(addDays(today, -6))} - ${short(today)}`,
    '14d': `${short(addDays(today, -13))} - ${short(today)}`,
    month: `${short(firstOfMonth)} - ${short(today)}`,
    prev_month: `${MONTH_NAMES[Number(prevMonthEnd.slice(5, 7)) - 1]} ${prevMonthEnd.slice(0, 4)}`,
  };

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-[#001E36]/65 backdrop-blur-sm animate-in fade-in duration-200">
      <BackLayer onBack={onClose} form={false} />
      <div 
        className="bg-white rounded-3xl shadow-2xl border border-slate-200 w-full max-w-xl overflow-hidden flex flex-col animate-in zoom-in-95 duration-200"
        role="dialog"
        aria-modal="true"
        aria-labelledby="modal-title"
      >
        {/* Header Bar */}
        <div className="px-6 py-4.5 border-b border-slate-100 flex items-center justify-between bg-gradient-to-r from-slate-50 via-white to-orange-50/30">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-gradient-to-br from-[#FF6600] to-[#E55C00] text-white flex items-center justify-center shadow-md shadow-orange-500/20 shrink-0">
              <CalendarIcon className="w-5 h-5" />
            </div>
            <div>
              <h3 id="modal-title" className="text-base sm:text-lg font-black text-[#001E36] tracking-tight">
                Pilih Rentang Tanggal Kustom
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Tentukan periode waktu analisis transaksi dan performa gerai
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors flex items-center justify-center cursor-pointer"
            aria-label="Tutup popup"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body Content */}
        <div className="p-5 sm:p-6 space-y-4 overflow-y-auto max-h-[calc(88vh-140px)]">
          {/* 1. Quick Presets (Pilihan Cepat) */}
          <div>
            <label className="text-[11px] font-extrabold text-slate-400 uppercase tracking-wider block mb-2">
              Pilihan Cepat Periode
            </label>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {[
                { id: 'today', label: 'Hari Ini', sub: presetSub.today },
                { id: '3d', label: '3 Hari Terakhir', sub: presetSub['3d'] },
                { id: '7d', label: '7 Hari Terakhir', sub: presetSub['7d'] },
                { id: '14d', label: '14 Hari Terakhir', sub: presetSub['14d'] },
                { id: 'month', label: 'Bulan Ini', sub: presetSub.month },
                { id: 'prev_month', label: 'Bulan Lalu', sub: presetSub.prev_month },
              ].map((preset) => {
                const isActive = activePreset === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => applyPreset(preset.id)}
                    className={`p-2.5 rounded-xl border text-left transition-all cursor-pointer flex flex-col justify-between ${
                      isActive
                        ? 'bg-orange-50 border-[#FF6600] text-[#D04D00] shadow-2xs ring-2 ring-[#FF6600]/20'
                        : 'bg-slate-50 hover:bg-slate-100/80 border-slate-200 text-slate-700 hover:border-slate-300'
                    }`}
                  >
                    <span className="text-xs font-bold leading-snug">{preset.label}</span>
                    <span className="text-[10px] text-slate-400 font-mono mt-0.5">{preset.sub}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 2. Tanggal Mulai & Tanggal Akhir Display Cards (Hanya Tampilan, Fungsi Pemilihan pada Kalender) */}
          <div>
            <label className="text-[11px] font-extrabold text-slate-400 uppercase tracking-wider block mb-2">
              Rentang Tanggal Spesifik
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 items-stretch">
              {/* Tanggal Mulai Card */}
              <div className="p-3.5 rounded-2xl bg-white border border-slate-200 shadow-2xs transition-all">
                <div className="flex items-center justify-between text-xs text-slate-500 mb-1.5 font-semibold">
                  <span>Tanggal Mulai:</span>
                  <span className="text-[10px] font-mono text-[#00529C] font-bold">Mulai</span>
                </div>
                <div className="w-full text-sm font-bold text-[#001E36] bg-slate-50 px-3.5 py-2.5 rounded-xl border border-slate-200 flex items-center justify-between select-none">
                  <span className="font-mono tracking-tight">{formatDateDDMMYYYY(startDate)}</span>
                  <CalendarIcon className="w-4 h-4 text-[#00529C]" />
                </div>
              </div>

              {/* Tanggal Akhir Card */}
              <div className="p-3.5 rounded-2xl bg-white border border-slate-200 shadow-2xs transition-all">
                <div className="flex items-center justify-between text-xs text-slate-500 mb-1.5 font-semibold">
                  <span>Tanggal Akhir:</span>
                  <span className="text-[10px] font-mono text-[#FF6600] font-bold">Selesai</span>
                </div>
                <div className="w-full text-sm font-bold text-[#001E36] bg-slate-50 px-3.5 py-2.5 rounded-xl border border-slate-200 flex items-center justify-between select-none">
                  <span className="font-mono tracking-tight">{formatDateDDMMYYYY(endDate)}</span>
                  <CalendarIcon className="w-4 h-4 text-[#FF6600]" />
                </div>
              </div>
            </div>
          </div>

          {/* 3. Kalender Pemilihan Rentang Tanggal */}
          <div className="p-4 bg-slate-50/80 rounded-2xl border border-slate-200/80">
            <div className="flex items-center justify-between text-xs font-bold text-[#001E36] mb-3">
              <span className="flex items-center gap-1.5">
                <button type="button" aria-label="Bulan sebelumnya" onClick={() => shiftMonth(-1)} className="px-1.5 rounded hover:bg-slate-200 cursor-pointer">‹</button>
                <CalendarIcon className="w-3.5 h-3.5 text-[#00529C]" />
                Kalender — {MONTH_NAMES[viewM - 1]} {viewY}
                <button type="button" aria-label="Bulan berikutnya" onClick={() => shiftMonth(1)} className="px-1.5 rounded hover:bg-slate-200 cursor-pointer">›</button>
              </span>
              <span className="text-[11px] font-semibold text-slate-500">
                {rangeAnchor ? (
                  <span className="text-[#FF6600] font-bold animate-pulse">
                    Pilih tanggal akhir...
                  </span>
                ) : (
                  <span>{daysCount} Hari Terpilih</span>
                )}
              </span>
            </div>

            {/* Days Grid */}
            <div 
              className="grid grid-cols-7 gap-y-1 gap-x-0.5 text-center text-xs"
              onMouseLeave={() => setHoveredDate(null)}
            >
              {['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'].map((d) => (
                <div key={d} className="text-[10px] font-bold text-slate-400 py-1">
                  {d}
                </div>
              ))}
              {Array.from({ length: leadingBlanks }, (_, i) => <div key={`pad-${i}`} />)}
              {monthDays.map((dayNum) => {
                const dayDateStr = `${viewMonth}-${String(dayNum).padStart(2, '0')}`;
                const isStart = dayDateStr === effectiveStart;
                const isEnd = dayDateStr === effectiveEnd;
                const isSelected = dayDateStr >= effectiveStart && dayDateStr <= effectiveEnd;

                return (
                  <button
                    key={dayNum}
                    type="button"
                    onClick={() => handleCalendarDateClick(dayDateStr)}
                    onMouseEnter={() => {
                      if (rangeAnchor) setHoveredDate(dayDateStr);
                    }}
                    className={`py-1.5 text-xs font-semibold transition-all cursor-pointer select-none ${
                      isStart && isEnd
                        ? 'bg-[#FF6600] text-white font-extrabold rounded-xl shadow-xs'
                        : isStart
                        ? 'bg-[#FF6600] text-white font-extrabold rounded-l-xl shadow-xs'
                        : isEnd
                        ? 'bg-[#FF6600] text-white font-extrabold rounded-r-xl shadow-xs'
                        : isSelected
                        ? 'bg-orange-100 text-[#D04D00] font-bold rounded-none'
                        : 'text-slate-700 hover:bg-orange-50 hover:text-[#FF6600] rounded-xl'
                    }`}
                  >
                    {dayNum}
                  </button>
                );
              })}
            </div>
          </div>

          {/* 4. Rentang Ringkasan Banner */}
          <div className="p-3 bg-blue-50/70 border border-blue-200/70 rounded-xl flex items-center justify-between gap-3 text-xs text-[#00529C]">
            <div className="flex items-center gap-2">
              <Info className="w-4 h-4 shrink-0" />
              <span>
                Total durasi: <strong className="font-bold">{daysCount} Hari</strong> ({startDate} s.d. {endDate})
              </span>
            </div>
            <span className="text-[10px] font-bold bg-white text-[#00529C] px-2 py-0.5 rounded-md border border-blue-200 shrink-0">
              Aktif
            </span>
          </div>
        </div>

        {/* Footer Actions */}
        <div className="px-6 py-4 border-t border-slate-100 flex items-center justify-between gap-3 bg-slate-50/80">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2.5 rounded-xl border border-slate-200 text-slate-700 hover:bg-slate-200/70 font-bold text-xs transition-colors cursor-pointer"
          >
            Batal
          </button>

          <button
            type="button"
            onClick={handleApply}
            className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#FF6600] to-[#E55C00] hover:from-[#E55C00] hover:to-[#D04D00] active:scale-98 text-white font-bold text-xs shadow-md shadow-orange-500/20 transition-all flex items-center gap-2 cursor-pointer"
          >
            <Check className="w-4 h-4" />
            <span>Terapkan Rentang Tanggal</span>
          </button>
        </div>
      </div>
    </div>
  );
};
