import { useMemo, useState, type FormEvent } from 'react';
import { settingsApi } from '../settings/settingsApi.ts';
import { Card, ErrorNote, errorText, Field, inputCls, useLoad } from '../settings/ui.tsx';
import { AssignPanel } from './AssignPanel.tsx';
import { Drawer } from './Drawer.tsx';
import { AutoNotice, ErrorToast } from './Notice.tsx';
import { btnAccent, btnGhost, btnPrimary, rowHover, Spinner } from './fx.tsx';
import { TemplatesTab } from './TemplatesTab.tsx';
import { addDays, rangeLabel, todayIso } from '../utils/dates.ts';
import { hm, scheduleApi, STATUS_CLS, STATUS_LABEL, KIND_LABEL, type Assignment, type DayOff, type ShiftTemplate } from './scheduleApi.ts';

const DAY = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];
const mondayOf = (iso: string) => addDays(iso, -((new Date(`${iso}T00:00:00Z`).getUTCDay() + 6) % 7));
const dayNum = (iso: string) => Number(iso.slice(8, 10));

function AdHocPanel({ cashiers, onDone }: { cashiers: { id: string; fullName: string }[]; onDone: (msg: string) => void }) {
  const [cashierUserId, setCashierUserId] = useState('');
  const [hours, setHours] = useState('8');
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true); setError(null);
    try {
      const r = await scheduleApi.adHoc({ cashierUserId, durationMinutes: Number(hours) * 60, note });
      const who = cashiers.find((c) => c.id === cashierUserId)?.fullName ?? 'Kasir';
      setNote('');
      onDone(`${who} boleh absen dan buka shift sekarang sampai ${hm(r.endAt)}.`);
    } catch (err) { setError(errorText(err)); } finally { setBusy(false); }
  }
  return (
    <Card className="border-amber-200 bg-amber-50/50">
      <h3 className="text-sm font-extrabold text-[#001E36]">Izin dadakan</h3>
      <p className="mt-1 text-xs text-slate-600">Untuk kasir yang perlu bekerja di luar jadwal (pergantian mendadak, jadwal lupa dibuat). Berlaku mulai sekarang; kasir tetap absen lewat tombol "Absen &amp; Buka Shift". Tercatat di log audit.</p>
      <form className="mt-3 grid gap-2 sm:grid-cols-[1fr_8rem_2fr_auto] sm:items-end" onSubmit={submit}>
        <Field label="Kasir">
          <select className={inputCls} value={cashierUserId} onChange={(e) => setCashierUserId(e.target.value)} required>
            <option value="">Pilih kasir…</option>
            {cashiers.map((c) => <option key={c.id} value={c.id}>{c.fullName}</option>)}
          </select>
        </Field>
        <Field label="Durasi">
          <select className={inputCls} value={hours} onChange={(e) => setHours(e.target.value)}>
            {[1, 2, 4, 6, 8, 10, 12].map((h) => <option key={h} value={h}>{h} jam</option>)}
          </select>
        </Field>
        <Field label="Alasan (wajib)"><input className={inputCls} value={note} maxLength={200} placeholder="mis. Menggantikan Dina yang sakit" onChange={(e) => setNote(e.target.value)} required minLength={3} /></Field>
        <button className={btnPrimary} disabled={busy}>{busy && <Spinner />}{busy ? 'Memproses…' : 'Beri izin'}</button>
      </form>
      <ErrorNote text={error} />
    </Card>
  );
}

