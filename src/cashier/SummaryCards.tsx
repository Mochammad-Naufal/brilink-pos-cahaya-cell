import { useEffect, useState } from 'react';
import { rupiah } from '../settings/ui.tsx';
import { BottomSheet } from './BottomSheet.tsx';
import type { AccountFlow, ShiftState } from './cashierApi.ts';

function remaining(endAt: string, now: number) {
  const ms = new Date(endAt).getTime() - now;
  if (ms <= 0) return { text: 'Lewat jadwal', warn: true };
  const m = Math.ceil(ms / 60_000);
  const text = m >= 60 ? `${Math.floor(m / 60)}j ${m % 60}m` : `${m} menit`;
  return { text, warn: m <= 30 };
}

/** Rp 1.250.000, atau -Rp 1.250.000 bila minus. */
const rupiahSigned = (v: number) => (v < 0 ? `-${rupiah(Math.abs(v))}` : rupiah(v));

/**
 * Kartu di atas menu transaksi: saldo laci, saldo rekening (rekening dipilih kasir), jumlah transaksi shift ini, dan sisa waktu shift.
 * `accounts` null = belum ada shift atau belum termuat; kartu rekening disembunyikan sampai ada datanya.
 */
export function SummaryCards({ state, accounts, accountId, onPickAccount }: {
  state: ShiftState; accounts: AccountFlow[] | null; accountId: string | null; onPickAccount: (id: string) => void;
}) {
  const [now, setNow] = useState(() => Date.now());
  const [picking, setPicking] = useState(false);
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(t);
  }, []);
  const end = state.shift?.assignment?.endAt;
  const left = end ? remaining(end, now) : null;
  const card = 'rounded-2xl border border-slate-200 bg-white p-3 sm:p-4';
  const label = 'text-[11px] font-semibold text-slate-500 sm:text-xs';
  const value = 'mt-1 text-sm font-extrabold tabular-nums text-[#001E36] sm:text-xl';

  const acc = accounts && accounts.length > 0 ? accounts.find((a) => a.id === accountId) ?? accounts[0] : null;
  return (
    <>
      <div className={`grid gap-2 sm:gap-3 ${accounts ? 'grid-cols-2 lg:grid-cols-4' : 'grid-cols-3'}`}>
        <div className={card}><p className={label}>Saldo laci</p>{state.drawer.balance === null ? <p className="mt-1 text-xs font-semibold text-slate-500">Tampil lagi setelah hitung ulang terkirim</p> : <p className={value}>{rupiah(state.drawer.balance)}</p>}</div>
        {accounts && (
          acc ? (
            <button
              type="button" onClick={() => setPicking(true)} aria-haspopup="dialog" aria-label={`Saldo rekening ${acc.name}. Ketuk untuk memilih rekening lain.`}
              className={`${card} text-left transition-colors hover:bg-slate-50 active:bg-slate-100`}
            >
              <p className={`${label} flex items-center justify-between gap-1`}>
                <span className="truncate">Saldo {acc.name}</span>
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="shrink-0"><path d="M6 9l6 6 6-6" /></svg>
              </p>
              <p className={`${value} ${acc.balance < 0 ? '!text-red-600' : ''}`}>{rupiahSigned(acc.balance)}</p>
              <p className="mt-1 flex flex-wrap gap-x-2 text-[10px] leading-snug text-slate-500 sm:text-[11px]">
                <span className="whitespace-nowrap">Awal {rupiahSigned(acc.opening)}</span>
                <span className="whitespace-nowrap">Masuk {rupiah(acc.in)}</span>
                <span className="whitespace-nowrap">Keluar {rupiah(acc.out)}</span>
              </p>
            </button>
          ) : (
            <div className={card}><p className={label}>Saldo rekening</p><p className="mt-1 text-xs text-slate-500">Belum ada rekening bank atau digital aktif.</p></div>
          )
        )}
        <div className={card}><p className={label}>Transaksi</p><p className={value}>{state.summary?.transactionCount ?? 0}</p></div>
        <div className={card}>
          <p className={label}>Sisa waktu</p>
          <p className={`${value} ${left?.warn ? '!text-[#E55C00]' : ''}`}>{left?.text ?? '—'}</p>
        </div>
      </div>

      {picking && accounts && (
        <BottomSheet title="Pilih rekening" onClose={() => setPicking(false)}>
          <ul className="space-y-2" role="listbox" aria-label="Rekening">
            {accounts.map((a) => {
              const active = a.id === acc?.id;
              return (
                <li key={a.id}>
                  <button
                    type="button" role="option" aria-selected={active}
                    onClick={() => { onPickAccount(a.id); setPicking(false); }}
                    className={`w-full rounded-2xl border p-3 text-left ${active ? 'border-[#00529C] bg-white ring-1 ring-[#00529C]' : 'border-slate-200 bg-white hover:bg-slate-50'}`}
                  >
                    <span className="flex items-baseline justify-between gap-3">
                      <span className="min-w-0 truncate text-sm font-bold text-[#001E36]">{a.name}</span>
                      <span className={`shrink-0 text-sm font-extrabold tabular-nums ${a.balance < 0 ? 'text-red-600' : 'text-[#001E36]'}`}>{rupiahSigned(a.balance)}</span>
                    </span>
                    <span className="mt-0.5 block text-[11px] text-slate-500">Awal {rupiahSigned(a.opening)} · Masuk {rupiah(a.in)} · Keluar {rupiah(a.out)}</span>
                  </button>
                </li>
              );
            })}
          </ul>
          <p className="mt-3 text-[11px] leading-snug text-slate-500">Dihitung sejak shift ini dibuka. Rekening dipakai bersama, jadi pergerakan oleh kasir lain atau Owner ikut terhitung. Transaksi yang dibatalkan tidak dihitung.</p>
        </BottomSheet>
      )}
    </>
  );
}
