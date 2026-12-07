import React, { useState } from 'react';
import { 
  X, 
  CheckCircle2, 
  AlertTriangle, 
  Clock, 
  ReceiptText, 
  ShieldAlert, 
  ArrowRight,
  Check,
  Building2,
  Sparkles,
  Send,
  UserCheck,
  AlertCircle,
  HelpCircle,
  Banknote
} from 'lucide-react';
import { AttentionItem } from '../types/dashboard';
import { formatIDR } from '../data/mockData';

interface AttentionActionModalProps {
  item: AttentionItem | null;
  onClose: () => void;
  onResolve: (itemId: string, note: string) => void;
}

interface SummaryInfoItem {
  label: string;
  value: string;
  sub: string;
  isWarn?: boolean;
  isDanger?: boolean;
}

interface SolutionOption {
  id: string;
  title: string;
  desc: string;
  recommended: boolean;
}

export const AttentionActionModal: React.FC<AttentionActionModalProps> = ({
  item,
  onClose,
  onResolve,
}) => {
  const [selectedSolution, setSelectedSolution] = useState<string>('opt-1');
  const [note, setNote] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [showSuccessToast, setShowSuccessToast] = useState(false);

  if (!item) return null;

  // Pre-configured dynamic solutions based on problem type
  const getSolutionsConfig = () => {
    switch (item.type) {
      case 'shift':
        return {
          title: 'Selesaikan Penutupan Shift Kasir',
          subtitle: `${item.outletName} · Dilaporkan ${item.timestamp}`,
          badge: 'Shift Kasir',
          icon: Clock,
          colorTheme: {
            bgIcon: 'bg-amber-100 text-amber-600',
            borderAccent: 'border-amber-200',
            badgeBg: 'bg-amber-100 text-amber-800',
            buttonGradient: 'from-amber-600 to-amber-700 hover:from-amber-700 hover:to-amber-800',
          },
          summaryInfo: [
            { label: 'Kasir Bertugas', value: 'Siti Rahmawati', sub: 'Shift 1 Pagi' },
            { label: 'Status Waktu', value: 'Terlambat 2 Jam', sub: 'Harusnya tutup 14:00 WIB', isWarn: true },
            { label: 'Uang Fisik di Laci', value: 'Rp 8.250.000', sub: 'Sudah dihitung kasir' },
            { label: 'Total Transaksi', value: '42 Transaksi', sub: 'Semua transaksi tercatat' },
          ] as SummaryInfoItem[],
          contextNote: 'Kasir shift berikutnya (Dewi) sudah tiba di gerai dan menunggu serah terima laci kasir agar dapat melayani nasabah.',
          solutions: [
            {
              id: 'opt-1',
              title: 'Tutup Shift Sekarang & Buka Shift Sore',
              desc: 'Kunci buku kasir Siti Rahmawati (Rp 8.250.000) dan langsung serahkan akses sistem ke kasir Dewi.',
              recommended: true,
            },
            {
              id: 'opt-2',
              title: 'Beri Tambahan Waktu 30 Menit',
              desc: 'Izinkan kasir Siti melayani sisa antrean nasabah sebelum melakukan serah terima uang fisik.',
              recommended: false,
            },
            {
              id: 'opt-3',
              title: 'Tutup Paksa & Jadwalkan Audit Manual',
              desc: 'Bekukan sesi kasir saat ini jika kasir tidak merespon panggilan untuk diperiksa supervisor.',
              recommended: false,
            },
          ],
          quickChips: [
            'Sudah telepon kasir Siti',
            'Kasir Dewi sudah di gerai',
            'Uang laci sudah dihitung ulang',
          ],
          submitText: 'Konfirmasi & Tutup Shift',
        };

      case 'reconciliation':
        return {
          title: 'Penyelesaian Selisih Uang Kasir',
          subtitle: `${item.outletName} · Dilaporkan ${item.timestamp}`,
          badge: 'Selisih Kasir',
          icon: ReceiptText,
          colorTheme: {
            bgIcon: 'bg-rose-100 text-rose-600',
            borderAccent: 'border-rose-200',
            badgeBg: 'bg-rose-100 text-rose-800',
            buttonGradient: 'from-rose-600 to-rose-700 hover:from-rose-700 hover:to-rose-800',
          },
          summaryInfo: [
            { label: 'Kasir Pelapor', value: 'Budi Santoso', sub: 'Shift Siang' },
            { label: 'Catatan Mesin POS', value: 'Rp 5.450.000', sub: 'Total sistem EDC' },
            { label: 'Uang Fisik Laci', value: 'Rp 5.400.000', sub: 'Hasil hitung manual' },
            { label: 'Selisih Uang', value: '-Rp 50.000', sub: 'Uang fisik kurang', isDanger: true },
          ] as SummaryInfoItem[],
          contextNote: 'Kasir melaporkan selisih uang fisik Rp 50.000 setelah penghitungan kas pergantian shift. Berdasarkan keterangan, ada selisih uang kembalian pada transaksi tarik tunai.',
          solutions: [
            {
              id: 'opt-1',
              title: 'Bebankan ke Biaya Operasional Gerai',
              desc: 'Selisih Rp 50.000 ditoleransi dan dicatat sebagai beban operasional gerai, insentif kasir tetap aman.',
              recommended: true,
            },
            {
              id: 'opt-2',
              title: 'Potong dari Insentif Kasir Budi',
              desc: 'Sesuai kesepakatan SOP, kasir bertanggung jawab mengganti selisih melalui pemotongan insentif.',
              recommended: false,
            },
            {
              id: 'opt-3',
              title: 'Tahan Sementara & Cek Rekaman CCTV',
              desc: 'Status tetap ditandai investigasi sampai rekaman CCTV meja kasir diperiksa bersama supervisor.',
              recommended: false,
            },
          ],
          quickChips: [
            'Toleransi operasional disetujui',
            'Kasir sudah diberi pembinaan',
            'CCTV gerai sudah ditinjau',
          ],
          submitText: 'Konfirmasi Penyelesaian Selisih',
        };

      case 'cash_limit':
      default:
        return {
          title: 'Instruksi Setor Tunai ke Bank BRI',
          subtitle: `${item.outletName} · Dilaporkan ${item.timestamp}`,
          badge: 'Batas Kas Laci',
          icon: ShieldAlert,
          colorTheme: {
            bgIcon: 'bg-blue-100 text-[#00529C]',
            borderAccent: 'border-blue-200',
            badgeBg: 'bg-blue-100 text-[#00529C]',
            buttonGradient: 'from-[#00529C] to-[#003B70] hover:from-[#003B70] hover:to-[#002B52]',
          },
          summaryInfo: [
            { label: 'Kas di Laci Saat Ini', value: 'Rp 14.500.000', sub: 'Melebihi batas aman', isWarn: true },
            { label: 'Batas Aman Laci', value: 'Rp 10.000.000', sub: 'SOP keamanan gerai' },
            { label: 'Rekomendasi Setor', value: 'Rp 10.000.000', sub: 'Sisa modal Rp 4,5 Juta' },
            { label: 'Lokasi Setor Terdekat', value: 'CRM BRI Unit Tebet', sub: 'Jarak ±350 meter' },
          ] as SummaryInfoItem[],
          contextNote: 'Uang fisik di laci gerai telah mendekati limit maksimal. Segera instruksikan kasir untuk setor tunai ke mesin CRM BRI agar risiko keamanan tetap terjaga.',
          solutions: [
            {
              id: 'opt-1',
              title: 'Instruksikan Kasir Setor ke CRM BRI Terdekat',
              desc: 'Kirim notifikasi tugas setor tunai Rp 10.000.000 ke nomor kasir dengan panduan setor aman.',
              recommended: true,
            },
            {
              id: 'opt-2',
              title: 'Saya (Owner) Akan Mengambil Kas ke Gerai',
              desc: 'Tandai bahwa uang fisik akan dijemput langsung oleh Owner dalam 1-2 jam ke depan.',
              recommended: false,
            },
            {
              id: 'opt-3',
              title: 'Pertahankan Kas untuk Antisipasi Tarik Tunai',
              desc: 'Biarkan saldo laci tetap tinggi karena ada perkiraan lonjakan nasabah tarik tunai sore hari.',
              recommended: false,
            },
          ],
          quickChips: [
            'Kasir sudah dihubungi via WA',
            'Tiket setor CRM sudah dibuat',
            'Owner otw jemput uang fisik',
          ],
          submitText: 'Kirim Instruksi & Selesaikan',
        };
    }
  };

  const config = getSolutionsConfig();
  const IconComponent = config.icon;

  const handleChipClick = (chipText: string) => {
    if (!note) {
      setNote(chipText);
    } else if (!note.includes(chipText)) {
      setNote(`${note}, ${chipText}`);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);
    
    // Find selected solution text for audit note
    const chosenSolution = config.solutions.find((s) => s.id === selectedSolution);
    const finalNote = note 
      ? `[${chosenSolution?.title}] - ${note}`
      : `[${chosenSolution?.title}] - Diselesaikan oleh Owner`;

    setTimeout(() => {
      setShowSuccessToast(true);
      setTimeout(() => {
        onResolve(item.id, finalNote);
        setIsSubmitting(false);
        setShowSuccessToast(false);
        onClose();
      }, 500);
    }, 600);
  };

  return (
    <div 
      className="fixed inset-0 z-[70] bg-[#001E36]/65 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4"
      onClick={onClose}
    >
      <div 
        className="bg-white rounded-3xl max-w-xl w-full max-h-[92vh] flex flex-col shadow-2xl border border-slate-200 overflow-hidden animate-in fade-in zoom-in-95 duration-200"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header Bersih & Modern - Shrink-0 */}
        <div className="p-4 sm:p-5 bg-gradient-to-b from-slate-50 to-white border-b border-slate-100 flex items-start justify-between gap-3 shrink-0">
          <div className="flex items-start gap-3 min-w-0">
            <div className={`w-10 h-10 rounded-2xl ${config.colorTheme.bgIcon} flex items-center justify-center shrink-0 shadow-2xs mt-0.5`}>
              <IconComponent className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap mb-0.5">
                <span className={`px-2 py-0.5 rounded-md text-[10px] font-bold ${config.colorTheme.badgeBg} border border-current/20 whitespace-nowrap`}>
                  {config.badge}
                </span>
                <span className="text-[11px] text-slate-500 font-medium whitespace-nowrap">
                  {config.subtitle}
                </span>
              </div>
              <h3 className="font-extrabold text-sm sm:text-base text-[#001E36] leading-snug">
                {config.title}
              </h3>
            </div>
          </div>
          
          <button
            type="button"
            onClick={onClose}
            className="text-slate-400 hover:text-slate-700 hover:bg-slate-100 p-2 rounded-xl transition-all cursor-pointer shrink-0"
            title="Tutup Modal"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Form Body */}
        <form onSubmit={handleSubmit} className="flex flex-col flex-1 overflow-hidden">
          <div className="p-4 sm:p-6 space-y-4 sm:space-y-5 overflow-y-auto flex-1">
            {/* 1. Ringkasan Kondisi Gerai Saat Ini */}
            <div>
              <div className="flex items-center justify-between mb-2">
                <h4 className="text-xs font-bold text-[#001E36] flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-[#FF6600]" />
                  <span>Kondisi di Gerai Saat Ini</span>
                </h4>
                <span className="text-[10px] text-slate-400 font-medium">Data real-time POS</span>
              </div>

              <div className="bg-slate-50 rounded-2xl p-3 sm:p-3.5 border border-slate-200/80 space-y-3">
                {/* Metric grid */}
                <div className="grid grid-cols-2 gap-2 sm:gap-2.5">
                  {config.summaryInfo.map((info, idx) => (
                    <div key={idx} className="bg-white p-2.5 rounded-xl border border-slate-100 shadow-2xs">
                      <span className="text-[10px] text-slate-400 block font-medium truncate">
                        {info.label}
                      </span>
                      <span 
                        className={`text-xs sm:text-[13px] font-bold block mt-0.5 tabular-nums ${
                          info.isDanger ? 'text-rose-600' : info.isWarn ? 'text-amber-700' : 'text-[#001E36]'
                        }`}
                      >
                        {info.value}
                      </span>
                      <span className="text-[9px] text-slate-500 block truncate mt-0.5">
                        {info.sub}
                      </span>
                    </div>
                  ))}
                </div>

                {/* Context explanation in friendly Indonesian */}
                <div className="p-2.5 bg-amber-50/70 rounded-xl border border-amber-200/60 text-[11px] text-amber-900 leading-relaxed flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                  <span>{config.contextNote}</span>
                </div>
              </div>
            </div>

            {/* 2. Pilih Solusi / Tindakan Owner (Radio Cards) */}
            <div>
              <label className="text-xs font-bold text-[#001E36] block mb-2">
                Pilih Solusi Tindakan:
              </label>
              <div className="space-y-2">
                {config.solutions.map((sol) => {
                  const isSelected = selectedSolution === sol.id;
                  return (
                    <div
                      key={sol.id}
                      onClick={() => setSelectedSolution(sol.id)}
                      className={`p-3 rounded-2xl border transition-all cursor-pointer flex items-start gap-3 ${
                        isSelected
                          ? 'bg-sky-50/50 border-[#00529C] shadow-2xs ring-1 ring-[#00529C]/30'
                          : 'bg-white border-slate-200/90 hover:border-slate-300 hover:bg-slate-50/50'
                      }`}
                    >
                      <div className="pt-0.5 shrink-0">
                        <div className={`w-4 h-4 rounded-full border flex items-center justify-center transition-all ${
                          isSelected ? 'border-[#00529C] bg-[#00529C]' : 'border-slate-300 bg-white'
                        }`}>
                          {isSelected && <div className="w-1.5 h-1.5 rounded-full bg-white"></div>}
                        </div>
                      </div>

                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className={`text-xs font-bold ${isSelected ? 'text-[#001E36]' : 'text-slate-800'}`}>
                            {sol.title}
                          </span>
                          {sol.recommended && (
                            <span className="text-[9px] font-extrabold text-emerald-700 bg-emerald-50 border border-emerald-200/80 px-1.5 py-0.2 rounded-md">
                              Rekomendasi
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-slate-500 mt-0.5 leading-relaxed">
                          {sol.desc}
                        </p>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* 3. Catatan Tindakan Owner + Quick Chips */}
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="text-xs font-bold text-[#001E36]">
                  Catatan Keputusan Owner <span className="text-slate-400 font-normal">(Opsional)</span>
                </label>
                <span className="text-[10px] text-slate-400">Klik opsi cepat</span>
              </div>

              <input
                type="text"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Contoh: Sudah konfirmasi kasir Siti dan shift 2 sudah serah terima"
                className="w-full px-3.5 py-2 text-xs border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#00529C]/30 focus:border-[#00529C] bg-white text-slate-800 transition-all placeholder:text-slate-400"
              />

              {/* Quick chips */}
              <div className="flex items-center gap-1.5 flex-wrap mt-2">
                {config.quickChips.map((chip, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => handleChipClick(chip)}
                    className="text-[10px] font-medium bg-slate-100 hover:bg-slate-200 text-slate-600 hover:text-[#001E36] px-2.5 py-1 rounded-lg transition-colors cursor-pointer border border-slate-200/60"
                  >
                    + {chip}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* 4. Action Buttons Footer - Sticky / Fixed at bottom */}
          <div className="p-4 bg-slate-50/90 border-t border-slate-100 flex items-center justify-end gap-2.5 shrink-0">
            <button
              type="button"
              onClick={onClose}
              disabled={isSubmitting}
              className="px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-200/70 rounded-xl transition-colors cursor-pointer"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className={`flex items-center gap-1.5 px-4 sm:px-5 py-2.5 text-xs font-bold text-white bg-gradient-to-r ${config.colorTheme.buttonGradient} rounded-xl transition-all shadow-2xs hover:shadow-md cursor-pointer disabled:opacity-50`}
            >
              {isSubmitting ? (
                <>
                  <div className="w-3.5 h-3.5 border-2 border-white/40 border-t-white rounded-full animate-spin"></div>
                  <span>Menyimpan Keputusan...</span>
                </>
              ) : (
                <>
                  <CheckCircle2 className="w-4 h-4" />
                  <span>{config.submitText}</span>
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
