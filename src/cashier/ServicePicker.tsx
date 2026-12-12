import type { CashierOptions } from './cashierApi.ts';

const FLOW: Record<string, string> = { CASH_IN_ACCOUNT_OUT: 'Tunai masuk ke laci', ACCOUNT_IN_CASH_OUT: 'Tunai keluar dari laci' };

/** Daftar layanan yang bisa dicatat. Memilih satu layanan membuka form (sheet di HP/tablet, panel kanan di layar lebar). */
export function ServicePicker({ services, selected, onPick }: { services: CashierOptions['services']; selected: string | null; onPick: (id: string) => void }) {
  return (
    <div role="radiogroup" aria-label="Pilih layanan" className="grid grid-cols-1 gap-2 min-[420px]:grid-cols-2 lg:grid-cols-1">
      {services.map((s) => {
        const on = s.id === selected;
        return (
          <button
            key={s.id} role="radio" aria-checked={on} onClick={() => onPick(s.id)}
            className={`rounded-2xl border bg-white p-3.5 text-left transition-shadow ${on ? 'border-[#001E36] shadow-[0_0_0_2px_#001E36]' : 'border-slate-200 hover:border-slate-300'}`}
          >
            <p className="text-sm font-extrabold text-[#001E36]">{s.name}</p>
            <p className="mt-0.5 text-xs text-slate-500">{FLOW[s.fundFlow] ?? ''}</p>
          </button>
        );
      })}
    </div>
  );
}
