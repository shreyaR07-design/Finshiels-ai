import React, { useState, useEffect } from 'react';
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
import { QuickScanModal } from './components/common/QuickScanModal';
import { ToastProvider } from './components/common/Toast';
import {
  addNotification,
  getStoredIncidents,
  saveIncident,
  replaceStoredIncidents,
  getStoredNotifications,
  markAllNotificationsRead,
} from './services/storage';
import {
  checkServerHealth,
  createServerIncident,
  fetchServerIncidents,
} from './services/api';
import { IncidentRecord, AppNotification, AiStatusInfo } from './types';
import { Shield } from 'lucide-react';
import { ImmersiveScene } from './components/3d/ImmersiveScene';

export default function App() {
  const [currentModule, setCurrentModule] = useState<string>(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      if (params.get('cf_order_id') || params.get('pay_handoff')) {
        return 'upi';
      }
    }
    return 'dashboard';
  });
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(false);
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

  // Ingest storage, server incidents, and live AI health status
  useEffect(() => {
    const localIncidents = getStoredIncidents();
    setIncidents(localIncidents);
    setNotifications(getStoredNotifications());

    fetchServerIncidents()
      .then((serverList) => {
        if (Array.isArray(serverList) && serverList.length > 0) {
          const mergedMap = new Map<string, IncidentRecord>();
          for (const item of serverList) {
            mergedMap.set(item.id, item);
          }
          for (const item of localIncidents) {
            if (!mergedMap.has(item.id)) {
              mergedMap.set(item.id, item);
            }
          }
          const merged = Array.from(mergedMap.values()).sort(
            (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
          );
          replaceStoredIncidents(merged);
          setIncidents(merged);
        }
      })
      .catch(() => undefined);

    checkServerHealth().then((status) => {
      setAiStatus(status);
    });

    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      if (params.get('cf_order_id') || params.get('pay_handoff')) {
        setCurrentModule('upi');
      }
    }
  }, []);

  const handleSaveIncident = async (
    data: Omit<IncidentRecord, 'id' | 'caseNumber' | 'createdAt' | 'updatedAt' | 'notes'>
  ) => {
    try {
      const created = await createServerIncident(data);
      const current = getStoredIncidents().filter((inc) => inc.id !== created.id);
      const next = [created, ...current];
      replaceStoredIncidents(next);
      if (data.riskLevel === 'High' || data.riskLevel === 'Critical') {
        addNotification({
          title: `New ${data.riskLevel} Incident Flagged`,
          message: `${data.title} (${created.caseNumber}) recorded in case repository.`,
          level: data.riskLevel,
          linkModule: 'incidents',
        });
      }
      setIncidents(next);
      setNotifications(getStoredNotifications());
    } catch {
      saveIncident(data);
      setIncidents(getStoredIncidents());
      setNotifications(getStoredNotifications());
    }
  };

  const handleRefreshIncidents = () => {
    setIncidents(getStoredIncidents());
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

  return (
    <ToastProvider>
      <div className="min-h-screen bg-[#040711] text-slate-100 flex flex-col font-sans relative selection:bg-cyan-500/30 selection:text-cyan-200">
        {/* Ambient 3D Cyberspace Spatial Scene */}
        <ImmersiveScene activeModule={currentModule} />

        <div className="flex flex-1 relative z-10">
          {/* Collapsible Left Sidebar */}
          <Sidebar
            currentModule={currentModule}
            onSelectModule={(mod) => setCurrentModule(mod)}
            collapsed={sidebarCollapsed}
            onToggleCollapse={() => setSidebarCollapsed(!sidebarCollapsed)}
            incidentCount={incidents.filter((i) => i.status === 'New').length}
          />

          {/* Main Content Area */}
          <div className="flex-1 flex flex-col min-w-0">
            {/* Top Navbar */}
            <Navbar
              currentModule={currentModule}
              onNavigate={(mod) => setCurrentModule(mod)}
              onToggleSidebar={() => setSidebarCollapsed(!sidebarCollapsed)}
              notifications={notifications}
              onMarkNotificationsRead={handleMarkNotificationsRead}
              aiStatus={aiStatus}
              openQuickScanModal={() => setQuickScanOpen(true)}
            />

            {/* Module View Container */}
            <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-7xl w-full mx-auto">
              {currentModule === 'dashboard' && (
                <DashboardOverview
                  onNavigate={(mod) => setCurrentModule(mod)}
                  incidents={incidents}
                  notifications={notifications}
                  onOpenQuickScan={() => setQuickScanOpen(true)}
                  aiStatus={aiStatus}
                />
              )}

              {currentModule === 'scam' && (
                <ScamDetectionModule
                  onSaveAsIncident={handleSaveIncident}
                  onNavigateToCopilot={handleNavigateToCopilotWithContext}
                  aiStatus={aiStatus}
                />
              )}

              {currentModule === 'fraud' && (
                <FinancialFraudModule onSaveAsIncident={handleSaveIncident} />
              )}

              {currentModule === 'url' && (
                <UrlScannerModule onSaveAsIncident={handleSaveIncident} />
              )}

              {currentModule === 'upi' && (
                <UpiSafetyModule onSaveAsIncident={handleSaveIncident} aiStatus={aiStatus} />
              )}

              {currentModule === 'screenshot' && (
                <ScreenshotAnalysisModule onSaveAsIncident={handleSaveIncident} aiStatus={aiStatus} />
              )}

              {currentModule === 'copilot' && (
                <SafetyCopilotModule initialPrompt={copilotContextText} aiStatus={aiStatus} />
              )}

              {currentModule === 'incidents' && (
                <IncidentCenterModule
                  incidents={incidents}
                  onRefreshIncidents={handleRefreshIncidents}
                  onCreateIncident={handleSaveIncident}
                />
              )}

              {currentModule === 'simulator' && <AwarenessSimulatorModule />}

              {currentModule === 'admin' && (
                <AdminIntelligenceModule incidents={incidents} />
              )}
            </main>

            {/* Platform Footer */}
            <footer className="border-t border-slate-900 bg-[#040711]/90 px-6 py-4 text-xs text-slate-500 flex flex-col sm:flex-row items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Shield className="h-4 w-4 text-cyan-400" />
                <span>
                  <strong>FinShield AI</strong> — Financial Fraud & Scam Prevention Platform.
                </span>
              </div>

              <div className="flex items-center gap-4 text-[11px]">
                <span>Command Center v3.0</span>
                <span>•</span>
                <span>1930 Cyber Helpline Integrated</span>
                <span>•</span>
                <span className="text-slate-400">Never input live credentials</span>
              </div>
            </footer>
          </div>
        </div>

        {/* Global Quick Scan Modal */}
        <QuickScanModal
          isOpen={quickScanOpen}
          onClose={() => setQuickScanOpen(false)}
          onSaveIncident={handleSaveIncident}
        />
      </div>
    </ToastProvider>
  );
}
