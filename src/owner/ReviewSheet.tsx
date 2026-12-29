import { useCallback, useEffect, useId, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown, X } from 'lucide-react';
import { ApiError } from '../auth/api.ts';
import { useMedia } from '../cashier/useMedia.ts';
import { EVENT_LABEL } from '../components/VarianceDecision.tsx';
import { BackLayer } from '../nav/BackLayer.tsx';
import { useDialogFocus } from '../nav/dialogFocus.ts';
import type { OwnerActionItem } from '../types/dashboard.ts';
import { formatIDR } from '../utils/format.ts';
import { ownerApi, type ReviewDecision, type VarianceInfo } from './ownerApi.ts';

type Choice = 'fault' | 'notFault' | 'recount' | 'watch' | 'apply' | 'dismiss';
interface Option { id: Choice; title: string; text: string; field?: { label: string; required: boolean; hint?: string } }

const focusRing = 'focus-visible:outline-3 focus-visible:-outline-offset-2 focus-visible:outline-[#FF6600]';
const clock = new Intl.DateTimeFormat('id-ID', { timeZone: 'Asia/Jakarta', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
/** Spasi tanpa putus, supaya tanggal tidak terpenggal di ujung baris. */
const glue = (s: string) => s.replace(/ /g, '\u00A0');
const at = (iso: string) => glue(clock.format(new Date(iso)).replace(/,? (?=\d\d[.:]\d\d$)/, ', ').replace(':', '.'));
/** "23 Des 22:00 WIB" menjadi "23 Des, 22.00". */
const tidy = (s: string) => glue(s.replace(' WIB', '').replace(/ (\d\d):(\d\d)$/, ', $1.$2'));
const signed = (v: number) => `${v < 0 ? '−' : '+'}${formatIDR(Math.abs(v))}`;
const short = (v: number) => `${v < 0 ? 'Kurang' : 'Lebih'} ${formatIDR(Math.abs(v))}`;

/** Nama panggilan untuk kalimat; nama lengkap tetap tampil di bawah judul. */
const nick = (full: string) => {
  const first = full.trim().split(/\s+/)[0] ?? '';
  return first.length > 2 && !first.includes('.') && first.toLowerCase() !== 'kasir' ? first : full;
};
/** Rekening yang selisih menurut daftar tugas ("BRI Agen 1 kurang 20000, …"), dipakai sebelum rinciannya dimuat. */
const accountsOf = (item: OwnerActionItem) => (item.varianceDetail ?? '').split(/ (?:kurang|lebih) \d+(?:, |$)/).filter(Boolean);

function headline(item: OwnerActionItem, name: string, final: number) {
  if (item.recountStatus === 'PENDING_REVIEW') return `Hasil hitung ulang laci ${name}`;
  if (item.closeType === 'AUTO') return `${name} lupa menutup shift`;
  const accounts = accountsOf(item);
  const drawer = item.systemCash !== item.actualCash;
  const when = `saat ${name} ${item.phase === 'OPENING' ? 'buka' : 'tutup'} shift`;
  if (final === 0) return accounts.length > 1 ? `Selisih antar rekening ${when}` : `Selisih ${when}`;
  const amount = short(final).replace(/^./, (c) => c.toLowerCase());
  if (accounts.length === 1 && !drawer) return `Saldo ${accounts[0]} ${amount} ${when}`;
  if (accounts.length === 1 && item.phase !== 'OPENING') return `Uang di laci ${name} ${amount}`;
  return `Uang ${accounts.length === 1 ? 'di laci ' : ''}${amount} ${when}`;
}

/** Angka penyebab, disusun seperti hitungan: seharusnya, dihitung, lalu selisihnya. */
function Sum({ rows, total, dark }: { rows: { label: string; value: string }[]; total?: { label: string; value: string }; dark: boolean }) {
  return (
    <div>
      <dl>
        {rows.map((r, i) => (
          <div key={r.label} className={`flex flex-wrap items-baseline justify-between gap-x-3 py-2.5 text-[15px] ${i > 0 ? `border-t ${dark ? 'border-[#2B4A66]' : 'border-[#DCE3EB]'}` : ''}`}>
            <dt className={`min-w-0 break-words ${dark ? 'text-[#C4D3E1]' : ''}`}>{r.label}</dt>
            <dd className="ml-auto whitespace-nowrap font-bold tabular-nums">{r.value}</dd>
          </div>
        ))}
      </dl>
      {total && (
        <p className="-mx-5 mt-1 flex flex-wrap items-baseline justify-between gap-x-3 bg-[#FFEDE1] px-5 py-3 text-[#001E36] md:-mx-7 md:px-7 lg:-mx-8 lg:px-8">
          <span className="text-[15px] font-bold">{total.label}</span>
          <span className="ml-auto whitespace-nowrap text-xl font-extrabold tabular-nums">{total.value}</span>
        </p>
      )}
    </div>
  );
}

function Evidence({ item, info, name, final, dark }: { item: OwnerActionItem; info: VarianceInfo | null; name: string; final: number; dark: boolean }) {
  const muted = dark ? 'text-[#C4D3E1]' : 'text-slate-600';
  const p = 'mt-3 break-words text-[15px] leading-normal';
  const r = info?.recount;
  const opening = item.phase === 'OPENING';

  if (r?.status === 'PENDING_REVIEW' && r.variance !== null) {
    return (
      <>
        <Sum dark={dark} rows={[{ label: 'Menurut catatan', value: formatIDR(r.expected ?? 0) }, { label: `Dihitung ${name}`, value: formatIDR(r.actual ?? 0) }]} total={{ label: r.variance < 0 ? 'Kurang' : 'Lebih', value: formatIDR(Math.abs(r.variance)) }} />
        {r.cashierNote && <p className={p}>Kata {name}: {r.cashierNote}</p>}
      </>
    );
  }

  const recounted = r?.status === 'MATCHED' ? `Sudah dihitung ulang ${name}, dan hasilnya cocok dengan catatan.`
    : r?.status === 'DISMISSED' ? 'Hasil hitung ulang terakhir tidak dipakai.' : null;

  if (item.closeType === 'AUTO') {
    // Tidak ada hitungan saat tutup: saldo laci adalah hitungan terakhir ditambah yang tercatat sesudahnya.
    if (!info) return null;
    const { lastCount, movements } = info;
    if (info.adjusted !== 0) {
      // Hasil hitung ulang sudah dipakai: yang dibandingkan adalah catatan saat itu dan hitungan kasir.
      return (
        <Sum
          dark={dark}
          rows={r?.status === 'APPLIED' ? [{ label: 'Menurut catatan', value: formatIDR(r.expected ?? 0) }, { label: `Dihitung ulang ${name}`, value: formatIDR(r.actual ?? 0) }] : []}
          total={{ label: info.adjusted < 0 ? 'Kurang' : 'Lebih', value: formatIDR(Math.abs(info.adjusted)) }}
        />
      );
    }
    const matched = r?.status === 'MATCHED';
    return (
      <>
        <p className={`text-sm ${muted}`}>{matched ? 'Uang di laci saat dihitung ulang' : 'Uang di laci menurut catatan'}</p>
        <p className="mt-0.5 text-[28px] font-extrabold leading-tight tracking-[-.02em] tabular-nums">{formatIDR(matched ? r.actual ?? 0 : (lastCount?.amount ?? 0) + movements.net)}</p>
        {!matched && (
          <p className={p}>
            {lastCount ? `Terakhir dihitung ${lastCount.by === item.cashierName ? name : lastCount.by} ${at(lastCount.at)}. Setelah itu ` : 'Laci ini belum pernah dihitung sebelumnya. Yang tercatat: '}
            {movements.total === 0 ? 'tidak ada uang masuk atau keluar' : `uang masuk dan keluar ${movements.total} kali, total ${signed(movements.net)}`}
            {recounted ? '.' : <>, dan uangnya <b>belum dihitung lagi</b>.</>}
          </p>
        )}
        {recounted && <p className={p}>{recounted}</p>}
      </>
    );
  }

  const lines = info?.lines ?? [];
  const one = lines.length === 1 ? lines[0] : null;
  const rows = one ? [{ label: 'Seharusnya', value: formatIDR(one.expected) }, { label: `Dihitung ${name}`, value: formatIDR(one.actual) }]
    : lines.map((l) => ({ label: l.name, value: short(l.variance) }));
  if (info && info.adjusted !== 0) rows.push({ label: 'Koreksi hitung ulang', value: signed(info.adjusted) });
  const total = final === 0 ? { label: 'Total', value: lines.length > 1 ? 'Saling menutup' : 'Sudah cocok' }
    : { label: `${lines.length > 1 ? 'Total ' : ''}${final < 0 ? 'kurang' : 'lebih'}`.replace(/^./, (c) => c.toUpperCase()), value: formatIDR(Math.abs(final)) };
  const notes = lines.filter((l) => l.note);
  return (
    <>
      <Sum dark={dark} rows={rows} total={total} />
      {notes.length === 0 ? <p className={p}>{name} tidak menulis penjelasan.</p>
        : notes.map((l) => <p key={l.name} className={p}>Kata {name}{one ? '' : ` soal ${l.name}`}: {l.note}</p>)}
      {opening && <p className={p}>Selisih ini sudah ada sebelum {name} mulai, jadi belum tentu kesalahannya.</p>}
      {recounted && <p className={p}>{recounted}</p>}
    </>
  );
}

const WITH_AMOUNT = new Set(['DETECTED', 'RECOUNT_DIFFERENT', 'RECOUNT_APPLIED', 'CONFIRMED_CASHIER']);

/** Bahan pemeriksaan yang tidak selalu perlu dibaca: jejak uang laci dan semua kejadian. Terlipat sampai ditekan. */
function Trail({ item, info, dark }: { item: OwnerActionItem; info: VarianceInfo; dark: boolean }) {
  const [open, setOpen] = useState(false);
  const muted = dark ? 'text-[#C4D3E1]' : 'text-slate-600';
  const row = `flex items-baseline justify-between gap-3 border-t py-2 text-sm leading-snug ${dark ? 'border-[#2B4A66]' : 'border-[#DCE3EB]'}`;
  const time = `block text-[13px] tabular-nums ${muted}`;
  const { lastCount, movements } = info;
  return (
    <div className="mt-1.5">
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className={`-mb-2 flex min-h-11 cursor-pointer items-center gap-1.5 rounded-lg pr-2 text-sm font-bold ${focusRing} ${dark ? 'text-white' : 'text-[#00529C]'}`}>
        Riwayat<ChevronDown aria-hidden="true" className={`h-4 w-4 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && (
        <div className="fx-fade pt-2">
          <ol>
            {info.history.map((h, i) => (
              <li key={i} className={row}>
                <span className="min-w-0 break-words">
                  <span className={time}>{at(h.occurredAt)}{h.actorName && h.eventType !== 'DETECTED' && `, ${h.actorName}`}</span>
                  {h.eventType === 'DETECTED' && item.closeType === 'AUTO' ? 'Shift ditutup sistem' : EVENT_LABEL[h.eventType] ?? h.eventType}
                  {!!h.amount && WITH_AMOUNT.has(h.eventType) && `, ${short(h.amount).toLowerCase().replace('rp', 'Rp')}`}
                  {h.note && h.eventType !== 'DETECTED' && <span className={`block ${muted}`}>{h.note}</span>}
                </span>
              </li>
            ))}
          </ol>
          <h3 className="mt-4 pb-1.5 text-sm font-bold">Uang laci sebelum {item.phase === 'OPENING' ? 'buka' : 'tutup'} shift</h3>
          <ul>
            {movements.recent.map((m, i) => (
              <li key={i} className={row}><span className="min-w-0 break-words"><span className={time}>{at(m.at)}</span>{m.description}</span><span className="shrink-0 font-semibold tabular-nums">{signed(m.amount)}</span></li>
            ))}
            {movements.total > movements.recent.length && <li className={row}><span className={muted}>dan {movements.total - movements.recent.length} lagi sebelumnya</span></li>}
            <li className={row}>
              {lastCount ? <><span className="min-w-0 break-words"><span className={time}>{at(lastCount.at)}</span>Dihitung {lastCount.by}</span><span className="shrink-0 font-semibold tabular-nums">{formatIDR(lastCount.amount)}</span></>
                : <span className={muted}>Belum pernah dihitung sebelumnya</span>}
            </li>
          </ul>
        </div>
      )}
    </div>
  );
}

/** Pilihan keputusan. Akibat tiap pilihan tertulis sebelum ditekan; isiannya muncul di pilihan yang dipilih saja. */
function Choices({ title, options, value, text, busy, onPick, onText }: {
  title: string; options: Option[]; value: Choice | null; text: string; busy: boolean; onPick: (c: Choice) => void; onText: (t: string) => void;
}) {
  const id = useId();
  return (
    <fieldset disabled={busy} className="min-w-0">
      <legend className="float-left w-full px-5 pb-2.5 pt-3.5 text-[17px] font-extrabold md:hidden">{title}</legend>
      <div className="clear-both">
        {options.map((o) => {
          const on = value === o.id;
          return (
            <div key={o.id} className={`border-t border-[#DCE3EB] transition-colors md:first:border-t-0 ${on ? 'bg-[#E6F0F9]' : 'hover:bg-[#F4F8FC]'}`}>
              <label className="flex min-h-[66px] cursor-pointer items-center gap-3.5 px-5 py-2 has-[:focus-visible]:outline-3 has-[:focus-visible]:-outline-offset-2 has-[:focus-visible]:outline-[#FF6600]">
                <input type="radio" name={id} className="sr-only" checked={on} onChange={() => onPick(o.id)} />
                <span aria-hidden="true" className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full border-2 bg-white ${on ? 'border-[#00529C]' : 'border-[#8FA3B5]'}`}>{on && <span className="h-3 w-3 rounded-full bg-[#00529C]" />}</span>
                <span className="min-w-0"><span className="block break-words text-base font-bold leading-snug">{o.title}</span><span className="mt-0.5 block break-words text-[13px] leading-snug text-slate-600">{o.text}</span></span>
              </label>
              {on && o.field && (
                <div className="fx-fade px-5 pb-3.5 pl-[58px]">
                  <label htmlFor={`${id}-t`} className="mb-1.5 block text-sm font-bold">{o.field.label}</label>
                  <textarea
                    id={`${id}-t`} rows={2} maxLength={300} value={text} placeholder={o.field.hint} onChange={(e) => onText(e.target.value)}
                    onFocus={(e) => { const el = e.target; setTimeout(() => el.scrollIntoView({ block: 'center' }), 250); }}
                    className="block w-full resize-none rounded-xl border-[1.5px] border-[#8FA3B5] bg-white px-3.5 py-2.5 text-base text-[#001E36] outline-none placeholder:text-slate-500 focus:border-[#00529C] focus:ring-2 focus:ring-[#00529C]/25"
                  />
                </div>
              )}
            </div>
          );
        })}
      </div>
    </fieldset>
  );
}

interface Props {
  item: OwnerActionItem;
  /** Menyimpan keputusan. Mengembalikan pesan kesalahan, atau null bila tersimpan. */
  onDecide: (shiftId: string, decision: ReviewDecision, phase?: 'OPENING' | 'CLOSING') => Promise<string | null>;
  onClose: () => void;
  /** Dipanggil setelah hitung ulang diminta, dibatalkan, atau diputuskan, supaya data di belakangnya dimuat ulang. */
  onChanged?: () => void;
  /** Tulisan tombol untuk kembali ke tempat asal. */
  backLabel: string;
  /** Jumlah hal lain yang masih menunggu, bila dibuka dari lonceng. */
  waiting?: number;
}

/** Pop-up tinjauan: apa yang terjadi, angkanya, lalu satu keputusan. Di HP naik dari bawah, di layar lebar dua kolom. */
export function ReviewSheet({ item, onDecide, onClose, onChanged, backLabel, waiting }: Props) {
  const wide = useMedia('(min-width: 768px)');
  const shiftId = item.shiftId!;
  const phase = item.phase ?? 'CLOSING';
  const name = nick(item.cashierName);
  const auto = item.closeType === 'AUTO';

  const [info, setInfo] = useState<VarianceInfo | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [choice, setChoice] = useState<Choice | null>(null);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const close = () => { if (!busy) onClose(); };
  const { ref, onKeyDown } = useDialogFocus(close);

  const load = useCallback(() => {
    ownerApi.varianceInfo(shiftId, phase).then((i) => { setInfo(i); setLoadError(false); }).catch(() => setLoadError(true));
  }, [shiftId, phase]);
  useEffect(load, [load]);
  const status = info?.recount?.status;
  const requested = status === 'REQUESTED';
  const result = status === 'PENDING_REVIEW' ? info!.recount! : null;
  // Selama menunggu kasir, cek berkala supaya hasilnya muncul tanpa menutup pop-up.
  useEffect(() => {
    if (!requested) return;
    const t = setInterval(load, 15_000);
    return () => clearInterval(t);
  }, [requested, load]);

  const final = (item.variance ?? 0) + (info?.adjusted ?? 0);
  const reason = { label: 'Alasannya', required: true };
  const note = { label: 'Catatan (boleh kosong)', required: false };
  const options: Option[] = result
    ? [
        ...(result.stale ? [] : [{ id: 'apply' as const, title: 'Pakai hitungan ini', text: `Saldo laci ${(result.variance ?? 0) < 0 ? 'dikurangi' : 'ditambah'} ${formatIDR(Math.abs(result.variance ?? 0))}, sesuai uang aslinya.` }]),
        { id: 'dismiss', title: 'Jangan dipakai', text: 'Saldo laci tetap. Tulis alasannya.', field: reason },
      ]
    : [
        {
          id: 'fault', title: auto ? `${name} memang lupa` : final < 0 ? `Tanggungan ${name}` : `Kesalahan ${name}`, field: note,
          text: final < 0 ? `${auto ? 'Dicatat di riwayatnya. ' : ''}${formatIDR(-final)} harus diganti, dipotong dari gaji, atau Anda bebaskan nanti.`
            : `Dicatat di riwayat ${name}. ${auto ? 'Saldo laci tidak berubah.' : 'Tidak ada yang harus diganti.'}`,
        },
        { id: 'notFault', title: `Bukan kesalahan ${name}`, field: reason, text: auto ? 'Tulis alasannya, misalnya HP mati atau listrik padam.' : final < 0 ? `${name} tidak menanggungnya. Tulis alasannya.` : 'Tulis alasannya.' },
        ...(info?.canRequest ? [{ id: 'recount' as const, title: 'Minta hitung ulang laci', text: `Dihitung ${name}, lalu Anda putuskan lagi.`, field: { label: 'Pesan (boleh kosong)', required: false } }] : []),
        { id: 'watch', title: 'Pantau dulu', text: 'Belum diputuskan. Bisa dibuka lagi kapan saja.', field: note },
      ];
  const picked = options.find((o) => o.id === choice);
  const missing = !!picked?.field?.required && !text.trim();
  const label = !picked ? 'Pilih salah satu' : missing ? 'Isi alasannya dulu'
    : { fault: 'Simpan keputusan', notFault: 'Simpan keputusan', recount: 'Kirim permintaan', watch: 'Pantau dulu', apply: 'Pakai dan sesuaikan saldo', dismiss: 'Simpan, saldo tetap' }[picked.id];

  const pick = (c: Choice) => { if (c !== choice) { setChoice(c); setText(''); setError(null); } };
  async function recount(fn: () => Promise<VarianceInfo>, after?: string) {
    setBusy(true); setError(null);
    try { setInfo(await fn()); setChoice(null); setText(''); if (after) setDone(after); onChanged?.(); }
    catch (e) { setError(e instanceof ApiError ? e.message : 'Tidak dapat terhubung ke server. Coba lagi.'); load(); }
    finally { setBusy(false); }
  }
  async function submit() {
    if (!picked || missing || busy) return;
    const t = text.trim() || undefined;
    if (picked.id === 'recount') return recount(() => ownerApi.requestRecount(shiftId, phase, t), `Permintaan dikirim ke ${name}`);
    if (picked.id === 'apply' || picked.id === 'dismiss') return recount(() => ownerApi.decideRecount(result!.id, picked.id === 'apply', t));
    setBusy(true); setError(null);
    const failed = await onDecide(shiftId, {
      ...(picked.id === 'watch' ? { status: 'REVIEWED' } : { status: 'RESOLVED', outcome: picked.id === 'fault' ? 'CASHIER_FAULT' : 'NOT_CASHIER_FAULT' }), ...(t ? { note: t } : {}),
    }, item.phase);
    setBusy(false);
    if (failed) { setError(failed); load(); return; }
    setDone(picked.id === 'watch' ? 'Dipindahkan ke daftar pantauan' : picked.id === 'notFault' ? `Dicatat: bukan kesalahan ${name}`
      : final < 0 ? `Dicatat: ${formatIDR(-final)} tanggungan ${name}` : auto ? `Dicatat: ${name} lupa menutup shift` : `Dicatat: kesalahan ${name}`);
  }

  const title = headline({ ...item, recountStatus: info ? (result ? 'PENDING_REVIEW' : undefined) : item.recountStatus }, name, final);
  const who = name === item.cashierName ? '' : item.cashierName; // jangan mengulang nama yang sudah ada di judul
  const sub = result?.countedAt ? `${who && `${who}. `}Dihitung ${at(result.countedAt)}.`
    : `${who && `${who}, `}${item.shiftName ?? 'Shift'}. ${auto ? 'Ditutup sistem' : phase === 'OPENING' ? 'Dibuka' : 'Ditutup'} ${tidy(item.submittedAt)}.`;
  const question = result ? 'Pakai hitungan ini?' : 'Menurut Anda?';

  const closeBtn = (cls: string): ReactNode => (
    <button type="button" onClick={close} aria-label="Tutup" className={`flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-full transition-colors ${focusRing} ${cls}`}><X aria-hidden="true" className="h-5 w-5" /></button>
  );
  const evidence = (
    <>
      {info ? <Evidence item={item} info={info} name={name} final={final} dark={wide} />
        : loadError ? (
          <div role="alert" className="text-[15px] leading-normal">
            Rinciannya belum bisa dimuat.
            <button type="button" onClick={load} className={`ml-1 min-h-11 cursor-pointer rounded px-1 font-bold underline ${focusRing}`}>Coba lagi</button>
          </div>
        ) : <div role="status" aria-label="Memuat rincian" className="space-y-3 py-1">{[70, 100, 85].map((w) => <div key={w} className={`h-5 animate-pulse rounded ${wide ? 'bg-white/15' : 'bg-slate-200'}`} style={{ width: `${w}%` }} />)}</div>}
      {item.status === 'investigated' && !result && <p className="mt-3 break-words text-[15px] font-semibold leading-normal">Sedang Anda pantau{item.reviewNote ? `: ${item.reviewNote}` : '.'}</p>}
      {result?.stale && <p className="mt-3 text-[15px] font-semibold leading-normal">Laci sudah dihitung lagi setelah hasil ini, jadi saldonya sudah benar dan hasil ini tidak bisa dipakai.</p>}
      {info && <Trail item={item} info={info} dark={wide} />}
    </>
  );
  const main = requested ? (
    <div className="bg-[#E6F0F9] px-5 py-5 md:m-5 md:rounded-2xl">
      <h3 className="text-[17px] font-extrabold">Menunggu {name} menghitung laci</h3>
      <p className="mt-1 break-words text-[15px] leading-normal">Diminta {at(info!.recount!.requestedAt)}. Hasilnya muncul di lonceng, lalu Anda putuskan.{info!.recount!.message && ` Pesan Anda: ${info!.recount!.message}`}</p>
      <button type="button" disabled={busy} onClick={() => void recount(() => ownerApi.cancelRecount(info!.recount!.id))} className={`mt-3.5 h-[46px] cursor-pointer rounded-xl border-[1.5px] border-[#00529C] bg-white px-4 text-[15px] font-bold text-[#00529C] hover:bg-[#F4F8FC] disabled:opacity-60 ${focusRing}`}>Batalkan permintaan</button>
    </div>
  ) : (
    <>
      <Choices title={question} options={options} value={choice} text={text} busy={busy} onPick={pick} onText={setText} />
      {info && !info.canRequest && !result && info.blockedReason && <p className="border-t border-[#DCE3EB] px-5 py-3 text-[13px] leading-normal text-slate-600">{info.blockedReason}</p>}
    </>
  );
  const foot = (
    <div className="shrink-0 border-t border-[#DCE3EB] px-5 pb-[max(20px,env(safe-area-inset-bottom))] pt-3">
      {error && <p role="alert" className="mb-2.5 text-sm font-semibold text-red-700">{error}</p>}
      {requested
        ? <button type="button" onClick={close} className={`h-[54px] w-full cursor-pointer rounded-[14px] bg-[#00529C] text-base font-bold text-white hover:bg-[#003E78] ${focusRing}`}>{backLabel}</button>
        : (
          <>
            {result && <p className="mb-2.5 text-[13px] text-slate-600">Setelah ini, Anda memutuskan soal {auto ? 'lupa menutup shift' : 'selisihnya'}.</p>}
            {(choice === 'fault' || choice === 'notFault') && <p className="mb-2.5 text-[13px] text-slate-600">Keputusan ini tidak bisa diubah lagi.</p>}
            <button
              type="button" disabled={!picked || missing || busy || !info} onClick={() => void submit()}
              className={`h-[54px] w-full rounded-[14px] text-base font-extrabold transition-colors disabled:opacity-100! ${focusRing} ${!picked || missing || !info ? 'bg-[#DDE5ED] text-slate-600' : 'cursor-pointer bg-[#FF6600] text-[#001E36] hover:bg-[#FF7A1F]'}`}
            >{busy ? 'Menyimpan…' : label}</button>
          </>
        )}
    </div>
  );

  // Dirender di <body> agar tidak terkurung lapisan induk yang sedang dianimasikan.
  return createPortal(
    <div className={`fixed inset-0 z-[70] flex justify-center ${done ? 'items-center p-4' : 'items-end pt-6 md:items-center md:p-6'}`}>
      <BackLayer onBack={() => { if (busy) return false; onClose(); }} form={!done} />
      <div className="fx-backdrop absolute inset-0 bg-[#001E36]/70" onClick={close} aria-hidden="true" />
      <div
        ref={ref} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby="tinjau-judul" onKeyDown={onKeyDown}
        className={`sheet-up relative flex max-h-full w-full overflow-hidden bg-white text-[#001E36] shadow-[0_26px_60px_rgba(0,12,24,.5)] outline-none ${done ? 'max-w-[420px] rounded-3xl' : 'flex-col rounded-t-3xl md:min-h-[480px] md:max-w-[900px] md:flex-row md:rounded-3xl'}`}
      >
        {done ? (
          <div className="w-full px-[22px] pb-5 pt-7">
            <span aria-hidden="true" className="flex h-14 w-14 items-center justify-center rounded-full bg-[#00529C] text-white"><Check className="h-7 w-7" strokeWidth={2.8} /></span>
            <h2 id="tinjau-judul" role="status" className="mt-4 text-[21px] font-extrabold leading-tight">{done}</h2>
            {waiting !== undefined && <p className="mt-1.5 text-[15px] leading-normal text-slate-600">{waiting > 0 ? `Masih ada ${waiting} yang menunggu di lonceng.` : 'Tidak ada lagi yang menunggu di lonceng.'}</p>}
            <button type="button" autoFocus onClick={close} className={`mt-5 h-[54px] w-full cursor-pointer rounded-[14px] bg-[#00529C] text-base font-bold text-white hover:bg-[#003E78] ${focusRing}`}>{backLabel}</button>
          </div>
        ) : wide ? (
          <>
            <div className="w-[300px] shrink-0 overflow-y-auto overscroll-contain bg-[#001E36] p-7 text-white lg:w-[340px] lg:p-8">
              <h2 id="tinjau-judul" className="text-balance break-words text-2xl font-extrabold leading-tight lg:text-[26px]">{title}</h2>
              <p className="mb-5 mt-2 text-sm leading-normal text-[#C4D3E1]">{sub}</p>
              {evidence}
            </div>
            <div className="flex min-w-0 flex-1 flex-col">
              <div className="flex shrink-0 items-center justify-between px-5 pb-3 pt-5"><p className="text-xl font-extrabold">{requested ? 'Hitung ulang laci' : question}</p>{closeBtn('bg-[#EDF2F7] hover:bg-[#DDE6EF]')}</div>
              <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">{main}</div>
              {foot}
            </div>
          </>
        ) : (
          <>
            <div className="shrink-0 bg-[#001E36] px-5 pb-[18px] pt-[22px] text-white">
              <div className="flex justify-between gap-3">
                <h2 id="tinjau-judul" className="min-w-0 text-balance break-words text-[22px] font-extrabold leading-tight">{title}</h2>
                {closeBtn('-mr-2 -mt-2 hover:bg-white/15')}
              </div>
              <p className="mt-1.5 text-sm leading-normal text-[#C4D3E1]">{sub}</p>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
              <div className="px-5 pb-[18px] pt-4">{evidence}</div>
              {requested ? main : <div className="border-t-8 border-[#EDF2F7]">{main}</div>}
            </div>
            {foot}
          </>
        )}
      </div>
    </div>,
    document.body,
  );
}
