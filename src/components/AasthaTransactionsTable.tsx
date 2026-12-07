import React from 'react';
import { ArrowUpRight, CheckCircle2, Clock, AlertCircle } from 'lucide-react';
import { Transaction } from '../types/dashboard';
import { formatIDR } from '../data/mockData';

interface AasthaTransactionsTableProps {
  transactions: Transaction[];
  onSelectTransaction: (tx: Transaction) => void;
  onViewAll?: () => void;
  isLoading?: boolean;
}

export const AasthaTransactionsTable: React.FC<AasthaTransactionsTableProps> = ({
  transactions,
  onSelectTransaction,
  onViewAll,
  isLoading = false,
}) => {
  if (isLoading) {
    return (
      <div className="bg-white rounded-3xl p-5 border border-slate-200/90 shadow-2xs animate-pulse h-64"></div>
    );
  }

  return (
    <div className="bg-white rounded-3xl p-5 border border-slate-200/90 shadow-2xs flex flex-col justify-between h-full">
      {/* Header */}
      <div className="flex items-center justify-between pb-3">
        <div>
          <h4 className="text-xs font-bold text-[#001E36]">Transaksi Terbaru</h4>
          <span className="text-[10px] text-slate-400">Mutasi realtime gerai & EDC</span>
        </div>
      </div>

      {/* Table content matching image.png table styling */}
      <div className="overflow-x-auto flex-1">
        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="border-b border-slate-100 text-[10px] font-bold text-slate-400 uppercase tracking-wider">
              <th className="pb-2 font-medium">Layanan / Waktu</th>
              <th className="pb-2 font-medium">Kasir & Gerai</th>
              <th className="pb-2 text-right font-medium">Nominal</th>
              <th className="pb-2 text-center font-medium">Status</th>
              <th className="pb-2 text-right font-medium"></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-50">
            {transactions.slice(0, 5).map((tx) => (
              <tr
                key={tx.id}
                onClick={() => onSelectTransaction(tx)}
                className="hover:bg-slate-50/70 transition-colors cursor-pointer group"
              >
                {/* Layanan */}
                <td className="py-2.5 pr-2">
                  <div className="font-bold text-[#001E36] leading-tight truncate max-w-[140px]">
                    {tx.serviceName}
                  </div>
                  <div className="text-[10px] text-slate-400 font-mono mt-0.5">
                    {tx.timestamp} · {tx.refNumber}
                  </div>
                </td>

                {/* Kasir */}
                <td className="py-2.5 px-2">
                  <div className="text-slate-700 leading-tight truncate max-w-[110px]">
                    {tx.cashierName}
                  </div>
                  <div className="text-[10px] text-slate-400 truncate">
                    {tx.outletName}
                  </div>
                </td>

                {/* Nominal */}
                <td className="py-2.5 px-2 text-right">
                  <span className="font-extrabold text-[#001E36] tabular-nums block">
                    {formatIDR(tx.amount)}
                  </span>
                  <span className="text-[9px] text-slate-400 font-mono">
                    Fee: {formatIDR(tx.fee)}
                  </span>
                </td>

                {/* Status */}
                <td className="py-2.5 px-2 text-center">
                  {tx.status === 'sukses' && (
                    <span className="inline-flex items-center gap-1 text-[10px] font-bold text-[#00529C] bg-[#00529C]/10 px-2 py-0.5 rounded-full">
                      Sukses
                    </span>
                  )}
                  {tx.status === 'proses' && (
                    <span className="inline-flex items-center gap-1 text-[10px] font-bold text-[#FF6600] bg-[#FFF0E6] px-2 py-0.5 rounded-full">
                      Proses
                    </span>
                  )}
                  {tx.status === 'gagal' && (
                    <span className="inline-flex items-center gap-1 text-[10px] font-bold text-slate-600 bg-slate-100 px-2 py-0.5 rounded-full">
                      Gagal
                    </span>
                  )}
                </td>

                {/* Arrow Action */}
                <td className="py-2.5 pl-2 text-right">
                  <ArrowUpRight className="w-3.5 h-3.5 text-slate-300 group-hover:text-[#00529C] transition-colors" />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Footer: Satu-satunya tombol navigasi untuk melihat semua transaksi */}
      <div className="pt-2.5 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-400 mt-auto">
        <span>Menampilkan 5 transaksi terkini</span>
        <button
          type="button"
          onClick={() => {
            if (onViewAll) onViewAll();
          }}
          className="text-[#00529C] hover:text-[#003B70] font-bold inline-flex items-center gap-1 cursor-pointer transition-colors hover:underline group"
          title="Buka halaman daftar transaksi lengkap"
        >
          <span>Lihat Semua Transaksi</span>
          <ArrowUpRight className="w-3.5 h-3.5 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
        </button>
      </div>
    </div>
  );
};
