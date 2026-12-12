import { useEffect } from 'react';
import { Card, ErrorNote, btnPrimary, useLoad } from '../settings/ui.tsx';
import { KIND_LABEL, STATUS_CLS, STATUS_LABEL, hm, type Assignment } from '../schedule/scheduleApi.ts';
import { addDays, longDate, todayIso } from '../utils/dates.ts';
import { cashierApi, type MyAttendance, type MySchedule } from './cashierApi.ts';

const dayName = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString('id-ID', { weekday: 'long', timeZone: 'UTC' });
const chip = (a: Pick<Assignment, 'status' | 'lateMinutes'>) => (
  <span className={`shrink-0 rounded-full border px-2 py-0.5 text-[11px] font-bold ${STATUS_CLS[a.status]}`}>
    {a.status === 'LATE' ? `Telat ${a.lateMinutes} menit` : STATUS_LABEL[a.status]}
  </span>
);
const slot = (a: Assignment) => (
  <>
    <p className="text-sm font-semibold text-[#001E36]">{a.name}{a.source === 'AD_HOC' && <span className="ml-1.5 text-[11px] font-bold text-[#E55C00]">Dadakan</span>}</p>
    <p className="text-xs text-slate-500">{hm(a.startAt)}–{hm(a.endAt)} WIB</p>
  </>
);

function TodayCard({ s, today, onOpenShift }: { s: MySchedule; today: string; onOpenShift: () => void }) {
  const mine = s.upcoming.filter((a) => a.workDate === today);
  const off = s.dayOffs.find((d) => d.date === today);
  return (
    <Card className="space-y-3">
      <div>
        <h2 className="text-base font-extrabold text-[#001E36]">Hari ini</h2>
        <p className="text-xs text-slate-500">{dayName(today)}, {longDate(today)}</p>
      </div>
      {mine.map((a) => (
        <div key={a.id} className="flex items-start justify-between gap-3">
          <div>{slot(a)}</div>
          {chip(a)}
        </div>
      ))}
      {off && (
        <p className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-700">
          <b>{KIND_LABEL[off.kind]}</b>{off.note ? ` · ${off.note}` : ''}
        </p>
      )}
      {mine.length === 0 && !off && <p className="text-sm text-slate-600">Tidak ada jadwal hari ini.</p>}
      {s.canOpen && s.assignment && (
        <button className={`${btnPrimary} w-full py-3`} onClick={onOpenShift}>Ke Absen dan Buka Shift</button>
      )}
      {!s.canOpen && s.next && mine.every((a) => a.status === 'UPCOMING') && mine.length > 0 && (
        <p className="text-xs text-slate-500">Absen dibuka mulai {hm(s.next.opensAt)} WIB.</p>
      )}
    </Card>
  );
}

function Agenda({ s, today }: { s: MySchedule; today: string }) {
  const days = Array.from({ length: 7 }, (_, i) => addDays(today, i + 1));
  return (
    <Card className="!p-0">
      <h2 className="px-4 pb-1 pt-4 text-base font-extrabold text-[#001E36]">7 hari ke depan</h2>
      <ul className="divide-y divide-slate-100">
        {days.map((d) => {
          const items = s.upcoming.filter((a) => a.workDate === d);
          const off = s.dayOffs.find((o) => o.date === d);
          return (
            <li key={d} className="flex gap-4 px-4 py-3">
              <div className="w-20 shrink-0">
                <p className="text-sm font-bold text-[#001E36]">{d === addDays(today, 1) ? 'Besok' : dayName(d)}</p>
                <p className="text-xs text-slate-500">{longDate(d)}</p>
              </div>
              <div className="min-w-0 flex-1 space-y-2">
                {items.map((a) => (
                  <div key={a.id} className="flex items-start justify-between gap-3">
                    <div>{slot(a)}</div>
                    {chip(a)}
                  </div>
                ))}
                {off && (
                  <p className="text-sm text-slate-700"><b>{KIND_LABEL[off.kind]}</b>{off.note ? <span className="text-slate-500"> · {off.note}</span> : ''}</p>
                )}
                {items.length === 0 && !off && <p className="text-sm text-slate-400">Tidak ada jadwal</p>}
              </div>
            </li>
          );
        })}
      </ul>
    </Card>
  );
}

function detailOf(a: Assignment) {
  if (a.status === 'ABSENT') return 'Tidak absen';
  const at = a.checkedInAt ? `Absen ${hm(a.checkedInAt)}` : '';
  return a.status === 'LATE' ? `${at} · terlambat ${a.lateMinutes} menit` : `${at} · tepat waktu`;
}

function History({ data }: { data: MyAttendance }) {
  const stat = (label: string, n: number, cls: string) => (
    <div className="rounded-xl bg-slate-50 p-3 text-center">
      <p className={`text-xl font-extrabold tabular-nums ${cls}`}>{n}</p>
      <p className="text-[11px] font-semibold text-slate-500">{label}</p>
    </div>
  );
  return (
    <Card className="!p-0">
      <div className="space-y-3 p-4">
        <h2 className="text-base font-extrabold text-[#001E36]">Kehadiran {data.days} hari terakhir</h2>
        <div className="grid grid-cols-3 gap-2">
          {stat('Hadir', data.summary.present, 'text-emerald-700')}
          {stat('Telat', data.summary.late, 'text-amber-700')}
          {stat('Tidak hadir', data.summary.absent, 'text-red-700')}
        </div>
      </div>
      {data.items.length === 0
        ? <p className="border-t border-slate-100 px-4 py-4 text-sm text-slate-600">Belum ada catatan kehadiran.</p>
        : (
          <ul className="divide-y divide-slate-100 border-t border-slate-100">
            {data.items.map((a) => (
              <li key={a.id} className="flex items-start justify-between gap-3 px-4 py-3">
                <div>
                  <p className="text-sm font-semibold text-[#001E36]">{longDate(a.workDate)} · {a.name}</p>
                  <p className="text-xs text-slate-500">{hm(a.startAt)}–{hm(a.endAt)} WIB · {detailOf(a)}</p>
                </div>
                {chip(a)}
              </li>
            ))}
          </ul>
        )}
    </Card>
  );
}

/** Tab Jadwal kasir: status hari ini, agenda 7 hari (termasuk libur/cuti), dan riwayat kehadiran sendiri. Hanya dibaca. */
export function ScheduleTab({ onOpenShift }: { onOpenShift: () => void }) {
  const sched = useLoad(() => cashierApi.schedule());
  const att = useLoad(() => cashierApi.attendance(30));
  useEffect(() => {
    const t = setInterval(() => void sched.reload(), 30_000);
    return () => clearInterval(t);
  }, [sched.reload]);
  const today = todayIso();
  const s = sched.data;
  return (
    <div className="fx-fade space-y-4">
      <ErrorNote text={sched.error ?? att.error} />
      {!s && !sched.error && <p className="text-sm text-slate-500">Memuat jadwal…</p>}
      {s && (
        <div className="grid gap-4 lg:grid-cols-2 lg:items-start">
          <div className="space-y-4">
            <TodayCard s={s} today={today} onOpenShift={onOpenShift} />
            <Agenda s={s} today={today} />
          </div>
          {att.data ? <History data={att.data} /> : !att.error && <p className="text-sm text-slate-500">Memuat kehadiran…</p>}
        </div>
      )}
    </div>
  );
}
