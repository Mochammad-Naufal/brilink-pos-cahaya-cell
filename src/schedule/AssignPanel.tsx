import { useMemo, useState, type FormEvent } from 'react';
import { ErrorNote, errorText, Field, inputCls } from '../settings/ui.tsx';
import { longDate } from '../utils/dates.ts';
import { btnGhost, btnPrimary, Spinner } from './fx.tsx';
import { scheduleApi, type ShiftTemplate } from './scheduleApi.ts';

const MAX_DATES = 31; // batas backend per sekali simpan
const DAY = ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'];
const MONTH = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
const nowHm = () => new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Jakarta', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date());
const ym = (iso: string) => iso.slice(0, 7);
const shiftMonth = (m: string, n: number) => {
  const [y, mo] = m.split('-').map(Number);
  const d = new Date(Date.UTC(y, mo - 1 + n, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
};
/** Semua tanggal bulan `m` (YYYY-MM) dalam kolom Senin..Minggu; sel kosong di awal berupa null. */
function monthCells(m: string): (string | null)[] {
  const [y, mo] = m.split('-').map(Number);
  const first = new Date(Date.UTC(y, mo - 1, 1));
  const lead = (first.getUTCDay() + 6) % 7;
  const count = new Date(Date.UTC(y, mo, 0)).getUTCDate();
  return [...Array<null>(lead).fill(null), ...Array.from({ length: count }, (_, i) => `${m}-${String(i + 1).padStart(2, '0')}`)];
}

/** Isi jadwal satu kasir untuk tanggal mana pun: pilih dari kalender bulanan, pilihan tetap tersimpan saat pindah bulan. */
export function AssignPanel({ cashiers, templates, startDay, today, onDone }: {
  cashiers: { id: string; fullName: string }[];
  templates: ShiftTemplate[];
  startDay: string; // tanggal awal minggu yang sedang dilihat; menentukan bulan yang tampil pertama
  today: string;
  onDone: (msg: string) => void;
}) {
  const [cashierUserId, setCashierUserId] = useState('');
  const [templateId, setTemplateId] = useState(templates[0]?.id ?? '');
  const [picked, setPicked] = useState<string[]>([]);
  const [month, setMonth] = useState(ym(startDay >= today ? startDay : today));
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const tpl = templates.find((t) => t.id === templateId);
  // Hari ini tertutup bila shift terpilih sudah berakhir (shift yang melewati tengah malam dianggap belum berakhir).
  const ended = (d: string) => d < today || (d === today && !!tpl && tpl.endTime > tpl.startTime && tpl.endTime <= nowHm());
  const cells = useMemo(() => monthCells(month), [month]);
  const monthDays = cells.filter((d): d is string => d !== null);
  const dates = picked.filter((d) => !ended(d)).sort();
  const tooMany = dates.length > MAX_DATES;
  const canPrev = month > ym(today);
  const [yy, mm] = month.split('-').map(Number);

  const toggle = (d: string) => setPicked((p) => (p.includes(d) ? p.filter((x) => x !== d) : [...p, d]));
  const addMany = (list: string[]) => setPicked((p) => [...new Set([...p, ...list.filter((d) => !ended(d))])]);
  const weekdayOf = (i: number) => monthDays.filter((d) => ((new Date(`${d}T00:00:00Z`).getUTCDay() + 6) % 7) === i);
  const toggleColumn = (i: number) => {
    const col = weekdayOf(i).filter((d) => !ended(d));
    const allOn = col.length > 0 && col.every((d) => picked.includes(d));
    setPicked((p) => (allOn ? p.filter((d) => !col.includes(d)) : [...new Set([...p, ...col])]));
  };

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (dates.length === 0) { setError('Pilih minimal satu tanggal.'); return; }
    if (tooMany) return;
    setBusy(true); setError(null);
    try {
      await scheduleApi.assign({ cashierUserId, templateId, dates });
      const who = cashiers.find((c) => c.id === cashierUserId)?.fullName ?? 'Kasir';
      onDone(`${tpl?.name ?? 'Shift'} untuk ${who} tersimpan di ${dates.length} hari.`);
    } catch (err) { setError(errorText(err)); } finally { setBusy(false); }
  }

  const link = 'text-[11px] font-semibold text-slate-500 underline-offset-2 transition hover:text-[#001E36] hover:underline';
  return (
    <form className="space-y-4" onSubmit={submit}>
      <p className="text-xs text-slate-600">Semua jadwal disimpan sekaligus. Bila satu tanggal bentrok dengan jadwal lain, tidak ada yang tersimpan dan pesan menyebut tanggal yang bermasalah.</p>
      <Field label="Kasir">
        <select className={inputCls} value={cashierUserId} onChange={(e) => setCashierUserId(e.target.value)} required>
          <option value="">Pilih kasir…</option>
          {cashiers.map((c) => <option key={c.id} value={c.id}>{c.fullName}</option>)}
        </select>
      </Field>
      <Field label="Shift">
        <select className={inputCls} value={templateId} onChange={(e) => setTemplateId(e.target.value)} required>
          {templates.map((t) => <option key={t.id} value={t.id}>{t.name} ({t.startTime}–{t.endTime})</option>)}
        </select>
      </Field>

      <div>
        <div className="mb-2 flex items-center justify-between">
          <button type="button" aria-label="Bulan sebelumnya" disabled={!canPrev} onClick={() => setMonth(shiftMonth(month, -1))} className="rounded-lg border border-slate-300 px-2.5 py-1 text-sm font-bold text-slate-600 transition hover:bg-slate-50 active:scale-95 disabled:opacity-40 disabled:hover:bg-transparent">‹</button>
          <span className="text-sm font-extrabold text-[#001E36]">{MONTH[mm - 1]} {yy}</span>
          <button type="button" aria-label="Bulan berikutnya" onClick={() => setMonth(shiftMonth(month, 1))} className="rounded-lg border border-slate-300 px-2.5 py-1 text-sm font-bold text-slate-600 transition hover:bg-slate-50 active:scale-95">›</button>
        </div>
        <div className="mb-1.5 flex flex-wrap justify-end gap-x-3 gap-y-1">
          <button type="button" className={link} onClick={() => addMany(monthDays.filter((d) => ((new Date(`${d}T00:00:00Z`).getUTCDay() + 6) % 7) < 5))}>Sen–Jum bulan ini</button>
          <button type="button" className={link} onClick={() => addMany(monthDays)}>Semua bulan ini</button>
          <button type="button" className={link} onClick={() => setPicked([])}>Kosongkan</button>
        </div>
        <div key={month} className="fx-fade">
          <div className="grid grid-cols-7 gap-1 text-center">
            {DAY.map((d, i) => (
              <button key={d} type="button" aria-label={`Pilih semua hari ${d} bulan ini`} onClick={() => toggleColumn(i)} className="rounded-md py-1 text-[11px] font-bold uppercase tracking-wide text-slate-400 transition hover:bg-slate-100 hover:text-slate-700">{d}</button>
            ))}
            {cells.map((d, i) => {
              if (!d) return <span key={`b${i}`} />;
              const past = ended(d); const on = picked.includes(d) && !past; const isToday = d === today;
              return (
                <button
                  key={d} type="button" disabled={past} aria-pressed={on} aria-label={longDate(d)} onClick={() => toggle(d)}
                  className={`h-10 rounded-lg border text-sm font-bold transition duration-150 active:scale-90 disabled:cursor-not-allowed disabled:opacity-35 motion-reduce:transition-none ${on ? 'border-[#001E36] bg-[#001E36] text-white' : isToday ? 'border-[#FF6600] bg-orange-50 text-[#001E36] hover:bg-orange-100' : 'border-slate-200 bg-white text-slate-700 hover:border-slate-400 hover:bg-slate-50'}`}
                >{Number(d.slice(8, 10))}</button>
              );
            })}
          </div>
        </div>
        <p className="mt-1.5 text-[11px] text-slate-400">Ketuk tanggal untuk memilih. Ketuk nama hari (Sen, Sel, …) untuk memilih semua hari itu di bulan ini. Pilihan tetap tersimpan saat pindah bulan.</p>
      </div>

      {dates.length > 0 && (
        <p className={`rounded-xl px-3 py-2 text-xs ${tooMany ? 'border border-amber-300 bg-amber-50 text-amber-800' : 'bg-slate-50 text-slate-600'}`}>
          {tooMany
            ? `${dates.length} tanggal melebihi batas ${MAX_DATES} sekali simpan. Kurangi tanggal.`
            : `${dates.length} tanggal terpilih, ${longDate(dates[0])} sampai ${longDate(dates[dates.length - 1])}.`}
        </p>
      )}
      <ErrorNote text={error} />
      <button className={`${btnPrimary} w-full`} disabled={busy || tooMany || !cashierUserId || !templateId}>{busy && <Spinner />}{busy ? 'Menyimpan…' : 'Simpan jadwal'}</button>
      <button type="button" className={`${btnGhost} w-full`} onClick={() => setPicked([])} disabled={busy}>Reset pilihan</button>
    </form>
  );
}
