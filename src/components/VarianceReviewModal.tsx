import { BackLayer } from '../nav/BackLayer';
import React, { useId, useState } from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle, CheckCircle2, Clock, ReceiptText, X } from 'lucide-react';
import type { OwnerActionItem, VarianceHistoryEntry } from '../types/dashboard';
import type { ReviewDecision } from '../owner/ownerApi';
import { formatIDR } from '../utils/format';
import { VarianceFollowUp } from './VarianceFollowUp';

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

/** Teks rincian dari server memuat angka polos ("kurang 50000"); beri Rp dan titik ribuan. */
const withThousands = (t: string) => t.replace(/\b(kurang|lebih) (\d+)/g, (_, w: string, d: string) => `${w} ${formatIDR(Number(d))}`);

/** "kurang Rp 50.000" atau "lebih Rp 5.000". */
export const varianceText = (v: number) => (v === 0 ? 'tidak ada selisih' : `${v < 0 ? 'kurang' : 'lebih'} ${formatIDR(Math.abs(v))}`);

interface DecisionFormProps {
  /** Diisi bila keputusan akhir belum boleh diambil (mis. hitung ulang belum selesai). */
  finalBlocked?: string | null;
  /** true bila kasir lupa menutup shift (tidak ada hitungan kas fisik). */
  autoClose?: boolean;
  /** true bila selisih ditemukan saat buka shift, sehingga belum tentu terkait kasir yang membuka. */
  opening?: boolean;
  busy: boolean;
  onSubmit: (decision: ReviewDecision) => void;
}

