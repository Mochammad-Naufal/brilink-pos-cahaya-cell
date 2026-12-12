import { useState, type ComponentProps } from 'react';
import { TransactionsView } from '../components/views/TransactionsView.tsx';
import { CashTab } from './CashTab.tsx';
import { EntriesTab } from './EntriesTab.tsx';
import { ReportTab } from './ReportTab.tsx';

export type FinanceTab = 'transactions' | 'cash' | 'entries' | 'report';
const TABS: Array<{ id: FinanceTab; label: string }> = [
  { id: 'transactions', label: 'Transaksi' },
  { id: 'cash', label: 'Kas dan Saldo' },
  { id: 'entries', label: 'Pemasukan & Pengeluaran' },
  { id: 'report', label: 'Laporan' },
];

/** Satu area Keuangan untuk Owner: transaksi kasir, saldo, catatan pemasukan/pengeluaran, dan laporan. */
export function FinanceView({ initialTab = 'cash', transactionsProps }: { initialTab?: FinanceTab; transactionsProps: ComponentProps<typeof TransactionsView> }) {
  const [tab, setTab] = useState<FinanceTab>(initialTab);
  return (
    <div className="space-y-4">
      <div role="tablist" aria-label="Keuangan" className="flex w-full gap-1 overflow-x-auto rounded-2xl bg-slate-100 p-1 sm:w-fit">
        {TABS.map((t) => (
          <button
            key={t.id} role="tab" aria-selected={tab === t.id} onClick={() => setTab(t.id)}
            className={`whitespace-nowrap rounded-xl px-4 py-2 text-sm font-bold transition-colors ${tab === t.id ? 'bg-white text-[#001E36] shadow-xs' : 'text-slate-500 hover:text-slate-700'}`}
          >{t.label}</button>
        ))}
      </div>
      {tab === 'transactions' && <TransactionsView {...transactionsProps} />}
      {tab === 'cash' && <CashTab />}
      {tab === 'entries' && <EntriesTab />}
      {tab === 'report' && <ReportTab />}
    </div>
  );
}
