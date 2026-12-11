import { useState } from 'react';
import { AttendanceTab } from './AttendanceTab.tsx';
import { TemplatesTab } from './TemplatesTab.tsx';
import { WeekPlanner } from './WeekPlanner.tsx';

const TABS = [
  { id: 'plan', label: 'Jadwal' },
  { id: 'attendance', label: 'Rekap Absensi' },
  { id: 'templates', label: 'Template Shift' },
] as const;

export function ScheduleView() {
  const [tab, setTab] = useState<(typeof TABS)[number]['id']>('plan');
  const [templatesVersion, setTemplatesVersion] = useState(0);
  return (
    <div className="space-y-4">
      <div role="tablist" className="flex gap-1 rounded-2xl bg-slate-100 p-1 w-full sm:w-fit overflow-x-auto">
        {TABS.map((t) => (
          <button
            key={t.id} role="tab" aria-selected={tab === t.id} onClick={() => setTab(t.id)}
            className={`whitespace-nowrap rounded-xl px-4 py-2 text-sm font-bold transition duration-150 active:scale-95 motion-reduce:transition-none ${tab === t.id ? 'bg-white text-[#001E36] shadow-xs' : 'text-slate-500 hover:bg-white/60 hover:text-slate-700'}`}
          >{t.label}</button>
        ))}
      </div>
      <div key={tab} className="fx-fade">
        {tab === 'plan' && <WeekPlanner templatesVersion={templatesVersion} />}
        {tab === 'attendance' && <AttendanceTab />}
        {tab === 'templates' && <TemplatesTab onChanged={() => setTemplatesVersion((n) => n + 1)} />}
      </div>
    </div>
  );
}
