import React, { useState } from 'react';
import { 
  X, 
  ArrowDownLeft, 
  ArrowUpRight, 
  CheckCircle2, 
  Wallet,
  Building2
} from 'lucide-react';
import { OperationalAccount, Outlet } from '../types/dashboard';
import { formatIDR } from '../data/mockData';

interface QuickActionModalProps {
  actionType: 'withdraw' | 'transfer' | null;
  accounts: OperationalAccount[];
  outlets: Outlet[];
  onClose: () => void;
  onSubmit: (type: 'withdraw' | 'transfer', amount: number, sourceAcc: string, target: string) => void;
}

export const QuickActionModal: React.FC<QuickActionModalProps> = ({
  actionType,
  accounts,
  outlets,
  onClose,
  onSubmit,
}) => {
  const [amount, setAmount] = useState<string>('5000000');
  const [sourceAccount, setSourceAccount] = useState<string>(accounts[0]?.id || '');
  const [targetDestination, setTargetDestination] = useState<string>(
    actionType === 'withdraw' ? outlets[0]?.id || '' : accounts[1]?.id || ''
  );
  const [isSuccess, setIsSuccess] = useState(false);

  if (!actionType) return null;

  const isWithdraw = actionType === 'withdraw';

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const numAmount = parseInt(amount.replace(/\D/g, ''), 10) || 0;
    if (numAmount <= 0) return;

    onSubmit(actionType, numAmount, sourceAccount, targetDestination);
    setIsSuccess(true);
    setTimeout(() => {
      setIsSuccess(false);
      onClose();
    }, 900);
  };

  const quickAmounts = [2000000, 5000000, 10000000, 20000000];

  return (
    <div className="fixed inset-0 z-[70] bg-[#001E36]/60 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl max-w-md w-full shadow-2xl border border-slate-200 overflow-hidden animate-in fade-in zoom-in-95">
        {/* Modal Header */}
        <div className="bg-[#001E36] text-white p-5 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-[#FF6600] flex items-center justify-center">
              {isWithdraw ? (
                <ArrowDownLeft className="w-4 h-4 text-white" />
              ) : (
                <ArrowUpRight className="w-4 h-4 text-white" />
              )}
            </div>
            <div>
              <h3 className="font-bold text-sm">
                {isWithdraw ? 'Tarik Tunai Kas Laci' : 'Transfer Antar Rekening BRI'}
              </h3>
              <p className="text-[11px] text-slate-300">
                {isWithdraw ? 'Tambah likuiditas fisik di kasir gerai' : 'Manajemen cadangan likuiditas agen'}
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

        {/* Modal Body */}
        {isSuccess ? (
          <div className="p-8 text-center space-y-3">
            <div className="w-12 h-12 bg-emerald-100 text-emerald-600 rounded-full flex items-center justify-center mx-auto">
              <CheckCircle2 className="w-6 h-6" />
            </div>
            <h4 className="text-base font-bold text-[#001E36]">Operasi Berhasil</h4>
            <p className="text-xs text-slate-500">
              {isWithdraw
                ? `Penarikan tunai ${formatIDR(parseInt(amount.replace(/\D/g, '') || '0', 10))} telah dibukukan ke kas laci.`
                : 'Transfer antar rekening operasional berhasil dijalankan.'}
            </p>
          </div>
        ) : (
          <form onSubmit={handleFormSubmit} className="p-6 space-y-4 text-xs">
            {/* Rekening Sumber */}
            <div>
              <label className="block font-bold text-[#001E36] mb-1">Dari Rekening Sumber</label>
              <select
                value={sourceAccount}
                onChange={(e) => setSourceAccount(e.target.value)}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-xs font-semibold text-[#001E36] focus:outline-none focus:ring-1 focus:ring-[#00529C]"
              >
                {accounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.accountType} ({a.maskedNumber}) — {formatIDR(a.balance)}
                  </option>
                ))}
              </select>
            </div>

            {/* Tujuan */}
            <div>
              <label className="block font-bold text-[#001E36] mb-1">
                {isWithdraw ? 'Ke Kas Laci Gerai' : 'Ke Rekening Tujuan'}
              </label>
              {isWithdraw ? (
                <select
                  value={targetDestination}
                  onChange={(e) => setTargetDestination(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-xs font-semibold text-[#001E36] focus:outline-none focus:ring-1 focus:ring-[#00529C]"
                >
                  {outlets.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.name} (Kas saat ini: {formatIDR(o.cashBalance)})
                    </option>
                  ))}
                </select>
              ) : (
                <select
                  value={targetDestination}
                  onChange={(e) => setTargetDestination(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-xs font-semibold text-[#001E36] focus:outline-none focus:ring-1 focus:ring-[#00529C]"
                >
                  {accounts
                    .filter((a) => a.id !== sourceAccount)
                    .map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.accountType} ({a.maskedNumber})
                      </option>
                    ))}
                </select>
              )}
            </div>

            {/* Nominal */}
            <div>
              <label className="block font-bold text-[#001E36] mb-1">Nominal (Rupiah)</label>
              <input
                type="number"
                step="500000"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono font-bold text-sm text-[#001E36] focus:outline-none focus:ring-1 focus:ring-[#00529C]"
              />

              {/* Quick Amount Pills */}
              <div className="flex flex-wrap gap-1.5 mt-2">
                {quickAmounts.map((q) => (
                  <button
                    key={q}
                    type="button"
                    onClick={() => setAmount(q.toString())}
                    className="px-2 py-1 bg-slate-100 hover:bg-slate-200 text-slate-700 font-mono text-[11px] rounded transition-colors"
                  >
                    {formatIDR(q)}
                  </button>
                ))}
              </div>
            </div>

            {/* Submit */}
            <div className="pt-3 border-t border-slate-100 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded-lg transition-colors"
              >
                Batal
              </button>
              <button
                type="submit"
                className="px-4 py-2 text-xs font-bold text-white bg-[#FF6600] hover:bg-[#E55C00] rounded-lg transition-all shadow-2xs"
              >
                {isWithdraw ? 'Tarik & Tambah ke Laci' : 'Konfirmasi Transfer'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
