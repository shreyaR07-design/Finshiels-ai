import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Shield,
  Search,
  Bell,
  Sparkles,
  Menu,
  X,
  ShieldAlert,
  Compass,
  ArrowUpRight,
  LogOut,
} from 'lucide-react';
import { AppNotification, HelpCenterSessionInfo, IncidentRecord } from '../../types';
import { RiskBadge } from '../common/RiskBadge';

interface SearchableModuleItem {
  id: string;
  name: string;
  description: string;
  type: string;
}

const SEARCHABLE_MODULES: SearchableModuleItem[] = [
  { id: 'dashboard', name: 'Overview Dashboard', description: 'Threat metrics, recent alerts & cyber health', type: 'Module' },
  { id: 'scam', name: 'AI Scam Message Detection', description: 'Scan WhatsApp/SMS/email text & QR codes', type: 'Scanner' },
  { id: 'fraud', name: 'Financial Transaction Fraud', description: 'Upload CSV ledgers, flag anomalies & file cybercrime case reports', type: 'Analytics' },
  { id: 'url', name: 'URL Safety Scanner', description: 'Check suspicious domains and phishing links', type: 'Scanner' },
  { id: 'upi', name: 'UPI Payment Safety & Secure Pay', description: 'Verify payee UPI ID, QR scan & payment risk', type: 'Payment' },
  { id: 'screenshot', name: 'Screenshot & OCR Analysis', description: 'Extract text from screenshots via local OCR', type: 'OCR' },
  { id: 'copilot', name: 'AI Financial Safety Copilot', description: 'Interactive scam recovery & cyber safety Q&A', type: 'Copilot' },
  { id: 'incidents', name: 'Incident Center', description: 'Manage case numbers, status & analyst notes', type: 'Cases' },
  { id: 'simulator', name: 'Awareness Simulator', description: 'Interactive scam response training scenarios', type: 'Training' },
  { id: 'admin', name: 'Admin Intelligence', description: 'Model precision, recall & benchmarking metrics', type: 'Admin' },
  { id: 'help', name: 'Help Center & User Support', description: 'Submit complaints, reviews & support tickets', type: 'Support' },
  { id: 'videos', name: 'Scam Awareness Video Library', description: 'Verified educational videos & quizzes on digital scams', type: 'Library' },
  { id: 'protection', name: 'Real-Time Protection', description: 'Live SMS, Gmail, WhatsApp, Chrome URL & UPI threat guard', type: 'Shield' },
];

interface NavbarProps {
  currentModule: string;
  onNavigate: (module: string) => void;
  onToggleSidebar: () => void;
  mobileMenuOpen?: boolean;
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
  incidents?: IncidentRecord[];
  onSelectIncident?: (incident: IncidentRecord) => void;
  authSession?: HelpCenterSessionInfo | null;
  onLogout?: () => void;
}

type SearchResultEntry =
  | { kind: 'incident'; id: string; item: IncidentRecord }
  | { kind: 'module'; id: string; item: SearchableModuleItem };

