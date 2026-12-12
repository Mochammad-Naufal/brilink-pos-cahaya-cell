import { btnGhost, MoneyInput, inputCls, rupiah } from './ui.tsx';
import type { FeeTier } from './settingsApi.ts';

/** max = batas "sampai"; sys = fee dalam (BRI); share = bagian agen dari fee dalam; fee = fee luar. */
export interface TierRowState { max: string; sys: string; share: string; fee: string }

export const emptyTiers = (): TierRowState[] => [{ max: '', sys: '', share: '', fee: '' }];
export const tiersToRows = (tiers: FeeTier[]): TierRowState[] =>
  tiers.map((t) => ({ max: t.maxAmount === null ? '' : String(t.maxAmount), sys: String(t.systemFee), share: String(t.agentShare), fee: String(t.feeAmount) }));

/**
 * Batas bawah tiap jenjang dihitung otomatis (1 rupiah setelah batas atas sebelumnya) dan jenjang
 * terakhir selalu tanpa batas atas, sehingga Owner tidak mungkin membuat celah atau tumpang tindih.
 * Fee dalam dan bagian agen yang dikosongkan dianggap Rp0. Mengembalikan teks error bila ada isian yang belum benar.
 */
export function rowsToTiers(rows: TierRowState[]): { tiers: FeeTier[]; error: string | null } {
  const tiers: FeeTier[] = [];
  let min = 0;
  for (let i = 0; i < rows.length; i++) {
    const last = i === rows.length - 1;
    if (rows[i].fee === '') return { tiers, error: `Isi fee luar untuk jenjang ke-${i + 1} (isi 0 bila tidak ada).` };
    const sys = Number(rows[i].sys || 0);
    const share = Number(rows[i].share || 0);
    if (share > sys) return { tiers, error: `Jenjang ke-${i + 1}: bagian agen tidak boleh lebih besar dari fee dalam.` };
    if (!last) {
      if (rows[i].max === '') return { tiers, error: `Isi batas "sampai" untuk jenjang ke-${i + 1}.` };
      if (Number(rows[i].max) < min) return { tiers, error: `Batas "sampai" jenjang ke-${i + 1} harus minimal ${rupiah(min)}.` };
    }
    tiers.push({ minAmount: min, maxAmount: last ? null : Number(rows[i].max), feeAmount: Number(rows[i].fee), systemFee: sys, agentShare: share });
    if (!last) min = Number(rows[i].max) + 1;
  }
  return { tiers, error: null };
}

const Cell = ({ label, children }: { label: string; children: React.ReactNode }) => (
  <div className="min-w-0">
    <span className="mb-1 block text-[11px] font-semibold text-slate-500 lg:hidden">{label}</span>
    {children}
  </div>
);

export function TierEditor({ rows, onChange }: { rows: TierRowState[]; onChange: (rows: TierRowState[]) => void }) {
  const set = (i: number, patch: Partial<TierRowState>) => onChange(rows.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  let min = 0;
  return (
    <div className="space-y-3">
      <div className="hidden lg:grid grid-cols-[1fr_1fr_1fr_1fr_1fr_auto] gap-2 text-[11px] font-semibold text-slate-500">
        <span>Nominal dari</span><span>Sampai</span><span>Fee dalam (admin BRI)</span><span>Bagian agen</span><span>Fee luar (tunai)</span><span className="w-14" />
      </div>
      {rows.map((r, i) => {
        const last = i === rows.length - 1;
        const from = min;
        if (!last && r.max !== '') min = Number(r.max) + 1;
        const sys = Number(r.sys || 0);
        const share = Number(r.share || 0);
        const outer = Number(r.fee || 0);
        const bad = share > sys;
        return (
          <div key={i} className="rounded-xl border border-slate-200 p-2.5 lg:border-0 lg:p-0">
            <div className="grid grid-cols-2 gap-2 items-end sm:grid-cols-3 lg:grid-cols-[1fr_1fr_1fr_1fr_1fr_auto]">
              <Cell label="Nominal dari"><input className={inputCls} disabled value={rupiah(from)} aria-label={`Jenjang ${i + 1} dari`} /></Cell>
              <Cell label="Sampai">
                {last
                  ? <input className={inputCls} disabled value="Tanpa batas" aria-label={`Jenjang ${i + 1} sampai`} />
                  : <MoneyInput value={r.max} onChange={(v) => set(i, { max: v })} placeholder="Sampai (Rp)" />}
              </Cell>
              <Cell label="Fee dalam (admin BRI)"><MoneyInput value={r.sys} onChange={(v) => set(i, { sys: v })} placeholder="0" /></Cell>
              <Cell label="Bagian agen"><MoneyInput value={r.share} onChange={(v) => set(i, { share: v })} placeholder="0" /></Cell>
              <Cell label="Fee luar (tunai)"><MoneyInput value={r.fee} onChange={(v) => set(i, { fee: v })} placeholder="0" /></Cell>
              <button
                type="button" className={`${btnGhost} w-full sm:w-14 col-span-2 sm:col-span-1`} disabled={rows.length === 1}
                onClick={() => onChange(rows.filter((_, j) => j !== i))}
              >Hapus</button>
            </div>
            <p className={`mt-1.5 text-[11px] fx-fade ${bad ? 'text-red-600' : 'text-slate-500'}`} aria-live="polite">
              {bad
                ? 'Bagian agen tidak boleh lebih besar dari fee dalam.'
                : `Pendapatan agen ${rupiah(share + outer)} = bagian agen ${rupiah(share)} + fee luar ${rupiah(outer)}. Bagian BRI ${rupiah(sys - share)}.`}
            </p>
          </div>
        );
      })}
      <button type="button" className={btnGhost} onClick={() => onChange([...rows, { max: '', sys: '', share: '', fee: '' }])}>+ Tambah jenjang</button>
    </div>
  );
}
