import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { ApiError } from '../auth/api.ts';

export const rupiah = (n: number) => `Rp${n.toLocaleString('id-ID')}`;
export const digitsOnly = (v: string) => v.replace(/\D/g, '');
export const errorText = (e: unknown) =>
  e instanceof ApiError ? e.message : 'Tidak dapat terhubung ke server. Coba lagi sebentar.';

export const inputCls = 'w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-[#001E36] disabled:bg-slate-100 disabled:text-slate-400';
export const btnPrimary = 'rounded-xl bg-[#001E36] text-white font-bold px-4 py-2 text-sm disabled:opacity-60';
export const btnGhost = 'rounded-xl border border-slate-300 text-slate-700 font-semibold px-3 py-1.5 text-xs hover:bg-slate-50 disabled:opacity-60';

export function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="block text-xs font-semibold text-slate-600">
      {label}
      <div className="mt-1 font-normal">{children}</div>
      {hint && <span className="mt-1 block text-[11px] font-normal text-slate-400">{hint}</span>}
    </label>
  );
}

export function Card({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <div className={`bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 ${className}`}>{children}</div>;
}

export const ErrorNote = ({ text }: { text: string | null }) =>
  text ? <p role="alert" className="text-sm text-red-600">{text}</p> : null;

export function Badge({ tone, children }: { tone: 'green' | 'slate' | 'amber'; children: ReactNode }) {
  const c = { green: 'bg-emerald-50 text-emerald-700', slate: 'bg-slate-100 text-slate-500', amber: 'bg-amber-50 text-amber-700' }[tone];
  return <span className={`inline-block rounded-full px-2 py-0.5 text-[11px] font-bold ${c}`}>{children}</span>;
}

/** Input angka Rupiah: hanya digit, ditampilkan dengan pemisah ribuan. */
export function MoneyInput({ value, onChange, disabled, placeholder }: { value: string; onChange: (v: string) => void; disabled?: boolean; placeholder?: string }) {
  return (
    <input
      className={inputCls} inputMode="numeric" disabled={disabled} placeholder={placeholder}
      value={value === '' ? '' : Number(value).toLocaleString('id-ID')}
      onChange={(e) => onChange(digitsOnly(e.target.value))}
    />
  );
}

/** Memuat data dari API dan menyediakan reload. */
export function useLoad<T>(fn: () => Promise<T>, refreshKey = 0) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const latest = useRef(fn); // selalu memakai fungsi terbaru (mis. rentang tanggal yang berubah)
  latest.current = fn;
  const reload = useCallback(async () => {
    try {
      setData(await latest.current());
      setError(null);
    } catch (e) {
      setError(errorText(e));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => { void reload(); }, [reload, refreshKey]);
  return { data, error, reload };
}
