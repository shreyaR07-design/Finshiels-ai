import React, { useState, useEffect, useRef } from 'react';
import { Navbar } from './components/layout/Navbar';
import { Sidebar } from './components/layout/Sidebar';
import { DashboardOverview } from './components/modules/DashboardOverview';
import { ScamDetectionModule } from './components/modules/ScamDetectionModule';
import { FinancialFraudModule } from './components/modules/FinancialFraudModule';
import { UrlScannerModule } from './components/modules/UrlScannerModule';
import { UpiSafetyModule } from './components/modules/UpiSafetyModule';
import { ScreenshotAnalysisModule } from './components/modules/ScreenshotAnalysisModule';
import { SafetyCopilotModule } from './components/modules/SafetyCopilotModule';
import { IncidentCenterModule } from './components/modules/IncidentCenterModule';
import { AwarenessSimulatorModule } from './components/modules/AwarenessSimulatorModule';
import { AdminIntelligenceModule } from './components/modules/AdminIntelligenceModule';
import { HelpCenterModule } from './components/modules/HelpCenterModule';
import { VideoLibraryModule } from './components/modules/VideoLibraryModule';
import { RealTimeProtectionModule } from './components/modules/RealTimeProtectionModule';
import { AuthScreen } from './components/auth/AuthScreen';
import { QuickScanModal } from './components/common/QuickScanModal';
import { ToastProvider } from './components/common/Toast';
import {
  addNotification,
  getStoredNotifications,
  markAllNotificationsRead,
} from './services/storage';
import {
  checkServerHealth,
  ensureHelpCenterSession,
  logoutHelpCenterAccount,
  syncSupabaseSessionWithBackend,
} from './services/api';
import { isSupabaseConfigured } from './lib/supabaseClient';
import {
  createSpamReportInSupabase,
  fetchMySpamReports,
  getCurrentSupabaseSessionWithToken,
  signOutSupabase,
  subscribeSupabaseAuthChanges,
} from './services/supabaseService';
import { disconnectGmail } from './services/gmailOAuth';
import {
  IncidentRecord,
  AppNotification,
  AiStatusInfo,
  HelpCenterSessionInfo,
} from './types';
import { Shield } from 'lucide-react';
import { ImmersiveScene } from './components/3d/ImmersiveScene';
import { useLanguage } from './i18n/LanguageContext';

const ACTIVE_MODULE_STORAGE_KEY = 'finshield_active_module';
const PROTECTED_MODULES = new Set(['incidents', 'admin', 'protection']);
const VALID_MODULES = new Set([
  'dashboard',
  'scam',
  'fraud',
  'url',
  'upi',
  'screenshot',
  'copilot',
  'incidents',
  'simulator',
  'admin',
  'help',
  'videos',
  'protection',
]);

interface AuthPromptState {
  returnModule: string;
  featureLabel?: string;
}

