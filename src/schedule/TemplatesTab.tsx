import { useState, type FormEvent } from 'react';
import { Badge, Card, ErrorNote, errorText, Field, inputCls, useLoad } from '../settings/ui.tsx';
import { btnGhost, btnPrimary, Spinner } from './fx.tsx';
import { scheduleApi, type ShiftTemplate } from './scheduleApi.ts';

function TemplateRow({ t, onChanged, compact }: { t: ShiftTemplate; onChanged: () => void; compact?: boolean }) {
  const [edit, setEdit] = useState(false);
  const [name, setName] = useState(t.name);
  const [start, setStart] = useState(t.startTime);
  const [end, setEnd] = useState(t.endTime);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function run(fn: () => Promise<unknown>) {
    setBusy(true); setError(null);
    try { await fn(); setEdit(false); onChanged(); } catch (e) { setError(errorText(e)); } finally { setBusy(false); }
  }
  return (
    <div className={`border-t border-slate-100 py-3 ${t.isActive ? '' : 'opacity-60'}`}>
      {edit ? (
        <div className={`grid gap-2 ${compact ? 'grid-cols-2' : 'sm:grid-cols-[1fr_8rem_8rem_auto] sm:items-end'}`}>
          <div className={compact ? 'col-span-2' : ''}><Field label="Nama shift"><input className={inputCls} value={name} maxLength={40} onChange={(e) => setName(e.target.value)} /></Field></div>
          <Field label="Mulai"><input className={inputCls} type="time" value={start} onChange={(e) => setStart(e.target.value)} /></Field>
          <Field label="Selesai"><input className={inputCls} type="time" value={end} onChange={(e) => setEnd(e.target.value)} /></Field>
          <div className={`flex gap-2 ${compact ? 'col-span-2' : ''}`}>
            <button className={btnPrimary} disabled={busy} onClick={() => run(() => scheduleApi.updateTemplate(t.id, { name, startTime: start, endTime: end }))}>Simpan</button>
            <button className={btnGhost} onClick={() => { setEdit(false); setName(t.name); setStart(t.startTime); setEnd(t.endTime); }}>Batal</button>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="font-bold text-[#001E36]">
            {t.name} <span className="font-normal text-slate-500">{t.startTime}–{t.endTime}{t.crossesMidnight ? ' (lewat tengah malam)' : ''}</span>{' '}
            {!t.isActive && <Badge tone="slate">Nonaktif</Badge>}
          </p>
          <div className="flex gap-2">
            <button className={btnGhost} onClick={() => setEdit(true)}>Ubah</button>
            <button className={btnGhost} disabled={busy} onClick={() => run(() => scheduleApi.updateTemplate(t.id, { isActive: !t.isActive }))}>{t.isActive ? 'Nonaktifkan' : 'Aktifkan'}</button>
          </div>
        </div>
      )}
      <ErrorNote text={error} />
    </div>
  );
}

export function TemplatesTab({ onChanged, compact = false }: { onChanged: () => void; compact?: boolean }) {
  const { data, error, reload } = useLoad(() => scheduleApi.templates());
  const [name, setName] = useState('');
  const [start, setStart] = useState('07:00');
  const [end, setEnd] = useState('14:00');
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true); setFormError(null);
    try {
      await scheduleApi.createTemplate({ name, startTime: start, endTime: end });
      setName('');
      await reload(); onChanged();
    } catch (err) { setFormError(errorText(err)); } finally { setBusy(false); }
  }
  const changed = () => { void reload(); onChanged(); };

  return (
    <div className="space-y-4">
      <Card>
        <h2 className="text-sm font-extrabold text-[#001E36]">Template Shift</h2>
        <p className="mt-1 text-xs text-slate-500">Jam kerja yang dipakai saat menjadwalkan kasir. Mengubah template tidak mengubah jadwal yang sudah dibuat. Jam selesai lebih kecil dari jam mulai berarti shift melewati tengah malam.</p>
        <ErrorNote text={error} />
        <div className="mt-3">
          {!data && !error && <p className="text-sm text-slate-500">Memuat…</p>}
          {data?.length === 0 && <p className="text-sm text-slate-500">Belum ada template. Buat dulu di bawah, misalnya Shift 1 07:00–14:00.</p>}
          {data?.map((t) => <TemplateRow key={`${t.id}-${t.name}-${t.startTime}-${t.endTime}-${t.isActive}`} t={t} onChanged={changed} compact={compact} />)}
        </div>
      </Card>
      <Card>
        <form className={`grid gap-2 ${compact ? 'grid-cols-2' : 'sm:grid-cols-[1fr_8rem_8rem_auto] sm:items-end'}`} onSubmit={submit}>
          <div className={compact ? 'col-span-2' : ''}><Field label="Nama shift baru"><input className={inputCls} value={name} maxLength={40} placeholder="mis. Shift 1" onChange={(e) => setName(e.target.value)} required /></Field></div>
          <Field label="Mulai"><input className={inputCls} type="time" value={start} onChange={(e) => setStart(e.target.value)} required /></Field>
          <Field label="Selesai"><input className={inputCls} type="time" value={end} onChange={(e) => setEnd(e.target.value)} required /></Field>
          <button className={`${btnPrimary} ${compact ? 'col-span-2' : ''}`} disabled={busy}>{busy && <Spinner />}{busy ? 'Menyimpan…' : 'Tambah shift'}</button>
        </form>
        <ErrorNote text={formError} />
      </Card>
    </div>
  );
}
