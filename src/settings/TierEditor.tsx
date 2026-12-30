import { useState } from 'react';
import { Input, Money, StubTicket, Tear, Ticket } from './ticket.tsx';
import { rupiah } from './ui.tsx';
import type { FeeTier } from './settingsApi.ts';

/** max = batas "sampai"; sys = fee dalam (potongan BRI); pct = komisi BRI (% dari fee dalam); fee = fee luar (jasa agen). */
export interface TierRowState { id: number; max: string; sys: string; pct: string; fee: string }

let nextId = 1;
const emptyRow = (): TierRowState => ({ id: nextId++, max: '', sys: '', pct: '', fee: '' });
export const emptyTiers = (): TierRowState[] => [emptyRow()];
export const tiersToRows = (tiers: FeeTier[]): TierRowState[] =>
  tiers.map((t) => ({ id: nextId++, max: t.maxAmount === null ? '' : String(t.maxAmount), sys: String(t.systemFee), pct: t.commissionPercent ? String(t.commissionPercent).replace('.', ',') : '', fee: String(t.feeAmount) }));

/** "12,5" atau "12.5" menjadi 12.5; teks yang bukan angka atau lebih dari 2 desimal menghasilkan null. */
export function parsePercent(text: string): number | null {
  const t = text.trim().replace(',', '.');
  if (t === '') return 0;
  if (!/^\d{1,3}(\.\d{1,2})?$/.test(t)) return null;
  const v = Number(t);
  return v >= 0 && v <= 100 ? v : null;
}

/** Komisi dibulatkan ke bawah ke Rupiah, sama dengan perhitungan di server. */
export const commissionOf = (systemFee: number, percent: number) => Math.floor((systemFee * Math.round(percent * 100)) / 10_000);
/** Untung bersih agen per transaksi: fee pelanggan + komisi BRI − potongan BRI. */
export const netOf = (t: Pick<FeeTier, 'feeAmount' | 'systemFee' | 'commissionPercent'>) => t.feeAmount + commissionOf(t.systemFee, t.commissionPercent) - t.systemFee;
export const netLabel = (net: number) => (net < 0 ? 'rugi' : 'untung');

/** Nama tarif menurut batasnya. `below` = batas atas tarif sebelumnya (null untuk tarif pertama). */
export function rangeName(max: number | null, below: number | null) {
  if (max !== null) return `Sampai ${rupiah(max)}`;
  return below === null ? 'Semua nominal' : `Di atas ${rupiah(below)}`;
}

/**
 * Batas bawah tiap tarif dihitung otomatis (1 rupiah setelah batas atas sebelumnya) dan tarif
 * terakhir selalu tanpa batas atas, sehingga Owner tidak mungkin membuat celah atau tumpang tindih.
 * Potongan dan komisi yang dikosongkan dianggap 0. `errorId` menunjuk tarif yang isiannya belum benar.
 */
export function rowsToTiers(rows: TierRowState[]): { tiers: FeeTier[]; error: string | null; errorId?: number } {
  const tiers: FeeTier[] = [];
  let min = 0;
  for (let i = 0; i < rows.length; i++) {
    const last = i === rows.length - 1;
    const r = rows[i];
    const fail = (error: string) => ({ tiers, error: rows.length > 1 ? `Tarif ke-${i + 1}: ${error}` : error, errorId: r.id });
    if (!last) {
      if (r.max === '') return fail('isi batas nominalnya.');
      if (Number(r.max) < min) return fail(`batas nominalnya harus minimal ${rupiah(min)}.`);
    }
    if (r.fee === '') return fail('isi yang dibayar pelanggan (isi 0 bila gratis).');
    const pct = parsePercent(r.pct);
    if (pct === null) return fail('komisi harus angka 0 sampai 100, paling banyak 2 angka di belakang koma.');
    tiers.push({ minAmount: min, maxAmount: last ? null : Number(r.max), feeAmount: Number(r.fee), systemFee: Number(r.sys || 0), commissionPercent: pct });
    if (!last) min = Number(r.max) + 1;
  }
  return { tiers, error: null };
}

