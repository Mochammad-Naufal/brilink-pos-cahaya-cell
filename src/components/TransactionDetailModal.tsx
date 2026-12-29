import { BackLayer } from '../nav/BackLayer';
import React from 'react';
import { 
  X, 
  Printer, 
  Copy, 
  CheckCircle2, 
  Clock, 
  AlertCircle,
  ShieldCheck,
  Building2
} from 'lucide-react';
import { Transaction } from '../types/dashboard';
import { formatIDR } from '../utils/format';

interface TransactionDetailModalProps {
  transaction: Transaction | null;
  onClose: () => void;
}

export const TransactionDetailModal: React.FC<TransactionDetailModalProps> = ({
  transaction,
  onClose,
}) => {
  const [copied, setCopied] = React.useState(false);

  if (!transaction) return null;

  const handleCopy = () => {
    navigator.clipboard.writeText(
      `STRUK BRILINK\nRef: ${transaction.refNumber}\nLayanan: ${transaction.serviceName}\nNominal: ${formatIDR(transaction.amount)}\nStatus: ${transaction.status.toUpperCase()}`
    );
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handlePrint = () => {
    window.print();
  };

  return (
    <div className="fixed inset-0 z-[70] bg-[#001E36]/60 backdrop-blur-xs flex items-center justify-center p-4">
      <BackLayer onBack={onClose} form={false} />
      <div className="bg-white rounded-2xl max-w-md w-full shadow-2xl border border-slate-200 overflow-hidden animate-in fade-in zoom-in-95">
        {/* Receipt Header */}
        <div className="bg-[#001E36] text-white p-5 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-[#FF6600] flex items-center justify-center font-bold text-white text-base">
              BRI
            </div>
            <div>
              <h3 className="font-bold text-sm tracking-tight">Struk Transaksi BRILink POS</h3>
              <p className="text-[11px] text-slate-300 font-mono">
                {transaction.refNumber}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="text-white/70 hover:text-white p-1 rounded-lg hover:bg-white/10 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Receipt Body */}
        <div className="p-6 space-y-4">
          {/* Status Header */}
          <div className="text-center pb-3 border-b border-slate-100">
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold mb-1">
              {transaction.status === 'sukses' && (
                <span className="text-[#00529C] bg-[#00529C]/10 px-3 py-1 rounded-full flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4 text-[#00529C]" />
                  Transaksi Berhasil
                </span>
              )}
              {transaction.status === 'proses' && (
                <span className="text-[#E55C00] bg-[#FFF0E6] px-3 py-1 rounded-full flex items-center gap-1.5">
                  <Clock className="w-4 h-4 text-[#FF6600]" />
                  Sedang Diproses Jaringan
                </span>
              )}
              {transaction.status === 'gagal' && (
                <span className="text-slate-700 bg-slate-100 px-3 py-1 rounded-full flex items-center gap-1.5">
                  <AlertCircle className="w-4 h-4 text-slate-500" />
                  Transaksi Gagal / Terputus
                </span>
              )}
            </div>
            <div className="text-2xl font-extrabold text-[#001E36] tabular-nums mt-1">
              {formatIDR(transaction.amount)}
            </div>
            <div className="text-xs text-slate-400 font-mono mt-0.5">
              Fee Agen: {formatIDR(transaction.fee)}
            </div>
          </div>

          {/* Key-Value Details */}
          <div className="space-y-2 text-xs divide-y divide-slate-100">
            <div className="flex justify-between py-1.5">
              <span className="text-slate-500">Jenis Layanan</span>
              <span className="font-bold text-[#001E36]">{transaction.serviceName}</span>
            </div>
            <div className="flex justify-between py-1.5">
              <span className="text-slate-500">Waktu Transaksi</span>
              <span className="font-mono text-slate-800">{transaction.timestamp}</span>
            </div>
            <div className="flex justify-between py-1.5">
              <span className="text-slate-500">Gerai & Kasir</span>
              <span className="font-semibold text-slate-800">
                {transaction.outletName} · {transaction.cashierName}
              </span>
            </div>
            {transaction.customerName && (
              <div className="flex justify-between py-1.5">
                <span className="text-slate-500">Nama Pelanggan</span>
                <span className="font-semibold text-[#001E36]">{transaction.customerName}</span>
              </div>
            )}
            {transaction.destinationAccount && (
              <div className="flex justify-between py-1.5">
                <span className="text-slate-500">Tujuan / No. Rekening</span>
                <span className="font-mono font-bold text-[#00529C]">
                  {transaction.destinationAccount}
                </span>
              </div>
            )}
          </div>

          {/* Security & Verification Marker */}
          <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 flex items-center gap-2.5 text-[11px] text-slate-600">
            <ShieldCheck className="w-4 h-4 text-[#00529C] shrink-0" />
            <span>
              Tervalidasi secara kriptografis oleh Host Bank Rakyat Indonesia. Bukti sah pembukuan agen.
            </span>
          </div>
        </div>

        {/* Modal Actions */}
        <div className="p-4 bg-slate-50 border-t border-slate-200 flex items-center justify-between gap-2">
          <button
            onClick={handleCopy}
            className="flex-1 flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 rounded-lg transition-colors shadow-2xs"
          >
            <Copy className="w-3.5 h-3.5 text-slate-500" />
            <span>{copied ? 'Tersalin!' : 'Salin Data'}</span>
          </button>

          <button
            onClick={handlePrint}
            className="flex-1 flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-bold text-white bg-[#FF6600] hover:bg-[#E55C00] rounded-lg transition-all shadow-2xs"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>Cetak Thermal Struk</span>
          </button>
        </div>
      </div>
    </div>
  );
};
