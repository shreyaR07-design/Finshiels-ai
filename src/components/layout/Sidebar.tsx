import React from 'react';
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
  FileWarning,
  ChevronLeft,
  ChevronRight,
  Shield,
  X,
} from 'lucide-react';

interface SidebarProps {
  currentModule: string;
  onSelectModule: (module: string) => void;
  collapsed: boolean;
  onToggleCollapse: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  incidentCount: number;
}

export const Sidebar: React.FC<SidebarProps> = ({
  currentModule,
  onSelectModule,
  collapsed,
  onToggleCollapse,
  mobileOpen,
  onCloseMobile,
  incidentCount,
}) => {
  const navigationItems = [
    {
      id: 'dashboard',
      label: 'Overview Dashboard',
      shortLabel: 'Overview',
      icon: LayoutDashboard,
      badge: 'Live',
    },
    {
      id: 'scam',
      label: '1. AI Scam Detection',
      shortLabel: 'Scam Detection',
      icon: MessageSquareWarning,
      highlight: true,
    },
    {
      id: 'fraud',
      label: '2. Transaction Fraud',
      shortLabel: 'Txn Fraud',
      icon: CreditCard,
    },
    {
      id: 'url',
      label: '3. URL Safety Scanner',
      shortLabel: 'URL Scanner',
      icon: GlobeLock,
    },
    {
      id: 'upi',
      label: '4. UPI Payment Safety',
      shortLabel: 'UPI Safety',
      icon: Smartphone,
    },
    {
      id: 'screenshot',
      label: '5. Screenshot & OCR',
      shortLabel: 'OCR Vision',
      icon: ScanEye,
    },
    {
      id: 'copilot',
      label: '6. AI Safety Copilot',
      shortLabel: 'AI Copilot',
      icon: BotMessageSquare,
      badge: 'AI',
    },
    {
      id: 'incidents',
      label: '7. Incident Center',
      shortLabel: 'Incidents',
      icon: ShieldAlert,
      badge: incidentCount > 0 ? String(incidentCount) : undefined,
    },
    {
      id: 'simulator',
      label: '8. Awareness Simulator',
      shortLabel: 'Simulator',
      icon: GraduationCap,
    },
    {
      id: 'admin',
      label: '9. Admin Intelligence',
      shortLabel: 'Admin Bench',
      icon: SlidersHorizontal,
    },
    {
      id: 'help',
      label: '10. Help Center',
      shortLabel: 'Help Center',
      icon: LifeBuoy,
    },
    {
      id: 'videos',
      label: '11. Video Library',
      shortLabel: 'Video Library',
      icon: PlaySquare,
      badge: 'New',
    },
    {
      id: 'protection',
      label: '12. Real-Time Protection',
      shortLabel: 'Real-Time Guard',
      icon: ShieldCheck,
      badge: 'Live',
    },
    {
      id: 'report-fraud',
      label: '13. Report Cyber Fraud',
      shortLabel: 'Report Fraud',
      icon: FileWarning,
      badge: '1930',
    },
  ];

  const renderNavItems = (isCollapsed: boolean, closeOnSelect: boolean) => (
    <nav className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-3 py-3 sm:py-4 space-y-1.5 scrollbar-none">
      <div
        className={`px-3 pb-2 text-xs font-mono font-bold uppercase tracking-wider text-slate-400 ${
          isCollapsed ? 'text-center' : ''
        }`}
      >
        {isCollapsed ? '•••' : 'Security Modules'}
      </div>

      {navigationItems.map((item) => {
        const isActive = currentModule === item.id;
        const Icon = item.icon;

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
                {item.badge && (
                  <span
                    className={`ml-2 shrink-0 rounded-md px-2 py-0.5 text-xs font-mono font-bold ${
                      item.badge === 'AI'
                        ? 'bg-purple-900/60 text-purple-200 border border-purple-500/50'
                        : item.badge === 'Live'
                        ? 'bg-emerald-950/70 text-emerald-300 border border-emerald-800/50'
                        : 'bg-rose-950/70 text-rose-300 border border-rose-800/50'
                    }`}
                  >
                    {item.badge}
                  </span>
                )}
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
                  Fraud Prevention OS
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
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            className="hidden md:flex h-7 w-7 items-center justify-center rounded-lg border border-slate-800 bg-[#0c1427] text-slate-400 hover:text-white hover:border-slate-700 transition-colors cursor-pointer"
          >
            {collapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
          </button>
        </div>

        {renderNavItems(collapsed, false)}

        {/* System Footer Info */}
        <div className="border-t border-slate-800/80 p-3">
          {!collapsed ? (
            <div className="rounded-xl border border-slate-800/80 bg-[#0c1427]/70 p-3 text-xs">
              <div className="flex items-center justify-between text-slate-300 font-medium">
                <span className="flex items-center gap-2">
                  <span className="h-2 w-2 rounded-full bg-emerald-400" />
                  <span>Defense Engine</span>
                </span>
                <span className="font-mono text-cyan-400 font-bold">v3.0</span>
              </div>
              <p className="mt-1.5 text-xs text-slate-400 leading-normal">
                Educational & hackathon engineering prototype.
              </p>
            </div>
          ) : (
            <div className="flex justify-center py-2">
              <span className="h-2.5 w-2.5 rounded-full bg-emerald-400" title="System Online" />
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
          aria-label="Mobile Navigation Menu"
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
                  Fraud Prevention OS
                </span>
              </div>
            </div>

            <button
              type="button"
              onClick={onCloseMobile}
              aria-label="Close navigation menu"
              className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-800 bg-[#0c1427] text-slate-300 hover:text-white hover:border-slate-700 transition-colors cursor-pointer"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          {renderNavItems(false, true)}

          <div className="border-t border-slate-800/80 p-3 shrink-0">
            <div className="rounded-xl border border-slate-800/80 bg-[#0c1427]/70 p-3 text-xs">
              <div className="flex items-center justify-between text-slate-300 font-medium">
                <span className="flex items-center gap-2">
                  <span className="h-2 w-2 rounded-full bg-emerald-400" />
                  <span>Defense Engine</span>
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
