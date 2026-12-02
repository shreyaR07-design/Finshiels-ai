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
  LogIn,
  LogOut,
  Globe,
  Sliders,
  Check,
} from 'lucide-react';
import { AppNotification, HelpCenterSessionInfo, IncidentRecord } from '../../types';
import { RiskBadge } from '../common/RiskBadge';
import { useLanguage } from '../../i18n/LanguageContext';
import { getLanguageMeta, SUPPORTED_LANGUAGES } from '../../i18n/types';
import { formatDateTimeIST } from '../../utils/dateTime';

interface SearchableModuleItem {
  id: string;
  name: string;
  description: string;
  type: string;
}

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
  onRequestSignIn?: () => void;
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
  onRequestSignIn,
}) => {
  const {
    language,
    setLanguage,
    setSettingsOpen,
    t,
    localizeIncidentStatus,
    localizeSource,
  } = useLanguage();
  const L = (enText: string, knText: string, hiText: string) =>
    language === 'kn' ? knText : language === 'hi' ? hiText : enText;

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

  const isAuthenticated = Boolean(authSession?.isAuthenticated);

  const userInitials = useMemo(() => {
    if (!isAuthenticated) return 'G';
    const label = authSession?.displayName || authSession?.email || 'FS';
    const parts = label.trim().split(/[\s@._-]+/).filter(Boolean);
    if (parts.length >= 2) {
      return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
    }
    return label.slice(0, 2).toUpperCase() || 'FS';
  }, [authSession, isAuthenticated]);

  const searchableModules: SearchableModuleItem[] = useMemo(
    () => [
      {
        id: 'dashboard',
        name: t('nav.mod.dashboard'),
        description: t('nav.mod.dashboardDesc'),
        type: L('Module', 'ಮಾಡ್ಯೂಲ್', 'मॉड्यूल'),
      },
      {
        id: 'scam',
        name: t('nav.mod.scamDetection'),
        description: t('nav.mod.scamDetectionDesc'),
        type: L('Scanner', 'ಸ್ಕ್ಯಾನರ್', 'स्कैनर'),
      },
      {
        id: 'fraud',
        name: t('nav.mod.financialFraud'),
        description: t('nav.mod.financialFraudDesc'),
        type: L('Analytics', 'ವಿಶ್ಲೇಷಣೆ', 'विश्लेषण'),
      },
      {
        id: 'url',
        name: t('nav.mod.urlScanner'),
        description: t('nav.mod.urlScannerDesc'),
        type: L('Scanner', 'ಸ್ಕ್ಯಾನರ್', 'स्कैनर'),
      },
      {
        id: 'upi',
        name: t('nav.mod.upiSafety'),
        description: t('nav.mod.upiSafetyDesc'),
        type: L('Payment', 'ಪಾವತಿ', 'भुगतान'),
      },
      {
        id: 'screenshot',
        name: t('nav.mod.screenshotAnalysis'),
        description: t('nav.mod.screenshotAnalysisDesc'),
        type: 'OCR',
      },
      {
        id: 'copilot',
        name: t('nav.mod.safetyCopilot'),
        description: t('nav.mod.safetyCopilotDesc'),
        type: L('Copilot', 'ಕೋಪೈಲಟ್', 'कोपायलट'),
      },
      {
        id: 'incidents',
        name: t('nav.mod.incidentCenter'),
        description: t('nav.mod.incidentCenterDesc'),
        type: L('Cases', 'ಪ್ರಕರಣಗಳು', 'मामले'),
      },
      {
        id: 'simulator',
        name: t('nav.mod.simulator'),
        description: t('nav.mod.simulatorDesc'),
        type: L('Training', 'ತರಬೇತಿ', 'प्रशिक्षण'),
      },
      {
        id: 'admin',
        name: t('nav.mod.adminIntelligence'),
        description: t('nav.mod.adminIntelligenceDesc'),
        type: L('Admin', 'ನಿರ್ವಾಹಕ', 'प्रशासन'),
      },
      {
        id: 'help',
        name: t('nav.mod.helpCenter'),
        description: t('nav.mod.helpCenterDesc'),
        type: L('Support', 'ಬೆಂಬಲ', 'सहायता'),
      },
      {
        id: 'videos',
        name: t('nav.mod.videoLibrary'),
        description: t('nav.mod.videoLibraryDesc'),
        type: L('Library', 'ಲೈಬ್ರರಿ', 'लाइब्रेरी'),
      },
      {
        id: 'protection',
        name: t('nav.mod.realtimeProtection'),
        description: t('nav.mod.realtimeProtectionDesc'),
        type: L('Shield', 'ರಕ್ಷಣೆ', 'सुरक्षा'),
      },
    ],
    [language, t]
  );

  const moduleTitles: Record<string, string> = useMemo(
    () => ({
      dashboard: t('nav.mod.dashboard'),
      scam: t('nav.mod.scamDetection'),
      fraud: t('nav.mod.financialFraud'),
      url: t('nav.mod.urlScanner'),
      upi: t('nav.mod.upiSafety'),
      screenshot: t('nav.mod.screenshotAnalysis'),
      copilot: t('nav.mod.safetyCopilot'),
      incidents: t('nav.mod.incidentCenter'),
      simulator: t('nav.mod.simulator'),
      admin: t('nav.mod.adminIntelligence'),
      help: t('nav.mod.helpCenter'),
      videos: t('nav.mod.videoLibrary'),
      protection: t('nav.mod.realtimeProtection'),
    }),
    [t]
  );

  const searchResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) {
      return {
        incidents,
        modules: searchableModules,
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
      modules: searchableModules.filter(
        (mod) =>
          mod.name.toLowerCase().includes(q) ||
          mod.description.toLowerCase().includes(q) ||
          mod.type.toLowerCase().includes(q)
      ),
    };
  }, [searchQuery, incidents, searchableModules]);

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
              ? L(
                  `${searchResults.incidents.length} incidents · ${searchResults.modules.length} modules`,
                  `${searchResults.incidents.length} ಪ್ರಕರಣಗಳು · ${searchResults.modules.length} ಮಾಡ್ಯೂಲ್‌ಗಳು`,
                  `${searchResults.incidents.length} मामले · ${searchResults.modules.length} मॉड्यूल`
                )
              : L(
                  'Quick Search · Incident Records & Modules',
                  'ತ್ವರಿತ ಹುಡುಕಾಟ · ಪ್ರಕರಣ ದಾಖಲೆಗಳು ಮತ್ತು ಮಾಡ್ಯೂಲ್‌ಗಳು',
                  'त्वरित खोज · घटना रिकॉर्ड और मॉड्यूल'
                )}
          </span>
          {hasQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              className="text-cyan-400 hover:text-cyan-300 cursor-pointer"
            >
              {t('common.clear')}
            </button>
          )}
        </div>

        {totalCount === 0 ? (
          <div className="py-8 px-4 text-center space-y-1.5">
            <div className="text-sm font-semibold text-slate-200">
              {L(
                'No matching incidents or modules',
                'ಹೊಂದಾಣಿಕೆಯ ಪ್ರಕರಣಗಳು ಅಥವಾ ಮಾಡ್ಯೂಲ್‌ಗಳು ಕಂಡುಬಂದಿಲ್ಲ',
                'कोई मेल खाने वाले मामले या मॉड्यूल नहीं मिले'
              )}
            </div>
            <p className="text-xs text-slate-400">
              {L(
                'Try searching by case number (e.g. CASE-2026), scam topic (UPI, KYC, Video), or module name.',
                'ಪ್ರಕರಣ ಸಂಖ್ಯೆ (ಉದಾ. CASE-2026), ಸ್ಕ್ಯಾಮ್ ವಿಷಯ (UPI, KYC, ವೀಡಿಯೊ) ಅಥವಾ ಮಾಡ್ಯೂಲ್ ಹೆಸರಿನಿಂದ ಹುಡುಕಿ.',
                'केस नंबर (जैसे CASE-2026), स्कैम विषय (UPI, KYC, वीडियो), या मॉड्यूल नाम से खोजें।'
              )}
            </p>
          </div>
        ) : (
          <>
            {visibleIncidents.length > 0 && (
              <div className="space-y-1">
                <div className="flex items-center justify-between px-2.5 py-1 text-[10px] font-mono font-bold uppercase tracking-wider text-rose-300">
                  <span className="inline-flex items-center gap-1.5">
                    <ShieldAlert className="h-3.5 w-3.5 text-rose-400" />
                    <span>{L('Incident Records', 'ಪ್ರಕರಣ ದಾಖಲೆಗಳು', 'घटना रिकॉर्ड')}</span>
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
                            {localizeSource(inc.source)}
                          </span>
                          <span className="rounded bg-slate-900 px-1.5 py-0.5 text-[10px] font-mono text-slate-400 border border-slate-800">
                            {localizeIncidentStatus(inc.status)}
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
                    <span>{L('Modules & Tools', 'ಮಾಡ್ಯೂಲ್‌ಗಳು ಮತ್ತು ಸಾಧನಗಳು', 'मॉड्यूल और उपकरण')}</span>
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
          aria-label={
            mobileMenuOpen
              ? L('Close navigation menu', 'ನ್ಯಾವಿಗೇಷನ್ ಮೆನು ಮುಚ್ಚಿ', 'नेविगेशन मेनू बंद करें')
              : L('Open navigation menu', 'ನ್ಯಾವಿಗೇಷನ್ ಮೆನು ತೆರೆಯಿರಿ', 'नेविगेशन मेनू खोलें')
          }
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
            {moduleTitles[currentModule] || L('Cybersecurity Workspace', 'ಸೈಬರ್ ಭದ್ರತಾ ಕಾರ್ಯಕ್ಷೇತ್ರ', 'साइबर सुरक्षा कार्यक्षेत्र')}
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
          aria-label={t('nav.searchPlaceholder')}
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
              aria-label={t('nav.searchPlaceholder')}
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
              placeholder={t('nav.searchPlaceholder')}
              className="w-full min-w-0 bg-transparent text-xs lg:text-sm text-white placeholder-slate-400 focus:outline-none"
            />
            {searchQuery ? (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  desktopSearchInputRef.current?.focus();
                }}
                aria-label={t('common.clear')}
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
              ? L(`Connected to ${aiStatus.model}`, `${aiStatus.model} ಗೆ ಸಂಪರ್ಕಿಸಲಾಗಿದೆ`, `${aiStatus.model} से जुड़ा है`)
              : aiStatus.ruleBasedReady !== false
                ? aiStatus.reason || t('nav.aiRulesActive')
                : aiStatus.reason || L('FinShield backend initializing', 'FinShield ಬ್ಯಾಕೆಂಡ್ ಪ್ರಾರಂಭವಾಗುತ್ತಿದೆ', 'FinShield बैकएंड प्रारंभ हो रहा है')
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
                ? L('Rule-Based + OCR', 'ನಿಯಮ-ಆಧಾರಿತ + OCR', 'नियम-आधारित + OCR')
                : L('Backend Offline', 'ಬ್ಯಾಕೆಂಡ್ ಆಫ್‌ಲೈನ್', 'बैकएंड ऑफ़लाइन')}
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
            aria-label={t('nav.notifications')}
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
                  <span className="font-semibold text-sm text-white">{t('nav.notifications')}</span>
                  {unreadCount > 0 && (
                    <span className="rounded-full bg-rose-500/20 text-rose-400 text-[10px] px-2 py-0.5 font-bold">
                      {unreadCount} {L('new', 'ಹೊಸ', 'नए')}
                    </span>
                  )}
                </div>
                <button
                  onClick={() => {
                    onMarkNotificationsRead();
                    setShowNotifications(false);
                  }}
                  className="text-xs text-cyan-400 hover:text-cyan-300 cursor-pointer"
                >
                  {t('nav.clearNotifications')}
                </button>
              </div>

              <div className="mt-2 max-h-80 overflow-y-auto space-y-2">
                {notifications.length === 0 ? (
                  <div className="py-6 text-center text-xs text-slate-500">{t('nav.noNotifications')}</div>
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
                      <span className="mt-2 block text-[10px] font-mono text-slate-500">
                        {formatDateTimeIST(n.timestamp, getLanguageMeta(language).dateLocale) || n.timestamp}
                      </span>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}
        </div>

        {/* User Profile, Language Selector & Logout Menu */}
        <div className="relative">
          <button
            type="button"
            onClick={() => {
              setShowProfileMenu(!showProfileMenu);
              setShowNotifications(false);
              setDesktopDropdownOpen(false);
            }}
            aria-label={t('nav.profileMenu')}
            title={
              isAuthenticated
                ? authSession?.email || authSession?.displayName || t('nav.profileMenu')
                : L('Guest Mode (Public Tools)', 'ಅತಿಥಿ ಮೋಡ್ (ಸಾರ್ವಜನಿಕ ಸಾಧನಗಳು)', 'अतिथि मोड (सार्वजनिक टूल)')
            }
            className="flex h-8 w-8 min-[360px]:h-9 min-[360px]:w-9 lg:h-auto lg:w-auto items-center justify-center lg:justify-start gap-2 rounded-lg border border-slate-800 bg-[#0c1427] lg:px-2.5 lg:py-1.5 text-xs text-slate-300 hover:border-slate-700 hover:text-white transition-all cursor-pointer"
          >
            <div className="h-5 w-5 rounded-full bg-gradient-to-tr from-cyan-500 to-purple-600 flex items-center justify-center text-[10px] font-bold text-white shrink-0">
              {userInitials}
            </div>
            <span className="hidden lg:inline font-medium text-[11px] max-w-[160px] truncate">
              {isAuthenticated
                ? authSession?.email || authSession?.displayName || t('nav.profileMenu')
                : L('Guest Mode', 'ಅತಿಥಿ ಮೋಡ್', 'अतिथि मोड')}
            </span>
          </button>

          {showProfileMenu && (
            <div className="fixed left-2.5 right-2.5 top-[3.75rem] max-h-[calc(100dvh-4.5rem)] overflow-y-auto sm:absolute sm:left-auto sm:right-0 sm:top-auto sm:mt-2 sm:w-72 sm:max-h-[82dvh] rounded-xl border border-slate-800 bg-[#0c1427] shadow-2xl p-3.5 backdrop-blur-2xl z-50 space-y-3 animate-in fade-in zoom-in-95 duration-150">
              <div className="flex items-center gap-3 pb-2 border-b border-slate-800 min-w-0">
                <div className="h-8 w-8 rounded-full bg-gradient-to-tr from-cyan-500 to-purple-600 flex items-center justify-center font-bold text-white text-xs shrink-0">
                  {userInitials}
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-bold text-white truncate">
                    {isAuthenticated
                      ? authSession?.displayName || L('FinShield User', 'FinShield ಬಳಕೆದಾರರು', 'FinShield उपयोगकर्ता')
                      : L('Public Guest Session', 'ಸಾರ್ವಜನಿಕ ಅತಿಥಿ ಸೆಷನ್', 'सार्वजनिक अतिथि सत्र')}
                  </div>
                  <div className="text-[10px] text-cyan-400 font-mono truncate">
                    {isAuthenticated
                      ? authSession?.email || L('Authenticated Session', 'ದೃಢೀಕೃತ ಸೆಶನ್', 'सत्यापित सत्र')
                      : L('Sign in for reports & personal history', 'ವರದಿಗಳು ಮತ್ತು ವೈಯಕ್ತಿಕ ಇತಿಹಾಸಕ್ಕಾಗಿ ಸೈನ್ ಇನ್ ಮಾಡಿ', 'रिपोर्ट और व्यक्तिगत इतिहास के लिए साइन इन करें')}
                  </div>
                </div>
              </div>

              {/* User Profile Language Selection */}
              <div className="space-y-1.5 border-b border-slate-800 pb-2.5">
                <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  <Globe className="h-3.5 w-3.5 text-cyan-400" />
                  <span>{t('lang.selectTitle')}</span>
                </div>
                <div className="grid grid-cols-1 gap-1.5">
                  {SUPPORTED_LANGUAGES.map((opt) => {
                    const active = language === opt.code;
                    return (
                      <button
                        key={opt.code}
                        type="button"
                        onClick={() => setLanguage(opt.code)}
                        className={`flex items-center justify-between rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                          active
                            ? 'border-cyan-500/60 bg-cyan-500/15 text-cyan-200'
                            : 'border-slate-800 bg-slate-900/60 text-slate-300 hover:bg-slate-800'
                        }`}
                      >
                        <span className="flex items-center gap-2">
                          <span aria-hidden="true">{opt.flag}</span>
                          <span>{opt.nativeName}</span>
                        </span>
                        {active && <Check className="h-3.5 w-3.5 text-cyan-400" />}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-1 text-[11px] text-slate-400 font-mono">
                <div className="flex justify-between">
                  <span>{L('Session:', 'ಸೆಶನ್:', 'सत्र:')}</span>
                  <span className={isAuthenticated ? 'text-emerald-300' : 'text-amber-300'}>
                    {isAuthenticated
                      ? L('Authenticated', 'ದೃಢೀಕೃತ', 'सत्यापित')
                      : L('Guest (Public)', 'ಅತಿಥಿ (ಸಾರ್ವಜನಿಕ)', 'अतिथि (सार्वजनिक)')}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span>{L('Defense Engine:', 'ರಕ್ಷಣಾ ಎಂಜಿನ್:', 'सुरक्षा इंजन:')}</span>
                  <span className="text-cyan-300 text-right">
                    {aiStatus.model || L('Rule-Based + OCR', 'ನಿಯಮ-ಆಧಾರಿತ + OCR', 'नियम-आधारित + OCR')}
                  </span>
                </div>
              </div>

              <div className="pt-2 border-t border-slate-800 space-y-2">
                <button
                  type="button"
                  onClick={() => {
                    setShowProfileMenu(false);
                    setSettingsOpen(true);
                  }}
                  className="w-full flex items-center justify-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800/80 py-2 text-xs font-semibold text-slate-200 hover:border-cyan-500/50 hover:text-white transition-colors cursor-pointer"
                >
                  <Sliders className="h-3.5 w-3.5 text-cyan-400" />
                  <span>{t('lang.applicationSettings')}</span>
                </button>

                {isAuthenticated && onLogout ? (
                  <button
                    type="button"
                    onClick={() => {
                      setShowProfileMenu(false);
                      onLogout();
                    }}
                    className="w-full flex items-center justify-center gap-1.5 rounded-lg border border-cyan-500/40 bg-cyan-950/40 py-2 text-xs font-bold text-cyan-200 hover:bg-cyan-900/50 transition-colors cursor-pointer"
                  >
                    <LogOut className="h-3.5 w-3.5" />
                    <span>{t('nav.signOut')}</span>
                  </button>
                ) : (
                  onRequestSignIn && (
                    <button
                      type="button"
                      onClick={() => {
                        setShowProfileMenu(false);
                        onRequestSignIn();
                      }}
                      className="w-full flex items-center justify-center gap-1.5 rounded-lg border border-cyan-500/50 bg-cyan-950/50 py-2 text-xs font-bold text-cyan-200 hover:bg-cyan-900/60 transition-colors cursor-pointer"
                    >
                      <LogIn className="h-3.5 w-3.5" />
                      <span>{L('Sign In / Sign Up', 'ಸೈನ್ ಇನ್ / ಸೈನ್ ಅಪ್', 'साइन इन / साइन अप')}</span>
                    </button>
                  )
                )}

                <button
                  type="button"
                  onClick={() => {
                    try {
                      const keysToRemove: string[] = [];
                      for (let i = 0; i < localStorage.length; i++) {
                        const key = localStorage.key(i);
                        if (key && key.startsWith('finshield_')) {
                          keysToRemove.push(key);
                        }
                      }
                      keysToRemove.forEach((k) => localStorage.removeItem(k));
                    } catch {
                      // ignore storage errors
                    }
                    window.location.reload();
                  }}
                  className="w-full rounded-lg bg-rose-950/40 border border-rose-800/40 py-1.5 text-[11px] font-medium text-rose-300 hover:bg-rose-900/40 transition-colors cursor-pointer text-center"
                >
                  {L(
                    'Reset Demo Local Storage',
                    'ಸ್ಥಳೀಯ ಡೆಮೊ ಸಂಗ್ರಹ ಮರುಹೊಂದಿಸಿ',
                    'डेमो लोकल स्टोरेज रीसेट करें'
                  )}
                </button>
              </div>
            </div>
          )}
        </div>

        {isAuthenticated && onLogout ? (
          <button
            type="button"
            onClick={onLogout}
            aria-label={t('nav.signOut')}
            title={t('nav.signOut')}
            className="hidden sm:flex h-9 items-center gap-1.5 rounded-lg border border-slate-800 bg-[#0c1427] px-2.5 py-1.5 text-xs font-semibold text-slate-300 hover:border-rose-500/40 hover:text-rose-200 transition-colors cursor-pointer shrink-0"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span className="hidden lg:inline">{t('nav.signOut')}</span>
          </button>
        ) : (
          onRequestSignIn && (
            <button
              type="button"
              onClick={onRequestSignIn}
              aria-label={L('Sign In', 'ಸೈನ್ ಇನ್', 'साइन इन')}
              title={L('Sign In', 'ಸೈನ್ ಇನ್', 'साइन इन')}
              className="hidden sm:flex h-9 items-center gap-1.5 rounded-lg border border-cyan-500/40 bg-cyan-950/40 px-2.5 py-1.5 text-xs font-semibold text-cyan-200 hover:bg-cyan-900/50 transition-colors cursor-pointer shrink-0"
            >
              <LogIn className="h-3.5 w-3.5" />
              <span className="hidden lg:inline">{L('Sign In', 'ಸೈನ್ ಇನ್', 'साइन इन')}</span>
            </button>
          )
        )}

        {/* Quick Scan CTA */}
        <button
          type="button"
          onClick={openQuickScanModal}
          className="flex h-8 min-[360px]:h-9 sm:h-auto items-center gap-1 sm:gap-1.5 rounded-lg bg-gradient-to-r from-cyan-500 to-blue-600 px-2 min-[360px]:px-2.5 lg:px-3.5 py-1.5 text-[11px] min-[360px]:text-xs font-semibold text-white shadow-lg shadow-cyan-500/20 hover:from-cyan-400 hover:to-blue-500 transition-all cursor-pointer shrink-0"
        >
          <Shield className="h-3.5 w-3.5 shrink-0 hidden min-[360px]:inline" />
          <span className="lg:hidden">{L('Scan', 'ಸ್ಕ್ಯಾನ್', 'स्कैन')}</span>
          <span className="hidden lg:inline">{t('nav.quickScan')}</span>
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
                aria-label={t('nav.searchPlaceholder')}
                placeholder={t('nav.searchPlaceholder')}
                className="w-full min-w-0 bg-transparent text-base sm:text-sm text-white placeholder-slate-400 focus:outline-none"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label={t('common.clear')}
                  className="text-slate-400 hover:text-white p-1 shrink-0 cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
              <button
                type="button"
                onClick={() => setShowSearchModal(false)}
                aria-label={t('common.close')}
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
