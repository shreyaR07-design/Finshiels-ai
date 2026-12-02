import React, { useEffect, useState } from 'react';
import {
  ShieldAlert,
  Search,
  Download,
  PlusCircle,
  CheckCircle2,
  X,
  Printer,
  ChevronRight,
  Database,
  AlertCircle,
  ExternalLink,
  FileText,
  RefreshCw,
} from 'lucide-react';
import { FileCheck2, Send } from 'lucide-react';
import { HelpCenterSessionInfo, IncidentRecord, RiskLevel } from '../../types';
import { RiskBadge } from '../common/RiskBadge';
import {
  addIncidentNote,
  getStoredIncidents,
  replaceStoredIncidents,
  saveIncident,
  updateIncidentStatus,
} from '../../services/storage';
import { addServerIncidentNote, updateServerIncidentStatus } from '../../services/api';
import { exportIncidentRecordPdf } from '../../services/transactionCaseHelper';
import { HolographicPanel } from '../3d/HolographicPanel';
import { DepthCard } from '../3d/DepthCard';
import { ThreeDButton } from '../3d/ThreeDButton';
import { CybersecurityCasePortal } from './CybersecurityCasePortal';
import { useLanguage } from '../../i18n/LanguageContext';
import { formatDateTimeIST, sortByNewestCreatedAt } from '../../utils/dateTime';

interface IncidentCenterModuleProps {
  incidents: IncidentRecord[];
  onRefreshIncidents: () => void;
  onCreateIncident?: (
    incident: Omit<IncidentRecord, 'id' | 'caseNumber' | 'createdAt' | 'updatedAt' | 'notes'>
  ) => Promise<IncidentRecord | void> | void;
  onOpenCreateModal?: () => void;
  focusedIncidentId?: string | null;
  onFocusedIncidentHandled?: () => void;
  authSession?: HelpCenterSessionInfo | null;
  backendSynced?: boolean;
  onRequireAuth?: (featureLabel?: string) => void;
  reportsLoading?: boolean;
  reportsError?: string | null;
}

const SOURCE_OPTIONS: IncidentRecord['source'][] = [
  'Manual Report',
  'Message Scanner',
  'Transaction CSV',
  'URL Scanner',
  'UPI Assistant',
  'Screenshot OCR',
  'FinShield Secure Pay',
];