export const Navbar: React.FC<NavbarProps> = ({
  currentModule,
  onNavigate,
  onToggleSidebar,
  mobileMenuOpen = false,
  notifications,
  onMarkNotificationsRead,
  aiStatus,
  openQuickScanModal,
  incidents = [],
  onSelectIncident,
  authSession,
  onLogout,
}) => {
  const [showNotifications, setShowNotifications] = useState(false);
  const [showProfileMenu, setShowProfileMenu] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [desktopDropdownOpen, setDesktopDropdownOpen] = useState(false);
  const [showSearchModal, setShowSearchModal] = useState(false);
  const [activeIndex, setActiveIndex] = useState<number>(-1);

  const desktopSearchContainerRef = useRef<HTMLDivElement>(null);
  const desktopSearchInputRef = useRef<HTMLInputElement>(null);
  const mobileSearchInputRef = useRef<HTMLInputElement>(null);

  const unreadCount = notifications.filter((n) => !n.read).length;

  const userInitials = useMemo(() => {
    const label = authSession?.displayName || authSession?.email || 'FS';
    const parts = label.trim().split(/[\s@._-]+/).filter(Boolean);
    if (parts.length >= 2) {
      return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
    }
    return label.slice(0, 2).toUpperCase() || 'FS';
  }, [authSession]);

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
    help: 'Help Center & Support',
    videos: 'Scam Awareness Video Library',
    protection: 'Real-Time Protection Center',
  };

  const searchResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) {
      return {
        incidents,
        modules: SEARCHABLE_MODULES,
      };
    }
    return {
      incidents: incidents.filter(
        (inc) =>
          inc.caseNumber.toLowerCase().includes(q) ||
          inc.title.toLowerCase().includes(q) ||
          inc.source.toLowerCase().includes(q) ||
          inc.summary.toLowerCase().includes(q) ||
          inc.riskLevel.toLowerCase().includes(q)
      ),
      modules: SEARCHABLE_MODULES.filter(
        (mod) =>
          mod.name.toLowerCase().includes(q) ||
          mod.description.toLowerCase().includes(q) ||
          mod.type.toLowerCase().includes(q)
      ),
    };
  }, [searchQuery, incidents]);

  const visibleIncidents = useMemo(
    () => searchResults.incidents.slice(0, searchQuery.trim() ? 6 : 4),
    [searchResults.incidents, searchQuery]
  );
  const visibleModules = useMemo(
    () => searchResults.modules.slice(0, searchQuery.trim() ? 6 : 4),
    [searchResults.modules, searchQuery]
  );

  const flatResults = useMemo<SearchResultEntry[]>(() => {
    const entries: SearchResultEntry[] = [];
    for (const inc of visibleIncidents) {
      entries.push({ kind: 'incident', id: `inc-${inc.id}`, item: inc });
    }
    for (const mod of visibleModules) {
      entries.push({ kind: 'module', id: `mod-${mod.id}`, item: mod });
    }
    return entries;
  }, [visibleIncidents, visibleModules]);

  useEffect(() => {
    setActiveIndex(-1);
  }, [searchQuery]);

  // Global Cmd/Ctrl+K shortcut to focus desktop Navbar input or open mobile search modal
  useEffect(() => {
    const handleGlobalKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setShowNotifications(false);
        setShowProfileMenu(false);
        if (window.innerWidth >= 768 && desktopSearchInputRef.current) {
          desktopSearchInputRef.current.focus();
          setDesktopDropdownOpen(true);
        } else {
          setShowSearchModal(true);
        }
      }
    };
    window.addEventListener('keydown', handleGlobalKeyDown);
    return () => window.removeEventListener('keydown', handleGlobalKeyDown);
  }, []);

  // Close desktop search dropdown on click outside
  useEffect(() => {
    if (!desktopDropdownOpen) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (
        desktopSearchContainerRef.current &&
        !desktopSearchContainerRef.current.contains(e.target as Node)
      ) {
        setDesktopDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    return () => document.removeEventListener('mousedown', handlePointerDown);
  }, [desktopDropdownOpen]);

  useEffect(() => {
    if (showSearchModal) {
      window.setTimeout(() => mobileSearchInputRef.current?.focus(), 20);
    }
  }, [showSearchModal]);

  const handleSelectEntry = (entry: SearchResultEntry) => {
    if (entry.kind === 'incident') {
      if (onSelectIncident) {
        onSelectIncident(entry.item);
      } else {
        onNavigate('incidents');
      }
    } else {
      onNavigate(entry.item.id);
    }
    setDesktopDropdownOpen(false);
    setShowSearchModal(false);
    setActiveIndex(-1);
  };

  const handleSearchKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Escape') {
      setDesktopDropdownOpen(false);
      setShowSearchModal(false);
      setActiveIndex(-1);
      desktopSearchInputRef.current?.blur();
      return;
    }

    if (flatResults.length === 0) return;

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (!desktopDropdownOpen && !showSearchModal) {
        setDesktopDropdownOpen(true);
      }
      setActiveIndex((prev) => (prev + 1) % flatResults.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex((prev) => (prev <= 0 ? flatResults.length - 1 : prev - 1));
    } else if (e.key === 'Enter' && activeIndex >= 0 && flatResults[activeIndex]) {
      e.preventDefault();
      handleSelectEntry(flatResults[activeIndex]);
    } else if (e.key === 'Enter' && activeIndex === -1 && flatResults.length > 0 && searchQuery.trim()) {
      e.preventDefault();
      handleSelectEntry(flatResults[0]);
    }
  };

  const renderSearchResultsList = () => {
    const hasQuery = Boolean(searchQuery.trim());
    const totalCount = visibleIncidents.length + visibleModules.length;

    let runningIndex = -1;

    return (
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 px-2 pt-1 text-[11px] font-mono text-slate-400">
          <span>
            {hasQuery
              ? `${searchResults.incidents.length} incident${searchResults.incidents.length === 1 ? '' : 's'} · ${searchResults.modules.length} module${searchResults.modules.length === 1 ? '' : 's'}`
              : 'Quick Search · Incident Records & Modules'}
          </span>
          {hasQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              className="text-cyan-400 hover:text-cyan-300 cursor-pointer"
            >
              Clear
            </button>
          )}
        </div>

        {totalCount === 0 ? (
          <div className="py-8 px-4 text-center space-y-1.5">
            <div className="text-sm font-semibold text-slate-200">
              No matching incidents or modules
            </div>
            <p className="text-xs text-slate-400">
              Try searching by case number (e.g. CASE-2026), scam topic (UPI, KYC, Video), or module name.
            </p>
          </div>
        ) : (
          <>
            {visibleIncidents.length > 0 && (
              <div className="space-y-1">
                <div className="flex items-center justify-between px-2.5 py-1 text-[10px] font-mono font-bold uppercase tracking-wider text-rose-300">
                  <span className="inline-flex items-center gap-1.5">
                    <ShieldAlert className="h-3.5 w-3.5 text-rose-400" />
                    <span>Incident Records</span>
                  </span>
                  <span className="text-slate-400">{searchResults.incidents.length}</span>
                </div>
                {visibleIncidents.map((inc) => {
                  runningIndex += 1;
                  const idx = runningIndex;
                  const isHighlighted = activeIndex === idx;
                  return (
                    <button
                      key={inc.id}
                      type="button"
                      role="option"
                      aria-selected={isHighlighted}
                      onMouseEnter={() => setActiveIndex(idx)}
                      onClick={() => handleSelectEntry({ kind: 'incident', id: `inc-${inc.id}`, item: inc })}
                      className={`w-full rounded-xl px-3 py-2.5 text-left transition-colors cursor-pointer flex items-start justify-between gap-2.5 border ${
                        isHighlighted
                          ? 'border-cyan-500/50 bg-slate-800/90'
                          : 'border-transparent hover:bg-slate-800/70'
                      }`}
                    >
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-mono text-[11px] font-bold text-cyan-300">
                            {inc.caseNumber}
                          </span>
                          <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] font-mono text-slate-300 border border-slate-700">
                            {inc.source}
                          </span>
                          <span className="rounded bg-slate-900 px-1.5 py-0.5 text-[10px] font-mono text-slate-400 border border-slate-800">
                            {inc.status}
                          </span>
                        </div>
                        <div className="text-xs font-bold text-white truncate">
                          {inc.title}
                        </div>
                        <p className="text-[11px] text-slate-400 line-clamp-1 [overflow-wrap:anywhere]">
                          {inc.summary}
                        </p>
                      </div>
                      <div className="shrink-0 flex flex-col items-end gap-1">
                        <RiskBadge level={inc.riskLevel} size="sm" showIcon={false} />
                        <ArrowUpRight className="h-3.5 w-3.5 text-slate-500" />
                      </div>
                    </button>
                  );
                })}
              </div>
            )}

            {visibleModules.length > 0 && (
              <div className="space-y-1">
                <div className="flex items-center justify-between px-2.5 py-1 text-[10px] font-mono font-bold uppercase tracking-wider text-cyan-300">
                  <span className="inline-flex items-center gap-1.5">
                    <Compass className="h-3.5 w-3.5 text-cyan-400" />
                    <span>Modules &amp; Tools</span>
                  </span>
                  <span className="text-slate-400">{searchResults.modules.length}</span>
                </div>
                {visibleModules.map((mod) => {
                  runningIndex += 1;
                  const idx = runningIndex;
                  const isHighlighted = activeIndex === idx;
                  return (
                    <button
                      key={mod.id}
                      type="button"
                      role="option"
                      aria-selected={isHighlighted}
                      onMouseEnter={() => setActiveIndex(idx)}
                      onClick={() => handleSelectEntry({ kind: 'module', id: `mod-${mod.id}`, item: mod })}
                      className={`w-full rounded-xl px-3 py-2 text-left transition-colors cursor-pointer flex items-center justify-between gap-2 border ${
                        isHighlighted
                          ? 'border-cyan-500/50 bg-slate-800/90'
                          : 'border-transparent hover:bg-slate-800/70'
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="text-xs font-semibold text-slate-100 truncate">
                          {mod.name}
                        </div>
                        <div className="text-[11px] text-slate-400 truncate">
                          {mod.description}
                        </div>
                      </div>
                      <span className="rounded bg-slate-800 px-2 py-0.5 text-[10px] text-cyan-400 font-mono shrink-0">
                        {mod.type}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </>
        )}
      </div>
    );
  };

  return (
    <header className="sticky top-0 z-40 flex h-14 sm:h-16 [@media(max-height:500px)]:h-12 w-full items-center justify-between gap-1 min-[360px]:gap-1.5 sm:gap-2 border-b border-slate-800/80 bg-[#060a14]/90 px-1.5 min-[360px]:px-2.5 sm:px-6 backdrop-blur-xl">
      <div className="flex items-center gap-1 min-[360px]:gap-1.5 sm:gap-3 min-w-0 flex-1 overflow-hidden">
        <button
          type="button"
          onClick={onToggleSidebar}
          aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
          aria-expanded={mobileMenuOpen}
          className="flex h-9 w-9 min-[360px]:h-10 min-[360px]:w-10 shrink-0 items-center justify-center rounded-lg border border-slate-800/80 bg-[#0c1427]/80 text-slate-300 hover:bg-slate-800 hover:text-white transition-colors md:hidden cursor-pointer"
        >
          <Menu className="h-5 w-5" />
        </button>

        {/* Compact Mobile Brand */}
        <button
          type="button"
          onClick={() => onNavigate('dashboard')}
          className="flex items-center gap-1 min-[360px]:gap-2 md:hidden min-w-0 overflow-hidden cursor-pointer"
        >
          <div className="flex h-7 w-7 min-[360px]:h-8 min-[360px]:w-8 shrink-0 items-center justify-center rounded-lg bg-gradient-to-tr from-cyan-500 to-purple-600 shadow-sm shadow-cyan-500/20">
            <Shield className="h-3.5 w-3.5 min-[360px]:h-4 min-[360px]:w-4 text-white" />
          </div>
          <span className="font-black text-xs min-[360px]:text-sm tracking-tight text-white truncate">
            FinShield <span className="text-cyan-400">AI</span>
          </span>
        </button>

        {/* Desktop Breadcrumb */}
        <div className="hidden md:flex items-center gap-2 text-sm sm:text-base text-slate-400 min-w-0">
          <span className="hidden lg:inline font-bold text-base xl:text-lg text-cyan-400 shrink-0">FinShield AI</span>
          <span className="hidden lg:inline shrink-0">/</span>
          <span className="font-bold text-sm lg:text-base text-slate-100 truncate">
            {moduleTitles[currentModule] || 'Cybersecurity Workspace'}
          </span>
        </div>
      </div>

      {/* Global Actions */}
      <div className="flex items-center gap-1 min-[360px]:gap-1.5 sm:gap-2.5 lg:gap-3 shrink-0">
        {/* Compact Search Trigger on Mobile (< 768px) */}
        <button
          type="button"
          onClick={() => {
            setShowNotifications(false);
            setShowProfileMenu(false);
            setShowSearchModal(true);
          }}
          aria-label="Search incidents, help articles, and modules"
          className="flex h-8 w-8 min-[360px]:h-9 min-[360px]:w-9 items-center justify-center rounded-lg border border-slate-800 bg-[#0c1427] text-cyan-400 hover:border-cyan-500/50 hover:text-white transition-all md:hidden cursor-pointer"
        >
          <Search className="h-4 w-4" />
        </button>

        {/* Inline Global Search Input on Desktop/Tablet (>= 768px) */}
        <div ref={desktopSearchContainerRef} className="hidden md:block relative shrink-0">
          <div className="flex items-center gap-2 rounded-xl border border-slate-800 bg-[#0c1427] px-2.5 lg:px-3 py-1.5 text-xs lg:text-sm text-slate-200 focus-within:border-cyan-500/70 focus-within:ring-1 focus-within:ring-cyan-500/30 transition-all shadow-sm w-44 lg:w-64 xl:w-72">
            <Search className="h-4 w-4 text-cyan-400 shrink-0" />
            <input
              ref={desktopSearchInputRef}
              type="text"
              role="combobox"
              aria-label="Global search across incident records and modules"
              aria-expanded={desktopDropdownOpen}
              aria-controls="navbar-global-search-listbox"
              aria-autocomplete="list"
              value={searchQuery}
              onFocus={() => {
                setShowNotifications(false);
                setShowProfileMenu(false);
                setDesktopDropdownOpen(true);
              }}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setDesktopDropdownOpen(true);
              }}
              onKeyDown={handleSearchKeyDown}
              placeholder="Search incidents, modules..."
              className="w-full min-w-0 bg-transparent text-xs lg:text-sm text-white placeholder-slate-400 focus:outline-none"
            />
            {searchQuery ? (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  desktopSearchInputRef.current?.focus();
                }}
                aria-label="Clear global search"
                className="text-slate-400 hover:text-white shrink-0 cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            ) : (
              <kbd className="hidden lg:inline rounded bg-slate-800 px-1.5 py-0.5 text-[11px] font-mono text-slate-400 border border-slate-700 shrink-0">
                ⌘K
              </kbd>
            )}
          </div>

          {desktopDropdownOpen && (
            <div
              id="navbar-global-search-listbox"
              role="listbox"
              className="absolute right-0 top-full mt-2 w-[min(34rem,calc(100vw-2rem))] max-h-[75dvh] overflow-y-auto rounded-2xl border border-slate-700/90 bg-[#0b1326]/95 p-3 shadow-2xl backdrop-blur-2xl z-50"
            >
              {renderSearchResultsList()}
            </div>
          )}
        </div>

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
          className={`hidden xl:flex items-center gap-2 rounded-full border px-3.5 py-1.5 text-xs sm:text-sm shadow-sm font-semibold ${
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

        {/* Notification Bell */}
        <div className="relative">
          <button
            type="button"
            onClick={() => {
              setShowNotifications(!showNotifications);
              setShowProfileMenu(false);
              setDesktopDropdownOpen(false);
            }}
            aria-label="Toggle notifications"
            className="relative flex h-8 w-8 min-[360px]:h-9 min-[360px]:w-9 sm:h-10 sm:w-10 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-800 hover:text-white transition-colors cursor-pointer"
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
            <div className="fixed left-2.5 right-2.5 top-[3.75rem] max-h-[calc(100dvh-4.5rem)] overflow-y-auto sm:absolute sm:left-auto sm:right-0 sm:top-auto sm:mt-2 sm:w-96 sm:max-h-[80dvh] rounded-xl border border-slate-800 bg-[#0c1427] shadow-2xl p-4 backdrop-blur-2xl z-50 animate-in fade-in zoom-in-95 duration-150">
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

        {/* User Account & Logout Menu */}
        <div className="relative">
          <button
            type="button"
            onClick={() => {
              setShowProfileMenu(!showProfileMenu);
              setShowNotifications(false);
              setDesktopDropdownOpen(false);
            }}
            aria-label="Open account menu"
            className="flex h-8 w-8 min-[360px]:h-9 min-[360px]:w-9 lg:h-auto lg:w-auto items-center justify-center lg:justify-start gap-2 rounded-lg border border-slate-800 bg-[#0c1427] lg:px-2.5 lg:py-1.5 text-xs text-slate-300 hover:border-slate-700 hover:text-white transition-all cursor-pointer"
          >
            <div className="h-5 w-5 rounded-full bg-gradient-to-tr from-cyan-500 to-purple-600 flex items-center justify-center text-[10px] font-bold text-white shrink-0">
              {userInitials}
            </div>
            <span className="hidden lg:inline font-medium text-[11px] max-w-[120px] truncate">
              {authSession?.displayName || authSession?.email || 'Account'}
            </span>
          </button>

          {showProfileMenu && (
            <div className="fixed left-2.5 right-2.5 top-[3.75rem] max-h-[calc(100dvh-4.5rem)] overflow-y-auto sm:absolute sm:left-auto sm:right-0 sm:top-auto sm:mt-2 sm:w-68 sm:max-h-[80dvh] rounded-xl border border-slate-800 bg-[#0c1427] shadow-2xl p-3.5 backdrop-blur-2xl z-50 space-y-3 animate-in fade-in zoom-in-95 duration-150">
              <div className="flex items-center gap-3 pb-2 border-b border-slate-800 min-w-0">
                <div className="h-8 w-8 rounded-full bg-gradient-to-tr from-cyan-500 to-purple-600 flex items-center justify-center font-bold text-white text-xs shrink-0">
                  {userInitials}
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-bold text-white truncate">
                    {authSession?.displayName || 'FinShield Analyst'}
                  </div>
                  <div className="text-[10px] text-cyan-400 font-mono truncate">
                    {authSession?.email || 'Authenticated Session'}
                  </div>
                </div>
              </div>

              <div className="space-y-1 text-[11px] text-slate-400 font-mono">
                <div className="flex justify-between">
                  <span>Session:</span>
                  <span className="text-emerald-300">Authenticated</span>
                </div>
                <div className="flex justify-between">
                  <span>Defense Engine:</span>
                  <span className="text-cyan-300 text-right">{aiStatus.model || 'Rule-Based + Local OCR'}</span>
                </div>
              </div>

              <div className="pt-2 border-t border-slate-800 space-y-2">
                {onLogout && (
                  <button
                    type="button"
                    onClick={() => {
                      setShowProfileMenu(false);
                      onLogout();
                    }}
                    className="w-full flex items-center justify-center gap-1.5 rounded-lg border border-cyan-500/40 bg-cyan-950/40 py-2 text-xs font-bold text-cyan-200 hover:bg-cyan-900/50 transition-colors cursor-pointer"
                  >
                    <LogOut className="h-3.5 w-3.5" />
                    <span>Sign Out / Logout</span>
                  </button>
                )}

                <button
                  type="button"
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

        {onLogout && (
          <button
            type="button"
            onClick={onLogout}
            aria-label="Sign out of FinShield AI"
            title="Logout"
            className="hidden sm:flex h-9 items-center gap-1.5 rounded-lg border border-slate-800 bg-[#0c1427] px-2.5 py-1.5 text-xs font-semibold text-slate-300 hover:border-rose-500/40 hover:text-rose-200 transition-colors cursor-pointer shrink-0"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span className="hidden lg:inline">Logout</span>
          </button>
        )}

        {/* Quick Scan CTA */}
        <button
          type="button"
          onClick={openQuickScanModal}
          className="flex h-8 min-[360px]:h-9 sm:h-auto items-center gap-1 sm:gap-1.5 rounded-lg bg-gradient-to-r from-cyan-500 to-blue-600 px-2 min-[360px]:px-2.5 lg:px-3.5 py-1.5 text-[11px] min-[360px]:text-xs font-semibold text-white shadow-lg shadow-cyan-500/20 hover:from-cyan-400 hover:to-blue-500 transition-all cursor-pointer shrink-0"
        >
          <Shield className="h-3.5 w-3.5 shrink-0 hidden min-[360px]:inline" />
          <span className="lg:hidden">Scan</span>
          <span className="hidden lg:inline">Quick Scan</span>
        </button>
      </div>

      {/* Mobile Global Search Modal */}
      {showSearchModal && (
        <div className="fixed inset-0 z-50 flex items-start justify-center pt-3 sm:pt-20 bg-black/75 backdrop-blur-sm p-3 sm:p-4">
          <div className="w-full max-w-xl max-h-[calc(100dvh-1.5rem)] flex flex-col rounded-xl border border-slate-700 bg-[#0c1427] shadow-2xl overflow-hidden">
            <div className="flex items-center gap-2.5 border-b border-slate-800 px-3.5 py-2.5 shrink-0">
              <Search className="h-4 w-4 text-cyan-400 shrink-0" />
              <input
                ref={mobileSearchInputRef}
                type="text"
                autoFocus
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                onKeyDown={handleSearchKeyDown}
                aria-label="Search incidents and modules"
                placeholder="Search incidents, modules..."
                className="w-full min-w-0 bg-transparent text-base sm:text-sm text-white placeholder-slate-400 focus:outline-none"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="Clear search query"
                  className="text-slate-400 hover:text-white p-1 shrink-0 cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
              <button
                type="button"
                onClick={() => setShowSearchModal(false)}
                aria-label="Close search"
                className="flex h-10 w-10 items-center justify-center rounded-lg text-slate-400 hover:text-white shrink-0 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-3" role="listbox">
              {renderSearchResultsList()}
            </div>
          </div>
        </div>
      )}
    </header>
  );
};
