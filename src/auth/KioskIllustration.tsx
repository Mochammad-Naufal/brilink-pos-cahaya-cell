/** Ilustrasi kios agen (gambar sendiri, tanpa merek lain) untuk panel kiri halaman login. */
export function KioskIllustration({ className = '' }: { className?: string }) {
  return (
    <svg viewBox="0 0 380 380" className={className} role="img" aria-label="Kios agen dengan kanopi oranye dan putih">
      <title>Kios agen</title>
      <g className="login-float-slow"><circle cx="320" cy="60" r="26" fill="#FF6600" /><circle cx="320" cy="60" r="17" fill="none" stroke="#001E36" strokeWidth="2.5" /></g>
      <g className="login-float"><circle cx="48" cy="52" r="14" fill="#FF6600" /><circle cx="48" cy="52" r="8" fill="none" stroke="#001E36" strokeWidth="2" /></g>
      <rect x="0" y="330" width="380" height="50" fill="#0A2D4A" />
      <rect x="60" y="150" width="260" height="180" fill="#12385A" />
      <rect x="116" y="64" width="148" height="30" rx="4" fill="#fff" />
      <text x="190" y="84" textAnchor="middle" fontSize="14" fontWeight="700" fill="#001E36" fontFamily="inherit">Cahaya Cell</text>
      <rect x="188" y="94" width="4" height="18" fill="#fff" />
      <polygon points="52,112 328,112 340,150 40,150" fill="#fff" />
      <polygon points="52,112 98,112 94,150 40,150" fill="#FF6600" />
      <polygon points="144,112 190,112 190,150 140,150" fill="#FF6600" />
      <polygon points="236,112 282,112 286,150 232,150" fill="#FF6600" />
      <rect x="40" y="150" width="300" height="6" fill="#FF6600" />
      <rect x="92" y="184" width="196" height="92" rx="4" fill="#001E36" />
      <rect x="82" y="276" width="216" height="12" rx="3" fill="#FF6600" />
      <rect x="208" y="236" width="34" height="40" rx="5" fill="#fff" />
      <path d="M217 256l6 6 11-12" fill="none" stroke="#1D9E75" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="120" cy="268" r="8" fill="#FF6600" /><circle cx="136" cy="270" r="8" fill="#FF6600" /><circle cx="128" cy="258" r="8" fill="#FF6600" />
      <rect x="170" y="196" width="40" height="3" rx="1.5" fill="#12385A" />
    </svg>
  );
}
