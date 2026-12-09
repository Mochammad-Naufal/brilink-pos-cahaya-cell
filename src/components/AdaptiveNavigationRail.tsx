import React, { useState, useRef, useEffect, useCallback } from 'react';
import { 
  LayoutGrid, 
  CreditCard, 
  FileText, 
  Settings, 
  LogOut, 
  X,
  ChevronRight,
  Users,
  Landmark,
  History,
  TrendingUp,
  CalendarClock,
} from 'lucide-react';

export interface NavItem {
  id: string;
  label: string;
  shortLabel?: string;
  icon: React.ReactNode;
  badge?: string;
}

interface NavGroup {
  groupLabel: string;
  items: NavItem[];
}

interface AdaptiveNavigationRailProps {
  activeNav: string;
  onNavChange: (id: string) => void;
  isMobileOpen: boolean;
  onMobileClose: () => void;
  onLogout: () => void;
}

export const AdaptiveNavigationRail: React.FC<AdaptiveNavigationRailProps> = ({
  activeNav,
  onNavChange,
  isMobileOpen,
  onMobileClose,
  onLogout,
}) => {
  // Desktop expansion states
  const [isExpanded, setIsExpanded] = useState(false);
  const [labelsVisible, setLabelsVisible] = useState(false);

  // Debounce & timing refs
  const enterTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const leaveTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const labelTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const railRef = useRef<HTMLElement | null>(null);

  // =========================================================================
  // STRUKTUR NAVIGASI OWNER — BRILINK POS
  // Dikelompokkan sesuai fungsi bisnis: Utama, Operasional, Manajemen Bisnis, Administrasi
  // =========================================================================

  const navGroups: NavGroup[] = [
    {
      groupLabel: 'Utama',
      items: [
        {
          id: 'dashboard',
          label: 'Dashboard',
          icon: <LayoutGrid className="w-5 h-5 stroke-[2.2]" />,
        },
      ],
    },
    {
      groupLabel: 'Operasional',
      items: [
        {
          id: 'transactions',
          label: 'Transaksi',
          icon: <FileText className="w-5 h-5 stroke-[2.2]" />,
        },
        {
          id: 'reports',
          label: 'Laporan Kas',
          icon: <CreditCard className="w-5 h-5 stroke-[2.2]" />,
        },
        {
          id: 'cashiers',
          label: 'Manajemen Kasir',
          icon: <Users className="w-5 h-5 stroke-[2.2]" />,
        },
        {
          id: 'schedule',
          label: 'Jadwal & Absensi',
          icon: <CalendarClock className="w-5 h-5 stroke-[2.2]" />,
        },
      ],
    },
    {
      groupLabel: 'Manajemen Bisnis',
      items: [
        {
          id: 'analytics',
          label: 'Performa Bisnis',
          icon: <TrendingUp className="w-5 h-5 stroke-[2.2]" />,
        },
        {
          id: 'finance',
          label: 'Manajemen Keuangan',
          icon: <Landmark className="w-5 h-5 stroke-[2.2]" />,
          badge: 'Segera',
        },
      ],
    },
    {
      groupLabel: 'Administrasi',
      items: [
        {
          id: 'activity',
          label: 'Riwayat Aktivitas',
          icon: <History className="w-5 h-5 stroke-[2.2]" />,
          badge: 'Segera',
        },
        {
          id: 'settings',
          label: 'Pengaturan',
          icon: <Settings className="w-5 h-5 stroke-[2.2]" />,
        },
      ],
    },
  ];

  // Bottom utility items (non-navigational)
  const utilityNavItems: NavItem[] = [
    {
      id: 'logout',
      label: 'Keluar',
      icon: <LogOut className="w-5 h-5 stroke-[2.2]" />,
    },
  ];

  // Cleanup all pending timeouts on unmount
  useEffect(() => {
    return () => {
      if (enterTimeoutRef.current) clearTimeout(enterTimeoutRef.current);
      if (leaveTimeoutRef.current) clearTimeout(leaveTimeoutRef.current);
      if (labelTimeoutRef.current) clearTimeout(labelTimeoutRef.current);
    };
  }, []);

  // Handle cursor entering rail area (80ms delay, labels appear 25ms after expansion starts)
  const handleMouseEnter = useCallback(() => {
    if (leaveTimeoutRef.current) {
      clearTimeout(leaveTimeoutRef.current);
      leaveTimeoutRef.current = null;
    }

    if (!isExpanded && !enterTimeoutRef.current) {
      enterTimeoutRef.current = setTimeout(() => {
        setIsExpanded(true);
        enterTimeoutRef.current = null;

        // Label starts appearing ~25ms after panel movement begins
        labelTimeoutRef.current = setTimeout(() => {
          setLabelsVisible(true);
          labelTimeoutRef.current = null;
        }, 25);
      }, 80);
    }
  }, [isExpanded]);

  // Handle cursor leaving rail area (100ms tolerance to prevent flickering)
  const handleMouseLeave = useCallback(() => {
    if (enterTimeoutRef.current) {
      clearTimeout(enterTimeoutRef.current);
      enterTimeoutRef.current = null;
    }
    if (labelTimeoutRef.current) {
      clearTimeout(labelTimeoutRef.current);
      labelTimeoutRef.current = null;
    }

    if (leaveTimeoutRef.current) clearTimeout(leaveTimeoutRef.current);

    leaveTimeoutRef.current = setTimeout(() => {
      setLabelsVisible(false);
      setIsExpanded(false);
      leaveTimeoutRef.current = null;
    }, 100);
  }, []);

  // Keyboard accessibility: keep open while any item inside has focus
  const handleFocusCapture = useCallback(() => {
    if (leaveTimeoutRef.current) {
      clearTimeout(leaveTimeoutRef.current);
      leaveTimeoutRef.current = null;
    }
    setIsExpanded(true);
    setLabelsVisible(true);
  }, []);

  const handleBlurCapture = useCallback((e: React.FocusEvent) => {
    // If focus moves outside the rail, close after tolerance
    if (!railRef.current?.contains(e.relatedTarget as Node)) {
      if (leaveTimeoutRef.current) clearTimeout(leaveTimeoutRef.current);
      leaveTimeoutRef.current = setTimeout(() => {
        setLabelsVisible(false);
        setIsExpanded(false);
        leaveTimeoutRef.current = null;
      }, 100);
    }
  }, []);

  // Close on Escape key
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setLabelsVisible(false);
        setIsExpanded(false);
        onMobileClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onMobileClose]);

  // Handle item click
  const handleItemClick = (id: string) => {
    // Items with 'Segera' badge are upcoming features
    const comingSoonIds = ['finance', 'activity'];
    if (comingSoonIds.includes(id)) {
      alert(`Fitur "${navGroups.flatMap(g => g.items).find(i => i.id === id)?.label}" akan tersedia pada pembaruan berikutnya.`);
    } else if (id === 'logout') {
      onLogout();
    } else {
      onNavChange(id);
    }
    onMobileClose();
  };

  return (
    <>
      {/* =========================================================================
          1. DESKTOP ADAPTIVE FLOATING RAIL (>= md)
          - Structural spacer reserves 76px to prevent content shifting
          - Floating panel expands from 76px to 280px over content as an overlay
          ========================================================================= */}
      <div className="hidden md:block w-[76px] shrink-0 self-stretch relative z-40 select-none">
        {/* Subtle 5% scrim overlay when expanded over content */}
        <div 
          className={`fixed inset-0 bg-slate-900/[0.05] pointer-events-none transition-opacity duration-150 z-30 ${
            isExpanded ? 'opacity-100' : 'opacity-0'
          }`}
          aria-hidden="true"
        />

        <aside
          ref={railRef}
          onMouseEnter={handleMouseEnter}
          onMouseLeave={handleMouseLeave}
          onFocusCapture={handleFocusCapture}
          onBlurCapture={handleBlurCapture}
          className={`sticky top-4 z-40 bg-white/95 backdrop-blur-[12px] border border-slate-200/90 rounded-3xl p-2.5 flex flex-col shadow-[0_12px_36px_-6px_rgba(0,30,54,0.12),0_4px_12px_rgba(0,30,54,0.04)] transition-[width] duration-150 ease-[cubic-bezier(0.16,1,0.3,1)] motion-reduce:transition-none overflow-hidden ${
            isExpanded ? 'w-[308px]' : 'w-[76px]'
          }`}
          style={{ maxHeight: 'calc(100dvh - 8.5rem)' }}
          aria-label="Navigasi Utama Rail"
        >
          {/* Menu Utama Terkelompok (Scrollable jika layar pendek) */}
          <div className="flex-1 overflow-y-auto overflow-x-hidden no-scrollbar flex flex-col gap-1 w-full pr-0.5">
            {navGroups.map((group, groupIdx) => (
              <div key={group.groupLabel} className="flex flex-col">
                {/* Group divider label (hanya terlihat saat expanded) */}
                {groupIdx > 0 && (
                  <div className={`mx-2 transition-all duration-120 overflow-hidden ${labelsVisible ? 'mt-2.5 mb-1 opacity-100 h-auto' : 'my-1 opacity-0 h-1 border-t border-slate-100'}`}>
                    <span className="text-[9px] font-black uppercase tracking-widest text-slate-400 px-1 whitespace-nowrap block">
                      {group.groupLabel}
                    </span>
                  </div>
                )}
                <div className="space-y-0.5">
                  {group.items.map((item) => {
                    const isActive = activeNav === item.id;
                    const isComingSoon = ['finance', 'activity', 'settings'].includes(item.id);
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => handleItemClick(item.id)}
                        className={`group relative w-full h-[44px] min-h-[44px] px-2 flex items-center rounded-2xl transition-colors duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00529C] focus-visible:ring-offset-2 ${
                          isActive
                            ? 'bg-[#001E36] text-white shadow-xs'
                            : isComingSoon
                            ? 'text-slate-400 hover:bg-slate-50'
                            : 'text-slate-500 hover:text-[#001E36] hover:bg-slate-100/70'
                        }`}
                        title={item.label}
                        aria-current={isActive ? 'page' : undefined}
                      >
                        {/* Aksen oranye kiri untuk item aktif */}
                        {isActive && (
                          <span 
                            className="absolute left-1 top-1/2 -translate-y-1/2 w-1 h-4 rounded-full bg-[#FF6600]" 
                            aria-hidden="true" 
                          />
                        )}

                        {/* Ikon: Terpusat presisi di zona 76px */}
                        <div className="w-9 h-9 shrink-0 flex items-center justify-center">
                          {item.icon}
                        </div>

                        {/* Label & Badge: Muncul saat rail expanded tanpa terpotong */}
                        <div 
                          className={`ml-2.5 flex items-center justify-between min-w-0 flex-1 whitespace-nowrap transition-all duration-120 ease-out motion-reduce:transition-none ${
                            labelsVisible 
                              ? 'opacity-100 translate-x-0' 
                              : 'opacity-0 -translate-x-1 pointer-events-none'
                          }`}
                        >
                          <span className={`text-[13px] whitespace-nowrap shrink-0 ${
                            isActive ? 'font-bold text-white' : isComingSoon ? 'font-medium text-slate-400' : 'font-semibold text-[#001E36]'
                          }`}>
                            {item.label}
                          </span>
                          {item.badge && (
                            <span className={`ml-2 text-[8px] font-bold uppercase tracking-wider px-2 py-0.5 rounded shrink-0 ${
                              item.badge === 'Segera' ? 'bg-slate-100 text-slate-400 border border-slate-200/60' : 'bg-[#FF6600] text-white'
                            }`}>
                              {item.badge}
                            </span>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>

          {/* Kelompok Menu Utilitas (Bawah) - Selalu terlihat di dalam card */}
          <div className="shrink-0 pt-2.5 mt-1 border-t border-slate-200/80 w-full">
            {utilityNavItems.map((item) => {
              const isLogout = item.id === 'logout';
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleItemClick(item.id)}
                  className={`group relative w-full h-[44px] min-h-[44px] px-2 flex items-center rounded-2xl transition-colors duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00529C] focus-visible:ring-offset-2 ${
                    isLogout
                      ? 'text-slate-400 hover:text-rose-600 hover:bg-rose-50'
                      : 'text-slate-400 hover:text-[#001E36] hover:bg-slate-100/70'
                  }`}
                  title={item.label}
                >
                  <div className="w-9 h-9 shrink-0 flex items-center justify-center">
                    {item.icon}
                  </div>

                  <div 
                    className={`ml-2.5 flex items-center justify-between min-w-0 flex-1 whitespace-nowrap transition-all duration-120 ease-out motion-reduce:transition-none ${
                      labelsVisible 
                        ? 'opacity-100 translate-x-0' 
                        : 'opacity-0 -translate-x-1 pointer-events-none'
                    }`}
                  >
                    <span className="text-[13px] font-medium whitespace-nowrap">
                      {item.label}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </aside>
      </div>

      {/* =========================================================================
          2. MOBILE DRAWER NAVIGATION (< md)
          - Disabled hover behavior
          - Controlled via explicit menu button
          - 20-30% scrim background with touch dismiss
          ========================================================================= */}
      {isMobileOpen && (
        <div className="md:hidden fixed inset-0 z-50 flex" role="dialog" aria-modal="true">
          {/* Scrim Overlay (25% opacity) */}
          <div 
            className="fixed inset-0 bg-slate-900/25 backdrop-blur-[2px] transition-opacity duration-200"
            onClick={onMobileClose}
            aria-hidden="true"
          />

          {/* Drawer Panel (Lebar 308px, pas untuk teks dan badge tanpa terpotong) */}
          <div className="relative w-[308px] max-w-[85vw] bg-white/98 backdrop-blur-md shadow-2xl flex flex-col justify-between p-4 z-10 border-r border-slate-200 animate-in slide-in-from-left duration-200">
            <div className="flex flex-col min-h-0 flex-1">
              {/* Header Drawer dengan Tombol Close terpisah */}
              <div className="shrink-0 flex items-center justify-between pb-3.5 border-b border-slate-100 mb-3">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-xl bg-[#001E36] flex items-center justify-center font-black text-white text-xs">
                    <span className="text-[#FF6600]">B</span>RI
                  </div>
                  <span className="font-extrabold text-sm text-[#001E36]">Menu Navigasi</span>
                </div>
                <button
                  type="button"
                  onClick={onMobileClose}
                  className="w-8 h-8 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-600 flex items-center justify-center cursor-pointer transition-colors"
                  aria-label="Tutup menu"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Menu Items Mobile dengan Pengelompokan & Scroll internal jika layar HP pendek */}
              <div className="flex-1 overflow-y-auto no-scrollbar space-y-3 pr-1">
                {navGroups.map((group) => (
                  <div key={group.groupLabel}>
                    <p className="text-[9px] font-black uppercase tracking-widest text-slate-400 px-1 mb-1.5">
                      {group.groupLabel}
                    </p>
                    <div className="space-y-1">
                      {group.items.map((item) => {
                        const isActive = activeNav === item.id;
                        const isComingSoon = ['finance', 'activity', 'settings'].includes(item.id);
                        return (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => handleItemClick(item.id)}
                            className={`w-full h-11 px-3 flex items-center justify-between rounded-xl text-left transition-colors cursor-pointer ${
                              isActive
                                ? 'bg-[#001E36] text-white font-bold shadow-xs'
                                : isComingSoon
                                ? 'text-slate-400 font-medium'
                                : 'text-slate-700 hover:bg-slate-100 font-semibold'
                            }`}
                          >
                            <div className="flex items-center gap-3 min-w-0">
                              <div className={isActive ? 'text-white' : isComingSoon ? 'text-slate-300' : 'text-slate-500'}>
                                {item.icon}
                              </div>
                              <span className="text-sm whitespace-nowrap">{item.label}</span>
                            </div>
                            {item.badge ? (
                              <span className={`text-[8px] font-bold px-2 py-0.5 rounded whitespace-nowrap shrink-0 ${
                                item.badge === 'Segera' ? 'bg-slate-100 text-slate-400 border border-slate-200/60' : 'bg-[#FF6600] text-white'
                              }`}>
                                {item.badge}
                              </span>
                            ) : (
                              <ChevronRight className={`w-4 h-4 shrink-0 ${isActive ? 'text-white/60' : isComingSoon ? 'text-slate-200' : 'text-slate-400'}`} />
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Menu Utilitas Mobile (Bawah) */}
            <div className="shrink-0 pt-3 border-t border-slate-100 space-y-1 mt-2">
              {utilityNavItems.map((item) => {
                const isLogout = item.id === 'logout';
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleItemClick(item.id)}
                    className={`w-full h-11 px-3 flex items-center gap-3 rounded-xl text-left text-sm font-semibold transition-colors cursor-pointer ${
                      isLogout 
                        ? 'text-rose-600 hover:bg-rose-50' 
                        : 'text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    <div className={isLogout ? 'text-rose-600' : 'text-slate-400'}>
                      {item.icon}
                    </div>
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </>
  );
};
