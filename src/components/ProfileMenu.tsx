import { useEffect, useRef, useState } from 'react';
import { LogOut, UserRound } from 'lucide-react';
import { Avatar } from '../cashiers/Avatar.tsx';

/** Tombol profil di pojok kanan atas: foto Owner, lalu menu berisi Profil dan pengaturan serta Keluar. */
export function ProfileMenu({ name, photo, onOpenProfile, onSignOut }: {
  name: string; photo: string | null; onOpenProfile: () => void; onSignOut: () => void;
}) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const click = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', click);
    document.addEventListener('keydown', key);
    return () => { document.removeEventListener('mousedown', click); document.removeEventListener('keydown', key); };
  }, [open]);
  const item = 'flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-sm font-semibold text-slate-700 hover:bg-slate-50';
  return (
    <div ref={box} className="relative shrink-0">
      <button
        type="button" onClick={() => setOpen((v) => !v)} aria-haspopup="menu" aria-expanded={open} aria-label="Menu profil"
        className="block cursor-pointer rounded-full ring-2 ring-white outline-none focus-visible:ring-[#00529C]"
      >
        <Avatar name={name} photo={photo} size={36} />
      </button>
      {open && (
        <div role="menu" className="fx-fade absolute right-0 top-full z-50 mt-2 w-56 rounded-2xl border border-slate-200 bg-white p-1.5 shadow-xl">
          <div className="border-b border-slate-100 px-3 py-2">
            <p className="truncate text-sm font-extrabold text-[#001E36]">{name}</p>
            <p className="text-xs text-slate-500">Owner</p>
          </div>
          <button role="menuitem" className={`${item} mt-1`} onClick={() => { setOpen(false); onOpenProfile(); }}><UserRound className="h-4 w-4 text-slate-400" />Profil dan pengaturan</button>
          <button role="menuitem" className={item} onClick={() => { setOpen(false); onSignOut(); }}><LogOut className="h-4 w-4 text-slate-400" />Keluar</button>
        </div>
      )}
    </div>
  );
}
