import { useEffect, useState } from 'react';
import { debtsApi, phaseText, settledLabel, settlementText, type Debt, type MyDebts } from '../debts/debtsApi.ts';
import { btnGhost, btnPrimary, Card, ErrorNote, errorText, inputCls, rupiah } from '../settings/ui.tsx';

const when = (iso: string) => new Date(iso).toLocaleString('id-ID', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: 'Asia/Jakarta' });
const SOURCE = { SHIFT: 'tutup shift', SHIFT_OPENING: 'buka shift', RECONCILIATION: 'pencocokan saldo' } as const;
const STATUS: Record<MyDebts['variances'][number]['status'], string> = {
  PENDING: 'Menunggu keputusan Owner', CONFIRMED_CASHIER: 'Dicatat sebagai selisih Anda, tanpa tanggungan', NOT_CASHIER_FAULT: 'Bukan kesalahan Anda',
  RESOLVED_LEGACY: 'Sudah diselesaikan', APPROVED: 'Sudah diselesaikan', DISMISSED: 'Tidak dicatat',
};

function Respond({ d, onDone }: { d: Debt; onDone: (m: MyDebts) => void }) {
  const [objecting, setObjecting] = useState(false);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function send(r: 'ACKNOWLEDGED' | 'OBJECTED') {
    setBusy(true); setError(null);
    try { onDone(await debtsApi.respond(d.id, r, r === 'OBJECTED' ? note.trim() : undefined)); } catch (e) { setError(errorText(e)); setBusy(false); }
  }
  return (
    <div className="mt-3 space-y-2">
      {objecting ? (
        <>
          <textarea className={inputCls} rows={2} maxLength={300} value={note} autoFocus onChange={(e) => setNote(e.target.value)} aria-label="Alasan keberatan" placeholder="Jelaskan kenapa Anda keberatan" />
          <div className="flex gap-2">
            <button className={btnPrimary} disabled={busy || !note.trim()} onClick={() => void send('OBJECTED')}>Kirim keberatan</button>
            <button className={btnGhost} disabled={busy} onClick={() => setObjecting(false)}>Batal</button>
          </div>
        </>
      ) : (
        <div className="flex flex-wrap gap-2">
          <button className={btnPrimary} disabled={busy} onClick={() => void send('ACKNOWLEDGED')}>Saya mengerti</button>
          <button className={btnGhost} disabled={busy} onClick={() => setObjecting(true)}>Saya keberatan</button>
        </div>
      )}
      <ErrorNote text={error} />
    </div>
  );
}

