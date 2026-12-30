import type { OwnerProfileState } from '../owner/profileApi.ts';
import { goUp, useRoute } from '../nav/history.ts';
import { AccountsTab } from './AccountsTab.tsx';
import { CommissionTab } from './CommissionTab.tsx';
import { PasswordPanel } from './PasswordPanel.tsx';
import { ProfileCard } from './ProfileCard.tsx';
import { ServicesTab } from './ServicesTab.tsx';
import { settingsApi } from './settingsApi.ts';
import { GroupTitle, StubTicket } from './ticket.tsx';
import { rupiah, useLoad } from './ui.tsx';

/** Tiap halaman punya alamat sendiri, supaya tombol kembali HP mundur satu halaman dan muat ulang tidak kembali ke awal. */
const PATH = {
  front: '/pengaturan', services: '/pengaturan/layanan', accounts: '/pengaturan/rekening', commission: '/pengaturan/komisi', security: '/pengaturan/keamanan',
};
type PageId = keyof typeof PATH;
const back = () => goUp(PATH.front);

/** Pengaturan Owner: profil di tengah, daftar menu berbentuk karcis di bawahnya. Potongan kanannya berisi keadaan saat ini. */
export function SettingsView({ profile, fallbackName }: { profile: OwnerProfileState; fallbackName: string }) {
  const [page, open] = useRoute<PageId>(PATH, 'front');
  if (page === 'services') return <ServicesTab onBack={back} />;
  if (page === 'accounts') return <AccountsTab onBack={back} />;
  if (page === 'commission') return <CommissionTab onBack={back} />;
  if (page === 'security') return <PasswordPanel onBack={back} />;
  return <Front profile={profile} fallbackName={fallbackName} open={open} />;
}

function Front({ profile, fallbackName, open }: { profile: OwnerProfileState; fallbackName: string; open: (p: PageId) => void }) {
  const services = useLoad(settingsApi.services).data;
  const accounts = useLoad(settingsApi.accounts).data;
  const commission = useLoad(settingsApi.commission).data;
  // Selama angka dimuat (atau gagal dimuat), potongan karcis tetap terisi dan menunya tetap bisa dibuka.
  const stub = (value: string | null, unit: string) => (value === null ? { value: 'Buka' } : { value, unit });
  return (
    <div className="mx-auto w-full max-w-xl space-y-5 pb-6">
      <ProfileCard state={profile} fallbackName={fallbackName} />
      <section className="fx-fade space-y-2.5">
        <GroupTitle>Operasional</GroupTitle>
        <StubTicket name="Layanan dan fee" hint="Tarif untuk pelanggan" {...stub(services && String(services.filter((s) => s.isActive).length), 'layanan')} onClick={() => open('services')} />
        <StubTicket name="Rekening dan kas" hint="Bank, dompet digital, laci" {...stub(accounts && String(accounts.filter((a) => a.isActive).length), 'tempat uang')} onClick={() => open('accounts')} />
        <StubTicket name="Komisi BRI" hint="Komisi dari BRI" {...stub(commission && rupiah(commission.pending), 'belum cair')} onClick={() => open('commission')} />
      </section>
      <section className="fx-fade space-y-2.5">
        <GroupTitle>Akun</GroupTitle>
        <StubTicket name="Keamanan" hint="Password akun Anda" value="Ganti" unit="password" onClick={() => open('security')} />
      </section>
    </div>
  );
}
