import React, { useState, useMemo } from 'react';
import { 
  X, 
  Search, 
  Building2, 
  ArrowUpRight, 
  ArrowDownLeft, 
  Eye, 
  EyeOff, 
  Copy, 
  Check, 
  RotateCw, 
  Clock, 
  ShieldCheck,
  CheckCircle2,
  Wallet
} from 'lucide-react';
import { OperationalAccount } from '../types/dashboard';
import { formatIDR } from '../data/mockData';

interface AllAccountsModalProps {
  isOpen: boolean;
  accounts: OperationalAccount[];
  onClose: () => void;
  onQuickAction: (type: 'withdraw' | 'transfer', accountId?: string) => void;
}

export const AllAccountsModal: React.FC<AllAccountsModalProps> = ({
  isOpen,
  accounts,
  onClose,
  onQuickAction,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<'all' | 'primary' | 'reserve' | 'settlement'>('all');
  const [revealMap, setRevealMap] = useState<Record<string, boolean>>({});
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [isSyncing, setIsSyncing] = useState(false);

  if (!isOpen) return null;

  const totalDigitalBalance = accounts.reduce((acc, a) => acc + a.balance, 0);

  const toggleReveal = (id: string) => {
    setRevealMap((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const handleCopy = (id: string, num: string) => {
    navigator.clipboard.writeText(num.replace(/-/g, ''));
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  const handleSyncAll = () => {
    setIsSyncing(true);
    setTimeout(() => {
      setIsSyncing(false);
    }, 700);
  };

  // Filter accounts by search query and category
  const filteredAccounts = accounts.filter((acc) => {
    const matchesSearch =
      acc.accountType.toLowerCase().includes(searchQuery.toLowerCase()) ||
      acc.fullNumber.includes(searchQuery) ||
      acc.maskedNumber.includes(searchQuery);

    if (!matchesSearch) return false;

    if (selectedCategory === 'primary') return acc.isPrimary;
    if (selectedCategory === 'reserve') return acc.accountType.toLowerCase().includes('cadangan');
    if (selectedCategory === 'settlement') return acc.accountType.toLowerCase().includes('settlement') || acc.accountType.toLowerCase().includes('fee');

    return true;
  });

  return (
    <div className="fixed inset-0 z-50 bg-[#001E36]/65 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 animate-in fade-in duration-150">
      <div 
        className="bg-white rounded-3xl max-w-2xl w-full shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[90vh] animate-in zoom-in-95 duration-150"
        role="dialog"
        aria-modal="true"
        aria-labelledby="modal-all-accounts-title"
      >
        {/* Header Lockup with Deep Navy Brand background */}
        <div className="bg-[#001E36] text-white p-5 sm:p-6 shrink-0 relative">
          <button
            onClick={onClose}
            className="absolute top-5 right-5 w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 text-white flex items-center justify-center transition-colors cursor-pointer"
            aria-label="Tutup modal"
          >
            <X className="w-4 h-4" />
          </button>

          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-[#FF6600] flex items-center justify-center text-white shadow-md font-black shrink-0">
              <Building2 className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 id="modal-all-accounts-title" className="text-base sm:text-lg font-bold text-white tracking-tight">
                  Semua Rekening Operasional BRI
                </h3>
                <span className="text-[10px] font-bold text-white bg-white/15 px-2 py-0.5 rounded-full whitespace-nowrap">
                  {accounts.length} Akun
                </span>
              </div>
              <p className="text-xs text-slate-300 mt-0.5">
                Konsolidasi posisi saldo perbankan digital dan manajemen likuiditas operasional
              </p>
            </div>
          </div>

          {/* Quick Metrics Inside Header */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 mt-4 pt-4 border-t border-white/10">
            <div className="bg-white/10 rounded-2xl p-2.5 backdrop-blur-xs">
              <span className="text-[10px] text-slate-300 font-medium block">Total Likuiditas Digital</span>
              <span className="text-sm sm:text-base font-extrabold text-white tabular-nums tracking-tight block mt-0.5">
                {formatIDR(totalDigitalBalance)}
              </span>
            </div>
            <div className="bg-white/10 rounded-2xl p-2.5 backdrop-blur-xs">
              <span className="text-[10px] text-slate-300 font-medium block">Rekening Terhubung</span>
              <span className="text-sm sm:text-base font-extrabold text-white block mt-0.5">
                {accounts.length} Rekening Aktif
              </span>
            </div>
            <div className="bg-white/10 rounded-2xl p-2.5 backdrop-blur-xs flex items-center justify-between">
              <div>
                <span className="text-[10px] text-slate-300 font-medium block">Status Sinkronisasi</span>
                <span className="inline-flex items-center gap-1 text-xs font-bold text-emerald-400 mt-0.5">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse"></span>
                  Live Bank BRI
                </span>
              </div>
              <button
                onClick={handleSyncAll}
                className={`p-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white transition-all cursor-pointer ${
                  isSyncing ? 'animate-spin' : ''
                }`}
                title="Sinkronkan Semua Rekening"
              >
                <RotateCw className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>

        {/* Toolbar: Search input & Category Tabs */}
        <div className="p-4 sm:p-5 border-b border-slate-100 bg-slate-50/70 shrink-0 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            {/* Search Input */}
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cari nama rekening, jenis akun, atau nomor rekening..."
                className="w-full pl-9 pr-3 py-2 bg-white border border-slate-200 rounded-xl text-xs text-[#001E36] placeholder:text-slate-400 focus:outline-hidden focus:border-[#00529C] focus:ring-1 focus:ring-[#00529C]"
              />
              {searchQuery && (
                <button
                  onClick={() => setSearchQuery('')}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 text-xs"
                >
                  Clear
                </button>
              )}
            </div>

            {/* Category Filter Pills */}
            <div className="flex items-center gap-1 bg-white p-1 rounded-xl border border-slate-200 text-xs">
              {[
                { id: 'all', label: `Semua (${accounts.length})` },
                { id: 'primary', label: 'Utama' },
                { id: 'reserve', label: 'Cadangan' },
                { id: 'settlement', label: 'Settlement / Fee' },
              ].map((tab) => (
                <button
                  key={tab.id}
                  onClick={() => setSelectedCategory(tab.id as any)}
                  className={`px-2.5 py-1 rounded-lg font-semibold text-[11px] transition-all cursor-pointer ${
                    selectedCategory === tab.id
                      ? 'bg-[#001E36] text-white shadow-2xs'
                      : 'text-slate-500 hover:text-[#001E36]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Accounts List (Scrollable Area) */}
        <div className="p-4 sm:p-5 overflow-y-auto space-y-3 flex-1">
          {filteredAccounts.length === 0 ? (
            <div className="py-12 text-center text-slate-400 text-xs">
              <Building2 className="w-8 h-8 mx-auto mb-2 text-slate-300" />
              Tidak ada rekening yang sesuai dengan kriteria pencarian.
            </div>
          ) : (
            filteredAccounts.map((acc) => {
              const isRevealed = !!revealMap[acc.id];
              const isCopied = copiedId === acc.id;
              const isPrimary = acc.isPrimary;
              const portionPct = totalDigitalBalance > 0 ? Math.round((acc.balance / totalDigitalBalance) * 100) : 0;

              return (
                <div
                  key={acc.id}
                  className={`p-4 rounded-2xl border transition-all ${
                    isPrimary
                      ? 'bg-gradient-to-r from-sky-50/50 via-white to-white border-sky-200 shadow-2xs'
                      : 'bg-white border-slate-200/90 shadow-2xs hover:border-slate-300'
                  }`}
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    {/* Left Lockup: Brand chip & Name & Number */}
                    <div className="flex items-start gap-3 min-w-0">
                      <div className={`w-9 h-9 rounded-xl flex items-center justify-center font-black text-xs text-white shrink-0 shadow-2xs ${
                        isPrimary ? 'bg-[#001E36]' : 'bg-slate-700'
                      }`}>
                        <span className={isPrimary ? 'text-[#FF6600]' : ''}>B</span>RI
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-xs sm:text-sm font-bold text-[#001E36]">
                            {acc.accountType}
                          </span>
                          {isPrimary ? (
                            <span className="text-[9px] font-bold text-[#00529C] bg-[#00529C]/10 border border-[#00529C]/20 px-2 py-0.5 rounded-full whitespace-nowrap">
                              Rekening Utama
                            </span>
                          ) : (
                            <span className="text-[9px] font-medium text-slate-500 bg-slate-100 px-2 py-0.5 rounded-full whitespace-nowrap">
                              Cadangan
                            </span>
                          )}
                          <span className="text-[10px] font-bold font-mono text-slate-400 bg-slate-50 px-1.5 py-0.2 rounded border border-slate-100">
                            {portionPct}% porsi
                          </span>
                        </div>

                        {/* Account Number with Eye + Copy */}
                        <div className="flex items-center gap-2 mt-1.5 flex-wrap">
                          <div className="inline-flex items-center gap-1.5 font-mono text-slate-600 bg-slate-50 px-2 py-0.5 rounded-md border border-slate-100 text-xs">
                            <span className="font-semibold">
                              {isRevealed ? acc.fullNumber : acc.maskedNumber}
                            </span>
                            <button
                              type="button"
                              onClick={() => toggleReveal(acc.id)}
                              className="text-slate-400 hover:text-[#00529C] p-0.5 cursor-pointer"
                              title={isRevealed ? 'Sembunyikan' : 'Lihat nomor lengkap'}
                            >
                              {isRevealed ? <EyeOff className="w-3.5 h-3.5 text-[#00529C]" /> : <Eye className="w-3.5 h-3.5" />}
                            </button>
                            <button
                              type="button"
                              onClick={() => handleCopy(acc.id, isRevealed ? acc.fullNumber : acc.maskedNumber)}
                              className="text-slate-400 hover:text-emerald-600 p-0.5 cursor-pointer"
                              title="Salin nomor rekening"
                            >
                              {isCopied ? (
                                <span className="text-[9px] font-bold text-emerald-600 font-sans inline-flex items-center gap-0.5">
                                  <Check className="w-2.5 h-2.5" /> Disalin
                                </span>
                              ) : (
                                <Copy className="w-3.5 h-3.5" />
                              )}
                            </button>
                          </div>

                          <span className="text-[10px] text-slate-400 flex items-center gap-1">
                            <Clock className="w-3 h-3 text-slate-300" />
                            <span>Sinkron {acc.lastSync}</span>
                          </span>
                        </div>
                      </div>
                    </div>

                    {/* Right Lockup: Balance & Action Shortcuts */}
                    <div className="flex sm:flex-col items-center sm:items-end justify-between sm:justify-center border-t sm:border-t-0 pt-2 sm:pt-0 border-slate-100 shrink-0">
                      <div>
                        <span className="text-[10px] text-slate-400 font-medium block sm:text-right">
                          Saldo Tersedia
                        </span>
                        <span className="text-sm sm:text-base font-extrabold text-[#001E36] tabular-nums tracking-tight block">
                          {formatIDR(acc.balance)}
                        </span>
                      </div>

                      {/* Row Action Buttons */}
                      <div className="flex items-center gap-1.5 mt-1.5">
                        <button
                          onClick={() => {
                            onClose();
                            onQuickAction('withdraw', acc.id);
                          }}
                          className="px-2.5 py-1 text-[10px] font-bold text-[#FF6600] bg-[#FF6600]/10 hover:bg-[#FF6600] hover:text-white rounded-lg transition-all inline-flex items-center gap-1 cursor-pointer"
                        >
                          <ArrowDownLeft className="w-3 h-3" />
                          <span>Tarik Tunai</span>
                        </button>
                        <button
                          onClick={() => {
                            onClose();
                            onQuickAction('transfer', acc.id);
                          }}
                          className="px-2.5 py-1 text-[10px] font-bold text-[#00529C] bg-[#00529C]/10 hover:bg-[#00529C] hover:text-white rounded-lg transition-all inline-flex items-center gap-1 cursor-pointer"
                        >
                          <ArrowUpRight className="w-3 h-3" />
                          <span>Transfer</span>
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Modal Footer */}
        <div className="p-4 sm:p-5 border-t border-slate-100 bg-slate-50 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-1.5 text-xs text-slate-500">
            <ShieldCheck className="w-4 h-4 text-emerald-600" />
            <span>Terhubung resmi ke API Bank BRI Corporate</span>
          </div>

          <button
            onClick={onClose}
            className="px-4 py-1.5 rounded-xl bg-slate-200 hover:bg-slate-300 text-xs font-bold text-[#001E36] transition-all cursor-pointer"
          >
            Tutup
          </button>
        </div>
      </div>
    </div>
  );
};
