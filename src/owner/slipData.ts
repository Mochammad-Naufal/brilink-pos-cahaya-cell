import type { AttentionItem, OwnerActionItem, OwnerMonitoringItem } from '../types/dashboard.ts';
import { formatIDR } from '../utils/format.ts';
import { addDays, isoDay, longDate, todayIso } from '../utils/dates.ts';

/** Jenis hal yang menunggu keputusan Owner. Urutannya = urutan tampil di struk. */
const KINDS = ['variance', 'recount', 'password_reset', 'cashier_objection', 'open_shift', 'forgot'] as const;
export type SlipKind = (typeof KINDS)[number];

/** Judul saat satu kejadian (one), serta judul dan satuan saat beberapa dikelompokkan (many, unit). */
const LABEL: Record<SlipKind, { one: string; many: string; unit: string }> = {
  variance: { one: 'Selisih', many: 'Selisih kas', unit: 'kejadian' },
  recount: { one: 'Hasil hitung ulang laci', many: 'Hasil hitung ulang laci', unit: 'hasil' },
  password_reset: { one: 'Minta reset password', many: 'Minta reset password', unit: 'kasir' },
  cashier_objection: { one: 'Kasir keberatan', many: 'Kasir keberatan', unit: 'kali' },
  open_shift: { one: 'Shift belum ditutup', many: 'Shift belum ditutup', unit: 'shift' },
  forgot: { one: 'Lupa menutup shift', many: 'Lupa menutup shift', unit: 'kali' },
};

export interface SlipEntry {
  item: AttentionItem;
  kind: SlipKind;
  /** Judul bila berdiri sendiri, mis. "Selisih kurang Rp 50.000". */
  title: string;
  name: string;
  /** "28 Des 07:02" */
  when: string;
  /** Rincian pendek di dalam kelompok selisih, mis. "kurang Rp 50.000". */
  detail: string | null;
}

export interface SlipGroup { kind: SlipKind; title: string; entries: SlipEntry[] }

const shortVariance = (v: number) => (v === 0 ? 'antar rekening' : `${v < 0 ? 'kurang' : 'lebih'} ${formatIDR(Math.abs(v))}`);

function toEntry(item: AttentionItem, action: OwnerActionItem | undefined): SlipEntry {
  const kind: SlipKind = item.type === 'password_reset' || item.type === 'cashier_objection' ? item.type
    : item.type === 'shift' ? 'open_shift'
    : action?.recountStatus === 'PENDING_REVIEW' ? 'recount'
    : action?.closeType === 'AUTO' ? 'forgot' : 'variance';
  const detail = kind === 'variance' ? shortVariance(item.amount ?? 0) : null;
  return {
    item, kind, detail,
    title: detail ? `${LABEL.variance.one} ${detail}` : LABEL[kind].one,
    name: item.cashierName ?? '',
    when: item.timestamp.replace(' WIB', ''),
  };
}

/** Mengelompokkan hal yang menunggu keputusan; di dalam satu kelompok, yang terlama lebih dulu. */
export function buildSlip(items: AttentionItem[], actions: OwnerActionItem[]): SlipGroup[] {
  const entries = items.filter((i) => !i.resolved).map((i) => toEntry(i, actions.find((a) => `att-${a.id}` === i.id)));
  return KINDS.flatMap((kind) => {
    const own = entries.filter((e) => e.kind === kind).sort((a, b) => a.item.occurredAt.localeCompare(b.item.occurredAt));
    if (own.length === 0) return [];
    return [{ kind, entries: own, title: own.length === 1 ? own[0].title : `${LABEL[kind].many}, ${own.length} ${LABEL[kind].unit}` }];
  });
}

export const splitMonitoring = (items: OwnerMonitoringItem[]) => ({
  shifts: items.filter((m) => m.type === 'shift_status'),
  fees: items.flatMap((m) => m.specialFeeList ?? []),
});

/** Satu baris di daftar lonceng. `money` = menyangkut selisih uang, disorot oranye. */
export interface BellEntry { item: AttentionItem; title: string; by: string; day: string; time: string | null; money: boolean }

const clock = new Intl.DateTimeFormat('id-ID', { timeZone: 'Asia/Jakarta', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
const BY: Partial<Record<SlipKind, string>> = { cashier_objection: ', atas selisihnya', recount: ', perlu dicek' };

/** Isi daftar lonceng: semua hal yang menunggu keputusan, yang terbaru di atas. */
export function buildBell(groups: SlipGroup[], actions: OwnerActionItem[]): BellEntry[] {
  const today = todayIso(), yesterday = addDays(today, -1);
  return groups.flatMap((g) => g.entries).sort((a, b) => b.item.occurredAt.localeCompare(a.item.occurredAt)).map((e) => {
    const at = new Date(e.item.occurredAt), day = isoDay(at);
    const recent = day === today ? 'Hari ini' : day === yesterday ? 'Kemarin' : null;
    const phase = actions.find((a) => `att-${a.id}` === e.item.id)?.phase;
    return {
      item: e.item, money: e.kind === 'variance' || e.kind === 'recount',
      title: e.title,
      by: `${e.name}${e.kind === 'variance' ? `, saat ${phase === 'OPENING' ? 'buka' : 'tutup'} shift` : BY[e.kind] ?? ''}`,
      day: recent ?? longDate(day).slice(0, day.slice(0, 4) === today.slice(0, 4) ? 6 : undefined), time: recent ? clock.format(at) : null,
    };
  });
}

/** Tanda tiap hal: hasil hitung ulang dianggap hal baru walau selisihnya sudah pernah terlihat. */
const marks = (groups: SlipGroup[]) => groups.flatMap((g) => g.entries.map((e) => (e.kind === 'recount' ? `${e.item.id}:recount` : e.item.id)));

const storeKey = (userId: string) => `brilink.struk.${userId}`;

/** Pop-up muncul bila belum ditampilkan hari ini, atau ada hal yang belum pernah terlihat di perangkat ini. */
export function shouldShowSlip(userId: string, groups: SlipGroup[]): boolean {
  const now = marks(groups);
  if (now.length === 0) return false;
  try {
    const seen = JSON.parse(localStorage.getItem(storeKey(userId)) ?? 'null') as { day: string; ids: string[] } | null;
    return !seen || seen.day !== todayIso() || now.some((id) => !seen.ids.includes(id));
  } catch {
    return true;
  }
}

/** Mencatat di perangkat ini bahwa isi struk sudah terlihat. Bukan keputusan: tidak ada yang dikirim ke server. */
export function markSlipSeen(userId: string, groups: SlipGroup[]): void {
  try {
    localStorage.setItem(storeKey(userId), JSON.stringify({ day: todayIso(), ids: marks(groups) }));
  } catch { /* penyimpanan perangkat tidak tersedia: pop-up akan muncul lagi */ }
}
