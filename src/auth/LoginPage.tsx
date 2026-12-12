import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { ApiError, forgotPassword } from './api.ts';
import { useAuth } from './AuthContext.tsx';
import { BrandMark } from './BrandMark.tsx';
import { KioskIllustration } from './KioskIllustration.tsx';

type Variant = 'receipt' | 'plain';
type View = 'login' | 'choose' | 'cashier' | 'cashierDone' | 'owner';

const useWide = () => {
  const q = '(min-width: 640px)';
  const [wide, setWide] = useState(() => window.matchMedia(q).matches);
  useEffect(() => {
    const m = window.matchMedia(q);
    const on = () => setWide(m.matches);
    m.addEventListener('change', on);
    return () => m.removeEventListener('change', on);
  }, []);
  return wide;
};

const fieldCls = (v: Variant) =>
  v === 'receipt'
    ? 'w-full bg-transparent border-0 border-b-[1.5px] border-dashed border-slate-300 rounded-none px-0 py-2 text-sm text-[#001E36] outline-none focus:border-[#001E36]'
    : 'w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm text-[#001E36] outline-none focus:border-[#001E36] focus:ring-2 focus:ring-[#001E36]/10';

const primaryCls = (v: Variant) =>
  `w-full bg-[#001E36] text-white font-bold py-2.5 text-sm disabled:opacity-60 transition-transform active:scale-[0.99] ${v === 'receipt' ? 'rounded' : 'rounded-xl'}`;

function Field({ label, id, v, children }: { label: string; id: string; v: Variant; children: ReactNode }) {
  return (
    <div>
      <label htmlFor={id} className={`block text-slate-500 ${v === 'receipt' ? 'text-[11px]' : 'text-xs font-semibold mb-1'}`}>{label}</label>
      {children}
    </div>
  );
}

function EyeIcon({ off }: { off: boolean }) {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z" /><circle cx="12" cy="12" r="3" />
      {off && <path d="M4 4l16 16" />}
    </svg>
  );
}

function LoginForm({ v, onForgot }: { v: Variant; onForgot: () => void }) {
  const { signIn } = useAuth();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [shake, setShake] = useState(0);
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await signIn(username.trim(), password);
    } catch (err) {
      if (err instanceof ApiError && err.code === 'ACCOUNT_TEMPORARILY_LOCKED') {
        const minutes = Math.max(1, Math.ceil(Number(err.extra.retryAfterSeconds ?? 60) / 60));
        setError(`Terlalu banyak percobaan gagal. Coba lagi sekitar ${minutes} menit lagi.`);
      } else if (err instanceof ApiError && err.status === 401) {
        setError('Username atau password salah.');
      } else {
        setError('Tidak dapat terhubung ke server. Coba lagi sebentar.');
      }
      setPassword('');
      setShake((n) => n + 1);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-3.5" noValidate>
      <Field label="Username" id="login-username" v={v}>
        <input
          id="login-username" className={fieldCls(v)} value={username} onChange={(e) => setUsername(e.target.value)}
          autoComplete="username" autoCapitalize="none" spellCheck={false} required autoFocus
        />
      </Field>
      <Field label="Password" id="login-password" v={v}>
        <span className="relative block">
          <input
            id="login-password" type={show ? 'text' : 'password'} className={`${fieldCls(v)} pr-10`} value={password}
            onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" required
          />
          <button
            type="button" onClick={() => setShow((s) => !s)} aria-label={show ? 'Sembunyikan password' : 'Tampilkan password'} aria-pressed={show}
            className="absolute right-1 top-1/2 -translate-y-1/2 p-2 text-slate-500 hover:text-[#001E36]"
          >
            <EyeIcon off={show} />
          </button>
        </span>
      </Field>
      <div className="flex justify-end">
        <button type="button" onClick={onForgot} className="text-xs font-semibold text-[#0C5FA5] hover:underline">Lupa password?</button>
      </div>
      {error && <p key={shake} role="alert" className="login-shake rounded-lg bg-red-50 border border-red-200 px-3 py-2 text-sm text-red-700">{error}</p>}
      <button type="submit" disabled={busy} className={primaryCls(v)}>{busy ? 'Memproses…' : 'Masuk'}</button>
    </form>
  );
}