/** "Selisih saya" di tab Riwayat kasir: tanggungan, penyelesaiannya, dan selisih lain. Tidak tampil bila belum pernah ada selisih. */
export function MyVariances({ refreshKey, onResponded }: { refreshKey: number; onResponded: () => void }) {
  const [data, setData] = useState<MyDebts | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [all, setAll] = useState(false);
  useEffect(() => { debtsApi.mine().then((d) => { setData(d); setError(null); }).catch((e) => setError(errorText(e))); }, [refreshKey]);
  if (error && !data) return <ErrorNote text={`Data selisih belum bisa dimuat. ${error}`} />;
  if (!data || (data.debts.length === 0 && data.variances.length === 0)) return null;
  const open = data.debts.filter((d) => d.remaining > 0);
  const rest = data.debts.length - open.length + data.variances.length;
  const debt = (d: Debt) => {
    const waived = d.settlements.filter((s) => s.method === 'WAIVED' && !s.reversedAt).reduce((a, s) => a + s.amount, 0);
    return (
      <li key={d.id} className="py-3">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-sm font-bold text-[#001E36]">Kurang {rupiah(d.amount)} saat {phaseText(d.phase)}</p>
            <p className="text-xs text-slate-500">{when(d.occurredAt)}</p>
          </div>
          <p className={`shrink-0 text-right text-sm font-extrabold tabular-nums ${d.remaining > 0 ? 'text-rose-700' : 'text-emerald-700'}`}>{d.remaining > 0 ? `Sisa ${rupiah(d.remaining)}` : settledLabel(d.amount, waived)}</p>
        </div>
        {d.decisionNote && <p className="mt-1 break-words text-xs text-slate-600">Catatan Owner: {d.decisionNote}</p>}
        {d.settlements.filter((s) => s.reversedAt).map((s) => <p key={s.id} className="mt-1 break-words text-xs tabular-nums text-slate-500"><span className="line-through">{settlementText(s)}: {rupiah(s.amount)}</span> Dibatalkan: {s.reversalReason}</p>)}
        {d.settlements.filter((s) => !s.reversedAt).map((s) => <p key={s.id} className="mt-1 text-xs tabular-nums text-slate-600">{settlementText(s)}: {rupiah(s.amount)}, {when(s.at)}</p>)}
        {d.salaryPlan > 0 && <p className="mt-1 text-xs font-semibold text-[#001E36]">{rupiah(d.salaryPlan)} akan dipotong dari gaji berikutnya.</p>}
        {d.response === 'ACKNOWLEDGED' && <p className="mt-1 text-xs text-slate-500">Anda sudah mengerti.</p>}
        {d.response === 'OBJECTED' && <p className="mt-1 break-words text-xs font-semibold text-amber-800">Keberatan Anda: {d.responseNote}</p>}
        {!d.response && d.remaining > 0 && <Respond d={d} onDone={(m) => { setData(m); onResponded(); }} />}
      </li>
    );
  };
  return (
    <Card>
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="text-base font-extrabold text-[#001E36]">Selisih saya</h2>
        <p className="text-xs font-semibold text-slate-500">{data.totalRemaining > 0 ? `Tanggungan ${rupiah(data.totalRemaining)}` : 'Tidak ada tanggungan'}</p>
      </div>
      {open.length > 0 && <ul className="divide-y divide-slate-100">{open.map(debt)}</ul>}
      {rest > 0 && <button className={`${btnGhost} mt-2`} aria-expanded={all} onClick={() => setAll((v) => !v)}>{all ? 'Sembunyikan riwayat' : `Lihat ${rest} riwayat selisih lain`}</button>}
      {all && (
        <ul className="mt-1 divide-y divide-slate-100">
          {data.debts.filter((d) => d.remaining === 0).map(debt)}
          {data.variances.map((v, i) => (
            <li key={i} className="py-3">
              <p className="text-sm font-bold text-[#001E36]">{v.autoClosed ? 'Lupa menutup shift' : `${v.amount < 0 ? 'Kurang' : 'Lebih'} ${rupiah(Math.abs(v.amount))} saat ${SOURCE[v.source]}`}</p>
              <p className="text-xs text-slate-500">{when(v.occurredAt)}. {STATUS[v.status]}.</p>
              {v.note && <p className="mt-1 break-words text-xs text-slate-600">Catatan Owner: {v.note}</p>}
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

/** Pemberitahuan di layar Transaksi selama ada keputusan Owner yang belum ditanggapi kasir. */
export function DebtNotice({ refreshKey, onOpen }: { refreshKey: number; onOpen: () => void }) {
  const [n, setN] = useState(0);
  useEffect(() => {
    const load = () => { debtsApi.mine().then((d) => setN(d.needsResponse)).catch(() => { /* pemberitahuan opsional */ }); };
    load();
    const t = setInterval(load, 60_000);
    return () => clearInterval(t);
  }, [refreshKey]);
  if (n === 0) return null;
  return (
    <section aria-label="Keputusan selisih" className="fx-slide mx-auto flex max-w-3xl flex-col gap-3 rounded-2xl border border-amber-300 bg-amber-50 p-4 sm:flex-row sm:items-center sm:justify-between lg:max-w-none">
      <p className="text-sm text-[#001E36]"><b>Owner sudah memutuskan {n === 1 ? 'selisih Anda' : `${n} selisih Anda`}.</b> Lihat rinciannya dan beri tanggapan.</p>
      <button className={`${btnPrimary} shrink-0 py-2.5`} onClick={onOpen}>Lihat keputusan</button>
    </section>
  );
}
