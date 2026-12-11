import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { ErrorNote, errorText, Field, inputCls } from '../settings/ui.tsx';
import { addDays, longDate } from '../utils/dates.ts';
import { btnGhost, btnPrimary, Spinner } from './fx.tsx';
import { KIND_LABEL, scheduleApi, type DayOff, type DayOffKind, type ShiftTemplate } from './scheduleApi.ts';

const MAX_DATES = 31; // batas backend per sekali simpan
const DAY = ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'];
const MONTH = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
const KINDS: DayOffKind[] = ['LIBUR', 'CUTI', 'SAKIT', 'IZIN'];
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
  const [mode, setMode] = useState<'shift' | 'off'>('shift');
  const [kind, setKind] = useState<DayOffKind>('LIBUR');
  const [note, setNote] = useState('');
  // Isi kalender menurut kasir terpilih: tanggal yang sudah punya shift dan tanggal yang sudah libur (bulan yang tampil).
  const [shiftOn, setShiftOn] = useState<Map<string, string>>(new Map());
  const [offOn, setOffOn] = useState<Map<string, DayOff>>(new Map());
  const [ctxStamp, setCtxStamp] = useState(0);
  useEffect(() => {
    if (!cashierUserId) { setShiftOn(new Map()); setOffOn(new Map()); return; }
    let live = true;
    const from = `${month}-01`;
    const to = addDays(`${shiftMonth(month, 1)}-01`, -1);
    void Promise.all([scheduleApi.schedule(from, to, cashierUserId), scheduleApi.dayOffs(from, to, cashierUserId)])
      .then(([sc, off]) => {
        if (!live) return;
        setShiftOn(new Map(sc.assignments.map((a) => [a.workDate, a.name])));
        setOffOn(new Map(off.dayOffs.map((d) => [d.date, d])));
      })
      .catch((e) => { if (live) setError(errorText(e)); });
    return () => { live = false; };
  }, [cashierUserId, month, ctxStamp]);

  const tpl = templates.find((t) => t.id === templateId);
  // Hari ini tertutup bila shift terpilih sudah berakhir (shift yang melewati tengah malam dianggap belum berakhir).
  const shiftEnded = (d: string) => d < today || (d === today && !!tpl && tpl.endTime > tpl.startTime && tpl.endTime <= nowHm());
  // Mode Libur: hanya tanggal lampau yang tertutup. Mode Shift: libur kasir ini juga menutup tanggal.
  const blockReason = (d: string): string | null => {
    if (mode === 'shift') {
      const off = offOn.get(d);
      if (off) return `${KIND_LABEL[off.kind]}${off.note ? `: ${off.note}` : ''}`;
      return shiftEnded(d) ? 'Sudah lewat' : null;
    }
    if (d < today) return 'Sudah lewat';
    if (offOn.has(d)) return `Sudah ${KIND_LABEL[offOn.get(d)!.kind]}`;
    if (shiftOn.has(d)) return `Sudah ada jadwal ${shiftOn.get(d)}`;
    return null;
  };
  const ended = (d: string) => blockReason(d) !== null;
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
      const who = cashiers.find((c) => c.id === cashierUserId)?.fullName ?? 'Kasir';
      if (mode === 'off') {
        await scheduleApi.createDayOffs({ cashierUserId, dates, kind, note: note.trim() || undefined });
        onDone(`${KIND_LABEL[kind]} untuk ${who} tersimpan di ${dates.length} hari.`);
      } else {
        await scheduleApi.assign({ cashierUserId, templateId, dates });
        onDone(`${tpl?.name ?? 'Shift'} untuk ${who} tersimpan di ${dates.length} hari.`);
      }
    } catch (err) { setError(errorText(err)); setCtxStamp((n) => n + 1); } finally { setBusy(false); }
  }

  const link = 'text-[11px] font-semibold text-slate-500 underline-offset-2 transition hover:text-[#001E36] hover:underline';
  return (
    <form className="space-y-4" onSubmit={submit}>
      <div role="group" aria-label="Mode" className="grid grid-cols-2 gap-1 rounded-xl bg-slate-100 p-1">
        {(['shift', 'off'] as const).map((m) => (
          <button key={m} type="button" aria-pressed={mode === m} onClick={() => { setMode(m); setPicked([]); setError(null); }}
            className={`rounded-lg px-3 py-1.5 text-sm font-bold transition duration-150 active:scale-95 motion-reduce:transition-none ${mode === m ? 'bg-white text-[#001E36] shadow-sm' : 'text-slate-500 hover:text-slate-800'}`}>
            {m === 'shift' ? 'Jadwal shift' : 'Libur / Cuti'}
          </button>
        ))}
      </div>
      <p className="text-xs text-slate-600">Semua jadwal disimpan sekaligus. Bila satu tanggal bentrok dengan jadwal lain, tidak ada yang tersimpan dan pesan menyebut tanggal yang bermasalah.</p>
      <Field label="Kasir">
        <select className={inputCls} value={cashierUserId} onChange={(e) => setCashierUserId(e.target.value)} required>
          <option value="">Pilih kasir…</option>
          {cashiers.map((c) => <option key={c.id} value={c.id}>{c.fullName}</option>)}
        </select>
      </Field>
      {mode === 'shift' ? (
        <Field label="Shift">
          <select className={inputCls} value={templateId} onChange={(e) => setTemplateId(e.target.value)} required>
            {templates.map((t) => <option key={t.id} value={t.id}>{t.name} ({t.startTime}–{t.endTime})</option>)}
          </select>
        </Field>
      ) : (
        <div className="fx-fade grid grid-cols-[8rem_1fr] gap-2">
          <Field label="Jenis">
            <select className={inputCls} value={kind} onChange={(e) => setKind(e.target.value as DayOffKind)}>
              {KINDS.map((k) => <option key={k} value={k}>{KIND_LABEL[k]}</option>)}
            </select>
          </Field>
          <Field label="Catatan (opsional)"><input className={inputCls} value={note} maxLength={200} placeholder="mis. acara keluarga" onChange={(e) => setNote(e.target.value)} /></Field>
        </div>
      )}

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
              const reason = blockReason(d); const past = reason !== null; const on = picked.includes(d) && !past; const isToday = d === today;
              const isOff = offOn.has(d); const hasShift = shiftOn.has(d);
              const tone = on ? (mode === 'off' ? 'border-amber-600 bg-amber-600 text-white' : 'border-[#001E36] bg-[#001E36] text-white')
                : isOff ? 'border-amber-300 bg-amber-100 text-amber-800'
                : mode === 'off' && hasShift ? 'border-sky-200 bg-sky-50 text-sky-700'
                : isToday ? 'border-[#FF6600] bg-orange-50 text-[#001E36] hover:bg-orange-100' : 'border-slate-200 bg-white text-slate-700 hover:border-slate-400 hover:bg-slate-50';
              return (
                <button
                  key={d} type="button" disabled={past} aria-pressed={on} aria-label={`${longDate(d)}${reason ? `, ${reason}` : ''}`} title={reason ?? undefined} onClick={() => toggle(d)}
                  className={`h-10 rounded-lg border text-sm font-bold transition duration-150 active:scale-90 disabled:cursor-not-allowed motion-reduce:transition-none ${past && !isOff && !(mode === 'off' && hasShift) ? 'disabled:opacity-35' : ''} ${tone}`}
                >{Number(d.slice(8, 10))}</button>
              );
            })}
          </div>
        </div>
        {cashierUserId && (
          <p className="mt-1.5 flex flex-wrap gap-x-3 gap-y-0.5 text-[11px] text-slate-500">
            <span className="inline-flex items-center gap-1"><i className="inline-block h-2.5 w-2.5 rounded border border-amber-300 bg-amber-100" />libur</span>
            {mode === 'off' && <span className="inline-flex items-center gap-1"><i className="inline-block h-2.5 w-2.5 rounded border border-sky-200 bg-sky-50" />sudah ada shift (batalkan dulu di grid)</span>}
          </p>
        )}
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
      <button className={`${btnPrimary} w-full`} disabled={busy || tooMany || !cashierUserId || (mode === 'shift' && !templateId)}>{busy && <Spinner />}{busy ? 'Menyimpan…' : mode === 'off' ? 'Simpan libur' : 'Simpan jadwal'}</button>
      <button type="button" className={`${btnGhost} w-full`} onClick={() => setPicked([])} disabled={busy}>Reset pilihan</button>
    </form>
  );
}
