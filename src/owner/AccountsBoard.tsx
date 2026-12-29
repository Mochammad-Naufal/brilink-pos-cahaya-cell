import { useState } from 'react';
import { createPortal } from 'react-dom';
import { ChevronDown, X } from 'lucide-react';
import type { OperationalAccount } from '../types/dashboard.ts';
import { BackLayer } from '../nav/BackLayer.tsx';
import { useDialogFocus } from '../nav/dialogFocus.ts';
import { formatIDR } from '../utils/format.ts';

const COLORS = ['#00529C', '#5A9BD0', '#A9CDEB', '#FF6600', '#FFB37F', '#8A9BAC'];
/** "22 Des 22:27 WIB" menjadi "22.27". */
const clock = (s: string) => s.slice(7, 12).replace(':', '.');
const signed = (v: number) => `${v < 0 ? '−' : '+'}${formatIDR(Math.abs(v))}`;

/** Bagian pita saldo. Lebih dari enam rekening: yang terkecil digabung supaya tetap terbaca. */
function bandParts(accounts: OperationalAccount[]) {
  const filled = accounts.map((a, i) => ({ value: Math.max(0, a.balance), color: colorOf(i) })).filter((p) => p.value > 0);
  if (accounts.length <= COLORS.length) return filled;
  const rest = filled.slice(COLORS.length - 1).reduce((s, p) => s + p.value, 0);
  return [...filled.slice(0, COLORS.length - 1), ...(rest > 0 ? [{ value: rest, color: COLORS[COLORS.length - 1] }] : [])];
}
const colorOf = (i: number) => COLORS[Math.min(i, COLORS.length - 1)];

