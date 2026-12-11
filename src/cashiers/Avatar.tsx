const COLORS = ['bg-sky-100 text-sky-700', 'bg-emerald-100 text-emerald-700', 'bg-violet-100 text-violet-700', 'bg-amber-100 text-amber-700', 'bg-rose-100 text-rose-700', 'bg-teal-100 text-teal-700'];
const initials = (name: string) => name.trim().split(/\s+/).slice(0, 2).map((w) => w[0]?.toUpperCase() ?? '').join('') || '?';
const hash = (s: string) => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);

/** Foto kasir bila ada, bila tidak lingkaran inisial dengan warna tetap per nama. */
export function Avatar({ name, photo, size = 36 }: { name: string; photo: string | null; size?: number }) {
  const box = { width: size, height: size };
  if (photo) return <img src={photo} alt={`Foto ${name}`} style={box} className="fx-fade shrink-0 rounded-full object-cover ring-1 ring-slate-200" draggable={false} />;
  return (
    <span style={{ ...box, fontSize: size * 0.38 }} aria-hidden className={`inline-flex shrink-0 items-center justify-center rounded-full font-extrabold ${COLORS[hash(name) % COLORS.length]}`}>
      {initials(name)}
    </span>
  );
}
