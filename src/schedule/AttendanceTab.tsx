import { useCallback, useEffect, useState } from 'react';
import { addDays, longDate, todayIso } from '../utils/dates.ts';
import { Badge, Card, ErrorNote, errorText, Field, inputCls } from '../settings/ui.tsx';
import { btnGhost, btnPrimary, Spinner } from './fx.tsx';
import { hm, scheduleApi, STATUS_CLS, STATUS_LABEL, KIND_LABEL, type Assignment, type AttendanceSummary, type DayOff } from './scheduleApi.ts';

export function AttendanceTab() {
  const [from, setFrom] = useState(addDays(todayIso(), -6));
  const [to, setTo] = useState(todayIso());
  const [data, setData] = useState<{ items: Assignment[]; dayOffs: DayOff[]; summary: AttendanceSummary[] } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async (f: string, t: string) => {
    setBusy(true); setError(null);
    try { setData(await scheduleApi.attendance(f, t)); } catch (e) { setError(errorText(e)); } finally { setBusy(false); }
  }, []);
  useEffect(() => { void load(addDays(todayIso(), -6), todayIso()); }, [load]);

  return (
    <div className="space-y-4">
      <Card>
        <div className="flex flex-wrap items-end gap-3">
          <Field label="Dari"><input className={inputCls} type="date" value={from} max={to} onChange={(e) => setFrom(e.target.value)} /></Field>
          <Field label="Sampai"><input className={inputCls} type="date" value={to} min={from} onChange={(e) => setTo(e.target.value)} /></Field>
          <button className={btnPrimary} disabled={busy} onClick={() => void load(from, to)}>{busy && <Spinner />}{busy ? 'Memuat…' : 'Tampilkan'}</button>
          <button className={btnGhost} onClick={() => { const f = addDays(todayIso(), -6); const t = todayIso(); setFrom(f); setTo(t); void load(f, t); }}>7 hari terakhir</button>
        </div>
        <p className="mt-2 text-[11px] text-slate-400">Maksimal 93 hari. Jadwal yang belum berakhir tidak dihitung sebagai tidak hadir. Hari libur tidak dihitung sebagai tidak hadir.</p>
        <ErrorNote text={error} />
      </Card>

      {data && (
        <>
          <Card className="!p-0 overflow-x-auto">
            <table className="w-full min-w-[560px] text-sm">
              <thead><tr className="text-left text-[11px] uppercase tracking-wider text-slate-400">
                <th className="px-4 py-3">Kasir</th><th className="px-2 py-3 text-right">Dijadwalkan</th><th className="px-2 py-3 text-right">Tepat waktu</th>
                <th className="px-2 py-3 text-right">Telat</th><th className="px-2 py-3 text-right">Menit telat</th><th className="px-4 py-3 text-right">Tidak hadir</th>
              </tr></thead>
              <tbody>
                {data.summary.length === 0 && <tr><td colSpan={6} className="px-4 py-6 text-center text-slate-500">Belum ada jadwal pada rentang ini.</td></tr>}
                {data.summary.map((s) => (
                  <tr key={s.cashierUserId} className="border-t border-slate-100">
                    <td className="px-4 py-2.5 font-bold text-[#001E36]">{s.cashierName}</td>
                    <td className="px-2 py-2.5 text-right tabular-nums">{s.scheduled}</td>
                    <td className="px-2 py-2.5 text-right tabular-nums text-emerald-700">{s.present}</td>
                    <td className="px-2 py-2.5 text-right tabular-nums text-amber-700">{s.late}</td>
                    <td className="px-2 py-2.5 text-right tabular-nums">{s.totalLateMinutes}</td>
                    <td className={`px-4 py-2.5 text-right tabular-nums ${s.absent ? 'font-bold text-red-600' : ''}`}>{s.absent}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>

          {data.dayOffs.length > 0 && (
            <Card className="!p-0 overflow-x-auto">
              <table className="w-full min-w-[480px] text-sm">
                <thead><tr className="text-left text-[11px] uppercase tracking-wider text-slate-400">
                  <th className="px-4 py-3">Tanggal libur</th><th className="px-2 py-3">Kasir</th><th className="px-2 py-3">Jenis</th><th className="px-4 py-3">Catatan</th>
                </tr></thead>
                <tbody>
                  {data.dayOffs.map((d) => (
                    <tr key={d.id} className="border-t border-slate-100">
                      <td className="px-4 py-2.5 whitespace-nowrap">{longDate(d.date)}</td>
                      <td className="px-2 py-2.5 font-semibold text-[#001E36]">{d.cashierName}</td>
                      <td className="px-2 py-2.5"><Badge tone="amber">{KIND_LABEL[d.kind]}</Badge></td>
                      <td className="px-4 py-2.5 text-xs text-slate-600">{d.note ?? '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Card>
          )}

          <Card className="!p-0 overflow-x-auto">
            <table className="w-full min-w-[640px] text-sm">
              <thead><tr className="text-left text-[11px] uppercase tracking-wider text-slate-400">
                <th className="px-4 py-3">Tanggal</th><th className="px-2 py-3">Kasir</th><th className="px-2 py-3">Shift</th><th className="px-2 py-3">Status</th><th className="px-4 py-3">Absen</th>
              </tr></thead>
              <tbody>
                {[...data.items].reverse().map((a) => (
                  <tr key={a.id} className="border-t border-slate-100">
                    <td className="px-4 py-2.5 whitespace-nowrap">{longDate(a.workDate)}</td>
                    <td className="px-2 py-2.5 font-semibold text-[#001E36]">{a.cashierName}</td>
                    <td className="px-2 py-2.5 whitespace-nowrap">{a.name} <span className="text-slate-500">{hm(a.startAt)}–{hm(a.endAt)}</span>{a.source === 'AD_HOC' && <> <Badge tone="amber">dadakan</Badge></>}</td>
                    <td className="px-2 py-2.5"><span className={`inline-block rounded-full border px-2 py-0.5 text-[11px] font-bold ${STATUS_CLS[a.status]}`}>{STATUS_LABEL[a.status]}</span></td>
                    <td className="px-4 py-2.5 text-xs text-slate-600">
                      {a.checkedInAt ? <>{hm(a.checkedInAt)}{a.lateMinutes > 0 && <span className="text-amber-700"> · telat {a.lateMinutes} mnt</span>}</> : '—'}
                      {a.closeType === 'AUTO' && <> <Badge tone="amber">lupa tutup shift</Badge></>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
        </>
      )}
    </div>
  );
}
