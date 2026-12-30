import { useEffect, useState, type FormEvent } from 'react';
import { BottomSheet } from '../cashier/BottomSheet.tsx';
import { cashApi, dateTime, type CountPreview, type ReconDetail, type ReconSummary } from '../cash/cashApi.ts';
import { useBackLayer } from '../nav/history.ts';
import { CountForm } from '../cash/CountForm.tsx';
import { Badge, btnGhost, btnPrimary, Card, ErrorNote, errorText, Field, inputCls, rupiah, useLoad } from '../settings/ui.tsx';
import { ReconcileDetail, STATUS, varianceCls, varianceText } from './ReconcileDetail.tsx';

const SOURCE = { OWNER: 'Owner', CASHIER_PERMIT: 'Kasir berizin' } as const;
const PERMIT_LABEL = { ACTIVE: ['green', 'Aktif'], USED: ['slate', 'Sudah dipakai'], REVOKED: ['slate', 'Dicabut'], EXPIRED: ['amber', 'Kedaluwarsa'] } as const;

function PermitForm({ cashiers, onDone }: { cashiers: { id: string; name: string; shiftOpen: boolean; hasActivePermit: boolean }[]; onDone: () => void }) {
  const eligible = cashiers.filter((c) => !c.hasActivePermit);
  const [cashierUserId, setCashier] = useState('');
  const [note, setNote] = useState('');
  const [hours, setHours] = useState('24');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!cashierUserId || busy) return;
    setBusy(true); setError(null);
    try { await cashApi.grantPermit({ cashierUserId, validHours: Number(hours), ...(note.trim() ? { note: note.trim() } : {}) }); onDone(); } catch (e2) { setError(errorText(e2)); } finally { setBusy(false); }
  }
  return (
    <form onSubmit={submit} className="space-y-4">
      <p className="text-sm text-slate-600">Izin berlaku untuk satu kali pencocokan oleh kasir yang dipilih. Kasir tidak melihat saldo menurut sistem saat menghitung.</p>
      <Field label="Kasir">
        <select className={inputCls} value={cashierUserId} onChange={(e) => setCashier(e.target.value)}>
          <option value="">Pilih kasir…</option>
          {eligible.map((c) => <option key={c.id} value={c.id}>{c.name}{c.shiftOpen ? ' · sedang shift' : ''}</option>)}
        </select>
      </Field>
      {eligible.length === 0 && <p className="text-sm text-slate-500">Semua kasir aktif sudah punya izin yang berlaku.</p>}
      <Field label="Berlaku (jam)">
        <select className={inputCls} value={hours} onChange={(e) => setHours(e.target.value)}>
          {['6', '12', '24', '48'].map((h) => <option key={h} value={h}>{h} jam</option>)}
        </select>
      </Field>
      <Field label="Catatan (opsional)"><input className={inputCls} maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Mis. Owner sedang di luar kota" /></Field>
      <ErrorNote text={error} />
      <button className={`${btnPrimary} w-full py-3`} disabled={!cashierUserId || busy}>{busy ? 'Memberi izin…' : 'Beri izin'}</button>
    </form>
  );
}

function OwnerCount({ onDone }: { onDone: (d: ReconDetail) => void }) {
  const [key] = useState(() => crypto.randomUUID());
  const [preview, setPreview] = useState<CountPreview | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { cashApi.preview().then(setPreview).catch((e) => setError(errorText(e))); }, []);
  if (error) return <ErrorNote text={error} />;
  if (!preview) return <p className="text-sm text-slate-500">Memuat…</p>;
  return (
    <CountForm lines={preview.lines} bookOnlyCount={preview.bookOnlyCount} submitLabel="Kirim hasil hitung"
      onSubmit={async (counts, note) => { onDone(await cashApi.submit({ idempotencyKey: key, counts, ...(note ? { note } : {}) })); }} />
  );
}

function Row({ r, onOpen }: { r: ReconSummary; onOpen: () => void }) {
  const st = STATUS[r.status];
  return (
    <li>
      <button onClick={onOpen} className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left hover:bg-slate-50">
        <span className="min-w-0">
          <span className="block truncate text-sm font-semibold text-slate-800">{dateTime(r.countedAt)} · {r.performedBy}</span>
          <span className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-slate-500">{SOURCE[r.source]} <Badge tone={st.tone}>{st.label}</Badge></span>
        </span>
        <span className={`shrink-0 text-sm font-bold ${varianceCls(r.totalVariance)}`}>{r.totalVariance === 0 ? 'Cocok' : varianceText(r.totalVariance).replace(/^(Kurang|Lebih) /, (m) => (m.startsWith('K') ? '−' : '+'))}</span>
      </button>
    </li>
  );
}