export function WeekPlanner() {
  const [weekStart, setWeekStart] = useState(mondayOf(todayIso()));
  const [stamp, setStamp] = useState(0);
  const [notice, setNotice] = useState<{ id: number; text: string; ms: number } | null>(null);
  const showNotice = (text: string, ms = 5000) => setNotice({ id: Date.now(), text, ms });
  const [error, setError] = useState<string | null>(null);
  const [showAdHoc, setShowAdHoc] = useState(false);
  const [drawer, setDrawer] = useState<null | 'assign' | 'templates'>(null);
  const [tplStamp, setTplStamp] = useState(0);
  const [busyCell, setBusyCell] = useState<string | null>(null);
  const days = useMemo(() => Array.from({ length: 7 }, (_, i) => addDays(weekStart, i)), [weekStart]);
  const today = todayIso();

  const tpl = useLoad(() => scheduleApi.templates(), tplStamp);
  const cashiersQ = useLoad(() => settingsApi.cashiers());
  const sched = useLoad(() => scheduleApi.schedule(weekStart, addDays(weekStart, 6)), Number(weekStart.replace(/-/g, '')) * 1000 + stamp);
  const offQ = useLoad(() => scheduleApi.dayOffs(weekStart, addDays(weekStart, 6)), Number(weekStart.replace(/-/g, '')) * 1000 + stamp);
  const refresh = () => setStamp((n) => n + 1);

  const cashiers = (cashiersQ.data ?? []).filter((c) => c.accountStatus === 'ACTIVE');
  const templates: ShiftTemplate[] = (tpl.data ?? []).filter((t) => t.isActive);
  const byCell = new Map<string, Assignment[]>();
  for (const a of sched.data?.assignments ?? []) {
    const k = `${a.cashierUserId}|${a.workDate}`;
    byCell.set(k, [...(byCell.get(k) ?? []), a]);
  }

  const offBy = new Map<string, DayOff>((offQ.data?.dayOffs ?? []).map((d) => [`${d.cashierUserId}|${d.date}`, d]));

  async function removeOff(d: DayOff) {
    if (!window.confirm(`Hapus ${KIND_LABEL[d.kind]} ${d.cashierName} tanggal ${d.date}?`)) return;
    setError(null); setNotice(null);
    try { await scheduleApi.deleteDayOff(d.id); refresh(); } catch (e) { setError(errorText(e)); }
  }
  async function add(cashierUserId: string, date: string, templateId: string) {
    if (!templateId) return;
    setBusyCell(`${cashierUserId}|${date}`); setError(null); setNotice(null);
    try { await scheduleApi.assign({ cashierUserId, templateId, dates: [date] }); refresh(); } catch (e) { setError(errorText(e)); } finally { setBusyCell(null); }
  }
  async function remove(a: Assignment) {
    if (!window.confirm(`Batalkan jadwal ${a.name} untuk ${a.cashierName}?`)) return;
    setError(null); setNotice(null);
    try { await scheduleApi.cancel(a.id); refresh(); } catch (e) { setError(errorText(e)); }
  }

  return (
    <div className="space-y-4">
      <Card className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <button className={btnGhost} aria-label="Minggu sebelumnya" onClick={() => setWeekStart(addDays(weekStart, -7))}>‹</button>
          <p className="min-w-[11rem] text-center text-sm font-extrabold text-[#001E36]">{rangeLabel(weekStart, addDays(weekStart, 6))}</p>
          <button className={btnGhost} aria-label="Minggu berikutnya" onClick={() => setWeekStart(addDays(weekStart, 7))}>›</button>
          <button className={btnGhost} onClick={() => setWeekStart(mondayOf(todayIso()))}>Minggu ini</button>
        </div>
        <div className="flex flex-wrap gap-2">
          <button className={btnAccent} disabled={templates.length === 0 || cashiers.length === 0} onClick={() => setDrawer('assign')}>Atur Jadwal</button>
          <button className={btnPrimary} onClick={() => setShowAdHoc((v) => !v)}>{showAdHoc ? 'Tutup izin dadakan' : 'Izin dadakan'}</button>
          <button className={btnGhost} onClick={() => setDrawer('templates')}>Kelola Template Shift</button>
        </div>
      </Card>

      {drawer === 'assign' && (
        <Drawer title="Atur jadwal kasir" onClose={() => setDrawer(null)}>
          <AssignPanel cashiers={cashiers} templates={templates} startDay={weekStart} today={today} onDone={(m) => { showNotice(m); setDrawer(null); refresh(); }} />
        </Drawer>
      )}
      {drawer === 'templates' && (
        <Drawer title="Template shift" onClose={() => setDrawer(null)}>
          <TemplatesTab compact onChanged={() => setTplStamp((n) => n + 1)} />
        </Drawer>
      )}

      {showAdHoc && <div className="fx-fade"><AdHocPanel cashiers={cashiers} onDone={(m) => { showNotice(m, 10000); setShowAdHoc(false); refresh(); }} /></div>}
      {notice && <AutoNotice key={notice.id} text={notice.text} ms={notice.ms} onClose={() => setNotice(null)} />}
      {error && <ErrorToast key={error} text={error} onClose={() => setError(null)} />}
      <ErrorNote text={sched.error ?? tpl.error ?? cashiersQ.error ?? offQ.error} />

      {templates.length === 0 && tpl.data && (
        <p className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">Belum ada template shift aktif. Klik "Kelola Template Shift" di atas untuk membuat shift pertama (mis. Shift 1 07:00–14:00).</p>
      )}

      <Card className="!p-0 overflow-x-auto">
        <table className="w-full min-w-[860px] table-fixed border-collapse text-sm">
          <thead>
            <tr>
              <th className="w-36 px-3 py-3 text-left text-[11px] uppercase tracking-wider text-slate-400">Kasir</th>
              {days.map((d, i) => (
                <th key={d} className={`px-1 py-3 text-center text-[11px] font-bold ${d === today ? 'text-[#FF6600]' : 'text-slate-500'}`}>
                  {DAY[(i + 1) % 7]} <span className="block text-base font-extrabold text-[#001E36]">{dayNum(d)}</span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {cashiers.length === 0 && cashiersQ.data && <tr><td colSpan={8} className="px-4 py-6 text-center text-slate-500">Belum ada kasir aktif.</td></tr>}
            {cashiers.map((c) => (
              <tr key={c.id} className={`border-t border-slate-100 align-top ${rowHover}`}>
                <td className="px-3 py-2 text-sm font-bold text-[#001E36]">{c.fullName}<span className="block text-[11px] font-normal text-slate-400">@{c.username}</span></td>
                {days.map((d) => {
                  const key = `${c.id}|${d}`;
                  const list = byCell.get(key) ?? [];
                  const past = d < today;
                  const off = offBy.get(key);
                  return (
                    <td key={d} className={`px-1 py-1.5 ${d === today ? 'bg-orange-50/40' : ''}`}>
                      <div className="space-y-1">
                        {list.map((a) => {
                          const removable = !a.shiftId && a.status !== 'ABSENT' && new Date(a.endAt).getTime() > Date.now();
                          return (
                            <div key={a.id} title={`${STATUS_LABEL[a.status]}${a.note ? ` · ${a.note}` : ''}`} className={`rounded-lg border px-1.5 py-1 text-[11px] leading-tight transition duration-150 hover:shadow-sm motion-reduce:transition-none ${STATUS_CLS[a.status]}`}>
                              <div className="flex items-start justify-between gap-1">
                                <span className="font-bold">{a.name}{a.source === 'AD_HOC' ? ' ⚡' : ''}</span>
                                {removable && <button aria-label={`Batalkan ${a.name}`} className="-mt-0.5 text-sm font-bold opacity-60 transition hover:opacity-100 active:scale-90" onClick={() => void remove(a)}>×</button>}
                              </div>
                              <div className="tabular-nums">{hm(a.startAt)}–{hm(a.endAt)}</div>
                              {(a.status === 'LATE' || a.status === 'ABSENT') && <div className="font-semibold">{a.status === 'LATE' ? `telat ${a.lateMinutes} mnt` : 'tidak hadir'}</div>}
                            </div>
                          );
                        })}
                        {off && (
                          <div title={off.note ?? undefined} className="fx-fade flex items-start justify-between gap-1 rounded-lg border border-amber-300 bg-amber-100 px-1.5 py-1 text-[11px] font-bold leading-tight text-amber-800">
                            <span>{KIND_LABEL[off.kind]}{off.note && <span className="block truncate font-normal">{off.note}</span>}</span>
                            {!past && <button aria-label={`Hapus ${KIND_LABEL[off.kind]} ${c.fullName} ${d}`} className="-mt-0.5 text-sm opacity-60 transition hover:opacity-100 active:scale-90" onClick={() => void removeOff(off)}>×</button>}
                          </div>
                        )}
                        {!past && !off && templates.length > 0 && (
                          <select
                            aria-label={`Tambah jadwal ${c.fullName} tanggal ${d}`} disabled={busyCell === key} value=""
                            className="w-full cursor-pointer rounded-lg border border-dashed border-slate-300 bg-white px-1 py-1 text-[11px] text-slate-500 transition duration-150 hover:border-[#FF6600] hover:text-[#FF6600] disabled:cursor-wait motion-reduce:transition-none"
                            onChange={(e) => void add(c.id, d, e.target.value)}
                          >
                            <option value="">+ tambah</option>
                            {templates.map((t) => <option key={t.id} value={t.id}>{t.name} {t.startTime}–{t.endTime}</option>)}
                          </select>
                        )}
                      </div>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
      <p className="text-[11px] text-slate-400">⚡ = izin dadakan. Hari libur memblokir jadwal shift biasa (izin dadakan tetap bisa). Kasir hanya bisa absen dan buka shift pada jadwalnya (mulai 30 menit sebelum jam mulai). Shift yang tidak ditutup lebih dari 8 jam setelah jam selesai ditutup otomatis dan muncul di Perlu Tindakan.</p>
    </div>
  );
}
