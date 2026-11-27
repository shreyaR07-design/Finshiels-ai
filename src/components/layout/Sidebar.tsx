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
  ChevronLeft,
  ChevronRight,
  Shield,
} from 'lucide-react';

interface SidebarProps {
  currentModule: string;
  onSelectModule: (module: string) => void;
  collapsed: boolean;
  onToggleCollapse: () => void;
  incidentCount: number;
}

export const Sidebar: React.FC<SidebarProps> = ({
  currentModule,
  onSelectModule,
  collapsed,
  onToggleCollapse,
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
  ];

  return (
    <aside
      className={`fixed lg:sticky top-0 left-0 z-50 flex h-screen flex-col border-r border-slate-800/80 bg-[#060a14] transition-all duration-300 ease-in-out shrink-0 ${
        collapsed ? 'w-20' : 'w-72'
      }`}
    >
      {/* Brand Header */}
      <div className="flex h-18 items-center justify-between border-b border-slate-800/80 px-4">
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
          onClick={onToggleCollapse}
          aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          className="hidden lg:flex h-7 w-7 items-center justify-center rounded-lg border border-slate-800 bg-[#0c1427] text-slate-400 hover:text-white hover:border-slate-700 transition-colors cursor-pointer"
        >
          {collapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
        </button>
      </div>

      {/* Navigation List with comfortable spacing and readable fonts */}
      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1.5 scrollbar-none">
        <div className={`px-3 pb-2 text-xs font-mono font-bold uppercase tracking-wider text-slate-400 ${collapsed ? 'text-center' : ''}`}>
          {collapsed ? '•••' : 'Security Modules'}
        </div>

        {navigationItems.map((item) => {
          const isActive = currentModule === item.id;
          const Icon = item.icon;

          return (
            <button
              key={item.id}
              onClick={() => onSelectModule(item.id)}
              title={collapsed ? item.label : undefined}
              className={`group flex w-full items-center gap-3 rounded-xl px-3.5 py-3 text-sm sm:text-base font-semibold transition-all cursor-pointer ${
                isActive
                  ? 'border border-cyan-500/50 bg-gradient-to-r from-cyan-500/20 to-purple-500/15 text-cyan-200 shadow-md'
                  : 'text-slate-300 hover:border-slate-800 hover:bg-slate-800/60 hover:text-white border border-transparent'
              } ${collapsed ? 'justify-center px-2' : ''}`}
            >
              <Icon
                className={`h-5 w-5 shrink-0 transition-transform group-hover:scale-110 ${
                  isActive ? 'text-cyan-400' : 'text-slate-400 group-hover:text-slate-200'
                }`}
              />

              {!collapsed && (
                <div className="flex flex-1 items-center justify-between overflow-hidden">
                  <span className="truncate text-left font-semibold">{item.label}</span>
                  {item.badge && (
                    <span
                      className={`ml-2 rounded-md px-2 py-0.5 text-xs font-mono font-bold ${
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
  );
};
