import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Download,
  Eye,
  KeyRound,
  Lock,
  LogIn,
  Paperclip,
  RefreshCw,
  Search,
  ShieldCheck,
  UserCheck,
  X,
} from 'lucide-react';
import {
  claimCybersecurityAdminAccess,
  fetchAllCybersecurityCasesAdmin,
  fetchCybersecurityAdminAuthStatus,
  fetchCybersecurityCaseAdminDetail,
  syncSupabaseSessionWithBackend,
  unlockCybersecurityAdminAccess,
  updateCybersecurityCaseAdmin,
} from '../../services/api';
import { getCurrentSupabaseSessionWithToken } from '../../services/supabaseService';
import {
  CybersecurityAdminAuthStatus,
  CybersecurityCaseRecord,
  CybersecurityCaseStatus,
  CybersecuritySeverityLevel,
  HelpCenterSessionInfo,
} from '../../types';
import { HolographicPanel } from '../3d/HolographicPanel';
import { ThreeDButton } from '../3d/ThreeDButton';
import { useToast } from '../common/Toast';
import { caseStatusBadgeClass, severityBadgeClass } from './CybersecurityCasePortal';
import { useLanguage } from '../../i18n/LanguageContext';
import { formatDateTimeIST } from '../../utils/dateTime';

const ADMIN_STATUS_OPTIONS: CybersecurityCaseStatus[] = [
  'Submitted',
  'Under Review',
  'Investigation in Progress',
  'Resolved',
  'Rejected',
];

function formatDateTime(iso: string): string {
  return formatDateTimeIST(iso, 'en-IN', { includeSeconds: true });
}