function Choice({ title, text, onClick, tone }: { title: string; text: string; onClick: () => void; tone: 'navy' | 'orange' }) {
  return (
    <button
      type="button" onClick={onClick}
      className="w-full text-left rounded-xl border border-slate-200 bg-white px-4 py-3 hover:border-[#001E36] transition-colors flex items-start gap-3"
    >
      <span className={`mt-0.5 h-8 w-8 shrink-0 rounded-lg flex items-center justify-center text-xs font-black ${tone === 'navy' ? 'bg-[#001E36] text-white' : 'bg-[#FF6600] text-[#001E36]'}`}>
        {title === 'Kasir' ? 'K' : 'O'}
      </span>
      <span>
        <span className="block text-sm font-bold text-[#001E36]">{title}</span>
        <span className="block text-xs text-slate-500">{text}</span>
      </span>
    </button>
  );
}

function ForgotFlow({ v, view, setView }: { v: Variant; view: Exclude<View, 'login'>; setView: (x: View) => void }) {
  const [username, setUsername] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function send(e: FormEvent) {
    e.preventDefault();
    setBusy(true); setError(null);
    try {
      await forgotPassword(username.trim());
      setView('cashierDone');
    } catch (err) {
      setError(err instanceof ApiError && err.status === 429 ? err.message : 'Tidak dapat terhubung ke server. Coba lagi sebentar.');
    } finally { setBusy(false); }
  }

  const back = (to: View, label = 'Kembali') => (
    <button type="button" onClick={() => setView(to)} className="text-xs font-semibold text-slate-500 hover:text-[#001E36]">← {label}</button>
  );

  if (view === 'choose') {
    return (
      <div className="space-y-3 fx-fade">
        <p className="text-sm text-slate-600">Anda masuk sebagai siapa?</p>
        <Choice title="Kasir" text="Owner akan diberi tahu untuk mereset password Anda." tone="orange" onClick={() => setView('cashier')} />
        <Choice title="Owner" text="Pemulihan akun Owner." tone="navy" onClick={() => setView('owner')} />
        {back('login', 'Kembali ke halaman masuk')}
      </div>
    );
  }
  if (view === 'cashier') {
    return (
      <form onSubmit={send} className="space-y-3.5 fx-fade">
        <p className="text-sm text-slate-600">Masukkan username Anda. Owner akan menerima permintaan reset dan memberi password sementara.</p>
        <Field label="Username" id="forgot-username" v={v}>
          <input id="forgot-username" className={fieldCls(v)} value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="username" autoCapitalize="none" spellCheck={false} required autoFocus />
        </Field>
        {error && <p role="alert" className="rounded-lg bg-red-50 border border-red-200 px-3 py-2 text-sm text-red-700">{error}</p>}
        <button type="submit" disabled={busy || username.trim() === ''} className={primaryCls(v)}>{busy ? 'Mengirim…' : 'Kirim permintaan'}</button>
        {back('choose')}
      </form>
    );
  }
  if (view === 'cashierDone') {
    return (
      <div className="space-y-3 fx-fade" role="status">
        <p className="text-sm font-bold text-[#001E36]">Permintaan terkirim</p>
        <p className="text-sm text-slate-600">Jika username terdaftar, Owner akan diberi tahu. Anda juga bisa memberi tahu Owner langsung. Setelah direset, masuk dengan password sementara dari Owner lalu buat password baru.</p>
        <button type="button" onClick={() => setView('login')} className={primaryCls(v)}>Kembali ke halaman masuk</button>
      </div>
    );
  }
  return (
    <div className="space-y-3 fx-fade">
      <p className="text-sm font-bold text-[#001E36]">Pemulihan akun Owner</p>
      <p className="text-sm text-slate-600">Pemulihan lewat email belum aktif. Untuk saat ini, password Owner dipulihkan oleh administrator sistem. Hubungi pengembang aplikasi.</p>
      {back('choose')}
    </div>
  );
}