export default function App() {
  const { language, t } = useLanguage();
  const L = (enText: string, knText: string, hiText: string) =>
    language === 'kn' ? knText : language === 'hi' ? hiText : enText;

  const [currentModule, setCurrentModule] = useState<string>(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      if (params.get('cf_order_id') || params.get('pay_handoff')) {
        return 'upi';
      }
      try {
        const saved = window.sessionStorage.getItem(ACTIVE_MODULE_STORAGE_KEY);
        if (saved && VALID_MODULES.has(saved)) {
          return saved;
        }
      } catch {
        // Ignore storage errors
      }
    }
    return 'dashboard';
  });
  const currentModuleRef = useRef(currentModule);
  currentModuleRef.current = currentModule;

  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState<boolean>(false);
  const [incidents, setIncidents] = useState<IncidentRecord[]>([]);
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [aiStatus, setAiStatus] = useState<AiStatusInfo>({
    aiAvailable: false,
    model: 'Rule-Based + Local OCR',
    ruleBasedReady: true,
    localOcrReady: true,
  });
  const [copilotContextText, setCopilotContextText] = useState<string | undefined>(undefined);
  const [quickScanOpen, setQuickScanOpen] = useState<boolean>(false);
  const [focusedIncidentId, setFocusedIncidentId] = useState<string | null>(null);
  const [authSession, setAuthSession] = useState<HelpCenterSessionInfo | null>(null);
  const [authChecking, setAuthChecking] = useState<boolean>(true);
  const [backendSynced, setBackendSynced] = useState<boolean>(false);
  const [passwordRecoveryMode, setPasswordRecoveryMode] = useState<boolean>(false);
  const [authPrompt, setAuthPrompt] = useState<AuthPromptState | null>(null);
  const [spamReportsLoading, setSpamReportsLoading] = useState<boolean>(false);
  const [spamReportsError, setSpamReportsError] = useState<string | null>(null);

  const getModuleDisplayName = (mod: string): string => {
    switch (mod) {
      case 'incidents':
        return t('nav.mod.incidentCenter');
      case 'admin':
        return t('nav.mod.adminIntelligence');
      case 'protection':
        return t('nav.mod.realtimeProtection');
      case 'help':
        return t('nav.mod.helpCenter');
      case 'scam':
        return t('nav.mod.scamDetection');
      case 'fraud':
        return t('nav.mod.financialFraud');
      case 'url':
        return t('nav.mod.urlScanner');
      case 'upi':
        return t('nav.mod.upiSafety');
      case 'screenshot':
        return t('nav.mod.screenshotAnalysis');
      default:
        return t('nav.mod.dashboard');
    }
  };

  // Persist active module in sessionStorage so refreshes preserve view
  useEffect(() => {
    try {
      if (typeof window !== 'undefined' && VALID_MODULES.has(currentModule)) {
        window.sessionStorage.setItem(ACTIVE_MODULE_STORAGE_KEY, currentModule);
      }
    } catch {
      // Ignore storage errors
    }
  }, [currentModule]);

  // Lock background scroll, listen for Escape, and auto-close drawer above 768px
  useEffect(() => {
    const mq = window.matchMedia('(min-width: 768px)');
    const handleBreakpointChange = (e: MediaQueryListEvent) => {
      if (e.matches) {
        setMobileMenuOpen(false);
      }
    };
    mq.addEventListener('change', handleBreakpointChange);

    if (!mobileMenuOpen) {
      return () => {
        mq.removeEventListener('change', handleBreakpointChange);
      };
    }

    const prevBodyOverflow = document.body.style.overflow;
    const prevHtmlOverflow = document.documentElement.style.overflow;
    document.body.style.overflow = 'hidden';
    document.documentElement.style.overflow = 'hidden';

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMobileMenuOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = prevBodyOverflow;
      document.documentElement.style.overflow = prevHtmlOverflow;
      window.removeEventListener('keydown', handleKeyDown);
      mq.removeEventListener('change', handleBreakpointChange);
    };
  }, [mobileMenuOpen]);

  // Restore Supabase session across reloads, keep Express session synced, and load public health status
  useEffect(() => {
    setNotifications(getStoredNotifications());
    checkServerHealth()
      .then((status) => {
        setAiStatus(status);
      })
      .catch(() => undefined);

    if (!isSupabaseConfigured) {
      ensureHelpCenterSession().catch(() => undefined);
      setAuthSession({ userId: '', isAuthenticated: false });
      if (PROTECTED_MODULES.has(currentModuleRef.current)) {
        setCurrentModule('dashboard');
      }
      setBackendSynced(false);
      setAuthChecking(false);
      return;
    }

    let active = true;

    const initAuth = async () => {
      try {
        const { sessionInfo, accessToken } = await getCurrentSupabaseSessionWithToken();
        if (!active) return;

        if (sessionInfo.isAuthenticated && accessToken) {
          try {
            const backendSession = await syncSupabaseSessionWithBackend(accessToken);
            if (!active) return;
            setAuthSession({
              ...sessionInfo,
              role: backendSession?.role || sessionInfo.role || 'user',
            });
            setBackendSynced(true);
          } catch {
            if (!active) return;
            setAuthSession(sessionInfo);
            setBackendSynced(false);
          }
        } else {
          await ensureHelpCenterSession().catch(() => undefined);
          if (!active) return;
          setAuthSession({ userId: '', isAuthenticated: false });
          setBackendSynced(false);
          if (PROTECTED_MODULES.has(currentModuleRef.current)) {
            setCurrentModule('dashboard');
          }
        }
      } catch {
        await ensureHelpCenterSession().catch(() => undefined);
        if (!active) return;
        setAuthSession({ userId: '', isAuthenticated: false });
        setBackendSynced(false);
        if (PROTECTED_MODULES.has(currentModuleRef.current)) {
          setCurrentModule('dashboard');
        }
      } finally {
        if (active) setAuthChecking(false);
      }
    };

    void initAuth();

    const unsubscribe = subscribeSupabaseAuthChanges(async (event, nextSession, rawSession) => {
      if (!active) return;
      if (event === 'PASSWORD_RECOVERY') {
        setPasswordRecoveryMode(true);
        return;
      }
      if (event === 'SIGNED_OUT') {
        setPasswordRecoveryMode(false);
        setIncidents([]);
        setSpamReportsError(null);
        setBackendSynced(false);
        setAuthSession(nextSession);
        if (PROTECTED_MODULES.has(currentModuleRef.current)) {
          setCurrentModule('dashboard');
        }
        return;
      }

      if (nextSession.isAuthenticated && rawSession?.access_token) {
        try {
          const backendSession = await syncSupabaseSessionWithBackend(rawSession.access_token);
          if (!active) return;
          setBackendSynced(true);
          setAuthSession({
            ...nextSession,
            role: backendSession?.role || nextSession.role || 'user',
          });
          return;
        } catch {
          if (!active) return;
          setBackendSynced(false);
        }
      }
      setAuthSession(nextSession);
    });

    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  const loadUserSpamReports = React.useCallback(async () => {
    if (!authSession?.isAuthenticated || !authSession.userId) {
      setIncidents([]);
      setSpamReportsError(null);
      return;
    }
    setSpamReportsLoading(true);
    setSpamReportsError(null);
    try {
      const rows = await fetchMySpamReports();
      setIncidents(rows);
    } catch (err: any) {
      setSpamReportsError(
        err?.message ||
          L(
            'Unable to load your submitted spam reports from Supabase.',
            'Supabase ನಿಂದ ನಿಮ್ಮ ಸಲ್ಲಿಸಿದ ಸ್ಪ್ಯಾಮ್ ವರದಿಗಳನ್ನು ಲೋಡ್ ಮಾಡಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ.',
            'Supabase से आपकी दर्ज की गई स्पैम रिपोर्ट लोड करने में असमर्थ।'
          )
      );
    } finally {
      setSpamReportsLoading(false);
    }
  }, [authSession?.isAuthenticated, authSession?.userId, language]);

  // Load user-scoped spam reports whenever authenticated
  useEffect(() => {
    if (!authSession?.isAuthenticated || !authSession.userId) {
      setIncidents([]);
      setSpamReportsError(null);
      return;
    }

    setNotifications(getStoredNotifications());
    void loadUserSpamReports();

    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      if (params.get('cf_order_id') || params.get('pay_handoff')) {
        setCurrentModule('upi');
      }
    }
  }, [authSession?.isAuthenticated, authSession?.userId, loadUserSpamReports]);

  const navigateToModule = (targetModule: string) => {
    setMobileMenuOpen(false);
    if (PROTECTED_MODULES.has(targetModule) && !authSession?.isAuthenticated) {
      setAuthPrompt({
        returnModule: targetModule,
        featureLabel: getModuleDisplayName(targetModule),
      });
      return;
    }
    setCurrentModule(targetModule);
  };

  const handleRequireAuth = (returnModule?: string, featureLabel?: string) => {
    setMobileMenuOpen(false);
    setQuickScanOpen(false);
    const target = returnModule || currentModuleRef.current || 'dashboard';
    setAuthPrompt({
      returnModule: target,
      featureLabel: featureLabel || getModuleDisplayName(target),
    });
  };

  const handleAuthenticated = async (session: HelpCenterSessionInfo) => {
    setPasswordRecoveryMode(false);
    let mergedSession = session;

    try {
      const { accessToken } = await getCurrentSupabaseSessionWithToken();
      if (accessToken) {
        const backendSession = await syncSupabaseSessionWithBackend(accessToken, true);
        setBackendSynced(true);
        mergedSession = {
          ...session,
          role: backendSession?.role || session.role || 'user',
        };
      }
    } catch {
      setBackendSynced(false);
    }

    setAuthSession(mergedSession);

    const requestedModule = authPrompt?.returnModule;
    setAuthPrompt(null);

    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      if (params.get('cf_order_id') || params.get('pay_handoff')) {
        setCurrentModule('upi');
        return;
      }
    }

    if (requestedModule && VALID_MODULES.has(requestedModule)) {
      setCurrentModule(requestedModule);
      return;
    }
    setCurrentModule(currentModuleRef.current || 'dashboard');
  };

  const handleLogout = async () => {
    try {
      await disconnectGmail();
    } catch {
      // Ignore Gmail cleanup errors
    }
    try {
      await signOutSupabase();
    } catch {
      // Ignore Supabase cleanup errors if unconfigured
    }
    try {
      await logoutHelpCenterAccount();
    } catch {
      // Ignore Express session cleanup errors
    }
    setAuthSession({ userId: '', isAuthenticated: false });
    setBackendSynced(false);
    setIncidents([]);
    setSpamReportsError(null);
    setPasswordRecoveryMode(false);
    setAuthPrompt(null);
    setMobileMenuOpen(false);
    setQuickScanOpen(false);
    if (PROTECTED_MODULES.has(currentModuleRef.current)) {
      setCurrentModule('dashboard');
    }
  };

  const handleSaveIncident = async (
    data: Omit<IncidentRecord, 'id' | 'caseNumber' | 'createdAt' | 'updatedAt' | 'notes'>
  ): Promise<IncidentRecord> => {
    if (!authSession?.isAuthenticated) {
      handleRequireAuth(
        currentModuleRef.current,
        L('Save & Submit Reports', 'ವರದಿಗಳನ್ನು ಉಳಿಸಿ ಮತ್ತು ಸಲ್ಲಿಸಿ', 'रिपोर्ट सहेजें और सबमिट करें')
      );
      throw new Error(
        L(
          'Please sign in to save or report incidents to your account.',
          'ನಿಮ್ಮ ಖಾತೆಗೆ ಘಟನೆಗಳನ್ನು ಉಳಿಸಲು ಅಥವಾ ವರದಿ ಮಾಡಲು ದಯವಿಟ್ಟು ಸೈನ್ ಇನ್ ಮಾಡಿ.',
          'अपने खाते में घटनाओं को सहेजने या रिपोर्ट करने के लिए कृपया साइन इन करें।'
        )
      );
    }

    const created = await createSpamReportInSupabase(data);
    setIncidents((prev) => [created, ...prev.filter((inc) => inc.id !== created.id)]);

    if (data.riskLevel === 'High' || data.riskLevel === 'Critical') {
      addNotification({
        title: L(
          `New ${data.riskLevel} Incident Flagged`,
          `ಹೊಸ ${data.riskLevel === 'Critical' ? 'ಗಂಭೀರ' : 'ಹೆಚ್ಚಿನ'} ಅಪಾಯದ ಪ್ರಕರಣ ಗುರುತಿಸಲಾಗಿದೆ`,
          `नई ${data.riskLevel === 'Critical' ? 'गंभीर' : 'उच्च'} जोखिम वाली घटना चिह्नित`
        ),
        message: L(
          `${data.title} (${created.caseNumber}) saved to your spam reports.`,
          `${data.title} (${created.caseNumber}) ನಿಮ್ಮ ಸ್ಪ್ಯಾಮ್ ವರದಿಗಳಲ್ಲಿ ಉಳಿಸಲಾಗಿದೆ.`,
          `${data.title} (${created.caseNumber}) आपकी स्पैम रिपोर्ट में सहेजी गई।`
        ),
        level: data.riskLevel,
        linkModule: 'incidents',
      });
    }
    setNotifications(getStoredNotifications());
    return created;
  };

  const handleSyncIncident = (synced: IncidentRecord) => {
    setIncidents((prev) => [synced, ...prev.filter((inc) => inc.id !== synced.id)]);
    setNotifications(getStoredNotifications());
  };

  const handleRefreshIncidents = () => {
    void loadUserSpamReports();
    setNotifications(getStoredNotifications());
  };

  const handleMarkNotificationsRead = () => {
    markAllNotificationsRead();
    setNotifications(getStoredNotifications());
  };

  const handleNavigateToCopilotWithContext = (contextText: string) => {
    setCopilotContextText(contextText);
    setCurrentModule('copilot');
  };

  if (authChecking) {
    return (
      <div className="min-h-[100dvh] w-full bg-[#040711] text-slate-200 flex flex-col items-center justify-center gap-3 p-6">
        <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-tr from-cyan-500 to-blue-600 shadow-lg shadow-cyan-500/20">
          <Shield className="h-6 w-6 text-white animate-pulse" />
        </div>
        <div className="text-sm font-mono text-slate-400">
          {L(
            'Verifying FinShield AI session...',
            'FinShield AI ಸೆಶನ್ ಪರಿಶೀಲಿಸಲಾಗುತ್ತಿದೆ...',
            'FinShield AI सत्र सत्यापित किया जा रहा है...'
          )}
        </div>
      </div>
    );
  }

  if (passwordRecoveryMode || (authPrompt && !authSession?.isAuthenticated)) {
    return (
      <AuthScreen
        onAuthenticated={(session) => void handleAuthenticated(session)}
        recoveryMode={passwordRecoveryMode}
        onRecoveryComplete={() => setPasswordRecoveryMode(false)}
        redirectFeatureName={authPrompt?.featureLabel}
        onCancel={
          passwordRecoveryMode
            ? undefined
            : () => {
                setAuthPrompt(null);
                if (PROTECTED_MODULES.has(currentModuleRef.current)) {
                  setCurrentModule('dashboard');
                }
              }
        }
      />
    );
  }

  return (
    <ToastProvider>
      <div className="min-h-[100dvh] w-full max-w-full overflow-x-clip bg-[#040711] text-slate-100 flex flex-col font-sans relative selection:bg-cyan-500/30 selection:text-cyan-200">
        {/* Ambient 3D Cyberspace Spatial Scene */}
        <ImmersiveScene activeModule={currentModule} />

        <div className="flex flex-1 w-full max-w-full relative z-10 min-w-0">
          {/* Collapsible Desktop Sidebar + Mobile Slide-out Drawer */}
          <Sidebar
            currentModule={currentModule}
            onSelectModule={navigateToModule}
            collapsed={sidebarCollapsed}
            onToggleCollapse={() => setSidebarCollapsed(!sidebarCollapsed)}
            mobileOpen={mobileMenuOpen}
            onCloseMobile={() => setMobileMenuOpen(false)}
            incidentCount={incidents.filter((i) => i.status === 'New').length}
            isAuthenticated={Boolean(authSession?.isAuthenticated)}
          />

          {/* Main Content Area */}
          <div className="flex-1 flex flex-col min-w-0 w-full">
            {/* Top Navbar */}
            <Navbar
              currentModule={currentModule}
              onNavigate={navigateToModule}
              onToggleSidebar={() => setMobileMenuOpen((prev) => !prev)}
              mobileMenuOpen={mobileMenuOpen}
              notifications={notifications}
              onMarkNotificationsRead={handleMarkNotificationsRead}
              aiStatus={aiStatus}
              openQuickScanModal={() => setQuickScanOpen(true)}
              incidents={incidents}
              onSelectIncident={(incident) => {
                setFocusedIncidentId(incident.id);
                navigateToModule('incidents');
              }}
              authSession={authSession}
              onLogout={() => void handleLogout()}
              onRequestSignIn={() =>
                handleRequireAuth(currentModule, getModuleDisplayName(currentModule))
              }
            />

            {/* Module View Container */}
            <main className="flex-1 p-3 sm:p-6 lg:p-8 max-w-7xl w-full mx-auto min-w-0">
              {currentModule === 'dashboard' && (
                <DashboardOverview
                  onNavigate={navigateToModule}
                  incidents={incidents}
                  notifications={notifications}
                  onOpenQuickScan={() => setQuickScanOpen(true)}
                  aiStatus={aiStatus}
                />
              )}

              {currentModule === 'scam' && (
                <ScamDetectionModule
                  onSaveAsIncident={handleSaveIncident}
                  onSyncIncident={handleSyncIncident}
                  onNavigateToCopilot={handleNavigateToCopilotWithContext}
                  aiStatus={aiStatus}
                  authSession={authSession}
                  onRequireAuth={(label) =>
                    handleRequireAuth('scam', label || getModuleDisplayName('scam'))
                  }
                />
              )}

              {currentModule === 'fraud' && (
                <FinancialFraudModule
                  incidents={incidents}
                  onSaveAsIncident={handleSaveIncident}
                  onSyncIncident={handleSyncIncident}
                  authSession={authSession}
                  onRequireAuth={(label) =>
                    handleRequireAuth('fraud', label || getModuleDisplayName('fraud'))
                  }
                />
              )}

              {currentModule === 'url' && (
                <UrlScannerModule
                  onSaveAsIncident={handleSaveIncident}
                  isAuthenticated={Boolean(authSession?.isAuthenticated)}
                  onRequireAuth={(label) =>
                    handleRequireAuth('url', label || getModuleDisplayName('url'))
                  }
                />
              )}

              {currentModule === 'upi' && (
                <UpiSafetyModule
                  onSaveAsIncident={handleSaveIncident}
                  aiStatus={aiStatus}
                  isAuthenticated={Boolean(authSession?.isAuthenticated)}
                  onRequireAuth={(label) =>
                    handleRequireAuth('upi', label || getModuleDisplayName('upi'))
                  }
                />
              )}

              {currentModule === 'screenshot' && (
                <ScreenshotAnalysisModule
                  onSaveAsIncident={handleSaveIncident}
                  aiStatus={aiStatus}
                  isAuthenticated={Boolean(authSession?.isAuthenticated)}
                  onRequireAuth={(label) =>
                    handleRequireAuth('screenshot', label || getModuleDisplayName('screenshot'))
                  }
                />
              )}

              {currentModule === 'copilot' && (
                <SafetyCopilotModule initialPrompt={copilotContextText} aiStatus={aiStatus} />
              )}

              {currentModule === 'incidents' && (
                <IncidentCenterModule
                  incidents={incidents}
                  onRefreshIncidents={handleRefreshIncidents}
                  onCreateIncident={handleSaveIncident}
                  focusedIncidentId={focusedIncidentId}
                  onFocusedIncidentHandled={() => setFocusedIncidentId(null)}
                  authSession={authSession}
                  backendSynced={backendSynced}
                  onRequireAuth={(label) =>
                    handleRequireAuth('incidents', label || getModuleDisplayName('incidents'))
                  }
                  reportsLoading={spamReportsLoading}
                  reportsError={spamReportsError}
                />
              )}

              {currentModule === 'simulator' && <AwarenessSimulatorModule />}

              {currentModule === 'admin' && (
                <AdminIntelligenceModule
                  incidents={incidents}
                  authSession={authSession}
                  backendSynced={backendSynced}
                  onRequireAuth={(label) =>
                    handleRequireAuth('admin', label || getModuleDisplayName('admin'))
                  }
                  onSessionUpdated={(updatedSession) => setAuthSession(updatedSession)}
                />
              )}

              {currentModule === 'help' && (
                <HelpCenterModule
                  authSession={authSession}
                  onLogout={() => void handleLogout()}
                  onRequireAuth={(label) =>
                    handleRequireAuth('help', label || getModuleDisplayName('help'))
                  }
                />
              )}

              {currentModule === 'videos' && <VideoLibraryModule />}

              {currentModule === 'protection' && (
                <RealTimeProtectionModule
                  onSaveAsIncident={async (inc) => {
                    await handleSaveIncident(inc);
                  }}
                  onNavigateToCopilot={handleNavigateToCopilotWithContext}
                />
              )}
            </main>

            {/* Platform Footer */}
            <footer className="border-t border-slate-900 bg-[#040711]/90 px-4 sm:px-6 py-4 text-xs text-slate-500 flex flex-col sm:flex-row items-center justify-between gap-3 text-center sm:text-left">
              <div className="flex items-center justify-center sm:justify-start gap-2">
                <Shield className="h-4 w-4 text-cyan-400 shrink-0" />
                <span>{t('nav.footerNotice')}</span>
              </div>

              <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-[11px]">
                <span>{L('Command Center v3.0', 'ಕಮಾಂಡ್ ಸೆಂಟರ್ v3.0', 'कमांड सेंटर v3.0')}</span>
                <span className="hidden sm:inline">•</span>
                <span>{t('common.helpline1930')}</span>
                <span className="hidden sm:inline">•</span>
                <span className="text-slate-400">
                  {L(
                    'Never input live credentials',
                    'ಲೈವ್ ಪಾಸ್‌ವರ್ಡ್ / PIN ನಮೂದಿಸಬೇಡಿ',
                    'कभी भी लाइव पासवर्ड या पिन दर्ज न करें'
                  )}
                </span>
              </div>
            </footer>
          </div>
        </div>

        {/* Global Quick Scan Modal */}
        <QuickScanModal
          isOpen={quickScanOpen}
          onClose={() => setQuickScanOpen(false)}
          onSaveIncident={handleSaveIncident}
          isAuthenticated={Boolean(authSession?.isAuthenticated)}
          onRequireAuth={(label) =>
            handleRequireAuth(
              currentModule,
              label || L('Quick Scan Incident Save', 'ತ್ವರಿತ ಸ್ಕ್ಯಾನ್ ಪ್ರಕರಣ ಉಳಿಕೆ', 'त्वरित स्कैन मामला सहेजना')
            )
          }
        />
      </div>
    </ToastProvider>
  );
}
