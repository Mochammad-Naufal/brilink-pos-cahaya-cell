/** Tanda merek aplikasi, sama dengan yang dipakai di header. Ganti isinya di sini bila logo resmi sudah ada. */
export function BrandMark({ size = 40 }: { size?: number }) {
  return (
    <div
      className="shrink-0 rounded-xl bg-[#001E36] flex items-center justify-center font-black text-white border border-slate-700/20"
      style={{ width: size, height: size, fontSize: Math.round(size * 0.38) }}
      aria-hidden="true"
    >
      <span className="text-[#FF6600]">B</span>RI
    </div>
  );
}
