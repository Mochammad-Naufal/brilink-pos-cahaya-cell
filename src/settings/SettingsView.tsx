import { useState, type ComponentType } from 'react';
import { ChevronRight, KeyRound, Landmark, Percent, Receipt } from 'lucide-react';
import type { OwnerProfileState } from '../owner/profileApi.ts';
import { AccountsTab } from './AccountsTab.tsx';
import { CommissionTab } from './CommissionTab.tsx';
import { PasswordPanel } from './PasswordPanel.tsx';
import { ProfileCard } from './ProfileCard.tsx';
import { ServicesTab } from './ServicesTab.tsx';
import { Card } from './ui.tsx';

type Page = 'services' | 'accounts' | 'commission' | 'security';
interface Row { id: Page; label: string; hint: string; icon: ComponentType<{ className?: string }>; tint: string }
const GROUPS: { title: string; rows: Row[] }[] = [
  {
    title: 'Operasional',
    rows: [
      { id: 'services', label: 'Layanan dan fee', hint: 'Jenis layanan dan tarif fee luar', icon: Receipt, tint: 'bg-sky-50 text-sky-600' },
      { id: 'accounts', label: 'Rekening dan kas', hint: 'Rekening bank, dompet digital, dan kas', icon: Landmark, tint: 'bg-emerald-50 text-emerald-600' },
      { id: 'commission', label: 'Komisi BRI', hint: 'Fee dalam dan persentase komisi per layanan', icon: Percent, tint: 'bg-amber-50 text-amber-600' },
    ],
  },
  { title: 'Akun', rows: [{ id: 'security', label: 'Keamanan', hint: 'Ganti password Anda', icon: KeyRound, tint: 'bg-violet-50 text-violet-600' }] },
];
const TITLE: Record<Page, string> = { services: 'Layanan dan fee', accounts: 'Rekening dan kas', commission: 'Komisi BRI', security: 'Keamanan' };

/** Pengaturan Owner: profil di atas, daftar pilihan di bawah (satu kolom). Memilih baris menggantikan daftar di halaman yang sama. */
export function SettingsView({ profile, fallbackName }: { profile: OwnerProfileState; fallbackName: string }) {
  const [page, setPage] = useState<Page | null>(null);

  if (page) {
    return (
      <div key={page} className="fx-slide mx-auto w-full max-w-4xl space-y-4">
        <div className="flex items-center gap-3">
          <button type="button" onClick={() => setPage(null)} className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3 py-1.5 text-sm font-semibold text-slate-700 hover:bg-slate-50">
            <span aria-hidden>←</span> Kembali
          </button>
          <h2 className="text-lg font-extrabold text-[#001E36]">{TITLE[page]}</h2>
        </div>
        {page === 'services' && <ServicesTab />}
        {page === 'accounts' && <AccountsTab />}
        {page === 'commission' && <CommissionTab />}
        {page === 'security' && <PasswordPanel />}
      </div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-xl space-y-5 pb-6">
      <ProfileCard state={profile} fallbackName={fallbackName} />
      {GROUPS.map((g) => (
        <section key={g.title} className="fx-fade">
          <h3 className="mb-1.5 px-2 text-sm font-bold text-slate-500">{g.title}</h3>
          <Card className="!p-0 overflow-hidden">
            <ul className="divide-y divide-slate-100">
              {g.rows.map((r) => (
                <li key={r.id}>
                  <button type="button" onClick={() => setPage(r.id)} className="flex w-full items-center gap-3 px-4 py-3.5 text-left transition-colors hover:bg-slate-50 active:bg-slate-100">
                    <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${r.tint}`}><r.icon className="h-5 w-5" /></span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-[15px] font-bold text-[#001E36]">{r.label}</span>
                      <span className="block truncate text-xs text-slate-500">{r.hint}</span>
                    </span>
                    <ChevronRight className="h-5 w-5 shrink-0 text-slate-300" />
                  </button>
                </li>
              ))}
            </ul>
          </Card>
        </section>
      ))}
    </div>
  );
}
