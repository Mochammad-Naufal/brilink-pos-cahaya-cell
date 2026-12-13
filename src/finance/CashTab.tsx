import { useState } from 'react';
import { cashApi } from '../cash/cashApi.ts';
import { settingsApi, type AccountItem } from '../settings/settingsApi.ts';
import { Card, ErrorNote, rupiah, useLoad } from '../settings/ui.tsx';
import { SafePanel } from './SafePanel.tsx';

const GROUPS: Array<{ title: string; match: (a: AccountItem) => boolean }> = [
  { title: 'Kas', match: (a) => a.category === 'MAIN_CASH' || a.category === 'SAFE' },
  { title: 'Rekening bank dan digital', match: (a) => a.category === 'BANK_ACCOUNT' || a.category === 'DIGITAL_ACCOUNT' },
  { title: 'Laci kasir', match: (a) => a.category === 'CASH_DRAWER' },
];

/** Saldo semua kas dan rekening, ditambah komisi BRI yang belum cair. Hanya membaca; mutasi dicatat lewat tab lain. */
export function CashTab() {
  const [stamp, setStamp] = useState(0);
  const accounts = useLoad(settingsApi.accounts, stamp);
  const commission = useLoad(settingsApi.commission);
  const overview = useLoad(cashApi.overview, stamp);
  const transfers = useLoad(cashApi.transfers, stamp);
  const list = (accounts.data ?? []).filter((a) => a.isActive);
  const sum = (items: AccountItem[]) => items.reduce((n, a) => n + a.currentBalance, 0);
  const cash = sum(list.filter((a) => a.category === 'MAIN_CASH' || a.category === 'SAFE' || a.category === 'CASH_DRAWER'));
  const digital = sum(list.filter((a) => a.category === 'BANK_ACCOUNT' || a.category === 'DIGITAL_ACCOUNT'));
  const pending = commission.data?.pending ?? 0;

  return (
    <div className="space-y-4 fx-fade">
      <ErrorNote text={accounts.error ?? commission.error ?? overview.error ?? transfers.error} />
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        {[
          { label: 'Total uang tunai', value: cash, hint: 'Brankas, Kas Induk, dan semua laci' },
          { label: 'Total saldo rekening', value: digital, hint: 'Bank dan dompet digital' },
          { label: 'Komisi BRI menunggu cair', value: pending, hint: 'Belum masuk rekening', accent: true },
        ].map((t) => (
          <div key={t.label} className={`rounded-2xl border p-4 ${t.accent ? 'border-[#FF6600]/40 bg-orange-50' : 'border-slate-200 bg-white'}`}>
            <p className="text-[11px] font-semibold text-slate-500">{t.label}</p>
            <p className="mt-1 text-xl font-extrabold tabular-nums text-[#001E36]">{rupiah(t.value)}</p>
            <p className="mt-0.5 text-[11px] text-slate-400">{t.hint}</p>
          </div>
        ))}
      </div>
      {overview.data && <SafePanel ov={overview.data} transfers={transfers.data ?? []} onChanged={() => setStamp((n) => n + 1)} />}
      {GROUPS.map((g) => {
        const items = list.filter(g.match);
        if (items.length === 0) return null;
        return (
          <Card key={g.title} className="!p-0 overflow-hidden">
            <h3 className="border-b border-slate-100 px-4 py-3 text-sm font-extrabold text-[#001E36]">{g.title}</h3>
            <ul className="divide-y divide-slate-100">
              {items.map((a) => (
                <li key={a.id} className="flex items-center justify-between gap-3 px-4 py-3 text-sm">
                  <div className="min-w-0">
                    <p className="truncate font-semibold text-slate-800">{a.name}</p>
                    {(a.cashierName || a.institutionName) && <p className="truncate text-xs text-slate-500">{a.cashierName ?? a.institutionName}</p>}
                  </div>
                  <p className={`shrink-0 font-bold tabular-nums ${a.currentBalance < 0 ? 'text-red-600' : 'text-[#001E36]'}`}>{rupiah(a.currentBalance)}</p>
                </li>
              ))}
            </ul>
          </Card>
        );
      })}
      <p className="text-xs text-slate-400">Menambah rekening atau mengubah saldo awal ada di Pengaturan → Rekening &amp; Kas.</p>
    </div>
  );
}
