// Pencatat langkah browser. Tujuannya: tombol kembali bawaan HP berpindah ke halaman sebelumnya atau menutup pop-up,
// bukan langsung keluar dari web. Setiap pindah halaman dan setiap pop-up yang terbuka menjadi satu langkah.
//
// Langkah pop-up yang ditutup lewat layar tidak bisa dihapus dari browser, jadi langkah itu "kosong" dan dilompati
// otomatis saat tombol kembali ditekan. Langkah ke-0 adalah penjaga: sampai di sana, Owner diminta menekan sekali lagi.
import { useEffect, useRef, useSyncExternalStore } from 'react';

/** `prev`: halaman yang tepat di bawah halaman ini, supaya tombol Kembali di layar tahu apakah cukup mundur. */
interface Step { nav: true; i: number; path: string; overlay?: boolean; prev?: string }
export interface Layer { i: number; onBack: () => boolean | void; root: HTMLElement | null; dirty: boolean }
export type Notice = { kind: 'exit' } | { kind: 'unsaved'; discard: () => void } | null;

const EXIT_WINDOW_MS = 2500;
const cleanPath = () => window.location.pathname.replace(/\/+$/, '') || '/';

let step: Step = { nav: true, i: 0, path: '/' };
let layers: Layer[] = [];
let notice: Notice = null;
let exitTimer: ReturnType<typeof setTimeout> | undefined;
let started = false;

const pathListeners = new Set<() => void>();
const noticeListeners = new Set<() => void>();
const setNotice = (n: Notice) => { notice = n; noticeListeners.forEach((f) => f()); };

const put = (next: Step, mode: 'push' | 'replace') => {
  const moved = next.path !== step.path;
  step = next;
  window.history[mode === 'push' ? 'pushState' : 'replaceState'](next, '', next.path + (moved ? '' : window.location.search));
  if (moved) pathListeners.forEach((f) => f());
};
const isLive = (i: number) => layers.some((l) => l.i === i);

/** Kembali dari langkah penjaga ke halaman yang sedang tampil. */
function leaveGuard() {
  clearTimeout(exitTimer);
  if (notice?.kind === 'exit') setNotice(null);
  if (step.i === 0) put({ nav: true, i: 1, path: step.path }, 'push');
}

function onPop(e: PopStateEvent) {
  const to = e.state as Step | null;
  if (!to?.nav) return;
  const from = step;
  step = to;
  if (to.path !== from.path) pathListeners.forEach((f) => f());
  if (to.i >= from.i) return; // maju: pop-up lama tidak dibuka ulang

  const closing = layers.filter((l) => l.i > to.i).sort((a, b) => b.i - a.i);
  for (const layer of closing) {
    const keep = () => { layer.i = to.i + 1; put({ nav: true, i: layer.i, path: to.path, overlay: true, prev: to.prev }, 'push'); };
    if (notice?.kind === 'unsaved') { setNotice(null); keep(); return; } // kembali saat ditanya = lanjut mengisi
    if (layer.dirty) {
      keep();
      setNotice({ kind: 'unsaved', discard: () => { setNotice(null); layer.dirty = false; layer.onBack(); } });
      return;
    }
    if (layer.onBack() === false) { keep(); return; }
    layers = layers.filter((l) => l !== layer);
  }
  if (closing.length > 0 && !(to.overlay && !isLive(to.i))) return;

  // Langkah kosong (pop-up yang sudah ditutup lewat layar): lompati satu lagi supaya satu tekanan selalu terasa.
  const leftEmpty = closing.length === 0 && from.overlay && from.path === to.path;
  if (to.i > 0 && (leftEmpty || (to.overlay && !isLive(to.i)))) { window.history.back(); return; }

  if (to.i === 0) {
    setNotice({ kind: 'exit' });
    exitTimer = setTimeout(leaveGuard, EXIT_WINDOW_MS);
  }
}

function onInput(e: Event) {
  const target = e.target as HTMLElement | null;
  if (!target || (target as HTMLInputElement).type === 'search') return;
  const layer = layers.find((l) => l.root?.contains(target));
  if (layer) layer.dirty = true;
}

