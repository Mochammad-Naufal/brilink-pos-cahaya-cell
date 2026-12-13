import { useState } from 'react';
import { Avatar } from '../cashiers/Avatar.tsx';
import { PhotoCropper } from '../cashiers/PhotoCropper.tsx';
import { BottomSheet } from '../cashier/BottomSheet.tsx';
import type { OwnerProfileState } from '../owner/profileApi.ts';
import { btnGhost, btnPrimary, ErrorNote, errorText } from './ui.tsx';

/** Bagian atas Pengaturan: foto, nama, dan peran Owner. Foto diubah lewat sheet pemotong 256 px. */
export function ProfileCard({ state, fallbackName }: { state: OwnerProfileState; fallbackName: string }) {
  const { profile, savePhoto, removePhoto } = state;
  const name = profile?.fullName ?? fallbackName;
  const [open, setOpen] = useState(false);
  const [image, setImage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function run(fn: () => Promise<void>) {
    setBusy(true); setError(null);
    try { await fn(); setOpen(false); setImage(null); } catch (e) { setError(errorText(e)); } finally { setBusy(false); }
  }

  return (
    <section className="flex flex-col items-center px-4 pb-1 pt-2 text-center fx-fade">
      <Avatar name={name} photo={profile?.photo ?? null} size={96} />
      <button type="button" onClick={() => { setOpen(true); setImage(null); setError(null); }} className="mt-3 text-sm font-bold text-[#00529C] hover:underline">
        {profile?.photo ? 'Ubah foto' : 'Tambah foto'}
      </button>
      <h2 className="mt-2 text-xl font-extrabold tracking-tight text-[#001E36]">{name}</h2>
      <p className="text-sm text-slate-500">Owner{profile?.businessName ? ` · ${profile.businessName}` : ''}</p>
      {open && (
        <BottomSheet title="Foto profil" onClose={() => (busy ? undefined : setOpen(false))}>
          <div className="space-y-4 text-left">
            <PhotoCropper onChange={setImage} disabled={busy} />
            <ErrorNote text={error} />
            <div className="flex flex-wrap gap-2">
              <button className={`${btnPrimary} flex-1 py-3`} disabled={busy || !image} onClick={() => void run(() => savePhoto(image!))}>{busy ? 'Menyimpan…' : 'Simpan foto'}</button>
              {profile?.photo && <button className={`${btnGhost} py-3`} disabled={busy} onClick={() => void run(removePhoto)}>Hapus foto</button>}
            </div>
          </div>
        </BottomSheet>
      )}
    </section>
  );
}
