import React, { useMemo } from 'react';
import {
  LayoutDashboard,
  MessageSquareWarning,
  CreditCard,
  GlobeLock,
  Smartphone,
  ScanEye,
  BotMessageSquare,
  ShieldAlert,
  GraduationCap,
  SlidersHorizontal,
  LifeBuoy,
  PlaySquare,
  ShieldCheck,
  ChevronLeft,
  ChevronRight,
  Shield,
  Sliders,
  X,
  Lock,
} from 'lucide-react';
import { useLanguage } from '../../i18n/LanguageContext';

const PROTECTED_MODULE_IDS = new Set(['incidents', 'admin', 'protection']);

interface SidebarProps {
  currentModule: string;
  onSelectModule: (module: string) => void;
  collapsed: boolean;
  onToggleCollapse: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  incidentCount: number;
  isAuthenticated?: boolean;
}

export const Sidebar: React.FC<SidebarProps> = ({
  currentModule,
  onSelectModule,
  collapsed,
  onToggleCollapse,
  mobileOpen,
  onCloseMobile,
  incidentCount,
  isAuthenticated = false,
}) => {
  const { language, t, setSettingsOpen } = useLanguage();
  const L = (enText: string, knText: string, hiText: string) =>
    language === 'kn' ? knText : language === 'hi' ? hiText : enText;

  const liveBadge = L('Live', 'ಲೈವ್', 'लाइव');
  const newBadge = L('New', 'ಹೊಸ', 'नया');
  const aiBadge = L('AI', 'AI', 'AI');

  const navigationItems = useMemo(
    () => [
      {
        id: 'dashboard',
        label: t('nav.mod.dashboard'),
        shortLabel: t('nav.mod.dashboard'),
        icon: LayoutDashboard,
        badge: liveBadge,
        badgeKind: 'live' as const,
      },
      {
        id: 'scam',
        label: `1. ${t('nav.mod.scamDetection')}`,
        shortLabel: t('nav.mod.scamDetection'),
        icon: MessageSquareWarning,
        highlight: true,
      },
      {
        id: 'fraud',
        label: `2. ${t('nav.mod.financialFraud')}`,
        shortLabel: t('nav.mod.financialFraud'),
        icon: CreditCard,
      },
      {
        id: 'url',
        label: `3. ${t('nav.mod.urlScanner')}`,
        shortLabel: t('nav.mod.urlScanner'),
        icon: GlobeLock,
      },
      {
        id: 'upi',
        label: `4. ${t('nav.mod.upiSafety')}`,
        shortLabel: t('nav.mod.upiSafety'),
        icon: Smartphone,
      },
      {
        id: 'screenshot',
        label: `5. ${t('nav.mod.screenshotAnalysis')}`,
        shortLabel: t('nav.mod.screenshotAnalysis'),
        icon: ScanEye,
      },
      {
        id: 'copilot',
        label: `6. ${t('nav.mod.safetyCopilot')}`,
        shortLabel: t('nav.mod.safetyCopilot'),
        icon: BotMessageSquare,
        badge: aiBadge,
        badgeKind: 'ai' as const,
      },
      {
        id: 'incidents',
        label: `7. ${t('nav.mod.incidentCenter')}`,
        shortLabel: t('nav.mod.incidentCenter'),
        icon: ShieldAlert,
        badge: incidentCount > 0 ? String(incidentCount) : undefined,
        badgeKind: 'count' as const,
      },
      {
        id: 'simulator',
        label: `8. ${t('nav.mod.simulator')}`,
        shortLabel: t('nav.mod.simulator'),
        icon: GraduationCap,
      },
      {
        id: 'admin',
        label: `9. ${t('nav.mod.adminIntelligence')}`,
        shortLabel: t('nav.mod.adminIntelligence'),
        icon: SlidersHorizontal,
      },
      {
        id: 'help',
        label: `10. ${t('nav.mod.helpCenter')}`,
        shortLabel: t('nav.mod.helpCenter'),
        icon: LifeBuoy,
      },
      {
        id: 'videos',
        label: `11. ${t('nav.mod.videoLibrary')}`,
        shortLabel: t('nav.mod.videoLibrary'),
        icon: PlaySquare,
        badge: newBadge,
        badgeKind: 'count' as const,
      },
      {
        id: 'protection',
        label: `12. ${t('nav.mod.realtimeProtection')}`,
        shortLabel: t('nav.mod.realtimeProtection'),
        icon: ShieldCheck,
        badge: liveBadge,
        badgeKind: 'live' as const,
      },
    ],
    [t, liveBadge, newBadge, aiBadge, incidentCount]
  );

  const renderNavItems = (isCollapsed: boolean, closeOnSelect: boolean) => (
    <nav className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-3 py-3 sm:py-4 space-y-1.5 scrollbar-none">
      <div
        className={`px-3 pb-2 text-xs font-mono font-bold uppercase tracking-wider text-slate-400 ${
          isCollapsed ? 'text-center' : ''
        }`}
      >
        {isCollapsed ? '•••' : L('Security Modules', 'ಭದ್ರತಾ ಮಾಡ್ಯೂಲ್‌ಗಳು', 'सुरक्षा मॉड्यूल')}
      </div>

      {navigationItems.map((item) => {
        const isActive = currentModule === item.id;
        const Icon = item.icon;
        const requiresSignIn = !isAuthenticated && PROTECTED_MODULE_IDS.has(item.id);

        return (
          <button
            key={item.id}
            type="button"
            onClick={() => {
              onSelectModule(item.id);
              if (closeOnSelect) {
                onCloseMobile();
              }
            }}
            title={isCollapsed ? item.label : undefined}
            className={`group flex w-full min-h-[44px] [@media(max-height:500px)]:min-h-[38px] items-center gap-3 rounded-xl px-3.5 py-2.5 [@media(max-height:500px)]:py-1.5 text-sm sm:text-base font-semibold transition-all cursor-pointer ${
              isActive
                ? 'border border-cyan-500/50 bg-gradient-to-r from-cyan-500/20 to-purple-500/15 text-cyan-200 shadow-md'
                : 'text-slate-300 hover:border-slate-800 hover:bg-slate-800/60 hover:text-white border border-transparent'
            } ${isCollapsed ? 'justify-center px-2' : ''}`}
          >
            <Icon
              className={`h-5 w-5 shrink-0 transition-transform group-hover:scale-110 ${
                isActive ? 'text-cyan-400' : 'text-slate-400 group-hover:text-slate-200'
              }`}
            />

            {!isCollapsed && (
              <div className="flex flex-1 items-center justify-between overflow-hidden">
                <span className="truncate text-left font-semibold">{item.label}</span>
                <div className="ml-2 flex items-center gap-1.5 shrink-0">
                  {requiresSignIn && (
                    <Lock
                      className="h-3.5 w-3.5 text-amber-400/80"
                      aria-label={L('Sign in required', 'ಸೈನ್ ಇನ್ ಅಗತ್ಯವಿದೆ', 'साइन इन आवश्यक')}
                    />
                  )}
                  {item.badge && (
                    <span
                      className={`rounded-md px-2 py-0.5 text-xs font-mono font-bold ${
                        item.badgeKind === 'ai'
                          ? 'bg-purple-900/60 text-purple-200 border border-purple-500/50'
                          : item.badgeKind === 'live'
                          ? 'bg-emerald-950/70 text-emerald-300 border border-emerald-800/50'
                          : 'bg-rose-950/70 text-rose-300 border border-rose-800/50'
                      }`}
                    >
                      {item.badge}
                    </span>
                  )}
                </div>
              </div>
            )}
          </button>
        );
      })}
    </nav>
  );

  return (
    <>
      {/* Desktop Permanent Collapsible Sidebar (>= 768px) */}
      <aside
        className={`hidden md:flex md:sticky top-0 left-0 z-40 h-[100dvh] flex-col border-r border-slate-800/80 bg-[#060a14] transition-all duration-300 ease-in-out shrink-0 ${
          collapsed ? 'w-20' : 'md:w-60 lg:w-64 xl:w-72'
        }`}
      >
        {/* Brand Header */}
        <div className="flex h-16 [@media(max-height:500px)]:h-12 items-center justify-between border-b border-slate-800/80 px-4">
          {!collapsed ? (
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-tr from-cyan-500 to-purple-600 shadow-md shadow-cyan-500/20 shrink-0">
                <Shield className="h-6 w-6 text-white" />
              </div>
              <div>
                <div className="flex items-center gap-1.5">
                  <span className="font-black text-base sm:text-lg tracking-tight text-white">
                    FinShield
                  </span>
                  <span className="rounded bg-cyan-500/20 px-1.5 py-0.5 text-xs font-mono font-bold text-cyan-300 border border-cyan-500/40">
                    AI
                  </span>
                </div>
                <span className="text-xs text-slate-400 font-medium tracking-wide block">
                  {L('Fraud Prevention OS', 'ವಂಚನೆ ತಡೆ ವ್ಯವಸ್ಥೆ', 'धोखाधड़ी रोकथाम OS')}
                </span>
              </div>
            </div>
          ) : (
            <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-tr from-cyan-500 to-purple-600">
              <Shield className="h-6 w-6 text-white" />
            </div>
          )}

          <button
            type="button"
            onClick={onToggleCollapse}
            aria-label={
              collapsed
                ? L('Expand sidebar', 'ಸೈಡ್‌ಬಾರ್ ವಿಸ್ತರಿಸಿ', 'साइडबार फैलाएं')
                : L('Collapse sidebar', 'ಸೈಡ್‌ಬಾರ್ ಕುಗ್ಗಿಸಿ', 'साइडबार समेटें')
            }
            className="hidden md:flex h-7 w-7 items-center justify-center rounded-lg border border-slate-800 bg-[#0c1427] text-slate-400 hover:text-white hover:border-slate-700 transition-colors cursor-pointer"
          >
            {collapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
          </button>
        </div>

        {renderNavItems(collapsed, false)}

        {/* System Footer Info + Application Settings */}
        <div className="border-t border-slate-800/80 p-3 space-y-2">
          <button
            type="button"
            onClick={() => setSettingsOpen(true)}
            title={t('lang.applicationSettings')}
            className={`w-full flex items-center gap-2.5 rounded-xl border border-slate-800 bg-[#0c1427] px-3 py-2 text-xs font-semibold text-slate-200 hover:border-cyan-500/50 hover:text-white transition-colors cursor-pointer ${
              collapsed ? 'justify-center px-2' : 'justify-between'
            }`}
          >
            <span className="flex items-center gap-2 min-w-0">
              <Sliders className="h-4 w-4 text-cyan-400 shrink-0" />
              {!collapsed && <span className="truncate">{t('lang.applicationSettings')}</span>}
            </span>
          </button>

          {!collapsed ? (
            <div className="rounded-xl border border-slate-800/80 bg-[#0c1427]/70 p-3 text-xs">
              <div className="flex items-center justify-between text-slate-300 font-medium">
                <span className="flex items-center gap-2">
                  <span className="h-2 w-2 rounded-full bg-emerald-400" />
                  <span>{L('Defense Engine', 'ರಕ್ಷಣಾ ಎಂಜಿನ್', 'सुरक्षा इंजन')}</span>
                </span>
                <span className="font-mono text-cyan-400 font-bold">v3.0</span>
              </div>
              <p className="mt-1.5 text-xs text-slate-400 leading-normal">
                {L(
                  'Unified financial & cybercrime defense suite.',
                  'ಸಮಗ್ರ ಆರ್ಥಿಕ ಮತ್ತು ಸೈಬರ್ ಅಪರಾಧ ರಕ್ಷಣಾ ವ್ಯವಸ್ಥೆ.',
                  'एकीकृत वित्तीय और साइबर अपराध सुरक्षा प्रणाली।'
                )}
              </p>
            </div>
          ) : (
            <div className="flex justify-center py-1">
              <span
                className="h-2.5 w-2.5 rounded-full bg-emerald-400"
                title={L('System Online', 'ವ್ಯವಸ್ಥೆ ಸಕ್ರಿಯವಾಗಿದೆ', 'सिस्टम ऑनलाइन')}
              />
            </div>
          )}
        </div>
      </aside>

      {/* Mobile Slide-Out Navigation Drawer (< 768px) */}
      <div
        className={`fixed inset-0 z-50 md:hidden transition-opacity duration-300 ${
          mobileOpen ? 'pointer-events-auto opacity-100' : 'pointer-events-none opacity-0'
        }`}
        aria-hidden={!mobileOpen}
      >
        {/* Backdrop overlay */}
        <div
          onClick={onCloseMobile}
          className="fixed inset-0 bg-black/75 backdrop-blur-sm"
        />

        {/* Slide-out Drawer Panel */}
        <aside
          role="dialog"
          aria-modal="true"
          aria-label={L('Mobile Navigation Menu', 'ಮೊಬೈಲ್ ನ್ಯಾವಿಗೇಷನ್ ಮೆನು', 'मोबाइल नेविगेशन मेनू')}
          className={`fixed inset-y-0 left-0 z-10 flex h-[100dvh] w-72 max-w-[85vw] flex-col border-r border-slate-800/90 bg-[#060a14] shadow-2xl transition-transform duration-300 ease-in-out ${
            mobileOpen ? 'translate-x-0' : '-translate-x-full'
          }`}
        >
          {/* Mobile Drawer Brand Header + Close Button */}
          <div className="flex h-14 [@media(max-height:500px)]:h-12 shrink-0 items-center justify-between border-b border-slate-800/80 px-4">
            <div className="flex items-center gap-3">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-tr from-cyan-500 to-purple-600 shadow-md shadow-cyan-500/20 shrink-0">
                <Shield className="h-5 w-5 text-white" />
              </div>
              <div>
                <div className="flex items-center gap-1.5">
                  <span className="font-black text-base tracking-tight text-white">
                    FinShield
                  </span>
                  <span className="rounded bg-cyan-500/20 px-1.5 py-0.5 text-[11px] font-mono font-bold text-cyan-300 border border-cyan-500/40">
                    AI
                  </span>
                </div>
                <span className="text-[11px] text-slate-400 font-medium tracking-wide block">
                  {L('Fraud Prevention OS', 'ವಂಚನೆ ತಡೆ ವ್ಯವಸ್ಥೆ', 'धोखाधड़ी रोकथाम OS')}
                </span>
              </div>
            </div>

            <button
              type="button"
              onClick={onCloseMobile}
              aria-label={t('common.close')}
              className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-800 bg-[#0c1427] text-slate-300 hover:text-white hover:border-slate-700 transition-colors cursor-pointer"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          {renderNavItems(false, true)}

          <div className="border-t border-slate-800/80 p-3 shrink-0 space-y-2">
            <button
              type="button"
              onClick={() => {
                onCloseMobile();
                setSettingsOpen(true);
              }}
              className="w-full flex items-center justify-between rounded-xl border border-slate-800 bg-[#0c1427] px-3 py-2.5 text-xs font-semibold text-slate-200 hover:border-cyan-500/50 cursor-pointer"
            >
              <span className="flex items-center gap-2">
                <Sliders className="h-4 w-4 text-cyan-400" />
                <span>{t('lang.applicationSettings')}</span>
              </span>
            </button>

            <div className="rounded-xl border border-slate-800/80 bg-[#0c1427]/70 p-3 text-xs">
              <div className="flex items-center justify-between text-slate-300 font-medium">
                <span className="flex items-center gap-2">
                  <span className="h-2 w-2 rounded-full bg-emerald-400" />
                  <span>{L('Defense Engine', 'ರಕ್ಷಣಾ ಎಂಜಿನ್', 'सुरक्षा इंजन')}</span>
                </span>
                <span className="font-mono text-cyan-400 font-bold">v3.0</span>
              </div>
            </div>
          </div>
        </aside>
      </div>
    </>
  );
};
