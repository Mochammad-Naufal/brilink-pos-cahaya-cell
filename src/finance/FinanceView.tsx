import { useEffect, useRef, useState, type ComponentProps } from 'react';
import { cashApi } from '../cash/cashApi.ts';
import { useLoad } from '../settings/ui.tsx';
import { TransactionsView } from '../components/views/TransactionsView.tsx';
import { CashTab } from './CashTab.tsx';
import { EntriesTab } from './EntriesTab.tsx';
import { ReconcileTab } from './ReconcileTab.tsx';
import { ReportTab } from './ReportTab.tsx';

export type FinanceTab = 'transactions' | 'cash' | 'reconcile' | 'entries' | 'report';
const TABS: Array<{ id: FinanceTab; label: string }> = [
  { id: 'transactions', label: 'Transaksi' },
  { id: 'cash', label: 'Kas dan Saldo' },
  { id: 'reconcile', label: 'Pencocokan' },
  { id: 'entries', label: 'Pemasukan & Pengeluaran' },
  { id: 'report', label: 'Laporan' },
];

/** Satu area Keuangan untuk Owner: transaksi kasir, saldo, catatan pemasukan/pengeluaran, dan laporan. */
export function FinanceView({ initialTab = 'cash', transactionsProps }: { initialTab?: FinanceTab; transactionsProps: ComponentProps<typeof TransactionsView> }) {
  const [tab, setTab] = useState<FinanceTab>(initialTab);
  const [stamp, setStamp] = useState(0);
  const bar = useRef<HTMLDivElement>(null);
  // Tab aktif digulirkan ke tengah supaya tidak terpotong di layar sempit.
  useEffect(() => {
    const el = bar.current?.querySelector<HTMLElement>('[aria-selected="true"]');
    const box = bar.current;
    if (el && box) box.scrollTo({ left: el.offsetLeft - (box.clientWidth - el.offsetWidth) / 2, behavior: 'smooth' });
  }, [tab]);
  const pending = useLoad(cashApi.overview, stamp).data?.pendingReviewCount ?? 0;
  return (
    <div className="space-y-4">
      <div ref={bar} role="tablist" aria-label="Keuangan" className="flex w-full gap-1 overflow-x-auto rounded-2xl bg-slate-100 p-1 sm:w-fit">
        {TABS.map((t) => (
          <button
            key={t.id} role="tab" aria-selected={tab === t.id} onClick={() => { setTab(t.id); setStamp((n) => n + 1); }}
            className={`whitespace-nowrap rounded-xl px-3 py-2 text-sm font-bold xl:px-4 transition-colors ${tab === t.id ? 'bg-white text-[#001E36] shadow-xs' : 'text-slate-500 hover:text-slate-700'}`}
          >{t.label}{t.id === 'reconcile' && pending > 0 && <span aria-label={`${pending} perlu ditinjau`} className="ml-1.5 rounded-full bg-[#FF6600] px-1.5 py-0.5 text-[10px] font-extrabold text-white">{pending}</span>}</button>
        ))}
      </div>
      {tab === 'transactions' && <TransactionsView {...transactionsProps} />}
      {tab === 'cash' && <CashTab />}
      {tab === 'reconcile' && <ReconcileTab onPendingChange={() => setStamp((n) => n + 1)} />}
      {tab === 'entries' && <EntriesTab />}
      {tab === 'report' && <ReportTab />}
    </div>
  );
}
