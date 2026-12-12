import { useEffect, useState } from 'react';
import { rupiah } from '../settings/ui.tsx';
import type { ShiftState } from './cashierApi.ts';

function remaining(endAt: string, now: number) {
  const ms = new Date(endAt).getTime() - now;
  if (ms <= 0) return { text: 'Lewat jadwal', warn: true };
  const m = Math.ceil(ms / 60_000);
  const text = m >= 60 ? `${Math.floor(m / 60)}j ${m % 60}m` : `${m} menit`;
  return { text, warn: m <= 30 };
}

/** Tiga kartu di atas menu transaksi: saldo laci, jumlah transaksi shift ini, dan sisa waktu shift. */
export function SummaryCards({ state }: { state: ShiftState }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(t);
  }, []);
  const end = state.shift?.assignment?.endAt;
  const left = end ? remaining(end, now) : null;
  const card = 'rounded-2xl border border-slate-200 bg-white p-2.5 sm:p-4';
  const label = 'text-[11px] font-semibold text-slate-500 sm:text-xs';
  const value = 'mt-1 text-[13px] font-extrabold tabular-nums text-[#001E36] sm:text-xl';
  return (
    <div className="grid grid-cols-3 gap-2 sm:gap-3">
      <div className={card}><p className={label}>Saldo laci</p><p className={value}>{rupiah(state.drawer.balance)}</p></div>
      <div className={card}><p className={label}>Transaksi</p><p className={value}>{state.summary?.transactionCount ?? 0}</p></div>
      <div className={card}>
        <p className={label}>Sisa waktu</p>
        <p className={`${value} ${left?.warn ? '!text-[#E55C00]' : ''}`}>{left?.text ?? '—'}</p>
      </div>
    </div>
  );
}