/** Dipanggil sekali setelah login. Setelah dimuat ulang, langkah yang tersimpan di browser dipakai lagi. */
export function startHistory(): () => void {
  const saved = window.history.state as Step | null;
  if (saved?.nav) step = { ...saved, path: cleanPath() };
  else { step = { nav: true, i: 0, path: cleanPath() }; window.history.replaceState(step, ''); }
  if (!started) {
    window.addEventListener('popstate', onPop);
    document.addEventListener('input', onInput, true);
    started = true;
  }
  leaveGuard();
  return () => {
    window.removeEventListener('popstate', onPop);
    document.removeEventListener('input', onInput, true);
    clearTimeout(exitTimer);
    layers = []; notice = null; started = false;
  };
}

export function navigate(path: string) {
  leaveGuard();
  if (path === step.path) return; // sudah di halaman itu; pop-up yang sedang terbuka menutup dirinya sendiri
  if (step.overlay) { // berpindah dari dalam pop-up: langkah pop-up dipakai ulang untuk halaman tujuan
    layers = layers.filter((l) => l.i !== step.i);
    put({ nav: true, i: step.i, path, prev: step.path }, 'replace');
  } else put({ nav: true, i: step.i + 1, path, prev: step.path }, 'push');
}

/** Tombol Kembali di layar untuk halaman di dalam halaman lain: sama dengan tombol kembali HP, tidak menambah langkah. */
export function goUp(parent: string) {
  if (step.prev === parent && step.i > 1) window.history.back();
  else put({ nav: true, i: step.i, path: parent }, 'replace'); // dibuka langsung dari alamatnya
}

/** Menutup lapisan paling atas lewat jalur yang sama dengan tombol kembali HP, termasuk pertanyaan isian yang belum disimpan. */
export const closeLayer = () => window.history.back();

/** Setelah keluar akun, alamat kembali ke awal supaya akun berikutnya tidak dibawa ke halaman orang lain. */
export function resetPath() {
  const s = window.history.state as Step | null;
  window.history.replaceState(s?.nav ? { ...s, path: '/' } : s, '', '/');
}

function openLayer(layer: Layer) {
  leaveGuard();
  if (step.overlay && !isLive(step.i)) layer.i = step.i; // pakai ulang langkah kosong
  else { layer.i = step.i + 1; put({ nav: true, i: layer.i, path: step.path, overlay: true, prev: step.prev }, 'push'); }
  layers = [...layers, layer];
}

/** Selama `open`, tombol kembali memanggil `onBack`. Mengembalikan false berarti belum boleh ditutup (mis. sedang menyimpan). */
export function useBackLayer(open: boolean, onBack: () => boolean | void, root?: { current: HTMLElement | null }) {
  const latest = useRef(onBack);
  latest.current = onBack;
  useEffect(() => {
    if (!open) return;
    const layer: Layer = { i: 0, onBack: () => latest.current(), root: root?.current?.parentElement ?? null, dirty: false };
    openLayer(layer);
    return () => {
      layers = layers.filter((l) => l !== layer);
      if (notice?.kind === 'unsaved') setNotice(null);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
}

/** Halaman aktif menurut alamat web; alamat di bawahnya (mis. /pengaturan/rekening) ikut halaman induknya. Alamat yang tidak dikenal (mis. milik peran lain) dianggap halaman awal. */
export function useRoute<T extends string>(routes: Record<T, string>, home: T): [T, (id: T) => void] {
  const path = useSyncExternalStore((f) => { pathListeners.add(f); return () => pathListeners.delete(f); }, () => step.path);
  const ids = Object.keys(routes) as T[];
  const id = ids.find((k) => routes[k] === path) ?? ids.find((k) => routes[k] !== '/' && path.startsWith(`${routes[k]}/`)) ?? home;
  return [id, (next) => navigate(routes[next] ?? routes[home])];
}

export const dismissNotice = () => setNotice(null);
export const useNotice = () => useSyncExternalStore((f) => { noticeListeners.add(f); return () => noticeListeners.delete(f); }, () => notice);