/** Tiga keputusan Owner atas satu selisih shift. Dipakai di modal Tinjau dan di rincian Laporan Kas. */
export const VarianceDecisionForm: React.FC<DecisionFormProps> = ({ autoClose = false, opening = false, finalBlocked = null, busy, onSubmit }) => {
  const [note, setNote] = useState('');
  const noteId = useId();
  const trimmed = note.trim();
  const submit = (d: Omit<ReviewDecision, 'note'>) => onSubmit({ ...d, ...(trimmed ? { note: trimmed } : {}) });

  return (
    <div className="space-y-3">
      <p className="text-[11px] text-slate-500 leading-relaxed">
        {autoClose
          ? 'Sistem menutup shift ini otomatis dan saldo laci tercatat menurut sistem. Keputusan Anda dicatat di Riwayat Selisih dan tidak mengubah saldo.'
          : opening
          ? 'Selisih ini terjadi sebelum shift dimulai, dan saldo sudah mengikuti hitungan kasir. Bila sebabnya orang lain, pilih "Bukan kesalahan kasir" dan tulis penjelasannya. Keputusan Anda dicatat di Riwayat Selisih dan tidak mengubah saldo.'
          : 'Saldo sudah mengikuti uang fisik saat shift ditutup. Keputusan Anda dicatat di Riwayat Selisih dan tidak mengubah saldo.'}{' '}
        Keputusan "selesai" tidak bisa diubah lagi.{!autoClose && ' Bila dikonfirmasi sebagai selisih kasir, uang yang kurang menjadi tanggungan kasir sampai diganti, dipotong gaji, atau dibebaskan.'}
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
      {finalBlocked && <p className="text-[11px] font-semibold text-amber-800">{finalBlocked}</p>}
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
          disabled={busy || !trimmed || !!finalBlocked}
          title={trimmed ? undefined : 'Isi catatan alasan lebih dulu'}
          onClick={() => submit({ status: 'RESOLVED', outcome: 'NOT_CASHIER_FAULT' })}
          className="px-4 py-2.5 rounded-xl border border-amber-300 text-amber-800 bg-amber-50 hover:bg-amber-100 font-bold text-xs transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
        >
          Bukan kesalahan kasir
        </button>
        <button
          type="button"
          disabled={busy || !!finalBlocked}
          onClick={() => submit({ status: 'RESOLVED', outcome: 'CASHIER_FAULT' })}
          className="sm:ml-auto flex items-center justify-center gap-1.5 px-5 py-2.5 rounded-xl bg-[#001E36] hover:bg-[#002b4d] text-white font-bold text-xs shadow-md transition-all cursor-pointer disabled:opacity-50"
        >
          <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-400" />
          <span>{autoClose ? 'Konfirmasi kasir lupa menutup' : 'Konfirmasi selisih kasir'}</span>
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

interface ModalProps {
  item: OwnerActionItem | null;
  /** Mengembalikan true bila keputusan tersimpan, supaya modal ditutup. */
  onDecide: (shiftId: string, decision: ReviewDecision, phase?: 'OPENING' | 'CLOSING') => Promise<boolean>;
  onClose: () => void;
  /** Dipanggil setelah hitung ulang diminta, dibatalkan, atau diputuskan, supaya data di belakang modal dimuat ulang. */
  onChanged?: () => void;
}

/** Modal Tinjau selisih: data shift nyata dan keputusan Owner. Dibuka dari struk Perlu keputusan (pop-up Dashboard dan lonceng). */
export const VarianceReviewModal: React.FC<ModalProps> = ({ item, onDecide, onClose, onChanged }) => {
  const [busy, setBusy] = useState(false);
  const [recountActive, setRecountActive] = useState(false);
  if (!item || !item.shiftId) return null;
  const auto = item.closeType === 'AUTO';
  const variance = item.variance ?? 0;

  const decide = async (d: ReviewDecision) => {
    setBusy(true);
    const ok = await onDecide(item.shiftId!, d, item.phase);
    setBusy(false);
    if (ok) onClose();
  };

  // Dirender di <body> agar tidak terkurung lapisan induk yang sedang dianimasikan.
  return createPortal(
    <div className="fixed inset-0 z-[70] bg-[#001E36]/65 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4" onClick={onClose}>
      <BackLayer onBack={() => { if (busy) return false; onClose(); }} />
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Tinjau selisih shift"
        className="bg-white rounded-3xl max-w-xl w-full max-h-[92vh] flex flex-col shadow-2xl border border-slate-200 overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="p-4 sm:p-5 bg-gradient-to-b from-slate-50 to-white border-b border-slate-100 flex items-start justify-between gap-3 shrink-0">
          <div className="flex items-start gap-3 min-w-0">
            <div className={`w-10 h-10 rounded-2xl flex items-center justify-center shrink-0 mt-0.5 ${auto ? 'bg-amber-100 text-amber-600' : 'bg-rose-100 text-rose-600'}`}>
              {auto ? <Clock className="w-5 h-5" /> : <ReceiptText className="w-5 h-5" />}
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap mb-0.5">
                <span className={`px-2 py-0.5 rounded-md text-[10px] font-bold border border-current/20 whitespace-nowrap ${auto ? 'bg-amber-100 text-amber-800' : 'bg-rose-100 text-rose-800'}`}>
                  {item.status === 'investigated' ? 'Sudah ditinjau, dipantau' : 'Menunggu keputusan'}
                </span>
                <span className="text-[11px] text-slate-500 font-medium">{item.outletName} · {item.submittedAt}</span>
              </div>
              <h3 className="font-extrabold text-sm sm:text-base text-[#001E36] leading-snug">{item.title}</h3>
            </div>
          </div>
          <button type="button" onClick={onClose} aria-label="Tutup" className="text-slate-400 hover:text-slate-700 hover:bg-slate-100 p-2 rounded-xl transition-all cursor-pointer shrink-0">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-4 sm:p-6 space-y-4 overflow-y-auto flex-1">
          <div className="bg-slate-50 rounded-2xl p-3 sm:p-3.5 border border-slate-200/80 space-y-3">
            <div className="grid grid-cols-2 gap-2 sm:gap-2.5">
              <div className="bg-white p-2.5 rounded-xl border border-slate-100">
                <span className="text-[10px] text-slate-400 block font-medium">Kasir</span>
                <span className="text-xs sm:text-[13px] font-bold block mt-0.5 text-[#001E36] truncate">{item.cashierName}</span>
                <span className="text-[9px] text-slate-500 block truncate mt-0.5">{item.shiftName ?? '-'}</span>
              </div>
              {auto ? (
                <div className="bg-white p-2.5 rounded-xl border border-slate-100">
                  <span className="text-[10px] text-slate-400 block font-medium">Hitungan kas fisik</span>
                  <span className="text-xs sm:text-[13px] font-bold block mt-0.5 text-amber-700">Tidak ada</span>
                  <span className="text-[9px] text-slate-500 block truncate mt-0.5">Saldo laci menurut sistem</span>
                </div>
              ) : (
                <div className="bg-white p-2.5 rounded-xl border border-slate-100">
                  <span className="text-[10px] text-slate-400 block font-medium">Selisih seluruh rekening</span>
                  <span className="text-xs sm:text-[13px] font-bold block mt-0.5 tabular-nums text-rose-600">
                    {variance === 0 ? 'Saling menutup' : `${variance < 0 ? 'Kurang ' : 'Lebih '}${formatIDR(Math.abs(variance))}`}
                  </span>
                  <span className="text-[9px] text-slate-500 block truncate mt-0.5">Sudah masuk pembukuan</span>
                </div>
              )}
              {!auto && (
                <>
                  <div className="bg-white p-2.5 rounded-xl border border-slate-100">
                    <span className="text-[10px] text-slate-400 block font-medium">Saldo laci menurut sistem</span>
                    <span className="text-xs sm:text-[13px] font-bold block mt-0.5 tabular-nums text-[#001E36]">{formatIDR(item.systemCash ?? 0)}</span>
                  </div>
                  <div className="bg-white p-2.5 rounded-xl border border-slate-100">
                    <span className="text-[10px] text-slate-400 block font-medium">Uang fisik di laci</span>
                    <span className="text-xs sm:text-[13px] font-bold block mt-0.5 tabular-nums text-[#001E36]">{formatIDR(item.actualCash ?? 0)}</span>
                  </div>
                </>
              )}
            </div>
            {item.varianceDetail && (
              <div className="p-2.5 bg-amber-50/70 rounded-xl border border-amber-200/60 text-[11px] text-amber-900 leading-relaxed flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                <span><strong>Rincian per rekening:</strong> {withThousands(item.varianceDetail)}</span>
              </div>
            )}
          </div>

          <div>
            <h4 className="text-xs font-bold text-[#001E36] mb-1.5">Penjelasan kasir</h4>
            <p className="text-xs text-slate-700 bg-slate-50 p-2.5 rounded-xl border border-slate-100 break-words">
              {auto ? 'Kasir tidak menutup shift, jadi tidak ada penjelasan.' : item.cashierNote || 'Kasir tidak menulis penjelasan.'}
            </p>
          </div>

          <VarianceFollowUp key={item.id} shiftId={item.shiftId} phase={item.phase ?? 'CLOSING'} onActive={setRecountActive} onChanged={onChanged} />

          {item.history && item.history.length > 0 && (
            <div>
              <h4 className="text-xs font-bold text-[#001E36] mb-2">Riwayat selisih ini</h4>
              <History entries={item.history} />
            </div>
          )}

          <VarianceDecisionForm autoClose={auto} opening={item.phase === 'OPENING'} busy={busy} finalBlocked={recountActive ? 'Keputusan akhir menunggu hitung ulang laci selesai.' : null} onSubmit={(d) => void decide(d)} />
        </div>

        <div className="p-3 bg-slate-50/90 border-t border-slate-100 flex justify-end shrink-0">
          <button type="button" onClick={onClose} disabled={busy} className="px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-200/70 rounded-xl transition-colors cursor-pointer">
            Tutup
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
};
