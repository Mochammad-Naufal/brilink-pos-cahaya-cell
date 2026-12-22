import React from 'react';
import { Banknote, CreditCard, TrendingUp, Wallet, ArrowUpRight } from 'lucide-react';
import { FinancialKPIs } from '../types/dashboard';
import { formatIDR, formatNumber } from '../utils/format';

interface AasthaKpiCardsProps {
  kpis: FinancialKPIs;
  isLoading?: boolean;
}

export const AasthaKpiCards: React.FC<AasthaKpiCardsProps> = ({
  kpis,
  isLoading = false,
}) => {
  if (isLoading) {
    return (
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        {[1, 2, 3, 4].map((i) => (
          <div key={i} className="bg-white rounded-3xl p-4 border border-slate-200 animate-pulse h-24"></div>
        ))}
      </div>
    );
  }

  return (
    <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
      {/* 1. Cash Balance */}
      <div className="bg-white rounded-3xl p-4 border border-slate-200/90 shadow-2xs hover:border-slate-300 transition-all flex flex-col justify-between">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="w-7 h-7 rounded-full bg-[#00529C]/10 text-[#00529C] flex items-center justify-center">
              <Banknote className="w-3.5 h-3.5" />
            </div>
            <span className="text-xs font-bold text-[#001E36]">Cash Balance</span>
          </div>
          <span className="text-[10px] text-slate-400 font-medium">Laci</span>
        </div>
        <div className="mt-2.5">
          <div className="text-lg md:text-xl font-extrabold text-[#00529C] tabular-nums tracking-tight">
            {formatIDR(kpis.cashBalance)}
          </div>
          <div className="text-[10px] text-slate-400 mt-0.5">Total kas laci kasir</div>
        </div>
      </div>

      {/* 2. Digital Balance */}
      <div className="bg-white rounded-3xl p-4 border border-slate-200/90 shadow-2xs hover:border-slate-300 transition-all flex flex-col justify-between">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="w-7 h-7 rounded-full bg-[#00529C]/10 text-[#00529C] flex items-center justify-center">
              <CreditCard className="w-3.5 h-3.5" />
            </div>
            <span className="text-xs font-bold text-[#001E36]">Digital Balance</span>
          </div>
        </div>
        <div className="mt-2.5">
          <div className="text-lg md:text-xl font-extrabold text-[#001E36] tabular-nums tracking-tight">
            {formatIDR(kpis.digitalBalance)}
          </div>
          <div className="text-[10px] text-slate-400 mt-0.5">Saldo rekening operasional</div>
        </div>
      </div>

      {/* 3. Total Transaksi */}
      <div className="bg-white rounded-3xl p-4 border border-slate-200/90 shadow-2xs hover:border-slate-300 transition-all flex flex-col justify-between">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="w-7 h-7 rounded-full bg-slate-100 text-[#001E36] flex items-center justify-center">
              <TrendingUp className="w-3.5 h-3.5" />
            </div>
            <span className="text-xs font-bold text-[#001E36]">Total Transaksi</span>
          </div>
          <span className={`text-[10px] font-medium ${kpis.growthTx < 0 ? 'text-rose-600' : 'text-emerald-600'}`}>{kpis.growthTx > 0 ? '+' : ''}{kpis.growthTx}%</span>
        </div>
        <div className="mt-2.5">
          <div className="text-lg md:text-xl font-extrabold text-[#001E36] tabular-nums tracking-tight">
            {formatNumber(kpis.totalTransactions)} <span className="text-xs font-normal text-slate-400">Tx</span>
          </div>
          <div className="text-[10px] text-slate-400 mt-0.5">Vol: {formatIDR(kpis.totalVolume)}</div>
        </div>
      </div>

      {/* 4. Laba Kotor (Primary Orange #FF6600 Highlight) */}
      <div className="bg-white rounded-3xl p-4 border border-slate-200/90 shadow-2xs hover:border-[#FF6600]/40 transition-all flex flex-col justify-between relative overflow-hidden">
        <div className="absolute top-0 left-0 right-0 h-1 bg-[#FF6600]"></div>
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="w-7 h-7 rounded-full bg-[#FF6600]/10 text-[#FF6600] flex items-center justify-center">
              <Wallet className="w-3.5 h-3.5" />
            </div>
            <span className="text-xs font-bold text-[#001E36]">Laba Kotor</span>
          </div>
          <span className={`text-[10px] font-bold ${kpis.growthProfit < 0 ? 'text-rose-600' : 'text-emerald-600'}`}>{kpis.growthProfit > 0 ? '+' : ''}{kpis.growthProfit}%</span>
        </div>
        <div className="mt-2.5">
          <div className="text-lg md:text-xl font-extrabold text-[#FF6600] tabular-nums tracking-tight">
            {formatIDR(kpis.estimatedProfit)}
          </div>
          <div className="text-[10px] text-slate-400 mt-0.5">Fee luar + komisi BRI − fee dalam</div>
        </div>
      </div>
    </div>
  );
};
