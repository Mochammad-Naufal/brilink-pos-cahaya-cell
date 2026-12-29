import React, { useId, useState } from 'react';
import { CheckCircle2 } from 'lucide-react';
import type { VarianceHistoryEntry } from '../types/dashboard';
import type { ReviewDecision } from '../owner/ownerApi';
import { formatIDR } from '../utils/format';

export const EVENT_LABEL: Record<string, string> = {
  DETECTED: 'Selisih muncul',
  MONITORING: 'Ditinjau, tetap dipantau',
  CONFIRMED_CASHIER: 'Dikonfirmasi sebagai selisih kasir',
  NOT_CASHIER_FAULT: 'Bukan kesalahan kasir',
  RESOLVED_LEGACY: 'Diselesaikan (sebelum aturan keputusan baru)',
  APPROVED: 'Disetujui, saldo disesuaikan',
  DISMISSED: 'Tidak dibukukan',
  RECOUNT_REQUESTED: 'Diminta hitung ulang',
  RECOUNT_CANCELLED: 'Permintaan hitung ulang dibatalkan',
  RECOUNT_MATCHED: 'Dihitung ulang, cocok dengan saldo',
  RECOUNT_DIFFERENT: 'Dihitung ulang, berbeda dari saldo',
  RECOUNT_APPLIED: 'Hasil hitung ulang dipakai, saldo disesuaikan',
  RECOUNT_DISMISSED: 'Hasil hitung ulang tidak dipakai',
  CASHIER_ACKNOWLEDGED: 'Kasir mengerti',
  CASHIER_OBJECTED: 'Kasir keberatan',
  SETTLED_PAID: 'Diganti kasir',
  SETTLED_SALARY: 'Dipotong dari gaji',
  SETTLED_WAIVED: 'Dibebaskan',
  SETTLEMENT_REVERSED: 'Penyelesaian dibatalkan',
  SALARY_PLANNED: 'Direncanakan dipotong dari gaji',
  SALARY_PLAN_CANCELLED: 'Rencana potong gaji dibatalkan',
};

/** "kurang Rp 50.000" atau "lebih Rp 5.000". */
export const varianceText = (v: number) => (v === 0 ? 'tidak ada selisih' : `${v < 0 ? 'kurang' : 'lebih'} ${formatIDR(Math.abs(v))}`);

interface DecisionFormProps {
  /** true bila selisih ditemukan saat buka shift, sehingga belum tentu terkait kasir yang membuka. */
  opening?: boolean;
  busy: boolean;
  onSubmit: (decision: ReviewDecision) => void;
}

/** Tiga keputusan Owner atas satu selisih shift. Dipakai di rincian Laporan Kas; pop-up tinjauan memakai owner/ReviewSheet. */
export const VarianceDecisionForm: React.FC<DecisionFormProps> = ({ opening = false, busy, onSubmit }) => {
  const [note, setNote] = useState('');
  const noteId = useId();
  const trimmed = note.trim();
  const submit = (d: Omit<ReviewDecision, 'note'>) => onSubmit({ ...d, ...(trimmed ? { note: trimmed } : {}) });

  return (
    <div className="space-y-3">
      <p className="text-[11px] text-slate-500 leading-relaxed">
        {opening
          ? 'Selisih ini terjadi sebelum shift dimulai, dan saldo sudah mengikuti hitungan kasir. Bila sebabnya orang lain, pilih "Bukan kesalahan kasir" dan tulis penjelasannya. Keputusan Anda dicatat di Riwayat Selisih dan tidak mengubah saldo.'
          : 'Saldo sudah mengikuti uang fisik saat shift ditutup. Keputusan Anda dicatat di Riwayat Selisih dan tidak mengubah saldo.'}{' '}
        Keputusan "selesai" tidak bisa diubah lagi. Bila dikonfirmasi sebagai selisih kasir, uang yang kurang menjadi tanggungan kasir sampai diganti, dipotong gaji, atau dibebaskan.
      </p>
      <div>
        <label htmlFor={noteId} className="text-xs font-bold text-[#001E36] block mb-1.5">
          Catatan Owner <span className="text-slate-400 font-normal">(wajib bila bukan kesalahan kasir)</span>
        </label>
        <textarea
          id={noteId}
          value={note}
          onChange={(e) => setNote(e.target.value)}
          maxLength={300}
          rows={2}
          placeholder="Contoh: kasir mengakui salah kembalian, atau salah input sistem"
          className="w-full text-xs p-3 rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-[#00529C]/30 focus:border-[#00529C] transition-all resize-none placeholder:text-slate-400"
        />
      </div>
      <div className="flex flex-col sm:flex-row gap-2">
        <button
          type="button"
          disabled={busy}
          onClick={() => submit({ status: 'REVIEWED' })}
          className="px-4 py-2.5 rounded-xl border border-slate-300 text-slate-700 hover:bg-slate-100 font-bold text-xs transition-colors cursor-pointer disabled:opacity-50"
        >
          Simpan tinjauan, tetap dipantau
        </button>
        <button
          type="button"
          disabled={busy || !trimmed}
          title={trimmed ? undefined : 'Isi catatan alasan lebih dulu'}
          onClick={() => submit({ status: 'RESOLVED', outcome: 'NOT_CASHIER_FAULT' })}
          className="px-4 py-2.5 rounded-xl border border-amber-300 text-amber-800 bg-amber-50 hover:bg-amber-100 font-bold text-xs transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
        >
          Bukan kesalahan kasir
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => submit({ status: 'RESOLVED', outcome: 'CASHIER_FAULT' })}
          className="sm:ml-auto flex items-center justify-center gap-1.5 px-5 py-2.5 rounded-xl bg-[#001E36] hover:bg-[#002b4d] text-white font-bold text-xs shadow-md transition-all cursor-pointer disabled:opacity-50"
        >
          <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-400" />
          <span>Konfirmasi selisih kasir</span>
        </button>
      </div>
    </div>
  );
};

/** Kejadian yang nominalnya perlu ditulis di riwayat. */
const WITH_AMOUNT = new Set(['DETECTED', 'RECOUNT_DIFFERENT', 'RECOUNT_APPLIED', 'CONFIRMED_CASHIER']);

/** Kejadian penyelesaian: nominalnya uang, bukan selisih bertanda. */
const isSettlement = (t: string) => t.startsWith('SETTLE');

export const History: React.FC<{ entries: VarianceHistoryEntry[] }> = ({ entries }) => (
  <ol className="space-y-2">
    {entries.map((h, i) => (
      <li key={i} className="flex items-start gap-2.5 text-[11px]">
        <span className="mt-1 w-1.5 h-1.5 rounded-full bg-[#00529C] shrink-0" aria-hidden="true" />
        <div className="min-w-0">
          <div className="font-bold text-slate-800">
            {EVENT_LABEL[h.eventType] ?? h.eventType}{h.amount && isSettlement(h.eventType) ? `: ${formatIDR(h.amount)}` : h.amount && WITH_AMOUNT.has(h.eventType) ? `: ${varianceText(h.amount)}` : ''}
            <span className="font-medium text-slate-500"> · {h.occurredAt}{h.actorName ? ` · ${h.actorName}` : ' · sistem'}</span>
          </div>
          {h.note && <div className="text-slate-600 break-words">{h.note}</div>}
        </div>
      </li>
    ))}
  </ol>
);
