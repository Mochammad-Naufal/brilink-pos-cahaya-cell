import { useEffect, useMemo, useState } from 'react';
import { Card, ErrorNote, btnPrimary, useLoad } from '../settings/ui.tsx';
import { KIND_LABEL, STATUS_CLS, STATUS_LABEL, hm, type Assignment } from '../schedule/scheduleApi.ts';
import { addDays, longDate, todayIso } from '../utils/dates.ts';
import { cashierApi, type MyAttendance, type MyCalendar, type MySchedule } from './cashierApi.ts';

const MONTHS = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
const WEEK = ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'];
const dayName = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString('id-ID', { weekday: 'long', timeZone: 'UTC' });
const shiftMonth = (m: string, n: number) => {
  const [y, mo] = m.split('-').map(Number);
  const d = new Date(Date.UTC(y, mo - 1 + n, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
};
const DOT: Record<Assignment['status'], string> = {
  UPCOMING: 'bg-[#001E36]', WAITING: 'bg-[#001E36]', PRESENT: 'bg-emerald-500', LATE: 'bg-amber-500', ABSENT: 'bg-red-500',
};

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
function detailOf(a: Assignment) {
  if (a.status === 'ABSENT') return 'Tidak absen';
  if (!a.checkedInAt) return '';
  const at = `Absen ${hm(a.checkedInAt)}`;
  return a.status === 'LATE' ? `${at} · terlambat ${a.lateMinutes} menit` : `${at} · tepat waktu`;
}

function TodayCard({ s, today, onOpenShift }: { s: MySchedule; today: string; onOpenShift: () => void }) {
  const mine = s.upcoming.filter((a) => a.workDate === today);
  const off = s.dayOffs.find((d) => d.date === today);
  return (
    <Card className="h-full space-y-3">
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
        <p className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
          <b>{KIND_LABEL[off.kind]}</b>{off.note ? ` · ${off.note}` : ''}
        </p>
      )}
      {mine.length === 0 && !off && <p className="text-sm text-slate-600">Tidak ada jadwal hari ini.</p>}
      {s.canOpen && s.assignment && <button className={`${btnPrimary} w-full py-3`} onClick={onOpenShift}>Ke Absen dan Buka Shift</button>}
      {!s.canOpen && s.next && mine.length > 0 && mine.every((a) => a.status === 'UPCOMING') && (
        <p className="text-xs text-slate-500">Absen dibuka mulai {hm(s.next.opensAt)} WIB.</p>
      )}
    </Card>
  );
}

function AttendanceCard({ data }: { data: MyAttendance }) {
  const [all, setAll] = useState(false);
  const rows = all ? data.items : data.items.slice(0, 3);
  const stat = (label: string, n: number, cls: string) => (
    <div className="rounded-xl bg-slate-50 p-2.5 text-center">
      <p className={`text-xl font-extrabold tabular-nums ${cls}`}>{n}</p>
      <p className="text-[11px] font-semibold text-slate-500">{label}</p>
    </div>
  );
  return (
    <Card className="h-full !p-0">
      <div className="space-y-3 p-4 sm:p-5">
        <h2 className="text-base font-extrabold text-[#001E36]">Kehadiran {data.days} hari terakhir</h2>
        <p className="text-sm text-slate-600">
          Masuk kerja <b className="text-[#001E36]">{data.summary.present + data.summary.late}</b> dari <b className="text-[#001E36]">{data.summary.present + data.summary.late + data.summary.absent}</b> jadwal
        </p>
        <div className="grid grid-cols-3 gap-2">
          {stat('Tepat waktu', data.summary.present, 'text-emerald-700')}
          {stat('Telat', data.summary.late, 'text-amber-700')}
          {stat('Tidak hadir', data.summary.absent, 'text-red-700')}
        </div>
      </div>
      {rows.length === 0
        ? <p className="border-t border-slate-100 px-4 py-4 text-sm text-slate-600">Belum ada catatan kehadiran.</p>
        : (
          <ul className="divide-y divide-slate-100 border-t border-slate-100">
            {rows.map((a) => (
              <li key={a.id} className="flex items-start justify-between gap-3 px-4 py-2.5">
                <div>
                  <p className="text-sm font-semibold text-[#001E36]">{longDate(a.workDate)} · {a.name}</p>
                  <p className="text-xs text-slate-500">{hm(a.startAt)}–{hm(a.endAt)} WIB · {detailOf(a)}</p>
                </div>
                {chip(a)}
              </li>
            ))}
          </ul>
        )}
      {data.items.length > 3 && (
        <button onClick={() => setAll((v) => !v)} aria-expanded={all} className="w-full border-t border-slate-100 px-4 py-3 text-left text-xs font-bold text-[#001E36] hover:bg-slate-50">
          {all ? 'Tampilkan lebih sedikit' : `Lihat semua (${data.items.length})`}
        </button>
      )}
    </Card>
  );
}

