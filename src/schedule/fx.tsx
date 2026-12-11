import { btnGhost as baseGhost, btnPrimary as basePrimary } from '../settings/ui.tsx';

const press = 'transition duration-150 ease-out hover:-translate-y-px hover:shadow-md active:translate-y-0 active:scale-[0.97] active:shadow-none disabled:hover:translate-y-0 disabled:hover:shadow-none disabled:active:scale-100 motion-reduce:transition-none motion-reduce:transform-none';

export const btnPrimary = `${basePrimary} ${press} hover:bg-[#00304f]`;
export const btnGhost = `${baseGhost} ${press} hover:border-slate-400`;
export const btnAccent = `rounded-xl bg-[#FF6600] text-white font-bold px-4 py-2 text-sm disabled:opacity-60 ${press} hover:bg-[#E55C00]`;
/** Baris/sel/kartu yang berubah halus saat disorot. */
export const rowHover = 'transition-colors duration-150 hover:bg-slate-50 motion-reduce:transition-none';

export function Spinner() {
  return <span aria-hidden className="fx-spin mr-2 inline-block h-3.5 w-3.5 rounded-full border-2 border-current border-t-transparent align-[-2px]" />;
}