export const IncidentCenterModule: React.FC<IncidentCenterModuleProps> = ({
  incidents,
  onRefreshIncidents,
  onCreateIncident,
  focusedIncidentId,
  onFocusedIncidentHandled,
  authSession,
  backendSynced = false,
  onRequireAuth,
  reportsLoading = false,
  reportsError = null,
}) => {
  const { language, t, localizeRisk, localizeIncidentStatus, formatDateTime } = useLanguage();
  const L = (enText: string, knText: string, hiText: string) =>
    language === 'kn' ? knText : language === 'hi' ? hiText : enText;
  const dateLocale = language === 'kn' ? 'kn-IN' : language === 'hi' ? 'hi-IN' : 'en-IN';
  const localizeSource = (src: IncidentRecord['source'] | string) => {
    const map: Record<string, [string, string]> = {
      'Manual Report': ['ಹಸ್ತಚಾಲಿತ ವರದಿ', 'मैनुअल रिपोर्ट'],
      'Message Scanner': ['ಸಂದೇಶ ಸ್ಕ್ಯಾನರ್', 'संदेश स्कैनर'],
      'Transaction CSV': ['ವಹಿವಾಟು CSV', 'लेनदेन CSV'],
      'URL Scanner': ['URL ಸ್ಕ್ಯಾನರ್', 'URL स्कैनर'],
      'UPI Assistant': ['UPI ಸಹಾಯಕ', 'UPI सहायक'],
      'Screenshot OCR': ['ಸ್ಕ್ರೀನ್‌ಶಾಟ್ OCR', 'स्क्रीनशॉट OCR'],
      'FinShield Secure Pay': ['FinShield ಸೆಕ್ಯೂರ್ ಪೇ', 'FinShield सिक्योर पे'],
    };
    const entry = map[src];
    if (entry) return language === 'kn' ? entry[0] : language === 'hi' ? entry[1] : src;
    return src;
  };
  const localizeStatus = (status: string) => {
    if (status === 'New') return L('New', 'ಹೊಸದು', 'नया');
    if (status === 'False Positive') return L('False Positive', 'ತಪ್ಪು ಎಚ್ಚರಿಕೆ', 'गलत अलर्ट');
    return localizeIncidentStatus(status);
  };

  const [activeTab, setActiveTab] = useState<'report' | 'track' | 'repository'>(() =>
    focusedIncidentId ? 'repository' : 'report'
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [riskFilter, setRiskFilter] = useState<string>('ALL');
  const [selectedIncident, setSelectedIncident] = useState<IncidentRecord | null>(null);
  const [newNoteText, setNewNoteText] = useState('');
  const [updatingAction, setUpdatingAction] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [printingIncident, setPrintingIncident] = useState<IncidentRecord | null>(null);

  // Manual Incident Entry modal state
  const [manualModalOpen, setManualModalOpen] = useState(false);
  const [manualTitle, setManualTitle] = useState('');
  const [manualSenderName, setManualSenderName] = useState('');
  const [manualSenderContact, setManualSenderContact] = useState('');
  const [manualSource, setManualSource] = useState<IncidentRecord['source']>('Manual Report');
  const [manualRiskLevel, setManualRiskLevel] = useState<RiskLevel>('High');
  const [manualRiskScore, setManualRiskScore] = useState<number>(75);
  const [manualSummary, setManualSummary] = useState('');
  const [manualRawSnippet, setManualRawSnippet] = useState('');
  const [manualError, setManualError] = useState<string | null>(null);
  const [manualSubmitting, setManualSubmitting] = useState(false);

  useEffect(() => {
    const clearPrint = () => setPrintingIncident(null);
    window.addEventListener('afterprint', clearPrint);
    return () => window.removeEventListener('afterprint', clearPrint);
  }, []);

  // Keep selectedIncident synced when incidents list refreshes
  useEffect(() => {
    if (!selectedIncident) return;
    const latest = incidents.find((item) => item.id === selectedIncident.id);
    if (latest) {
      setSelectedIncident(latest);
    }
  }, [incidents, selectedIncident?.id]);

  // Open incident dossier directly when selected via global Navbar search
  useEffect(() => {
    if (!focusedIncidentId) return;
    setActiveTab('repository');
    const target = incidents.find((item) => item.id === focusedIncidentId);
    if (target) {
      setActionError(null);
      setSelectedIncident(target);
      onFocusedIncidentHandled?.();
    }
  }, [focusedIncidentId, incidents, onFocusedIncidentHandled]);

  // Filtering & sorting newest first
  const filteredIncidents = sortByNewestCreatedAt(
    incidents.filter((inc) => {
      const matchQuery =
        inc.caseNumber.toLowerCase().includes(searchQuery.toLowerCase()) ||
        inc.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
        inc.summary.toLowerCase().includes(searchQuery.toLowerCase()) ||
        inc.source.toLowerCase().includes(searchQuery.toLowerCase());

      const matchStatus = statusFilter === 'ALL' || inc.status === statusFilter;
      const matchRisk = riskFilter === 'ALL' || inc.riskLevel.toUpperCase() === riskFilter.toUpperCase();

      return matchQuery && matchStatus && matchRisk;
    })
  );

  const syncUpdatedRecordToLocal = (updatedRecord: IncidentRecord) => {
    const current = getStoredIncidents();
    const exists = current.some((inc) => inc.id === updatedRecord.id);
    const next = exists
      ? current.map((inc) => (inc.id === updatedRecord.id ? updatedRecord : inc))
      : [updatedRecord, ...current];
    replaceStoredIncidents(next);
  };

  const handleStatusChange = async (newStatus: IncidentRecord['status']) => {
    if (!selectedIncident || updatingAction) return;
    setUpdatingAction(true);
    setActionError(null);
    try {
      const updated = await updateServerIncidentStatus(selectedIncident.id, newStatus);
      syncUpdatedRecordToLocal(updated);
      setSelectedIncident(updated);
      onRefreshIncidents();
    } catch {
      const localUpdated = updateIncidentStatus(selectedIncident.id, newStatus);
      if (localUpdated) {
        setSelectedIncident(localUpdated);
        onRefreshIncidents();
      } else {
        setActionError(
          L(
            'Unable to update case status right now.',
            'ಈಗ ಪ್ರಕರಣದ ಸ್ಥಿತಿಯನ್ನು ನವೀಕರಿಸಲು ಸಾಧ್ಯವಾಗುತ್ತಿಲ್ಲ.',
            'अभी मामले की स्थिति अपडेट करने में असमर्थ।'
          )
        );
      }
    } finally {
      setUpdatingAction(false);
    }
  };

  const handleAddNote = async () => {
    if (!selectedIncident || !newNoteText.trim() || updatingAction) return;
    const noteText = newNoteText.trim();
    setUpdatingAction(true);
    setActionError(null);
    try {
      const updated = await addServerIncidentNote(selectedIncident.id, noteText);
      syncUpdatedRecordToLocal(updated);
      setSelectedIncident(updated);
      setNewNoteText('');
      onRefreshIncidents();
    } catch {
      const localUpdated = addIncidentNote(selectedIncident.id, noteText);
      if (localUpdated) {
        setSelectedIncident(localUpdated);
        setNewNoteText('');
        onRefreshIncidents();
      } else {
        setActionError(
          L(
            'Unable to append investigation note.',
            'ತನಿಖಾ ಟಿಪ್ಪಣಿಯನ್ನು ಸೇರಿಸಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ.',
            'जांच नोट जोड़ने में असमर्थ।'
          )
        );
      }
    } finally {
      setUpdatingAction(false);
    }
  };

  const handleExportJson = () => {
    const blob = new Blob([JSON.stringify(incidents, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', `finshield_incidents_export_${Date.now()}.json`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const handlePrintReport = (inc: IncidentRecord) => {
    setPrintingIncident(inc);
    setTimeout(() => {
      window.print();
    }, 60);
  };

  const handleManualSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualTitle.trim() || !manualSummary.trim()) {
      setManualError(
        L(
          'Please provide both an incident title and a concise threat summary.',
          'ದಯವಿಟ್ಟು ಘಟನೆಯ ಶೀರ್ಷಿಕೆ ಮತ್ತು ಸಂಕ್ಷಿಪ್ತ ಅಪಾಯದ ಸಾರಾಂಶ ಎರಡನ್ನೂ ನೀಡಿ.',
          'कृपया घटना का शीर्षक और संक्षिप्त खतरा सारांश दोनों दर्ज करें।'
        )
      );
      return;
    }

    setManualError(null);
    setManualSubmitting(true);
    const clampedScore = Math.max(0, Math.min(100, Math.round(Number(manualRiskScore) || 0)));

    const payload: Omit<IncidentRecord, 'id' | 'caseNumber' | 'createdAt' | 'updatedAt' | 'notes'> = {
      title: manualTitle.trim(),
      senderName: manualSenderName.trim() || undefined,
      senderContact: manualSenderContact.trim() || undefined,
      source: manualSource,
      riskLevel: manualRiskLevel,
      riskScore: clampedScore,
      status: 'New',
      summary: manualSummary.trim(),
      rawDataSnippet: manualRawSnippet.trim() || manualSummary.trim(),
      detectedIndicators: [
        `${L('Manually Logged', 'ಹಸ್ತಚಾಲಿತವಾಗಿ ದಾಖಲಿಸಲಾಗಿದೆ', 'मैन्युअल रूप से दर्ज')} (${localizeSource(manualSource)})`,
        `${t('common.severity')}: ${localizeRisk(manualRiskLevel)}`,
      ],
      recommendedActions: [
        L(
          'Preserve screenshot, SMS headers, or UTR confirmation evidence.',
          'ಸ್ಕ್ರೀನ್‌ಶಾಟ್, SMS ಹೆಡರ್‌ಗಳು ಅಥವಾ UTR ದೃಢೀಕರಣ ಪುರಾವೆಗಳನ್ನು ಸುರಕ್ಷಿತವಾಗಿಡಿ.',
          'स्क्रीनशॉट, SMS हेडर या UTR पुष्टिकरण साक्ष्य सुरक्षित रखें।'
        ),
        L(
          'If monetary transfer occurred, contact National Cyber Helpline 1930 immediately.',
          'ಹಣ ವರ್ಗಾವಣೆಯಾಗಿದ್ದರೆ, ತಕ್ಷಣ ರಾಷ್ಟ್ರೀಯ ಸೈಬರ್ ಸಹಾಯವಾಣಿ 1930 ಗೆ ಕರೆ ಮಾಡಿ.',
          'यदि धन हस्तांतरण हुआ है, तो तुरंत राष्ट्रीय साइबर हेल्पलाइन 1930 पर संपर्क करें।'
        ),
      ],
    };

    try {
      if (onCreateIncident) {
        await onCreateIncident(payload);
      } else {
        saveIncident(payload);
        onRefreshIncidents();
      }
      setManualTitle('');
      setManualSenderName('');
      setManualSenderContact('');
      setManualSummary('');
      setManualRawSnippet('');
      setManualRiskLevel('High');
      setManualRiskScore(75);
      setManualSource('Manual Report');
      setManualModalOpen(false);
    } catch (err: any) {
      setManualError(
        err?.message ||
          L(
            'Unable to save manual incident report.',
            'ಹಸ್ತಚಾಲಿತ ಘಟನೆ ವರದಿಯನ್ನು ಉಳಿಸಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ.',
            'मैन्युअल घटना रिपोर्ट सहेजने में असमर्थ।'
          )
      );
    } finally {
      setManualSubmitting(false);
    }
  };

  const newCount = incidents.filter((i) => i.status === 'New').length;
  const underReviewCount = incidents.filter((i) => i.status === 'Under Review').length;
  const resolvedCount = incidents.filter((i) => i.status === 'Resolved').length;

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-800/80 pb-5">
        <div className="min-w-0">
          <h2 className="text-xl sm:text-3xl font-black text-white flex items-start sm:items-center gap-2.5 sm:gap-3">
            <ShieldAlert className="h-6 w-6 sm:h-7 sm:w-7 text-cyan-400 shrink-0 mt-0.5 sm:mt-0" />
            <span>{t('incidentCenter.title')}</span>
          </h2>
          <p className="text-sm sm:text-base text-slate-300 mt-1.5 leading-relaxed">
            {t('incidentCenter.subtitle')}
          </p>
        </div>

        <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-2.5 sm:gap-3 w-full sm:w-auto">
          <ThreeDButton
            variant="secondary"
            size="md"
            icon={<Download className="h-4 w-4" />}
            onClick={handleExportJson}
            className="w-full sm:w-auto"
          >
            {L('Export All Cases', 'ಎಲ್ಲಾ ಪ್ರಕರಣಗಳನ್ನು ರಫ್ತು ಮಾಡಿ', 'सभी मामले निर्यात करें')}
          </ThreeDButton>

          <ThreeDButton
            variant="primary"
            size="md"
            icon={<PlusCircle className="h-4 w-4" />}
            onClick={() => {
              setManualError(null);
              setManualModalOpen(true);
            }}
            className="w-full sm:w-auto"
          >
            {L('Manual Incident Entry', 'ಹಸ್ತಚಾಲಿತ ಘಟನೆ ನಮೂದು', 'मैन्युअल घटना प्रविष्टि')}
          </ThreeDButton>
        </div>
      </div>

      {/* Sub-navigation Tabs */}
      <div className="flex flex-wrap items-center gap-2.5 border-b border-slate-800/80 pb-4">
        <button
          type="button"
          onClick={() => setActiveTab('report')}
          className={`inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-xs sm:text-sm font-bold transition-all cursor-pointer ${
            activeTab === 'report'
              ? 'bg-cyan-500 text-slate-950 shadow-lg shadow-cyan-500/20'
              : 'border border-slate-800 bg-slate-900/70 text-slate-300 hover:border-cyan-500/40 hover:text-white'
          }`}
        >
          <Send className="h-4 w-4" />
          <span>{t('casePortal.submitCaseBtn')}</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('track')}
          className={`inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-xs sm:text-sm font-bold transition-all cursor-pointer ${
            activeTab === 'track'
              ? 'bg-cyan-500 text-slate-950 shadow-lg shadow-cyan-500/20'
              : 'border border-slate-800 bg-slate-900/70 text-slate-300 hover:border-cyan-500/40 hover:text-white'
          }`}
        >
          <FileCheck2 className="h-4 w-4" />
          <span>{t('casePortal.trackTab')}</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('repository')}
          className={`inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-xs sm:text-sm font-bold transition-all cursor-pointer ${
            activeTab === 'repository'
              ? 'bg-cyan-500 text-slate-950 shadow-lg shadow-cyan-500/20'
              : 'border border-slate-800 bg-slate-900/70 text-slate-300 hover:border-cyan-500/40 hover:text-white'
          }`}
        >
          <Database className="h-4 w-4" />
          <span>
            {L(
              `Threat Incident Repository (${incidents.length})`,
              `ಬೆದರಿಕೆ ಘಟನೆಗಳ ಭಂಡಾರ (${incidents.length})`,
              `खतरा घटना भंडार (${incidents.length})`
            )}
          </span>
        </button>
      </div>

      {activeTab !== 'repository' ? (
        <CybersecurityCasePortal
          activeTab={activeTab}
          onTabChange={(tab) => setActiveTab(tab)}
          authSession={authSession}
          backendSynced={backendSynced}
          onRequireAuth={onRequireAuth}
        />
      ) : (
        <>
          {/* Triage Overview DepthCards */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <DepthCard glow="rose">
          <span className="text-xs sm:text-sm uppercase tracking-wider font-mono text-slate-400 font-bold">
            {L('New Unassigned Threats', 'ಹೊಸ ನಿಯೋಜಿಸದ ಬೆದರಿಕೆಗಳು', 'नए अनिर्दिष्ट खतरे')}
          </span>
          <div className="text-2xl sm:text-3xl font-black font-mono text-rose-400 mt-1">
            {newCount}
          </div>
          <div className="text-xs sm:text-sm text-rose-400 font-medium mt-1">
            {L('Requires immediate analyst triage', 'ತಕ್ಷಣದ ವಿಶ್ಲೇಷಕರ ಪರಿಶೀಲನೆ ಅಗತ್ಯವಿದೆ', 'तत्काल विश्लेषक जांच आवश्यक है')}
          </div>
        </DepthCard>

        <DepthCard glow="amber">
          <span className="text-xs sm:text-sm uppercase tracking-wider font-mono text-slate-400 font-bold">
            {L('Active Under Investigation', 'ತನಿಖೆಯ ಅಡಿಯಲ್ಲಿ ಸಕ್ರಿಯ', 'जांच के अधीन सक्रिय')}
          </span>
          <div className="text-2xl sm:text-3xl font-black font-mono text-amber-400 mt-1">
            {underReviewCount}
          </div>
          <div className="text-xs sm:text-sm text-amber-400 font-medium mt-1">
            {L('In review or settlement hold', 'ಪರಿಶೀಲನೆಯಲ್ಲಿ ಅಥವಾ ಹಣ ತಡೆಹಿಡಿಯಲಾಗಿದೆ', 'समीक्षा या निपटान रोक में')}
          </div>
        </DepthCard>

        <DepthCard glow="emerald">
          <span className="text-xs sm:text-sm uppercase tracking-wider font-mono text-slate-400 font-bold">
            {L('Resolved & Remediated', 'ಪರಿಹರಿಸಲಾಗಿದೆ ಮತ್ತು ಸರಿಪಡಿಸಲಾಗಿದೆ', 'समाधान और निवारण')}
          </span>
          <div className="text-2xl sm:text-3xl font-black font-mono text-emerald-400 mt-1">
            {resolvedCount}
          </div>
          <div className="text-xs sm:text-sm text-emerald-400 font-medium mt-1">
            {L('Bank account freezes confirmed', 'ಬ್ಯಾಂಕ್ ಖಾತೆ ತಡೆ ದೃಢೀಕರಿಸಲಾಗಿದೆ', 'बैंक खाता फ्रीज़ की पुष्टि हुई')}
          </div>
        </DepthCard>
      </div>

      {/* Filter and Fraud Case History Holographic Panel */}
      <HolographicPanel
        title={L('Fraud Case History & Incident Dossier Repository', 'ವಂಚನೆ ಪ್ರಕರಣ ಇತಿಹಾಸ ಮತ್ತು ದಾಖಲೆ ಭಂಡಾರ', 'धोखाधड़ी केस इतिहास और डोजियर भंडार')}
        subtitle={L(
          `Showing ${filteredIncidents.length} of ${incidents.length} logged cases`,
          `ದಾಖಲಾದ ${incidents.length} ಪ್ರಕರಣಗಳಲ್ಲಿ ${filteredIncidents.length} ತೋರಿಸಲಾಗುತ್ತಿದೆ`,
          `दर्ज ${incidents.length} मामलों में से ${filteredIncidents.length} दिखाए जा रहे हैं`
        )}
        icon={<Database className="h-5 w-5 text-cyan-400" />}
        glow="cyan"
        headerAction={
          <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-2 sm:gap-3 w-full sm:w-auto">
            <div className="relative w-full sm:w-auto">
              <Search className="absolute left-3 top-3 sm:top-2.5 h-4 w-4 text-slate-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={L('Search case, token, source...', 'ಪ್ರಕರಣ, ಟೋಕನ್, ಮೂಲ ಹುಡುಕಿ...', 'मामला, टोकन, स्रोत खोजें...')}
                className="w-full sm:w-48 min-h-[44px] sm:min-h-0 rounded-xl border border-slate-700 bg-slate-900 pl-9 pr-3 py-2 sm:py-1.5 text-base sm:text-sm text-slate-200 placeholder-slate-500 focus:border-cyan-500 focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-1 min-[400px]:grid-cols-2 sm:flex items-center gap-2 w-full sm:w-auto">
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="w-full sm:w-auto sm:min-w-[130px] min-w-0 min-h-[44px] sm:min-h-0 rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 sm:py-1.5 text-base sm:text-sm text-slate-200 focus:border-cyan-500 focus:outline-none"
              >
                <option value="ALL">{L('All Statuses', 'ಎಲ್ಲಾ ಸ್ಥಿತಿಗಳು', 'सभी स्थितियां')}</option>
                <option value="Scanned">{localizeStatus('Scanned')}</option>
                <option value="Reported">{localizeStatus('Reported')}</option>
                <option value="New">{localizeStatus('New')}</option>
                <option value="Under Review">{localizeStatus('Under Review')}</option>
                <option value="Resolved">{localizeStatus('Resolved')}</option>
                <option value="False Positive">{localizeStatus('False Positive')}</option>
              </select>

              <select
                value={riskFilter}
                onChange={(e) => setRiskFilter(e.target.value)}
                className="w-full sm:w-auto sm:min-w-[130px] min-w-0 min-h-[44px] sm:min-h-0 rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 sm:py-1.5 text-base sm:text-sm text-slate-200 focus:border-cyan-500 focus:outline-none"
              >
                <option value="ALL">{L('All Risk Levels', 'ಎಲ್ಲಾ ಅಪಾಯದ ಮಟ್ಟಗಳು', 'सभी जोखिम स्तर')}</option>
                <option value="CRITICAL">{localizeRisk('Critical')}</option>
                <option value="HIGH">{localizeRisk('High')}</option>
                <option value="MEDIUM">{localizeRisk('Medium')}</option>
                <option value="LOW">{localizeRisk('Low')}</option>
              </select>

              <button
                type="button"
                onClick={onRefreshIncidents}
                disabled={reportsLoading}
                className="inline-flex min-h-[44px] sm:min-h-0 items-center justify-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 sm:py-1.5 text-xs sm:text-sm font-semibold text-cyan-300 hover:border-cyan-500/50 hover:text-white transition-colors cursor-pointer disabled:opacity-50"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${reportsLoading ? 'animate-spin' : ''}`} />
                <span>{L('Refresh', 'ರಿಫ್ರೆಶ್', 'रीफ़्रेश')}</span>
              </button>
            </div>
          </div>
        }
      >
        {reportsError && (
          <div
            role="alert"
            className="mb-4 rounded-xl border border-rose-500/40 bg-rose-950/35 px-4 py-3 text-xs sm:text-sm text-rose-200 flex items-center gap-2"
          >
            <AlertCircle className="h-4 w-4 text-rose-400 shrink-0" />
            <span>{reportsError}</span>
          </div>
        )}

        <div className="divide-y divide-slate-800/80">
          {reportsLoading && incidents.length === 0 ? (
            <div className="py-12 text-center text-sm text-slate-400 flex items-center justify-center gap-2">
              <RefreshCw className="h-4 w-4 animate-spin text-cyan-400" />
              <span>
                {L(
                  'Loading your submitted spam reports...',
                  'ನಿಮ್ಮ ಸಲ್ಲಿಸಿದ ಸ್ಪ್ಯಾಮ್ ವರದಿಗಳನ್ನು ಲೋಡ್ ಮಾಡಲಾಗುತ್ತಿದೆ...',
                  'आपकी दर्ज की गई स्पैम रिपोर्ट लोड हो रही हैं...'
                )}
              </span>
            </div>
          ) : filteredIncidents.length === 0 ? (
            <div className="py-12 text-center space-y-3">
              <ShieldAlert className="h-10 w-10 text-slate-600 mx-auto" />
              <div className="text-base font-bold text-slate-300">
                {L('No matching incident dossiers found.', 'ಹೊಂದಾಣಿಕೆಯ ಘಟನೆ ದಾಖಲೆಗಳು ಕಂಡುಬಂದಿಲ್ಲ.', 'कोई मेल खाने वाली घटना फाइल नहीं मिली।')}
              </div>
              <p className="text-xs sm:text-sm text-slate-400 max-w-sm mx-auto">
                {L(
                  'Run a scam analysis or log a manual incident report to persist a case in the repository.',
                  'ಭಂಡಾರದಲ್ಲಿ ಪ್ರಕರಣವನ್ನು ದಾಖಲಿಸಲು ವಂಚನೆ ವಿಶ್ಲೇಷಣೆಯನ್ನು ನಡೆಸಿ ಅಥವಾ ಹಸ್ತಚಾಲಿತ ವರದಿಯನ್ನು ದಾಖಲಿಸಿ.',
                  'भंडार में मामला सहेजने के लिए घोटाला विश्लेषण चलाएं या मैन्युअल घटना रिपोर्ट दर्ज करें।'
                )}
              </p>
            </div>
          ) : (
            filteredIncidents.map((inc) => (
              <div
                key={inc.id}
                onClick={() => {
                  setActionError(null);
                  setSelectedIncident(inc);
                }}
                className="py-4 px-2 hover:bg-slate-800/40 rounded-xl transition-colors cursor-pointer flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4"
              >
                <div className="space-y-1.5 flex-1 min-w-0 w-full">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-sm font-bold text-cyan-300">
                      {inc.caseNumber}
                    </span>
                    <span className="rounded-lg bg-slate-800 px-2.5 py-0.5 text-xs font-mono text-slate-300 border border-slate-700">
                      {localizeSource(inc.source)}
                    </span>
                    <RiskBadge level={inc.riskLevel} score={inc.riskScore} size="sm" />
                    {typeof inc.suspectedAmount === 'number' && (
                      <span className="rounded-lg bg-amber-950/70 border border-amber-500/40 px-2.5 py-0.5 text-xs font-mono font-bold text-amber-300 tabular-nums">
                        ₹{inc.suspectedAmount.toLocaleString('en-IN')}
                      </span>
                    )}
                    <span
                      className={`rounded-lg px-2.5 py-0.5 text-xs font-semibold ${
                        inc.status === 'Reported' || inc.status === 'New'
                          ? 'bg-rose-950/80 text-rose-300 border border-rose-500/40'
                          : inc.status === 'Scanned'
                          ? 'bg-cyan-950/80 text-cyan-300 border border-cyan-500/40'
                          : inc.status === 'Under Review'
                          ? 'bg-amber-950/80 text-amber-300 border border-amber-500/40'
                          : inc.status === 'Resolved'
                          ? 'bg-emerald-950/80 text-emerald-300 border border-emerald-500/40'
                          : 'bg-slate-800 text-slate-400 border border-slate-700'
                      }`}
                    >
                      {localizeStatus(inc.status)}
                    </span>
                    {inc.senderContact && (
                      <span className="rounded-lg bg-slate-900 px-2.5 py-0.5 text-xs font-mono text-cyan-200 border border-slate-700 truncate max-w-[220px]">
                        {inc.senderContact}
                      </span>
                    )}
                  </div>

                  <h4 className="text-base sm:text-lg font-bold text-white [overflow-wrap:anywhere]">{inc.title}</h4>
                  <p className="text-xs sm:text-sm text-slate-300 line-clamp-2 leading-relaxed [overflow-wrap:anywhere]">
                    {inc.summary}
                  </p>
                </div>

                <div className="flex items-center justify-between sm:justify-end gap-3 w-full sm:w-auto shrink-0 text-slate-400">
                  <span className="text-xs font-mono text-slate-400 whitespace-nowrap">
                    {formatDateTimeIST(inc.createdAt, dateLocale)}
                  </span>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      exportIncidentRecordPdf(inc);
                    }}
                    title={L('Download PDF Case Report', 'PDF ಪ್ರಕರಣ ವರದಿ ಡೌನ್‌ಲೋಡ್ ಮಾಡಿ', 'PDF केस रिपोर्ट डाउनलोड करें')}
                    className="inline-flex items-center gap-1 rounded-lg border border-cyan-500/35 bg-cyan-950/40 px-2.5 py-1.5 text-xs font-semibold text-cyan-200 hover:bg-cyan-900/50 transition-colors cursor-pointer"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>PDF</span>
                  </button>
                  <ChevronRight className="h-5 w-5 text-cyan-400" />
                </div>
              </div>
            ))
          )}
        </div>
      </HolographicPanel>
        </>
      )}

      {/* Manual Incident Entry Modal */}
      {manualModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/80 backdrop-blur-sm">
          <form
            onSubmit={handleManualSubmit}
            className="w-full max-w-xl max-h-[90dvh] overflow-y-auto rounded-2xl border border-cyan-500/40 bg-[#0c1427] p-4 sm:p-6 shadow-2xl space-y-4"
          >
            <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-800">
              <div className="flex items-center gap-2.5 min-w-0">
                <PlusCircle className="h-5 w-5 text-cyan-400 shrink-0" />
                <h3 className="text-base sm:text-lg font-bold text-white">
                  {L('Manual Incident Case Entry', 'ಹಸ್ತಚಾಲಿತ ಘಟನೆ ಪ್ರಕರಣ ದಾಖಲಾತಿ', 'मैनुअल घटना केस प्रविष्टि')}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setManualModalOpen(false)}
                aria-label={t('common.close')}
                className="h-10 w-10 shrink-0 flex items-center justify-center rounded-lg text-slate-400 hover:bg-slate-800 hover:text-white cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="space-y-3">
              <div>
                <label className="block text-xs font-mono uppercase text-slate-300 mb-1">
                  {L('Incident Title *', 'ಘಟನೆಯ ಶೀರ್ಷಿಕೆ *', 'घटना का शीर्षक *')}
                </label>
                <input
                  type="text"
                  value={manualTitle}
                  onChange={(e) => setManualTitle(e.target.value)}
                  placeholder={L(
                    'e.g., Suspicious Courier Customs Payment Demand',
                    'ಉದಾ., ಅನುಮಾನಾಸ್ಪದ ಕೊರಿಯರ್ ಕಸ್ಟಮ್ಸ್ ಪಾವತಿ ಬೇಡಿಕೆ',
                    'जैसे, संदिग्ध कूरियर कस्टम भुगतान मांग'
                  )}
                  className="w-full min-h-[44px] sm:min-h-0 rounded-xl border border-slate-700 bg-[#050a17] px-3.5 py-2.5 text-base sm:text-sm text-white placeholder-slate-500 focus:border-cyan-500 focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-mono uppercase text-slate-300 mb-1">
                    {L('Sender Name', 'ಕಳುಹಿಸಿದವರ ಹೆಸರು', 'प्रेषक का नाम')}
                  </label>
                  <input
                    type="text"
                    value={manualSenderName}
                    onChange={(e) => setManualSenderName(e.target.value)}
                    placeholder={L(
                      'e.g., Fake Bank KYC / John Doe',
                      'ಉದಾ., ನಕಲಿ ಬ್ಯಾಂಕ್ KYC',
                      'जैसे, नकली बैंक KYC'
                    )}
                    className="w-full min-h-[44px] sm:min-h-0 rounded-xl border border-slate-700 bg-[#050a17] px-3.5 py-2 text-base sm:text-sm text-white placeholder-slate-500 focus:border-cyan-500 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-mono uppercase text-slate-300 mb-1">
                    {L('Sender Contact (Phone / VPA / URL)', 'ಕಳುಹಿಸಿದವರ ಸಂಪರ್ಕ (ಫೋನ್ / VPA / URL)', 'प्रेषक संपर्क (फ़ोन / VPA / URL)')}
                  </label>
                  <input
                    type="text"
                    value={manualSenderContact}
                    onChange={(e) => setManualSenderContact(e.target.value)}
                    placeholder={L(
                      'e.g., +91-98xxxx / fraud@ybl',
                      'ಉದಾ., +91-98xxxx / fraud@ybl',
                      'जैसे, +91-98xxxx / fraud@ybl'
                    )}
                    className="w-full min-h-[44px] sm:min-h-0 rounded-xl border border-slate-700 bg-[#050a17] px-3.5 py-2 text-base sm:text-sm font-mono text-cyan-200 placeholder-slate-500 focus:border-cyan-500 focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-mono uppercase text-slate-300 mb-1">
                    {L('Source Module', 'ಮೂಲ ಮಾಡ್ಯೂಲ್', 'स्रोत मॉड्यूल')}
                  </label>
                  <select
                    value={manualSource}
                    onChange={(e) => setManualSource(e.target.value as IncidentRecord['source'])}
                    className="w-full min-h-[44px] sm:min-h-0 rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-base sm:text-sm text-slate-200 focus:border-cyan-500 focus:outline-none"
                  >
                    {SOURCE_OPTIONS.map((src) => (
                      <option key={src} value={src}>
                        {localizeSource(src)}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-mono uppercase text-slate-300 mb-1">
                    {L('Risk Level', 'ಅಪಾಯದ ಮಟ್ಟ', 'जोखिम स्तर')}
                  </label>
                  <select
                    value={manualRiskLevel}
                    onChange={(e) => setManualRiskLevel(e.target.value as RiskLevel)}
                    className="w-full min-h-[44px] sm:min-h-0 rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-base sm:text-sm text-slate-200 focus:border-cyan-500 focus:outline-none"
                  >
                    <option value="Low">{localizeRisk('Low')}</option>
                    <option value="Medium">{localizeRisk('Medium')}</option>
                    <option value="High">{localizeRisk('High')}</option>
                    <option value="Critical">{localizeRisk('Critical')}</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-mono uppercase text-slate-300 mb-1">
                    {L('Risk Score (0-100)', 'ಅಪಾಯದ ಅಂಕ (0-100)', 'जोखिम स्कोर (0-100)')}
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    value={manualRiskScore}
                    onChange={(e) => setManualRiskScore(Number(e.target.value))}
                    className="w-full min-h-[44px] sm:min-h-0 rounded-xl border border-slate-700 bg-[#050a17] px-3 py-2 text-base sm:text-sm text-white focus:border-cyan-500 focus:outline-none font-mono"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-mono uppercase text-slate-300 mb-1">
                  {L('Summary & Context *', 'ಸಾರಾಂಶ ಮತ್ತು ಸಂದರ್ಭ *', 'सारांश और संदर्भ *')}
                </label>
                <textarea
                  rows={3}
                  value={manualSummary}
                  onChange={(e) => setManualSummary(e.target.value)}
                  placeholder={L(
                    'Describe the scam vector, caller claim, domain, or VPA involved...',
                    'ವಂಚನೆ ವಿಧಾನ, ಕರೆ ಮಾಡಿದವರ ಹೇಳಿಕೆ, ಡೊಮೇನ್ ಅಥವಾ UPI ID ವಿವರಿಸಿ...',
                    'धोखाधड़ी का तरीका, कॉलर का दावा, डोमेन या शामिल UPI ID का वर्णन करें...'
                  )}
                  className="w-full rounded-xl border border-slate-700 bg-[#050a17] p-3 text-base sm:text-sm text-white placeholder-slate-500 focus:border-cyan-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-mono uppercase text-slate-300 mb-1">
                  {L(
                    'Raw Evidence / SMS / VPA / URL Snippet',
                    'ಕಚ್ಚಾ ಸಾಕ್ಷ್ಯ / SMS / VPA / URL ತುಣುಕು',
                    'कच्चा साक्ष्य / SMS / VPA / URL स्निपेट'
                  )}
                </label>
                <textarea
                  rows={2}
                  value={manualRawSnippet}
                  onChange={(e) => setManualRawSnippet(e.target.value)}
                  placeholder={L(
                    'Optional raw payload text or transaction reference...',
                    'ಐಚ್ಛಿಕ ಪಠ್ಯ ಅಥವಾ ವಹಿವಾಟು ಉಲ್ಲೇಖ...',
                    'वैकल्पिक कच्चा संदेश या लेनदेन संदर्भ...'
                  )}
                  className="w-full rounded-xl border border-slate-700 bg-[#050a17] p-3 text-base sm:text-sm font-mono text-cyan-200 placeholder-slate-500 focus:border-cyan-500 focus:outline-none"
                />
              </div>

              {manualError && (
                <div role="alert" className="rounded-xl border border-rose-500/40 bg-rose-950/35 px-3.5 py-2.5 text-xs sm:text-sm text-rose-200 flex items-center gap-2">
                  <AlertCircle className="h-4 w-4 text-rose-400 shrink-0" />
                  <span>{manualError}</span>
                </div>
              )}
            </div>

            <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5 sm:gap-3 pt-2 border-t border-slate-800">
              <button
                type="button"
                onClick={() => setManualModalOpen(false)}
                className="w-full sm:w-auto min-h-[44px] sm:min-h-0 rounded-xl border border-slate-700 px-4 py-2 text-sm font-semibold text-slate-300 hover:text-white cursor-pointer"
              >
                {t('common.cancel')}
              </button>
              <ThreeDButton
                variant="primary"
                size="md"
                type="submit"
                disabled={manualSubmitting}
                loading={manualSubmitting}
                className="w-full sm:w-auto"
              >
                {L('Create Incident Case', 'ಘಟನೆ ಪ್ರಕರಣ ರಚಿಸಿ', 'घटना केस बनाएं')}
              </ThreeDButton>
            </div>
          </form>
        </div>
      )}

      {/* Incident Detail Modal */}
      {selectedIncident && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/75 backdrop-blur-sm animate-in fade-in duration-150">
          <div className="w-full max-w-2xl max-h-[90dvh] overflow-y-auto rounded-2xl border border-cyan-500/40 bg-[#0c1427] p-4 sm:p-6 shadow-2xl space-y-5 sm:space-y-6">
            {/* Modal Header */}
            <div className="flex items-start justify-between gap-2 pb-4 border-b border-slate-800">
              <div className="space-y-1.5 min-w-0">
                <div className="flex flex-wrap items-center gap-2.5">
                  <span className="font-mono text-sm sm:text-base font-bold text-cyan-400">
                    {selectedIncident.caseNumber}
                  </span>
                  <RiskBadge
                    level={selectedIncident.riskLevel}
                    score={selectedIncident.riskScore}
                    size="md"
                  />
                </div>
                <h3 className="text-lg sm:text-xl font-bold text-white tracking-tight [overflow-wrap:anywhere]">
                  {selectedIncident.title}
                </h3>
                <div className="text-xs font-mono text-slate-400">
                  {L('Reported:', 'ವರದಿ ಮಾಡಿದ ಸಮಯ:', 'दर्ज समय:')}{' '}
                  {formatDateTimeIST(selectedIncident.createdAt, dateLocale)}
                </div>
              </div>

              <button
                type="button"
                onClick={() => setSelectedIncident(null)}
                aria-label={t('common.close')}
                className="h-10 w-10 shrink-0 flex items-center justify-center rounded-lg text-slate-400 hover:bg-slate-800 hover:text-white transition-colors cursor-pointer"
              >
                <X className="h-6 w-6" />
              </button>
            </div>

            {actionError && (
              <div role="alert" className="rounded-xl border border-rose-500/40 bg-rose-950/35 px-3.5 py-2.5 text-xs sm:text-sm text-rose-200">
                {actionError}
              </div>
            )}

            {/* Status change selector */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-slate-800 bg-[#060a14] p-4">
              <span className="text-sm font-semibold text-slate-300">
                {L('Case Investigation Status:', 'ಪ್ರಕರಣದ ತನಿಖಾ ಸ್ಥಿತಿ:', 'केस जांच स्थिति:')}
              </span>
              <div className="flex flex-wrap items-center gap-2">
                {(['New', 'Under Review', 'Resolved', 'False Positive'] as const).map((st) => (
                  <button
                    key={st}
                    disabled={updatingAction}
                    onClick={() => void handleStatusChange(st)}
                    className={`min-h-[40px] sm:min-h-0 rounded-lg px-3 py-1.5 text-xs font-semibold transition-all cursor-pointer disabled:opacity-50 ${
                      selectedIncident.status === st
                        ? 'bg-cyan-500 text-slate-950 font-bold shadow-md'
                        : 'border border-slate-800 bg-slate-900 text-slate-400 hover:text-white'
                    }`}
                  >
                    {localizeStatus(st)}
                  </button>
                ))}
              </div>
            </div>

            {/* Case Details */}
            <div className="space-y-4 text-sm sm:text-base text-slate-200">
              {typeof selectedIncident.suspectedAmount === 'number' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-xl border border-amber-500/30 bg-amber-950/20 p-3.5">
                  <div>
                    <div className="text-[11px] font-mono uppercase text-amber-300/80">
                      {L('Suspected Fraud Amount', 'ಶಂಕಿತ ವಂಚನೆ ಮೊತ್ತ', 'संदिग्ध धोखाधड़ी राशि')}
                    </div>
                    <div className="text-lg font-black font-mono text-amber-300 tabular-nums mt-0.5">
                      ₹{selectedIncident.suspectedAmount.toLocaleString('en-IN')}
                    </div>
                  </div>
                  {selectedIncident.caseReport && (
                    <div>
                      <div className="text-[11px] font-mono uppercase text-slate-400">
                        {L('Suspicious / Total Reviewed', 'ಶಂಕಿತ / ಒಟ್ಟು ಪರಿಶೀಲಿಸಿದವು', 'संदिग्ध / कुल समीक्षित')}
                      </div>
                      <div className="text-sm font-bold font-mono text-white mt-1">
                        {L(
                          `${selectedIncident.caseReport.suspiciousCount} suspicious of ${selectedIncident.caseReport.totalTransactionsReviewed} transactions`,
                          `${selectedIncident.caseReport.totalTransactionsReviewed} ವಹಿವಾಟುಗಳಲ್ಲಿ ${selectedIncident.caseReport.suspiciousCount} ಶಂಕಿತ`,
                          `${selectedIncident.caseReport.totalTransactionsReviewed} लेनदेन में से ${selectedIncident.caseReport.suspiciousCount} संदिग्ध`
                        )}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {(selectedIncident.senderName || selectedIncident.senderContact) && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-xl border border-slate-800 bg-[#060a14] p-3.5 text-xs">
                  {selectedIncident.senderName && (
                    <div>
                      <div className="text-[11px] font-mono uppercase text-slate-400">
                        {L('Sender Name', 'ಕಳುಹಿಸಿದವರ ಹೆಸರು', 'प्रेषक का नाम')}
                      </div>
                      <div className="font-semibold text-white mt-0.5 [overflow-wrap:anywhere]">
                        {selectedIncident.senderName}
                      </div>
                    </div>
                  )}
                  {selectedIncident.senderContact && (
                    <div>
                      <div className="text-[11px] font-mono uppercase text-slate-400">
                        {L('Sender Contact', 'ಕಳುಹಿಸಿದವರ ಸಂಪರ್ಕ', 'प्रेषक संपर्क')}
                      </div>
                      <div className="font-mono font-semibold text-cyan-300 mt-0.5 [overflow-wrap:anywhere]">
                        {selectedIncident.senderContact}
                      </div>
                    </div>
                  )}
                </div>
              )}

              <div>
                <h5 className="text-xs uppercase font-bold tracking-wider text-slate-400 mb-1">
                  {L('Incident Summary', 'ಘಟನೆಯ ಸಾರಾಂಶ', 'घटना का सारांश')}
                </h5>
                <p className="bg-slate-900/80 p-3.5 sm:p-4 rounded-xl border border-slate-800 leading-relaxed text-slate-200 [overflow-wrap:anywhere]">
                  {selectedIncident.summary}
                </p>
              </div>

              {selectedIncident.caseReport && (
                <div className="rounded-xl border border-slate-800 bg-[#060a14] p-3.5 space-y-2 text-xs sm:text-sm">
                  <div className="flex items-center gap-2 font-mono uppercase text-[11px] font-bold text-cyan-300">
                    <FileText className="h-3.5 w-3.5" />
                    <span>
                      {L('Consolidated CSV Evidence Summary', 'ಏಕೀಕೃತ CSV ಸಾಕ್ಷ್ಯ ಸಾರಾಂಶ', 'एकीकृत CSV साक्ष्य सारांश')}
                    </span>
                  </div>
                  <div className="text-slate-300">
                    <span className="text-slate-400 font-mono">
                      {L('Source CSV: ', 'ಮೂಲ CSV: ', 'स्रोत CSV: ')}
                    </span>
                    <span className="font-mono">{selectedIncident.caseReport.suspectedFileName}</span>
                    {selectedIncident.caseReport.supportingFileName && (
                      <>
                        {' + '}
                        <span className="font-mono">{selectedIncident.caseReport.supportingFileName}</span>
                      </>
                    )}
                  </div>
                  {selectedIncident.caseReport.paymentReferences.length > 0 && (
                    <div className="text-slate-300 break-all">
                      <span className="text-slate-400 font-mono">
                        {L('UPI / UTR Refs: ', 'UPI / UTR ಉಲ್ಲೇಖಗಳು: ', 'UPI / UTR संदर्भ: ')}
                      </span>
                      <span className="font-mono">
                        {selectedIncident.caseReport.paymentReferences.join(' | ')}
                      </span>
                    </div>
                  )}
                </div>
              )}

              <div>
                <h5 className="text-xs uppercase font-bold tracking-wider text-slate-400 mb-1">
                  {L('Raw Ingested Evidence', 'ಸಂಗ್ರಹಿಸಿದ ಕಚ್ಚಾ ಸಾಕ್ಷ್ಯ', 'एकत्रित कच्चा साक्ष्य')}
                </h5>
                <pre className="bg-[#050a17] p-3.5 sm:p-4 rounded-xl border border-slate-800 font-mono text-xs sm:text-sm text-cyan-300 whitespace-pre-wrap [overflow-wrap:anywhere] max-h-40 overflow-y-auto">
                  {selectedIncident.rawDataSnippet}
                </pre>
              </div>

              {selectedIncident.detectedIndicators.length > 0 && (
                <div>
                  <h5 className="text-xs uppercase font-bold tracking-wider text-slate-400 mb-1">
                    {L('Flagged Security Indicators', 'ಗುರುತಿಸಲಾದ ಭದ್ರತಾ ಸೂಚಕಗಳು', 'चिह्नित सुरक्षा संकेतक')}
                  </h5>
                  <div className="flex flex-wrap gap-2">
                    {selectedIncident.detectedIndicators.map((ind, i) => (
                      <span
                        key={i}
                        className="rounded-lg bg-rose-950/60 border border-rose-500/40 px-3 py-1 text-xs font-mono text-rose-300"
                      >
                        {ind}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              <div>
                <h5 className="text-xs uppercase font-bold tracking-wider text-slate-400 mb-1">
                  {L('Mandatory Action Directives', 'ಕಡ್ಡಾಯ ಕ್ರಮದ ಸೂಚನೆಗಳು', 'अनिवार्य कार्रवाई निर्देश')}
                </h5>
                <ul className="space-y-2">
                  {selectedIncident.recommendedActions.map((act, i) => (
                    <li
                      key={i}
                      className="flex items-start gap-2.5 bg-slate-900/60 p-3 rounded-xl border border-slate-800 text-xs sm:text-sm text-slate-200"
                    >
                      <CheckCircle2 className="h-4 w-4 text-cyan-400 shrink-0 mt-0.5" />
                      <span>{act}</span>
                    </li>
                  ))}
                </ul>
              </div>

              {/* Analyst Notes */}
              <div>
                <h5 className="text-xs uppercase font-bold tracking-wider text-slate-400 mb-2">
                  {L('Analyst Investigation Log', 'ವಿಶ್ಲೇಷಕರ ತನಿಖಾ ದಾಖಲೆ', 'विश्लेषक जांच लॉग')} ({selectedIncident.notes?.length || 0})
                </h5>
                <div className="space-y-2 mb-3 max-h-36 overflow-y-auto">
                  {selectedIncident.notes?.map((n) => (
                    <div
                      key={n.id}
                      className="rounded-lg bg-[#050a17] p-3 text-xs border border-slate-800 space-y-1"
                    >
                      <div className="flex items-center justify-between text-slate-400 font-mono text-[11px]">
                        <span>{n.author}</span>
                        <span>{formatDateTime(n.createdAt)}</span>
                      </div>
                      <p className="text-slate-200 text-xs sm:text-sm">{n.text}</p>
                    </div>
                  ))}
                </div>

                <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                  <input
                    type="text"
                    value={newNoteText}
                    onChange={(e) => setNewNoteText(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        void handleAddNote();
                      }
                    }}
                    placeholder={L(
                      'Append internal investigation note...',
                      'ಆಂತರಿಕ ತನಿಖಾ ಟಿಪ್ಪಣಿ ಸೇರಿಸಿ...',
                      'आंतरिक जांच नोट जोड़ें...'
                    )}
                    className="w-full sm:flex-1 min-h-[44px] sm:min-h-0 rounded-xl border border-slate-700 bg-slate-900 px-3.5 py-2 text-base sm:text-sm text-slate-200 placeholder-slate-500 focus:border-cyan-500 focus:outline-none"
                  />
                  <ThreeDButton
                    variant="secondary"
                    size="sm"
                    disabled={updatingAction || !newNoteText.trim()}
                    onClick={() => void handleAddNote()}
                    className="w-full sm:w-auto min-h-[44px] sm:min-h-0"
                  >
                    {L('Append Note', 'ಟಿಪ್ಪಣಿ ಸೇರಿಸಿ', 'नोट जोड़ें')}
                  </ThreeDButton>
                </div>
              </div>
            </div>

            {/* Official Self-Filing Notice */}
            <div className="rounded-xl border border-amber-500/35 bg-amber-950/20 p-3 text-xs text-amber-100 leading-relaxed">
              {L(
                'FinShield AI stores this dossier for your records and prepares a downloadable PDF report. You must review the evidence and submit any official complaint yourself on ',
                'FinShield AI ನಿಮ್ಮ ದಾಖಲೆಗಳಿಗಾಗಿ ಈ ಕಡತವನ್ನು ಸಂಗ್ರಹಿಸುತ್ತದೆ ಮತ್ತು ಡೌನ್‌ಲೋಡ್ ಮಾಡಬಹುದಾದ PDF ವರದಿಯನ್ನು ಸಿದ್ಧಪಡಿಸುತ್ತದೆ. ನೀವು ಸಾಕ್ಷ್ಯವನ್ನು ಪರಿಶೀಲಿಸಿ ಯಾವುದೇ ಅಧಿಕೃತ ದೂರನ್ನು ಸ್ವತಃ ಇಲ್ಲಿ ಸಲ್ಲಿಸಬೇಕು: ',
                'FinShield AI आपके रिकॉर्ड के लिए यह डोजियर सहेजता है और डाउनलोड करने योग्य PDF रिपोर्ट तैयार करता है। आपको साक्ष्य की समीक्षा करके आधिकारिक शिकायत स्वयं यहां दर्ज करनी होगी: '
              )}
              <span className="font-mono underline">https://cybercrime.gov.in/</span>{' '}
              {L('(or call 1930 in India).', '(ಅಥವಾ ಭಾರತದಲ್ಲಿ 1930 ಗೆ ಕರೆ ಮಾಡಿ).', '(या भारत में 1930 पर कॉल करें)।')}
            </div>

            {/* Modal Actions */}
            <div className="flex flex-col-reverse sm:flex-row sm:flex-wrap sm:items-center justify-between gap-2.5 pt-4 border-t border-slate-800">
              <div className="flex flex-col sm:flex-row flex-wrap gap-2 w-full sm:w-auto">
                <button
                  type="button"
                  onClick={() => exportIncidentRecordPdf(selectedIncident)}
                  className="w-full sm:w-auto min-h-[44px] sm:min-h-0 flex items-center justify-center gap-1.5 rounded-xl border border-cyan-500/45 bg-cyan-950/50 px-4 py-2 text-xs sm:text-sm font-semibold text-cyan-100 hover:bg-cyan-900/60 transition-colors cursor-pointer"
                >
                  <Download className="h-4 w-4 text-cyan-300" />
                  <span>{L('Download PDF Report', 'PDF ವರದಿ ಡೌನ್‌ಲೋಡ್ ಮಾಡಿ', 'PDF रिपोर्ट डाउनलोड करें')}</span>
                </button>

                <a
                  href="https://cybercrime.gov.in/"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full sm:w-auto min-h-[44px] sm:min-h-0 flex items-center justify-center gap-1.5 rounded-xl border border-rose-500/45 bg-rose-600/20 px-4 py-2 text-xs sm:text-sm font-semibold text-rose-100 hover:bg-rose-600/30 transition-colors"
                >
                  <ExternalLink className="h-4 w-4 text-rose-300" />
                  <span>{L('Official Cybercrime Portal', 'ಅಧಿಕೃತ ಸೈಬರ್ ಅಪರಾಧ ಪೋರ್ಟಲ್', 'आधिकारिक साइबर अपराध पोर्टल')}</span>
                </a>

                <button
                  type="button"
                  onClick={() => handlePrintReport(selectedIncident)}
                  className="w-full sm:w-auto min-h-[44px] sm:min-h-0 flex items-center justify-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800 px-4 py-2 text-xs sm:text-sm font-semibold text-slate-200 hover:text-white transition-colors cursor-pointer"
                >
                  <Printer className="h-4 w-4" />
                  <span>{L('Print', 'ಮುದ್ರಿಸಿ', 'प्रिंट करें')}</span>
                </button>
              </div>

              <ThreeDButton
                variant="primary"
                size="md"
                onClick={() => setSelectedIncident(null)}
                className="w-full sm:w-auto"
              >
                {L('Close Case Dossier', 'ಪ್ರಕರಣ ಕಡತ ಮುಚ್ಚಿ', 'केस डोजियर बंद करें')}
              </ThreeDButton>
            </div>
          </div>
        </div>
      )}

      {/* Print-Only Safe Dossier Container (Rendered cleanly inside iframe without window.open) */}
      {printingIncident && (
        <div className="finshield-print-dossier space-y-4">
          <h1 className="text-xl font-bold border-b-2 border-slate-900 pb-2">
            {L('FinShield AI Incident Case Dossier:', 'FinShield AI ಘಟನೆ ಪ್ರಕರಣ ಕಡತ:', 'FinShield AI घटना केस डोजियर:')} {printingIncident.caseNumber}
          </h1>
          <p>
            <strong>{L('Title:', 'ಶೀರ್ಷಿಕೆ:', 'शीर्षक:')}</strong> {printingIncident.title}
          </p>
          <p>
            <strong>{L('Source Module:', 'ಮೂಲ ಮಾಡ್ಯೂಲ್:', 'स्रोत मॉड्यूल:')}</strong> {localizeSource(printingIncident.source)} |{' '}
            <strong>{L('Risk Level:', 'ಅಪಾಯದ ಮಟ್ಟ:', 'जोखिम स्तर:')}</strong> {localizeRisk(printingIncident.riskLevel)} ({printingIncident.riskScore}/100) |{' '}
            <strong>{L('Status:', 'ಸ್ಥಿತಿ:', 'स्थिति:')}</strong> {localizeStatus(printingIncident.status)}
          </p>
          <div>
            <h2 className="text-xs font-bold uppercase text-slate-600 mb-1">
              {L('Summary', 'ಸಾರಾಂಶ', 'सारांश')}
            </h2>
            <p>{printingIncident.summary}</p>
          </div>
          <div>
            <h2 className="text-xs font-bold uppercase text-slate-600 mb-1">
              {L('Raw Evidentiary Payload', 'ಕಚ್ಚಾ ಸಾಕ್ಷ್ಯ ಪಠ್ಯ', 'कच्चा साक्ष्य पेलोड')}
            </h2>
            <pre className="bg-slate-100 p-3 rounded text-xs whitespace-pre-wrap">
              {printingIncident.rawDataSnippet}
            </pre>
          </div>
          <div>
            <h2 className="text-xs font-bold uppercase text-slate-600 mb-1">
              {L('Recommended Countermeasures', 'ಶಿಫಾರಸು ಮಾಡಿದ ಕ್ರಮಗಳು', 'अनुशंसित सुरक्षा उपाय')}
            </h2>
            <ul className="list-disc pl-5 text-sm">
              {printingIncident.recommendedActions.map((act, idx) => (
                <li key={idx}>{act}</li>
              ))}
            </ul>
          </div>
          <p className="text-xs text-slate-500 border-t border-slate-300 pt-2 mt-6">
            {L(
              'Generated by FinShield AI Security Platform · National Cyber Helpline: 1930',
              'FinShield AI ಭದ್ರತಾ ವೇದಿಕೆಯಿಂದ ರಚಿಸಲಾಗಿದೆ · ರಾಷ್ಟ್ರೀಯ ಸೈಬರ್ ಸಹಾಯವಾಣಿ: 1930',
              'FinShield AI सुरक्षा प्लेटफॉर्म द्वारा जनित · राष्ट्रीय साइबर हेल्पलाइन: 1930'
            )}
          </p>
        </div>
      )}
    </div>
  );
};