function formatBytes(bytes?: number): string {
  if (!bytes || bytes <= 0) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

interface CybersecurityAdminCasesPanelProps {
  authSession?: HelpCenterSessionInfo | null;
  backendSynced?: boolean;
  onRequireAuth?: (featureLabel?: string) => void;
  onSessionUpdated?: (session: HelpCenterSessionInfo) => void;
}

export const CybersecurityAdminCasesPanel: React.FC<CybersecurityAdminCasesPanelProps> = ({
  authSession,
  backendSynced = false,
  onRequireAuth,
  onSessionUpdated,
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

  const [authStatus, setAuthStatus] = useState<CybersecurityAdminAuthStatus | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [passcode, setPasscode] = useState('');
  const [authSubmitting, setAuthSubmitting] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [cases, setCases] = useState<CybersecurityCaseRecord[]>([]);
  const [casesLoading, setCasesLoading] = useState(false);
  const [casesError, setCasesError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [severityFilter, setSeverityFilter] = useState<string>('ALL');

  const [selectedCase, setSelectedCase] = useState<CybersecurityCaseRecord | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [editStatus, setEditStatus] = useState<CybersecurityCaseStatus>('Submitted');
  const [editOfficer, setEditOfficer] = useState('');
  const [editNote, setEditNote] = useState('');
  const [savingUpdate, setSavingUpdate] = useState(false);
  const [updateError, setUpdateError] = useState<string | null>(null);
  const [updateSuccess, setUpdateSuccess] = useState<string | null>(null);

  const loadCases = useCallback(async () => {
    setCasesLoading(true);
    setCasesError(null);
    try {
      const list = await fetchAllCybersecurityCasesAdmin({
        status: statusFilter,
        severity: severityFilter,
        q: searchQuery,
      });
      setCases(list);
    } catch (err: any) {
      setCasesError(
        err?.message ||
          L(
            'Failed to load CybersecurityCases records.',
            'ಸೈಬರ್ ಭದ್ರತಾ ಪ್ರಕರಣಗಳ ದಾಖಲೆಗಳನ್ನು ಲೋಡ್ ಮಾಡಲು ವಿಫಲವಾಗಿದೆ.',
            'साइबर सुरक्षा केस रिकॉर्ड लोड करने में विफल।'
          )
      );
    } finally {
      setCasesLoading(false);
    }
  }, [statusFilter, severityFilter, searchQuery, language]);

  const checkAdminAuth = useCallback(async () => {
    if (!authSession?.isAuthenticated) {
      setAuthStatus(null);
      setAuthError(null);
      setAuthLoading(false);
      return;
    }

    setAuthLoading(true);
    setAuthError(null);
    try {
      const status = await fetchCybersecurityAdminAuthStatus();
      setAuthStatus(status);
    } catch (err: any) {
      const msg = String(err?.message || '');
      if (/(please log in|please sign in|401|unauthori)/i.test(msg)) {
        try {
          const { accessToken } = await getCurrentSupabaseSessionWithToken();
          if (accessToken) {
            await syncSupabaseSessionWithBackend(accessToken, true);
            const retried = await fetchCybersecurityAdminAuthStatus();
            setAuthStatus(retried);
            return;
          }
        } catch {
          // Fall through to error message
        }
      }
      setAuthError(
        err?.message ||
          L(
            'Unable to verify administrator access status.',
            'ನಿರ್ವಾಹಕರ ಪ್ರವೇಶ ಸ್ಥಿತಿಯನ್ನು ಪರಿಶೀಲಿಸಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ.',
            'व्यवस्थापक पहुंच स्थिति सत्यापित करने में असमर्थ।'
          )
      );
    } finally {
      setAuthLoading(false);
    }
  }, [authSession?.isAuthenticated, authSession?.userId, backendSynced, language]);

  useEffect(() => {
    void checkAdminAuth();
  }, [checkAdminAuth]);

  useEffect(() => {
    if (authStatus?.isAdmin) {
      void loadCases();
    }
  }, [authStatus?.isAdmin, loadCases]);

  const handleAdminAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!authStatus) return;

    const trimmed = passcode.trim();
    if (!trimmed) {
      setAuthError(
        L(
          'Please enter an administrator passcode.',
          'ದಯವಿಟ್ಟು ನಿರ್ವಾಹಕರ ಪಾಸ್‌ಕೋಡ್ ನಮೂದಿಸಿ.',
          'कृपया व्यवस्थापक पासकोड दर्ज करें।'
        )
      );
      return;
    }
    if (authStatus.mode === 'unclaimed' && trimmed.length < 6) {
      setAuthError(
        L(
          'Administrator passcode must be at least 6 characters.',
          'ನಿರ್ವಾಹಕರ ಪಾಸ್‌ಕೋಡ್ ಕನಿಷ್ಠ 6 ಅಕ್ಷರಗಳನ್ನು ಹೊಂದಿರಬೇಕು.',
          'व्यवस्थापक पासकोड कम से कम 6 अक्षरों का होना चाहिए।'
        )
      );
      return;
    }

    setAuthSubmitting(true);
    setAuthError(null);
    try {
      const result =
        authStatus.mode === 'unclaimed'
          ? await claimCybersecurityAdminAccess(trimmed)
          : await unlockCybersecurityAdminAccess(trimmed);

      setPasscode('');
      setAuthStatus({ isAdmin: result.isAdmin, mode: 'claimed' });
      onSessionUpdated?.(result.session);
      addToast({
        type: 'success',
        title: L(
          'Cybersecurity Admin Access Unlocked',
          'ಸೈಬರ್ ಭದ್ರತಾ ನಿರ್ವಾಹಕ ಪ್ರವೇಶ ಅನ್‌ಲಾಕ್ ಆಗಿದೆ',
          'साइबर सुरक्षा व्यवस्थापक पहुंच अनलॉक हो गई'
        ),
        message: L(
          'You can now review all submitted cases and update investigation statuses.',
          'ನೀವು ಈಗ ಸಲ್ಲಿಸಿದ ಎಲ್ಲಾ ಪ್ರಕರಣಗಳನ್ನು ಪರಿಶೀಲಿಸಬಹುದು ಮತ್ತು ತನಿಖಾ ಸ್ಥಿತಿಗಳನ್ನು ನವೀಕರಿಸಬಹುದು.',
          'अब आप सभी दर्ज मामलों की समीक्षा कर सकते हैं और जांच की स्थिति अपडेट कर सकते हैं।'
        ),
      });
    } catch (err: any) {
      setAuthError(
        err?.message ||
          L(
            'Failed to authenticate administrator access.',
            'ನಿರ್ವಾಹಕರ ಪ್ರವೇಶವನ್ನು ದೃಢೀಕರಿಸಲು ವಿಫಲವಾಗಿದೆ.',
            'व्यवस्थापक पहुंच प्रमाणित करने में विफल।'
          )
      );
    } finally {
      setAuthSubmitting(false);
    }
  };

  const handleOpenCase = async (item: CybersecurityCaseRecord) => {
    setSelectedCase(item);
    setEditStatus(item.caseStatus);
    setEditOfficer(item.assignedOfficer || '');
    setEditNote('');
    setUpdateError(null);
    setUpdateSuccess(null);
    setDetailLoading(true);
    try {
      const full = await fetchCybersecurityCaseAdminDetail(item.caseId);
      setSelectedCase(full);
      setEditStatus(full.caseStatus);
      setEditOfficer(full.assignedOfficer || '');
    } catch (err: any) {
      setUpdateError(
        err?.message ||
          L(
            'Could not load complete case evidence.',
            'ಸಂಪೂರ್ಣ ಪ್ರಕರಣದ ಪುರಾವೆಗಳನ್ನು ಲೋಡ್ ಮಾಡಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ.',
            'पूरे मामले के साक्ष्य लोड नहीं हो सके।'
          )
      );
    } finally {
      setDetailLoading(false);
    }
  };

  const handleSaveCaseUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCase || savingUpdate) return;

    setUpdateError(null);
    setUpdateSuccess(null);

    const statusChanged = editStatus !== selectedCase.caseStatus;
    const officerChanged = editOfficer.trim() !== (selectedCase.assignedOfficer || '');
    const noteTrimmed = editNote.trim();

    if (!statusChanged && !officerChanged && !noteTrimmed) {
      setUpdateError(
        L(
          'Change the case status, assign an officer, or enter an investigation update note before saving.',
          'ಉಳಿಸುವ ಮೊದಲು ಪ್ರಕರಣದ ಸ್ಥಿತಿಯನ್ನು ಬದಲಾಯಿಸಿ, ಅಧಿಕಾರಿಯನ್ನು ನಿಯೋಜಿಸಿ ಅಥವಾ ತನಿಖಾ ಟಿಪ್ಪಣಿಯನ್ನು ನಮೂದಿಸಿ.',
          'सहेजने से पहले मामले की स्थिति बदलें, अधिकारी नियुक्त करें या जांच अपडेट नोट दर्ज करें।'
        )
      );
      return;
    }

    setSavingUpdate(true);
    try {
      const updated = await updateCybersecurityCaseAdmin(selectedCase.caseId, {
        caseStatus: editStatus,
        assignedOfficer: editOfficer.trim(),
        updateMessage: noteTrimmed || undefined,
      });

      setSelectedCase(updated);
      setEditStatus(updated.caseStatus);
      setEditOfficer(updated.assignedOfficer || '');
      setEditNote('');
      setCases((prev) => prev.map((c) => (c.id === updated.id ? updated : c)));
      const localizedStatus = localizeCaseStatus(updated.caseStatus);
      setUpdateSuccess(
        L(
          `Case ${updated.caseId} updated to "${localizedStatus}" and saved.`,
          `ಪ್ರಕರಣ ${updated.caseId} ಅನ್ನು "${localizedStatus}" ಗೆ ನವೀಕರಿಸಿ ಉಳಿಸಲಾಗಿದೆ.`,
          `मामला ${updated.caseId} "${localizedStatus}" पर अपडेट और सहेजा गया।`
        )
      );

      addToast({
        type: 'success',
        title: t('adminCases.updatedSuccess'),
        message: `${updated.caseId} — ${localizedStatus}`,
      });
    } catch (err: any) {
      setUpdateError(
        err?.message ||
          L(
            'Failed to save case update to the database.',
            'ಡೇಟಾಬೇಸ್‌ನಲ್ಲಿ ಪ್ರಕರಣದ ನವೀಕರಣವನ್ನು ಉಳಿಸಲು ವಿಫಲವಾಗಿದೆ.',
            'डेटाबेस में मामले का अपडेट सहेजने में विफल।'
          )
      );
    } finally {
      setSavingUpdate(false);
    }
  };

  const submittedCount = cases.filter((c) => c.caseStatus === 'Submitted').length;
  const activeReviewCount = cases.filter(
    (c) => c.caseStatus === 'Under Review' || c.caseStatus === 'Investigation in Progress'
  ).length;
  const closedCount = cases.filter(
    (c) => c.caseStatus === 'Resolved' || c.caseStatus === 'Rejected'
  ).length;

  return (
    <HolographicPanel
      title={t('adminCases.title')}
      subtitle={t('adminCases.subtitle')}
      icon={<ShieldCheck className="h-5 w-5 text-cyan-400" />}
      glow="cyan"
      headerAction={
        authStatus?.isAdmin ? (
          <ThreeDButton
            variant="secondary"
            size="sm"
            icon={<RefreshCw className={`h-3.5 w-3.5 ${casesLoading ? 'animate-spin' : ''}`} />}
            onClick={() => void loadCases()}
            disabled={casesLoading}
          >
            {t('common.refresh')}
          </ThreeDButton>
        ) : undefined
      }
    >
      {!authSession?.isAuthenticated ? (
        <div className="rounded-2xl border border-cyan-500/30 bg-[#050a17] p-5 sm:p-6 max-w-xl mx-auto text-center space-y-3">
          <Lock className="h-8 w-8 text-cyan-400 mx-auto" />
          <h3 className="text-base sm:text-lg font-bold text-white">
            {L(
              'Sign In Required for Admin Intelligence',
              'ನಿರ್ವಾಹಕ ಬುದ್ಧಿಮತ್ತೆಗೆ ಸೈನ್ ಇನ್ ಅಗತ್ಯವಿದೆ',
              'व्यवस्थापक इंटेलिजेंस के लिए साइन इन आवश्यक है'
            )}
          </h3>
          <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
            {L(
              'Please sign in with your FinShield AI account before unlocking Cybersecurity Department case management.',
              'ಸೈಬರ್ ಭದ್ರತಾ ಇಲಾಖೆಯ ಪ್ರಕರಣ ನಿರ್ವಹಣೆಯನ್ನು ಅನ್‌ಲಾಕ್ ಮಾಡುವ ಮೊದಲು ದಯವಿಟ್ಟು ಸೈನ್ ಇನ್ ಮಾಡಿ.',
              'साइबर सुरक्षा विभाग केस प्रबंधन अनलॉक करने से पहले कृपया अपने FinShield AI खाते से साइन इन करें।'
            )}
          </p>
          {onRequireAuth && (
            <ThreeDButton
              variant="primary"
              size="md"
              icon={<LogIn className="h-4 w-4" />}
              onClick={() =>
                onRequireAuth(
                  L('Admin Intelligence', 'ನಿರ್ವಾಹಕ ಬುದ್ಧಿಮತ್ತೆ', 'व्यवस्थापक इंटेलिजेंस')
                )
              }
            >
              {L('Sign In / Sign Up', 'ಸೈನ್ ಇನ್ / ಸೈನ್ ಅಪ್', 'साइन इन / साइन अप करें')}
            </ThreeDButton>
          )}
        </div>
      ) : authLoading ? (
        <div className="py-10 flex items-center justify-center gap-2 text-sm text-slate-400">
          <RefreshCw className="h-4 w-4 animate-spin text-cyan-400" />
          <span>
            {L(
              'Checking Cybersecurity Admin privileges...',
              'ಸೈಬರ್ ಭದ್ರತಾ ನಿರ್ವಾಹಕರ ಸವಲತ್ತುಗಳನ್ನು ಪರಿಶೀಲಿಸಲಾಗುತ್ತಿದೆ...',
              'साइबर सुरक्षा व्यवस्थापक विशेषाधिकारों की जांच हो रही है...'
            )}
          </span>
        </div>
      ) : !authStatus?.isAdmin ? (
        <form
          onSubmit={handleAdminAuthSubmit}
          className="rounded-2xl border border-cyan-500/30 bg-[#050a17] p-5 sm:p-6 max-w-xl mx-auto space-y-4"
        >
          <div className="flex items-start gap-3">
            <div className="p-2.5 rounded-xl bg-cyan-950/60 border border-cyan-500/30 text-cyan-300 shrink-0">
              {authStatus?.mode === 'unclaimed' ? (
                <KeyRound className="h-5 w-5" />
              ) : (
                <Lock className="h-5 w-5" />
              )}
            </div>
            <div>
              <h3 className="text-base sm:text-lg font-bold text-white">
                {authStatus?.mode === 'unclaimed'
                  ? L(
                      'Initialize Cybersecurity Admin Access',
                      'ಸೈಬರ್ ಭದ್ರತಾ ನಿರ್ವಾಹಕ ಪ್ರವೇಶವನ್ನು ಪ್ರಾರಂಭಿಸಿ',
                      'साइबर सुरक्षा व्यवस्थापक पहुंच प्रारंभ करें'
                    )
                  : L(
                      'Unlock Cybersecurity Admin Dashboard',
                      'ಸೈಬರ್ ಭದ್ರತಾ ನಿರ್ವಾಹಕ ಡ್ಯಾಶ್‌ಬೋರ್ಡ್ ಅನ್‌ಲಾಕ್ ಮಾಡಿ',
                      'साइबर सुरक्षा व्यवस्थापक डैशबोर्ड अनलॉक करें'
                    )}
              </h3>
              <p className="text-xs sm:text-sm text-slate-300 mt-1 leading-relaxed">
                {authStatus?.mode === 'unclaimed'
                  ? L(
                      'Set a first-time administrator passcode (min 6 characters) to protect case triage and status updates.',
                      'ಪ್ರಕರಣ ವಿಂಗಡಣೆ ಮತ್ತು ಸ್ಥಿತಿ ನವೀಕರಣಗಳನ್ನು ರಕ್ಷಿಸಲು ಮೊದಲ ಬಾರಿಗೆ ನಿರ್ವಾಹಕರ ಪಾಸ್‌ಕೋಡ್ (ಕನಿಷ್ಠ 6 ಅಕ್ಷರಗಳು) ಹೊಂದಿಸಿ.',
                      'मामले के ट्राइएज और स्थिति अपडेट की सुरक्षा के लिए पहली बार व्यवस्थापक पासकोड (न्यूनतम 6 अक्षर) सेट करें।'
                    )
                  : L(
                      'Enter the Cybersecurity Department administrator passcode to view all user-submitted cases and update investigation statuses.',
                      'ಬಳಕೆದಾರರು ಸಲ್ಲಿಸಿದ ಎಲ್ಲಾ ಪ್ರಕರಣಗಳನ್ನು ವೀಕ್ಷಿಸಲು ಮತ್ತು ತನಿಖಾ ಸ್ಥಿತಿಗಳನ್ನು ನವೀಕರಿಸಲು ಸೈಬರ್ ಭದ್ರತಾ ಇಲಾಖೆಯ ನಿರ್ವಾಹಕ ಪಾಸ್‌ಕೋಡ್ ನಮೂದಿಸಿ.',
                      'सभी उपयोगकर्ता-दर्ज मामलों को देखने और जांच स्थिति अपडेट करने के लिए साइबर सुरक्षा विभाग का व्यवस्थापक पासकोड दर्ज करें।'
                    )}
              </p>
            </div>
          </div>

          <div>
            <label
              htmlFor="cyber-admin-passcode"
              className="block text-xs font-mono uppercase text-slate-300 mb-1.5"
            >
              {authStatus?.mode === 'unclaimed'
                ? L('Create Administrator Passcode *', 'ನಿರ್ವಾಹಕ ಪಾಸ್‌ಕೋಡ್ ರಚಿಸಿ *', 'व्यवस्थापक पासकोड बनाएं *')
                : L('Administrator Passcode *', 'ನಿರ್ವಾಹಕ ಪಾಸ್‌ಕೋಡ್ *', 'व्यवस्थापक पासकोड *')}
            </label>
            <input
              id="cyber-admin-passcode"
              type="password"
              value={passcode}
              onChange={(e) => setPasscode(e.target.value)}
              placeholder={
                authStatus?.mode === 'unclaimed'
                  ? L('Enter at least 6 characters...', 'ಕನಿಷ್ಠ 6 ಅಕ್ಷರಗಳನ್ನು ನಮೂದಿಸಿ...', 'कम से कम 6 अक्षर दर्ज करें...')
                  : L('Enter administrator passcode...', 'ನಿರ್ವಾಹಕ ಪಾಸ್‌ಕೋಡ್ ನಮೂದಿಸಿ...', 'व्यवस्थापक पासकोड दर्ज करें...')
              }
              className="w-full min-h-[44px] rounded-xl border border-slate-700 bg-slate-950 px-4 py-2.5 text-base sm:text-sm text-white placeholder-slate-500 focus:border-cyan-500 focus:outline-none"
            />
          </div>

          {authError && (
            <div
              role="alert"
              className="rounded-xl border border-rose-500/40 bg-rose-950/35 px-3.5 py-2.5 text-xs sm:text-sm text-rose-200 flex items-center gap-2"
            >
              <AlertCircle className="h-4 w-4 text-rose-400 shrink-0" />
              <span>{authError}</span>
            </div>
          )}

          <ThreeDButton
            type="submit"
            variant="primary"
            size="md"
            loading={authSubmitting}
            disabled={authSubmitting}
            icon={<ShieldCheck className="h-4 w-4" />}
            className="w-full sm:w-auto"
          >
            {authStatus?.mode === 'unclaimed'
              ? L('Initialize Admin Access', 'ನಿರ್ವಾಹಕ ಪ್ರವೇಶ ಪ್ರಾರಂಭಿಸಿ', 'व्यवस्थापक पहुंच प्रारंभ करें')
              : L('Unlock Cybersecurity Cases', 'ಸೈಬರ್ ಪ್ರಕರಣಗಳನ್ನು ಅನ್‌ಲಾಕ್ ಮಾಡಿ', 'साइबर सुरक्षा मामले अनलॉक करें')}
          </ThreeDButton>
        </form>
      ) : (
        <div className="space-y-5">
          {/* Case Queue Summary Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="rounded-xl border border-slate-800 bg-[#050a17] p-3.5">
              <div className="text-[11px] font-mono uppercase text-slate-400">
                {t('adminCases.totalCases')}
              </div>
              <div className="text-2xl font-black font-mono text-white mt-1">{cases.length}</div>
            </div>
            <div className="rounded-xl border border-cyan-500/30 bg-cyan-950/20 p-3.5">
              <div className="text-[11px] font-mono uppercase text-cyan-300">
                {t('status.submitted')}
              </div>
              <div className="text-2xl font-black font-mono text-cyan-300 mt-1">
                {submittedCount}
              </div>
            </div>
            <div className="rounded-xl border border-amber-500/30 bg-amber-950/20 p-3.5">
              <div className="text-[11px] font-mono uppercase text-amber-300">
                {t('adminCases.openInvestigation')}
              </div>
              <div className="text-2xl font-black font-mono text-amber-300 mt-1">
                {activeReviewCount}
              </div>
            </div>
            <div className="rounded-xl border border-emerald-500/30 bg-emerald-950/20 p-3.5">
              <div className="text-[11px] font-mono uppercase text-emerald-300">
                {t('adminCases.resolvedCases')}
              </div>
              <div className="text-2xl font-black font-mono text-emerald-300 mt-1">
                {closedCount}
              </div>
            </div>
          </div>

          {/* Filters */}
          <div className="flex flex-col md:flex-row items-stretch md:items-center gap-3">
            <div className="relative flex-1 min-w-0">
              <Search className="absolute left-3 top-3 sm:top-2.5 h-4 w-4 text-slate-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={L(
                  'Search Case ID, reporter, email, title, incident type...',
                  'ಪ್ರಕರಣ ID, ವರದಿದಾರ, ಇಮೇಲ್, ಶೀರ್ಷಿಕೆ, ಘಟನೆ ಪ್ರಕಾರ ಹುಡುಕಿ...',
                  'केस ID, रिपोर्टर, ईमेल, शीर्षक, घटना प्रकार खोजें...'
                )}
                className="w-full min-h-[44px] sm:min-h-0 rounded-xl border border-slate-700 bg-[#050a17] pl-9 pr-3 py-2 text-base sm:text-sm text-white placeholder-slate-500 focus:border-cyan-500 focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-2 md:flex items-center gap-2.5">
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="min-h-[44px] sm:min-h-0 rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-slate-200 focus:border-cyan-500 focus:outline-none"
              >
                <option value="ALL">
                  {L('All Case Statuses', 'ಎಲ್ಲಾ ಪ್ರಕರಣ ಸ್ಥಿತಿಗಳು', 'सभी मामले की स्थितियां')}
                </option>
                {ADMIN_STATUS_OPTIONS.map((st) => (
                  <option key={st} value={st}>
                    {localizeCaseStatus(st)}
                  </option>
                ))}
              </select>

              <select
                value={severityFilter}
                onChange={(e) => setSeverityFilter(e.target.value)}
                className="min-h-[44px] sm:min-h-0 rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-slate-200 focus:border-cyan-500 focus:outline-none"
              >
                <option value="ALL">
                  {L('All Severities', 'ಎಲ್ಲಾ ತೀವ್ರತೆಗಳು', 'सभी गंभीरता स्तर')}
                </option>
                {(['Critical', 'High', 'Medium', 'Low'] as CybersecuritySeverityLevel[]).map(
                  (sev) => (
                    <option key={sev} value={sev}>
                      {localizeSeverity(sev)}
                    </option>
                  )
                )}
              </select>
            </div>
          </div>

          {casesError && (
            <div
              role="alert"
              className="rounded-xl border border-rose-500/40 bg-rose-950/35 px-4 py-3 text-xs sm:text-sm text-rose-200 flex items-center gap-2"
            >
              <AlertCircle className="h-4 w-4 text-rose-400 shrink-0" />
              <span>{casesError}</span>
            </div>
          )}

          {casesLoading ? (
            <div className="py-10 text-center text-sm text-slate-400 flex items-center justify-center gap-2">
              <RefreshCw className="h-4 w-4 animate-spin text-cyan-400" />
              <span>
                {L(
                  'Loading submitted cybersecurity cases...',
                  'ಸಲ್ಲಿಸಿದ ಸೈಬರ್ ಭದ್ರತಾ ಪ್ರಕರಣಗಳನ್ನು ಲೋಡ್ ಮಾಡಲಾಗುತ್ತಿದೆ...',
                  'दर्ज साइबर सुरक्षा मामले लोड हो रहे हैं...'
                )}
              </span>
            </div>
          ) : cases.length === 0 ? (
            <div className="py-10 text-center text-sm text-slate-400 border border-slate-800/80 rounded-2xl bg-[#050a17]/60">
              {t('adminCases.noCasesMatch')}
            </div>
          ) : (
            <>
              {/* Mobile Card View (< 768px) */}
              <div className="md:hidden space-y-3">
                {cases.map((item) => (
                  <div
                    key={item.id}
                    onClick={() => void handleOpenCase(item)}
                    className="rounded-xl border border-slate-800 bg-[#050a17] p-4 space-y-2.5 cursor-pointer hover:border-cyan-500/45"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-xs font-black text-cyan-300">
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
                    <div className="text-sm font-bold text-white [overflow-wrap:anywhere]">
                      {item.caseTitle}
                    </div>
                    <div className="text-xs text-slate-300">
                      {item.reporterName} · <span className="text-slate-400">{item.reporterEmail}</span>
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono">
                      <span
                        className={`rounded-md border px-2 py-0.5 text-[11px] font-bold ${severityBadgeClass(
                          item.severityLevel
                        )}`}
                      >
                        {localizeSeverity(item.severityLevel)}
                      </span>
                      <span className="text-slate-400">
                        {fmtLocalizedDateTime(item.submittedAt) || formatDateTime(item.submittedAt)}
                      </span>
                    </div>
                  </div>
                ))}
              </div>

              {/* Desktop Table (>= 768px) */}
              <div className="hidden md:block w-full overflow-x-auto rounded-xl border border-slate-800 bg-[#050a17]/70">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-800 text-[11px] font-mono uppercase tracking-wider text-slate-400">
                      <th className="py-3 px-3.5">{L('Case ID', 'ಪ್ರಕರಣ ID', 'केस ID')}</th>
                      <th className="py-3 px-3.5">{L('Case Title & Reporter', 'ಶೀರ್ಷಿಕೆ ಮತ್ತು ವರದಿದಾರ', 'शीर्षक और रिपोर्टर')}</th>
                      <th className="py-3 px-3.5">{t('casePortal.incidentType')}</th>
                      <th className="py-3 px-3.5">{t('common.severity')}</th>
                      <th className="py-3 px-3.5">{t('status.submitted')}</th>
                      <th className="py-3 px-3.5">{t('common.status')}</th>
                      <th className="py-3 px-3.5 text-right">{t('common.actions')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/70 text-xs sm:text-sm">
                    {cases.map((item) => (
                      <tr
                        key={item.id}
                        onClick={() => void handleOpenCase(item)}
                        className="hover:bg-slate-800/40 cursor-pointer transition-colors"
                      >
                        <td className="py-3 px-3.5 font-mono font-bold text-cyan-300 whitespace-nowrap">
                          {item.caseId}
                        </td>
                        <td className="py-3 px-3.5 min-w-[200px]">
                          <div className="font-semibold text-white line-clamp-1">
                            {item.caseTitle}
                          </div>
                          <div className="text-xs text-slate-400">
                            {item.reporterName} ({item.reporterEmail})
                          </div>
                        </td>
                        <td className="py-3 px-3.5 text-slate-300">
                          {translateIncidentType(item.incidentType)}
                        </td>
                        <td className="py-3 px-3.5">
                          <span
                            className={`rounded-lg border px-2 py-0.5 text-xs font-mono font-bold ${severityBadgeClass(
                              item.severityLevel
                            )}`}
                          >
                            {localizeSeverity(item.severityLevel)}
                          </span>
                        </td>
                        <td className="py-3 px-3.5 font-mono text-xs text-slate-400 whitespace-nowrap">
                          {fmtLocalizedDateTime(item.submittedAt) || formatDateTime(item.submittedAt)}
                        </td>
                        <td className="py-3 px-3.5">
                          <span
                            className={`rounded-lg border px-2.5 py-0.5 text-xs font-mono font-bold whitespace-nowrap ${caseStatusBadgeClass(
                              item.caseStatus
                            )}`}
                          >
                            {localizeCaseStatus(item.caseStatus)}
                          </span>
                        </td>
                        <td className="py-3 px-3.5 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              void handleOpenCase(item);
                            }}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-cyan-500/40 bg-cyan-950/50 px-3 py-1.5 text-xs font-semibold text-cyan-200 hover:bg-cyan-900/60 cursor-pointer"
                          >
                            <Eye className="h-3.5 w-3.5" />
                            <span>{t('common.viewDetails')}</span>
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      )}

      {/* Admin Case Detail & Status Management Modal */}
      {selectedCase && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/80 backdrop-blur-sm">
          <div className="w-full max-w-3xl max-h-[92dvh] overflow-y-auto rounded-2xl border border-cyan-500/40 bg-[#0c1427] p-4 sm:p-6 shadow-2xl space-y-5">
            <div className="flex items-start justify-between gap-3 pb-4 border-b border-slate-800">
              <div className="space-y-1.5 min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-sm sm:text-base font-black text-cyan-300">
                    {selectedCase.caseId}
                  </span>
                  <span
                    className={`rounded-lg border px-2.5 py-0.5 text-xs font-mono font-bold ${caseStatusBadgeClass(
                      selectedCase.caseStatus
                    )}`}
                  >
                    {localizeCaseStatus(selectedCase.caseStatus)}
                  </span>
                  <span
                    className={`rounded-lg border px-2.5 py-0.5 text-xs font-mono font-bold ${severityBadgeClass(
                      selectedCase.severityLevel
                    )}`}
                  >
                    {localizeSeverity(selectedCase.severityLevel)}
                  </span>
                </div>
                <h3 className="text-lg sm:text-xl font-bold text-white [overflow-wrap:anywhere]">
                  {selectedCase.caseTitle}
                </h3>
              </div>

              <button
                type="button"
                onClick={() => setSelectedCase(null)}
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
                    'Loading complete case record & evidence...',
                    'ಸಂಪೂರ್ಣ ಪ್ರಕರಣದ ದಾಖಲೆ ಮತ್ತು ಪುರಾವೆಗಳನ್ನು ಲೋಡ್ ಮಾಡಲಾಗುತ್ತಿದೆ...',
                    'पूरा केस रिकॉर्ड और साक्ष्य लोड हो रहे हैं...'
                  )}
                </span>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
              <div className="rounded-xl border border-slate-800 bg-[#050a17] p-3">
                <div className="text-slate-400 font-mono uppercase text-[10px]">
                  {t('casePortal.reporterName')}
                </div>
                <div className="text-white font-semibold mt-0.5">{selectedCase.reporterName}</div>
                <div className="text-slate-400 text-[11px] break-all">
                  {selectedCase.reporterEmail}
                </div>
              </div>
              <div className="rounded-xl border border-slate-800 bg-[#050a17] p-3">
                <div className="text-slate-400 font-mono uppercase text-[10px]">
                  {t('casePortal.incidentType')}
                </div>
                <div className="text-white font-semibold mt-0.5">
                  {translateIncidentType(selectedCase.incidentType)}
                </div>
              </div>
              <div className="rounded-xl border border-slate-800 bg-[#050a17] p-3">
                <div className="text-slate-400 font-mono uppercase text-[10px] flex items-center gap-1">
                  <Clock className="h-3 w-3 text-cyan-400" />
                  <span>{t('status.submitted')}</span>
                </div>
                <div className="text-white font-mono mt-0.5">
                  {fmtLocalizedDateTime(selectedCase.submittedAt) || formatDateTime(selectedCase.submittedAt)}
                </div>
              </div>
              <div className="rounded-xl border border-slate-800 bg-[#050a17] p-3">
                <div className="text-slate-400 font-mono uppercase text-[10px] flex items-center gap-1">
                  <UserCheck className="h-3 w-3 text-purple-400" />
                  <span>{t('casePortal.assignedOfficer')}</span>
                </div>
                <div className="text-purple-300 font-semibold mt-0.5">
                  {selectedCase.assignedOfficer || t('casePortal.unassigned')}
                </div>
              </div>
            </div>

            {/* Full Case Description */}
            <div>
              <h4 className="text-xs font-mono uppercase tracking-wider font-bold text-slate-400 mb-1.5">
                {t('casePortal.description')}
              </h4>
              <div className="rounded-xl border border-slate-800 bg-slate-900/75 p-4 text-sm text-slate-100 whitespace-pre-wrap [overflow-wrap:anywhere]">
                {selectedCase.description}
              </div>
            </div>

            {/* Submitted Evidence */}
            {(selectedCase.evidenceNotes || selectedCase.evidenceName) && (
              <div className="space-y-2">
                <h4 className="text-xs font-mono uppercase tracking-wider font-bold text-slate-400">
                  {t('casePortal.evidenceLabel')}
                </h4>
                {selectedCase.evidenceNotes && (
                  <div className="rounded-xl border border-slate-800 bg-[#050a17] p-3 text-xs font-mono text-cyan-200 break-all">
                    {selectedCase.evidenceNotes}
                  </div>
                )}
                {selectedCase.evidenceName && (
                  <div className="rounded-xl border border-slate-800 bg-[#050a17] p-3 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="font-mono text-slate-200 flex items-center gap-1.5">
                        <Paperclip className="h-3.5 w-3.5 text-cyan-400" />
                        <span>{selectedCase.evidenceName}</span>
                        {selectedCase.evidenceSize && (
                          <span className="text-slate-400">
                            ({formatBytes(selectedCase.evidenceSize)})
                          </span>
                        )}
                      </span>
                      {selectedCase.evidenceDataUrl && (
                        <a
                          href={selectedCase.evidenceDataUrl}
                          download={selectedCase.evidenceName}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-cyan-500/40 bg-cyan-950/50 px-3 py-1 text-xs font-semibold text-cyan-200 hover:bg-cyan-900/60"
                        >
                          <Download className="h-3.5 w-3.5" />
                          <span>{t('common.download')}</span>
                        </a>
                      )}
                    </div>
                    {selectedCase.evidenceDataUrl &&
                      selectedCase.evidenceMime?.startsWith('image/') && (
                        <img
                          src={selectedCase.evidenceDataUrl}
                          alt={selectedCase.evidenceName}
                          className="max-h-60 rounded-lg border border-slate-800 object-contain"
                        />
                      )}
                  </div>
                )}
              </div>
            )}

            {/* Admin Update Controls */}
            <form
              onSubmit={handleSaveCaseUpdate}
              className="rounded-2xl border border-cyan-500/35 bg-[#050a17] p-4 sm:p-5 space-y-4"
            >
              <div className="text-xs font-mono uppercase tracking-wider font-bold text-cyan-300">
                {t('adminCases.updateStatus')}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label
                    htmlFor="admin-case-status"
                    className="block text-xs font-semibold text-slate-300 mb-1.5"
                  >
                    {t('common.status')}
                  </label>
                  <select
                    id="admin-case-status"
                    value={editStatus}
                    onChange={(e) => setEditStatus(e.target.value as CybersecurityCaseStatus)}
                    className="w-full min-h-[44px] rounded-xl border border-slate-700 bg-slate-900 px-3.5 py-2 text-sm text-white focus:border-cyan-500 focus:outline-none"
                  >
                    {ADMIN_STATUS_OPTIONS.map((st) => (
                      <option key={st} value={st}>
                        {localizeCaseStatus(st)}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="admin-assigned-officer"
                    className="block text-xs font-semibold text-slate-300 mb-1.5"
                  >
                    {t('casePortal.assignedOfficer')} ({t('common.optional')})
                  </label>
                  <input
                    id="admin-assigned-officer"
                    type="text"
                    value={editOfficer}
                    onChange={(e) => setEditOfficer(e.target.value)}
                    placeholder={t('adminCases.officerPlaceholder')}
                    className="w-full min-h-[44px] rounded-xl border border-slate-700 bg-slate-900 px-3.5 py-2 text-sm text-white placeholder-slate-500 focus:border-cyan-500 focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="admin-update-note"
                  className="block text-xs font-semibold text-slate-300 mb-1.5"
                >
                  {t('casePortal.adminRemarks')}
                </label>
                <textarea
                  id="admin-update-note"
                  rows={2}
                  value={editNote}
                  onChange={(e) => setEditNote(e.target.value)}
                  placeholder={t('adminCases.notesPlaceholder')}
                  className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3.5 py-2.5 text-sm text-white placeholder-slate-500 focus:border-cyan-500 focus:outline-none"
                />
              </div>

              {updateError && (
                <div
                  role="alert"
                  className="rounded-xl border border-rose-500/40 bg-rose-950/35 px-3.5 py-2.5 text-xs sm:text-sm text-rose-200 flex items-center gap-2"
                >
                  <AlertCircle className="h-4 w-4 text-rose-400 shrink-0" />
                  <span>{updateError}</span>
                </div>
              )}

              {updateSuccess && (
                <div
                  role="status"
                  className="rounded-xl border border-emerald-500/40 bg-emerald-950/35 px-3.5 py-2.5 text-xs sm:text-sm text-emerald-200 flex items-center gap-2"
                >
                  <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
                  <span>{updateSuccess}</span>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setSelectedCase(null)}
                  className="rounded-xl border border-slate-700 px-4 py-2 text-xs sm:text-sm font-semibold text-slate-300 hover:text-white cursor-pointer"
                >
                  {t('common.close')}
                </button>
                <ThreeDButton
                  type="submit"
                  variant="primary"
                  size="md"
                  loading={savingUpdate}
                  disabled={savingUpdate}
                  icon={<CheckCircle2 className="h-4 w-4" />}
                >
                  {savingUpdate ? t('common.saving') : t('adminCases.saveChanges')}
                </ThreeDButton>
              </div>
            </form>

            {/* Investigation Timeline */}
            <div>
              <h4 className="text-xs font-mono uppercase tracking-wider font-bold text-slate-400 mb-2">
                {`${t('casePortal.timeline')} (${selectedCase.updates.length})`}
              </h4>
              <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
                {selectedCase.updates.map((upd) => (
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
          </div>
        </div>
      )}
    </HolographicPanel>
  );
};
