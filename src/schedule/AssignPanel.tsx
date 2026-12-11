import { useState, type FormEvent } from 'react';
import { ErrorNote, errorText, Field, inputCls } from '../settings/ui.tsx';
import { btnGhost, btnPrimary, Spinner } from './fx.tsx';
import { addDays, longDate } from '../utils/dates.ts';
import { scheduleApi, type ShiftTemplate } from './scheduleApi.ts';

const DAY = ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'];
const MAX_DATES = 31; // batas backend per sekali simpan
const WEEK_OPTIONS = [1, 2, 3, 4, 8];
const nowHm = () => new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Jakarta', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date());

/** Isi jadwal satu kasir untuk beberapa hari dalam minggu yang sedang dilihat. */
export function AssignPanel({ cashiers, templates, days, today, onDone }: {
  cashiers: { id: string; fullName: string }[];
  templates: ShiftTemplate[];
  days: string[]; // 7 tanggal ISO, mulai Senin
  today: string;
  onDone: (msg: string) => void;
}) {
  const [cashierUserId, setCashierUserId] = useState('');
  const [templateId, setTemplateId] = useState(templates[0]?.id ?? '');
  const [picked, setPicked] = useState<string[]>([]);
  const [weeks, setWeeks] = useState(1);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const toggle = (d: string) => setPicked((p) => (p.includes(d) ? p.filter((x) => x !== d) : [...p, d]));
  const tpl = templates.find((t) => t.id === templateId);
  // Hari ini tertutup bila shift terpilih sudah berakhir (shift yang melewati tengah malam dianggap belum berakhir).
  const ended = (d: string) => d < today || (d === today && !!tpl && tpl.endTime > tpl.startTime && tpl.endTime <= nowHm());
  const open = days.filter((d) => !ended(d));
  // Hari yang dicentang diulang tiap minggu sebanyak `weeks` minggu.
  const dates = picked.filter((d) => !ended(d)).flatMap((d) => Array.from({ length: weeks }, (_, k) => addDays(d, 7 * k))).sort();
  const tooMany = dates.length > MAX_DATES;

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (dates.length === 0) { setError('Pilih minimal satu hari.'); return; }
    if (tooMany) return;
    setBusy(true); setError(null);
    try {
      await scheduleApi.assign({ cashierUserId, templateId, dates });
      const who = cashiers.find((c) => c.id === cashierUserId)?.fullName ?? 'Kasir';
      const tpl = templates.find((t) => t.id === templateId)?.name ?? 'shift';
      onDone(`${tpl} untuk ${who} tersimpan di ${dates.length} hari${weeks > 1 ? ` (${weeks} minggu)` : ''}.`);
    } catch (err) { setError(errorText(err)); } finally { setBusy(false); }
  }

  return (
    <form className="space-y-4" onSubmit={submit}>
      <p className="text-xs text-slate-600">Semua jadwal disimpan sekaligus. Bila satu hari bentrok dengan jadwal lain, tidak ada yang tersimpan dan pesan menyebut hari yang bermasalah.</p>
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
        <div className="mb-1.5 flex items-center justify-between">
          <span className="text-xs font-bold text-slate-600">Hari (dari minggu yang sedang dilihat)</span>
          <span className="flex gap-2">
            <button type="button" className="text-[11px] font-semibold text-slate-500 underline-offset-2 transition hover:text-[#001E36] hover:underline" onClick={() => setPicked(days.slice(0, 5).filter((d) => !ended(d)))}>Sen–Jum</button>
            <button type="button" className="text-[11px] font-semibold text-slate-500 underline-offset-2 transition hover:text-[#001E36] hover:underline" onClick={() => setPicked(open)}>Semua</button>
            <button type="button" className="text-[11px] font-semibold text-slate-500 underline-offset-2 transition hover:text-[#001E36] hover:underline" onClick={() => setPicked([])}>Kosongkan</button>
          </span>
        </div>
        <div className="grid grid-cols-7 gap-1.5">
          {days.map((d, i) => {
            const past = ended(d); const on = picked.includes(d) && !past;
            return (
              <button
                key={d} type="button" disabled={past} aria-pressed={on} onClick={() => toggle(d)}
                className={`rounded-xl border px-1 py-2 text-center text-xs font-bold transition duration-150 active:scale-95 disabled:cursor-not-allowed disabled:opacity-40 motion-reduce:transition-none ${on ? 'border-[#001E36] bg-[#001E36] text-white' : 'border-slate-300 bg-white text-slate-600 hover:border-slate-400 hover:bg-slate-50'}`}
              >
                {DAY[i]}<span className="block text-sm">{Number(d.slice(8, 10))}</span>
              </button>
            );
          })}
        </div>
      </div>
      <Field label="Ulangi">
        <select className={inputCls} value={weeks} onChange={(e) => setWeeks(Number(e.target.value))}>
          {WEEK_OPTIONS.map((w) => <option key={w} value={w}>{w === 1 ? 'Hanya minggu ini' : `${w} minggu`}</option>)}
        </select>
      </Field>
      {dates.length > 0 && (
        <p className={`rounded-xl px-3 py-2 text-xs ${tooMany ? 'border border-amber-300 bg-amber-50 text-amber-800' : 'bg-slate-50 text-slate-600'}`}>
          {tooMany
            ? `${dates.length} jadwal melebihi batas ${MAX_DATES} sekali simpan. Kurangi hari atau jumlah minggu.`
            : `${dates.length} jadwal, ${longDate(dates[0])} sampai ${longDate(dates[dates.length - 1])}.`}
        </p>
      )}
      <ErrorNote text={error} />
      <button className={`${btnPrimary} w-full`} disabled={busy || tooMany || !cashierUserId || !templateId}>{busy && <Spinner />}{busy ? 'Menyimpan…' : 'Simpan jadwal'}</button>
      <button type="button" className={`${btnGhost} w-full`} onClick={() => setPicked([])} disabled={busy}>Reset pilihan</button>
    </form>
  );
}
