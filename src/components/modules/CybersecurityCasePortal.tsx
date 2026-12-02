import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Download,
  Eye,
  FileCheck2,
  FileWarning,
  LogIn,
  Paperclip,
  RefreshCw,
  Send,
  ShieldAlert,
  ShieldCheck,
  Upload,
  UserCheck,
  X,
} from 'lucide-react';
import {
  fetchMyCybersecurityCaseDetail,
  fetchMyCybersecurityCases,
  submitCybersecurityCase,
  syncSupabaseSessionWithBackend,
} from '../../services/api';
import { getCurrentSupabaseSessionWithToken } from '../../services/supabaseService';
import {
  CybersecurityCaseRecord,
  CybersecurityCaseStatus,
  CybersecuritySeverityLevel,
  HelpCenterSessionInfo,
} from '../../types';
import { HolographicPanel } from '../3d/HolographicPanel';
import { ThreeDButton } from '../3d/ThreeDButton';
import { useToast } from '../common/Toast';
import { useLanguage } from '../../i18n/LanguageContext';
import { formatDateOnlyIST, formatDateTimeIST } from '../../utils/dateTime';

export const CYBERSECURITY_INCIDENT_TYPES = [
  'UPI & QR Payment Fraud',
  'Phishing / Malicious URL',
  'OTP / Banking Credential Theft',
  'WhatsApp / Social Media Impersonation',
  'Fake Job / Investment Scam',
  'Online Shopping Fraud',
  'Identity Theft / SIM Swap',
  'Malware / Remote Access App',
  'Cyberbullying / Extortion',
  'AI Deepfake / Voice Clone Scam',
  'Transaction Ledger Anomaly',
  'Other Cybersecurity Incident',
] as const;

const SEVERITY_OPTIONS: CybersecuritySeverityLevel[] = [
  'Low',
  'Medium',
  'High',
  'Critical',
];

const ALLOWED_EVIDENCE_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/webp',
  'application/pdf',
  'text/plain',
  'text/csv',
]);

const MAX_EVIDENCE_SIZE = 2 * 1024 * 1024; // 2 MB

function generateIdempotencyKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `idemp-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export function caseStatusBadgeClass(status: CybersecurityCaseStatus): string {
  switch (status) {
    case 'Submitted':
      return 'border-cyan-500/45 bg-cyan-950/60 text-cyan-200';
    case 'Under Review':
      return 'border-amber-500/45 bg-amber-950/60 text-amber-200';
    case 'Investigation in Progress':
      return 'border-purple-500/45 bg-purple-950/60 text-purple-200';
    case 'Resolved':
      return 'border-emerald-500/45 bg-emerald-950/60 text-emerald-200';
    case 'Rejected':
      return 'border-rose-500/45 bg-rose-950/60 text-rose-200';
    default:
      return 'border-slate-700 bg-slate-900 text-slate-300';
  }
}

export function severityBadgeClass(severity: CybersecuritySeverityLevel): string {
  switch (severity) {
    case 'Critical':
      return 'border-rose-500/55 bg-rose-950/75 text-rose-200';
    case 'High':
      return 'border-orange-500/50 bg-orange-950/70 text-orange-200';
    case 'Medium':
      return 'border-amber-500/45 bg-amber-950/60 text-amber-200';
    case 'Low':
      return 'border-emerald-500/45 bg-emerald-950/60 text-emerald-200';
  }
}

function formatDateTime(iso: string): string {
  return formatDateTimeIST(iso, 'en-IN', { includeSeconds: true });
}

function formatBytes(bytes?: number): string {
  if (!bytes || bytes <= 0) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

interface CybersecurityCasePortalProps {
  activeTab: 'report' | 'track';
  onTabChange: (tab: 'report' | 'track') => void;
  authSession?: HelpCenterSessionInfo | null;
  backendSynced?: boolean;
  onRequireAuth?: (featureLabel?: string) => void;
}

export const CybersecurityCasePortal: React.FC<CybersecurityCasePortalProps> = ({
  activeTab,
  onTabChange,
  authSession,
  backendSynced = false,
  onRequireAuth,
}) => {
  const { addToast } = useToast();
  const {
    language,
    t,
    localizeCaseStatus,
    localizeSeverity,
    localizeIncidentType,
    formatDateTime: fmtLocalizedDateTime,
  } = useLanguage();
  const L = (enText: string, knText: string, hiText: string) =>
    language === 'kn' ? knText : language === 'hi' ? hiText : enText;

  const translateIncidentType = (type: string) => {
    const map: Record<string, [string, string]> = {
      'UPI & QR Payment Fraud': ['UPI ಮತ್ತು QR ಪಾವತಿ ವಂಚನೆ', 'UPI और QR भुगतान धोखाधड़ी'],
      'Phishing / Malicious URL': ['ಫಿಶಿಂಗ್ / ಹಾನಿಕಾರಕ URL', 'फ़िशिंग / दुर्भावनापूर्ण URL'],
      'OTP / Banking Credential Theft': ['OTP / ಬ್ಯಾಂಕಿಂಗ್ ಮಾಹಿತಿ ಕಳ್ಳತನ', 'OTP / बैंकिंग क्रेडेंशियल चोरी'],
      'WhatsApp / Social Media Impersonation': ['WhatsApp / ಸಾಮಾಜಿಕ ಮಾಧ್ಯಮ ನಕಲು', 'WhatsApp / सोशल मीडिया नकल'],
      'Fake Job / Investment Scam': ['ನಕಲಿ ಉದ್ಯೋಗ / ಹೂಡಿಕೆ ವಂಚನೆ', 'नकली नौकरी / निवेश घोटाला'],
      'Online Shopping Fraud': ['ಆನ್‌ಲೈನ್ ಶಾಪಿಂಗ್ ವಂಚನೆ', 'ऑनलाइन शॉपिंग धोखाधड़ी'],
      'Identity Theft / SIM Swap': ['ಗುರುತು ಕಳ್ಳತನ / SIM ಸ್ವಾಪ್', 'पहचान चोरी / SIM स्वैप'],
      'Malware / Remote Access App': ['ಮಾಲ್‌ವೇರ್ / ರಿಮೋಟ್ ಆ್ಯಕ್ಸೆಸ್ ಆ್ಯಪ್', 'मैलवेयर / रिमोट एक्सेस ऐप'],
      'Cyberbullying / Extortion': ['ಸೈಬರ್ ಬೆದರಿಕೆ / ಸುಲಿಗೆ', 'साइबर बुलीइंग / जबरन वसूली'],
      'AI Deepfake / Voice Clone Scam': ['AI ಡೀಪ್‌ಫೇಕ್ / ಧ್ವನಿ ನಕಲು ವಂಚನೆ', 'AI डीपफेक / वॉयस क्लोन घोटाला'],
      'Transaction Ledger Anomaly': ['ವಹಿವಾಟು ಲೆಡ್ಜರ್ ಅಸಂಗತತೆ', 'लेनदेन लेजर विसंगति'],
      'Other Cybersecurity Incident': ['ಇತರ ಸೈಬರ್ ಭದ್ರತಾ ಘಟನೆ', 'अन्य साइबर सुरक्षा घटना'],
    };
    const entry = map[type];
    if (entry) return language === 'kn' ? entry[0] : language === 'hi' ? entry[1] : type;
    return localizeIncidentType(type);
  };

  // Reporting Form State
  const [reporterName, setReporterName] = useState(authSession?.displayName || '');
  const [reporterEmail, setReporterEmail] = useState(authSession?.email || '');
  const [caseTitle, setCaseTitle] = useState('');
  const [incidentType, setIncidentType] = useState<string>(CYBERSECURITY_INCIDENT_TYPES[0]);
  const [severityLevel, setSeverityLevel] = useState<CybersecuritySeverityLevel>('High');
  const [description, setDescription] = useState('');
  const [evidenceNotes, setEvidenceNotes] = useState('');
  const [evidenceFile, setEvidenceFile] = useState<{
    name: string;
    mimeType: string;
    size: number;
    dataBase64: string;
  } | null>(null);
  const [idempotencyKey, setIdempotencyKey] = useState<string>(() => generateIdempotencyKey());
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [confirmedCase, setConfirmedCase] = useState<CybersecurityCaseRecord | null>(null);

  // User Case Tracking State ("My Reports / Track Cases")
  const [myCases, setMyCases] = useState<CybersecurityCaseRecord[]>([]);
  const [loadingCases, setLoadingCases] = useState(false);
  const [casesError, setCasesError] = useState<string | null>(null);
  const [selectedCaseDetail, setSelectedCaseDetail] = useState<CybersecurityCaseRecord | null>(
    null
  );
  const [detailLoading, setDetailLoading] = useState(false);

  useEffect(() => {
    if (authSession?.isAuthenticated) {
      setReporterName((prev) => prev || authSession.displayName || '');
      setReporterEmail((prev) => prev || authSession.email || '');
    }
  }, [authSession?.isAuthenticated, authSession?.displayName, authSession?.email]);

  const loadMyCases = useCallback(async () => {
    if (!authSession?.isAuthenticated) {
      setMyCases([]);
      setCasesError(null);
      setLoadingCases(false);
      return;
    }

    setLoadingCases(true);
    setCasesError(null);
    try {
      const list = await fetchMyCybersecurityCases();
      setMyCases(list);
    } catch (err: any) {
      const msg = String(err?.message || '');
      if (/(please log in|please sign in|401|unauthori)/i.test(msg)) {
        try {
          const { accessToken } = await getCurrentSupabaseSessionWithToken();
          if (accessToken) {
            await syncSupabaseSessionWithBackend(accessToken, true);
            const retried = await fetchMyCybersecurityCases();
            setMyCases(retried);
            return;
          }
        } catch {
          // Fall through to error message or auth prompt
        }
      }
      setCasesError(
        err?.message ||
          L(
            'Unable to load your submitted cybersecurity cases.',
            'ನಿಮ್ಮ ಸಲ್ಲಿಸಿದ ಸೈಬರ್ ಭದ್ರತಾ ಪ್ರಕರಣಗಳನ್ನು ಲೋಡ್ ಮಾಡಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ.',
            'आपके दर्ज किए गए साइबर सुरक्षा मामले लोड करने में असमर्थ।'
          )
      );
    } finally {
      setLoadingCases(false);
    }
  }, [authSession?.isAuthenticated, authSession?.userId, backendSynced, language]);

  useEffect(() => {
    void loadMyCases();
  }, [loadMyCases]);

  useEffect(() => {
    if (activeTab === 'track' && authSession?.isAuthenticated) {
      void loadMyCases();
    }
  }, [activeTab, authSession?.isAuthenticated, loadMyCases]);

  const handleEvidenceFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setSubmitError(null);
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    let cleanMime = file.type.split(';')[0].trim().toLowerCase().replace('image/jpg', 'image/jpeg');
    if (!cleanMime) {
      const lowerName = file.name.toLowerCase();
      if (lowerName.endsWith('.csv')) cleanMime = 'text/csv';
      else if (lowerName.endsWith('.txt')) cleanMime = 'text/plain';
    }

    if (!ALLOWED_EVIDENCE_TYPES.has(cleanMime)) {
      setSubmitError(
        L(
          'Unsupported evidence format. Upload PNG, JPEG, WebP, PDF, TXT, or CSV up to 2 MB.',
          'ಬೆಂಬಲಿತವಲ್ಲದ ಪುರಾವೆ ಸ್ವರೂಪ. 2 MB ವರೆಗಿನ PNG, JPEG, WebP, PDF, TXT, ಅಥವಾ CSV ಅಪ್‌ಲೋಡ್ ಮಾಡಿ.',
          'असमर्थित साक्ष्य प्रारूप। 2 MB तक PNG, JPEG, WebP, PDF, TXT या CSV अपलोड करें।'
        )
      );
      return;
    }

    if (file.size === 0 || file.size > MAX_EVIDENCE_SIZE) {
      setSubmitError(
        L(
          'Evidence file must be between 1 byte and 2 MB.',
          'ಪುರಾವೆ ಫೈಲ್ ಗಾತ್ರ 1 ಬೈಟ್‌ನಿಂದ 2 MB ಒಳಗೆ ಇರಬೇಕು.',
          'साक्ष्य फ़ाइल 1 बाइट से 2 MB के बीच होनी चाहिए।'
        )
      );
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = typeof reader.result === 'string' ? reader.result : '';
      if (!dataUrl) {
        setSubmitError(
          L('Could not read the selected evidence file.', 'ಆಯ್ಕೆಮಾಡಿದ ಪುರಾವೆ ಫೈಲ್ ಓದಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ.', 'चयनित साक्ष्य फ़ाइल पढ़ने में असमर्थ।')
        );
        return;
      }
      setEvidenceFile({
        name: file.name,
        mimeType: cleanMime,
        size: file.size,
        dataBase64: dataUrl,
      });
    };
    reader.onerror = () => {
      setSubmitError(
        L(
          'Failed to read the selected evidence file. Please try again.',
          'ಆಯ್ಕೆಮಾಡಿದ ಪುರಾವೆ ಫೈಲ್ ಓದಲು ವಿಫಲವಾಗಿದೆ. ದಯವಿಟ್ಟು ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ.',
          'चयनित साक्ष्य फ़ाइल पढ़ने में विफल। कृपया पुनः प्रयास करें।'
        )
      );
    };
    reader.readAsDataURL(file);
  };

  const executeCaseSubmission = async () => {
    setSubmitError(null);
    setConfirmedCase(null);

    if (!authSession?.isAuthenticated) {
      if (onRequireAuth) {
        onRequireAuth(
          L(
            'Cybersecurity Incident Reporting',
            'ಸೈಬರ್ ಭದ್ರತಾ ಘಟನೆ ವರದಿ',
            'साइबर सुरक्षा घटना रिपोर्टिंग'
          )
        );
      } else {
        setSubmitError(
          L(
            'Please sign in to submit a cybersecurity case.',
            'ಸೈಬರ್ ಭದ್ರತಾ ಪ್ರಕರಣವನ್ನು ಸಲ್ಲಿಸಲು ದಯವಿಟ್ಟು ಸೈನ್ ಇನ್ ಮಾಡಿ.',
            'साइबर सुरक्षा मामला दर्ज करने के लिए कृपया साइन इन करें।'
          )
        );
      }
      return;
    }

    const trimmedName = reporterName.trim();
    const trimmedEmail = reporterEmail.trim();
    const trimmedTitle = caseTitle.trim();
    const trimmedDescription = description.trim();
    const trimmedEvidenceNotes = evidenceNotes.trim();

    if (trimmedName.length < 2) {
      setSubmitError(
        L(
          'Please enter your full name (at least 2 characters).',
          'ದಯವಿಟ್ಟು ನಿಮ್ಮ ಪೂರ್ಣ ಹೆಸರನ್ನು ನಮೂದಿಸಿ (ಕನಿಷ್ಠ 2 ಅಕ್ಷರಗಳು).',
          'कृपया अपना पूरा नाम दर्ज करें (कम से कम 2 अक्षर)।'
        )
      );
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setSubmitError(
        L(
          'Please enter a valid email address.',
          'ದಯವಿಟ್ಟು ಮಾನ್ಯವಾದ ಇಮೇಲ್ ವಿಳಾಸವನ್ನು ನಮೂದಿಸಿ.',
          'कृपया एक मान्य ईमेल पता दर्ज करें।'
        )
      );
      return;
    }
    if (trimmedTitle.length < 5) {
      setSubmitError(
        L(
          'Please enter a descriptive case title (at least 5 characters).',
          'ದಯವಿಟ್ಟು ವಿವರವಾದ ಪ್ರಕರಣದ ಶೀರ್ಷಿಕೆಯನ್ನು ನಮೂದಿಸಿ (ಕನಿಷ್ಠ 5 ಅಕ್ಷರಗಳು).',
          'कृपया कम से कम 5 अक्षरों का केस शीर्षक दर्ज करें।'
        )
      );
      return;
    }
    if (trimmedDescription.length < 15) {
      setSubmitError(
        L(
          'Please provide a detailed incident description (at least 15 characters).',
          'ದಯವಿಟ್ಟು ವಿವರವಾದ ಘಟನೆಯ ವಿವರಣೆಯನ್ನು ನೀಡಿ (ಕನಿಷ್ಠ 15 ಅಕ್ಷರಗಳು).',
          'कृपया घटना का विस्तृत विवरण दें (कम से कम 15 अक्षर)।'
        )
      );
      return;
    }

    if (submitting) return;
    setSubmitting(true);

    try {
      const requestPayload = {
        reporterName: trimmedName,
        reporterEmail: trimmedEmail,
        caseTitle: trimmedTitle,
        incidentType,
        description: trimmedDescription,
        severityLevel,
        evidenceNotes: trimmedEvidenceNotes || undefined,
        evidence: evidenceFile
          ? {
              name: evidenceFile.name,
              mimeType: evidenceFile.mimeType,
              dataBase64: evidenceFile.dataBase64,
            }
          : null,
        idempotencyKey,
      };

      let result: { caseRecord: CybersecurityCaseRecord; deduplicated?: boolean };
      try {
        result = await submitCybersecurityCase(requestPayload);
      } catch (submitErr: any) {
        const msg = String(submitErr?.message || '');
        if (/(please log in|please sign in|401|unauthori)/i.test(msg)) {
          const { accessToken } = await getCurrentSupabaseSessionWithToken();
          if (accessToken) {
            await syncSupabaseSessionWithBackend(accessToken, true);
            result = await submitCybersecurityCase(requestPayload);
          } else {
            throw submitErr;
          }
        } else {
          throw submitErr;
        }
      }
      const { caseRecord } = result;

      setConfirmedCase(caseRecord);
      setMyCases((prev) => [caseRecord, ...prev.filter((c) => c.id !== caseRecord.id)]);

      setReporterName('');
      setReporterEmail('');
      setCaseTitle('');
      setIncidentType(CYBERSECURITY_INCIDENT_TYPES[0]);
      setSeverityLevel('High');
      setDescription('');
      setEvidenceNotes('');
      setEvidenceFile(null);
      setIdempotencyKey(generateIdempotencyKey());

      addToast({
        type: 'success',
        title: t('casePortal.successShort'),
        message: `${caseRecord.caseId} — ${t('casePortal.successBody')}`,
      });
    } catch (err: any) {
      const errMsg = err?.message || t('casePortal.submitFailed');
      setSubmitError(errMsg);
      addToast({
        type: 'warning',
        title: L('Submission Failed', 'ಸಲ್ಲಿಕೆ ವಿಫಲವಾಗಿದೆ', 'सबमिशन विफल'),
        message: errMsg,
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void executeCaseSubmission();
  };

  const handleOpenCaseDetail = async (caseItem: CybersecurityCaseRecord) => {
    setSelectedCaseDetail(caseItem);
    setDetailLoading(true);
    try {
      const full = await fetchMyCybersecurityCaseDetail(caseItem.caseId);
      setSelectedCaseDetail(full);
    } catch {
      // Keep summary record if detail fetch hits transient error
    } finally {
      setDetailLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      {activeTab === 'report' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-8 min-w-0">
            <HolographicPanel
              title={t('casePortal.title')}
              subtitle={t('casePortal.subtitle')}
              icon={<FileWarning className="h-5 w-5 text-cyan-400" />}
              glow="cyan"
            >
              <form onSubmit={handleFormSubmit} className="space-y-4" noValidate>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label
                      htmlFor="cyb-reporter-name"
                      className="block text-xs sm:text-sm font-bold text-slate-200 mb-1.5"
                    >
                      {t('casePortal.reporterName')} *
                    </label>
                    <input
                      id="cyb-reporter-name"
                      type="text"
                      required
                      value={reporterName}
                      onChange={(e) => setReporterName(e.target.value)}
                      placeholder={L('Your full name', 'ನಿಮ್ಮ ಪೂರ್ಣ ಹೆಸರು', 'आपका पूरा नाम')}
                      className="w-full min-h-[44px] rounded-xl border border-slate-700 bg-[#050a17] px-4 py-2.5 text-base sm:text-sm text-white placeholder-slate-500 focus:border-cyan-500 focus:outline-none"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="cyb-reporter-email"
                      className="block text-xs sm:text-sm font-bold text-slate-200 mb-1.5"
                    >
                      {t('casePortal.reporterEmail')} *
                    </label>
                    <input
                      id="cyb-reporter-email"
                      type="email"
                      required
                      value={reporterEmail}
                      onChange={(e) => setReporterEmail(e.target.value)}
                      placeholder="name@example.com"
                      className="w-full min-h-[44px] rounded-xl border border-slate-700 bg-[#050a17] px-4 py-2.5 text-base sm:text-sm text-white placeholder-slate-500 focus:border-cyan-500 focus:outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="cyb-case-title"
                    className="block text-xs sm:text-sm font-bold text-slate-200 mb-1.5"
                  >
                    {t('casePortal.caseTitle')} *
                  </label>
                  <input
                    id="cyb-case-title"
                    type="text"
                    required
                    value={caseTitle}
                    onChange={(e) => setCaseTitle(e.target.value)}
                    placeholder={L(
                      'e.g., Fraudulent UPI QR Collect Request from Fake Buyer',
                      'ಉದಾ., ನಕಲಿ ಖರೀದಿದಾರರಿಂದ ವಂಚನೆಯ UPI QR ಕಲೆಕ್ಟ್ ವಿನಂತಿ',
                      'उदा., नकली खरीदार से धोखाधड़ी वाला UPI QR कलेक्ट अनुरोध'
                    )}
                    className="w-full min-h-[44px] rounded-xl border border-slate-700 bg-[#050a17] px-4 py-2.5 text-base sm:text-sm text-white placeholder-slate-500 focus:border-cyan-500 focus:outline-none"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label
                      htmlFor="cyb-incident-type"
                      className="block text-xs sm:text-sm font-bold text-slate-200 mb-1.5"
                    >
                      {t('casePortal.incidentType')} *
                    </label>
                    <select
                      id="cyb-incident-type"
                      value={incidentType}
                      onChange={(e) => setIncidentType(e.target.value)}
                      className="w-full min-h-[44px] rounded-xl border border-slate-700 bg-[#050a17] px-4 py-2.5 text-base sm:text-sm text-white focus:border-cyan-500 focus:outline-none"
                    >
                      {CYBERSECURITY_INCIDENT_TYPES.map((type) => (
                        <option key={type} value={type}>
                          {translateIncidentType(type)}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label
                      htmlFor="cyb-severity-level"
                      className="block text-xs sm:text-sm font-bold text-slate-200 mb-1.5"
                    >
                      {t('casePortal.severityLevel')} *
                    </label>
                    <select
                      id="cyb-severity-level"
                      value={severityLevel}
                      onChange={(e) =>
                        setSeverityLevel(e.target.value as CybersecuritySeverityLevel)
                      }
                      className="w-full min-h-[44px] rounded-xl border border-slate-700 bg-[#050a17] px-4 py-2.5 text-base sm:text-sm text-white focus:border-cyan-500 focus:outline-none"
                    >
                      {SEVERITY_OPTIONS.map((sev) => (
                        <option key={sev} value={sev}>
                          {localizeSeverity(sev)}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="cyb-description"
                    className="block text-xs sm:text-sm font-bold text-slate-200 mb-1.5"
                  >
                    {t('casePortal.description')} *
                  </label>
                  <textarea
                    id="cyb-description"
                    rows={4}
                    required
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder={L(
                      'Provide complete incident details, timeline, suspect identifiers, URLs, or UPI IDs. Never enter live OTPs, UPI PINs, CVVs, or passwords.',
                      'ಘಟನೆಯ ಸಂಪೂರ್ಣ ವಿವರಗಳು, ಸಮಯ, ಅನುಮಾನಾಸ್ಪದ ಗುರುತುಗಳು, URLಗಳು ಅಥವಾ UPI IDಗಳನ್ನು ನಮೂದಿಸಿ. ಲೈವ್ OTP, UPI PIN, CVV ಅಥವಾ ಪಾಸ್‌ವರ್ಡ್‌ಗಳನ್ನು ಎಂದಿಗೂ ನಮೂದಿಸಬೇಡಿ.',
                      'घटना का पूरा विवरण, समयरेखा, संदिग्ध पहचान, URL या UPI ID दर्ज करें। कभी भी लाइव OTP, UPI PIN, CVV या पासवर्ड दर्ज न करें।'
                    )}
                    className="w-full rounded-xl border border-slate-700 bg-[#050a17] px-4 py-3 text-base sm:text-sm text-white placeholder-slate-500 focus:border-cyan-500 focus:outline-none"
                  />
                </div>

                <div>
                  <label
                    htmlFor="cyb-evidence-notes"
                    className="block text-xs sm:text-sm font-bold text-slate-200 mb-1.5"
                  >
                    {L(
                      'Evidence Summary / Transaction Reference / URL (Optional)',
                      'ಪುರಾವೆ ಸಾರಾಂಶ / ವಹಿವಾಟು ಉಲ್ಲೇಖ / URL (ಐಚ್ಛಿಕ)',
                      'साक्ष्य सारांश / लेनदेन संदर्भ / URL (वैकल्पिक)'
                    )}
                  </label>
                  <input
                    id="cyb-evidence-notes"
                    type="text"
                    value={evidenceNotes}
                    onChange={(e) => setEvidenceNotes(e.target.value)}
                    placeholder={L(
                      'e.g., UTR 632910482711, suspect@ybl, https://example-phish.xyz',
                      'ಉದಾ., UTR 632910482711, suspect@ybl, https://example-phish.xyz',
                      'उदा., UTR 632910482711, suspect@ybl, https://example-phish.xyz'
                    )}
                    className="w-full min-h-[44px] rounded-xl border border-slate-700 bg-[#050a17] px-4 py-2.5 text-base sm:text-sm font-mono text-cyan-200 placeholder-slate-500 focus:border-cyan-500 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs sm:text-sm font-bold text-slate-200 mb-1.5">
                    {t('casePortal.evidenceLabel')}
                  </label>
                  <div className="flex flex-wrap items-center gap-3">
                    <label className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-slate-700 bg-slate-900/80 px-4 py-2.5 text-xs sm:text-sm font-semibold text-slate-200 hover:border-cyan-500/50 hover:text-white transition-colors cursor-pointer">
                      <Upload className="h-4 w-4 text-cyan-400" />
                      <span>{t('casePortal.uploadEvidence')}</span>
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp,application/pdf,text/plain,text/csv"
                        onChange={handleEvidenceFileChange}
                        className="hidden"
                      />
                    </label>

                    {evidenceFile && (
                      <div className="inline-flex max-w-full min-w-0 items-center gap-2 rounded-xl border border-cyan-500/40 bg-cyan-950/40 px-3 py-2 text-xs text-cyan-100">
                        <Paperclip className="h-3.5 w-3.5 text-cyan-400 shrink-0" />
                        <span className="truncate min-w-0 flex-1">{evidenceFile.name}</span>
                        <span className="text-slate-400 shrink-0">
                          ({formatBytes(evidenceFile.size)})
                        </span>
                        <button
                          type="button"
                          onClick={() => setEvidenceFile(null)}
                          aria-label={L('Remove evidence file', 'ಸಾಕ್ಷ್ಯ ಫೈಲ್ ತೆಗೆದುಹಾಕಿ', 'साक्ष्य फ़ाइल हटाएं')}
                          className="text-slate-400 hover:text-white cursor-pointer shrink-0 p-1"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    )}
                  </div>
                </div>

                {submitError && (
                  <div
                    role="alert"
                    className="rounded-xl border border-rose-500/45 bg-rose-950/40 px-4 py-3 text-xs sm:text-sm text-rose-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="flex items-start gap-2.5">
                      <AlertCircle className="h-4 w-4 text-rose-400 shrink-0 mt-0.5" />
                      <span>{submitError}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => void executeCaseSubmission()}
                      disabled={submitting}
                      className="shrink-0 rounded-lg border border-rose-400/50 bg-rose-900/50 px-3 py-1.5 text-xs font-bold text-white hover:bg-rose-800/60 cursor-pointer"
                    >
                      {t('common.retry')}
                    </button>
                  </div>
                )}

                {confirmedCase && (
                  <div
                    role="status"
                    className="rounded-2xl border border-emerald-500/50 bg-emerald-950/35 p-4 sm:p-5 space-y-3 text-emerald-100"
                  >
                    <div className="flex items-center gap-2.5 text-base font-black text-emerald-300">
                      <CheckCircle2 className="h-5 w-5 shrink-0" />
                      <span>{t('casePortal.successHeadline')}</span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs font-mono">
                      <div className="rounded-xl border border-emerald-500/30 bg-[#050a17]/70 p-3">
                        <div className="text-slate-400 uppercase text-[10px]">
                          {t('casePortal.caseIdLabel')}
                        </div>
                        <div className="text-sm font-bold text-cyan-300 mt-0.5">
                          {confirmedCase.caseId}
                        </div>
                      </div>
                      <div className="rounded-xl border border-emerald-500/30 bg-[#050a17]/70 p-3">
                        <div className="text-slate-400 uppercase text-[10px]">
                          {t('casePortal.submittedAtLabel')}
                        </div>
                        <div className="text-xs font-semibold text-white mt-0.5">
                          {fmtLocalizedDateTime(confirmedCase.submittedAt) || formatDateTime(confirmedCase.submittedAt)}
                        </div>
                      </div>
                      <div className="rounded-xl border border-emerald-500/30 bg-[#050a17]/70 p-3">
                        <div className="text-slate-400 uppercase text-[10px]">
                          {t('common.status')}
                        </div>
                        <div className="text-sm font-bold text-emerald-300 mt-0.5">
                          {localizeCaseStatus(confirmedCase.caseStatus)}
                        </div>
                      </div>
                    </div>

                    <p className="text-xs sm:text-sm text-emerald-100/90 leading-relaxed">
                      {t('casePortal.successBody')}
                    </p>

                    <div className="pt-1">
                      <button
                        type="button"
                        onClick={() => onTabChange('track')}
                        className="inline-flex items-center gap-2 rounded-xl border border-emerald-400/50 bg-emerald-900/50 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-800/60 transition-colors cursor-pointer"
                      >
                        <Eye className="h-3.5 w-3.5" />
                        <span>{t('casePortal.trackNow')}</span>
                      </button>
                    </div>
                  </div>
                )}

                <div className="pt-2 flex flex-wrap items-center gap-3">
                  <ThreeDButton
                    type="submit"
                    variant="primary"
                    size="md"
                    disabled={submitting}
                    loading={submitting}
                    icon={
                      submitting ? (
                        <RefreshCw className="h-4 w-4 animate-spin" />
                      ) : (
                        <Send className="h-4 w-4" />
                      )
                    }
                    className="w-full sm:w-auto"
                  >
                    {submitting
                      ? L('Submitting Case...', 'ದೂರು ಸಲ್ಲಿಸಲಾಗುತ್ತಿದೆ...', 'शिकायत दर्ज की जा रही है...')
                      : t('casePortal.submitCaseBtn')}
                  </ThreeDButton>

                  <button
                    type="button"
                    onClick={() => onTabChange('track')}
                    className="w-full sm:w-auto min-h-[44px] sm:min-h-0 rounded-xl border border-slate-700 bg-slate-900 px-4 py-2 text-xs sm:text-sm font-semibold text-slate-200 hover:border-cyan-500/50 hover:text-white transition-colors cursor-pointer"
                  >
                    {`${t('casePortal.trackTab')} (${myCases.length})`}
                  </button>
                </div>
              </form>
            </HolographicPanel>
          </div>

          {/* Right Column: Live Recent Submissions & Guidance */}
          <div className="lg:col-span-4 space-y-5 min-w-0">
            <HolographicPanel
              title={L('My Recent Cases', 'ನನ್ನ ಇತ್ತೀಚಿನ ಪ್ರಕರಣಗಳು', 'मेरे हालिया मामले')}
              subtitle={L(
                `Scoped privately to ${authSession?.email || 'your account'}`,
                `${authSession?.email || 'ನಿಮ್ಮ ಖಾತೆಗೆ'} ಖಾಸಗಿಯಾಗಿ ಸೀಮಿತವಾಗಿದೆ`,
                `${authSession?.email || 'आपके खाते'} तक निजी रूप से सीमित`
              )}
              icon={<ShieldCheck className="h-5 w-5 text-emerald-400" />}
              glow="emerald"
            >
              {!authSession?.isAuthenticated ? (
                <div className="py-6 text-center space-y-3">
                  <p className="text-xs sm:text-sm text-slate-300">
                    {L(
                      'Sign in to view your submitted cybersecurity cases and track investigation updates.',
                      'ನಿಮ್ಮ ಸಲ್ಲಿಸಿದ ಸೈಬರ್ ಭದ್ರತಾ ಪ್ರಕರಣಗಳನ್ನು ವೀಕ್ಷಿಸಲು ಸೈನ್ ಇನ್ ಮಾಡಿ.',
                      'अपने दर्ज साइबर सुरक्षा मामले देखने के लिए साइन इन करें।'
                    )}
                  </p>
                  {onRequireAuth && (
                    <ThreeDButton
                      variant="primary"
                      size="sm"
                      icon={<LogIn className="h-3.5 w-3.5" />}
                      onClick={() =>
                        onRequireAuth(
                          L(
                            'Cybersecurity Case Tracking',
                            'ಸೈಬರ್ ಭದ್ರತಾ ಪ್ರಕರಣ ಟ್ರ್ಯಾಕಿಂಗ್',
                            'साइबर सुरक्षा केस ट्रैकिंग'
                          )
                        )
                      }
                    >
                      {L('Sign In', 'ಸೈನ್ ಇನ್', 'साइन इन करें')}
                    </ThreeDButton>
                  )}
                </div>
              ) : loadingCases ? (
                <div className="py-8 text-center text-xs sm:text-sm text-slate-400 flex items-center justify-center gap-2">
                  <RefreshCw className="h-4 w-4 animate-spin text-cyan-400" />
                  <span>{L('Loading your reports...', 'ನಿಮ್ಮ ವರದಿಗಳನ್ನು ಲೋಡ್ ಮಾಡಲಾಗುತ್ತಿದೆ...', 'आपकी रिपोर्ट लोड हो रही हैं...')}</span>
                </div>
              ) : myCases.length === 0 ? (
                <div className="py-8 text-center text-xs sm:text-sm text-slate-400">
                  {L(
                    'No cybersecurity cases submitted under your account yet.',
                    'ನಿಮ್ಮ ಖಾತೆಯ ಅಡಿಯಲ್ಲಿ ಇನ್ನೂ ಯಾವುದೇ ಸೈಬರ್ ಭದ್ರತಾ ಪ್ರಕರಣಗಳನ್ನು ಸಲ್ಲಿಸಲಾಗಿಲ್ಲ.',
                    'आपके खाते के अंतर्गत अभी तक कोई साइबर सुरक्षा मामला दर्ज नहीं किया गया है।'
                  )}
                </div>
              ) : (
                <div className="space-y-2.5 max-h-[400px] overflow-y-auto pr-1">
                  {myCases.slice(0, 5).map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => void handleOpenCaseDetail(item)}
                      className="w-full text-left rounded-xl border border-slate-800 bg-slate-900/75 p-3.5 hover:border-cyan-500/45 transition-colors space-y-1.5 cursor-pointer"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-xs font-bold text-cyan-300">
                          {item.caseId}
                        </span>
                        <span
                          className={`rounded-lg border px-2 py-0.5 text-[11px] font-mono font-bold ${caseStatusBadgeClass(
                            item.caseStatus
                          )}`}
                        >
                          {localizeCaseStatus(item.caseStatus)}
                        </span>
                      </div>
                      <div className="text-sm font-bold text-white line-clamp-1">
                        {item.caseTitle}
                      </div>
                      <div className="text-[11px] font-mono text-slate-400 flex items-center justify-between gap-2">
                        <span>{localizeSeverity(item.severityLevel)}</span>
                        <span>
                          {formatDateOnlyIST(
                            item.submittedAt,
                            language === 'kn' ? 'kn-IN' : language === 'hi' ? 'hi-IN' : 'en-IN'
                          )}
                        </span>
                      </div>
                    </button>
                  ))}
                  {myCases.length > 5 && (
                    <button
                      type="button"
                      onClick={() => onTabChange('track')}
                      className="w-full text-center text-xs font-bold text-cyan-300 hover:text-cyan-200 py-1.5 cursor-pointer"
                    >
                      {L(
                        `View all ${myCases.length} submitted cases →`,
                        `ಎಲ್ಲಾ ${myCases.length} ಸಲ್ಲಿಸಿದ ಪ್ರಕರಣಗಳನ್ನು ವೀಕ್ಷಿಸಿ →`,
                        `सभी ${myCases.length} दर्ज मामले देखें →`
                      )}
                    </button>
                  )}
                </div>
              )}
            </HolographicPanel>

            <div className="rounded-2xl border border-slate-800 bg-[#081024]/80 p-4 space-y-2 text-xs text-slate-300 leading-relaxed">
              <div className="font-bold text-white flex items-center gap-2">
                <ShieldAlert className="h-4 w-4 text-amber-400 shrink-0" />
                <span>
                  {L(
                    'Internal Case Management vs. Official Portal',
                    'ಆಂತರಿಕ ಪ್ರಕರಣ ನಿರ್ವಹಣೆ ಮತ್ತು ಅಧಿಕೃತ ಪೋರ್ಟಲ್',
                    'आंतरिक केस प्रबंधन बनाम आधिकारिक पोर्टल'
                  )}
                </span>
              </div>
              <p>
                {L(
                  "Clicking Submit Case saves your report directly in FinShield's Cybersecurity Case Management database for review and status tracking.",
                  'ದೂರು ಸಲ್ಲಿಸಿ ಕ್ಲಿಕ್ ಮಾಡುವುದರಿಂದ ನಿಮ್ಮ ವರದಿಯು ಪರಿಶೀಲನೆ ಮತ್ತು ಸ್ಥಿತಿ ಟ್ರ್ಯಾಕಿಂಗ್‌ಗಾಗಿ FinShield ಸೈಬರ್ ಭದ್ರತಾ ಪ್ರಕರಣ ನಿರ್ವಹಣಾ ಡೇಟಾಬೇಸ್‌ನಲ್ಲಿ ನೇರವಾಗಿ ಉಳಿಯುತ್ತದೆ.',
                  'शिकायत दर्ज करें पर क्लिक करने से आपकी रिपोर्ट समीक्षा और स्थिति ट्रैकिंग के लिए FinShield के साइबर सुरक्षा केस प्रबंधन डेटाबेस में सीधे सहेजी जाती है।'
                )}
              </p>
              <p className="text-slate-400">
                {L(
                  'For emergency financial fund freezes in India, also dial 1930 or file independently at ',
                  'ಭಾರತದಲ್ಲಿ ತುರ್ತು ಹಣಕಾಸು ನಿಧಿ ತಡೆಗಾಗಿ, 1930 ಗೆ ಕರೆ ಮಾಡಿ ಅಥವಾ ಪ್ರತ್ಯೇಕವಾಗಿ ಸಲ್ಲಿಸಿ: ',
                  'भारत में आपातकालीन वित्तीय फंड फ्रीज़ के लिए, 1930 पर कॉल करें या अलग से दर्ज करें: '
                )}
                <span className="font-mono text-cyan-300">cybercrime.gov.in</span>.
              </p>
            </div>
          </div>
        </div>
      )}

      {activeTab === 'track' && (
        <HolographicPanel
          title={t('casePortal.trackTab')}
          subtitle={L(
            `Showing ${myCases.length} cybersecurity case(s) submitted by ${authSession?.email || 'your account'}`,
            `${authSession?.email || 'ನಿಮ್ಮ ಖಾತೆಯಿಂದ'} ಸಲ್ಲಿಸಿದ ${myCases.length} ಸೈಬರ್ ಭದ್ರತಾ ಪ್ರಕರಣಗಳನ್ನು ತೋರಿಸಲಾಗುತ್ತಿದೆ`,
            `${authSession?.email || 'आपके खाते'} द्वारा दर्ज ${myCases.length} साइबर सुरक्षा मामले दिखाए जा रहे हैं`
          )}
          icon={<FileCheck2 className="h-5 w-5 text-cyan-400" />}
          glow="cyan"
          headerAction={
            <div className="flex flex-wrap items-center gap-2">
              <ThreeDButton
                variant="secondary"
                size="sm"
                icon={<RefreshCw className={`h-3.5 w-3.5 ${loadingCases ? 'animate-spin' : ''}`} />}
                onClick={() => void loadMyCases()}
                disabled={loadingCases}
              >
                {t('casePortal.refreshCases')}
              </ThreeDButton>
              <ThreeDButton
                variant="primary"
                size="sm"
                icon={<Send className="h-3.5 w-3.5" />}
                onClick={() => onTabChange('report')}
              >
                {t('casePortal.submitAnother')}
              </ThreeDButton>
            </div>
          }
        >
          {casesError && (
            <div
              role="alert"
              className="mb-4 rounded-xl border border-rose-500/40 bg-rose-950/35 px-4 py-3 text-xs sm:text-sm text-rose-200 flex items-center gap-2"
            >
              <AlertCircle className="h-4 w-4 text-rose-400 shrink-0" />
              <span>{casesError}</span>
            </div>
          )}

          {!authSession?.isAuthenticated ? (
            <div className="py-12 text-center space-y-3">
              <ShieldCheck className="h-10 w-10 text-cyan-400 mx-auto" />
              <div className="text-base font-bold text-white">
                {L(
                  'Sign In Required to Track Your Cases',
                  'ನಿಮ್ಮ ಪ್ರಕರಣಗಳನ್ನು ಟ್ರ್ಯಾಕ್ ಮಾಡಲು ಸೈನ್ ಇನ್ ಅಗತ್ಯವಿದೆ',
                  'अपने मामले ट्रैक करने के लिए साइन इन आवश्यक है'
                )}
              </div>
              <p className="text-xs sm:text-sm text-slate-400 max-w-md mx-auto">
                {L(
                  'Your submitted cybersecurity reports are private to your account. Sign in to view case statuses and investigation updates.',
                  'ನಿಮ್ಮ ಸಲ್ಲಿಸಿದ ಸೈಬರ್ ಭದ್ರತಾ ವರದಿಗಳು ನಿಮ್ಮ ಖಾತೆಗೆ ಖಾಸಗಿಯಾಗಿವೆ. ಸ್ಥಿತಿಗಳನ್ನು ನೋಡಲು ಸೈನ್ ಇನ್ ಮಾಡಿ.',
                  'आपकी दर्ज साइबर सुरक्षा रिपोर्ट आपके खाते तक निजी हैं। स्थिति देखने के लिए साइन इन करें।'
                )}
              </p>
              {onRequireAuth && (
                <ThreeDButton
                  variant="primary"
                  size="sm"
                  icon={<LogIn className="h-3.5 w-3.5" />}
                  onClick={() =>
                    onRequireAuth(
                      L(
                        'Cybersecurity Case Tracking',
                        'ಸೈಬರ್ ಭದ್ರತಾ ಪ್ರಕರಣ ಟ್ರ್ಯಾಕಿಂಗ್',
                        'साइबर सुरक्षा केस ट्रैकिंग'
                      )
                    )
                  }
                >
                  {L('Sign In / Sign Up', 'ಸೈನ್ ಇನ್ / ಸೈನ್ ಅಪ್', 'साइन इन / साइन अप करें')}
                </ThreeDButton>
              )}
            </div>
          ) : loadingCases ? (
            <div className="py-12 text-center text-sm text-slate-400 flex items-center justify-center gap-2">
              <RefreshCw className="h-4 w-4 animate-spin text-cyan-400" />
              <span>
                {L(
                  'Loading your cybersecurity cases from database...',
                  'ಡೇಟಾಬೇಸ್‌ನಿಂದ ನಿಮ್ಮ ಸೈಬರ್ ಭದ್ರತಾ ಪ್ರಕರಣಗಳನ್ನು ಲೋಡ್ ಮಾಡಲಾಗುತ್ತಿದೆ...',
                  'डेटाबेस से आपके साइबर सुरक्षा मामले लोड हो रहे हैं...'
                )}
              </span>
            </div>
          ) : myCases.length === 0 ? (
            <div className="py-12 text-center space-y-3">
              <ShieldCheck className="h-10 w-10 text-slate-600 mx-auto" />
              <div className="text-base font-bold text-slate-300">
                {t('casePortal.noCases')}
              </div>
              <p className="text-xs sm:text-sm text-slate-400 max-w-md mx-auto">
                {L(
                  'Submit a report using the Cybersecurity Incident Reporting Form to receive a Unique Case ID and track real-time investigation updates.',
                  'ವಿಶಿಷ್ಟ ಪ್ರಕರಣ ID ಪಡೆಯಲು ಮತ್ತು ನೈಜ-ಸಮಯದ ತನಿಖಾ ನವೀಕರಣಗಳನ್ನು ಟ್ರ್ಯಾಕ್ ಮಾಡಲು ಸೈಬರ್ ಭದ್ರತಾ ಘಟನೆ ವರದಿ ಫಾರ್ಮ್ ಬಳಸಿ ವರದಿ ಸಲ್ಲಿಸಿ.',
                  'विशिष्ट केस ID प्राप्त करने और रीयल-टाइम जांच अपडेट ट्रैक करने के लिए साइबर सुरक्षा घटना रिपोर्टिंग फ़ॉर्म से रिपोर्ट दर्ज करें।'
                )}
              </p>
              <ThreeDButton
                variant="primary"
                size="sm"
                onClick={() => onTabChange('report')}
              >
                {t('casePortal.submitCaseBtn')}
              </ThreeDButton>
            </div>
          ) : (
            <div className="space-y-3">
              {myCases.map((item) => {
                const latestUpdate = item.updates?.[item.updates.length - 1];
                return (
                  <div
                    key={item.id}
                    onClick={() => void handleOpenCaseDetail(item)}
                    className="rounded-2xl border border-slate-800 bg-slate-900/70 p-4 sm:p-5 hover:border-cyan-500/45 transition-colors cursor-pointer space-y-3"
                  >
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-sm font-black text-cyan-300">
                          {item.caseId}
                        </span>
                        <span
                          className={`rounded-lg border px-2.5 py-0.5 text-xs font-mono font-bold ${severityBadgeClass(
                            item.severityLevel
                          )}`}
                        >
                          {localizeSeverity(item.severityLevel)}
                        </span>
                        <span className="rounded-lg border border-slate-700 bg-slate-800/80 px-2.5 py-0.5 text-xs text-slate-300">
                          {translateIncidentType(item.incidentType)}
                        </span>
                      </div>

                      <span
                        className={`self-start sm:self-auto rounded-lg border px-3 py-1 text-xs font-mono font-bold ${caseStatusBadgeClass(
                          item.caseStatus
                        )}`}
                      >
                        {localizeCaseStatus(item.caseStatus)}
                      </span>
                    </div>

                    <div>
                      <h4 className="text-base sm:text-lg font-bold text-white [overflow-wrap:anywhere]">
                        {item.caseTitle}
                      </h4>
                      <p className="text-xs sm:text-sm text-slate-300 mt-1 line-clamp-2 [overflow-wrap:anywhere]">
                        {item.description}
                      </p>
                    </div>

                    {latestUpdate && (
                      <div className="rounded-xl border border-slate-800 bg-[#050a17] px-3.5 py-2.5 text-xs space-y-1">
                        <div className="flex flex-wrap items-center justify-between gap-2 text-slate-400 font-mono text-[11px]">
                          <span>
                            {L('Latest Update', 'ಇತ್ತೀಚಿನ ನವೀಕರಣ', 'नवीनतम अपडेट')} · {latestUpdate.author}
                          </span>
                          <span>
                            {fmtLocalizedDateTime(latestUpdate.createdAt) || formatDateTime(latestUpdate.createdAt)}
                          </span>
                        </div>
                        <div className="text-slate-200">{latestUpdate.message}</div>
                      </div>
                    )}

                    <div className="flex flex-wrap items-center justify-between gap-3 pt-1 text-xs font-mono text-slate-400">
                      <div className="flex flex-wrap items-center gap-4">
                        <span className="inline-flex items-center gap-1.5">
                          <Clock className="h-3.5 w-3.5 text-cyan-400" />
                          <span>
                            {t('status.submitted')}: {fmtLocalizedDateTime(item.submittedAt) || formatDateTime(item.submittedAt)}
                          </span>
                        </span>
                        {item.assignedOfficer && (
                          <span className="inline-flex items-center gap-1.5 text-purple-300">
                            <UserCheck className="h-3.5 w-3.5" />
                            <span>
                              {t('casePortal.assignedOfficer')}: {item.assignedOfficer}
                            </span>
                          </span>
                        )}
                      </div>

                      <span className="text-cyan-300 font-semibold inline-flex items-center gap-1">
                        <Eye className="h-3.5 w-3.5" />
                        <span>
                          {L(
                            `View Case & Updates (${item.updates.length})`,
                            `ಪ್ರಕರಣ ಮತ್ತು ನವೀಕರಣಗಳನ್ನು ವೀಕ್ಷಿಸಿ (${item.updates.length})`,
                            `मामला और अपडेट देखें (${item.updates.length})`
                          )}
                        </span>
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </HolographicPanel>
      )}

      {/* User Case Tracking Detail Modal */}
      {selectedCaseDetail && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/80 backdrop-blur-sm">
          <div className="w-full max-w-2xl max-h-[90dvh] overflow-y-auto rounded-2xl border border-cyan-500/40 bg-[#0c1427] p-4 sm:p-6 shadow-2xl space-y-5">
            <div className="flex items-start justify-between gap-3 pb-4 border-b border-slate-800">
              <div className="space-y-1.5 min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-sm font-black text-cyan-300">
                    {selectedCaseDetail.caseId}
                  </span>
                  <span
                    className={`rounded-lg border px-2.5 py-0.5 text-xs font-mono font-bold ${caseStatusBadgeClass(
                      selectedCaseDetail.caseStatus
                    )}`}
                  >
                    {localizeCaseStatus(selectedCaseDetail.caseStatus)}
                  </span>
                  <span
                    className={`rounded-lg border px-2.5 py-0.5 text-xs font-mono font-bold ${severityBadgeClass(
                      selectedCaseDetail.severityLevel
                    )}`}
                  >
                    {localizeSeverity(selectedCaseDetail.severityLevel)}
                  </span>
                </div>
                <h3 className="text-lg sm:text-xl font-bold text-white [overflow-wrap:anywhere]">
                  {selectedCaseDetail.caseTitle}
                </h3>
              </div>

              <button
                type="button"
                onClick={() => setSelectedCaseDetail(null)}
                aria-label={t('common.close')}
                className="h-10 w-10 shrink-0 flex items-center justify-center rounded-lg text-slate-400 hover:bg-slate-800 hover:text-white cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {detailLoading && (
              <div className="text-xs font-mono text-cyan-300 flex items-center gap-2">
                <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                <span>
                  {L(
                    'Refreshing full case record...',
                    'ಪೂರ್ಣ ಪ್ರಕರಣದ ದಾಖಲೆಯನ್ನು ರಿಫ್ರೆಶ್ ಮಾಡಲಾಗುತ್ತಿದೆ...',
                    'पूरा केस रिकॉर्ड रिफ्रेश हो रहा है...'
                  )}
                </span>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div className="rounded-xl border border-slate-800 bg-[#050a17] p-3">
                <div className="text-slate-400 font-mono uppercase text-[10px]">
                  {t('casePortal.reporterName')}
                </div>
                <div className="text-white font-semibold mt-0.5">
                  {selectedCaseDetail.reporterName} ({selectedCaseDetail.reporterEmail})
                </div>
              </div>
              <div className="rounded-xl border border-slate-800 bg-[#050a17] p-3">
                <div className="text-slate-400 font-mono uppercase text-[10px]">
                  {t('casePortal.incidentType')}
                </div>
                <div className="text-white font-semibold mt-0.5">
                  {translateIncidentType(selectedCaseDetail.incidentType)}
                </div>
              </div>
              <div className="rounded-xl border border-slate-800 bg-[#050a17] p-3">
                <div className="text-slate-400 font-mono uppercase text-[10px]">
                  {t('casePortal.submittedAtLabel')}
                </div>
                <div className="text-white font-mono mt-0.5">
                  {fmtLocalizedDateTime(selectedCaseDetail.submittedAt) || formatDateTime(selectedCaseDetail.submittedAt)}
                </div>
              </div>
              <div className="rounded-xl border border-slate-800 bg-[#050a17] p-3">
                <div className="text-slate-400 font-mono uppercase text-[10px]">
                  {t('casePortal.assignedOfficer')}
                </div>
                <div className="text-purple-300 font-semibold mt-0.5">
                  {selectedCaseDetail.assignedOfficer || t('casePortal.unassigned')}
                </div>
              </div>
            </div>

            <div>
              <h4 className="text-xs font-mono uppercase tracking-wider font-bold text-slate-400 mb-1.5">
                {t('casePortal.description')}
              </h4>
              <p className="rounded-xl border border-slate-800 bg-slate-900/75 p-4 text-sm text-slate-200 whitespace-pre-wrap [overflow-wrap:anywhere]">
                {selectedCaseDetail.description}
              </p>
            </div>

            {(selectedCaseDetail.evidenceNotes || selectedCaseDetail.evidenceName) && (
              <div className="space-y-2">
                <h4 className="text-xs font-mono uppercase tracking-wider font-bold text-slate-400">
                  {L('Submitted Evidence', 'ಸಲ್ಲಿಸಿದ ಪುರಾವೆಗಳು', 'प्रस्तुत साक्ष्य')}
                </h4>
                {selectedCaseDetail.evidenceNotes && (
                  <div className="rounded-xl border border-slate-800 bg-[#050a17] p-3 text-xs font-mono text-cyan-200 break-all">
                    {selectedCaseDetail.evidenceNotes}
                  </div>
                )}
                {selectedCaseDetail.evidenceName && (
                  <div className="rounded-xl border border-slate-800 bg-[#050a17] p-3 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="font-mono text-slate-200 flex items-center gap-1.5">
                        <Paperclip className="h-3.5 w-3.5 text-cyan-400" />
                        <span>{selectedCaseDetail.evidenceName}</span>
                        {selectedCaseDetail.evidenceSize && (
                          <span className="text-slate-400">
                            ({formatBytes(selectedCaseDetail.evidenceSize)})
                          </span>
                        )}
                      </span>
                      {selectedCaseDetail.evidenceDataUrl && (
                        <a
                          href={selectedCaseDetail.evidenceDataUrl}
                          download={selectedCaseDetail.evidenceName}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-cyan-500/40 bg-cyan-950/50 px-3 py-1 text-xs font-semibold text-cyan-200 hover:bg-cyan-900/60"
                        >
                          <Download className="h-3.5 w-3.5" />
                          <span>{t('common.download')}</span>
                        </a>
                      )}
                    </div>
                    {selectedCaseDetail.evidenceDataUrl &&
                      selectedCaseDetail.evidenceMime?.startsWith('image/') && (
                        <img
                          src={selectedCaseDetail.evidenceDataUrl}
                          alt={selectedCaseDetail.evidenceName}
                          className="max-h-60 rounded-lg border border-slate-800 object-contain"
                        />
                      )}
                  </div>
                )}
              </div>
            )}

            <div>
              <h4 className="text-xs font-mono uppercase tracking-wider font-bold text-slate-400 mb-2">
                {`${t('casePortal.timeline')} (${selectedCaseDetail.updates.length})`}
              </h4>
              <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
                {selectedCaseDetail.updates.map((upd) => (
                  <div
                    key={upd.id}
                    className="rounded-xl border border-slate-800 bg-[#050a17] p-3 space-y-1 text-xs"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span
                        className={`rounded-md border px-2 py-0.5 text-[11px] font-mono font-bold ${caseStatusBadgeClass(
                          upd.status
                        )}`}
                      >
                        {localizeCaseStatus(upd.status)}
                      </span>
                      <span className="font-mono text-slate-400 text-[11px]">
                        {upd.author} · {fmtLocalizedDateTime(upd.createdAt) || formatDateTime(upd.createdAt)}
                      </span>
                    </div>
                    <p className="text-slate-200 text-xs sm:text-sm">{upd.message}</p>
                  </div>
                ))}
              </div>
            </div>

            <div className="flex justify-end pt-2 border-t border-slate-800">
              <ThreeDButton
                variant="primary"
                size="sm"
                onClick={() => setSelectedCaseDetail(null)}
              >
                {t('common.close')}
              </ThreeDButton>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
