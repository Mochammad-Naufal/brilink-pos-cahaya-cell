import { btnGhost, inputCls, MoneyInput, rupiah } from './ui.tsx';
import type { FeeTier } from './settingsApi.ts';

export interface TierRowState { max: string; fee: string }

export const emptyTiers = (): TierRowState[] => [{ max: '', fee: '' }];
export const tiersToRows = (tiers: FeeTier[]): TierRowState[] =>
  tiers.map((t) => ({ max: t.maxAmount === null ? '' : String(t.maxAmount), fee: String(t.feeAmount) }));

/**
 * Batas bawah tiap jenjang dihitung otomatis (1 rupiah setelah batas atas sebelumnya) dan jenjang
 * terakhir selalu tanpa batas atas, sehingga Owner tidak mungkin membuat celah atau tumpang tindih.
 * Mengembalikan teks error bila ada isian yang belum benar.
 */
export function rowsToTiers(rows: TierRowState[]): { tiers: FeeTier[]; error: string | null } {
  const tiers: FeeTier[] = [];
  let min = 0;
  for (let i = 0; i < rows.length; i++) {
    const last = i === rows.length - 1;
    if (rows[i].fee === '') return { tiers, error: `Isi fee untuk jenjang ke-${i + 1}.` };
    if (!last) {
      if (rows[i].max === '') return { tiers, error: `Isi batas "sampai" untuk jenjang ke-${i + 1}.` };
      if (Number(rows[i].max) < min) return { tiers, error: `Batas "sampai" jenjang ke-${i + 1} harus minimal ${rupiah(min)}.` };
    }
    tiers.push({ minAmount: min, maxAmount: last ? null : Number(rows[i].max), feeAmount: Number(rows[i].fee) });
    if (!last) min = Number(rows[i].max) + 1;
  }
  return { tiers, error: null };
}

export function TierEditor({ rows, onChange }: { rows: TierRowState[]; onChange: (rows: TierRowState[]) => void }) {
  const set = (i: number, patch: Partial<TierRowState>) => onChange(rows.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  let min = 0;
  return (
    <div className="space-y-2">
      <div className="hidden sm:grid grid-cols-[1fr_1fr_1fr_auto] gap-2 text-[11px] font-semibold text-slate-500">
        <span>Nominal dari</span><span>Sampai</span><span>Fee</span><span className="w-14" />
      </div>
      {rows.map((r, i) => {
        const last = i === rows.length - 1;
        const from = min;
        if (!last && r.max !== '') min = Number(r.max) + 1;
        return (
          <div key={i} className="grid grid-cols-2 sm:grid-cols-[1fr_1fr_1fr_auto] gap-2 items-center">
            <input className={inputCls} disabled value={rupiah(from)} aria-label={`Jenjang ${i + 1} dari`} />
            {last
              ? <input className={inputCls} disabled value="Tanpa batas" aria-label={`Jenjang ${i + 1} sampai`} />
              : <MoneyInput value={r.max} onChange={(v) => set(i, { max: v })} placeholder="Sampai (Rp)" />}
            <MoneyInput value={r.fee} onChange={(v) => set(i, { fee: v })} placeholder="Fee (Rp)" />
            <button
              type="button" className={`${btnGhost} w-14`} disabled={rows.length === 1}
              onClick={() => onChange(rows.filter((_, j) => j !== i))}
            >Hapus</button>
          </div>
        );
      })}
      <button type="button" className={btnGhost} onClick={() => onChange([...rows, { max: '', fee: '' }])}>+ Tambah jenjang</button>
    </div>
  );
}
