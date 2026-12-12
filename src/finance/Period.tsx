import { useState } from 'react';
import { addDays, rangeLabel, todayIso } from '../utils/dates.ts';
import { inputCls } from '../settings/ui.tsx';

export interface PeriodValue { from: string; to: string }
type Preset = 'today' | '7d' | 'month' | 'lastmonth' | 'custom';

const firstOfMonth = (iso: string) => `${iso.slice(0, 7)}-01`;
function presetRange(p: Exclude<Preset, 'custom'>): PeriodValue {
  const today = todayIso();
  if (p === 'today') return { from: today, to: today };
  if (p === '7d') return { from: addDays(today, -6), to: today };
  if (p === 'month') return { from: firstOfMonth(today), to: today };
  const endLast = addDays(firstOfMonth(today), -1);
  return { from: firstOfMonth(endLast), to: endLast };
}
const LABELS: Array<[Preset, string]> = [['today', 'Hari ini'], ['7d', '7 hari'], ['month', 'Bulan ini'], ['lastmonth', 'Bulan lalu'], ['custom', 'Pilih tanggal']];

export const defaultPeriod = (): PeriodValue => presetRange('month');

/** Pilihan periode: preset cepat atau rentang tanggal sendiri (maksimal 366 hari, dicek server). */
export function PeriodPicker({ value, onChange }: { value: PeriodValue; onChange: (p: PeriodValue) => void }) {
  const [preset, setPreset] = useState<Preset>('month');
  const pick = (p: Preset) => {
    setPreset(p);
    if (p !== 'custom') onChange(presetRange(p));
  };
  return (
    <div className="space-y-2">
      <div role="group" aria-label="Periode" className="flex flex-wrap gap-1.5">
        {LABELS.map(([id, label]) => (
          <button
            key={id} type="button" aria-pressed={preset === id} onClick={() => pick(id)}
            className={`rounded-full border px-3 py-1.5 text-xs font-bold transition-colors ${preset === id ? 'border-[#001E36] bg-[#001E36] text-white' : 'border-slate-300 bg-white text-slate-600 hover:bg-slate-50'}`}
          >{label}</button>
        ))}
      </div>
      {preset === 'custom' && (
        <div className="fx-fade flex flex-wrap items-center gap-2">
          <input type="date" aria-label="Dari tanggal" className={`${inputCls} !w-auto`} value={value.from} max={value.to} onChange={(e) => e.target.value && onChange({ ...value, from: e.target.value })} />
          <span className="text-xs text-slate-500">sampai</span>
          <input type="date" aria-label="Sampai tanggal" className={`${inputCls} !w-auto`} value={value.to} min={value.from} max={todayIso()} onChange={(e) => e.target.value && onChange({ ...value, to: e.target.value })} />
        </div>
      )}
      <p className="text-xs text-slate-500">{rangeLabel(value.from, value.to)}</p>
    </div>
  );
}
