import type { ReactNode } from 'react';

export type Tab = 'catat' | 'riwayat' | 'jadwal' | 'tutup';

const ic = (d: ReactNode) => (
  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{d}</svg>
);
const ITEMS: { id: Tab; label: string; icon: ReactNode }[] = [
  { id: 'catat', label: 'Transaksi', icon: ic(<><path d="M4 8h13l-3-3" /><path d="M20 16H7l3 3" /></>) },
  { id: 'riwayat', label: 'Riwayat', icon: ic(<><path d="M5 4h14v16l-3-2-2 2-2-2-2 2-2-2-3 2z" /><path d="M9 9h6M9 13h4" /></>) },
  { id: 'jadwal', label: 'Jadwal', icon: ic(<><rect x="4" y="5" width="16" height="15" rx="2" /><path d="M4 10h16M9 3v4M15 3v4" /></>) },
  { id: 'tutup', label: 'Tutup Shift', icon: ic(<><rect x="5" y="11" width="14" height="9" rx="2" /><path d="M8 11V8a4 4 0 018 0v3" /></>) },
];

/** Navigasi bawah melayang; titik oranye bergeser ke item aktif. Selalu di bawah di semua ukuran layar. */
export function CashierNav({ tab, onChange }: { tab: Tab; onChange: (t: Tab) => void }) {
  const idx = ITEMS.findIndex((i) => i.id === tab);
  return (
    <nav aria-label="Menu kasir" className="pointer-events-none fixed inset-x-0 bottom-3 z-30 flex justify-center px-3">
      <div className="pointer-events-auto relative grid w-full max-w-md grid-cols-4 rounded-3xl border border-slate-200 bg-white shadow-[0_10px_30px_rgba(0,30,54,0.16)]">
        <span
          aria-hidden="true"
          className="nav-dot absolute top-1.5 h-1.5 w-1.5 rounded-full bg-[#FF6600] transition-[left] duration-300 ease-out"
          style={{ left: `calc(${idx * 25 + 12.5}% - 3px)` }}
        />
        {ITEMS.map((i) => {
          const on = i.id === tab;
          return (
            <button
              key={i.id} onClick={() => onChange(i.id)} aria-current={on ? 'page' : undefined}
              className={`flex flex-col items-center gap-0.5 rounded-3xl px-1 pb-2 pt-4 text-[11px] font-bold transition-colors ${on ? 'text-[#001E36]' : 'text-slate-400 hover:text-slate-600'}`}
            >
              {i.icon}
              <span>{i.label}</span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
