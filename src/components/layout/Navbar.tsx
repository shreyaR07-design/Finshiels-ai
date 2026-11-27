import React, { useState } from 'react';
import {
  Shield,
  Search,
  Bell,
  Sparkles,
  Cpu,
  Menu,
  CheckCircle2,
  X,
  ExternalLink,
} from 'lucide-react';
import { AppNotification } from '../../types';
import { RiskBadge } from '../common/RiskBadge';

interface NavbarProps {
  currentModule: string;
  onNavigate: (module: string) => void;
  onToggleSidebar: () => void;
  notifications: AppNotification[];
  onMarkNotificationsRead: () => void;
  aiStatus: {
    aiAvailable: boolean;
    provider?: string;
    model: string;
    ruleBasedReady?: boolean;
    localOcrReady?: boolean;
    reason?: string;
  };
  openQuickScanModal: () => void;
}

export const Navbar: React.FC<NavbarProps> = ({
  currentModule,
  onNavigate,
  onToggleSidebar,
  notifications,
  onMarkNotificationsRead,
  aiStatus,
  openQuickScanModal,
}) => {
  const [showNotifications, setShowNotifications] = useState(false);
  const [showProfileMenu, setShowProfileMenu] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [showSearchModal, setShowSearchModal] = useState(false);

  const unreadCount = notifications.filter((n) => !n.read).length;

  const moduleTitles: Record<string, string> = {
    dashboard: 'Threat Intelligence Overview',
    scam: 'AI Scam Message Detection',
    fraud: 'Financial Transaction Fraud Detection',
    url: 'URL Phishing & Domain Safety Scanner',
    upi: 'UPI Payment Safety & Reverse PIN Assistant',
    screenshot: 'Screenshot & Visual OCR Phishing Analysis',
    copilot: 'AI Financial Safety Copilot',
    incidents: 'Incident Reporting & Case Management',
    simulator: 'Interactive Scam Awareness Simulator',
    admin: 'Admin Analytics & Benchmarking Center',
  };

  const searchableItems = [
    { name: 'Scan Suspicious Message / SMS', module: 'scam', type: 'Tool' },
    { name: 'Upload Transaction CSV for Fraud Audit', module: 'fraud', type: 'Tool' },
    { name: 'Inspect Suspicious Payment URL', module: 'url', type: 'Tool' },
    { name: 'UPI Collect & QR Scam Assistant', module: 'upi', type: 'Assistant' },
    { name: 'Screenshot OCR Text Extractor', module: 'screenshot', type: 'Tool' },
    { name: 'Ask AI Copilot for Guidance', module: 'copilot', type: 'AI Assistant' },
    { name: 'View Active Incident Cases', module: 'incidents', type: 'Case Repository' },
    { name: 'Play Scam Simulator Challenges', module: 'simulator', type: 'Training' },
    { name: 'View Model Evaluation Matrix', module: 'admin', type: 'Analytics' },
  ];

  const filteredSearch = searchQuery.trim()
    ? searchableItems.filter((i) => i.name.toLowerCase().includes(searchQuery.toLowerCase()))
    : searchableItems;

  return (
    <header className="sticky top-0 z-40 flex h-16 w-full items-center justify-between border-b border-slate-800/80 bg-[#060a14]/90 px-4 sm:px-6 backdrop-blur-xl">
      <div className="flex items-center gap-3">
        <button
          onClick={onToggleSidebar}
          aria-label="Toggle navigation sidebar"
          className="rounded-lg p-2 text-slate-400 hover:bg-slate-800 hover:text-white transition-colors lg:hidden"
        >
          <Menu className="h-5 w-5" />
        </button>

        <div className="hidden sm:flex items-center gap-2.5 text-sm sm:text-base text-slate-400">
          <span className="font-bold text-base sm:text-lg text-cyan-400">FinShield AI</span>
          <span>/</span>
          <span className="font-bold text-sm sm:text-base text-slate-100">
            {moduleTitles[currentModule] || 'Cybersecurity Workspace'}
          </span>
        </div>
      </div>

      {/* Global Actions */}
      <div className="flex items-center gap-3">
        {/* Global Search Bar */}
        <button
          onClick={() => setShowSearchModal(true)}
          className="hidden md:flex items-center gap-2 rounded-xl border border-slate-800 bg-[#0c1427] px-3.5 py-2 text-sm text-slate-300 hover:border-cyan-500/50 hover:text-white transition-all shadow-sm cursor-pointer"
        >
          <Search className="h-4 w-4 text-cyan-400" />
          <span>Search modules, alerts, tools...</span>
          <kbd className="rounded bg-slate-800 px-2 py-0.5 text-xs font-mono text-slate-400 border border-slate-700">
            ⌘K
          </kbd>
        </button>

        {/* Engine Status Badge */}
        <div
          title={
            aiStatus.aiAvailable
              ? `Connected to ${aiStatus.model}`
              : aiStatus.ruleBasedReady !== false
                ? aiStatus.reason ||
                  'Standalone Rule-Based Engines + Local Tesseract OCR active (no paid AI required; optionally configure free GROQ_API_KEY)'
                : aiStatus.reason || 'FinShield backend initializing'
          }
          className={`hidden lg:flex items-center gap-2 rounded-full border px-3.5 py-1.5 text-xs sm:text-sm shadow-sm font-semibold ${
            aiStatus.aiAvailable
              ? 'border-purple-500/40 bg-purple-950/60 text-purple-200'
              : aiStatus.ruleBasedReady !== false
                ? 'border-cyan-500/40 bg-cyan-950/50 text-cyan-200'
                : 'border-amber-500/40 bg-amber-950/40 text-amber-200'
          }`}
        >
          <Sparkles
            className={`h-4 w-4 ${
              aiStatus.aiAvailable
                ? 'text-purple-400'
                : aiStatus.ruleBasedReady !== false
                  ? 'text-cyan-400'
                  : 'text-amber-400'
            }`}
          />
          <span className="font-mono text-xs sm:text-sm font-semibold">
            {aiStatus.aiAvailable
              ? aiStatus.model
              : aiStatus.ruleBasedReady !== false
                ? 'Rule-Based + OCR'
                : 'Backend Offline'}
          </span>
        </div>

        {/* Command Center Tag */}
        <span className="rounded-xl bg-cyan-950/80 border border-cyan-700/60 px-3.5 py-1.5 text-xs sm:text-sm font-bold text-cyan-300">
          Command Center
        </span>

        {/* Notification Bell */}
        <div className="relative">
          <button
            onClick={() => setShowNotifications(!showNotifications)}
            aria-label="Toggle notifications"
            className="relative rounded-lg p-2 text-slate-400 hover:bg-slate-800 hover:text-white transition-colors"
          >
            <Bell className="h-5 w-5" />
            {unreadCount > 0 && (
              <span className="absolute top-1.5 right-1.5 flex h-2 w-2">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-rose-400 opacity-75"></span>
                <span className="relative inline-flex h-2 w-2 rounded-full bg-rose-500"></span>
              </span>
            )}
          </button>

          {/* Notifications Dropdown */}
          {showNotifications && (
            <div className="absolute right-0 mt-2 w-80 sm:w-96 rounded-xl border border-slate-800 bg-[#0c1427] shadow-2xl p-4 backdrop-blur-2xl z-50 animate-in fade-in zoom-in-95 duration-150">
              <div className="flex items-center justify-between pb-3 border-b border-slate-800">
                <div className="flex items-center gap-2">
                  <span className="font-semibold text-sm text-white">Security Alerts</span>
                  {unreadCount > 0 && (
                    <span className="rounded-full bg-rose-500/20 text-rose-400 text-[10px] px-2 py-0.5 font-bold">
                      {unreadCount} new
                    </span>
                  )}
                </div>
                <button
                  onClick={() => {
                    onMarkNotificationsRead();
                    setShowNotifications(false);
                  }}
                  className="text-xs text-cyan-400 hover:text-cyan-300"
                >
                  Mark all read
                </button>
              </div>

              <div className="mt-2 max-h-80 overflow-y-auto space-y-2">
                {notifications.length === 0 ? (
                  <div className="py-6 text-center text-xs text-slate-500">No active alerts. System healthy.</div>
                ) : (
                  notifications.map((n) => (
                    <div
                      key={n.id}
                      onClick={() => {
                        if (n.linkModule) onNavigate(n.linkModule);
                        setShowNotifications(false);
                      }}
                      className={`cursor-pointer rounded-lg border p-3 transition-colors ${
                        n.read
                          ? 'border-slate-800/40 bg-slate-900/30'
                          : 'border-slate-700/60 bg-slate-800/40 hover:bg-slate-800/70'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <span className="font-semibold text-xs text-slate-200">{n.title}</span>
                        <RiskBadge level={n.level} size="sm" showIcon={false} />
                      </div>
                      <p className="mt-1 text-xs text-slate-400 leading-relaxed">{n.message}</p>
                      <span className="mt-2 block text-[10px] font-mono text-slate-500">{n.timestamp}</span>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}
        </div>

        {/* Demo Profile Menu */}
        <div className="relative">
          <button
            onClick={() => setShowProfileMenu(!showProfileMenu)}
            className="flex items-center gap-2 rounded-lg border border-slate-800 bg-[#0c1427] px-2.5 py-1 text-xs text-slate-300 hover:border-slate-700 hover:text-white transition-all cursor-pointer"
          >
            <div className="h-5 w-5 rounded-full bg-gradient-to-tr from-cyan-500 to-purple-600 flex items-center justify-center text-[10px] font-bold text-white">
              SA
            </div>
            <span className="hidden sm:inline font-medium text-[11px]">SecOps Lead</span>
          </button>

          {showProfileMenu && (
            <div className="absolute right-0 mt-2 w-64 rounded-xl border border-slate-800 bg-[#0c1427] shadow-2xl p-3.5 backdrop-blur-2xl z-50 space-y-3 animate-in fade-in zoom-in-95 duration-150">
              <div className="flex items-center gap-3 pb-2 border-b border-slate-800">
                <div className="h-8 w-8 rounded-full bg-gradient-to-tr from-cyan-500 to-purple-600 flex items-center justify-center font-bold text-white text-xs">
                  SA
                </div>
                <div>
                  <div className="text-xs font-bold text-white">Security Analyst Demo</div>
                  <div className="text-[10px] text-cyan-400 font-mono">Clearance: DEFCON-1</div>
                </div>
              </div>

              <div className="space-y-1 text-[11px] text-slate-400 font-mono">
                <div className="flex justify-between">
                  <span>Session:</span>
                  <span className="text-slate-200">Authenticated</span>
                </div>
                <div className="flex justify-between">
                  <span>Scope:</span>
                  <span className="text-purple-300">Hackathon Sandbox</span>
                </div>
                <div className="flex justify-between">
                  <span>Defense Engine:</span>
                  <span className="text-cyan-300 text-right">{aiStatus.model || 'Rule-Based + Local OCR'}</span>
                </div>
              </div>

              <div className="pt-2 border-t border-slate-800">
                <button
                  onClick={() => {
                    localStorage.clear();
                    window.location.reload();
                  }}
                  className="w-full rounded-lg bg-rose-950/40 border border-rose-800/40 py-1.5 text-[11px] font-medium text-rose-300 hover:bg-rose-900/40 transition-colors cursor-pointer text-center"
                >
                  Reset Demo Local Storage
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Quick Scan CTA */}
        <button
          onClick={openQuickScanModal}
          className="flex items-center gap-1.5 rounded-lg bg-gradient-to-r from-cyan-500 to-blue-600 px-3.5 py-1.5 text-xs font-semibold text-white shadow-lg shadow-cyan-500/20 hover:from-cyan-400 hover:to-blue-500 transition-all cursor-pointer"
        >
          <Shield className="h-3.5 w-3.5" />
          <span>Quick Scan</span>
        </button>
      </div>

      {/* Global Search Modal */}
      {showSearchModal && (
        <div className="fixed inset-0 z-50 flex items-start justify-center pt-20 bg-black/70 backdrop-blur-sm p-4">
          <div className="w-full max-w-lg rounded-xl border border-slate-700 bg-[#0c1427] shadow-2xl overflow-hidden">
            <div className="flex items-center gap-3 border-b border-slate-800 px-4 py-3">
              <Search className="h-4 w-4 text-cyan-400" />
              <input
                type="text"
                autoFocus
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Jump to tool, analysis, incident, or copilot..."
                className="w-full bg-transparent text-sm text-white placeholder-slate-500 focus:outline-none"
              />
              <button
                onClick={() => setShowSearchModal(false)}
                className="text-slate-400 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="max-h-72 overflow-y-auto p-2">
              {filteredSearch.map((item, idx) => (
                <button
                  key={idx}
                  onClick={() => {
                    onNavigate(item.module);
                    setShowSearchModal(false);
                    setSearchQuery('');
                  }}
                  className="w-full flex items-center justify-between rounded-lg px-3 py-2.5 text-left text-xs hover:bg-slate-800/80 transition-colors"
                >
                  <span className="font-medium text-slate-200">{item.name}</span>
                  <span className="rounded bg-slate-800 px-2 py-0.5 text-[10px] text-cyan-400 font-mono">
                    {item.type}
                  </span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </header>
  );
};