function AccountRow({ account, color, total }: { account: OperationalAccount; color: string; total: number }) {
  const [open, setOpen] = useState(false);
  const share = total > 0 ? (Math.max(0, account.balance) / total) * 100 : 0;
  return (
    <li className={`border-b border-slate-200 transition-colors last:border-b-0 ${open ? 'bg-[#F0F6FB]' : ''}`}>
      <button
        type="button" aria-expanded={open} onClick={() => setOpen(!open)}
        className="flex min-h-[74px] w-full cursor-pointer items-center gap-2.5 px-4 py-2.5 text-left hover:bg-[#F0F6FB] min-[390px]:gap-3 min-[390px]:px-5 focus-visible:outline-3 focus-visible:-outline-offset-2 focus-visible:outline-[#FF6600] md:px-6"
      >
        <span aria-hidden="true" className="mt-[7px] h-3 w-3 shrink-0 self-start rounded-[3px]" style={{ background: color }} />
        <span className="flex min-w-0 flex-1 items-center justify-between gap-x-2.5">
          <span className="min-w-0"><span className="block break-words text-base font-bold leading-snug">{account.accountType}</span><span className="mt-0.5 block text-[13px] text-slate-600">{account.lastAt ? <>Terakhir {account.lastAt.slice(0, 6)}<span className="max-[389px]:hidden"> {clock(account.lastAt)}</span></> : 'Belum ada mutasi'}</span></span>
          <span className="shrink-0 text-right tabular-nums"><span className="block whitespace-nowrap text-base font-extrabold min-[390px]:text-[17px] leading-snug">{formatIDR(account.balance)}</span><span className="mt-0.5 block text-[13px] text-slate-600">{share > 0 && share < 1 ? 'kurang dari 1' : Math.round(share)}%</span></span>
        </span>
        <ChevronDown aria-hidden="true" className={`h-[18px] w-[18px] shrink-0 text-slate-600 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && (
        <div className="fx-fade pb-2.5 pl-[38px] pr-4 min-[390px]:pl-11 min-[390px]:pr-5 md:pl-12 md:pr-6">
          {account.recent.length === 0 && <p className="border-t border-[#D3DFEA] py-3 text-sm text-slate-600">Belum ada mutasi di rekening ini.</p>}
          <ul>
            {account.recent.map((m) => (
              <li key={m.id} className="grid min-h-[50px] grid-cols-[54px_minmax(0,1fr)_auto] items-center gap-2 border-t border-[#D3DFEA] py-1.5">
                <span className="text-[13px] tabular-nums text-slate-600">{m.at.slice(0, 6)}</span>
                <span className="min-w-0 break-words text-sm font-semibold leading-snug">{m.description}{m.fee > 0 && <span className="mt-px block text-xs font-normal text-slate-600">sudah dipotong fee {formatIDR(m.fee)}</span>}</span>
                <span className="text-right tabular-nums"><span className={`block whitespace-nowrap text-sm font-extrabold ${m.amount < 0 ? '' : 'text-[#0B6B45]'}`}>{signed(m.amount)}</span>{m.balance !== null && <span className="mt-px block whitespace-nowrap text-xs text-slate-600">{formatIDR(m.balance)}</span>}</span>
              </li>
            ))}
          </ul>
          {account.number && <p className="border-t border-[#D3DFEA] pt-2.5 text-[13px] text-slate-600">No. rekening <span className="font-semibold tabular-nums text-[#001E36]">{account.number}</span></p>}
        </div>
      )}
    </li>
  );
}

const NOTE = 'Saldo menurut catatan aplikasi. Cocokkan dengan m-banking secara berkala.';

/** Pop-up Rekening Operasional: total, pita pembagian saldo, dan tiga transaksi terakhir tiap rekening. */
export function AccountsBoard({ accounts, onClose, onOpenMutations }: { accounts: OperationalAccount[]; onClose: () => void; onOpenMutations: () => void }) {
  const { ref, onKeyDown } = useDialogFocus(onClose);
  const total = accounts.reduce((s, a) => s + a.balance, 0);
  const shareBase = accounts.reduce((s, a) => s + Math.max(0, a.balance), 0);
  const close = (cls: string) => (
    <button type="button" onClick={onClose} aria-label="Tutup" className={`h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-full transition-colors focus-visible:outline-3 focus-visible:-outline-offset-2 focus-visible:outline-[#FF6600] ${cls}`}><X aria-hidden="true" className="h-5 w-5" /></button>
  );
  const all = (cls: string) => <button type="button" onClick={onOpenMutations} className={`w-full cursor-pointer rounded-[14px] text-[15px] transition-colors focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-[#FF6600] ${cls}`}>Lihat semua mutasi</button>;

  return createPortal(
    <div className="fixed inset-0 z-[70] flex items-center justify-center p-4 md:p-6">
      <BackLayer onBack={onClose} form={false} />
      <div className="fx-backdrop absolute inset-0 bg-[#001E36]/70" onClick={onClose} aria-hidden="true" />
      <div
        ref={ref} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby="rekening-judul" onKeyDown={onKeyDown}
        className="bell-drop relative flex max-h-full w-full max-w-[440px] flex-col overflow-hidden rounded-3xl bg-white text-[#001E36] shadow-[0_26px_60px_rgba(0,12,24,.5)] outline-none md:max-w-[900px] md:flex-row"
      >
        <div className="flex shrink-0 flex-col bg-[#001E36] px-5 pb-5 pt-[22px] text-white md:w-[290px] md:p-7 lg:w-[340px] lg:p-8">
          <div className="flex items-start justify-between gap-3">
            <h2 id="rekening-judul" className="text-base font-semibold md:text-[17px]">Rekening operasional</h2>
            {close('-mr-2 -mt-2.5 flex text-white hover:bg-white/15 md:hidden')}
          </div>
          <p className="mt-1 whitespace-nowrap text-[clamp(28px,9.5vw,38px)] font-extrabold leading-tight tracking-[-.03em] tabular-nums md:mt-2 md:text-[32px] lg:text-[38px]">{formatIDR(total)}</p>
          <p className="mb-8 mt-3.5 hidden text-sm leading-relaxed text-[#C4D3E1] md:block">{NOTE}</p>
          {all('mt-auto hidden h-[50px] bg-[#FF6600] font-extrabold text-[#001E36] hover:bg-[#FF7A1F] md:block')}
        </div>

        {/* Pita saldo: mendatar di HP, tegak di layar lebar. Warnanya sama dengan kotak kecil di tiap baris. */}
        <div role="img" aria-label="Pembagian saldo tiap rekening" className="flex h-3.5 shrink-0 gap-[3px] pt-[3px] md:h-auto md:w-3.5 md:flex-col md:py-[3px] md:pl-[3px] md:pt-[3px]">
          {shareBase > 0 ? bandParts(accounts).map((p) => <span key={p.color} style={{ flex: `${p.value} 0 3px`, background: p.color }} />) : <span className="flex-1 bg-slate-200" />}
        </div>

        <div className="flex min-h-0 min-w-0 flex-1 flex-col md:min-h-[380px]">
          <div className="hidden justify-end px-4 pt-3 md:flex">{close('flex bg-[#EDF2F7] text-[#001E36] hover:bg-[#DDE6EF]')}</div>
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
            {accounts.length === 0
              ? <p className="px-5 py-8 text-sm text-slate-600 md:px-6">Belum ada rekening. Tambahkan di Pengaturan, bagian Rekening dan kas.</p>
              : <ul>{accounts.map((a, i) => <AccountRow key={a.id} account={a} color={colorOf(i)} total={shareBase} />)}</ul>}
          </div>
          <div className="shrink-0 border-t border-slate-200 px-5 pb-5 pt-3.5 md:hidden">
            <p className="mb-3.5 text-[13px] leading-normal text-slate-600">{NOTE}</p>
            {all('h-[52px] bg-[#00529C] font-bold text-white hover:bg-[#003E78]')}
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}
