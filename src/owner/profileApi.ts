import { useCallback, useEffect, useState } from 'react';
import { apiJson } from '../auth/api.ts';

export interface OwnerProfile { fullName: string; username: string; businessName: string; photo: string | null }

export const profileApi = {
  get: () => apiJson<OwnerProfile>('/owner/profile'),
  setPhoto: (image: string) => apiJson<OwnerProfile>('/owner/profile/photo', { method: 'PUT', body: { image } }),
  deletePhoto: () => apiJson<OwnerProfile>('/owner/profile/photo', { method: 'DELETE' }),
};

/** Profil Owner (nama dan foto) yang dipakai bersama oleh tombol profil di header dan halaman Pengaturan. */
export function useOwnerProfile() {
  const [profile, setProfile] = useState<OwnerProfile | null>(null);
  useEffect(() => { void profileApi.get().then(setProfile).catch(() => undefined); }, []);
  const savePhoto = useCallback(async (image: string) => setProfile(await profileApi.setPhoto(image)), []);
  const removePhoto = useCallback(async () => setProfile(await profileApi.deletePhoto()), []);
  return { profile, savePhoto, removePhoto };
}
export type OwnerProfileState = ReturnType<typeof useOwnerProfile>;
