import { useEffect, useState } from 'react';
import { correctionLines, cutText, monthLabel, salaryApi, stampText, type SalaryChange, type SalarySlip } from '../salary/salaryApi.ts';
import { btnPrimary } from '../schedule/fx.tsx';
import { Badge, btnGhost, Card, ErrorNote, rupiah, useLoad } from '../settings/ui.tsx';
import { BottomSheet } from './BottomSheet.tsx';

const unseenIds = (s: SalarySlip) => [...s.corrections.filter((c) => !c.seenAt).map((c) => c.id), ...(s.reversedAt && !s.reversalSeenAt ? [s.id] : [])];

function Slip({ s, shown }: { s: SalarySlip; shown: boolean }) {
  const money = (n: number) => (shown ? rupiah(n) : <span aria-label="disembunyikan">Rp ••••••</span>);
  const off = s.reversedAt ? 'line-through opacity-60' : '';
  const row = 'flex justify-between gap-3';
  return (
    <Card>
      <h3 className="flex flex-wrap items-center gap-2 text-sm font-extrabold text-[#001E36]">{monthLabel(s.period)}
        {s.reversedAt ? <Badge tone="slate">Dibatalkan</Badge> : s.corrections.length > 0 && <Badge tone="amber">Dikoreksi {s.corrections.length} kali</Badge>}</h3>
      <p className="text-xs text-slate-500">Dibayar {stampText(s.paidAt)}</p>
      <dl className="mt-3 space-y-1.5 text-sm tabular-nums">
        <div className={row}><dt className="text-slate-600">Gaji</dt><dd className={`font-semibold text-slate-800 ${off}`}>{money(s.grossAmount)}</dd></div>
        {shown && s.cuts.map((c, i) => <div key={i} className={row}><dt className="text-slate-600">{cutText(c)}</dt><dd className={`font-semibold text-rose-700 ${off}`}>-{rupiah(c.amount)}</dd></div>)}
        {shown && s.overpayDeduction > 0 && <div className={row}><dt className="text-slate-600">Kelebihan gaji sebelumnya</dt><dd className={`font-semibold text-rose-700 ${off}`}>-{rupiah(s.overpayDeduction)}</dd></div>}
        <div className={`${row} border-t border-slate-200 pt-2`}><dt className="font-extrabold text-[#001E36]">{s.corrections.length > 0 ? 'Seharusnya diterima' : 'Diterima'}</dt><dd className={`font-extrabold text-[#001E36] ${off}`}>{money(s.netAmount)}</dd></div>
      </dl>
      {shown && s.note && <p className="mt-2 break-words text-xs text-slate-600">Catatan Owner: {s.note}</p>}
      {shown && (s.corrections.length > 0 || s.reversedAt) && (
        <div className="mt-3 space-y-3 border-t border-slate-200 pt-3 text-xs text-slate-600">
          {s.corrections.length > 0 && <p className="tabular-nums">Angka awal: gaji {rupiah(s.original.grossAmount)}, diterima {rupiah(s.original.netAmount)}.</p>}
          {s.corrections.map((c) => (
            <div key={c.id} className="space-y-0.5 break-words">
              <p className="font-bold text-[#001E36]">Dikoreksi {stampText(c.at)}</p>
              {correctionLines(c).map((t) => <p key={t} className="tabular-nums text-slate-700">{t}</p>)}
              <p>Alasan: {c.reason}</p>
            </div>
          ))}
          {s.reversedAt && <div className="space-y-0.5 break-words"><p className="font-bold text-[#001E36]">Dibatalkan {stampText(s.reversedAt)}</p><p>Alasan: {s.reversalReason}</p></div>}
        </div>
      )}
    </Card>
  );
}

/** Slip gaji milik kasir yang login. Nominal tertutup sampai ditekan; saat itulah perubahan dicatat sudah dilihat. */
export function SalarySheet({ onClose, onSeen }: { onClose: () => void; onSeen: () => void }) {
  const { data, error } = useLoad(salaryApi.mine);
  const [shown, setShown] = useState(false);
  const fresh = data?.slips.flatMap(unseenIds) ?? [];
  function toggle() {
    setShown((v) => !v);
    if (!shown && fresh.length > 0) salaryApi.markSeen(fresh).then(onSeen).catch(() => { /* dicoba lagi saat slip dibuka berikutnya */ });
  }
  return (
    <BottomSheet title="Gaji saya" onClose={onClose}>
      <div className="space-y-3">
        <ErrorNote text={error} />
        {!data && !error && <p className="text-sm text-slate-500">Memuat…</p>}
        {data?.slips.length === 0 && <Card><p className="text-sm text-slate-600">Belum ada slip. Slip muncul di sini setelah Owner mencatat gaji Anda dibayar.</p></Card>}
        {data && data.slips.length > 0 && (
          <>
            <button className={btnGhost} aria-pressed={shown} onClick={toggle}>{shown ? 'Sembunyikan nominal' : fresh.length > 0 ? 'Tampilkan nominal dan perubahannya' : 'Tampilkan nominal'}</button>
            {data.slips.map((s) => <Slip key={s.id} s={s} shown={shown} />)}
          </>
        )}
      </div>
    </BottomSheet>
  );
}

/** Pemberitahuan di halaman Transaksi bahwa slip gaji berubah. Sengaja tanpa nominal, karena layarnya bisa terlihat pelanggan. */
export function SalaryNotice({ refreshKey, onOpen }: { refreshKey: number; onOpen: () => void }) {
  const [changes, setChanges] = useState<SalaryChange[]>([]);
  useEffect(() => {
    const load = () => { salaryApi.changes().then((d) => setChanges(d.changes)).catch(() => { /* pemberitahuan opsional */ }); };
    load();
    const t = setInterval(load, 60_000);
    return () => clearInterval(t);
  }, [refreshKey]);
  if (changes.length === 0) return null;
  const [first] = changes;
  const text = changes.length === 1 ? `Slip gaji ${monthLabel(first.period)} ${first.kind === 'CORRECTED' ? 'dikoreksi' : 'dibatalkan'}.` : `Ada ${changes.length} perubahan pada slip gaji Anda.`;
  return (
    <section aria-label="Perubahan slip gaji" className="fx-slide mx-auto flex max-w-3xl flex-col gap-3 rounded-2xl border border-amber-300 bg-amber-50 p-4 sm:flex-row sm:items-center sm:justify-between lg:max-w-none">
      <p className="text-sm text-[#001E36]"><b>{text}</b> Lihat apa yang berubah dan alasannya.</p>
      <button className={`${btnPrimary} shrink-0 py-2.5`} onClick={onOpen}>Lihat perubahan</button>
    </section>
  );
}
