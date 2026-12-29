import React, { useState, useEffect } from 'react';
import { ArrowUpRight, Building2, ChevronLeft, ChevronRight, Clock } from 'lucide-react';
import { OperationalAccount } from '../types/dashboard';
import { ownerApi, type Cashflow } from '../owner/ownerApi';
import { formatIDR } from '../utils/format';
import { AccountsBoard } from '../owner/AccountsBoard';

const CASHFLOW_TABS = [
  { label: '7H', period: '7d' },
  { label: '30H', period: '30d' },
  { label: 'Bulan Ini', period: 'month' },
] as const;
type CashflowTab = (typeof CASHFLOW_TABS)[number]['label'];

/** Rp 1.250.000, atau -Rp 1.250.000 untuk nilai negatif. */
const rupiahSigned = (v: number) => (v < 0 ? `-${formatIDR(Math.abs(v))}` : formatIDR(v));

/** Garis dan area grafik kecil dari saldo bersih harian; garis datar bila semua nilainya sama. */
function sparklinePaths(values: number[]): { line: string; area: string } {
  const W = 240, top = 4, bottom = 28;
  if (values.length === 0) return { line: '', area: '' };
  const min = Math.min(...values), max = Math.max(...values);
  const y = (v: number) => (max === min ? (top + bottom) / 2 : bottom - ((v - min) / (max - min)) * (bottom - top));
  const x = (i: number) => (values.length === 1 ? W / 2 : (i / (values.length - 1)) * W);
  const pts = values.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`);
  const line = values.length === 1 ? `M 0,${y(values[0]).toFixed(1)} L ${W},${y(values[0]).toFixed(1)}` : `M ${pts.join(' L ')}`;
  return { line, area: `${line} L ${W},32 L 0,32 Z` };
}

// Rekening Operasional dan Ringkasan Arus Kas di Dashboard.
export interface AasthaOperationalWidgetsProps {
  accounts: OperationalAccount[];
  /** Gerai yang dipilih di filter global ('all' atau kosong = semua). */
  outletId?: string;
  /** Membuka Laporan Kas bagian mutasi rekening. */
  onOpenMutations: () => void;
  isLoading?: boolean;
}

export const AasthaOperationalWidgets: React.FC<AasthaOperationalWidgetsProps> = ({
  accounts,
  outletId,
  onOpenMutations,
  isLoading = false,
}) => {
  const [activeAccountIndex, setActiveAccountIndex] = useState(0);
  const [isAllAccountsModalOpen, setIsAllAccountsModalOpen] = useState(false);
  const [cashflowTab, setCashflowTab] = useState<CashflowTab>('7H');
  const [cashflow, setCashflow] = useState<Cashflow | null>(null);
  const [cashflowError, setCashflowError] = useState(false);
  const [cashflowReload, setCashflowReload] = useState(0);

  // Arus kas nyata dari pembukuan; dimuat ulang saat periode atau gerai berganti, dan tiap menit.
  useEffect(() => {
    let cancelled = false;
    const period = CASHFLOW_TABS.find((t) => t.label === cashflowTab)!.period;
    const load = () => {
      ownerApi.cashflow({ period, outletId })
        .then((c) => { if (!cancelled) { setCashflow(c); setCashflowError(false); } })
        .catch(() => { if (!cancelled) setCashflowError(true); });
    };
    setCashflow(null);
    load();
    const t = setInterval(() => { if (document.visibilityState === 'visible') load(); }, 60_000);
    return () => { cancelled = true; clearInterval(t); };
  }, [cashflowTab, outletId, cashflowReload]);

  const totalDigitalBalance = accounts.reduce((acc, a) => acc + a.balance, 0);
  const currentAccount = accounts[activeAccountIndex] || accounts[0];

  if (isLoading) {
    return (
      <div className="h-full flex flex-col justify-between gap-4">
        <div className="bg-white rounded-3xl p-5 border border-slate-200 animate-pulse h-52"></div>
        <div className="bg-white rounded-2xl p-4 border border-slate-200 animate-pulse flex-1 min-h-[170px]"></div>
      </div>
    );
  }

  return (
    <div className="h-full flex flex-col justify-between gap-4">
      {/* Top Card: Rekening Operasional (Scalable Multi-Account Virtual Showcase) */}
      <div className="bg-white rounded-3xl p-5 border border-slate-200/90 shadow-2xs space-y-3 shrink-0">
        {/* Header Lockup: Title, Total Balance Pill, and Expand to All Accounts */}
        <div className="flex items-center justify-between pb-0.5">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-[#001E36] text-white flex items-center justify-center font-bold shadow-2xs shrink-0">
              <Building2 className="w-4 h-4 text-[#FF6600]" />
            </div>
            <div>
              <div className="flex items-center gap-1.5 flex-wrap">
                <h4 className="text-xs font-bold text-[#001E36]">Rekening Operasional</h4>
                <span className="text-[10px] font-extrabold text-[#00529C] bg-[#00529C]/10 border border-[#00529C]/20 px-2 py-0.5 rounded-full tabular-nums whitespace-nowrap">
                  {formatIDR(totalDigitalBalance)}
                </span>
              </div>
              <span className="block mt-0.5 text-[10px] text-slate-500 font-medium">{accounts.length} rekening, menurut catatan aplikasi</span>
            </div>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <button
              onClick={() => setIsAllAccountsModalOpen(true)}
              className="p-1.5 rounded-xl text-[#00529C] hover:text-[#001E36] hover:bg-sky-50 transition-all cursor-pointer font-bold text-xs inline-flex items-center gap-0.5"
              title="Buka Semua Rekening Operasional"
            >
              <span className="text-[10px] hidden sm:inline">Lihat</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Multi-Account Carousel Switcher Bar */}
        <div className="flex items-center justify-between gap-1 text-[11px] bg-slate-50 px-2.5 py-1.5 rounded-xl border border-slate-100">
          {/* Carousel Prev/Next Buttons & Current Index */}
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={activeAccountIndex === 0}
              onClick={() => setActiveAccountIndex((prev) => Math.max(0, prev - 1))}
              className="w-5 h-5 rounded-md bg-white border border-slate-200 text-slate-600 disabled:opacity-30 disabled:cursor-not-allowed hover:bg-slate-100 flex items-center justify-center transition-all cursor-pointer shadow-2xs"
              title="Rekening sebelumnya"
            >
              <ChevronLeft className="w-3 h-3" />
            </button>
            
            <span className="text-[10px] font-bold text-[#001E36] font-mono whitespace-nowrap">
              {activeAccountIndex + 1} <span className="text-slate-400 font-normal">/ {accounts.length}</span>
            </span>

            <button
              type="button"
              disabled={activeAccountIndex === accounts.length - 1}
              onClick={() => setActiveAccountIndex((prev) => Math.min(accounts.length - 1, prev + 1))}
              className="w-5 h-5 rounded-md bg-white border border-slate-200 text-slate-600 disabled:opacity-30 disabled:cursor-not-allowed hover:bg-slate-100 flex items-center justify-center transition-all cursor-pointer shadow-2xs"
              title="Rekening berikutnya"
            >
              <ChevronRight className="w-3 h-3" />
            </button>
          </div>

          {/* Account indicator dots */}
          <div className="flex items-center gap-1">
            {accounts.map((_, dotIdx) => (
              <button
                key={dotIdx}
                type="button"
                onClick={() => setActiveAccountIndex(dotIdx)}
                className={`transition-all rounded-full cursor-pointer ${
                  activeAccountIndex === dotIdx
                    ? 'w-3.5 h-1.5 bg-[#00529C]'
                    : 'w-1.5 h-1.5 bg-slate-300 hover:bg-slate-400'
                }`}
                title={`Pilih rekening ke-${dotIdx + 1}`}
              />
            ))}
          </div>

          {/* Quick "Semua" shortcut */}
          <button
            type="button"
            onClick={() => setIsAllAccountsModalOpen(true)}
            className="text-[10px] font-bold text-[#00529C] hover:text-[#001E36] px-1.5 py-0.5 rounded hover:bg-slate-200/50 transition-colors inline-flex items-center gap-0.5 cursor-pointer whitespace-nowrap"
          >
            <span>Semua ({accounts.length})</span>
            <ArrowUpRight className="w-2.5 h-2.5" />
          </button>
        </div>

        {/* Featured Virtual Bank Account Card */}
        {currentAccount && (() => {
          const acc = currentAccount;
          const portionPct = totalDigitalBalance > 0 ? Math.round((acc.balance / totalDigitalBalance) * 100) : 0;

          return (
            <div
              className="p-3.5 rounded-2xl border border-slate-200/80 bg-white shadow-2xs"
            >
              {/* Top Row: Account Name + Badges on Left, Portion on Right */}
              <div className="flex items-start justify-between gap-2.5">
                <div className="flex items-start gap-2 min-w-0 flex-1">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <h5 className="text-xs font-bold text-[#001E36] leading-tight truncate" title={acc.accountType}>
                        {acc.accountType}
                      </h5>
                    </div>
                  </div>
                </div>

                <div className="text-right shrink-0 flex items-center gap-1 pt-0.5">
                  <span className="text-[10px] font-mono text-slate-500 font-bold bg-slate-50 px-1.5 py-0.5 rounded border border-slate-200/70">
                    {portionPct}%
                  </span>
                </div>
              </div>

              {/* Middle Row: Large Prominent Balance & Proportion Bar */}
              <div className="mt-2.5">
                <span className="text-[10px] text-slate-400 font-medium block">
                  Saldo tercatat
                </span>
                <span className="text-base sm:text-lg font-extrabold text-[#001E36] tabular-nums tracking-tight block mt-0.5">
                  {formatIDR(acc.balance)}
                </span>
                
                {/* Thin proportion bar */}
                <div className="w-full bg-slate-100 h-1.5 rounded-full mt-1.5 overflow-hidden">
                  <div
                    style={{ width: `${portionPct}%` }}
                    className="h-full rounded-full bg-[#00529C]"
                  ></div>
                </div>
              </div>

              <div className="mt-2.5 pt-2 border-t border-slate-100 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-[10px] text-slate-500 font-medium">
                <span className="flex items-center gap-1"><Clock className="w-3 h-3 text-slate-400" />{acc.lastAt ? `Mutasi terakhir ${acc.lastAt}` : 'Belum ada mutasi'}</span>
                {acc.number && <span className="font-mono text-slate-600">{acc.number}</span>}
              </div>
            </div>
          );
        })()}

        {/* Progressive Disclosure Teaser: Other Accounts Preview & Expand Trigger */}
        <div className="flex items-center justify-between text-xs px-1 text-slate-500 pt-0.5">
          <span className="text-[10px] text-slate-400 truncate">
            {accounts.length > 1 ? `+${accounts.length - 1} rekening lainnya (${formatIDR(totalDigitalBalance - (currentAccount?.balance || 0))})` : accounts.length === 0 ? "Belum ada rekening" : ""}
          </span>
          <button
            type="button"
            onClick={() => setIsAllAccountsModalOpen(true)}
            className="text-[10px] font-bold text-[#00529C] hover:text-[#001E36] shrink-0 whitespace-nowrap cursor-pointer inline-flex items-center gap-0.5 hover:underline"
          >
            <span>Daftar Lengkap</span>
            <ArrowUpRight className="w-2.5 h-2.5" />
          </button>
        </div>
      </div>

      {/* Bottom Card: Ringkasan Arus Kas (data nyata dari pembukuan; mengisi sisa tinggi kolom) */}
      <div className="bg-white rounded-2xl p-4 border border-slate-200/90 shadow-2xs flex-1 flex flex-col justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h4 className="text-xs sm:text-[13px] font-extrabold text-[#001E36]">Ringkasan Arus Kas</h4>

            <div className="bg-slate-100 p-0.5 rounded-full flex items-center gap-0.5 text-[10px]" role="tablist" aria-label="Periode arus kas">
              {CASHFLOW_TABS.map((tab) => (
                <button
                  key={tab.label}
                  role="tab"
                  aria-selected={cashflowTab === tab.label}
                  onClick={() => setCashflowTab(tab.label)}
                  className={`px-2 py-0.5 rounded-full transition-all text-[10px] cursor-pointer ${
                    cashflowTab === tab.label
                      ? 'bg-white text-[#001E36] font-bold shadow-xs'
                      : 'text-slate-500 hover:text-[#001E36] font-medium'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          {cashflowError ? (
            <div className="mt-3 text-[11px] text-slate-600 bg-slate-50 border border-slate-200 rounded-xl p-3 flex items-center justify-between gap-2">
              <span>Arus kas belum bisa dimuat.</span>
              <button type="button" onClick={() => setCashflowReload((n) => n + 1)} className="font-bold text-[#00529C] hover:underline cursor-pointer shrink-0">Coba lagi</button>
            </div>
          ) : !cashflow ? (
            <div className="mt-3 space-y-2 animate-pulse" aria-busy="true" aria-label="Memuat arus kas">
              <div className="h-3 w-24 bg-slate-100 rounded" />
              <div className="h-6 w-40 bg-slate-100 rounded" />
              <div className="h-8 w-full bg-slate-100 rounded" />
            </div>
          ) : (
            <>
              <div className="mt-2.5 flex flex-wrap items-end justify-between gap-x-3 gap-y-1.5">
                <div>
                  <span className="text-[10px] text-slate-400 font-medium block">Arus Kas Bersih</span>
                  <span className={`text-base sm:text-lg font-extrabold tabular-nums tracking-tight block mt-0.5 whitespace-nowrap ${cashflow.net < 0 ? 'text-rose-600' : 'text-[#001E36]'}`}>
                    {rupiahSigned(cashflow.net)}
                  </span>
                </div>
                {/* Persentase hanya masuk akal bila kedua periode sama-sama untung dan selisihnya wajar; selain itu tampilkan angkanya. */}
                {cashflow.growthPercent === null ? (
                  <span className="text-[10px] font-bold text-slate-600 bg-slate-50 px-2 py-0.5 rounded-md border border-slate-200 whitespace-nowrap">Belum ada pembanding</span>
                ) : cashflow.net < 0 || cashflow.previousNet < 0 || Math.abs(cashflow.growthPercent) > 999 ? (
                  <span className="text-[10px] font-bold text-slate-600 bg-slate-50 px-2 py-0.5 rounded-md border border-slate-200 whitespace-nowrap">Periode sebelumnya {rupiahSigned(cashflow.previousNet)}</span>
                ) : (
                  <span className={`text-[10px] font-bold px-2 py-0.5 rounded-md border whitespace-nowrap ${cashflow.growthPercent >= 0 ? 'text-emerald-600 bg-emerald-50 border-emerald-100' : 'text-rose-600 bg-rose-50 border-rose-100'}`}>
                    {cashflow.growthPercent > 0 ? '+' : ''}{cashflow.growthPercent.toLocaleString('id-ID')}% vs periode sebelumnya
                  </span>
                )}
              </div>

              <div className="my-2 h-7 sm:h-8 w-full overflow-hidden" role="img" aria-label={`Grafik arus kas bersih harian, ${cashflow.daily.length} hari`}>
                {(() => {
                  const { line, area } = sparklinePaths(cashflow.daily.map((d) => d.net));
                  const color = cashflow.net < 0 ? '#E11D48' : '#10B981';
                  return (
                    <svg viewBox="0 0 240 32" className="w-full h-full overflow-visible" preserveAspectRatio="none">
                      <defs>
                        <linearGradient id="cashflowGrad" x1="0%" y1="0%" x2="0%" y2="100%">
                          <stop offset="0%" stopColor={color} stopOpacity="0.18" />
                          <stop offset="100%" stopColor={color} stopOpacity="0.0" />
                        </linearGradient>
                      </defs>
                      <path d={area} fill="url(#cashflowGrad)" />
                      <path d={line} fill="none" stroke={color} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
                    </svg>
                  );
                })()}
              </div>
            </>
          )}
        </div>

        {cashflow && !cashflowError && (
          <div>
            <div className="grid grid-cols-2 gap-3 pt-2 border-t border-slate-100">
              {([
                { title: 'Kas tunai', flow: cashflow.cash },
                { title: 'Rekening', flow: cashflow.accounts },
              ] as const).map(({ title, flow }, i) => (
                <div key={title} style={i === 0 ? { borderRight: '0.5px solid rgba(226, 232, 240, 0.9)' } : undefined} className={i === 0 ? 'pr-2.5' : 'pl-1'}>
                  <span className="text-[10px] text-slate-500 font-bold block truncate">{title}</span>
                  {([['Masuk', flow.in, 'text-[#001E36]'], ['Keluar', flow.out, 'text-[#001E36]'], ['Bersih', flow.net, flow.net < 0 ? 'text-rose-600' : 'text-emerald-700']] as const).map(([label, value, tone]) => (
                    <div key={label} className="flex flex-wrap items-baseline justify-between gap-x-1 mt-0.5">
                      <span className="text-[10px] text-slate-400 font-medium">{label}</span>
                      <span className={`ml-auto whitespace-nowrap text-[11px] sm:text-xs font-extrabold tabular-nums ${tone}`}>{rupiahSigned(value)}</span>
                    </div>
                  ))}
                </div>
              ))}
            </div>
            {cashflow.cash.in + cashflow.cash.out + cashflow.accounts.in + cashflow.accounts.out === 0 && (
              <p className="text-[10px] text-slate-500 font-medium mt-2">Belum ada pergerakan kas pada periode ini.</p>
            )}
            <p className="text-[9px] text-slate-400 leading-snug mt-2">
              Hanya uang yang benar-benar bergerak. Pemindahan antar kas dan rekening sendiri tidak dihitung.
            </p>
          </div>
        )}
      </div>

      {isAllAccountsModalOpen && (
        <AccountsBoard accounts={accounts} onClose={() => setIsAllAccountsModalOpen(false)} onOpenMutations={() => { setIsAllAccountsModalOpen(false); onOpenMutations(); }} />
      )}
    </div>
  );
};
