import { useState } from 'react';
import { useAuth } from '../auth/AuthContext.tsx';
import { ApiError } from '../auth/api.ts';
import { Badge, Card, ErrorNote, btnGhost, btnPrimary, errorText, rupiah, useLoad } from '../settings/ui.tsx';
import { CloseShift } from './CloseShift.tsx';
import { TransactionForm } from './TransactionForm.tsx';
import { cashierApi } from './cashierApi.ts';

type Tab = 'catat' | 'riwayat' | 'tutup';
const TABS: { id: Tab; label: string }[] = [{ id: 'catat', label: 'Catat' }, { id: 'riwayat', label: 'Transaksi Saya' }, { id: 'tutup', label: 'Tutup Shift' }];
const fmtTime = (iso: string) => new Date(iso).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Jakarta' });

function History({ refreshKey }: { refreshKey: number }) {
  const { data, error } = useLoad(() => cashierApi.mine(), refreshKey);
  if (error) return <ErrorNote text={error} />;
  if (!data) return <p className="text-sm text-slate-500">Memuat…</p>;
  if (data.length === 0) return <Card><p className="text-sm text-slate-500">Belum ada transaksi.</p></Card>;
  return (
    <Card className="!p-0 divide-y divide-slate-100">
      {data.map((t) => (
        <div key={t.id} className="flex items-start justify-between gap-3 px-4 py-3 text-sm">
          <div>
            <p className="font-semibold text-[#001E36]">{t.serviceName} · {rupiah(t.principalAmount)}</p>
            <p className="text-xs text-slate-500">{t.principalAccountName}{t.customerName ? ` · ${t.customerName}` : ''}</p>
            <p className="text-[11px] text-slate-400">{t.code} · {fmtTime(t.occurredAt)}</p>
          </div>
          <div className="text-right text-xs text-slate-500">fee<br /><b className="text-sm text-slate-700">{rupiah(t.actualFee)}</b>{t.isSpecialFee && <div><Badge tone="amber">khusus</Badge></div>}</div>
        </div>
      ))}
    </Card>
  );
}

export function CashierApp() {
  const { user, signOut } = useAuth();
  const state = useLoad(() => cashierApi.shift());
  const [tab, setTab] = useState<Tab>('catat');
  const [opening, setOpening] = useState(false);
  const [openError, setOpenError] = useState<string | null>(null);
  const [stamp, setStamp] = useState(0);
  const opts = useLoad(() => cashierApi.options(), stamp);
  const s = state.data;

  async function openShift() {
    setOpening(true);
    setOpenError(null);
    try {
      await cashierApi.openShift();
      await state.reload();
    } catch (e) {
      setOpenError(e instanceof ApiError ? e.message : errorText(e));
    } finally {
      setOpening(false);
    }
  }
  const refresh = () => { setStamp((n) => n + 1); void state.reload(); };

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="sticky top-0 z-10 flex items-center justify-between border-b border-slate-200 bg-white px-4 py-3">
        <div><p className="text-sm font-extrabold text-[#001E36]">Cahaya Cell</p><p className="text-xs text-slate-500">{user?.fullName}</p></div>
        <button className={btnGhost} onClick={() => void signOut()}>Keluar</button>
      </header>
      <main className="mx-auto max-w-md space-y-3 p-4">
        <ErrorNote text={state.error} />
        {!s && !state.error && <p className="text-sm text-slate-500">Memuat…</p>}
        {s && !s.shift && (
          <Card className="space-y-3">
            <h1 className="text-base font-extrabold text-[#001E36]">Mulai shift</h1>
            <p className="text-sm text-slate-600">Kas awal dihitung dari saldo laci saat ini.</p>
            <p className="text-2xl font-extrabold text-[#001E36]">{rupiah(s.drawer.balance)}</p>
            <ErrorNote text={openError} />
            <button className={`${btnPrimary} w-full py-3`} disabled={opening} onClick={() => void openShift()}>{opening ? 'Membuka…' : 'Buka shift'}</button>
          </Card>
        )}
        {s?.shift && (
          <>
            <Card className="grid grid-cols-3 gap-2 text-center">
              <div><p className="text-[11px] text-slate-500">Laci</p><p className="text-sm font-bold text-[#001E36]">{rupiah(s.drawer.balance)}</p></div>
              <div><p className="text-[11px] text-slate-500">Transaksi</p><p className="text-sm font-bold text-[#001E36]">{s.summary?.transactionCount ?? 0}</p></div>
              <div><p className="text-[11px] text-slate-500">Total fee</p><p className="text-sm font-bold text-[#001E36]">{rupiah(s.summary?.totalFee ?? 0)}</p></div>
            </Card>
            <nav className="grid grid-cols-3 gap-1 rounded-xl bg-slate-200 p-1">
              {TABS.map((t) => (
                <button key={t.id} onClick={() => setTab(t.id)} className={`rounded-lg py-2 text-xs font-bold ${tab === t.id ? 'bg-white text-[#001E36] shadow-sm' : 'text-slate-600'}`}>{t.label}</button>
              ))}
            </nav>
            {tab === 'catat' && (opts.error ? <ErrorNote text={opts.error} /> : opts.data ? <TransactionForm options={opts.data} onSaved={refresh} /> : <p className="text-sm text-slate-500">Memuat…</p>)}
            {tab === 'riwayat' && <History refreshKey={stamp} />}
            {tab === 'tutup' && <CloseShift onClosed={() => { setTab('catat'); refresh(); }} />}
          </>
        )}
      </main>
    </div>
  );
}