/** Pencocokan saldo global: Owner menghitung sendiri atau memberi izin kasir, lalu meninjau selisihnya. */
export function ReconcileTab({ onPendingChange }: { onPendingChange?: () => void }) {
  const [stamp, setStamp] = useState(0);
  const ov = useLoad(cashApi.overview, stamp);
  const list = useLoad(cashApi.reconciliations, stamp);
  const [sheet, setSheet] = useState<'count' | 'permit' | null>(null);
  const [open, setOpen] = useState<ReconDetail | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const refresh = () => { setStamp((n) => n + 1); onPendingChange?.(); };
  const closeDetail = () => { setOpen(null); refresh(); };
  useBackLayer(open !== null, closeDetail); // tombol kembali HP kembali ke daftar pencocokan, bukan keluar dari Keuangan

  async function openDetail(id: string) {
    setError(null);
    try { setOpen(await cashApi.reconciliation(id)); } catch (e) { setError(errorText(e)); }
  }
  async function revoke(id: string) {
    setBusyId(id); setError(null);
    try { await cashApi.revokePermit(id); refresh(); } catch (e) { setError(errorText(e)); } finally { setBusyId(null); }
  }

  if (open) {
    return <ReconcileDetail detail={open} onBack={closeDetail} onChanged={(d) => { setOpen(d); refresh(); }} />;
  }
  const o = ov.data;
  const pending = (list.data ?? []).filter((r) => r.status === 'PENDING_REVIEW');
  const history = (list.data ?? []).filter((r) => r.status !== 'PENDING_REVIEW');
  const activePermits = (o?.permits ?? []).filter((p) => p.status === 'ACTIVE');
  const pastPermits = (o?.permits ?? []).filter((p) => p.status !== 'ACTIVE').slice(0, 4);
  const drawerTotal = (o?.drawers ?? []).reduce((n, d) => n + d.balance, 0);

  return (
    <div className="mx-auto w-full max-w-4xl space-y-4 fx-fade">
      <ErrorNote text={ov.error ?? list.error ?? error} />

      <Card className="space-y-4">
        <div>
          <h2 className="text-base font-extrabold text-[#001E36]">Pencocokan saldo global</h2>
          <p className="mt-0.5 text-sm text-slate-500">Cocokkan uang tunai dan saldo rekening dengan catatan sistem. Brankas ikut terhitung otomatis dan tidak perlu dihitung.</p>
        </div>
        {o && (
          <div className="grid grid-cols-2 gap-2 text-center sm:grid-cols-4">
            {[
              { label: 'Kas Induk', value: o.mainCash ? rupiah(o.mainCash.balance) : '—', note: 'dihitung' },
              { label: `Laci kasir (${o.drawers.length})`, value: rupiah(drawerTotal), note: 'dihitung' },
              { label: `Rekening (${o.bankAccounts.count})`, value: rupiah(o.bankAccounts.total), note: 'dihitung' },
              { label: 'Brankas', value: o.safe ? rupiah(o.safe.balance) : 'Belum ada', note: 'otomatis dari catatan' },
            ].map((t) => (
              <div key={t.label} className="rounded-xl bg-slate-50 p-2.5">
                <p className="text-[11px] font-semibold text-slate-500">{t.label}</p>
                <p className="mt-0.5 text-[13px] font-extrabold tabular-nums text-[#001E36] sm:text-base">{t.value}</p>
                <p className="text-[10px] text-slate-400">{t.note}</p>
              </div>
            ))}
          </div>
        )}
        <div className="flex flex-col gap-2 sm:flex-row">
          <button className={`${btnPrimary} py-3 sm:flex-1`} onClick={() => setSheet('count')}>Cocokkan sekarang</button>
          <button className={`${btnGhost} py-3 text-sm sm:flex-1`} onClick={() => setSheet('permit')}>Beri izin kasir</button>
        </div>
      </Card>

      {pending.length > 0 && (
        <Card className="!border-amber-300 !bg-amber-50 !p-0 overflow-hidden">
          <h3 className="px-4 pt-3 text-sm font-extrabold text-amber-900">Perlu ditinjau ({pending.length})</h3>
          <ul className="mt-1 divide-y divide-amber-200">{pending.map((r) => <Row key={r.id} r={r} onOpen={() => void openDetail(r.id)} />)}</ul>
        </Card>
      )}

      <Card className="space-y-3">
        <h3 className="text-sm font-extrabold text-[#001E36]">Izin untuk kasir</h3>
        {activePermits.length === 0 && <p className="text-sm text-slate-500">Tidak ada izin yang aktif. Kasir hanya bisa mencocokkan saldo setelah Anda memberi izin.</p>}
        <ul className="divide-y divide-slate-100">
          {activePermits.map((p) => (
            <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-sm">
              <span className="min-w-0">
                <span className="block truncate font-semibold text-slate-800">{p.cashierName}</span>
                <span className="block text-xs text-slate-500">Berlaku sampai {dateTime(p.expiresAt)}{p.note ? ` · ${p.note}` : ''}</span>
              </span>
              <button className={btnGhost} disabled={busyId === p.id} onClick={() => void revoke(p.id)}>Cabut izin</button>
            </li>
          ))}
        </ul>
        {pastPermits.length > 0 && (
          <ul className="space-y-1 border-t border-slate-100 pt-2">
            {pastPermits.map((p) => {
              const [tone, label] = PERMIT_LABEL[p.status];
              return <li key={p.id} className="flex items-center justify-between gap-2 text-xs text-slate-500"><span className="truncate">{p.cashierName} · {dateTime(p.createdAt)}</span><Badge tone={tone}>{label}</Badge></li>;
            })}
          </ul>
        )}
      </Card>

      <Card className="!p-0 overflow-hidden">
        <h3 className="border-b border-slate-100 px-4 py-3 text-sm font-extrabold text-[#001E36]">Riwayat pencocokan</h3>
        {list.data && history.length === 0 && <p className="px-4 py-4 text-sm text-slate-500">Belum ada pencocokan yang selesai.</p>}
        <ul className="divide-y divide-slate-100">{history.map((r) => <Row key={r.id} r={r} onOpen={() => void openDetail(r.id)} />)}</ul>
      </Card>

      {sheet === 'count' && (
        <BottomSheet title="Cocokkan saldo" onClose={() => setSheet(null)}>
          <OwnerCount onDone={(d) => { setSheet(null); setOpen(d); refresh(); }} />
        </BottomSheet>
      )}
      {sheet === 'permit' && o && (
        <BottomSheet title="Beri izin kasir" onClose={() => setSheet(null)}>
          <PermitForm cashiers={o.cashiers} onDone={() => { setSheet(null); refresh(); }} />
        </BottomSheet>
      )}
    </div>
  );
}