/** Satu tarif terbuka penuh, sisanya karcis pendek. Untung bersih dihitung langsung saat mengetik. */
export function TierEditor({ rows, onChange, open, onOpen }: {
  rows: TierRowState[]; onChange: (rows: TierRowState[]) => void; open: number[]; onOpen: (ids: number[]) => void;
}) {
  const set = (id: number, patch: Partial<TierRowState>) => onChange(rows.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  const add = () => {
    const row = emptyRow();
    onChange([...rows, row]);
    onOpen([rows[rows.length - 1].id, row.id]); // tarif terakhir sekarang butuh batas nominal, jadi ikut dibuka
  };
  return (
    <div className="space-y-3">
      {rows.map((r, i) => {
        const last = i === rows.length - 1;
        const belowText = i === 0 ? null : rows[i - 1].max;
        const name = !last && r.max === '' ? 'Isi batas nominalnya' : last && belowText === '' ? 'Nominal di atasnya' : rangeName(last ? null : Number(r.max), belowText === null ? null : Number(belowText));
        const sys = Number(r.sys || 0);
        const pct = parsePercent(r.pct);
        const fee = Number(r.fee || 0);
        const komisi = pct === null ? 0 : commissionOf(sys, pct);
        const net = fee + komisi - sys;
        if (!open.includes(r.id)) {
          return <StubTicket key={r.id} name={name} hint={r.fee === '' ? 'Tarif belum diisi' : `Pelanggan bayar ${rupiah(fee)}`} value={rupiah(Math.abs(net))} unit={netLabel(net)} expanded={false} onClick={() => onOpen([r.id])} />;
        }
        return (
          <Ticket key={r.id} className="fx-fade">
            <div className="px-[18px] pb-[18px] pt-3.5">
              <div className="mb-2 flex min-h-11 items-center justify-between gap-3">
                <h4 className="min-w-0 break-words text-lg font-extrabold text-[#001E36]">{name}</h4>
                {rows.length > 1 && (
                  <button
                    type="button" aria-label={`Hapus tarif ${name}`}
                    className="h-11 shrink-0 cursor-pointer rounded-full bg-[#FDECEA] px-4 text-[15px] font-bold text-[#A61B1B] hover:bg-[#FADAD6]"
                    onClick={() => { const rest = rows.filter((x) => x.id !== r.id); onChange(rest); onOpen([rest[Math.min(i, rest.length - 1)].id]); }}
                  >Hapus</button>
                )}
              </div>
              <div className="grid gap-3.5 sm:grid-cols-2">
                {!last && <Money label="Berlaku sampai nominal" value={r.max} onChange={(v) => set(r.id, { max: v })} />}
                <Money label="Dibayar pelanggan" value={r.fee} onChange={(v) => set(r.id, { fee: v })} />
                <div className={`grid grid-cols-2 gap-3 ${last ? '' : 'sm:col-span-2'}`}>
                  <Money label="Dipotong BRI" value={r.sys} onChange={(v) => set(r.id, { sys: v })} />
                  <Input label="Komisi dari BRI" suffix="%" inputMode="decimal" placeholder="0" value={r.pct} bad={pct === null} onChange={(v) => set(r.id, { pct: v.replace(/[^\d.,]/g, '').slice(0, 6) })} />
                </div>
              </div>
            </div>
            <Tear />
            <div className="flex items-center justify-between gap-3 bg-[#DCEAF6] px-[18px] py-3" aria-live="polite">
              {pct === null
                ? <p className="text-sm font-semibold text-[#A61B1B]">Komisi harus angka 0 sampai 100, paling banyak 2 angka di belakang koma.</p>
                : (
                  <>
                    <p className="text-[13px] leading-snug text-[#1E3A52]">{rupiah(fee)} dari pelanggan<br />+ {rupiah(komisi)} komisi − {rupiah(sys)} dipotong</p>
                    <p className={`shrink-0 text-right text-[13px] font-semibold ${net < 0 ? 'text-[#A61B1B]' : 'text-[#00529C]'}`}>{net < 0 ? 'Rugi' : 'Untung bersih'}<b className="block text-xl font-extrabold leading-tight tabular-nums">{rupiah(Math.abs(net))}</b></p>
                  </>
                )}
            </div>
          </Ticket>
        );
      })}
      <button type="button" onClick={add} className="h-[54px] w-full cursor-pointer rounded-2xl border-2 border-dashed border-[#7FA6C9] text-[15px] font-bold text-[#00529C] hover:bg-white/60">Tambah tingkat nominal</button>
    </div>
  );
}

/** Keadaan formulir tarif, dipakai halaman Ubah fee dan Tambah layanan. */
export function useTiers(initial: () => TierRowState[]) {
  const [rows, setRows] = useState(initial);
  const [open, setOpen] = useState<number[]>(() => [rows[0].id]);
  return {
    editor: { rows, onChange: setRows, open, onOpen: setOpen },
    /** Mengembalikan tarif siap kirim, atau pesan kesalahan sambil membuka tarif yang bermasalah. */
    read: () => {
      const r = rowsToTiers(rows);
      if (r.errorId !== undefined) setOpen([r.errorId]);
      return r;
    },
  };
}
