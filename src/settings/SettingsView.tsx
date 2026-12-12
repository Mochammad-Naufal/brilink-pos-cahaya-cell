import { useState } from 'react';
import { AccountsTab } from './AccountsTab.tsx';
import { CommissionTab } from './CommissionTab.tsx';
import { ServicesTab } from './ServicesTab.tsx';

const TABS = [
  { id: 'services', label: 'Layanan & Fee' },
  { id: 'accounts', label: 'Rekening & Kas' },
  { id: 'commission', label: 'Komisi BRI' },
] as const;

export function SettingsView() {
  const [tab, setTab] = useState<(typeof TABS)[number]['id']>('services');
  return (
    <div className="space-y-4">
      <div role="tablist" className="flex gap-1 rounded-2xl bg-slate-100 p-1 w-full sm:w-fit overflow-x-auto">
        {TABS.map((t) => (
          <button
            key={t.id} role="tab" aria-selected={tab === t.id} onClick={() => setTab(t.id)}
            className={`whitespace-nowrap rounded-xl px-4 py-2 text-sm font-bold ${tab === t.id ? 'bg-white text-[#001E36] shadow-xs' : 'text-slate-500'}`}
          >{t.label}</button>
        ))}
      </div>
      {tab === 'services' && <ServicesTab />}
      {tab === 'accounts' && <AccountsTab />}
      {tab === 'commission' && <CommissionTab />}
    </div>
  );
}
