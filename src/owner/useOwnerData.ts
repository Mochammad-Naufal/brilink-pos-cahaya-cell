import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiError } from '../auth/api.ts';
import type { AccountMutationRecord, ShiftAuditRecord, Transaction } from '../types/dashboard.ts';
import { type Attention, type Overview, type RangeParams, ownerApi } from './ownerApi.ts';

export interface OwnerData {
  overview: Overview | null;
  transactions: Transaction[];
  shifts: ShiftAuditRecord[];
  mutations: AccountMutationRecord[];
  attention: Attention;
}
const EMPTY_ATTENTION: Attention = { attentionItems: [], actionItems: [], monitoringItems: [] };
const REFRESH_MS = 60_000;

/** Memuat semua data Owner untuk periode terpilih; menyegarkan otomatis tiap menit. */
export function useOwnerData(params: RangeParams) {
  const [data, setData] = useState<OwnerData>({ overview: null, transactions: [], shifts: [], mutations: [], attention: EMPTY_ATTENTION });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const seq = useRef(0);
  const key = JSON.stringify(params);

  const reload = useCallback(async () => {
    const mine = ++seq.current; // abaikan jawaban lama bila filter sudah berganti
    try {
      const p = JSON.parse(key) as RangeParams;
      const [overview, transactions, shifts, mutations, attention] = await Promise.all([
        ownerApi.overview(p), ownerApi.transactions(p), ownerApi.shifts(p), ownerApi.mutations(p), ownerApi.attention(p),
      ]);
      if (mine !== seq.current) return;
      setData({ overview, transactions, shifts, mutations, attention });
      setError(null);
    } catch (e) {
      if (mine !== seq.current) return;
      setError(e instanceof ApiError ? e.message : 'Tidak dapat terhubung ke server. Coba lagi sebentar.');
    } finally {
      if (mine === seq.current) setLoading(false);
    }
  }, [key]);

  useEffect(() => {
    setLoading(true);
    void reload();
    const t = setInterval(() => { if (document.visibilityState === 'visible') void reload(); }, REFRESH_MS);
    return () => clearInterval(t);
  }, [reload]);

  return { data, loading, error, reload };
}