function CalendarCard({ today, month, setMonth, selected, setSelected, cal, loading }: {
  today: string; month: string; setMonth: (m: string) => void; selected: string; setSelected: (d: string) => void; cal: MyCalendar | null; loading: boolean;
}) {
  const todayMonth = today.slice(0, 7);
  const [yy, mm] = month.split('-').map(Number);
  const cells = useMemo(() => {
    const lead = (new Date(Date.UTC(yy, mm - 1, 1)).getUTCDay() + 6) % 7;
    const n = new Date(Date.UTC(yy, mm, 0)).getUTCDate();
    return [...Array<null>(lead).fill(null), ...Array.from({ length: n }, (_, i) => `${month}-${String(i + 1).padStart(2, '0')}`)];
  }, [month, yy, mm]);
  const byDay = useMemo(() => {
    const m = new Map<string, Assignment[]>();
    for (const a of cal?.assignments ?? []) m.set(a.workDate, [...(m.get(a.workDate) ?? []), a]);
    return m;
  }, [cal]);
  const offBy = useMemo(() => new Map((cal?.dayOffs ?? []).map((o) => [o.date, o])), [cal]);
  const canPrev = month > shiftMonth(todayMonth, -3);
  const canNext = month < shiftMonth(todayMonth, 3);
  const nav = 'rounded-lg border border-slate-300 px-2.5 py-1 text-sm font-bold text-slate-600 transition hover:bg-slate-50 active:scale-95 disabled:opacity-40 disabled:hover:bg-transparent motion-reduce:transition-none';

  return (
    <Card className="space-y-3">
      <div className="flex items-center justify-between">
        <button type="button" className={nav} aria-label="Bulan sebelumnya" disabled={!canPrev} onClick={() => setMonth(shiftMonth(month, -1))}>‹</button>
        <h2 className="text-base font-extrabold text-[#001E36]">{MONTHS[mm - 1]} {yy}</h2>
        <button type="button" className={nav} aria-label="Bulan berikutnya" disabled={!canNext} onClick={() => setMonth(shiftMonth(month, 1))}>›</button>
      </div>
      <div key={month} className={`fx-fade ${loading ? 'opacity-60' : ''}`}>
        <div className="grid grid-cols-7 gap-1 text-center sm:gap-1.5">
          {WEEK.map((d) => <span key={d} className="py-1 text-[11px] font-bold text-slate-400">{d}</span>)}
          {cells.map((d, i) => {
            if (!d) return <span key={`b${i}`} />;
            const items = byDay.get(d) ?? [];
            const off = offBy.get(d);
            const on = d === selected;
            const isToday = d === today;
            const tone = off ? 'border-amber-300 bg-amber-100 text-amber-900' : isToday ? 'border-[#FF6600] bg-orange-50 text-[#001E36]' : 'border-slate-200 bg-white text-slate-700 hover:border-slate-400';
            const label = [longDate(d), off ? `${KIND_LABEL[off.kind]}` : '', ...items.map((a) => `${a.name} ${STATUS_LABEL[a.status]}`)].filter(Boolean).join(', ');
            return (
              <button
                key={d} type="button" aria-pressed={on} aria-label={label} onClick={() => setSelected(d)}
                className={`flex h-12 flex-col items-center justify-start gap-0.5 rounded-lg border px-0.5 pt-1.5 text-sm font-bold transition duration-150 active:scale-95 motion-reduce:transition-none sm:h-[4.5rem] ${tone} ${on ? 'ring-2 ring-[#001E36] ring-offset-1' : ''}`}
              >
                <span>{Number(d.slice(8, 10))}</span>
                {items.length > 0 && (
                  <span className="flex items-center gap-0.5">
                    {items.slice(0, 3).map((a) => <i key={a.id} className={`inline-block h-1.5 w-1.5 rounded-full ${DOT[a.status]}`} />)}
                    {items.length > 3 && <span className="text-[9px] leading-none text-slate-500">+</span>}
                  </span>
                )}
                {items[0] && <span className="hidden max-w-full truncate px-0.5 text-[10px] font-semibold text-slate-500 sm:block">{items[0].name}</span>}
                {off && <span className="hidden max-w-full truncate px-0.5 text-[10px] font-semibold text-amber-800 sm:block">{KIND_LABEL[off.kind]}</span>}
              </button>
            );
          })}
        </div>
      </div>
      <p className="flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-slate-500">
        <span className="inline-flex items-center gap-1"><i className="inline-block h-2 w-2 rounded-full bg-[#001E36]" />terjadwal</span>
        <span className="inline-flex items-center gap-1"><i className="inline-block h-2 w-2 rounded-full bg-emerald-500" />hadir</span>
        <span className="inline-flex items-center gap-1"><i className="inline-block h-2 w-2 rounded-full bg-amber-500" />telat</span>
        <span className="inline-flex items-center gap-1"><i className="inline-block h-2 w-2 rounded-full bg-red-500" />tidak hadir</span>
        <span className="inline-flex items-center gap-1"><i className="inline-block h-2.5 w-2.5 rounded border border-amber-300 bg-amber-100" />libur, cuti, sakit, izin</span>
      </p>
    </Card>
  );
}