const TITLES: Record<View, { h: string; s: string }> = {
  login: { h: 'Selamat datang kembali', s: 'Masuk untuk membuka laci dan mencatat transaksi.' },
  choose: { h: 'Lupa password', s: 'Pilih jenis akun Anda.' },
  cashier: { h: 'Lupa password', s: 'Minta Owner mereset password Anda.' },
  cashierDone: { h: 'Lupa password', s: 'Satu langkah lagi di sisi Owner.' },
  owner: { h: 'Lupa password', s: 'Pemulihan akun Owner.' },
};

function Content({ v }: { v: Variant }) {
  const [view, setView] = useState<View>('login');
  const t = TITLES[view];
  return (
    <div>
      <h1 className={`font-extrabold text-[#001E36] leading-tight ${v === 'receipt' ? 'text-[17px]' : 'text-[22px]'}`}>{t.h}</h1>
      <p className={`text-slate-500 ${v === 'receipt' ? 'text-xs mt-0.5 mb-4' : 'text-sm mt-1 mb-5'}`}>{t.s}</p>
      {view === 'login' ? <LoginForm v={v} onForgot={() => setView('choose')} /> : <ForgotFlow v={v} view={view} setView={setView} />}
    </div>
  );
}

/** HP: struk kertas di atas latar navy. */
function Receipt() {
  const zig = useRef('M0 0H280' + Array.from({ length: 20 }, (_, i) => `L${280 - i * 14 - 7} 9L${280 - (i + 1) * 14} 0`).join('') + 'Z');
  return (
    <div className="min-h-full bg-[#001E36] relative overflow-hidden px-4 py-6 flex justify-center">
      <svg className="absolute inset-0 w-full h-full pointer-events-none" aria-hidden="true">
        <g className="login-float-slow"><circle cx="8%" cy="92%" r="64" fill="#FF6600" /><circle cx="8%" cy="92%" r="46" fill="none" stroke="#001E36" strokeWidth="3" /></g>
        <g className="login-float"><circle cx="96%" cy="8%" r="40" fill="#FF6600" /><circle cx="96%" cy="8%" r="28" fill="none" stroke="#001E36" strokeWidth="3" /></g>
      </svg>
      <div className="relative w-full max-w-[300px] my-auto">
        <div className="bg-white px-5 pt-5 pb-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2"><BrandMark size={28} /><span className="text-[13px] font-bold text-[#001E36]">Cahaya Cell</span></div>
            <span className="text-[11px] text-slate-500">Agen BRILink</span>
          </div>
          <div className="my-3 border-t-[1.5px] border-dashed border-slate-300" />
          <Content v="receipt" />
          <div className="mt-4 mb-2 border-t-[1.5px] border-dashed border-slate-300" />
          <p className="text-center text-[11px] text-slate-500">Butuh bantuan? Hubungi Owner.</p>
        </div>
        <svg viewBox="0 0 280 9" preserveAspectRatio="none" className="block w-full h-2" aria-hidden="true"><path d={zig.current} fill="#fff" /></svg>
      </div>
    </div>
  );
}

/** Tablet dan desktop: kios di kiri, formulir di kanan. */
function Loket() {
  return (
    <div className="min-h-full grid grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
      <div className="bg-[#001E36] relative flex items-center justify-center p-6">
        <KioskIllustration className="w-full max-w-[520px] max-h-[80vh]" />
      </div>
      <div className="bg-white flex flex-col justify-between px-8 py-8 lg:px-14">
        <div className="flex items-center gap-2.5"><BrandMark size={36} /><span className="text-sm font-extrabold text-[#001E36]">BRILink POS</span></div>
        <div className="w-full max-w-sm mx-auto py-8"><Content v="plain" /></div>
        <p className="text-xs text-slate-400">Cahaya Cell · Butuh bantuan? Hubungi Owner.</p>
      </div>
    </div>
  );
}

export function LoginPage() {
  const wide = useWide();
  return wide ? <Loket /> : <Receipt />;
}
