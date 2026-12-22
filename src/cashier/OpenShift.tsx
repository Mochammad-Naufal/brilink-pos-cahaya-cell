import { useEffect, useState } from 'react';
import { ApiError } from '../auth/api.ts';
import { Badge, Card, ErrorNote, Field, MoneyInput, btnPrimary, errorText, inputCls, rupiah, useLoad } from '../settings/ui.tsx';
import { cashierApi, type OpeningLine } from './cashierApi.ts';

const hm = (iso: string) => new Date(iso).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Jakarta' });
const signed = (v: number) => (v < 0 ? `-${rupiah(Math.abs(v))}` : rupiah(v));

/** Satu kas atau rekening yang dihitung kasir. Kolom catatan membuka hanya bila hitungannya beda dari sistem. */
function CountRow({ line, drawer, value, note, onValue, onNote }: {
  line: OpeningLine; drawer: boolean; value: string; note: string; onValue: (v: string) => void; onNote: (v: string) => void;
}) {
  const diff = value === '' ? null : Number(value) - line.expectedBalance;
  const off = diff !== null && diff !== 0;
  return (
    <div className="rounded-xl border border-slate-200 p-3">
      <div className="flex items-start justify-between gap-3">
        <p className="min-w-0 break-words text-sm font-bold text-[#001E36]">{drawer ? 'Laci saya' : line.name}</p>
        <p className="shrink-0 text-right text-[11px] text-slate-500">Menurut sistem<br /><b className="text-sm tabular-nums text-slate-700">{signed(line.expectedBalance)}</b></p>
      </div>
      <div className="mt-2">
        <Field label={drawer ? 'Uang yang Anda hitung di laci' : 'Saldo di aplikasi bank'}>
          <MoneyInput value={value} onChange={onValue} placeholder="Ketik hasil hitungan" />
        </Field>
      </div>
      {diff === 0 && <p className="mt-2"><Badge tone="green">Cocok</Badge></p>}
      <div className={`grid transition-[grid-template-rows] duration-200 ease-out motion-reduce:transition-none ${off ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]'}`}>
        <div className="overflow-hidden">
          {off && (
            <div className="space-y-2 pt-2">
              <p role="status" className="text-sm font-semibold text-amber-700">{diff > 0 ? 'Lebih' : 'Kurang'} {rupiah(Math.abs(diff))}. Hitung sekali lagi.</p>
              <Field label="Catatan (wajib bila tetap beda)">
                <input className={inputCls} maxLength={300} value={note} onChange={(e) => onNote(e.target.value)} />
              </Field>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

/** Hitungan awal: dimuat hanya bila kasir memang boleh membuka shift sekarang. */
function OpeningCount({ onOpened }: { onOpened: () => Promise<void> }) {
  const { data, error: loadError, reload } = useLoad(() => cashierApi.openingPreview());
  const [actual, setActual] = useState<Record<string, string>>({});
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (loadError && !data) return <div className="space-y-2"><ErrorNote text={loadError} /><button className={btnPrimary} onClick={() => void reload()}>Coba lagi</button></div>;
  if (!data) return <p className="text-sm text-slate-500">Memuat daftar hitungan…</p>;

  const val = (id: string) => actual[id] ?? '';
  const noteOf = (id: string) => (notes[id] ?? '').trim();
  const differs = (l: OpeningLine) => val(l.accountId) !== '' && Number(val(l.accountId)) !== l.expectedBalance;
  const left = data.accounts.filter((l) => val(l.accountId) === '').length;
  const needNote = data.accounts.some((l) => differs(l) && !noteOf(l.accountId));
  const hasDiff = data.accounts.some(differs);
  const [drawer, ...rest] = data.accounts;

  async function submit() {
    setBusy(true); setError(null);
    try {
      await cashierApi.openShift(data!.accounts.map((l) => ({
        accountId: l.accountId, actualBalance: Number(val(l.accountId)), ...(differs(l) ? { note: noteOf(l.accountId) } : {}),
      })));
      await onOpened();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : errorText(e));
      void reload(); // saldo atau daftar mungkin berubah; isian kasir tetap dipertahankan
    } finally { setBusy(false); }
  }

  const row = (l: OpeningLine, isDrawer = false) => (
    <CountRow
      key={l.accountId} line={l} drawer={isDrawer} value={val(l.accountId)} note={notes[l.accountId] ?? ''}
      onValue={(v) => setActual((p) => ({ ...p, [l.accountId]: v }))} onNote={(v) => setNotes((p) => ({ ...p, [l.accountId]: v }))}
    />
  );
  return (
    <div className="space-y-3">
      <p className="text-sm text-slate-600">
        {rest.length > 0 ? 'Hitung uang di laci dan cek saldo tiap rekening, lalu ketik hasilnya.' : 'Hitung uang di laci, lalu ketik hasilnya.'}
      </p>
      {row(drawer, true)}
      {data.othersActive && <p className="text-xs text-slate-500">Kasir lain sedang bertugas, jadi rekening tidak perlu dihitung.</p>}
      {rest.length > 0 && <div className="grid items-start gap-3 sm:grid-cols-2">{rest.map((l) => row(l))}</div>}
      {hasDiff && <p className="rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900">Saldo akan mengikuti hitungan Anda, dan Owner akan meninjau selisihnya. Ini belum dicatat sebagai kesalahan siapa pun.</p>}
      <ErrorNote text={error} />
      <button className={`${btnPrimary} w-full py-3`} disabled={busy || left > 0 || needNote} onClick={() => void submit()}>
        {busy ? 'Memproses…' : left > 0 ? `Isi ${left} hitungan lagi` : needNote ? 'Isi catatan selisih' : 'Absen & Buka Shift'}
      </button>
    </div>
  );
}

/** Absen + buka shift: hanya aktif pada jadwal kasir (mulai 30 menit sebelum jam mulai). Kasir menghitung sendiri uang awalnya. */
export function OpenShift({ recentAutoClose, onOpened }: { recentAutoClose: boolean; onOpened: () => Promise<void> }) {
  const sched = useLoad(() => cashierApi.schedule());
  // Muat ulang tiap 30 detik agar isian terbuka sendiri saat jendela absen dimulai.
  useEffect(() => {
    const t = setInterval(() => void sched.reload(), 30_000);
    return () => clearInterval(t);
  }, [sched.reload]);
  const s = sched.data;
  return (
    <>
      {recentAutoClose && (
        <p role="status" className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          Shift Anda sebelumnya <b>ditutup otomatis oleh sistem</b> karena tidak ditutup setelah jadwalnya berakhir. Uang laci belum dihitung saat itu, jadi hitung dengan teliti sekarang.
        </p>
      )}
      <Card className="space-y-3">
        <h1 className="text-base font-extrabold text-[#001E36]">Absen &amp; Buka Shift</h1>
        <ErrorNote text={sched.error} />
        {!s && !sched.error && <p className="text-sm text-slate-500">Memuat jadwal…</p>}
        {s?.canOpen && s.assignment && (
          <>
            <p className="text-sm text-slate-600">
              Jadwal Anda sekarang: <b>{s.assignment.name}</b>, {hm(s.assignment.startAt)}–{hm(s.assignment.endAt)} WIB.
              {s.assignment.lateMinutes > 0 && <span className="text-amber-700"> Anda terlambat {s.assignment.lateMinutes} menit; keterlambatan dicatat.</span>}
            </p>
            <OpeningCount onOpened={onOpened} />
          </>
        )}
        {s && !s.canOpen && (
          <>
            <p role="status" className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-700">{s.reason?.message}</p>
            <button className={`${btnPrimary} w-full py-3`} disabled>Belum bisa absen</button>
          </>
        )}
      </Card>
    </>
  );
}
