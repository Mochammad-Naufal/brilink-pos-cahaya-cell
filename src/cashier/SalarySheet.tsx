import { useState } from 'react';
import { cutText, monthLabel, salaryApi, type SalarySlip } from '../salary/salaryApi.ts';
import { btnGhost, Card, ErrorNote, rupiah, useLoad } from '../settings/ui.tsx';
import { BottomSheet } from './BottomSheet.tsx';

const paidOn = (iso: string) => new Date(iso).toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Jakarta' });

function Slip({ s, shown }: { s: SalarySlip; shown: boolean }) {
  const money = (n: number) => (shown ? rupiah(n) : <span aria-label="disembunyikan">Rp ••••••</span>);
  return (
    <Card>
      <h3 className="text-sm font-extrabold text-[#001E36]">{monthLabel(s.period)}</h3>
      <p className="text-xs text-slate-500">Dibayar {paidOn(s.paidAt)}</p>
      <dl className="mt-3 space-y-1.5 text-sm tabular-nums">
        <div className="flex justify-between gap-3"><dt className="text-slate-600">Gaji</dt><dd className="font-semibold text-slate-800">{money(s.grossAmount)}</dd></div>
        {shown && s.cuts.map((c, i) => <div key={i} className="flex justify-between gap-3"><dt className="text-slate-600">{cutText(c)}</dt><dd className="font-semibold text-rose-700">-{rupiah(c.amount)}</dd></div>)}
        <div className="flex justify-between gap-3 border-t border-slate-200 pt-2"><dt className="font-extrabold text-[#001E36]">Diterima</dt><dd className="font-extrabold text-[#001E36]">{money(s.netAmount)}</dd></div>
      </dl>
      {shown && s.note && <p className="mt-2 break-words text-xs text-slate-600">Catatan Owner: {s.note}</p>}
    </Card>
  );
}

/** Slip gaji milik kasir yang login. Nominal tertutup sampai kasir menekan "Tampilkan nominal". */
export function SalarySheet({ onClose }: { onClose: () => void }) {
  const { data, error } = useLoad(salaryApi.mine);
  const [shown, setShown] = useState(false);
  return (
    <BottomSheet title="Gaji saya" onClose={onClose}>
      <div className="space-y-3">
        <ErrorNote text={error} />
        {!data && !error && <p className="text-sm text-slate-500">Memuat…</p>}
        {data?.slips.length === 0 && <Card><p className="text-sm text-slate-600">Belum ada slip. Slip muncul di sini setelah Owner mencatat gaji Anda dibayar.</p></Card>}
        {data && data.slips.length > 0 && (
          <>
            <button className={btnGhost} aria-pressed={shown} onClick={() => setShown((v) => !v)}>{shown ? 'Sembunyikan nominal' : 'Tampilkan nominal'}</button>
            {data.slips.map((s) => <Slip key={s.id} s={s} shown={shown} />)}
          </>
        )}
      </div>
    </BottomSheet>
  );
}