function DayPanel({ day, today, cal }: { day: string; today: string; cal: MyCalendar | null }) {
  const items = (cal?.assignments ?? []).filter((a) => a.workDate === day);
  const off = cal?.dayOffs.find((o) => o.date === day);
  return (
    <Card className="space-y-3">
      <div>
        <h2 className="text-base font-extrabold text-[#001E36]">{day === today ? 'Hari ini' : day === addDays(today, 1) ? 'Besok' : dayName(day)}</h2>
        <p className="text-xs text-slate-500">{day === today || day === addDays(today, 1) ? `${dayName(day)}, ${longDate(day)}` : longDate(day)}</p>
      </div>
      {off && (
        <p className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900"><b>{KIND_LABEL[off.kind]}</b>{off.note ? ` · ${off.note}` : ''}</p>
      )}
      {items.map((a) => (
        <div key={a.id} className="space-y-0.5 border-t border-slate-100 pt-3 first:border-0 first:pt-0">
          <div className="flex items-start justify-between gap-3">
            <div>{slot(a)}</div>
            {chip(a)}
          </div>
          {detailOf(a) && <p className="text-xs text-slate-500">{detailOf(a)}</p>}
        </div>
      ))}
      {items.length === 0 && !off && <p className="text-sm text-slate-500">Tidak ada jadwal pada tanggal ini.</p>}
    </Card>
  );
}

/** Tab Jadwal kasir: kartu hari ini dan kehadiran, kalender bulanan (jadwal, libur, status), dan rincian tanggal. Hanya dibaca. */
export function ScheduleTab({ onOpenShift }: { onOpenShift: () => void }) {
  const today = todayIso();
  const [month, setMonth] = useState(today.slice(0, 7));
  const [selected, setSelected] = useState(today);
  const sched = useLoad(() => cashierApi.schedule());
  const att = useLoad(() => cashierApi.attendance(30));
  const cal = useLoad(() => cashierApi.calendar(month), Number(month.replace('-', '')));
  useEffect(() => {
    const t = setInterval(() => { void sched.reload(); void cal.reload(); }, 30_000);
    return () => clearInterval(t);
  }, [sched.reload, cal.reload]);
  const loadingCal = !cal.data || cal.data.month !== month;
  const s = sched.data;
  const pickMonth = (m: string) => { setMonth(m); setSelected(m === today.slice(0, 7) ? today : `${m}-01`); };

  return (
    <div className="fx-fade space-y-4">
      <ErrorNote text={sched.error ?? att.error ?? cal.error} />
      {!s && !sched.error && <p className="text-sm text-slate-500">Memuat jadwal…</p>}
      {s && (
        <>
          <div className="grid gap-4 sm:grid-cols-2 sm:items-stretch">
            <TodayCard s={s} today={today} onOpenShift={onOpenShift} />
            {att.data ? <AttendanceCard data={att.data} /> : <Card className="h-full"><p className="text-sm text-slate-500">Memuat kehadiran…</p></Card>}
          </div>
          <div className="grid gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)] lg:items-start">
            <CalendarCard today={today} month={month} setMonth={pickMonth} selected={selected} setSelected={setSelected} cal={loadingCal ? null : cal.data} loading={loadingCal} />
            <DayPanel day={selected} today={today} cal={loadingCal ? null : cal.data} />
          </div>
        </>
      )}
    </div>
  );
}
