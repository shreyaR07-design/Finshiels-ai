import React, { useEffect, useMemo, useRef, useState } from 'react';
import jsQR from 'jsqr';
import QRCode from 'qrcode';
import type { CashfreeInstance } from '@cashfreepayments/cashfree-js';
import {
  Camera,
  CameraOff,
  QrCode,
  ShieldAlert,
  ShieldCheck,
  AlertTriangle,
  CheckCircle2,
  XCircle,
  Clock,
  Lock,
  Search,
  Upload,
  Sparkles,
  Loader2,
  ExternalLink,
  BookmarkPlus,
  Flag,
  CheckSquare,
  Square,
  RefreshCw,
  IndianRupee,
  Info,
  BadgeCheck,
  Ban,
  ArrowUpRight,
  Receipt,
  CreditCard,
  Copy,
  Check,
  Smartphone,
  Monitor,
  Share2,
  Mail,
  MessageSquare,
  Link2,
  ChevronDown,
  ChevronUp,
  Database,
} from 'lucide-react';
import {
  AiStatusInfo,
  CashfreeConfigStatus,
  HelpCenterSessionInfo,
  IncidentRecord,
  MobileHandoffSession,
  MobileHandoffStatus,
  PaymentLifecycleStatus,
  PaymentRecord,
  SecurePayTransactionRecord,
  SecurePayTransactionStatus,
  UpiPaymentRiskAnalysis,
  UpiQrParsedDetails,
} from '../../types';
import { formatDateTimeIST, formatTimeOnlyIST } from '../../utils/dateTime';
import {
  ActiveDirectUpiIntentContext,
  buildSupportedUpiAppLinks,
  buildValidatedUpiPaymentUri,
  clearActiveDirectUpiIntentContext,
  detectUpiIntentDevice,
  generateDirectUpiTransactionRef,
  getActiveDirectUpiIntentContext,
  getMobilePspHandleOptions,
  getReportedUpiDatabase,
  getSampleUpiQrPresets,
  getSecurePayTransactions,
  isValidRecipientIdentifier,
  lookupSecurePayTransactionByUtr,
  matchReportedUpiDatabase,
  normalizeMobileNumberInput,
  parseUpiQrString,
  reportSuspiciousUpiId,
  saveActiveDirectUpiIntentContext,
  saveSecurePayTransaction,
  SupportedUpiAppLink,
  updateSecurePayTransactionStatus,
  upsertCashfreeTransactionRecord,
} from '../../services/securePayEngine';
import {
  analyzeUpiPayment,
  claimMobileHandoffSession,
  createCashfreeOrder,
  createDirectUpiIntentSession,
  createMobileHandoffSession,
  createOrUpdatePaymentRecord,
  ensureFinShieldSession,
  fetchCashfreeTransactions,
  fetchPaymentRecordById,
  fetchPaymentRecords,
  getCashfreeConfig,
  getDirectUpiIntentSession,
  getMobileHandoffSession,
  updateDirectUpiIntentSession,
  updateMobileHandoffSession,
  updatePaymentRecordStatus,
  verifyCashfreeOrder,
} from '../../services/api';
import { extractQrPayloadFromDataUrl } from '../../services/imageQrHelper';
import { useLanguage } from '../../i18n/LanguageContext';
import { AppLanguage, getLanguageMeta } from '../../i18n/types';
import { RiskGauge3D } from '../3d/RiskGauge3D';
import { RiskBadge } from '../common/RiskBadge';
import { HolographicPanel } from '../3d/HolographicPanel';
import { ThreeDButton } from '../3d/ThreeDButton';

interface FinShieldSecurePayProps {
  onSaveAsIncident: (
    incident: Omit<IncidentRecord, 'id' | 'caseNumber' | 'createdAt' | 'updatedAt' | 'notes'>
  ) => void;
  aiStatus?: AiStatusInfo;
  isAuthenticated?: boolean;
  onRequireAuth?: (featureLabel?: string) => void;
  onValidatedTargetChange?: (
    target: {
      upiId: string;
      recipientName?: string;
      amount: number;
      transactionNote?: string;
      paymentBlocked: boolean;
    } | null
  ) => void;
}

type InputTab = 'manual' | 'camera' | 'upload';
type CameraState = 'idle' | 'requesting' | 'active' | 'denied' | 'unavailable' | 'error';

const pendingHandoffClaimRequests = new Map<
  string,
  Promise<{ session: MobileHandoffSession; claimProof?: string }>
>();

export const FinShieldSecurePay: React.FC<FinShieldSecurePayProps> = ({
  onSaveAsIncident,
  aiStatus,
  isAuthenticated = false,
  onRequireAuth,
  onValidatedTargetChange,
}) => {
  const { language, localizeRisk } = useLanguage();
  const L = (en: string, kn: string, hi: string) =>
    language === 'kn' ? kn : language === 'hi' ? hi : en;
  const dateLocale = getLanguageMeta(language).dateLocale;
  const languageRef = useRef<AppLanguage>(language);
  languageRef.current = language;
  const Lk = (en: string, kn: string, hi: string) => {
    const l = languageRef.current;
    return l === 'kn' ? kn : l === 'hi' ? hi : en;
  };

  const mobilePspHandleOptions = useMemo(() => getMobilePspHandleOptions(language), [language]);
  const sampleUpiQrPresets = useMemo(() => getSampleUpiQrPresets(language), [language]);

  const localizeLifecycleStatus = (status?: string) => {
    if (status === 'Created') return L('Created', 'ರಚಿಸಲಾಗಿದೆ', 'निर्मित');
    if (status === 'Risk Check Completed') {
      return L('Risk Check Completed', 'ಅಪಾಯ ಪರಿಶೀಲನೆ ಪೂರ್ಣ', 'जोखिम जांच पूर्ण');
    }
    if (status === 'Awaiting Payment') {
      return L('Awaiting Payment', 'ಪಾವತಿ ನಿರೀಕ್ಷೆಯಲ್ಲಿದೆ', 'भुगतान की प्रतीक्षा');
    }
    if (status === 'Pending Verification') {
      return L('Pending Verification', 'ಪರಿಶೀಲನೆ ಬಾಕಿ', 'सत्यापन लंबित');
    }
    if (status === 'Successful') return L('Successful', 'ಯಶಸ್ವಿ', 'सफल');
    if (status === 'Failed') return L('Failed', 'ವಿಫಲವಾಗಿದೆ', 'विफल');
    if (status === 'Cancelled') return L('Cancelled', 'ರದ್ದುಗೊಂಡಿದೆ', 'रद्द');
    return status || '';
  };

  const localizePaymentMethod = (method?: string) => {
    if (method === 'UPI QR') return 'UPI QR';
    if (method === 'Cashfree Secure Checkout') {
      return L('Cashfree Secure Checkout', 'Cashfree ಸುರಕ್ಷಿತ ಚೆಕ್‌ಔಟ್', 'Cashfree सिक्योर चेकआउट');
    }
    if (method === 'Mobile UPI Intent') {
      return L('Mobile UPI Intent', 'ಮೊಬೈಲ್ UPI ಇಂಟೆಂಟ್', 'मोबाइल UPI इंटेंट');
    }
    if (method === 'Mobile Handoff') {
      return L('Mobile Handoff', 'ಮೊಬೈಲ್ ಹ್ಯಾಂಡ್‌ಆಫ್', 'मोबाइल हैंडऑफ़');
    }
    if (method === 'Manual UTR Record') {
      return L('Manual UTR Record', 'ಕೈಯಾರೆ UTR ದಾಖಲೆ', 'मैनुअल UTR रिकॉर्ड');
    }
    if (method === 'External UPI QR (Unverified)') {
      return L('External UPI QR (Unverified)', 'ಬಾಹ್ಯ UPI QR (ಪರಿಶೀಲಿಸಿಲ್ಲ)', 'बाहरी UPI QR (असत्यापित)');
    }
    if (method === 'UPI App Intent (External)') {
      return L('UPI App Intent (External)', 'UPI ಆ್ಯಪ್ ಇಂಟೆಂಟ್ (ಬಾಹ್ಯ)', 'UPI ऐप इंटेंट (बाहरी)');
    }
    if (method === 'Mobile Handoff UPI Intent (External)') {
      return L(
        'Mobile Handoff UPI Intent (External)',
        'ಮೊಬೈಲ್ ಹ್ಯಾಂಡ್‌ಆಫ್ UPI ಇಂಟೆಂಟ್ (ಬಾಹ್ಯ)',
        'मोबाइल हैंडऑफ़ UPI इंटेंट (बाहरी)'
      );
    }
    if (method === 'Cashfree Test Gateway') {
      return L('Cashfree Test Gateway', 'Cashfree ಪರೀಕ್ಷಾ ಗೇಟ್‌ವೇ', 'Cashfree टेस्ट गेटवे');
    }
    return method || '';
  };

  const localizeEvidenceSource = (src?: string) => {
    if (src === 'Fraud Database Match') {
      return L('Fraud Database Match', 'ವಂಚನೆ ಡೇಟಾಬೇಸ್ ಹೊಂದಾಣಿಕೆ', 'धोखाधड़ी डेटाबेस मिलान');
    }
    if (src === 'Deterministic Rule') {
      return L('Deterministic Rule', 'ನಿರ್ಧಾರಿತ ನಿಯಮ', 'नियतात्मक नियम');
    }
    if (src === 'AI Risk Estimate') {
      return L('AI Risk Estimate', 'AI ಅಪಾಯ ಅಂದಾಜು', 'AI जोखिम अनुमान');
    }
    if (src === 'UPI Intent Guard') {
      return L('UPI Intent Guard', 'UPI ಇಂಟೆಂಟ್ ರಕ್ಷಕ', 'UPI इंटेंट गार्ड');
    }
    return src || '';
  };

  const localizeVerdict = (verdict?: string) => {
    if (verdict === 'Low Risk') return L('Low Risk', 'ಕಡಿಮೆ ಅಪಾಯ', 'कम जोखिम');
    if (verdict === 'Suspicious') return L('Suspicious', 'ಅನುಮಾನಾಸ್ಪದ', 'संदिग्ध');
    if (verdict === 'High Risk') return L('High Risk', 'ಹೆಚ್ಚಿನ ಅಪಾಯ', 'उच्च जोखिम');
    return verdict || '';
  };

  const localizeHandoffStatus = (status: MobileHandoffStatus) => {
    if (status === 'awaiting_open') return L('AWAITING OPEN', 'ತೆರೆಯಲು ಕಾಯುತ್ತಿದೆ', 'खुलने की प्रतीक्षा');
    if (status === 'awaiting_scan') return L('AWAITING SCAN', 'ಸ್ಕ್ಯಾನ್‌ಗೆ ಕಾಯುತ್ತಿದೆ', 'स्कैन की प्रतीक्षा');
    if (status === 'mobile_opened') return L('OPENED ON PHONE', 'ಫೋನ್‌ನಲ್ಲಿ ತೆರೆಯಲಾಗಿದೆ', 'फ़ोन पर खोला गया');
    if (status === 'app_launched') return L('UPI APP LAUNCHED', 'UPI ಆ್ಯಪ್ ತೆರೆಯಲಾಗಿದೆ', 'UPI ऐप खोला गया');
    if (status === 'completed_unverified') {
      return L('PENDING VERIFICATION', 'ಪರಿಶೀಲನೆ ಬಾಕಿ ಇದೆ', 'सत्यापन लंबित');
    }
    if (status === 'failed') return L('FAILED', 'ವಿಫಲವಾಗಿದೆ', 'विफल');
    if (status === 'cancelled') return L('CANCELLED', 'ರದ್ದುಗೊಂಡಿದೆ', 'रद्द');
    return status;
  };

  const localizeAppLabel = (label?: string) => {
    if (!label || label === 'All Installed UPI Apps') {
      return L('All Installed UPI Apps', 'ಸ್ಥಾಪಿಸಿದ ಎಲ್ಲಾ UPI ಆ್ಯಪ್‌ಗಳು', 'सभी इंस्टॉल किए गए UPI ऐप');
    }
    if (label === 'Installed UPI App') {
      return L('Installed UPI App', 'ಸ್ಥಾಪಿಸಿದ UPI ಆ್ಯಪ್', 'इंस्टॉल किया गया UPI ऐप');
    }
    if (label === 'UPI App') {
      return L('UPI App', 'UPI ಆ್ಯಪ್', 'UPI ऐप');
    }
    return label;
  };

  // Input state
  const [inputTab, setInputTab] = useState<InputTab>('manual');
  const [upiId, setUpiId] = useState('');
  const [preferredPspHandle, setPreferredPspHandle] = useState('upi');
  const [recipientName, setRecipientName] = useState('');
  const [amount, setAmount] = useState('');
  const [transactionNote, setTransactionNote] = useState('');
  const [transactionRef, setTransactionRef] = useState('');
  const [rawQrPaste, setRawQrPaste] = useState('');
  const [parsedQr, setParsedQr] = useState<UpiQrParsedDetails | null>(null);
  const [qrUploadStatus, setQrUploadStatus] = useState<string | null>(null);
  const [inputError, setInputError] = useState<string | null>(null);

  // Camera QR Scanner state
  const [cameraState, setCameraState] = useState<CameraState>('idle');
  const [cameraMessage, setCameraMessage] = useState<string | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const scanRafRef = useRef<number | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Risk Analysis state
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [analysisError, setAnalysisError] = useState<string | null>(null);
  const [analysis, setAnalysis] = useState<UpiPaymentRiskAnalysis | null>(null);
  const lastAnalyzedLangRef = useRef<AppLanguage | null>(null);
  const analysisRef = useRef<UpiPaymentRiskAnalysis | null>(null);
  analysisRef.current = analysis;
  const isAnalyzingRef = useRef<boolean>(false);
  isAnalyzingRef.current = isAnalyzing;

  // Payment Decision & Confirmation state
  const [suspiciousReviewChecked1, setSuspiciousReviewChecked1] = useState(false);
  const [suspiciousReviewChecked2, setSuspiciousReviewChecked2] = useState(false);
  const [confirmExecutionChecked, setConfirmExecutionChecked] = useState(false);
  const [proceedToPayUnlocked, setProceedToPayUnlocked] = useState(false);
  const [executionError, setExecutionError] = useState<string | null>(null);
  const [latestExecutionResult, setLatestExecutionResult] =
    useState<SecurePayTransactionRecord | null>(null);

  // Direct Mobile UPI Intent & Genuine QR Fallback state
  const deviceInfo = useMemo(() => detectUpiIntentDevice(language), [language]);
  const [selectedAndroidAppId, setSelectedAndroidAppId] =
    useState<SupportedUpiAppLink['id']>('generic');
  const [externalUpiState, setExternalUpiState] = useState<
    | 'idle'
    | 'launching'
    | 'in_external_app'
    | 'returned_unconfirmed'
    | 'app_not_installed'
    | 'error'
  >('idle');
  const [externalUpiMessage, setExternalUpiMessage] = useState<string | null>(null);
  const [selectedMobileAppLabel, setSelectedMobileAppLabel] = useState<string>(
    'All Installed UPI Apps'
  );
  const [activeDirectIntentContext, setActiveDirectIntentContext] =
    useState<ActiveDirectUpiIntentContext | null>(null);
  const [mobileReturnUtrInput, setMobileReturnUtrInput] = useState('');
  const [directIntentStatusUpdating, setDirectIntentStatusUpdating] = useState(false);
  const [directIntentReturnError, setDirectIntentReturnError] = useState<string | null>(null);
  const [upiQrDataUrl, setUpiQrDataUrl] = useState<string | null>(null);
  const [upiQrError, setUpiQrError] = useState<boolean>(false);
  const [qrTransactionRef, setQrTransactionRef] = useState<string>('');
  const [qrRefreshNonce, setQrRefreshNonce] = useState<number>(0);
  const [qrGeneratedAtMs, setQrGeneratedAtMs] = useState<number | null>(null);
  const [isCheckingQrStatus, setIsCheckingQrStatus] = useState(false);
  const [qrStatusCheckResult, setQrStatusCheckResult] = useState<{
    statusCode: 'verified_success' | 'failed' | 'cancelled' | 'pending_unverified';
    message?: string;
    messageType: 'server' | 'marked_status' | 'pending_default' | 'verified_default' | 'error_default';
    recordId?: string;
    checkedAtMs: number;
    verified: boolean;
  } | null>(null);
  const [showQrFallbackOnMobile, setShowQrFallbackOnMobile] = useState(false);
  const [copiedUpiField, setCopiedUpiField] = useState<'vpa' | 'uri' | 'handoff' | null>(null);
  const upiIntentCleanupRef = useRef<(() => void) | null>(null);

  // Desktop -> Mobile Secure Handoff state
  const [handoffSession, setHandoffSession] = useState<MobileHandoffSession | null>(null);
  const [handoffQrDataUrl, setHandoffQrDataUrl] = useState<string | null>(null);
  const [handoffLoading, setHandoffLoading] = useState(false);
  const [handoffError, setHandoffError] = useState<string | null>(null);
  const [showDesktopHandoffPanel, setShowDesktopHandoffPanel] = useState(false);
  const [handoffShareNotice, setHandoffShareNotice] = useState<string | null>(null);

  // Incoming Mobile Handoff Checkout (?pay_handoff=...&token=...) state
  const [incomingHandoffId, setIncomingHandoffId] = useState<string | null>(null);
  const [incomingHandoffSession, setIncomingHandoffSession] = useState<MobileHandoffSession | null>(null);
  const [incomingClaimProof, setIncomingClaimProof] = useState<string | undefined>(undefined);
  const [incomingHandoffLoading, setIncomingHandoffLoading] = useState(false);
  const [incomingHandoffError, setIncomingHandoffError] = useState<string | null>(null);
  const [incomingLaunchState, setIncomingLaunchState] = useState<
    'idle' | 'launching' | 'in_app' | 'returned' | 'no_app'
  >('idle');
  const [incomingLaunchedApp, setIncomingLaunchedApp] = useState<string>('UPI App');
  const [incomingUtrInput, setIncomingUtrInput] = useState('');
  const [incomingStatusUpdating, setIncomingStatusUpdating] = useState(false);
  const [incomingStatusMessage, setIncomingStatusMessage] = useState<string | null>(null);
  const incomingIntentCleanupRef = useRef<(() => void) | null>(null);

  // Cashfree Sandbox Gateway state (never stores UPI PIN, OTP, password, or card details)
  const [cashfreeConfig, setCashfreeConfig] = useState<CashfreeConfigStatus>({
    configured: false,
    environment: 'sandbox',
  });
  const [cashfreeSdkReady, setCashfreeSdkReady] = useState(false);
  const [cashfreeSdkStatus, setCashfreeSdkStatus] = useState<'loading' | 'ready' | 'error'>(
    'loading'
  );
  const [cashfreeSdkError, setCashfreeSdkError] = useState<string | null>(null);
  const cashfreeSdkRef = useRef<CashfreeInstance | null>(null);
  const cashfreeSdkLoadPromiseRef = useRef<Promise<CashfreeInstance> | null>(null);
  const [cfCustomerName, setCfCustomerName] = useState('');
  const [cfCustomerPhone, setCfCustomerPhone] = useState('9876543210');
  const [cfCustomerEmail, setCfCustomerEmail] = useState('');
  const [cfCheckoutMode, setCfCheckoutMode] = useState<'_modal' | '_self'>(() => {
    if (
      typeof window !== 'undefined' &&
      typeof navigator !== 'undefined' &&
      /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent) &&
      window.self === window.top
    ) {
      return '_self';
    }
    return '_modal';
  });
  const [cashfreePhase, setCashfreePhase] = useState<
    'idle' | 'creating_order' | 'checkout_open' | 'verifying_backend'
  >('idle');
  const [cashfreeError, setCashfreeError] = useState<string | null>(null);
  const [verifyingOrderId, setVerifyingOrderId] = useState<string | null>(null);

  // Saved / Reported Feedback
  const [incidentSaved, setIncidentSaved] = useState(false);
  const [vpaReported, setVpaReported] = useState(false);
  const [reportedDbCount, setReportedDbCount] = useState(() => getReportedUpiDatabase().length);

  // Payment Lifecycle & SQLite Persistence state
  const [sessionInfo, setSessionInfo] = useState<HelpCenterSessionInfo | null>(null);
  const [paymentRecords, setPaymentRecords] = useState<PaymentRecord[]>([]);
  const [paymentRecordsLoading, setPaymentRecordsLoading] = useState(false);
  const [activePaymentRecord, setActivePaymentRecord] = useState<PaymentRecord | null>(null);
  const [paymentRecordNotice, setPaymentRecordNotice] = useState<string | null>(null);
  const [externalQrUtrInput, setExternalQrUtrInput] = useState('');
  const [externalQrUpdating, setExternalQrUpdating] = useState(false);

  // Transaction Tracking & Past UTR Lookup
  const [transactions, setTransactions] = useState<SecurePayTransactionRecord[]>(() =>
    getSecurePayTransactions()
  );
  const [utrQuery, setUtrQuery] = useState('');
  const [utrLookupResult, setUtrLookupResult] = useState<SecurePayTransactionRecord | null>(null);
  const [dbLookupResult, setDbLookupResult] = useState<PaymentRecord | null>(null);
  const [utrLookupNotice, setUtrLookupNotice] = useState<string | null>(null);
  const [recordPastUtrId, setRecordPastUtrId] = useState('');
  const [recordPastUpiId, setRecordPastUpiId] = useState('');
  const [recordPastAmount, setRecordPastAmount] = useState('');
  const [recordPastStatus, setRecordPastStatus] =
    useState<Exclude<PaymentLifecycleStatus, 'Successful'>>('Pending Verification');
  const [recordPastError, setRecordPastError] = useState<string | null>(null);

  const refreshPaymentRecords = async () => {
    setPaymentRecordsLoading(true);
    try {
      const records = await fetchPaymentRecords();
      setPaymentRecords(records);
    } catch {
      // keep existing state on transient read error
    } finally {
      setPaymentRecordsLoading(false);
    }
  };

  const detectedMobileInput = useMemo(() => normalizeMobileNumberInput(upiId), [upiId]);

  // Clean up camera stream on unmount or tab switch
  const stopCamera = () => {
    if (scanRafRef.current !== null) {
      cancelAnimationFrame(scanRafRef.current);
      scanRafRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraState('idle');
  };

  useEffect(() => {
    return () => {
      stopCamera();
      upiIntentCleanupRef.current?.();
      incomingIntentCleanupRef.current?.();
    };
  }, []);

  useEffect(() => {
    if (inputTab !== 'camera') {
      stopCamera();
    }
  }, [inputTab]);

  const onValidatedTargetChangeRef = useRef(onValidatedTargetChange);
  useEffect(() => {
    onValidatedTargetChangeRef.current = onValidatedTargetChange;
  }, [onValidatedTargetChange]);

  useEffect(() => {
    const cb = onValidatedTargetChangeRef.current;
    if (!cb) return;
    if (!analysis) {
      cb(null);
      return;
    }
    cb({
      upiId: analysis.effectiveVpa || analysis.upiId,
      recipientName: analysis.recipientName,
      amount: analysis.amount,
      transactionNote: analysis.transactionNote,
      paymentBlocked: Boolean(analysis.paymentBlocked || analysis.verdict === 'High Risk'),
    });
  }, [analysis]);

  // Bind MediaStream to <video> and run jsQR scan loop ONLY after React mounts <video>
  useEffect(() => {
    if (cameraState !== 'active' || inputTab !== 'camera') return;
    const video = videoRef.current;
    const stream = streamRef.current;
    if (!video || !stream) return;

    if (video.srcObject !== stream) {
      video.srcObject = stream;
    }
    video.setAttribute('playsinline', 'true');
    video.play().catch(() => {});

    let cancelled = false;
    let lastScanTime = 0;

    const scanFrame = (timestamp: number) => {
      if (cancelled || !streamRef.current) return;
      if (timestamp - lastScanTime >= 120 && video.readyState >= 2) {
        lastScanTime = timestamp;
        const canvas = canvasRef.current;
        if (canvas && video.videoWidth > 0 && video.videoHeight > 0) {
          canvas.width = video.videoWidth;
          canvas.height = video.videoHeight;
          const ctx = canvas.getContext('2d', { willReadFrequently: true });
          if (ctx) {
            ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
            const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
            const decoded = jsQR(imgData.data, imgData.width, imgData.height, {
              inversionAttempts: 'attemptBoth',
            });
            if (decoded && decoded.data) {
              const parsed = parseUpiQrString(decoded.data, 'qr_camera', languageRef.current);
              if (parsed.ok) {
                stopCamera();
                applyParsedQr(parsed.data);
                const langNow = languageRef.current;
                setQrUploadStatus(
                  langNow === 'kn'
                    ? `${parsed.data.upiId} ಗಾಗಿ ಕ್ಯಾಮೆರಾ QR ಡೀಕೋಡ್ ಆಗಿದೆ. ಕೆಳಗಿನ ವಿವರಗಳನ್ನು ಪರಿಶೀಲಿಸಿ ಮತ್ತು ಅಪಾಯ ವಿಶ್ಲೇಷಣೆ ನಡೆಸಿ.`
                    : langNow === 'hi'
                      ? `${parsed.data.upiId} के लिए कैमरा QR डिकोड हो गया है। नीचे विवरण जांचें और जोखिम विश्लेषण चलाएं।`
                      : `Camera QR decoded for ${parsed.data.upiId}. Review extracted fields below and run Risk Analysis.`
                );
                setInputTab('manual');
                return;
              } else {
                setCameraMessage(parsed.error);
              }
            }
          }
        }
      }
      scanRafRef.current = requestAnimationFrame(scanFrame);
    };

    scanRafRef.current = requestAnimationFrame(scanFrame);

    return () => {
      cancelled = true;
      if (scanRafRef.current !== null) {
        cancelAnimationFrame(scanRafRef.current);
        scanRafRef.current = null;
      }
    };
  }, [cameraState, inputTab]);

  const PENDING_CF_CONTEXT_KEY = 'finshield_cf_pending_context';

  const CASHFREE_SDK_V3_URL = 'https://sdk.cashfree.com/js/v3/cashfree.js';

  const initCashfreeSandboxInstance = (): CashfreeInstance | null => {
    if (typeof window === 'undefined' || typeof window.Cashfree !== 'function') {
      return null;
    }
    const mode = cashfreeConfig.environment === 'production' ? 'production' : 'sandbox';
    const instance = window.Cashfree({ mode });
    if (!instance || typeof instance.checkout !== 'function') {
      return null;
    }
    cashfreeSdkRef.current = instance;
    setCashfreeSdkReady(true);
    setCashfreeSdkStatus('ready');
    setCashfreeSdkError(null);
    return instance;
  };

  const ensureCashfreeSdk = async (options?: {
    forceReload?: boolean;
  }): Promise<CashfreeInstance> => {
    const forceReload = Boolean(options?.forceReload);

    if (!forceReload && cashfreeSdkRef.current && typeof cashfreeSdkRef.current.checkout === 'function') {
      setCashfreeSdkReady(true);
      setCashfreeSdkStatus('ready');
      setCashfreeSdkError(null);
      return cashfreeSdkRef.current;
    }

    if (!forceReload) {
      const existingInstance = initCashfreeSandboxInstance();
      if (existingInstance) {
        return existingInstance;
      }
      if (cashfreeSdkLoadPromiseRef.current) {
        return cashfreeSdkLoadPromiseRef.current;
      }
    }

    if (typeof document === 'undefined') {
      throw new Error(
        Lk(
          'Cashfree JavaScript Checkout SDK requires a browser environment.',
          'Cashfree JavaScript ಚೆಕ್‌ಔಟ್ SDK ಗೆ ಬ್ರೌಸರ್ ಪರಿಸರದ ಅಗತ್ಯವಿದೆ.',
          'Cashfree JavaScript चेकआउट SDK के लिए ब्राउज़र वातावरण आवश्यक है।'
        )
      );
    }

    if (forceReload) {
      cashfreeSdkRef.current = null;
      cashfreeSdkLoadPromiseRef.current = null;
    }

    setCashfreeSdkStatus('loading');
    setCashfreeSdkReady(false);
    setCashfreeSdkError(null);

    const loadPromise = new Promise<CashfreeInstance>((resolve, reject) => {
      const existingScripts = Array.from(
        document.querySelectorAll<HTMLScriptElement>(
          `script[src^="${CASHFREE_SDK_V3_URL}"]`
        )
      );

      let targetScript: HTMLScriptElement | null = null;

      for (const scriptEl of existingScripts) {
        const status = scriptEl.dataset.cfStatus;
        if (forceReload || status === 'error' || (status === 'loaded' && typeof window.Cashfree !== 'function')) {
          scriptEl.parentNode?.removeChild(scriptEl);
        } else if (!targetScript) {
          targetScript = scriptEl;
        } else {
          scriptEl.parentNode?.removeChild(scriptEl);
        }
      }

      const instanceIfLoaded = initCashfreeSandboxInstance();
      if (instanceIfLoaded) {
        resolve(instanceIfLoaded);
        return;
      }

      if (!targetScript) {
        targetScript = document.createElement('script');
        targetScript.src = forceReload
          ? `${CASHFREE_SDK_V3_URL}?retry=${Date.now()}`
          : CASHFREE_SDK_V3_URL;
        targetScript.async = true;
        targetScript.dataset.cfSdk = 'v3';
        targetScript.dataset.cfStatus = 'loading';
      }

      let settled = false;
      const timeoutId = window.setTimeout(() => {
        if (settled) return;
        settled = true;
        cleanup();
        if (targetScript) {
          targetScript.dataset.cfStatus = 'error';
        }
        reject(
          new Error(
            Lk(
              'Timed out while loading the official Cashfree Checkout SDK (https://sdk.cashfree.com/js/v3/cashfree.js). Check network connectivity and click Retry.',
              'ಅಧಿಕೃತ Cashfree ಚೆಕ್‌ಔಟ್ SDK (https://sdk.cashfree.com/js/v3/cashfree.js) ಲೋಡ್ ಮಾಡುವಾಗ ಸಮಯ ಮೀರಿದೆ. ನೆಟ್‌ವರ್ಕ್ ಪರಿಶೀಲಿಸಿ ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ ಕ್ಲಿಕ್ ಮಾಡಿ.',
              'आधिकारिक Cashfree चेकआउट SDK (https://sdk.cashfree.com/js/v3/cashfree.js) लोड करते समय समय समाप्त हो गया। नेटवर्क जांचें और पुनः प्रयास करें पर क्लिक करें।'
            )
          )
        );
      }, 12000);

      const cleanup = () => {
        window.clearTimeout(timeoutId);
        targetScript?.removeEventListener('load', onLoad);
        targetScript?.removeEventListener('error', onError);
      };

      const onLoad = () => {
        if (settled) return;
        if (targetScript) {
          targetScript.dataset.cfStatus = 'loaded';
        }
        const instance = initCashfreeSandboxInstance();
        settled = true;
        cleanup();
        if (instance) {
          resolve(instance);
        } else {
          if (targetScript) {
            targetScript.dataset.cfStatus = 'error';
          }
          reject(
            new Error(
              Lk(
                'Cashfree SDK script loaded, but window.Cashfree checkout interface was unavailable. Please click Retry.',
                'Cashfree SDK ಸ್ಕ್ರಿಪ್ಟ್ ಲೋಡ್ ಆಗಿದೆ, ಆದರೆ window.Cashfree ಚೆಕ್‌ಔಟ್ ಇಂಟರ್ಫೇಸ್ ಲಭ್ಯವಿಲ್ಲ. ದಯವಿಟ್ಟು ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ ಕ್ಲಿಕ್ ಮಾಡಿ.',
                'Cashfree SDK स्क्रिप्ट लोड हो गई, लेकिन window.Cashfree चेकआउट इंटरफ़ेस उपलब्ध नहीं था। कृपया पुनः प्रयास करें पर क्लिक करें।'
              )
            )
          );
        }
      };

      const onError = () => {
        if (settled) return;
        settled = true;
        cleanup();
        if (targetScript) {
          targetScript.dataset.cfStatus = 'error';
        }
        reject(
          new Error(
            Lk(
              'Cashfree JavaScript Checkout SDK could not be loaded from https://sdk.cashfree.com/js/v3/cashfree.js. Check network connectivity or browser blockers and retry.',
              'https://sdk.cashfree.com/js/v3/cashfree.js ನಿಂದ Cashfree JavaScript ಚೆಕ್‌ಔಟ್ SDK ಲೋಡ್ ಮಾಡಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ. ನೆಟ್‌ವರ್ಕ್ ಅಥವಾ ಬ್ರೌಸರ್ ಬ್ಲಾಕರ್ ಪರಿಶೀಲಿಸಿ ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ.',
              'https://sdk.cashfree.com/js/v3/cashfree.js से Cashfree JavaScript चेकआउट SDK लोड नहीं हो सका। नेटवर्क कनेक्टिविटी या ब्राउज़र ब्लॉकर जांचें और पुनः प्रयास करें।'
            )
          )
        );
      };

      targetScript.addEventListener('load', onLoad, { once: true });
      targetScript.addEventListener('error', onError, { once: true });

      if (!targetScript.parentNode) {
        (document.head || document.body).appendChild(targetScript);
      }

      // Guard against synchronous load completion right as listeners attached
      if (targetScript.dataset.cfStatus === 'loaded' || typeof window.Cashfree === 'function') {
        onLoad();
      } else if (targetScript.dataset.cfStatus === 'error') {
        onError();
      }
    }).catch((err: any) => {
      cashfreeSdkLoadPromiseRef.current = null;
      const msg =
        err?.message ||
        Lk(
          'Cashfree JavaScript Checkout SDK could not be loaded. Check network connectivity and retry.',
          'Cashfree JavaScript ಚೆಕ್‌ಔಟ್ SDK ಲೋಡ್ ಮಾಡಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ. ನೆಟ್‌ವರ್ಕ್ ಪರಿಶೀಲಿಸಿ ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ.',
          'Cashfree JavaScript चेकआउट SDK लोड नहीं हो सका। नेटवर्क कनेक्टिविटी जांचें और पुनः प्रयास करें।'
        );
      setCashfreeSdkReady(false);
      setCashfreeSdkStatus('error');
      setCashfreeSdkError(msg);
      throw new Error(msg);
    });

    cashfreeSdkLoadPromiseRef.current = loadPromise;
    return loadPromise;
  };

  const handleRetryCashfreeSdk = async () => {
    setCashfreeError(null);
    try {
      await ensureCashfreeSdk({ forceReload: true });
    } catch (err: any) {
      setCashfreeError(
        err?.message ||
          Lk(
            'Cashfree JavaScript Checkout SDK could not be loaded. Check network connectivity and retry.',
            'Cashfree JavaScript ಚೆಕ್‌ಔಟ್ SDK ಲೋಡ್ ಮಾಡಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ. ನೆಟ್‌ವರ್ಕ್ ಪರಿಶೀಲಿಸಿ ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ.',
            'Cashfree JavaScript चेकआउट SDK लोड नहीं हो सका। नेटवर्क कनेक्टिविटी जांचें और पुनः प्रयास करें।'
          )
      );
    }
  };

  // Initialize Cashfree Sandbox JS SDK & check server credential readiness + handle return_url verification
  useEffect(() => {
    let active = true;

    ensureFinShieldSession()
      .then((sess) => {
        if (!active) return;
        setSessionInfo(sess);
        void refreshPaymentRecords();
      })
      .catch(() => undefined);

    getCashfreeConfig().then((cfg) => {
      if (active) setCashfreeConfig(cfg);
    });

    // Hydrate server-verified Cashfree transactions from the SQLite database
    fetchCashfreeTransactions().then((serverTxns) => {
      if (!active || serverTxns.length === 0) return;
      let latestList = getSecurePayTransactions();
      for (const st of [...serverTxns].reverse()) {
        const res = upsertCashfreeTransactionRecord({
          orderId: st.orderId,
          cfOrderId: st.cfOrderId,
          cfPaymentId: st.cfPaymentId,
          upiId: st.upiId,
          recipientName: st.recipientName,
          amount: st.amount,
          currency: st.currency,
          transactionNote: st.transactionNote,
          status: st.status,
          paymentMethod: st.paymentMethod,
          providerMessage: `${st.paymentMessage}${st.webhookVerified ? ` [${Lk('Webhook HMAC Verified', 'ವೆಬ್‌ಹುಕ್ HMAC ಪರಿಶೀಲಿತ', 'वेबहुक HMAC सत्यापित')}]` : ''}`,
          backendVerified: Boolean(st.serverVerified || st.webhookVerified),
          webhookVerified: st.webhookVerified,
        });
        latestList = res.list;
      }
      setTransactions(latestList);
    });

    ensureCashfreeSdk()
      .then(() => {
        if (active) {
          setCashfreeSdkReady(true);
          setCashfreeSdkStatus('ready');
          setCashfreeSdkError(null);
        }
      })
      .catch((err) => {
        if (active) {
          setCashfreeSdkReady(false);
          setCashfreeSdkStatus('error');
          setCashfreeSdkError(
            err?.message ||
              Lk(
                'Cashfree JavaScript Checkout SDK could not be loaded. Check network connectivity and retry.',
                'Cashfree JavaScript ಚೆಕ್‌ಔಟ್ SDK ಲೋಡ್ ಮಾಡಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ. ನೆಟ್‌ವರ್ಕ್ ಪರಿಶೀಲಿಸಿ ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ.',
                'Cashfree JavaScript चेकआउट SDK लोड नहीं हो सका। नेटवर्क कनेक्टिविटी जांचें और पुनः प्रयास करें।'
              )
          );
        }
      });

    if (typeof window !== 'undefined') {
      // Restore unconfirmed Direct UPI Intent if mobile browser reloaded/resumed after opening UPI app
      const savedDirectIntent = getActiveDirectUpiIntentContext();
      if (savedDirectIntent) {
        setActiveDirectIntentContext(savedDirectIntent);
        setSelectedMobileAppLabel(savedDirectIntent.selectedAppLabel);
        setExternalUpiState('returned_unconfirmed');
        setExternalUpiMessage(
          L(
            `Returned from ${localizeAppLabel(savedDirectIntent.selectedAppLabel)}. Launching a UPI app does NOT confirm payment settlement — verify your UPI receipt and confirm status or enter your 12-digit UTR below.`,
            `${localizeAppLabel(savedDirectIntent.selectedAppLabel)} ನಿಂದ ಹಿಂತಿರುಗಿದ್ದೀರಿ. UPI ಆ್ಯಪ್ ತೆರೆಯುವುದರಿಂದ ಪಾವತಿ ಪೂರ್ಣಗೊಂಡಿದೆ ಎಂದು ಖಚಿತವಾಗುವುದಿಲ್ಲ — ನಿಮ್ಮ UPI ರಸೀದಿ ಪರಿಶೀಲಿಸಿ ಸ್ಥಿತಿಯನ್ನು ದೃಢೀಕರಿಸಿ ಅಥವಾ ಕೆಳಗೆ 12-ಅಂಕಿಯ UTR ನಮೂದಿಸಿ.`,
            `${localizeAppLabel(savedDirectIntent.selectedAppLabel)} से वापस लौट आए हैं। UPI ऐप खुलने से भुगतान की पुष्टि नहीं होती — अपनी UPI रसीद जांचें और नीचे स्थिति की पुष्टि करें या 12-अंकों का UTR दर्ज करें।`
          )
        );
        if (savedDirectIntent.intentId) {
          getDirectUpiIntentSession(savedDirectIntent.intentId)
            .then((remoteIntent) => {
              if (!active) return;
              if (
                remoteIntent.status === 'user_confirmed_paid' ||
                remoteIntent.status === 'failed' ||
                remoteIntent.status === 'cancelled'
              ) {
                clearActiveDirectUpiIntentContext();
                setActiveDirectIntentContext(null);
              } else if (remoteIntent.status === 'app_launched' || remoteIntent.status === 'intent_prepared') {
                void updateDirectUpiIntentSession(savedDirectIntent.intentId!, {
                  status: 'returned_unconfirmed',
                  selectedApp: savedDirectIntent.selectedAppLabel,
                  statusMessage: L(
                    `Browser resumed after opening ${localizeAppLabel(savedDirectIntent.selectedAppLabel)}. Awaiting payment status confirmation.`,
                    `${localizeAppLabel(savedDirectIntent.selectedAppLabel)} ತೆರೆದ ನಂತರ ಬ್ರೌಸರ್ ಮರಳಿದೆ. ಪಾವತಿ ಸ್ಥಿತಿ ದೃಢೀಕರಣಕ್ಕಾಗಿ ಕಾಯುತ್ತಿದೆ.`,
                    `${localizeAppLabel(savedDirectIntent.selectedAppLabel)} खोलने के बाद ब्राउज़र वापस आया। भुगतान स्थिति की पुष्टि की प्रतीक्षा है।`
                  ),
                }).catch(() => undefined);
              }
            })
            .catch(() => undefined);
        }
      }

      const params = new URLSearchParams(window.location.search);
      const handoffParam = params.get('pay_handoff')?.trim();
      const handoffTokenParam = params.get('token')?.trim() || undefined;
      if (handoffParam && /^HND_[A-F0-9]{12}$/.test(handoffParam)) {
        setIncomingHandoffId(handoffParam);
        setIncomingHandoffLoading(true);
        setIncomingHandoffError(null);

        const claimStorageKey = `finshield_handoff_claim_${handoffParam}`;
        let savedClaimProof: string | undefined;
        try {
          savedClaimProof = sessionStorage.getItem(claimStorageKey) || undefined;
        } catch {
          savedClaimProof = undefined;
        }

        const dedupeKey = `${handoffParam}:${handoffTokenParam || savedClaimProof || 'none'}`;
        let claimPromise = pendingHandoffClaimRequests.get(dedupeKey);
        if (!claimPromise) {
          claimPromise = claimMobileHandoffSession(
            handoffParam,
            handoffTokenParam,
            savedClaimProof
          );
          pendingHandoffClaimRequests.set(dedupeKey, claimPromise);
        }

        claimPromise
          .then(({ session: claimedSession, claimProof }) => {
            if (!active) return;
            setIncomingHandoffSession(claimedSession);
            if (claimProof) {
              setIncomingClaimProof(claimProof);
              try {
                sessionStorage.setItem(claimStorageKey, claimProof);
              } catch {
                // ignore storage errors
              }
            }
            if (handoffTokenParam) {
              const cleanParams = new URLSearchParams(window.location.search);
              cleanParams.delete('token');
              const cleanSearch = cleanParams.toString();
              window.history.replaceState(
                {},
                '',
                `${window.location.pathname}${cleanSearch ? `?${cleanSearch}` : ''}${window.location.hash}`
              );
            }
          })
          .catch((err: any) => {
            pendingHandoffClaimRequests.delete(dedupeKey);
            if (active) {
              setIncomingHandoffError(
                err?.message ||
                  Lk(
                    'This one-time payment handoff link is invalid, expired, or has already been used.',
                    'ಈ ಒಂದು-ಬಾರಿಯ ಪಾವತಿ ಹ್ಯಾಂಡ್‌ಆಫ್ ಲಿಂಕ್ ಅಮಾನ್ಯವಾಗಿದೆ, ಅವಧಿ ಮೀರಿದೆ ಅಥವಾ ಈಗಾಗಲೇ ಬಳಸಲಾಗಿದೆ.',
                    'यह वन-टाइम भुगतान हैंडऑफ़ लिंक अमान्य है, समाप्त हो गया है या पहले ही उपयोग किया जा चुका है।'
                  )
              );
            }
          })
          .finally(() => {
            if (active) setIncomingHandoffLoading(false);
          });
      }

      const returnedOrderId = params.get('cf_order_id');
      if (returnedOrderId && /^[A-Za-z0-9_-]{6,64}$/.test(returnedOrderId.trim())) {
        const cleanOrderId = returnedOrderId.trim();
        params.delete('cf_order_id');
        const nextSearch = params.toString();
        const nextUrl = `${window.location.pathname}${nextSearch ? `?${nextSearch}` : ''}${window.location.hash}`;
        window.history.replaceState({}, '', nextUrl);

        let savedCtx: any = null;
        try {
          const rawCtx = sessionStorage.getItem(PENDING_CF_CONTEXT_KEY);
          if (rawCtx) {
            const parsed = JSON.parse(rawCtx);
            if (parsed?.orderId === cleanOrderId) {
              savedCtx = parsed;
            }
          }
          sessionStorage.removeItem(PENDING_CF_CONTEXT_KEY);
        } catch {
          // ignore storage errors
        }

        setCashfreePhase('verifying_backend');
        verifyCashfreeOrder(cleanOrderId)
          .then((verified) => {
            if (!active) return;
            const { list, record } = upsertCashfreeTransactionRecord({
              orderId: verified.orderId,
              cfOrderId: verified.cfOrderId,
              cfPaymentId: verified.cfPaymentId,
              upiId: savedCtx?.upiId,
              recipientName: savedCtx?.recipientName,
              amount: verified.amount || savedCtx?.amount || 0,
              currency: verified.currency,
              transactionNote: savedCtx?.transactionNote,
              status: verified.status,
              paymentMethod: verified.paymentMethod,
              riskScore: savedCtx?.riskScore,
              verdict: savedCtx?.verdict,
              providerMessage: `${verified.paymentMessage}${verified.webhookVerified ? ` [${Lk('Webhook HMAC Verified', 'ವೆಬ್‌ಹುಕ್ HMAC ಪರಿಶೀಲಿತ', 'वेबहुक HMAC सत्यापित')}]` : ''}`,
              backendVerified: true,
              webhookVerified: verified.webhookVerified,
            });
            setTransactions(list);
            setLatestExecutionResult(record);
            void refreshPaymentRecords();
          })
          .catch((err: any) => {
            if (active) {
              setCashfreeError(
                err?.message ||
                  L(
                    'Unable to verify returned Cashfree order status with the backend.',
                    'ಮರಳಿದ Cashfree ಆರ್ಡರ್ ಸ್ಥಿತಿಯನ್ನು ಬ್ಯಾಕ್‌ಎಂಡ್‌ನೊಂದಿಗೆ ಪರಿಶೀಲಿಸಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ.',
                    'लौटे हुए Cashfree ऑर्डर की स्थिति बैकएंड से सत्यापित नहीं हो सकी।'
                  )
              );
            }
          })
          .finally(() => {
            if (active) setCashfreePhase('idle');
          });
      }
    }

    return () => {
      active = false;
    };
  }, []);

  // Re-translate active analysis immediately when user switches language
  useEffect(() => {
    const current = analysisRef.current;
    if (!current || isAnalyzingRef.current) return;
    if (lastAnalyzedLangRef.current === language) return;

    let cancelled = false;
    const lookupTarget = current.effectiveVpa || current.upiId;
    const dbMatch = matchReportedUpiDatabase(lookupTarget) || matchReportedUpiDatabase(current.upiId);

    analyzeUpiPayment({
      upiId: current.upiId,
      preferredPspHandle: current.inputType === 'mobile' ? preferredPspHandle : undefined,
      recipientName: current.recipientName || undefined,
      amount: current.amount,
      transactionNote: current.transactionNote || undefined,
      transactionRef: current.transactionRef || undefined,
      qrMode: parsedQr?.mode,
      qrSource: parsedQr?.source || 'manual',
      localDatabaseMatch: dbMatch
        ? {
            matched: true,
            reportCount: dbMatch.reportCount,
            reportedReason: dbMatch.reportedReason,
            lastReported: dbMatch.lastReported,
          }
        : { matched: false },
    })
      .then((translatedResult) => {
        if (!cancelled) {
          lastAnalyzedLangRef.current = language;
          setAnalysis(translatedResult);
        }
      })
      .catch(() => undefined);

    return () => {
      cancelled = true;
    };
  }, [language, preferredPspHandle, parsedQr?.mode]);

  const resetDecisionGate = () => {
    setAnalysis(null);
    setAnalysisError(null);
    setActivePaymentRecord(null);
    setPaymentRecordNotice(null);
    setExternalQrUtrInput('');
    setLatestExecutionResult(null);
    setSuspiciousReviewChecked1(false);
    setSuspiciousReviewChecked2(false);
    setConfirmExecutionChecked(false);
    setProceedToPayUnlocked(false);
    setExecutionError(null);
    setHandoffSession(null);
    setHandoffQrDataUrl(null);
    setHandoffError(null);
    setShowDesktopHandoffPanel(false);
    setHandoffShareNotice(null);
    upiIntentCleanupRef.current?.();
    setExternalUpiState('idle');
    setExternalUpiMessage(null);
    setDirectIntentReturnError(null);
    setShowQrFallbackOnMobile(false);
    setUpiQrDataUrl(null);
    setUpiQrError(false);
    setQrTransactionRef('');
    setQrGeneratedAtMs(null);
    setQrStatusCheckResult(null);
    setIncidentSaved(false);
    setVpaReported(false);
  };

  const applyParsedQr = (details: UpiQrParsedDetails) => {
    setParsedQr(details);
    setUpiId(details.upiId);
    setRecipientName(details.recipientName || '');
    if (details.amount) setAmount(details.amount);
    setTransactionNote(details.transactionNote || '');
    setTransactionRef(details.transactionRef || '');
    setInputError(null);
    resetDecisionGate();
  };

  const startCameraScanner = async () => {
    setCameraMessage(null);
    setQrUploadStatus(null);
    setInputError(null);

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setCameraState('unavailable');
      setCameraMessage(
        L(
          'Camera API is not supported in this browser context. Please upload a QR image or enter the UPI ID manually.',
          'ಈ ಬ್ರೌಸರ್‌ನಲ್ಲಿ ಕ್ಯಾಮೆರಾ API ಬೆಂಬಲಿತವಾಗಿಲ್ಲ. ದಯವಿಟ್ಟು QR ಚಿತ್ರವನ್ನು ಅಪ್‌ಲೋಡ್ ಮಾಡಿ ಅಥವಾ UPI ID ಅನ್ನು ಕೈಯಾರೆ ನಮೂದಿಸಿ.',
          'इस ब्राउज़र में कैमरा API समर्थित नहीं है। कृपया QR छवि अपलोड करें या UPI ID स्वयं दर्ज करें।'
        )
      );
      return;
    }

    setCameraState('requesting');

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' } },
        audio: false,
      });
      streamRef.current = stream;
      setCameraState('active');
    } catch (err: any) {
      stopCamera();
      const errName = err?.name || '';
      if (errName === 'NotAllowedError' || errName === 'PermissionDeniedError') {
        setCameraState('denied');
        setCameraMessage(
          L(
            'Camera permission was denied. Enable camera access in your browser site settings, or use "Upload QR Image" / "Manual Entry".',
            'ಕ್ಯಾಮೆರಾ ಅನುಮತಿ ನಿರಾಕರಿಸಲಾಗಿದೆ. ನಿಮ್ಮ ಬ್ರೌಸರ್ ಸೆಟ್ಟಿಂಗ್‌ಗಳಲ್ಲಿ ಕ್ಯಾಮೆರಾ ಪ್ರವೇಶವನ್ನು ಸಕ್ರಿಯಗೊಳಿಸಿ ಅಥವಾ "QR ಚಿತ್ರ" / "ನೇರ ಪಾವತಿ" ಬಳಸಿ.',
            'कैमरा अनुमति अस्वीकार की गई। ब्राउज़र साइट सेटिंग्स में कैमरा एक्सेस चालू करें, या "QR छवि" / "डायरेक्ट पे" का उपयोग करें।'
          )
        );
      } else if (errName === 'NotFoundError' || errName === 'DevicesNotFoundError') {
        setCameraState('unavailable');
        setCameraMessage(
          L(
            'No camera hardware was detected on this device. Upload a QR screenshot or paste a UPI QR URI instead.',
            'ಈ ಸಾಧನದಲ್ಲಿ ಕ್ಯಾಮೆರಾ ಪತ್ತೆಯಾಗಿಲ್ಲ. ಬದಲಿಗೆ QR ಸ್ಕ್ರೀನ್‌ಶಾಟ್ ಅಪ್‌ಲೋಡ್ ಮಾಡಿ ಅಥವಾ UPI QR URI ಪೇಸ್ಟ್ ಮಾಡಿ.',
            'इस डिवाइस पर कोई कैमरा हार्डवेयर नहीं मिला। इसके बजाय QR स्क्रीनशॉट अपलोड करें या UPI QR URI पेस्ट करें।'
          )
        );
      } else {
        setCameraState('error');
        setCameraMessage(
          err?.message ||
            L(
              'Unable to access camera. Try uploading a QR image or entering details manually.',
              'ಕ್ಯಾಮೆರಾ ಪ್ರವೇಶಿಸಲು ಸಾಧ್ಯವಾಗುತ್ತಿಲ್ಲ. QR ಚಿತ್ರ ಅಪ್‌ಲೋಡ್ ಮಾಡಲು ಅಥವಾ ವಿವರಗಳನ್ನು ಕೈಯಾರೆ ನಮೂದಿಸಲು ಪ್ರಯತ್ನಿಸಿ.',
              'कैमरा एक्सेस करने में असमर्थ। QR छवि अपलोड करने या विवरण स्वयं दर्ज करने का प्रयास करें।'
            )
        );
      }
    }
  };

  const handleQrImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setInputError(null);
    setQrUploadStatus(null);
    setCameraMessage(null);

    if (!file.type.startsWith('image/')) {
      setInputError(
        L(
          'Please upload a valid image file (PNG, JPG, WebP, or GIF) containing a UPI QR code.',
          'UPI QR ಕೋಡ್ ಹೊಂದಿರುವ ಮಾನ್ಯ ಚಿತ್ರ ಫೈಲ್ (PNG, JPG, WebP ಅಥವಾ GIF) ಅನ್ನು ಅಪ್‌ಲೋಡ್ ಮಾಡಿ.',
          'कृपया UPI QR कोड वाली मान्य छवि फ़ाइल (PNG, JPG, WebP या GIF) अपलोड करें।'
        )
      );
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setInputError(
        L(
          'QR image exceeds the 10MB file size limit. Please select a smaller image.',
          'QR ಚಿತ್ರವು 10MB ಗಾತ್ರದ ಮಿತಿಯನ್ನು ಮೀರಿದೆ. ದಯವಿಟ್ಟು ಚಿಕ್ಕ ಚಿತ್ರವನ್ನು ಆಯ್ಕೆಮಾಡಿ.',
          'QR छवि 10MB फ़ाइल आकार सीमा से अधिक है। कृपया छोटी छवि चुनें।'
        )
      );
      return;
    }

    const reader = new FileReader();
    reader.onload = async () => {
      const dataUrl = String(reader.result || '');
      const decodedText = await extractQrPayloadFromDataUrl(dataUrl);
      if (!decodedText) {
        setInputError(
          L(
            'No readable QR code was detected in that image. Ensure the QR square is clear, well-lit, and cropped cleanly.',
            'ಆ ಚಿತ್ರದಲ್ಲಿ ಓದಬಹುದಾದ QR ಕೋಡ್ ಪತ್ತೆಯಾಗಲಿಲ್ಲ. QR ಚೌಕವು ಸ್ಪಷ್ಟವಾಗಿದೆಯೇ ಎಂದು ಖಚಿತಪಡಿಸಿ.',
            'उस छवि में कोई पठनीय QR कोड नहीं मिला। सुनिश्चित करें कि QR बॉक्स स्पष्ट और साफ़ है।'
          )
        );
        return;
      }
      const parsed = parseUpiQrString(decodedText, 'qr_image', language);
      if (!parsed.ok) {
        setInputError(parsed.error);
        return;
      }
      applyParsedQr(parsed.data);
      setQrUploadStatus(
        L(
          `QR decoded from "${file.name}" (${parsed.data.upiId}). Verify details below and click Analyze Payment Risk.`,
          `"${file.name}" ನಿಂದ QR ಡೀಕೋಡ್ ಆಗಿದೆ (${parsed.data.upiId}). ಕೆಳಗಿನ ವಿವರಗಳನ್ನು ಪರಿಶೀಲಿಸಿ ಮತ್ತು ಪಾವತಿ ಅಪಾಯವನ್ನು ವಿಶ್ಲೇಷಿಸಿ ಕ್ಲಿಕ್ ಮಾಡಿ.`,
          `"${file.name}" से QR डिकोड हो गया है (${parsed.data.upiId})। नीचे विवरण जांचें और भुगतान जोखिम विश्लेषण पर क्लिक करें।`
        )
      );
      setInputTab('manual');
    };
    reader.onerror = () => {
      setInputError(
        L(
          'Failed to read the selected QR image file. Please try another file.',
          'ಆಯ್ಕೆಮಾಡಿದ QR ಚಿತ್ರ ಫೈಲ್ ಓದಲು ವಿಫಲವಾಗಿದೆ. ದಯವಿಟ್ಟು ಬೇರೆ ಫೈಲ್ ಪ್ರಯತ್ನಿಸಿ.',
          'चयनित QR छवि फ़ाइल पढ़ने में विफल। कृपया दूसरी फ़ाइल आज़माएँ।'
        )
      );
    };
    reader.readAsDataURL(file);
  };

  const handleParseRawQrUri = (uriToParse: string) => {
    setQrUploadStatus(null);
    const parsed = parseUpiQrString(uriToParse, 'qr_uri', language);
    if (!parsed.ok) {
      setInputError(parsed.error);
      return;
    }
    setRawQrPaste(uriToParse);
    applyParsedQr(parsed.data);
  };

  const fallbackDirectTr = useMemo(() => {
    if (!analysis) return '';
    return qrTransactionRef || analysis.transactionRef || transactionRef.trim() || generateDirectUpiTransactionRef();
  }, [analysis, transactionRef, qrTransactionRef]);

  const upiUriResult = useMemo(() => {
    if (!analysis || analysis.paymentBlocked || analysis.verdict === 'High Risk') {
      return null;
    }
    return buildValidatedUpiPaymentUri(
      {
        upiId: analysis.effectiveVpa || analysis.upiId,
        preferredPspHandle: analysis.inputType === 'mobile' ? preferredPspHandle : undefined,
        recipientName: analysis.recipientName,
        amount: analysis.amount,
        transactionNote: analysis.transactionNote,
        transactionRef: fallbackDirectTr || undefined,
      },
      language
    );
  }, [analysis, preferredPspHandle, fallbackDirectTr, language]);

  const supportedAppLinks = useMemo(() => {
    if (!upiUriResult || !upiUriResult.ok) return [];
    return buildSupportedUpiAppLinks(upiUriResult, deviceInfo.platform, language);
  }, [upiUriResult, deviceInfo.platform, language]);

  const selectedAndroidApp = useMemo(() => {
    const supported = supportedAppLinks.filter((app) => app.supportedOnPlatform);
    return (
      supported.find((app) => app.id === selectedAndroidAppId) ||
      supported[0] ||
      null
    );
  }, [supportedAppLinks, selectedAndroidAppId]);

  const incomingUpiUriResult = useMemo(() => {
    if (!incomingHandoffSession || incomingHandoffSession.verdict === 'High Risk') {
      return null;
    }
    return buildValidatedUpiPaymentUri(
      {
        upiId: incomingHandoffSession.effectiveVpa || incomingHandoffSession.upiId,
        recipientName: incomingHandoffSession.recipientName,
        amount: incomingHandoffSession.amount,
        transactionNote: incomingHandoffSession.transactionNote,
        transactionRef: incomingHandoffSession.transactionRef,
      },
      language
    );
  }, [incomingHandoffSession, language]);

  const incomingSupportedApps = useMemo(() => {
    if (!incomingUpiUriResult || !incomingUpiUriResult.ok) return [];
    const targetPlatform = deviceInfo.platform === 'desktop' ? 'android' : deviceInfo.platform;
    return buildSupportedUpiAppLinks(incomingUpiUriResult, targetPlatform, language);
  }, [incomingUpiUriResult, deviceInfo.platform, language]);

  useEffect(() => {
    let cancelled = false;
    const shouldGenerateQr =
      Boolean(upiUriResult && upiUriResult.ok) &&
      (deviceInfo.isMobile ? showQrFallbackOnMobile : proceedToPayUnlocked);

    if (!shouldGenerateQr || !upiUriResult || !upiUriResult.ok) {
      setUpiQrDataUrl(null);
      setUpiQrError(false);
      return;
    }

    QRCode.toDataURL(upiUriResult.uri, {
      width: 220,
      margin: 2,
      errorCorrectionLevel: 'M',
      color: {
        dark: '#040814',
        light: '#ffffff',
      },
    })
      .then((dataUrl) => {
        if (!cancelled) {
          setUpiQrDataUrl(dataUrl);
          setUpiQrError(false);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setUpiQrDataUrl(null);
          setUpiQrError(true);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [upiUriResult, qrRefreshNonce, proceedToPayUnlocked, showQrFallbackOnMobile, deviceInfo.isMobile]);

  // Render scannable QR for Desktop -> Mobile Secure Handoff Session
  useEffect(() => {
    let cancelled = false;
    if (!handoffSession?.handoffUrl) {
      setHandoffQrDataUrl(null);
      return;
    }
    QRCode.toDataURL(handoffSession.handoffUrl, {
      width: 220,
      margin: 2,
      errorCorrectionLevel: 'M',
      color: {
        dark: '#040814',
        light: '#ffffff',
      },
    })
      .then((url) => {
        if (!cancelled) setHandoffQrDataUrl(url);
      })
      .catch(() => {
        if (!cancelled) setHandoffQrDataUrl(null);
      });
    return () => {
      cancelled = true;
    };
  }, [handoffSession?.handoffUrl]);

  // Poll Desktop -> Mobile Handoff status while waiting for user on phone
  useEffect(() => {
    if (!handoffSession?.handoffId) return;
    if (
      handoffSession.status !== 'awaiting_open' &&
      handoffSession.status !== 'awaiting_scan' &&
      handoffSession.status !== 'mobile_opened' &&
      handoffSession.status !== 'app_launched'
    ) {
      return;
    }

    const timer = window.setInterval(() => {
      getMobileHandoffSession(handoffSession.handoffId)
        .then((latest) => {
          setHandoffSession((prev) => {
            if (!prev) return latest;
            const mergedLatest: MobileHandoffSession = {
              ...latest,
              // Preserve the single-use share URL already issued to the laptop creator
              handoffUrl: prev.handoffUrl,
            };
            if (
              prev.status === mergedLatest.status &&
              prev.updatedAt === mergedLatest.updatedAt &&
              prev.utrRef === mergedLatest.utrRef
            ) {
              return prev;
            }
            if (
              (mergedLatest.status === 'completed_unverified' ||
                mergedLatest.status === 'failed' ||
                mergedLatest.status === 'cancelled') &&
              prev.status !== mergedLatest.status
            ) {
              // Show Pending Verification until payment outcome is confirmed (never fake Successful on external UPI)
              const mappedStatus: SecurePayTransactionStatus =
                mergedLatest.status === 'failed'
                  ? 'Failed'
                  : mergedLatest.status === 'cancelled'
                    ? 'Cancelled'
                    : 'Pending Verification';
              const updatedLedger = saveSecurePayTransaction({
                utrOrTxnId: mergedLatest.utrRef || `HND-${mergedLatest.handoffId.slice(-6)}`,
                upiId: mergedLatest.effectiveVpa || mergedLatest.upiId,
                recipientName: mergedLatest.recipientName,
                amount: mergedLatest.amount,
                currency: 'INR',
                transactionNote: mergedLatest.transactionNote,
                transactionRef: mergedLatest.transactionRef,
                status: mappedStatus,
                providerMode: 'Mobile Handoff UPI Intent (External)',
                riskScore: mergedLatest.riskScore,
                verdict: mergedLatest.verdict,
                providerMessage:
                  mergedLatest.statusMessage ||
                  (mergedLatest.status === 'completed_unverified'
                    ? Lk(
                        `User reported payment initiated via ${localizeAppLabel(mergedLatest.selectedApp || 'UPI App')} (Status: Pending Verification — confirm settlement in your UPI app).`,
                        `${localizeAppLabel(mergedLatest.selectedApp || 'UPI App')} ಮೂಲಕ ಪಾವತಿ ಪ್ರಾರಂಭಿಸಲಾಗಿದೆ ಎಂದು ಬಳಕೆದಾರರು ವರದಿ ಮಾಡಿದ್ದಾರೆ (ಸ್ಥಿತಿ: ಪರಿಶೀಲನೆ ಬಾಕಿ — ನಿಮ್ಮ UPI ಆ್ಯಪ್‌ನಲ್ಲಿ ದೃಢೀಕರಿಸಿ).`,
                        `उपयोगकर्ता ने ${localizeAppLabel(mergedLatest.selectedApp || 'UPI App')} के माध्यम से भुगतान शुरू होने की सूचना दी (स्थिति: सत्यापन लंबित — अपने UPI ऐप में पुष्टि करें)।`
                      )
                    : Lk(
                        `Phone handoff reported "${localizeHandoffStatus(mergedLatest.status)}" via ${localizeAppLabel(mergedLatest.selectedApp || 'UPI App')}.`,
                        `ಫೋನ್ ಹ್ಯಾಂಡ್‌ಆಫ್ ${localizeAppLabel(mergedLatest.selectedApp || 'UPI App')} ಮೂಲಕ "${localizeHandoffStatus(mergedLatest.status)}" ವರದಿ ಮಾಡಿದೆ.`,
                        `फ़ोन हैंडऑफ़ ने ${localizeAppLabel(mergedLatest.selectedApp || 'UPI App')} के माध्यम से "${localizeHandoffStatus(mergedLatest.status)}" की सूचना दी।`
                      )),
                isDemo: false,
                backendVerified: false,
              });
              setTransactions(updatedLedger);
              setLatestExecutionResult(updatedLedger[0]);
              if (activePaymentRecord?.id) {
                void updatePaymentRecordStatus(activePaymentRecord.id, {
                  paymentMethod: 'Mobile Handoff',
                  paymentStatus: mappedStatus as Exclude<PaymentLifecycleStatus, 'Successful'>,
                  utrRef: mergedLatest.utrRef || undefined,
                  statusMessage: mergedLatest.statusMessage,
                })
                  .then((saved) => {
                    setActivePaymentRecord(saved);
                    void refreshPaymentRecords();
                  })
                  .catch(() => undefined);
              }
            }
            return mergedLatest;
          });
        })
        .catch(() => undefined);
    }, 2500);

    return () => window.clearInterval(timer);
  }, [handoffSession?.handoffId, handoffSession?.status, activePaymentRecord?.id]);

  const handleAnalyzePayment = async () => {
    setInputError(null);
    resetDecisionGate();

    const trimmedTarget = upiId.trim();
    if (!isValidRecipientIdentifier(trimmedTarget)) {
      setInputError(
        L(
          'Enter a valid recipient UPI ID (example: merchant@okhdfcbank) or 10-digit Indian mobile number.',
          'ಮಾನ್ಯವಾದ ಸ್ವೀಕರಿಸುವವರ UPI ID (ಉದಾ: merchant@okhdfcbank) ಅಥವಾ 10-ಅಂಕಿಯ ಭಾರತೀಯ ಮೊಬೈಲ್ ಸಂಖ್ಯೆಯನ್ನು ನಮೂದಿಸಿ.',
          'मान्य प्राप्तकर्ता UPI ID (उदाहरण: merchant@okhdfcbank) या 10-अंकों का भारतीय मोबाइल नंबर दर्ज करें।'
        )
      );
      return;
    }

    const numericAmount = Number(amount);
    if (!Number.isFinite(numericAmount) || numericAmount <= 0 || numericAmount > 10000000) {
      setInputError(
        L(
          'Enter a valid payment amount between ₹1 and ₹1,00,00,000.',
          '₹1 ಮತ್ತು ₹1,00,00,000 ನಡುವೆ ಮಾನ್ಯ ಪಾವತಿ ಮೊತ್ತವನ್ನು ನಮೂದಿಸಿ.',
          '₹1 और ₹1,00,00,000 के बीच मान्य भुगतान राशि दर्ज करें।'
        )
      );
      return;
    }

    const trimmedRecipientName = recipientName.trim();
    if (trimmedRecipientName) {
      if (trimmedRecipientName.length > 100) {
        setInputError(
          L(
            'Recipient name must be 100 characters or fewer.',
            'ಸ್ವೀಕರಿಸುವವರ ಹೆಸರು 100 ಅಕ್ಷರಗಳು ಅಥವಾ ಕಡಿಮೆ ಇರಬೇಕು.',
            'प्राप्तकर्ता का नाम 100 अक्षरों या उससे कम होना चाहिए।'
          )
        );
        return;
      }
      if (
        /[<>"'`;\\]/.test(trimmedRecipientName) ||
        !/[a-zA-Z\u0900-\u097F\u0C80-\u0CFF]/.test(trimmedRecipientName)
      ) {
        setInputError(
          L(
            'Enter a valid recipient name (letters and standard punctuation only), or leave the field blank.',
            'ಮಾನ್ಯವಾದ ಸ್ವೀಕರಿಸುವವರ ಹೆಸರನ್ನು ನಮೂದಿಸಿ (ಅಕ್ಷರಗಳು ಮತ್ತು ಸಾಮಾನ್ಯ ವಿರಾಮಚಿಹ್ನೆಗಳು ಮಾತ್ರ), ಅಥವಾ ಖಾಲಿ ಬಿಡಿ.',
            'मान्य प्राप्तकर्ता नाम दर्ज करें (केवल अक्षर और सामान्य विराम चिह्न), या इसे खाली छोड़ दें।'
          )
        );
        return;
      }
    }

    setIsAnalyzing(true);
    setAnalysis(null);

    try {
      const mobileNorm = normalizeMobileNumberInput(trimmedTarget);
      const effectiveLookupVpa = mobileNorm ? `${mobileNorm}@${preferredPspHandle}` : trimmedTarget;
      const dbMatch = matchReportedUpiDatabase(effectiveLookupVpa) || matchReportedUpiDatabase(trimmedTarget);
      const result = await analyzeUpiPayment({
        upiId: trimmedTarget,
        preferredPspHandle: mobileNorm ? preferredPspHandle : undefined,
        recipientName: trimmedRecipientName || undefined,
        amount: numericAmount,
        transactionNote: transactionNote.trim() || undefined,
        transactionRef: transactionRef.trim() || undefined,
        qrMode: parsedQr?.mode,
        qrSource: parsedQr?.source || 'manual',
        localDatabaseMatch: dbMatch
          ? {
              matched: true,
              reportCount: dbMatch.reportCount,
              reportedReason: dbMatch.reportedReason,
              lastReported: dbMatch.lastReported,
            }
          : { matched: false },
      });
      lastAnalyzedLangRef.current = languageRef.current;
      setAnalysis(result);

      try {
        const savedRecord = await createOrUpdatePaymentRecord({
          upiId: trimmedTarget,
          preferredPspHandle: mobileNorm ? preferredPspHandle : undefined,
          recipientName: trimmedRecipientName || undefined,
          amount: numericAmount,
          paymentNote: transactionNote.trim() || undefined,
          transactionRef: result.transactionRef || transactionRef.trim() || undefined,
          paymentMethod: deviceInfo.isMobile ? 'Mobile UPI Intent' : 'UPI QR',
          paymentStatus: 'Risk Check Completed',
          riskScore: result.riskScore,
          riskClassification: result.verdict,
          statusMessage: result.paymentBlocked
            ? Lk(
                `Blocked after risk check (${result.riskScore}/100 · High Risk).`,
                `ಅಪಾಯ ಪರಿಶೀಲನೆಯ ನಂತರ ನಿರ್ಬಂಧಿಸಲಾಗಿದೆ (${result.riskScore}/100 · ಹೆಚ್ಚಿನ ಅಪಾಯ).`,
                `जोखिम जांच के बाद अवरुद्ध (${result.riskScore}/100 · उच्च जोखिम)।`
              )
            : Lk(
                `Risk screening passed (${localizeVerdict(result.verdict)}, ${result.riskScore}/100). Ready to review and pay.`,
                `ಅಪಾಯ ಪರಿಶೀಲನೆ ಪೂರ್ಣಗೊಂಡಿದೆ (${localizeVerdict(result.verdict)}, ${result.riskScore}/100). ಪರಿಶೀಲಿಸಿ ಪಾವತಿಸಲು ಸಿದ್ಧ.`,
                `जोखिम जांच पूर्ण हुई (${localizeVerdict(result.verdict)}, ${result.riskScore}/100)। समीक्षा करके भुगतान के लिए तैयार।`
              ),
          localDatabaseMatch: dbMatch
            ? {
                matched: true,
                reportCount: dbMatch.reportCount,
                reportedReason: dbMatch.reportedReason,
                lastReported: dbMatch.lastReported,
              }
            : { matched: false },
        });
        setActivePaymentRecord(savedRecord);
        void refreshPaymentRecords();
      } catch {
        // Do not block UI if SQLite persistence hits a transient issue
      }
    } catch (err: any) {
      setAnalysisError(
        err?.message ||
          Lk(
            'Unable to complete payment risk analysis. Please retry.',
            'ಪಾವತಿ ಅಪಾಯ ವಿಶ್ಲೇಷಣೆಯನ್ನು ಪೂರ್ಣಗೊಳಿಸಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ. ದಯವಿಟ್ಟು ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ.',
            'भुगतान जोखिम विश्लेषण पूरा करने में असमर्थ। कृपया पुनः प्रयास करें।'
          )
      );
    } finally {
      setIsAnalyzing(false);
    }
  };

  const handleCopyUpiText = async (value: string, field: 'vpa' | 'uri' | 'handoff') => {
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(value);
      } else {
        const ta = document.createElement('textarea');
        ta.value = value;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
      }
      setCopiedUpiField(field);
      window.setTimeout(() => {
        setCopiedUpiField((prev) => (prev === field ? null : prev));
      }, 2000);
    } catch {
      setExternalUpiMessage(
        L(
          'Clipboard copy was blocked by the browser. Please select and copy the text manually.',
          'ಕ್ಲಿಪ್‌ಬೋರ್ಡ್ ನಕಲನ್ನು ಬ್ರೌಸರ್ ನಿರ್ಬಂಧಿಸಿದೆ. ದಯವಿಟ್ಟು ಪಠ್ಯವನ್ನು ಕೈಯಾರೆ ಆಯ್ಕೆಮಾಡಿ ನಕಲಿಸಿ.',
          'ब्राउज़र द्वारा क्लिपबोर्ड कॉपी अवरुद्ध कर दिया गया। कृपया टेक्स्ट को स्वयं चुनें और कॉपी करें।'
        )
      );
    }
  };

  const handleCreateHandoffSession = async () => {
    if (!analysis || analysis.paymentBlocked || analysis.verdict === 'High Risk') return;
    setHandoffError(null);
    setHandoffShareNotice(null);
    setHandoffLoading(true);
    try {
      const dbMatch = matchReportedUpiDatabase(analysis.effectiveVpa || analysis.upiId);
      const session = await createMobileHandoffSession({
        upiId: analysis.upiId,
        preferredPspHandle: analysis.inputType === 'mobile' ? preferredPspHandle : undefined,
        recipientName: analysis.recipientName,
        amount: analysis.amount,
        transactionNote: analysis.transactionNote,
        transactionRef: analysis.transactionRef || transactionRef.trim() || undefined,
        verdict: analysis.verdict,
        riskScore: analysis.riskScore,
        confirmedByUser: true,
        suspiciousReviewConfirmed:
          analysis.verdict === 'Suspicious'
            ? suspiciousReviewChecked1 && suspiciousReviewChecked2
            : true,
        localDatabaseMatch: dbMatch
          ? {
              matched: true,
              reportCount: dbMatch.reportCount,
              reportedReason: dbMatch.reportedReason,
              lastReported: dbMatch.lastReported,
            }
          : { matched: false },
      });
      setHandoffSession(session);
      setShowDesktopHandoffPanel(true);
    } catch (err: any) {
      setHandoffError(
        err?.message ||
          Lk(
            'Unable to generate secure mobile handoff link. You can retry or use the optional QR fallback.',
            'ಸುರಕ್ಷಿತ ಮೊಬೈಲ್ ಹ್ಯಾಂಡ್‌ಆಫ್ ಲಿಂಕ್ ರಚಿಸಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ. ನೀವು ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಬಹುದು ಅಥವಾ ಐಚ್ಛಿಕ QR ಬಳಸಬಹುದು.',
            'सुरक्षित मोबाइल हैंडऑफ़ लिंक बनाने में असमर्थ। आप पुनः प्रयास कर सकते हैं या वैकल्पिक QR का उपयोग कर सकते हैं।'
          )
      );
    } finally {
      setHandoffLoading(false);
    }
  };

  const handleShareHandoffToPhone = async () => {
    if (!handoffSession) return;
    setHandoffShareNotice(null);
    const amountLabel = `₹${handoffSession.amount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}`;
    const shareTitle = L(
      `FinShield Payment Handoff (${amountLabel})`,
      `FinShield ಪಾವತಿ ಹ್ಯಾಂಡ್‌ಆಫ್ (${amountLabel})`,
      `FinShield भुगतान हैंडऑफ़ (${amountLabel})`
    );
    const shareText = L(
      `Open this single-use FinShield link on your Android phone to pay ${handoffSession.effectiveVpa} (${amountLabel})${handoffSession.transactionNote ? ` — Note: ${handoffSession.transactionNote}` : ''}:`,
      `${handoffSession.effectiveVpa} ಗೆ (${amountLabel}) ಪಾವತಿಸಲು ನಿಮ್ಮ Android ಫೋನ್‌ನಲ್ಲಿ ಈ ಒಂದು-ಬಾರಿಯ FinShield ಲಿಂಕ್ ತೆರೆಯಿರಿ${handoffSession.transactionNote ? ` — ಟಿಪ್ಪಣಿ: ${handoffSession.transactionNote}` : ''}:`,
      `${handoffSession.effectiveVpa} को (${amountLabel}) भुगतान करने के लिए अपने Android फ़ोन पर यह सिंगल-यूज़ FinShield लिंक खोलें${handoffSession.transactionNote ? ` — नोट: ${handoffSession.transactionNote}` : ''}:`
    );

    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: shareTitle,
          text: shareText,
          url: handoffSession.handoffUrl,
        });
        setHandoffShareNotice(
          Lk(
            'Share sheet opened. Open the link on your Android phone to continue.',
            'ಹಂಚಿಕೆ ಶೀಟ್ ತೆರೆಯಲಾಗಿದೆ. ಮುಂದುವರಿಯಲು ನಿಮ್ಮ Android ಫೋನ್‌ನಲ್ಲಿ ಲಿಂಕ್ ತೆರೆಯಿರಿ.',
            'शेयर शीट खुल गई है। जारी रखने के लिए अपने Android फ़ोन पर लिंक खोलें।'
          )
        );
        return;
      } catch (err: any) {
        if (err?.name === 'AbortError') return;
      }
    }

    await handleCopyUpiText(
      `${shareText}\n${handoffSession.handoffUrl}`,
      'handoff'
    );
    setHandoffShareNotice(
      Lk(
        'Payment message + one-time link copied! Paste it in WhatsApp ("Message Yourself"), Chrome "Send to your devices", or email to open on your phone.',
        'ಪಾವತಿ ಸಂದೇಶ + ಒಂದು-ಬಾರಿಯ ಲಿಂಕ್ ನಕಲಿಸಲಾಗಿದೆ! ಫೋನ್‌ನಲ್ಲಿ ತೆರೆಯಲು WhatsApp, Chrome ಅಥವಾ ಇಮೇಲ್‌ನಲ್ಲಿ ಪೇಸ್ಟ್ ಮಾಡಿ.',
        'भुगतान संदेश + वन-टाइम लिंक कॉपी हो गया! फ़ोन पर खोलने के लिए इसे WhatsApp, Chrome या ईमेल में पेस्ट करें।'
      )
    );
  };

  const handleUnlockProceedToPay = () => {
    if (!analysis || analysis.paymentBlocked || analysis.verdict === 'High Risk') return;
    setExecutionError(null);
    if (
      analysis.verdict === 'Suspicious' &&
      (!suspiciousReviewChecked1 || !suspiciousReviewChecked2)
    ) {
      setExecutionError(
        L(
          'Please complete both Suspicious Recipient Review checkboxes before clicking PROCEED TO PAY.',
          'ಪಾವತಿಗೆ ಮುಂದುವರಿಯಿರಿ ಕ್ಲಿಕ್ ಮಾಡುವ ಮೊದಲು ದಯವಿಟ್ಟು ಎರಡೂ ಅನುಮಾನಾಸ್ಪದ ಸ್ವೀಕರಿಸುವವರ ಪರಿಶೀಲನೆ ಬಾಕ್ಸ್‌ಗಳನ್ನು ಗುರುತಿಸಿ.',
          'आगे बढ़ें पर क्लिक करने से पहले कृपया दोनों संदिग्ध प्राप्तकर्ता समीक्षा चेकबॉक्स पूरे करें।'
        )
      );
      return;
    }
    if (!confirmExecutionChecked) {
      setExecutionError(
        L(
          'Please check the payment confirmation box ("I confirm the recipient UPI ID and amount are accurate") before clicking PROCEED TO PAY.',
          'ಪಾವತಿಗೆ ಮುಂದುವರಿಯಿರಿ ಕ್ಲಿಕ್ ಮಾಡುವ ಮೊದಲು ದಯವಿಟ್ಟು ಪಾವತಿ ದೃಢೀಕರಣ ಬಾಕ್ಸ್ ("ಸ್ವೀಕರಿಸುವವರ UPI ID ಮತ್ತು ಮೊತ್ತ ಸರಿಯಾಗಿದೆ") ಗುರುತಿಸಿ.',
          'आगे बढ़ें पर क्लिक करने से पहले कृपया भुगतान पुष्टि बॉक्स ("मैं पुष्टि करता/करती हूं कि प्राप्तकर्ता UPI ID और राशि सही हैं") पर टिक करें।'
        )
      );
      return;
    }
    if (!deviceInfo.isMobile) {
      const nextTr =
        analysis.transactionRef || transactionRef.trim() || generateDirectUpiTransactionRef();
      setQrTransactionRef(nextTr);
      setQrRefreshNonce((n) => n + 1);
      setQrGeneratedAtMs(Date.now());
      setQrStatusCheckResult(null);
    }

    setProceedToPayUnlocked(true);
    setPaymentRecordNotice(null);

    if (activePaymentRecord?.id) {
      void updatePaymentRecordStatus(activePaymentRecord.id, {
        paymentMethod: deviceInfo.isMobile ? 'Mobile UPI Intent' : 'UPI QR',
        paymentStatus: deviceInfo.isMobile ? 'Awaiting Payment' : 'Pending Verification',
        statusMessage: deviceInfo.isMobile
          ? Lk(
              'Ready to launch UPI app or Cashfree Secure Web Checkout.',
              'UPI ಆ್ಯಪ್ ಅಥವಾ Cashfree ಸುರಕ್ಷಿತ ವೆಬ್ ಚೆಕ್‌ಔಟ್ ತೆರೆಯಲು ಸಿದ್ಧ.',
              'UPI ऐप या Cashfree सिक्योर वेब चेकआउट खोलने के लिए तैयार।'
            )
          : Lk(
              'Dynamic UPI QR generated on desktop. Status: Pending / Unverified until backend receives gateway confirmation.',
              'ಡೆಸ್ಕ್‌ಟಾಪ್‌ನಲ್ಲಿ ಡೈನಾಮಿಕ್ UPI QR ರಚಿಸಲಾಗಿದೆ. ಗೇಟ್‌ವೇ ದೃಢೀಕರಣ ಬರುವವರೆಗೆ ಸ್ಥಿತಿ ಬಾಕಿ / ಪರಿಶೀಲಿಸಿಲ್ಲ ಎಂದಿರುತ್ತದೆ.',
              'डेस्कटॉप पर डायनेमिक UPI QR बनाया गया। बैकएंड को गेटवे पुष्टि मिलने तक स्थिति लंबित / असत्यापित रहेगी।'
            ),
      })
        .then((saved) => {
          setActivePaymentRecord(saved);
          void refreshPaymentRecords();
        })
        .catch(() => undefined);
    }
  };

  const handleRefreshDesktopQr = () => {
    if (!analysis || analysis.paymentBlocked || analysis.verdict === 'High Risk') return;
    const regeneratedRef =
      transactionRef.trim() || analysis.transactionRef
        ? `${(transactionRef.trim() || analysis.transactionRef || 'FSUPI').replace(/[^a-zA-Z0-9._-]/g, '').slice(0, 24)}R${Date.now().toString(36).slice(-4).toUpperCase()}`
        : generateDirectUpiTransactionRef();
    setQrTransactionRef(regeneratedRef);
    setQrRefreshNonce((n) => n + 1);
    setQrGeneratedAtMs(Date.now());
    setQrStatusCheckResult(null);
    setPaymentRecordNotice(
      L(
        `Regenerated dynamic UPI QR code (Ref: ${regeneratedRef}). Payment status remains Pending / Unverified.`,
        `ಡೈನಾಮಿಕ್ UPI QR ಕೋಡ್ ಮರು-ರಚಿಸಲಾಗಿದೆ (ಉಲ್ಲೇಖ: ${regeneratedRef}). ಪಾವತಿ ಸ್ಥಿತಿ ಬಾಕಿ / ಪರಿಶೀಲಿಸಿಲ್ಲ ಎಂದೇ ಇರುತ್ತದೆ.`,
        `डायनेमिक UPI QR कोड फिर से बनाया गया (रेफ: ${regeneratedRef})। भुगतान स्थिति लंबित / असत्यापित ही रहती है।`
      )
    );
    if (activePaymentRecord?.id) {
      void updatePaymentRecordStatus(activePaymentRecord.id, {
        paymentMethod: 'UPI QR',
        paymentStatus: 'Pending Verification',
        statusMessage: Lk(
          `Dynamic UPI QR refreshed (Ref: ${regeneratedRef}). Status: Pending / Unverified until gateway confirmation.`,
          `ಡೈನಾಮಿಕ್ UPI QR ರಿಫ್ರೆಶ್ ಮಾಡಲಾಗಿದೆ (ಉಲ್ಲೇಖ: ${regeneratedRef}). ಗೇಟ್‌ವೇ ದೃಢೀಕರಣದವರೆಗೆ ಸ್ಥಿತಿ ಬಾಕಿ / ಪರಿಶೀಲಿಸಿಲ್ಲ.`,
          `डायनेमिक UPI QR रिफ्रेश किया गया (रेफ: ${regeneratedRef})। गेटवे पुष्टि तक स्थिति लंबित / असत्यापित।`
        ),
      })
        .then((saved) => {
          setActivePaymentRecord(saved);
          void refreshPaymentRecords();
        })
        .catch(() => undefined);
    }
  };

  const handleCheckQrPaymentStatus = async () => {
    if (!analysis) return;
    setIsCheckingQrStatus(true);
    setExecutionError(null);
    const checkedAtMs = Date.now();

    try {
      const cashfreeOrderId =
        activePaymentRecord?.providerOrderId ||
        (latestExecutionResult?.providerMode === 'Cashfree Test Gateway'
          ? latestExecutionResult.cashfreeOrderId
          : undefined);

      if (cashfreeOrderId) {
        const verifiedRecord = await verifyCashfreeOrderOnBackend(cashfreeOrderId, {
          upiId: analysis.effectiveVpa || analysis.upiId,
          recipientName: analysis.recipientName,
          amount: analysis.amount,
          transactionNote: analysis.transactionNote,
          riskScore: analysis.riskScore,
          verdict: analysis.verdict,
        });
        const isConfirmedSuccess =
          Boolean(verifiedRecord?.backendVerified && verifiedRecord?.status === 'Successful');
        setQrStatusCheckResult({
          verified: isConfirmedSuccess,
          statusCode: isConfirmedSuccess
            ? 'verified_success'
            : verifiedRecord?.status === 'Failed'
              ? 'failed'
              : verifiedRecord?.status === 'Cancelled'
                ? 'cancelled'
                : 'pending_unverified',
          messageType: verifiedRecord?.providerMessage
            ? 'server'
            : isConfirmedSuccess
              ? 'verified_default'
              : 'pending_default',
          message: verifiedRecord?.providerMessage,
          checkedAtMs,
        });
        return;
      }

      let serverRecord: PaymentRecord | null = null;
      if (activePaymentRecord?.id) {
        serverRecord = await fetchPaymentRecordById(activePaymentRecord.id);
        setActivePaymentRecord(serverRecord);
        void refreshPaymentRecords();
      } else {
        await refreshPaymentRecords();
      }

      if (handoffSession?.handoffId) {
        const latestHandoff = await getMobileHandoffSession(handoffSession.handoffId).catch(
          () => null
        );
        if (latestHandoff) {
          setHandoffSession((prev) =>
            prev ? { ...latestHandoff, handoffUrl: prev.handoffUrl } : latestHandoff
          );
        }
      }

      const isVerifiedSuccess = Boolean(
        serverRecord?.serverVerified && serverRecord?.paymentStatus === 'Successful'
      );

      if (isVerifiedSuccess && serverRecord) {
        setQrStatusCheckResult({
          verified: true,
          statusCode: 'verified_success',
          messageType: serverRecord.statusMessage ? 'server' : 'verified_default',
          message: serverRecord.statusMessage,
          checkedAtMs,
        });
      } else if (
        serverRecord?.paymentStatus === 'Failed' ||
        serverRecord?.paymentStatus === 'Cancelled'
      ) {
        setQrStatusCheckResult({
          verified: false,
          statusCode: serverRecord.paymentStatus === 'Failed' ? 'failed' : 'cancelled',
          messageType: serverRecord.statusMessage ? 'server' : 'marked_status',
          message: serverRecord.statusMessage,
          recordId: serverRecord.id,
          checkedAtMs,
        });
      } else {
        setQrStatusCheckResult({
          verified: false,
          statusCode: 'pending_unverified',
          messageType: 'pending_default',
          checkedAtMs,
        });
      }
    } catch (err: any) {
      setQrStatusCheckResult({
        verified: false,
        statusCode: 'pending_unverified',
        messageType: err?.message ? 'server' : 'error_default',
        message: err?.message,
        checkedAtMs,
      });
    } finally {
      setIsCheckingQrStatus(false);
    }
  };

  const handleConfirmDirectIntentOutcome = async (
    outcome: 'Pending Verification' | 'Failed' | 'Cancelled'
  ) => {
    const ctx = activeDirectIntentContext;
    const ledgerId = ctx?.ledgerTxId || latestExecutionResult?.id;
    const cleanUtr = mobileReturnUtrInput.trim();

    if (cleanUtr && !/^[A-Za-z0-9_-]{6,35}$/.test(cleanUtr)) {
      setDirectIntentReturnError(
        L(
          'UTR / Reference ID must be 6–35 alphanumeric characters (or leave blank if cancelled/failed).',
          'UTR / ಉಲ್ಲೇಖ ID 6–35 ಅಕ್ಷರಾಂಕಗಳನ್ನು ಹೊಂದಿರಬೇಕು (ರದ್ದು/ವಿಫಲವಾದಲ್ಲಿ ಖಾಲಿ ಬಿಡಿ).',
          'UTR / संदर्भ ID 6–35 अक्षरांकीय होना चाहिए (रद्द/विफल होने पर खाली छोड़ें)।'
        )
      );
      return;
    }

    setDirectIntentReturnError(null);
    setDirectIntentStatusUpdating(true);

    const mappedLedgerStatus: SecurePayTransactionStatus = outcome;
    const appName = localizeAppLabel(ctx?.selectedAppLabel || selectedMobileAppLabel);
    const statusDetail =
      outcome === 'Pending Verification'
        ? Lk(
            `User reported payment initiated/completed in ${appName}${cleanUtr ? ` (UTR: ${cleanUtr})` : ''}. Marked Pending Verification — external UPI app intents cannot be bank-verified by website callback.`,
            `ಬಳಕೆದಾರರು ${appName} ನಲ್ಲಿ ಪಾವತಿ ಮಾಡಲಾಗಿದೆ ಎಂದು ವರದಿ ಮಾಡಿದ್ದಾರೆ${cleanUtr ? ` (UTR: ${cleanUtr})` : ''}. ಪರಿಶೀಲನೆ ಬಾಕಿ ಎಂದು ಗುರುತಿಸಲಾಗಿದೆ — ಬಾಹ್ಯ UPI ಆ್ಯಪ್ ಇಂಟೆಂಟ್‌ಗಳನ್ನು ವೆಬ್‌ಸೈಟ್ ಸ್ವಯಂಚಾಲಿತವಾಗಿ ದೃಢೀಕರಿಸಲಾಗದು.`,
            `उपयोगकर्ता ने ${appName} में भुगतान पूरा होने की सूचना दी${cleanUtr ? ` (UTR: ${cleanUtr})` : ''}। सत्यापन लंबित के रूप में चिह्नित — बाहरी UPI ऐप इंटेंट को वेबसाइट कॉलबैक द्वारा बैंक-सत्यापित नहीं किया जा सकता।`
          )
        : outcome === 'Failed'
          ? Lk(
              `User reported payment failed inside ${appName}.`,
              `${appName} ಒಳಗೆ ಪಾವತಿ ವಿಫಲವಾಗಿದೆ ಎಂದು ಬಳಕೆದಾರರು ವರದಿ ಮಾಡಿದ್ದಾರೆ.`,
              `उपयोगकर्ता ने ${appName} के अंदर भुगतान विफल होने की सूचना दी।`
            )
          : Lk(
              `User cancelled payment inside ${appName}.`,
              `${appName} ಒಳಗೆ ಬಳಕೆದಾರರು ಪಾವತಿಯನ್ನು ರದ್ದುಗೊಳಿಸಿದ್ದಾರೆ.`,
              `उपयोगकर्ता ने ${appName} के अंदर भुगतान रद्द कर दिया।`
            );

    try {
      if (ledgerId) {
        const updatedList = updateSecurePayTransactionStatus(
          ledgerId,
          mappedLedgerStatus,
          cleanUtr || undefined,
          statusDetail
        );
        setTransactions(updatedList);
        const updatedRecord = updatedList.find((t) => t.id === ledgerId) || null;
        if (updatedRecord) {
          setLatestExecutionResult(updatedRecord);
        }
      }

      if (activePaymentRecord?.id) {
        await updatePaymentRecordStatus(activePaymentRecord.id, {
          paymentMethod: 'Mobile UPI Intent',
          paymentStatus: outcome,
          ...(cleanUtr ? { utrRef: cleanUtr } : {}),
          statusMessage: statusDetail,
        })
          .then((saved) => {
            setActivePaymentRecord(saved);
            void refreshPaymentRecords();
          })
          .catch(() => undefined);
      }

      if (ctx?.intentId) {
        await updateDirectUpiIntentSession(ctx.intentId, {
          status:
            outcome === 'Pending Verification'
              ? 'user_confirmed_paid'
              : outcome === 'Failed'
                ? 'failed'
                : 'cancelled',
          selectedApp: ctx.selectedAppLabel,
          ...(cleanUtr ? { utrRef: cleanUtr } : {}),
          statusMessage: statusDetail,
        }).catch(() => undefined);
      }

      clearActiveDirectUpiIntentContext();
      setActiveDirectIntentContext(null);
      setMobileReturnUtrInput('');
      setExternalUpiState('idle');
      setExternalUpiMessage(statusDetail);
    } finally {
      setDirectIntentStatusUpdating(false);
    }
  };

  const handleMobileUpiAppClick = (
    app: SupportedUpiAppLink,
    e: React.MouseEvent<HTMLAnchorElement>
  ) => {
    if (!analysis || analysis.paymentBlocked || analysis.verdict === 'High Risk') {
      e.preventDefault();
      return;
    }
    setExecutionError(null);
    setDirectIntentReturnError(null);

    if (
      analysis.verdict === 'Suspicious' &&
      (!suspiciousReviewChecked1 || !suspiciousReviewChecked2)
    ) {
      e.preventDefault();
      setExecutionError(
        L(
          'Please complete both Suspicious Recipient Review checkboxes before launching a UPI app.',
          'UPI ಆ್ಯಪ್ ತೆರೆಯುವ ಮೊದಲು ದಯವಿಟ್ಟು ಎರಡೂ ಅನುಮಾನಾಸ್ಪದ ಸ್ವೀಕರಿಸುವವರ ಪರಿಶೀಲನೆ ಬಾಕ್ಸ್‌ಗಳನ್ನು ಗುರುತಿಸಿ.',
          'UPI ऐप लॉन्च करने से पहले कृपया दोनों संदिग्ध प्राप्तकर्ता समीक्षा चेकबॉक्स पूरे करें।'
        )
      );
      return;
    }
    if (!confirmExecutionChecked) {
      e.preventDefault();
      setExecutionError(
        L(
          'Please check the payment confirmation box ("I confirm the recipient UPI ID and amount are accurate") first.',
          'ದಯವಿಟ್ಟು ಮೊದಲು ಪಾವತಿ ದೃಢೀಕರಣ ಬಾಕ್ಸ್ ("ಸ್ವೀಕರಿಸುವವರ UPI ID ಮತ್ತು ಮೊತ್ತ ಸರಿಯಾಗಿದೆ") ಗುರುತಿಸಿ.',
          'कृपया पहले भुगतान पुष्टि बॉक्स ("मैं पुष्टि करता/करती हूं कि प्राप्तकर्ता UPI ID और राशि सही हैं") पर टिक करें।'
        )
      );
      return;
    }
    if (!upiUriResult || !upiUriResult.ok) {
      e.preventDefault();
      setExternalUpiState('error');
      setExternalUpiMessage(
        upiUriResult?.error ||
          L(
            'Could not construct a valid UPI payment URI for this recipient.',
            'ಈ ಸ್ವೀಕರಿಸುವವರಿಗೆ ಮಾನ್ಯವಾದ UPI ಪಾವತಿ URI ರಚಿಸಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ.',
            'इस प्राप्तकर्ता के लिए मान्य UPI भुगतान URI नहीं बन सका।'
          )
      );
      return;
    }
    if (!deviceInfo.isMobile) {
      e.preventDefault();
      setExternalUpiState('error');
      setExternalUpiMessage(
        deviceInfo.unsupportedReason ||
          L(
            'Desktop browsers cannot directly launch mobile UPI apps. Use the Separate Mobile Handoff option.',
            'ಡೆಸ್ಕ್‌ಟಾಪ್ ಬ್ರೌಸರ್‌ಗಳು ಮೊಬೈಲ್ UPI ಆ್ಯಪ್‌ಗಳನ್ನು ನೇರವಾಗಿ ತೆರೆಯಲಾರವು. ಪ್ರತ್ಯೇಕ ಮೊಬೈಲ್ ಹ್ಯಾಂಡ್‌ಆಫ್ ಆಯ್ಕೆ ಬಳಸಿ.',
            'डेस्कटॉप ब्राउज़र सीधे मोबाइल UPI ऐप नहीं खोल सकते। अलग मोबाइल हैंडऑफ़ विकल्प का उपयोग करें।'
          )
      );
      return;
    }

    // Unlock the post-launch verification & app-switcher panel immediately
    setProceedToPayUnlocked(true);
    setSelectedAndroidAppId(app.id);
    setSelectedMobileAppLabel(app.label);
    upiIntentCleanupRef.current?.();
    setExternalUpiState('launching');
    setExternalUpiMessage(
      Lk(
        `Launching ${app.label} with ${upiUriResult.upiId} and ₹${upiUriResult.formattedAmount} prefilled... Enter your UPI PIN only inside ${app.label}.`,
        `${upiUriResult.upiId} ಮತ್ತು ₹${upiUriResult.formattedAmount} ಪೂರ್ವ-ಭರ್ತಿಯೊಂದಿಗೆ ${app.label} ತೆರೆಯುತ್ತಿದೆ... ನಿಮ್ಮ UPI PIN ಅನ್ನು ${app.label} ಒಳಗೆ ಮಾತ್ರ ನಮೂದಿಸಿ.`,
        `${upiUriResult.upiId} और ₹${upiUriResult.formattedAmount} के साथ ${app.label} खुल रहा है... अपना UPI PIN केवल ${app.label} के अंदर ही दर्ज करें।`
      )
    );

    const activeTr = upiUriResult.transactionRef || fallbackDirectTr || generateDirectUpiTransactionRef();
    const updatedList = saveSecurePayTransaction({
      utrOrTxnId: activeTr,
      upiId: upiUriResult.upiId,
      recipientName: upiUriResult.payeeName,
      amount: analysis.amount,
      currency: 'INR',
      transactionNote: analysis.transactionNote,
      transactionRef: activeTr,
      status: 'Awaiting Payment',
      providerMode: 'UPI App Intent (External)',
      riskScore: analysis.riskScore,
      verdict: analysis.verdict,
      providerMessage: Lk(
        `Direct UPI intent launched via ${app.label} (UNCONFIRMED). Launching the app does not confirm settlement — verify inside ${app.label} when returning.`,
        `${app.label} ಮೂಲಕ ನೇರ UPI ಇಂಟೆಂಟ್ ಪ್ರಾರಂಭಿಸಲಾಗಿದೆ (ದೃಢೀಕರಿಸಿಲ್ಲ). ಆ್ಯಪ್ ತೆರೆಯುವುದರಿಂದ ಪಾವತಿ ಪೂರ್ಣಗೊಳ್ಳುವುದಿಲ್ಲ — ಮರಳಿದಾಗ ${app.label} ನಲ್ಲಿ ಪರಿಶೀಲಿಸಿ.`,
        `${app.label} के माध्यम से डायरेक्ट UPI इंटेंट खोला गया (अपुष्ट)। ऐप खोलने से भुगतान की पुष्टि नहीं होती — वापस आने पर ${app.label} के अंदर सत्यापित करें।`
      ),
      isDemo: false,
      backendVerified: false,
    });
    const createdLedgerRecord = updatedList[0];
    setTransactions(updatedList);
    setLatestExecutionResult(createdLedgerRecord);

    if (activePaymentRecord?.id) {
      void updatePaymentRecordStatus(activePaymentRecord.id, {
        paymentMethod: 'Mobile UPI Intent',
        paymentStatus: 'Awaiting Payment',
        statusMessage: Lk(
          `Launched ${app.label} intent (Ref: ${activeTr}). Awaiting payment confirmation.`,
          `${app.label} ಇಂಟೆಂಟ್ ತೆರೆಯಲಾಗಿದೆ (ಉಲ್ಲೇಖ: ${activeTr}). ಪಾವತಿ ದೃಢೀಕರಣಕ್ಕಾಗಿ ಕಾಯುತ್ತಿದೆ.`,
          `${app.label} इंटेंट लॉन्च किया गया (रेफ: ${activeTr})। भुगतान पुष्टि की प्रतीक्षा है।`
        ),
      })
        .then((saved) => {
          setActivePaymentRecord(saved);
          void refreshPaymentRecords();
        })
        .catch(() => undefined);
    }

    const baseCtx: ActiveDirectUpiIntentContext = {
      ledgerTxId: createdLedgerRecord.id,
      upiId: upiUriResult.upiId,
      recipientName: upiUriResult.payeeName,
      amount: analysis.amount,
      transactionNote: analysis.transactionNote,
      transactionRef: activeTr,
      selectedAppId: app.id,
      selectedAppLabel: app.label,
      launchedAt: new Date().toISOString(),
    };
    saveActiveDirectUpiIntentContext(baseCtx);
    setActiveDirectIntentContext(baseCtx);

    // Record Direct UPI Intent session on server in background (never blocks synchronous <a href> intent launch)
    const dbMatch = matchReportedUpiDatabase(analysis.effectiveVpa || analysis.upiId);
    void createDirectUpiIntentSession({
      upiId: analysis.upiId,
      preferredPspHandle: analysis.inputType === 'mobile' ? preferredPspHandle : undefined,
      recipientName: analysis.recipientName,
      amount: analysis.amount,
      transactionNote: analysis.transactionNote,
      transactionRef: activeTr,
      selectedApp: app.label,
      verdict: analysis.verdict,
      riskScore: analysis.riskScore,
      confirmedByUser: true,
      suspiciousReviewConfirmed:
        analysis.verdict === 'Suspicious'
          ? suspiciousReviewChecked1 && suspiciousReviewChecked2
          : true,
      localDatabaseMatch: dbMatch
        ? {
            matched: true,
            reportCount: dbMatch.reportCount,
            reportedReason: dbMatch.reportedReason,
            lastReported: dbMatch.lastReported,
          }
        : { matched: false },
    })
      .then((serverIntent) => {
        const enriched: ActiveDirectUpiIntentContext = {
          ...baseCtx,
          intentId: serverIntent.intentId,
        };
        saveActiveDirectUpiIntentContext(enriched);
        setActiveDirectIntentContext((prev) =>
          prev && prev.ledgerTxId === baseCtx.ledgerTxId ? enriched : prev
        );
      })
      .catch(() => undefined);

    let leftToExternalApp = false;
    let returnedFromApp = false;

    const cleanup = () => {
      window.clearTimeout(fallbackTimer);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('pagehide', onPageLeave);
      window.removeEventListener('blur', onPageLeave);
      window.removeEventListener('focus', onReturnCheck);
      window.removeEventListener('pageshow', onReturnCheck);
      upiIntentCleanupRef.current = null;
    };

    const markLeftForApp = () => {
      if (leftToExternalApp) return;
      leftToExternalApp = true;
      window.clearTimeout(fallbackTimer);
      setExternalUpiState('in_external_app');
      setExternalUpiMessage(
        Lk(
          `Switched to ${app.label}. Authorize payment with your UPI PIN inside ${app.label}, then return to FinShield to verify/confirm status.`,
          `${app.label} ಗೆ ಬದಲಾಯಿಸಲಾಗಿದೆ. ${app.label} ಒಳಗೆ ನಿಮ್ಮ UPI PIN ನೊಂದಿಗೆ ಪಾವತಿ ದೃಢೀಕರಿಸಿ, ನಂತರ ಸ್ಥಿತಿಯನ್ನು ಪರಿಶೀಲಿಸಲು FinShield ಗೆ ಮರಳಿ.`,
          `${app.label} पर स्विच हो गया। ${app.label} के अंदर अपने UPI PIN से भुगतान अधिकृत करें, फिर स्थिति सत्यापित करने के लिए FinShield पर लौटें।`
        )
      );
      const latestCtx = getActiveDirectUpiIntentContext();
      if (latestCtx?.intentId) {
        void updateDirectUpiIntentSession(latestCtx.intentId, {
          status: 'app_launched',
          selectedApp: app.label,
          statusMessage: Lk(
            `Customer switched to ${app.label}.`,
            `ಬಳಕೆದಾರರು ${app.label} ಗೆ ಬದಲಾಯಿಸಿದ್ದಾರೆ.`,
            `ग्राहक ${app.label} पर स्विच हुए।`
          ),
        }).catch(() => undefined);
      }
    };

    const markReturnedFromApp = () => {
      if (!leftToExternalApp || returnedFromApp) return;
      returnedFromApp = true;
      cleanup();
      setExternalUpiState('returned_unconfirmed');
      setExternalUpiMessage(
        Lk(
          `Returned from ${app.label}. Opening a UPI app does NOT confirm payment — verify your UPI app receipt and confirm status or enter your 12-digit UTR below.`,
          `${app.label} ನಿಂದ ಹಿಂತಿರುಗಿದ್ದೀರಿ. UPI ಆ್ಯಪ್ ತೆರೆಯುವುದರಿಂದ ಪಾವತಿ ದೃಢವಾಗುವುದಿಲ್ಲ — ನಿಮ್ಮ UPI ರಸೀದಿ ಪರಿಶೀಲಿಸಿ ಸ್ಥಿತಿಯನ್ನು ದೃಢೀಕರಿಸಿ ಅಥವಾ ಕೆಳಗೆ 12-ಅಂಕಿಯ UTR ನಮೂದಿಸಿ.`,
          `${app.label} से वापस लौट आए हैं। UPI ऐप खोलने से भुगतान की पुष्टि नहीं होती — अपनी UPI ऐप रसीद जांचें और नीचे स्थिति की पुष्टि करें या 12-अंकों का UTR दर्ज करें।`
        )
      );
      const latestCtx = getActiveDirectUpiIntentContext();
      if (latestCtx?.intentId) {
        void updateDirectUpiIntentSession(latestCtx.intentId, {
          status: 'returned_unconfirmed',
          selectedApp: app.label,
          statusMessage: Lk(
            `Returned from ${app.label}; payment settlement unconfirmed until verified/confirmed.`,
            `${app.label} ನಿಂದ ಮರಳಲಾಗಿದೆ; ದೃಢೀಕರಿಸುವವರೆಗೆ ಪಾವತಿ ಅಪೂರ್ಣವಾಗಿದೆ.`,
            `${app.label} से लौटे; सत्यापन/पुष्टि होने तक भुगतान अपुष्ट है।`
          ),
        }).catch(() => undefined);
      }
    };

    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        markLeftForApp();
      } else if (document.visibilityState === 'visible') {
        markReturnedFromApp();
      }
    };

    const onPageLeave = () => {
      markLeftForApp();
    };

    const onReturnCheck = () => {
      markReturnedFromApp();
    };

    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('pagehide', onPageLeave);
    window.addEventListener('blur', onPageLeave);
    window.addEventListener('focus', onReturnCheck);
    window.addEventListener('pageshow', onReturnCheck);

    const fallbackTimer = window.setTimeout(() => {
      if (leftToExternalApp) return;
      cleanup();
      setExternalUpiState('app_not_installed');
      setShowQrFallbackOnMobile(true);
      setExternalUpiMessage(
        Lk(
          `${app.label} did not open automatically (${deviceInfo.isInIframe ? 'embedded preview frames often restrict upi:// links — tap "Open Outside Frame" below' : 'app not installed or browser blocked custom intent'}). Try "All Installed UPI Apps", Cashfree Hosted Checkout, or copy the UPI details below.`,
          `${app.label} ಸ್ವಯಂಚಾಲಿತವಾಗಿ ತೆರೆಯಲಿಲ್ಲ (${deviceInfo.isInIframe ? 'ಎಂಬೆಡೆಡ್ ಫ್ರೇಮ್‌ಗಳು upi:// ಲಿಂಕ್‌ಗಳನ್ನು ನಿರ್ಬಂಧಿಸಬಹುದು — ಕೆಳಗಿನ "ಫ್ರೇಮ್ ಹೊರಗೆ ತೆರೆಯಿರಿ" ಟ್ಯಾಪ್ ಮಾಡಿ' : 'ಆ್ಯಪ್ ಸ್ಥಾಪಿಸಲಾಗಿಲ್ಲ ಅಥವಾ ಬ್ರೌಸರ್ ಇಂಟೆಂಟ್ ನಿರ್ಬಂಧಿಸಿದೆ'}). "ಸ್ಥಾಪಿಸಿದ ಎಲ್ಲಾ UPI ಆ್ಯಪ್‌ಗಳು", Cashfree ಚೆಕ್‌ಔಟ್ ಪ್ರಯತ್ನಿಸಿ ಅಥವಾ ಕೆಳಗಿನ UPI ವಿವರ ನಕಲಿಸಿ.`,
          `${app.label} अपने आप नहीं खुला (${deviceInfo.isInIframe ? 'एम्बेडेड फ़्रेम अक्सर upi:// लिंक को रोकते हैं — नीचे "फ़्रेम के बाहर खोलें" दबाएं' : 'ऐप इंस्टॉल नहीं है या ब्राउज़र ने कस्टम इंटेंट रोका है'})। "सभी इंस्टॉल किए गए UPI ऐप", Cashfree चेकआउट आज़माएँ या नीचे UPI विवरण कॉपी करें।`
        )
      );
    }, 2400);

    upiIntentCleanupRef.current = cleanup;
  };

  const handleIncomingHandoffLaunch = (appLabel: string) => {
    if (!incomingHandoffSession) return;
    incomingIntentCleanupRef.current?.();
    setIncomingLaunchedApp(appLabel);
    setIncomingLaunchState('launching');

    let leftPage = false;
    let returned = false;

    const cleanup = () => {
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVis);
      window.removeEventListener('pagehide', onLeave);
      window.removeEventListener('blur', onLeave);
      window.removeEventListener('focus', onReturn);
      window.removeEventListener('pageshow', onReturn);
      incomingIntentCleanupRef.current = null;
    };

    const onLeave = () => {
      if (leftPage) return;
      leftPage = true;
      window.clearTimeout(timer);
      setIncomingLaunchState('in_app');
      void updateMobileHandoffSession(
        incomingHandoffSession.handoffId,
        {
          status: 'app_launched',
          selectedApp: appLabel,
          statusMessage: Lk(
            `Pending — User tapped ${localizeAppLabel(appLabel)} on phone. Authorize with UPI PIN only inside ${localizeAppLabel(appLabel)}, then verify outcome on return.`,
            `ಬಾಕಿ — ಬಳಕೆದಾರರು ಫೋನ್‌ನಲ್ಲಿ ${localizeAppLabel(appLabel)} ಟ್ಯಾಪ್ ಮಾಡಿದ್ದಾರೆ. ${localizeAppLabel(appLabel)} ಒಳಗೆ ಮಾತ್ರ UPI PIN ನಮೂದಿಸಿ, ನಂತರ ಹಿಂತಿರುಗಿ ಫಲಿತಾಂಶ ದೃಢೀಕರಿಸಿ.`,
            `लंबित — उपयोगकर्ता ने फ़ोन पर ${localizeAppLabel(appLabel)} टैप किया। केवल ${localizeAppLabel(appLabel)} के अंदर UPI PIN दर्ज करें, फिर लौटकर परिणाम सत्यापित करें।`
          ),
        },
        incomingClaimProof
      )
        .then((u) => setIncomingHandoffSession(u))
        .catch(() => undefined);
    };

    const onReturn = () => {
      if (!leftPage || returned) return;
      returned = true;
      cleanup();
      setIncomingLaunchState('returned');
    };

    const onVis = () => {
      if (document.visibilityState === 'hidden') {
        onLeave();
      } else if (document.visibilityState === 'visible') {
        onReturn();
      }
    };

    document.addEventListener('visibilitychange', onVis);
    window.addEventListener('pagehide', onLeave);
    window.addEventListener('blur', onLeave);
    window.addEventListener('focus', onReturn);
    window.addEventListener('pageshow', onReturn);

    const timer = window.setTimeout(() => {
      if (leftPage) return;
      cleanup();
      setIncomingLaunchState('no_app');
    }, 2200);

    incomingIntentCleanupRef.current = cleanup;
  };

  const handleIncomingHandoffStatusUpdate = async (status: MobileHandoffStatus) => {
    if (!incomingHandoffSession) return;
    setIncomingStatusUpdating(true);
    setIncomingStatusMessage(null);
    setIncomingHandoffError(null);
    try {
      const utr = incomingUtrInput.trim() || undefined;
      const appName = localizeAppLabel(incomingLaunchedApp);
      const updated = await updateMobileHandoffSession(
        incomingHandoffSession.handoffId,
        {
          status,
          selectedApp: incomingLaunchedApp,
          ...(utr ? { utrRef: utr } : {}),
          statusMessage:
            status === 'completed_unverified'
              ? Lk(
                  `Pending verification — Customer reported paid via ${appName}${utr ? ` (UTR: ${utr})` : ''}. Verify settlement in your UPI app.`,
                  `ಪರಿಶೀಲನೆ ಬಾಕಿ — ಬಳಕೆದಾರರು ${appName} ಮೂಲಕ ಪಾವತಿಸಲಾಗಿದೆ ಎಂದು ವರದಿ ಮಾಡಿದ್ದಾರೆ${utr ? ` (UTR: ${utr})` : ''}. ನಿಮ್ಮ UPI ಆ್ಯಪ್‌ನಲ್ಲಿ ಪರಿಶೀಲಿಸಿ.`,
                  `सत्यापन लंबित — ग्राहक ने ${appName} से भुगतान की सूचना दी${utr ? ` (UTR: ${utr})` : ''}। अपने UPI ऐप में पुष्टि जांचें।`
                )
              : status === 'failed'
                ? Lk(
                    `Customer reported payment failed or declined in ${appName}.`,
                    `${appName} ನಲ್ಲಿ ಪಾವತಿ ವಿಫಲವಾಗಿದೆ ಅಥವಾ ತಿರಸ್ಕರಿಸಲ್ಪಟ್ಟಿದೆ ಎಂದು ಬಳಕೆದಾರರು ವರದಿ ಮಾಡಿದ್ದಾರೆ.`,
                    `ग्राहक ने सूचना दी कि ${appName} में भुगतान विफल या अस्वीकृत हो गया।`
                  )
                : Lk(
                    `Customer cancelled payment in ${appName}.`,
                    `ಬಳಕೆದಾರರು ${appName} ನಲ್ಲಿ ಪಾವತಿಯನ್ನು ರದ್ದುಗೊಳಿಸಿದ್ದಾರೆ.`,
                    `ग्राहक ने ${appName} में भुगतान रद्द कर दिया।`
                  ),
        },
        incomingClaimProof
      );
      setIncomingHandoffSession(updated);
      setIncomingStatusMessage(
        status === 'completed_unverified'
          ? Lk(
              'Updated as Pending Verification back to your laptop session. Confirm final credit/debit inside your UPI app.',
              'ನಿಮ್ಮ ಲ್ಯಾಪ್‌ಟಾಪ್ ಸೆಷನ್‌ಗೆ ಪರಿಶೀಲನೆ ಬಾಕಿ ಎಂದು ನವೀಕರಿಸಲಾಗಿದೆ. ನಿಮ್ಮ UPI ಆ್ಯಪ್‌ನಲ್ಲಿ ಅಂತಿಮ ಸ್ಥಿತಿಯನ್ನು ದೃಢೀಕರಿಸಿ.',
              'आपके लैपटॉप सत्र में सत्यापन लंबित के रूप में अपडेट किया गया। अपने UPI ऐप में अंतिम डेबिट की पुष्टि करें।'
            )
          : Lk(
              'Payment status synced back to your FinShield laptop session.',
              'ಪಾವತಿ ಸ್ಥಿತಿಯನ್ನು ನಿಮ್ಮ FinShield ಲ್ಯಾಪ್‌ಟಾಪ್ ಸೆಷನ್‌ಗೆ ಸಿಂಕ್ ಮಾಡಲಾಗಿದೆ.',
              'भुगतान स्थिति आपके FinShield लैपटॉप सत्र में सिंक हो गई है।'
            )
      );
    } catch (err: any) {
      setIncomingHandoffError(
        err?.message ||
          Lk(
            'Unable to sync status back to FinShield.',
            'ಸ್ಥಿತಿಯನ್ನು FinShield ಗೆ ಸಿಂಕ್ ಮಾಡಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ.',
            'स्थिति को FinShield से सिंक करने में असमर्थ।'
          )
      );
    } finally {
      setIncomingStatusUpdating(false);
    }
  };

  const handleUpdateExternalQrOutcome = async (
    outcome: 'Pending Verification' | 'Failed' | 'Cancelled'
  ) => {
    if (!analysis || !upiUriResult || !upiUriResult.ok) return;
    setExecutionError(null);
    setPaymentRecordNotice(null);

    if (
      analysis.verdict === 'Suspicious' &&
      (!suspiciousReviewChecked1 || !suspiciousReviewChecked2)
    ) {
      setExecutionError(
        L(
          'Please complete both recipient verification acknowledgments before updating QR payment status.',
          'QR ಪಾವತಿ ಸ್ಥಿತಿಯನ್ನು ನವೀಕರಿಸುವ ಮೊದಲು ದಯವಿಟ್ಟು ಎರಡೂ ಸ್ವೀಕರಿಸುವವರ ಪರಿಶೀಲನೆ ಸಮ್ಮತಿಗಳನ್ನು ಪೂರ್ಣಗೊಳಿಸಿ.',
          'QR भुगतान स्थिति अपडेट करने से पहले कृपया दोनों प्राप्तकर्ता सत्यापन स्वीकृतियाँ पूरी करें।'
        )
      );
      return;
    }
    if (!confirmExecutionChecked) {
      setExecutionError(
        L(
          'Please check the explicit payment confirmation box first.',
          'ದಯವಿಟ್ಟು ಮೊದಲು ಪಾವತಿ ದೃಢೀಕರಣ ಬಾಕ್ಸ್ ಗುರುತಿಸಿ.',
          'कृपया पहले स्पष्ट भुगतान पुष्टि बॉक्स पर टिक करें।'
        )
      );
      return;
    }

    const cleanUtr = externalQrUtrInput.trim();
    if (cleanUtr && !/^[A-Za-z0-9_-]{6,35}$/.test(cleanUtr)) {
      setExecutionError(
        L(
          'UTR / Reference ID must be 6–35 alphanumeric characters (or leave blank).',
          'UTR / ಉಲ್ಲೇಖ ID 6–35 ಅಕ್ಷರಾಂಕಗಳನ್ನು ಹೊಂದಿರಬೇಕು (ಅಥವಾ ಖಾಲಿ ಬಿಡಿ).',
          'UTR / संदर्भ ID 6–35 अक्षरांकीय होना चाहिए (या खाली छोड़ें)।'
        )
      );
      return;
    }

    const statusDetail =
      outcome === 'Pending Verification'
        ? Lk(
            `User scanned UPI QR and reported transfer${cleanUtr ? ` (UTR: ${cleanUtr})` : ''}. Marked Pending Verification — external UPI QR payments cannot be verified automatically without a gateway callback.`,
            `ಬಳಕೆದಾರರು UPI QR ಸ್ಕ್ಯಾನ್ ಮಾಡಿ ವರ್ಗಾವಣೆಯನ್ನು ವರದಿ ಮಾಡಿದ್ದಾರೆ${cleanUtr ? ` (UTR: ${cleanUtr})` : ''}. ಪರಿಶೀಲನೆ ಬಾಕಿ ಎಂದು ಗುರುತಿಸಲಾಗಿದೆ — ಗೇಟ್‌ವೇ ಕಾಲ್‌ಬ್ಯಾಕ್ ಇಲ್ಲದೆ ಬಾಹ್ಯ UPI QR ಪಾವತಿಗಳನ್ನು ಸ್ವಯಂಚಾಲಿತವಾಗಿ ದೃಢೀಕರಿಸಲಾಗದು.`,
            `उपयोगकर्ता ने UPI QR स्कैन किया और भुगतान की सूचना दी${cleanUtr ? ` (UTR: ${cleanUtr})` : ''}। सत्यापन लंबित के रूप में चिह्नित — गेटवे कॉलबैक के बिना बाहरी UPI QR भुगतान स्वतः सत्यापित नहीं हो सकते।`
          )
        : outcome === 'Failed'
          ? Lk(
              `User marked UPI QR payment as Failed${cleanUtr ? ` (Ref: ${cleanUtr})` : ''}.`,
              `ಬಳಕೆದಾರರು UPI QR ಪಾವತಿಯನ್ನು ವಿಫಲವಾಗಿದೆ ಎಂದು ಗುರುತಿಸಿದ್ದಾರೆ${cleanUtr ? ` (ಉಲ್ಲೇಖ: ${cleanUtr})` : ''}.`,
              `उपयोगकर्ता ने UPI QR भुगतान को विफल चिह्नित किया${cleanUtr ? ` (रेफ: ${cleanUtr})` : ''}।`
            )
          : Lk(
              'User cancelled UPI QR payment before completion.',
              'ಪೂರ್ಣಗೊಳ್ಳುವ ಮೊದಲು ಬಳಕೆದಾರರು UPI QR ಪಾವತಿಯನ್ನು ರದ್ದುಗೊಳಿಸಿದ್ದಾರೆ.',
              'पूर्ण होने से पहले उपयोगकर्ता ने UPI QR भुगतान रद्द कर दिया।'
            );

    setExternalQrUpdating(true);
    try {
      const dbMatch = matchReportedUpiDatabase(analysis.effectiveVpa || analysis.upiId);
      const saved = await createOrUpdatePaymentRecord({
        paymentRecordId: activePaymentRecord?.id,
        upiId: analysis.upiId,
        preferredPspHandle: analysis.inputType === 'mobile' ? preferredPspHandle : undefined,
        recipientName: analysis.recipientName,
        amount: analysis.amount,
        paymentNote: analysis.transactionNote,
        transactionRef: upiUriResult.transactionRef || transactionRef.trim() || undefined,
        paymentMethod: 'UPI QR',
        paymentStatus: outcome,
        riskScore: analysis.riskScore,
        riskClassification: analysis.verdict,
        ...(cleanUtr ? { utrRef: cleanUtr } : {}),
        statusMessage: statusDetail,
        localDatabaseMatch: dbMatch
          ? {
              matched: true,
              reportCount: dbMatch.reportCount,
              reportedReason: dbMatch.reportedReason,
              lastReported: dbMatch.lastReported,
            }
          : { matched: false },
      });
      setActivePaymentRecord(saved);
      await refreshPaymentRecords();
      setPaymentRecordNotice(
        outcome === 'Pending Verification'
          ? Lk(
              `Recorded under ${saved.id} as Pending Verification (External · Unverified). Verify final credit/debit in your UPI app.`,
              `${saved.id} ಅಡಿಯಲ್ಲಿ ಪರಿಶೀಲನೆ ಬಾಕಿ (ಬಾಹ್ಯ · ಪರಿಶೀಲಿಸಿಲ್ಲ) ಎಂದು ದಾಖಲಿಸಲಾಗಿದೆ. ನಿಮ್ಮ UPI ಆ್ಯಪ್‌ನಲ್ಲಿ ಅಂತಿಮ ಪಾವತಿಯನ್ನು ಪರಿಶೀಲಿಸಿ.`,
              `${saved.id} के अंतर्गत सत्यापन लंबित (बाहरी · असत्यापित) के रूप में दर्ज किया गया। अपने UPI ऐप में अंतिम भुगतान की पुष्टि जांचें।`
            )
          : Lk(
              `Updated payment ${saved.id} to ${localizeLifecycleStatus(outcome)}.`,
              `ಪಾವತಿ ${saved.id} ಅನ್ನು ${localizeLifecycleStatus(outcome)} ಗೆ ನವೀಕರಿಸಲಾಗಿದೆ.`,
              `भुगतान ${saved.id} को ${localizeLifecycleStatus(outcome)} पर अपडेट किया गया।`
            )
      );
    } catch (err: any) {
      setExecutionError(
        err?.message ||
          Lk(
            'Unable to save external UPI QR payment status.',
            'ಬಾಹ್ಯ UPI QR ಪಾವತಿ ಸ್ಥಿತಿಯನ್ನು ಉಳಿಸಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ.',
            'बाहरी UPI QR भुगतान स्थिति सहेजने में असमर्थ।'
          )
      );
    } finally {
      setExternalQrUpdating(false);
    }

    const pendingRef = cleanUtr || upiUriResult.transactionRef || `EXT-QR-${Date.now().toString().slice(-6)}`;
    const updatedList = saveSecurePayTransaction({
      utrOrTxnId: pendingRef,
      upiId: upiUriResult.upiId,
      recipientName: upiUriResult.payeeName,
      amount: analysis.amount,
      currency: 'INR',
      transactionNote: analysis.transactionNote,
      transactionRef: upiUriResult.transactionRef,
      status: outcome,
      providerMode: 'External UPI QR (Unverified)',
      riskScore: analysis.riskScore,
      verdict: analysis.verdict,
      providerMessage: statusDetail,
      isDemo: false,
      backendVerified: false,
    });
    setTransactions(updatedList);
    setLatestExecutionResult(updatedList[0]);
  };

  const verifyCashfreeOrderOnBackend = async (
    orderId: string,
    context?: {
      upiId?: string;
      recipientName?: string;
      amount?: number;
      transactionNote?: string;
      riskScore?: number;
      verdict?: SecurePayTransactionRecord['verdict'];
    },
    pollIfPending = false
  ) => {
    setVerifyingOrderId(orderId);
    setCashfreeError(null);
    try {
      const maxAttempts = pollIfPending ? 4 : 1;
      let verified = await verifyCashfreeOrder(orderId);

      for (
        let attempt = 1;
        attempt < maxAttempts &&
        (verified.status === 'Pending Verification' || verified.status === 'Awaiting Payment');
        attempt++
      ) {
        await new Promise((resolve) => setTimeout(resolve, 1200));
        verified = await verifyCashfreeOrder(orderId);
      }

      // Update application state ONLY after backend Cashfree verification responds
      const { list, record } = upsertCashfreeTransactionRecord({
        orderId: verified.orderId,
        cfOrderId: verified.cfOrderId,
        cfPaymentId: verified.cfPaymentId,
        upiId: verified.upiId || context?.upiId,
        recipientName: verified.recipientName || context?.recipientName,
        amount: verified.amount || context?.amount || 0,
        currency: verified.currency || 'INR',
        transactionNote: verified.transactionNote || context?.transactionNote,
        status: verified.status,
        paymentMethod: verified.paymentMethod,
        riskScore: context?.riskScore,
        verdict: context?.verdict,
        providerMessage: `${verified.paymentMessage}${verified.webhookVerified ? ` [${Lk('Webhook HMAC Verified', 'ವೆಬ್‌ಹುಕ್ HMAC ಪರಿಶೀಲಿತ', 'वेबहुक HMAC सत्यापित')}]` : ''}`,
        backendVerified: true,
        webhookVerified: verified.webhookVerified,
      });
      setTransactions(list);
      setLatestExecutionResult(record);
      await refreshPaymentRecords();
      if (verified.paymentRecordId) {
        setPaymentRecords((prev) => {
          const matched = prev.find((p) => p.id === verified.paymentRecordId || p.providerOrderId === verified.orderId);
          if (matched) setActivePaymentRecord(matched);
          return prev;
        });
      }
      return record;
    } catch (err: any) {
      const msg =
        err?.message ||
        Lk(
          'Failed to verify payment status directly with Cashfree backend.',
          'Cashfree ಬ್ಯಾಕ್‌ಎಂಡ್‌ನೊಂದಿಗೆ ನೇರವಾಗಿ ಪಾವತಿ ಸ್ಥಿತಿಯನ್ನು ಪರಿಶೀಲಿಸಲು ವಿಫಲವಾಗಿದೆ.',
          'Cashfree बैकएंड से सीधे भुगतान स्थिति सत्यापित करने में विफल।'
        );
      setCashfreeError(msg);
      return null;
    } finally {
      setVerifyingOrderId(null);
    }
  };

  const handlePayWithCashfree = async () => {
    if (!analysis || analysis.paymentBlocked || analysis.verdict === 'High Risk') return;
    setExecutionError(null);
    setCashfreeError(null);

    if (
      analysis.verdict === 'Suspicious' &&
      (!suspiciousReviewChecked1 || !suspiciousReviewChecked2)
    ) {
      setCashfreeError(
        L(
          'Please complete both Suspicious Recipient Review checkboxes above before opening Cashfree checkout.',
          'Cashfree ಚೆಕ್‌ಔಟ್ ತೆರೆಯುವ ಮೊದಲು ದಯವಿಟ್ಟು ಮೇಲಿನ ಎರಡೂ ಅನುಮಾನಾಸ್ಪದ ಸ್ವೀಕರಿಸುವವರ ಪರಿಶೀಲನೆ ಬಾಕ್ಸ್‌ಗಳನ್ನು ಪೂರ್ಣಗೊಳಿಸಿ.',
          'Cashfree चेकआउट खोलने से पहले कृपया ऊपर दिए दोनों संदिग्ध प्राप्तकर्ता समीक्षा चेकबॉक्स पूरे करें।'
        )
      );
      return;
    }
    if (!confirmExecutionChecked) {
      setCashfreeError(
        L(
          'Please check the payment confirmation checkbox above ("I confirm the recipient UPI ID and amount are accurate") before clicking Pay.',
          'ಪಾವತಿಸಿ ಕ್ಲಿಕ್ ಮಾಡುವ ಮೊದಲು ದಯವಿಟ್ಟು ಮೇಲಿನ ಪಾವತಿ ದೃಢೀಕರಣ ಬಾಕ್ಸ್ ಗುರುತಿಸಿ.',
          'भुगतान पर क्लिक करने से पहले कृपया ऊपर दिया गया भुगतान पुष्टि चेकबॉक्स चुनें।'
        )
      );
      return;
    }

    const cleanPhone = cfCustomerPhone.replace(/[\s()-]/g, '').replace(/^(\+91|91)/, '');
    if (!/^[6-9]\d{9}$/.test(cleanPhone)) {
      setCashfreeError(
        L(
          'Enter a valid 10-digit Indian mobile number (starting with 6-9) for Cashfree checkout.',
          'Cashfree ಚೆಕ್‌ಔಟ್‌ಗಾಗಿ ಮಾನ್ಯವಾದ 10-ಅಂಕಿಯ ಭಾರತೀಯ ಮೊಬೈಲ್ ಸಂಖ್ಯೆಯನ್ನು (6-9 ರಿಂದ ಪ್ರಾರಂಭವಾಗುವ) ನಮೂದಿಸಿ.',
          'Cashfree चेकआउट के लिए मान्य 10-अंकों का भारतीय मोबाइल नंबर (6-9 से शुरू होने वाला) दर्ज करें।'
        )
      );
      return;
    }

    const cleanEmail = cfCustomerEmail.trim();
    if (cleanEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setCashfreeError(
        L(
          'Enter a valid customer email address or leave the email field blank.',
          'ಮಾನ್ಯ ಗ್ರಾಹಕ ಇಮೇಲ್ ವಿಳಾಸವನ್ನು ನಮೂದಿಸಿ ಅಥವಾ ಇಮೇಲ್ ಕ್ಷೇತ್ರವನ್ನು ಖಾಲಿ ಬಿಡಿ.',
          'मान्य ग्राहक ईमेल पता दर्ज करें या ईमेल फ़ील्ड खाली छोड़ें।'
        )
      );
      return;
    }

    setCashfreePhase('creating_order');

    try {
      // Load/verify official Cashfree JS SDK v3 before creating a live order on the backend
      const sdk = await ensureCashfreeSdk({
        forceReload: cashfreeSdkStatus === 'error',
      });

      const dbMatch = matchReportedUpiDatabase(analysis.effectiveVpa || analysis.upiId);
      const orderResp = await createCashfreeOrder({
        paymentRecordId: activePaymentRecord?.id,
        upiId: analysis.upiId,
        preferredPspHandle: analysis.inputType === 'mobile' ? preferredPspHandle : undefined,
        recipientName: analysis.recipientName,
        amount: analysis.amount,
        transactionNote: analysis.transactionNote,
        verdict: analysis.verdict,
        riskScore: analysis.riskScore,
        confirmedByUser: true,
        suspiciousReviewConfirmed:
          analysis.verdict === 'Suspicious'
            ? suspiciousReviewChecked1 && suspiciousReviewChecked2
            : true,
        customerName: cfCustomerName.trim() || undefined,
        customerPhone: cleanPhone,
        customerEmail: cleanEmail || undefined,
        localDatabaseMatch: dbMatch
          ? {
              matched: true,
              reportCount: dbMatch.reportCount,
              reportedReason: dbMatch.reportedReason,
              lastReported: dbMatch.lastReported,
            }
          : { matched: false },
      });

      void refreshPaymentRecords();

      const sessionId = orderResp.paymentSessionId || orderResp.payment_session_id;
      if (!sessionId) {
        throw new Error(
          Lk(
            'Backend did not return a valid Cashfree payment_session_id.',
            'ಬ್ಯಾಕ್‌ಎಂಡ್ ಮಾನ್ಯ Cashfree payment_session_id ಹಿಂತಿರುಗಿಸಲಿಲ್ಲ.',
            'बैकएंड ने मान्य Cashfree payment_session_id नहीं लौटाया।'
          )
        );
      }

      const orderContext = {
        paymentRecordId: orderResp.paymentRecordId || activePaymentRecord?.id,
        orderId: orderResp.orderId,
        upiId: analysis.upiId,
        recipientName: analysis.recipientName,
        amount: orderResp.amount,
        transactionNote: analysis.transactionNote,
        riskScore: analysis.riskScore,
        verdict: analysis.verdict,
      };

      try {
        sessionStorage.setItem(PENDING_CF_CONTEXT_KEY, JSON.stringify(orderContext));
      } catch {
        // ignore storage errors
      }

      setCashfreePhase('checkout_open');
      const returnUrl =
        typeof window !== 'undefined'
          ? `${window.location.origin}/?cf_order_id=${encodeURIComponent(orderResp.orderId)}`
          : undefined;

      const checkoutResult = await sdk.checkout({
        paymentSessionId: sessionId,
        redirectTarget: cfCheckoutMode,
        ...(returnUrl ? { returnUrl } : {}),
      });

      // If redirected to full Cashfree Hosted Checkout (_self), browser navigation occurs;
      // otherwise verify order status directly with Cashfree backend!
      if (checkoutResult?.redirect && cfCheckoutMode === '_self') {
        return;
      }

      setCashfreePhase('verifying_backend');
      const shouldPoll = !checkoutResult?.error;
      const verifiedRecord = await verifyCashfreeOrderOnBackend(
        orderResp.orderId,
        orderContext,
        shouldPoll
      );

      try {
        sessionStorage.removeItem(PENDING_CF_CONTEXT_KEY);
      } catch {
        // ignore
      }

      if (checkoutResult?.error?.message && verifiedRecord?.status !== 'Successful') {
        setCashfreeError(
          Lk(
            `Cashfree checkout closed (${checkoutResult.error.message}). Backend-verified status: ${localizeLifecycleStatus(verifiedRecord?.status || 'Pending Verification')}.`,
            `Cashfree ಚೆಕ್‌ಔಟ್ ಮುಚ್ಚಲಾಗಿದೆ (${checkoutResult.error.message}). ಬ್ಯಾಕ್‌ಎಂಡ್-ಪರಿಶೀಲಿತ ಸ್ಥಿತಿ: ${localizeLifecycleStatus(verifiedRecord?.status || 'Pending Verification')}.`,
            `Cashfree चेकआउट बंद हुआ (${checkoutResult.error.message})। बैकएंड-सत्यापित स्थिति: ${localizeLifecycleStatus(verifiedRecord?.status || 'Pending Verification')}।`
          )
        );
      }
    } catch (err: any) {
      setCashfreeError(
        err?.message ||
          Lk(
            'Unable to initiate Cashfree Secure Web Checkout. Check server credentials, merchant UPI activation, or network connectivity and retry.',
            'Cashfree ಸುರಕ್ಷಿತ ವೆಬ್ ಚೆಕ್‌ಔಟ್ ಪ್ರಾರಂಭಿಸಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ. ಸರ್ವರ್ ಕೀಲಿಗಳು, ಮರ್ಚೆಂಟ್ UPI ಸಕ್ರಿಯಗೊಳಿಸುವಿಕೆ ಅಥವಾ ನೆಟ್‌ವರ್ಕ್ ಪರಿಶೀಲಿಸಿ ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ.',
            'Cashfree सिक्योर वेब चेकआउट शुरू करने में असमर्थ। सर्वर क्रेडेंशियल, मर्चेंट UPI सक्रियण या नेटवर्क कनेक्टिविटी जांचें और पुनः प्रयास करें।'
          )
      );
    } finally {
      setCashfreePhase('idle');
    }
  };

  const handleSaveRiskReportToIncidentCenter = () => {
    if (!analysis) return;
    if (!isAuthenticated) {
      onRequireAuth?.(L('Save UPI Risk Report', 'UPI ಅಪಾಯ ವರದಿ ಉಳಿಸಿ', 'UPI जोखिम रिपोर्ट सहेजें'));
      return;
    }
    onSaveAsIncident({
      title: L(
        `Secure Pay ${localizeVerdict(analysis.verdict)}: ${analysis.upiId} (₹${analysis.amount.toLocaleString('en-IN')})`,
        `ಸುರಕ್ಷಿತ ಪಾವತಿ ${localizeVerdict(analysis.verdict)}: ${analysis.upiId} (₹${analysis.amount.toLocaleString('en-IN')})`,
        `सिक्योर पे ${localizeVerdict(analysis.verdict)}: ${analysis.upiId} (₹${analysis.amount.toLocaleString('en-IN')})`
      ),
      source: 'FinShield Secure Pay',
      riskLevel: analysis.riskCategory,
      riskScore: analysis.riskScore,
      status: 'New',
      summary: analysis.aiSummary,
      rawDataSnippet: L(
        `Recipient VPA: ${analysis.upiId}${analysis.recipientName ? ` | Name: ${analysis.recipientName}` : ''} | Amount: ₹${analysis.amount}${analysis.transactionNote ? ` | Note: ${analysis.transactionNote}` : ''}`,
        `ಸ್ವೀಕರಿಸುವವರ VPA: ${analysis.upiId}${analysis.recipientName ? ` | ಹೆಸರು: ${analysis.recipientName}` : ''} | ಮೊತ್ತ: ₹${analysis.amount}${analysis.transactionNote ? ` | ಟಿಪ್ಪಣಿ: ${analysis.transactionNote}` : ''}`,
        `प्राप्तकर्ता VPA: ${analysis.upiId}${analysis.recipientName ? ` | नाम: ${analysis.recipientName}` : ''} | राशि: ₹${analysis.amount}${analysis.transactionNote ? ` | नोट: ${analysis.transactionNote}` : ''}`
      ),
      detectedIndicators:
        analysis.warnings.length > 0
          ? analysis.warnings.map((w) => `[${localizeEvidenceSource(w.evidenceSource)}] ${w.title}: ${w.explanation}`)
          : [
              L(
                'No automated scam indicators detected (User-initiated audit log)',
                'ಸ್ವಯಂಚಾಲಿತ ವಂಚನೆ ಸೂಚಕಗಳು ಪತ್ತೆಯಾಗಲಿಲ್ಲ (ಬಳಕೆದಾರ-ಪ್ರೇರಿತ ಆಡಿಟ್ ಲಾಗ್)',
                'कोई स्वचालित घोटाला संकेतक नहीं मिला (उपयोगकर्ता द्वारा लॉग किया गया)'
              ),
            ],
      recommendedActions: analysis.recommendedActions,
    });
    setIncidentSaved(true);
  };

  const handleReportVpaToDb = () => {
    if (!analysis) return;
    const updated = reportSuspiciousUpiId(
      analysis.upiId,
      analysis.warnings[0]?.explanation || analysis.aiSummary
    );
    setReportedDbCount(updated.length);
    setVpaReported(true);
  };

  const handleLookupUtr = async (e: React.FormEvent) => {
    e.preventDefault();
    setUtrLookupNotice(null);
    setDbLookupResult(null);
    const trimmed = utrQuery.trim();
    if (!trimmed) {
      setUtrLookupResult(null);
      setUtrLookupNotice(
        L(
          'Enter a PAY-..., UTR, FSUPI reference, INT_ intent ID, or FS_CF_ Cashfree Order ID.',
          'PAY-..., UTR, FSUPI ಉಲ್ಲೇಖ, INT_ ಇಂಟೆಂಟ್ ID ಅಥವಾ FS_CF_ Cashfree ಆರ್ಡರ್ ID ನಮೂದಿಸಿ.',
          'PAY-..., UTR, FSUPI संदर्भ, INT_ इंटेंट ID या FS_CF_ Cashfree ऑर्डर ID दर्ज करें।'
        )
      );
      return;
    }

    if (/^FS_CF_[A-Za-z0-9_-]+$/.test(trimmed)) {
      const verified = await verifyCashfreeOrderOnBackend(trimmed);
      if (verified) {
        setUtrLookupResult(verified);
        return;
      }
      setUtrLookupResult(null);
      setUtrLookupNotice(
        Lk(
          `Could not verify Cashfree Order "${trimmed}" with backend.`,
          `ಬ್ಯಾಕ್‌ಎಂಡ್‌ನೊಂದಿಗೆ Cashfree ಆರ್ಡರ್ "${trimmed}" ಅನ್ನು ಪರಿಶೀಲಿಸಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ.`,
          `बैकएंड के साथ Cashfree ऑर्डर "${trimmed}" को सत्यापित नहीं किया जा सका।`
        )
      );
      return;
    }

    if (/^INT_[A-F0-9]{12}$/.test(trimmed)) {
      try {
        const intent = await getDirectUpiIntentSession(trimmed);
        setUtrLookupResult(null);
        setUtrLookupNotice(
          Lk(
            `Direct Intent ${intent.intentId}: ${intent.effectiveVpa} · ₹${intent.amount} · App: ${localizeAppLabel(intent.selectedApp)} · Status: ${intent.status} (${intent.gatewayVerified ? 'Gateway Verified' : 'External Intent — Not Bank-Verified'})`,
            `ನೇರ ಇಂಟೆಂಟ್ ${intent.intentId}: ${intent.effectiveVpa} · ₹${intent.amount} · ಆ್ಯಪ್: ${localizeAppLabel(intent.selectedApp)} · ಸ್ಥಿತಿ: ${intent.status} (${intent.gatewayVerified ? 'ಗೇಟ್‌ವೇ ಪರಿಶೀಲಿತ' : 'ಬಾಹ್ಯ ಇಂಟೆಂಟ್ — ಬ್ಯಾಂಕ್-ಪರಿಶೀಲಿತವಲ್ಲ'})`,
            `डायरेक्ट इंटेंट ${intent.intentId}: ${intent.effectiveVpa} · ₹${intent.amount} · ऐप: ${localizeAppLabel(intent.selectedApp)} · स्थिति: ${intent.status} (${intent.gatewayVerified ? 'गेटवे सत्यापित' : 'बाहरी इंटेंट — बैंक-सत्यापित नहीं'})`
          )
        );
        return;
      } catch (err: any) {
        setUtrLookupResult(null);
        setUtrLookupNotice(
          err?.message ||
            Lk(
              `No direct intent session found for "${trimmed}".`,
              `"${trimmed}" ಗೆ ಯಾವುದೇ ನೇರ ಇಂಟೆಂಟ್ ಸೆಷನ್ ಕಂಡುಬಂದಿಲ್ಲ.`,
              `"${trimmed}" के लिए कोई डायरेक्ट इंटेंट सत्र नहीं मिला।`
            )
        );
        return;
      }
    }

    let foundDbRecord: PaymentRecord | null = null;
    try {
      const dbMatches = await fetchPaymentRecords(trimmed);
      if (dbMatches.length > 0) {
        foundDbRecord = dbMatches[0];
        setDbLookupResult(foundDbRecord);
      }
    } catch {
      // fall through to local lookup
    }

    const found = lookupSecurePayTransactionByUtr(trimmed);
    if (found) {
      setUtrLookupResult(found);
    } else if (!foundDbRecord) {
      setUtrLookupResult(null);
      setUtrLookupNotice(
        Lk(
          `No tracked payment found matching "${trimmed}". Use "Record Past / External Payment" below to log a 12-digit UTR from your UPI app.`,
          `"${trimmed}" ಗೆ ಹೊಂದಿಕೆಯಾಗುವ ಯಾವುದೇ ಟ್ರ್ಯಾಕ್ ಮಾಡಿದ ಪಾವತಿ ಕಂಡುಬಂದಿಲ್ಲ. ನಿಮ್ಮ UPI ಆ್ಯಪ್‌ನಿಂದ 12-ಅಂಕಿಯ UTR ದಾಖಲಿಸಲು ಕೆಳಗಿನ "ಹಿಂದಿನ / ಬಾಹ್ಯ UPI ಪಾವತಿ UTR ದಾಖಲಿಸಿ" ಬಳಸಿ.`,
          `"${trimmed}" से मेल खाने वाला कोई ट्रैक किया गया भुगतान नहीं मिला। अपने UPI ऐप से 12-अंकों का UTR लॉग करने के लिए नीचे "पिछला / बाहरी UPI भुगतान UTR दर्ज करें" का उपयोग करें।`
        )
      );
    }
  };

  const handleRecordPastTransaction = async (e: React.FormEvent) => {
    e.preventDefault();
    setRecordPastError(null);
    const cleanUtr = recordPastUtrId.trim();
    const cleanVpa = recordPastUpiId.trim();
    const numAmt = Number(recordPastAmount);

    if (!cleanUtr || !/^[A-Za-z0-9_-]{6,35}$/.test(cleanUtr)) {
      setRecordPastError(
        L(
          'Enter a valid UPI Transaction ID / UTR (6–35 alphanumeric characters).',
          'ಮಾನ್ಯವಾದ UPI ವಹಿವಾಟು ID / UTR (6–35 ಅಕ್ಷರಾಂಕಗಳು) ನಮೂದಿಸಿ.',
          'मान्य UPI लेनदेन ID / UTR (6–35 अक्षरांकीय अक्षर) दर्ज करें।'
        )
      );
      return;
    }
    if (!isValidRecipientIdentifier(cleanVpa)) {
      setRecordPastError(
        L(
          'Enter a valid recipient UPI ID (name@bank) or 10-digit mobile number.',
          'ಮಾನ್ಯವಾದ ಸ್ವೀಕರಿಸುವವರ UPI ID (name@bank) ಅಥವಾ 10-ಅಂಕಿಯ ಮೊಬೈಲ್ ಸಂಖ್ಯೆ ನಮೂದಿಸಿ.',
          'मान्य प्राप्तकर्ता UPI ID (name@bank) या 10-अंकों का मोबाइल नंबर दर्ज करें।'
        )
      );
      return;
    }
    if (!Number.isFinite(numAmt) || numAmt <= 0 || numAmt > 10000000) {
      setRecordPastError(
        L(
          'Enter a valid transaction amount between ₹1 and ₹1,00,00,000.',
          '₹1 ಮತ್ತು ₹1,00,00,000 ನಡುವೆ ಮಾನ್ಯ ವಹಿವಾಟು ಮೊತ್ತವನ್ನು ನಮೂದಿಸಿ.',
          '₹1 और ₹1,00,00,000 के बीच मान्य लेनदेन राशि दर्ज करें।'
        )
      );
      return;
    }

    try {
      await createOrUpdatePaymentRecord({
        upiId: cleanVpa,
        amount: numAmt,
        paymentMethod: 'Manual UTR Record',
        paymentStatus: recordPastStatus,
        utrRef: cleanUtr,
        statusMessage: Lk(
          `User-recorded external UPI reference (${localizeLifecycleStatus(recordPastStatus)}; unverified unless confirmed by provider).`,
          `ಬಳಕೆದಾರರು ದಾಖಲಿಸಿದ ಬಾಹ್ಯ UPI ಉಲ್ಲೇಖ (${localizeLifecycleStatus(recordPastStatus)}; ಪೂರೈಕೆದಾರರಿಂದ ದೃಢೀಕರಿಸದ ಹೊರತು ಪರಿಶೀಲಿಸಿಲ್ಲ).`,
          `उपयोगकर्ता द्वारा दर्ज बाहरी UPI संदर्भ (${localizeLifecycleStatus(recordPastStatus)}; प्रदाता द्वारा पुष्टि न होने तक असत्यापित)।`
        ),
      });
      await refreshPaymentRecords();
    } catch (err: any) {
      setRecordPastError(
        err?.message ||
          Lk(
            'Unable to save external UTR record.',
            'ಬಾಹ್ಯ UTR ದಾಖಲೆಯನ್ನು ಉಳಿಸಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ.',
            'बाहरी UTR रिकॉर्ड सहेजने में असमर्थ।'
          )
      );
      return;
    }

    const updated = saveSecurePayTransaction({
      utrOrTxnId: cleanUtr,
      upiId: cleanVpa,
      amount: numAmt,
      currency: 'INR',
      status: recordPastStatus,
      providerMode: 'Manual UTR Record',
      riskScore: 0,
      verdict: 'Low Risk',
      providerMessage: Lk(
        `User-recorded external UPI reference (${localizeLifecycleStatus(recordPastStatus)}).`,
        `ಬಳಕೆದಾರರು ದಾಖಲಿಸಿದ ಬಾಹ್ಯ UPI ಉಲ್ಲೇಖ (${localizeLifecycleStatus(recordPastStatus)}).`,
        `उपयोगकर्ता द्वारा दर्ज बाहरी UPI संदर्भ (${localizeLifecycleStatus(recordPastStatus)})।`
      ),
      isDemo: false,
      backendVerified: false,
    });
    setTransactions(updated);
    setRecordPastUtrId('');
    setRecordPastUpiId('');
    setRecordPastAmount('');
  };

  const handleUpdateDbPaymentStatus = async (
    recordId: string,
    newStatus: Exclude<PaymentLifecycleStatus, 'Successful'>,
    utrRef?: string
  ) => {
    try {
      const updated = await updatePaymentRecordStatus(recordId, {
        paymentStatus: newStatus,
        ...(utrRef ? { utrRef } : {}),
        statusMessage: Lk(
          `User updated external UPI payment status to ${localizeLifecycleStatus(newStatus)}${utrRef ? ` (UTR: ${utrRef})` : ''}.`,
          `ಬಳಕೆದಾರರು ಬಾಹ್ಯ UPI ಪಾವತಿ ಸ್ಥಿತಿಯನ್ನು ${localizeLifecycleStatus(newStatus)} ಗೆ ನವೀಕರಿಸಿದ್ದಾರೆ${utrRef ? ` (UTR: ${utrRef})` : ''}.`,
          `उपयोगकर्ता ने बाहरी UPI भुगतान स्थिति को ${localizeLifecycleStatus(newStatus)} पर अपडेट किया${utrRef ? ` (UTR: ${utrRef})` : ''}।`
        ),
      });
      setPaymentRecords((prev) => prev.map((r) => (r.id === updated.id ? updated : r)));
      if (activePaymentRecord?.id === updated.id) {
        setActivePaymentRecord(updated);
      }
      if (dbLookupResult?.id === updated.id) {
        setDbLookupResult(updated);
      }
    } catch (err: any) {
      setExecutionError(
        err?.message ||
          Lk(
            'Could not update payment status.',
            'ಪಾವತಿ ಸ್ಥಿತಿಯನ್ನು ನವೀಕರಿಸಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ.',
            'भुगतान स्थिति अपडेट नहीं की जा सकी।'
          )
      );
    }
  };

  const handleUpdatePendingTxStatus = (
    txId: string,
    newStatus: SecurePayTransactionStatus,
    newUtr?: string
  ) => {
    const updated = updateSecurePayTransactionStatus(
      txId,
      newStatus,
      newUtr,
      L(
        `User confirmed external UPI app status: ${localizeLifecycleStatus(newStatus)}${newUtr ? ` (UTR: ${newUtr})` : ''}.`,
        `ಬಳಕೆದಾರರು ಬಾಹ್ಯ UPI ಆ್ಯಪ್ ಸ್ಥಿತಿಯನ್ನು ದೃಢೀಕರಿಸಿದ್ದಾರೆ: ${localizeLifecycleStatus(newStatus)}${newUtr ? ` (UTR: ${newUtr})` : ''}.`,
        `उपयोगकर्ता ने बाहरी UPI ऐप स्थिति की पुष्टि की: ${localizeLifecycleStatus(newStatus)}${newUtr ? ` (UTR: ${newUtr})` : ''}।`
      )
    );
    setTransactions(updated);
    if (utrLookupResult?.id === txId) {
      setUtrLookupResult(updated.find((t) => t.id === txId) || null);
    }
  };

  const canProceedSuspicious =
    analysis?.verdict === 'Low Risk' ||
    (analysis?.verdict === 'Suspicious' &&
      suspiciousReviewChecked1 &&
      suspiciousReviewChecked2);

  return (
    <div className="space-y-6">
      {/* Secure Pay Hero Banner */}
      <div className="rounded-2xl border border-cyan-500/40 bg-gradient-to-r from-[#071631] via-[#091229] to-[#140d2b] p-4 sm:p-6 shadow-xl">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-start gap-3 sm:gap-4 min-w-0 flex-1">
            <div className="flex h-11 w-11 sm:h-12 sm:w-12 shrink-0 items-center justify-center rounded-2xl bg-cyan-500/20 text-cyan-400 border border-cyan-500/40">
              <QrCode className="h-6 w-6 sm:h-7 sm:w-7" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-mono uppercase tracking-widest text-cyan-300 font-bold">
                  {L('FinShield Secure Pay', 'FinShield ಸುರಕ್ಷಿತ ಪಾವತಿ', 'FinShield सिक्योर पे')}
                </span>
                <span className="rounded-md bg-purple-950/70 border border-purple-500/40 px-2 py-0.5 text-[11px] font-mono font-bold text-purple-200">
                  {aiStatus?.aiAvailable
                    ? aiStatus.model
                    : L(
                        'Deterministic Firewall + Local QR',
                        'ನಿರ್ಧಾರಿತ ಫೈರ್‌ವಾಲ್ + ಸ್ಥಳೀಯ QR',
                        'नियतात्मक फ़ायरवॉल + स्थानीय QR'
                      )}
                </span>
                <span className="rounded-md bg-slate-900 border border-slate-700 px-2 py-0.5 text-[11px] font-mono text-slate-300">
                  {reportedDbCount}{' '}
                  {L('Flagged VPAs Indexed', 'ಗುರುತಿಸಲಾದ VPA ಗಳು', 'चिह्नित VPA अनुक्रमित')}
                </span>
              </div>
              <h3 className="text-lg sm:text-2xl font-black text-white mt-1 tracking-tight">
                {L(
                  'Direct UPI Intent & Pre-Payment Risk Firewall',
                  'ನೇರ UPI ಇಂಟೆಂಟ್ ಮತ್ತು ಪಾವತಿ-ಪೂರ್ವ ಅಪಾಯ ಫೈರ್‌ವಾಲ್',
                  'डायरेक्ट UPI इंटेंट और पूर्व-भुगतान जोखिम फ़ायरवॉल'
                )}
              </h3>
              <p className="text-xs sm:text-sm text-slate-300 mt-1 max-w-3xl leading-relaxed">
                {L(
                  'Enter a recipient UPI ID and amount directly (or optionally scan a QR) to screen risk before you pay—then launch Google Pay, PhonePe, Paytm, or any installed UPI app on Android, hand off from laptop to phone, or pay via Cashfree Hosted Checkout without ever entering your UPI PIN inside FinShield.',
                  'ಪಾವತಿಸುವ ಮೊದಲು ಅಪಾಯವನ್ನು ಪರಿಶೀಲಿಸಲು ಸ್ವೀಕರಿಸುವವರ UPI ID ಮತ್ತು ಮೊತ್ತವನ್ನು ನೇರವಾಗಿ ನಮೂದಿಸಿ (ಅಥವಾ QR ಸ್ಕ್ಯಾನ್ ಮಾಡಿ)—ನಂತರ FinShield ಒಳಗೆ UPI PIN ನಮೂದಿಸದೆ Android ನಲ್ಲಿ Google Pay, PhonePe, Paytm ತೆರೆಯಿರಿ, ಫೋನ್‌ಗೆ ಹ್ಯಾಂಡ್‌ಆಫ್ ಮಾಡಿ ಅಥವಾ Cashfree ಚೆಕ್‌ಔಟ್ ಮೂಲಕ ಪಾವತಿಸಿ.',
                  'भुगतान से पहले जोखिम जांचने के लिए प्राप्तकर्ता UPI ID और राशि सीधे दर्ज करें (या QR स्कैन करें)—फिर FinShield में कभी भी UPI PIN दर्ज किए बिना Android पर Google Pay, PhonePe, Paytm खोलें, फ़ोन पर हैंडऑफ़ करें या Cashfree चेकआउट से भुगतान करें।'
                )}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 rounded-xl border border-emerald-500/40 bg-emerald-950/30 px-3.5 py-2 text-xs font-mono font-semibold text-emerald-300 self-start lg:self-auto shrink-0 max-w-full">
            <Lock className="h-4 w-4 text-emerald-400 shrink-0" />
            <span>
              {L(
                'Zero UPI PIN / OTP Collection',
                'UPI PIN / OTP ಸಂಗ್ರಹ ಇಲ್ಲ',
                'शून्य UPI PIN / OTP संग्रह'
              )}
            </span>
          </div>
        </div>
      </div>

      {/* Resumed Android Direct UPI Intent Return Verification Banner (survives tab reload on mobile return) */}
      {activeDirectIntentContext && !analysis && (
        <HolographicPanel
          title={L(
            `Returned from ${localizeAppLabel(activeDirectIntentContext.selectedAppLabel)} — Confirm Payment Status`,
            `${localizeAppLabel(activeDirectIntentContext.selectedAppLabel)} ನಿಂದ ಹಿಂತಿರುಗಿದ್ದೀರಿ — ಪಾವತಿ ಸ್ಥಿತಿ ದೃಢೀಕರಿಸಿ`,
            `${localizeAppLabel(activeDirectIntentContext.selectedAppLabel)} से वापस आए — भुगतान स्थिति की पुष्टि करें`
          )}
          subtitle={L(
            `Ref ${activeDirectIntentContext.transactionRef} · Launching a UPI app does not confirm settlement`,
            `ಉಲ್ಲೇಖ ${activeDirectIntentContext.transactionRef} · UPI ಆ್ಯಪ್ ತೆರೆಯುವುದರಿಂದ ಪಾವತಿ ಪೂರ್ಣಗೊಂಡಿದೆ ಎಂದು ಖಚಿತವಾಗುವುದಿಲ್ಲ`,
            `रेफ ${activeDirectIntentContext.transactionRef} · UPI ऐप खोलने से भुगतान की पुष्टि नहीं होती`
          )}
          icon={<Clock className="h-5 w-5 text-amber-400" />}
          glow="amber"
          headerAction={
            <button
              type="button"
              onClick={() => {
                clearActiveDirectUpiIntentContext();
                setActiveDirectIntentContext(null);
              }}
              className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-1 text-xs font-mono text-slate-300 hover:text-white cursor-pointer"
            >
              {L('Dismiss', 'ಮುಚ್ಚಿ', 'बंद करें')}
            </button>
          }
        >
          <div className="space-y-3 text-xs">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 rounded-xl border border-slate-800 bg-[#050a17] p-3.5 min-w-0 [overflow-wrap:anywhere]">
              <div className="min-w-0">
                <span className="text-slate-400 block">
                  {L('Recipient UPI ID', 'ಸ್ವೀಕರಿಸುವವರ UPI ID', 'प्राप्तकर्ता UPI ID')}
                </span>
                <span className="font-mono font-bold text-cyan-300 break-all">
                  {activeDirectIntentContext.upiId}
                </span>
              </div>
              <div className="min-w-0">
                <span className="text-slate-400 block">
                  {L('Amount (INR)', 'ಮೊತ್ತ (INR)', 'राशि (INR)')}
                </span>
                <span className="font-mono font-black text-white text-base">
                  ₹{activeDirectIntentContext.amount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                </span>
              </div>
              <div className="min-w-0">
                <span className="text-slate-400 block">
                  {L('Verification Status', 'ಪರಿಶೀಲನೆ ಸ್ಥಿತಿ', 'सत्यापन स्थिति')}
                </span>
                <span className="font-mono font-bold text-amber-300">
                  {L(
                    'EXTERNAL INTENT · UNCONFIRMED',
                    'ಬಾಹ್ಯ ಇಂಟೆಂಟ್ · ದೃಢೀಕರಿಸಿಲ್ಲ',
                    'बाहरी इंटेंट · अपुष्ट'
                  )}
                </span>
              </div>
            </div>

            <div className="rounded-lg border border-amber-500/40 bg-amber-950/25 p-3 text-amber-100">
              {L(
                'FinShield never confuses opening ',
                'FinShield ಎಂದಿಗೂ ',
                'FinShield कभी भी '
              )}
              <strong>{localizeAppLabel(activeDirectIntentContext.selectedAppLabel)}</strong>
              {L(
                ' with confirmed settlement. Check your bank/UPI app receipt and enter your 12-digit UTR below or mark failed/cancelled.',
                ' ತೆರೆಯುವುದನ್ನು ಪೂರ್ಣಗೊಂಡ ಪಾವತಿ ಎಂದು ಪರಿಗಣಿಸುವುದಿಲ್ಲ. ನಿಮ್ಮ ಬ್ಯಾಂಕ್/UPI ರಸೀದಿ ಪರಿಶೀಲಿಸಿ ಕೆಳಗೆ 12-ಅಂಕಿಯ UTR ನಮೂದಿಸಿ ಅಥವಾ ವಿಫಲ/ರದ್ದು ಎಂದು ಗುರುತಿಸಿ.',
                ' को खोलने को पुष्ट भुगतान नहीं मानता। अपनी बैंक/UPI ऐप रसीद जांचें और नीचे 12-अंकों का UTR दर्ज करें या विफल/रद्द चिह्नित करें।'
              )}
            </div>

            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                value={mobileReturnUtrInput}
                onChange={(e) => setMobileReturnUtrInput(e.target.value)}
                placeholder={L(
                  '12-digit UTR / Transaction Ref from UPI app',
                  'UPI ಆ್ಯಪ್‌ನಿಂದ 12-ಅಂಕಿಯ UTR / ವಹಿವಾಟು ಉಲ್ಲೇಖ',
                  'UPI ऐप से 12-अंकों का UTR / लेनदेन रेफ'
                )}
                className="flex-1 min-w-0 min-h-[44px] sm:min-h-0 rounded-lg border border-slate-700 bg-[#050a17] px-3 py-2 text-base sm:text-xs font-mono text-white placeholder-slate-500 focus:border-cyan-500 focus:outline-none"
              />
              <button
                type="button"
                disabled={directIntentStatusUpdating}
                onClick={() => handleConfirmDirectIntentOutcome('Pending Verification')}
                className="min-h-[44px] sm:min-h-0 rounded-lg border border-amber-500/50 bg-amber-950/50 px-3.5 py-2 font-bold text-amber-200 hover:text-white cursor-pointer disabled:opacity-50"
              >
                {L(
                  'Paid in App (Pending Verification)',
                  'ಆ್ಯಪ್‌ನಲ್ಲಿ ಪಾವತಿಸಲಾಗಿದೆ (ಪರಿಶೀಲನೆ ಬಾಕಿ)',
                  'ऐप में भुगतान किया (सत्यापन लंबित)'
                )}
              </button>
              <button
                type="button"
                disabled={directIntentStatusUpdating}
                onClick={() => handleConfirmDirectIntentOutcome('Failed')}
                className="min-h-[44px] sm:min-h-0 rounded-lg border border-rose-500/50 bg-rose-950/50 px-3.5 py-2 font-bold text-rose-200 hover:text-white cursor-pointer disabled:opacity-50"
              >
                {L('Failed', 'ವಿಫಲವಾಗಿದೆ', 'विफल')}
              </button>
              <button
                type="button"
                disabled={directIntentStatusUpdating}
                onClick={() => handleConfirmDirectIntentOutcome('Cancelled')}
                className="min-h-[44px] sm:min-h-0 rounded-lg border border-slate-700 bg-slate-900 px-3.5 py-2 font-bold text-slate-200 hover:text-white cursor-pointer disabled:opacity-50"
              >
                {L('Cancelled', 'ರದ್ದುಗೊಂಡಿದೆ', 'रद्द')}
              </button>
            </div>
            {directIntentReturnError && (
              <div className="text-xs text-rose-300">{directIntentReturnError}</div>
            )}
          </div>
        </HolographicPanel>
      )}

      {/* Incoming Mobile Handoff Checkout Panel (?pay_handoff=...) */}
      {incomingHandoffId && (
        <HolographicPanel
          title={L('Mobile Handoff Payment Ready', 'ಮೊಬೈಲ್ ಹ್ಯಾಂಡ್‌ಆಫ್ ಪಾವತಿ ಸಿದ್ಧವಾಗಿದೆ', 'मोबाइल हैंडऑफ़ भुगतान तैयार')}
          subtitle={L(
            `Session ${incomingHandoffId} · Screened on Desktop/Laptop`,
            `ಸೆಷನ್ ${incomingHandoffId} · ಡೆಸ್ಕ್‌ಟಾಪ್/ಲ್ಯಾಪ್‌ಟಾಪ್‌ನಲ್ಲಿ ಪರಿಶೀಲಿಸಲಾಗಿದೆ`,
            `सत्र ${incomingHandoffId} · डेस्कटॉप/लैपटॉप पर जांचा गया`
          )}
          icon={<Smartphone className="h-5 w-5 text-cyan-400" />}
          glow="cyan"
          headerAction={
            <button
              type="button"
              onClick={() => {
                setIncomingHandoffId(null);
                setIncomingHandoffSession(null);
                if (typeof window !== 'undefined') {
                  const params = new URLSearchParams(window.location.search);
                  params.delete('pay_handoff');
                  const nextSearch = params.toString();
                  window.history.replaceState(
                    {},
                    '',
                    `${window.location.pathname}${nextSearch ? `?${nextSearch}` : ''}${window.location.hash}`
                  );
                }
              }}
              className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-1 text-xs font-mono text-slate-300 hover:text-white cursor-pointer"
            >
              {L('Return to Full Scanner', 'ಪೂರ್ಣ ಸ್ಕ್ಯಾನರ್‌ಗೆ ಹಿಂತಿರುಗಿ', 'पूर्ण स्कैनर पर लौटें')}
            </button>
          }
        >
          {incomingHandoffLoading ? (
            <div className="py-6 flex items-center justify-center gap-3 text-sm text-cyan-200">
              <Loader2 className="h-5 w-5 animate-spin text-cyan-400" />
              <span>
                {L(
                  'Loading screened payment handoff from FinShield...',
                  'FinShield ನಿಂದ ಪರಿಶೀಲಿಸಿದ ಪಾವತಿ ಹ್ಯಾಂಡ್‌ಆಫ್ ಲೋಡ್ ಆಗುತ್ತಿದೆ...',
                  'FinShield से जांचा गया भुगतान हैंडऑफ़ लोड हो रहा है...'
                )}
              </span>
            </div>
          ) : incomingHandoffError && !incomingHandoffSession ? (
            <div className="rounded-xl border border-rose-500/40 bg-rose-950/30 p-4 text-xs sm:text-sm text-rose-200">
              {incomingHandoffError}
            </div>
          ) : incomingHandoffSession ? (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-500/40 bg-amber-950/25 px-3.5 py-2.5 text-xs">
                <div className="flex items-center gap-2 text-amber-100 font-semibold">
                  <Clock className="h-4 w-4 text-amber-400 shrink-0" />
                  <span>
                    {L('Status:', 'ಸ್ಥಿತಿ:', 'स्थिति:')}{' '}
                    {incomingHandoffSession.status === 'failed'
                      ? L('FAILED', 'ವಿಫಲವಾಗಿದೆ', 'विफल')
                      : incomingHandoffSession.status === 'cancelled'
                        ? L('CANCELLED', 'ರದ್ದುಗೊಂಡಿದೆ', 'रद्द')
                        : incomingHandoffSession.status === 'completed_unverified'
                          ? L(
                              'PENDING VERIFICATION (User-Reported Paid)',
                              'ಪರಿಶೀಲನೆ ಬಾಕಿ (ಬಳಕೆದಾರರು ಪಾವತಿಸಿದ್ದಾರೆಂದು ವರದಿ ಮಾಡಿದ್ದಾರೆ)',
                              'सत्यापन लंबित (उपयोगकर्ता ने भुगतान की सूचना दी)'
                            )
                          : L('PENDING — Awaiting Payment', 'ಬಾಕಿ — ಪಾವತಿಗಾಗಿ ಕಾಯುತ್ತಿದೆ', 'लंबित — भुगतान की प्रतीक्षा')}
                  </span>
                </div>
                <span className="font-mono text-[11px] text-cyan-300">
                  {L('Single-Use Link Validated', 'ಒಂದು-ಬಾರಿಯ ಲಿಂಕ್ ದೃಢೀಕರಿಸಲಾಗಿದೆ', 'सिंगल-यूज़ लिंक सत्यापित')}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 rounded-xl border border-slate-800 bg-[#050a17] p-4 text-xs min-w-0 [overflow-wrap:anywhere]">
                <div className="min-w-0">
                  <span className="text-slate-400 block">
                    {L('Confirmed Recipient UPI ID', 'ದೃಢೀಕೃತ ಸ್ವೀಕರಿಸುವವರ UPI ID', 'पुष्ट प्राप्तकर्ता UPI ID')}
                  </span>
                  <span className="font-mono font-bold text-cyan-300 break-all">
                    {incomingHandoffSession.effectiveVpa}
                  </span>
                </div>
                <div className="min-w-0">
                  <span className="text-slate-400 block">
                    {L('Recipient Name', 'ಸ್ವೀಕರಿಸುವವರ ಹೆಸರು', 'प्राप्तकर्ता का नाम')}
                  </span>
                  <span className="font-bold text-white">
                    {incomingHandoffSession.recipientName ||
                      L('Verify inside UPI app', 'UPI ಆ್ಯಪ್‌ನಲ್ಲಿ ಪರಿಶೀಲಿಸಿ', 'UPI ऐप में सत्यापित करें')}
                  </span>
                </div>
                <div className="min-w-0">
                  <span className="text-slate-400 block">
                    {L('Amount (INR)', 'ಮೊತ್ತ (INR)', 'राशि (INR)')}
                  </span>
                  <span className="font-mono font-black text-white text-base">
                    ₹{incomingHandoffSession.amount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                  </span>
                </div>
                <div className="min-w-0">
                  <span className="text-slate-400 block">
                    {L('Payment Note', 'ಪಾವತಿ ಟಿಪ್ಪಣಿ', 'भुगतान नोट')}
                  </span>
                  <span className="font-medium text-slate-200 break-words">
                    {incomingHandoffSession.transactionNote ||
                      L('None provided', 'ಯಾವುದನ್ನೂ ನೀಡಿಲ್ಲ', 'कोई नहीं दिया गया')}
                  </span>
                </div>
                <div className="min-w-0">
                  <span className="text-slate-400 block">
                    {L('Risk Screening', 'ಅಪಾಯ ಪರಿಶೀಲನೆ', 'जोखिम जांच')}
                  </span>
                  <span className="font-mono font-bold text-emerald-300">
                    {localizeVerdict(incomingHandoffSession.verdict)} ({incomingHandoffSession.riskScore}/100)
                    {incomingHandoffSession.transactionRef ? ` · ${incomingHandoffSession.transactionRef}` : ''}
                  </span>
                </div>
              </div>

              <div className="rounded-xl border border-emerald-500/35 bg-emerald-950/20 px-3.5 py-2.5 text-xs text-emerald-200 flex items-center gap-2">
                <Lock className="h-4 w-4 text-emerald-400 shrink-0" />
                <span>
                  {L(
                    'FinShield never asks for your UPI PIN. Enter your PIN ',
                    'FinShield ಎಂದಿಗೂ ನಿಮ್ಮ UPI PIN ಕೇಳುವುದಿಲ್ಲ. ಆ ಆ್ಯಪ್ ಒಳಗೆ ಬ್ಯಾಂಕ್ ಹೆಸರು ಪರಿಶೀಲಿಸಿದ ನಂತರ ',
                    'FinShield कभी आपका UPI PIN नहीं मांगता। ऐप के अंदर प्राप्तकर्ता का नाम जांचने के बाद '
                  )}
                  <strong>
                    {L(
                      'ONLY inside Google Pay, PhonePe, Paytm, or your official UPI app',
                      'Google Pay, PhonePe, Paytm ಅಥವಾ ನಿಮ್ಮ ಅಧಿಕೃತ UPI ಆ್ಯಪ್ ಒಳಗೆ ಮಾತ್ರ PIN ನಮೂದಿಸಿ',
                      'केवल Google Pay, PhonePe, Paytm या अपने आधिकारिक UPI ऐप में ही PIN दर्ज करें'
                    )}
                  </strong>
                  {L(' after verifying the payee banking name inside that app.', '.', '।')}
                </span>
              </div>

              {deviceInfo.isInIframe && (
                <div className="rounded-xl border border-amber-500/40 bg-amber-950/25 px-3.5 py-2.5 text-xs text-amber-100 flex flex-wrap items-center justify-between gap-2">
                  <span>
                    {L(
                      'Opened inside an embedded frame. If your phone browser blocks UPI app links here, open this page directly in Chrome:',
                      'ಎಂಬೆಡೆಡ್ ಫ್ರೇಮ್ ಒಳಗೆ ತೆರೆಯಲಾಗಿದೆ. ನಿಮ್ಮ ಫೋನ್ ಬ್ರೌಸರ್ ಇಲ್ಲಿ UPI ಆ್ಯಪ್ ಲಿಂಕ್‌ಗಳನ್ನು ನಿರ್ಬಂಧಿಸಿದರೆ Chrome ನಲ್ಲಿ ನೇರವಾಗಿ ತೆರೆಯಿರಿ:',
                      'एम्बेडेड फ़्रेम में खोला गया। यदि आपका फ़ोन ब्राउज़र यहाँ UPI ऐप लिंक रोकता है, तो इस पृष्ठ को सीधे Chrome में खोलें:'
                    )}
                  </span>
                  <a
                    href={window.location.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="min-h-[40px] sm:min-h-0 rounded-lg border border-amber-400/50 bg-amber-900/50 px-3 py-1 font-mono font-bold text-white hover:bg-amber-800/70 inline-flex items-center gap-1"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    <span>{L('Open Outside Frame', 'ಫ್ರೇಮ್ ಹೊರಗೆ ತೆರೆಯಿರಿ', 'फ़्रेम के बाहर खोलें')}</span>
                  </a>
                </div>
              )}

              {incomingUpiUriResult?.ok && (
                <div className="space-y-3">
                  <a
                    href={incomingUpiUriResult.uri}
                    onClick={() => handleIncomingHandoffLaunch('Installed UPI App')}
                    className="w-full min-h-[48px] rounded-xl bg-gradient-to-r from-cyan-500 via-sky-500 to-indigo-500 px-5 py-3.5 text-sm font-black tracking-wide text-slate-950 shadow-[0_0_24px_rgba(6,182,212,0.35)] hover:brightness-110 transition-all flex items-center justify-center gap-2 text-center"
                  >
                    <ArrowUpRight className="h-5 w-5 shrink-0" />
                    <span>
                      {L(
                        `Open Official UPI App to Pay ₹${incomingHandoffSession.amount.toLocaleString('en-IN')}`,
                        `₹${incomingHandoffSession.amount.toLocaleString('en-IN')} ಪಾವತಿಸಲು ಅಧಿಕೃತ UPI ಆ್ಯಪ್ ತೆರೆಯಿರಿ`,
                        `₹${incomingHandoffSession.amount.toLocaleString('en-IN')} भुगतान करने के लिए आधिकारिक UPI ऐप खोलें`
                      )}
                    </span>
                  </a>

                  {incomingSupportedApps.length > 0 && (
                    <div className="space-y-2">
                      <div className="text-[11px] font-mono uppercase tracking-wider text-cyan-300 font-bold">
                        {L(
                          'Or Pick a Specific Installed UPI App on Your Phone',
                          'ಅಥವಾ ನಿಮ್ಮ ಫೋನ್‌ನಲ್ಲಿ ನಿರ್ದಿಷ್ಟ UPI ಆ್ಯಪ್ ಆಯ್ಕೆಮಾಡಿ',
                          'या अपने फ़ोन पर कोई विशिष्ट इंस्टॉल किया गया UPI ऐप चुनें'
                        )}
                      </div>
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                        {incomingSupportedApps
                          .filter((app) => app.supportedOnPlatform)
                          .map((app) => (
                            <a
                              key={app.id}
                              href={app.uri}
                              onClick={() => handleIncomingHandoffLaunch(app.label)}
                              className="min-h-[44px] rounded-xl border border-cyan-500/45 bg-cyan-950/35 hover:bg-cyan-900/50 hover:border-cyan-400 px-3 py-2.5 text-xs font-bold text-white flex items-center justify-between gap-2 transition-colors"
                            >
                              <span>{app.label}</span>
                              <ArrowUpRight className="h-4 w-4 text-cyan-300 shrink-0" />
                            </a>
                          ))}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {(incomingLaunchState === 'in_app' || incomingLaunchState === 'returned') && (
                <div className="rounded-xl border border-cyan-500/40 bg-cyan-950/25 p-3 text-xs text-cyan-100">
                  {incomingLaunchState === 'in_app'
                    ? L(
                        `Switched to ${localizeAppLabel(incomingLaunchedApp)}. Authorize with your UPI PIN only inside ${localizeAppLabel(incomingLaunchedApp)}, then return here. Status stays Pending until verified.`,
                        `${localizeAppLabel(incomingLaunchedApp)} ಗೆ ಬದಲಾಯಿಸಲಾಗಿದೆ. ${localizeAppLabel(incomingLaunchedApp)} ಒಳಗೆ ಮಾತ್ರ UPI PIN ನಮೂದಿಸಿ ನಂತರ ಇಲ್ಲಿಗೆ ಮರಳಿ. ಪರಿಶೀಲಿಸುವವರೆಗೆ ಸ್ಥಿತಿ ಬಾಕಿ ಇರುತ್ತದೆ.`,
                        `${localizeAppLabel(incomingLaunchedApp)} पर स्विच हो गया। केवल ${localizeAppLabel(incomingLaunchedApp)} के अंदर UPI PIN दर्ज करें, फिर यहाँ लौटें। सत्यापन तक स्थिति लंबित रहेगी।`
                      )
                    : L(
                        `Returned from ${localizeAppLabel(incomingLaunchedApp)}. Status remains Pending because opening a UPI app does not verify settlement — check your app receipt and update status below.`,
                        `${localizeAppLabel(incomingLaunchedApp)} ನಿಂದ ಹಿಂತಿರುಗಿದ್ದೀರಿ. UPI ಆ್ಯಪ್ ತೆರೆಯುವುದರಿಂದ ಪಾವತಿ ಖಚಿತವಾಗದ ಕಾರಣ ಸ್ಥಿತಿ ಬಾಕಿ ಇರುತ್ತದೆ — ನಿಮ್ಮ ಆ್ಯಪ್ ರಸೀದಿ ಪರಿಶೀಲಿಸಿ ಕೆಳಗೆ ಸ್ಥಿತಿಯನ್ನು ನವೀಕರಿಸಿ.`,
                        `${localizeAppLabel(incomingLaunchedApp)} से वापस आ गए। ऐप खोलने से भुगतान की पुष्टि नहीं होती, इसलिए स्थिति लंबित है — अपनी ऐप रसीद जांचें और नीचे स्थिति अपडेट करें।`
                      )}
                </div>
              )}

              {incomingLaunchState === 'no_app' && (
                <div className="rounded-xl border border-amber-500/40 bg-amber-950/25 p-3 text-xs text-amber-100">
                  {L(
                    `No UPI app opened automatically for ${localizeAppLabel(incomingLaunchedApp)}. Try "Open Official UPI App to Pay", open outside any embedded frame, or copy UPI ID `,
                    `${localizeAppLabel(incomingLaunchedApp)} ಗಾಗಿ ಯಾವುದೇ UPI ಆ್ಯಪ್ ಸ್ವಯಂಚಾಲಿತವಾಗಿ ತೆರೆಯಲಿಲ್ಲ. "ಅಧಿಕೃತ UPI ಆ್ಯಪ್ ತೆರೆಯಿರಿ" ಪ್ರಯತ್ನಿಸಿ, ಫ್ರೇಮ್ ಹೊರಗೆ ತೆರೆಯಿರಿ ಅಥವಾ UPI ID `,
                    `${localizeAppLabel(incomingLaunchedApp)} के लिए कोई UPI ऐप अपने आप नहीं खुला। "आधिकारिक UPI ऐप खोलें" आज़माएँ, फ़्रेम के बाहर खोलें या UPI ID `
                  )}
                  <strong className="font-mono">{incomingHandoffSession.effectiveVpa}</strong>
                  {L(' into your UPI app.', ' ಅನ್ನು ನಿಮ್ಮ UPI ಆ್ಯಪ್‌ಗೆ ನಕಲಿಸಿ.', ' को अपने UPI ऐप में कॉपी करें।')}
                </div>
              )}

              <div className="rounded-xl border border-slate-800 bg-[#050a17] p-4 space-y-3">
                <div className="text-xs font-mono uppercase tracking-wider text-purple-300 font-bold">
                  {L(
                    'Update Payment Outcome (Pending Until Verified)',
                    'ಪಾವತಿ ಫಲಿತಾಂಶ ನವೀಕರಿಸಿ (ಪರಿಶೀಲಿಸುವವರೆಗೆ ಬಾಕಿ)',
                    'भुगतान परिणाम अपडेट करें (सत्यापन तक लंबित)'
                  )}
                </div>
                <div className="flex flex-col sm:flex-row gap-2.5">
                  <input
                    type="text"
                    value={incomingUtrInput}
                    onChange={(e) => setIncomingUtrInput(e.target.value)}
                    placeholder={L(
                      'Optional 12-digit UTR / Ref from UPI app',
                      'ಐಚ್ಛಿಕ: UPI ಆ್ಯಪ್‌ನಿಂದ 12-ಅಂಕಿಯ UTR / ಉಲ್ಲೇಖ',
                      'वैकल्पिक: UPI ऐप से 12-अंकों का UTR / रेफ'
                    )}
                    className="flex-1 min-w-0 min-h-[44px] sm:min-h-0 rounded-lg border border-slate-700 bg-[#040814] px-3 py-2 text-base sm:text-xs font-mono text-white placeholder-slate-500 focus:border-cyan-500 focus:outline-none"
                  />
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={incomingStatusUpdating}
                      onClick={() => handleIncomingHandoffStatusUpdate('completed_unverified')}
                      className="min-h-[44px] sm:min-h-0 rounded-lg border border-amber-500/50 bg-amber-950/40 px-3 py-2 text-xs font-bold text-amber-200 hover:text-white cursor-pointer disabled:opacity-50"
                    >
                      {L(
                        'Report Paid (Pending Check)',
                        'ಪಾವತಿಸಲಾಗಿದೆ ಎಂದು ವರದಿ ಮಾಡಿ (ಪರಿಶೀಲನೆ ಬಾಕಿ)',
                        'भुगतान की सूचना दें (जांच लंबित)'
                      )}
                    </button>
                    <button
                      type="button"
                      disabled={incomingStatusUpdating}
                      onClick={() => handleIncomingHandoffStatusUpdate('failed')}
                      className="min-h-[44px] sm:min-h-0 rounded-lg border border-rose-500/50 bg-rose-950/50 px-3 py-2 text-xs font-bold text-rose-200 hover:text-white cursor-pointer disabled:opacity-50"
                    >
                      {L('Failed', 'ವಿಫಲವಾಗಿದೆ', 'विफल')}
                    </button>
                    <button
                      type="button"
                      disabled={incomingStatusUpdating}
                      onClick={() => handleIncomingHandoffStatusUpdate('cancelled')}
                      className="min-h-[44px] sm:min-h-0 rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-bold text-slate-300 hover:text-white cursor-pointer disabled:opacity-50"
                    >
                      {L('Cancelled', 'ರದ್ದುಗೊಂಡಿದೆ', 'रद्द')}
                    </button>
                  </div>
                </div>
                {incomingHandoffError && (
                  <div className="text-xs text-rose-300">{incomingHandoffError}</div>
                )}
                {incomingStatusMessage && (
                  <div className="text-xs text-amber-200 font-semibold">{incomingStatusMessage}</div>
                )}
              </div>
            </div>
          ) : null}
        </HolographicPanel>
      )}

      {/* Main Split: Payment Input + Risk Analysis */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left 5 Cols: Payment Input (Direct UPI ID / Amount first, optional Camera/Image QR) */}
        <HolographicPanel
          title={L(
            '1. Payment Details & Risk Input',
            '1. ಪಾವತಿ ವಿವರಗಳು ಮತ್ತು ಅಪಾಯ ಇನ್‌ಪುಟ್',
            '1. भुगतान विवरण और जोखिम इनपुट'
          )}
          subtitle={L(
            'Enter UPI ID & amount directly (no QR required) or scan a QR',
            'UPI ID ಮತ್ತು ಮೊತ್ತವನ್ನು ನೇರವಾಗಿ ನಮೂದಿಸಿ (QR ಅಗತ್ಯವಿಲ್ಲ) ಅಥವಾ QR ಸ್ಕ್ಯಾನ್ ಮಾಡಿ',
            'UPI ID और राशि सीधे दर्ज करें (QR की आवश्यकता नहीं) या QR स्कैन करें'
          )}
          icon={<IndianRupee className="h-5 w-5 text-cyan-400" />}
          glow="cyan"
          className="lg:col-span-5 min-w-0"
        >
          <div className="space-y-4">
            {/* Input Mode Selector */}
            <div className="grid grid-cols-3 gap-1.5 rounded-xl bg-[#050a17] p-1 border border-slate-800">
              <button
                type="button"
                onClick={() => setInputTab('manual')}
                className={`rounded-lg py-2 px-1.5 sm:px-2 text-[11px] sm:text-xs font-mono font-bold transition-all cursor-pointer flex flex-col sm:flex-row items-center justify-center gap-1 sm:gap-1.5 text-center ${
                  inputTab === 'manual'
                    ? 'bg-cyan-500 text-slate-950 shadow-md'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                <IndianRupee className="h-3.5 w-3.5 shrink-0" />
                <span>{L('Direct Pay', 'ನೇರ ಪಾವತಿ', 'डायरेक्ट पे')}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setInputTab('camera');
                  startCameraScanner();
                }}
                className={`rounded-lg py-2 px-1.5 sm:px-2 text-[11px] sm:text-xs font-mono font-bold transition-all cursor-pointer flex flex-col sm:flex-row items-center justify-center gap-1 sm:gap-1.5 text-center ${
                  inputTab === 'camera'
                    ? 'bg-cyan-500 text-slate-950 shadow-md'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                <Camera className="h-3.5 w-3.5 shrink-0" />
                <span>{L('Camera QR', 'ಕ್ಯಾಮೆರಾ QR', 'कैमरा QR')}</span>
              </button>
              <button
                type="button"
                onClick={() => setInputTab('upload')}
                className={`rounded-lg py-2 px-1.5 sm:px-2 text-[11px] sm:text-xs font-mono font-bold transition-all cursor-pointer flex flex-col sm:flex-row items-center justify-center gap-1 sm:gap-1.5 text-center ${
                  inputTab === 'upload'
                    ? 'bg-cyan-500 text-slate-950 shadow-md'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                <Upload className="h-3.5 w-3.5 shrink-0" />
                <span>{L('QR Image', 'QR ಚಿತ್ರ', 'QR छवि')}</span>
              </button>
            </div>

            {/* Camera Live Scanner Panel */}
            {inputTab === 'camera' && (
              <div className="rounded-xl border border-slate-800 bg-[#050a17] p-4 space-y-3">
                {cameraState === 'requesting' && (
                  <div className="h-56 flex flex-col items-center justify-center gap-3 text-center">
                    <Loader2 className="h-8 w-8 text-cyan-400 animate-spin" />
                    <div className="text-sm font-bold text-white">
                      {L('Requesting Camera Permission...', 'ಕ್ಯಾಮೆರಾ ಅನುಮತಿ ಕೇಳುತ್ತಿದೆ...', 'कैमरा अनुमति मांगी जा रही है...')}
                    </div>
                    <p className="text-xs text-slate-400">
                      {L(
                        'Allow camera access in your browser prompt to scan a UPI QR code.',
                        'UPI QR ಕೋಡ್ ಸ್ಕ್ಯಾನ್ ಮಾಡಲು ನಿಮ್ಮ ಬ್ರೌಸರ್‌ನಲ್ಲಿ ಕ್ಯಾಮೆರಾ ಪ್ರವೇಶವನ್ನು ಅನುಮತಿಸಿ.',
                        'UPI QR कोड स्कैन करने के लिए ब्राउज़र प्रॉम्प्ट में कैमरा एक्सेस की अनुमति दें।'
                      )}
                    </p>
                  </div>
                )}

                {cameraState === 'active' && (
                  <div className="space-y-3">
                    <div className="relative rounded-xl overflow-hidden border border-cyan-500/40 bg-black aspect-video flex items-center justify-center">
                      <video
                        ref={videoRef}
                        muted
                        playsInline
                        className="w-full h-full object-cover"
                      />
                      <canvas ref={canvasRef} className="hidden" />
                      {/* Viewfinder Framing Guide */}
                      <div className="absolute inset-0 pointer-events-none flex items-center justify-center">
                        <div className="w-40 h-40 border-2 border-cyan-400/80 rounded-2xl shadow-[0_0_25px_rgba(6,182,212,0.35)]" />
                      </div>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-mono text-cyan-300">
                        {L(
                          'Point camera at a UPI QR code...',
                          'UPI QR ಕೋಡ್ ಕಡೆಗೆ ಕ್ಯಾಮೆರಾ ಹಿಡಿಯಿರಿ...',
                          'कैमरे को UPI QR कोड की ओर रखें...'
                        )}
                      </span>
                      <button
                        type="button"
                        onClick={stopCamera}
                        className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-mono font-bold text-slate-200 hover:text-white cursor-pointer"
                      >
                        {L('Stop Camera', 'ಕ್ಯಾಮೆರಾ ನಿಲ್ಲಿಸಿ', 'कैमरा रोकें')}
                      </button>
                    </div>
                  </div>
                )}

                {(cameraState === 'denied' ||
                  cameraState === 'unavailable' ||
                  cameraState === 'error') && (
                  <div className="rounded-xl border border-rose-500/40 bg-rose-950/20 p-4 text-center space-y-3">
                    <CameraOff className="h-9 w-9 text-rose-400 mx-auto" />
                    <div className="text-sm font-bold text-white">
                      {cameraState === 'denied'
                        ? L('Camera Permission Denied', 'ಕ್ಯಾಮೆರಾ ಅನುಮತಿ ನಿರಾಕರಿಸಲಾಗಿದೆ', 'कैमरा अनुमति अस्वीकृत')
                        : cameraState === 'unavailable'
                          ? L('No Camera Available', 'ಕ್ಯಾಮೆರಾ ಲಭ್ಯವಿಲ್ಲ', 'कोई कैमरा उपलब्ध नहीं')
                          : L('Camera Error', 'ಕ್ಯಾಮೆರಾ ದೋಷ', 'कैमरा त्रुटि')}
                    </div>
                    <p className="text-xs text-slate-300 leading-relaxed">{cameraMessage}</p>
                    <div className="flex flex-wrap justify-center gap-2 pt-1">
                      <button
                        type="button"
                        onClick={startCameraScanner}
                        className="rounded-lg border border-cyan-500/50 bg-cyan-950/60 px-3 py-1.5 text-xs font-bold text-cyan-300 hover:text-white cursor-pointer flex items-center gap-1"
                      >
                        <RefreshCw className="h-3.5 w-3.5" />
                        <span>{L('Retry Camera', 'ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ', 'कैमरा पुनः प्रयास करें')}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setInputTab('upload')}
                        className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-bold text-slate-200 hover:text-white cursor-pointer"
                      >
                        {L('Upload QR Image Instead', 'ಬದಲಿಗೆ QR ಚಿತ್ರ ಅಪ್‌ಲೋಡ್ ಮಾಡಿ', 'इसके बजाय QR छवि अपलोड करें')}
                      </button>
                    </div>
                  </div>
                )}

                {cameraState === 'idle' && (
                  <div className="h-44 flex flex-col items-center justify-center gap-3 text-center">
                    <Camera className="h-9 w-9 text-cyan-400" />
                    <p className="text-xs text-slate-300">
                      {L('Camera standby.', 'ಕ್ಯಾಮೆರಾ ಸಿದ್ಧವಾಗಿದೆ.', 'कैमरा स्टैंडबाय पर है।')}
                    </p>
                    <ThreeDButton variant="primary" size="sm" onClick={startCameraScanner}>
                      {L('Start QR Camera', 'QR ಕ್ಯಾಮೆರಾ ಪ್ರಾರಂಭಿಸಿ', 'QR कैमरा शुरू करें')}
                    </ThreeDButton>
                  </div>
                )}

                {cameraMessage && cameraState === 'active' && (
                  <div className="rounded-lg border border-amber-500/40 bg-amber-950/30 p-2.5 text-xs text-amber-200">
                    {cameraMessage}
                  </div>
                )}
              </div>
            )}

            {/* Upload QR Image Panel */}
            {inputTab === 'upload' && (
              <div className="rounded-xl border border-dashed border-cyan-500/40 bg-[#050a17] p-5 text-center space-y-3">
                <Upload className="h-8 w-8 text-cyan-400 mx-auto" />
                <div>
                  <div className="text-sm font-bold text-white">
                    {L('Upload UPI QR Code Image', 'UPI QR ಕೋಡ್ ಚಿತ್ರವನ್ನು ಅಪ್‌ಲೋಡ್ ಮಾಡಿ', 'UPI QR कोड छवि अपलोड करें')}
                  </div>
                  <p className="text-xs text-slate-400 mt-1">
                    {L(
                      'Select a PNG, JPG, or WebP screenshot containing a UPI QR code to extract recipient details locally.',
                      'ಸ್ವೀಕರಿಸುವವರ ವಿವರಗಳನ್ನು ಪಡೆಯಲು UPI QR ಕೋಡ್ ಇರುವ PNG, JPG ಅಥವಾ WebP ಚಿತ್ರವನ್ನು ಆಯ್ಕೆಮಾಡಿ.',
                      'प्राप्तकर्ता विवरण निकालने के लिए UPI QR कोड वाली PNG, JPG या WebP छवि चुनें।'
                    )}
                  </p>
                </div>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  onChange={handleQrImageUpload}
                  className="hidden"
                />
                <ThreeDButton
                  variant="secondary"
                  size="sm"
                  onClick={() => fileInputRef.current?.click()}
                >
                  {L('Choose QR Image File', 'QR ಚಿತ್ರ ಫೈಲ್ ಆಯ್ಕೆಮಾಡಿ', 'QR छवि फ़ाइल चुनें')}
                </ThreeDButton>
              </div>
            )}

            {qrUploadStatus && (
              <div className="rounded-xl border border-emerald-500/40 bg-emerald-950/25 p-3 text-xs text-emerald-200 flex items-start gap-2">
                <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0 mt-0.5" />
                <span>{qrUploadStatus}</span>
              </div>
            )}

            {/* Step 2: Extracted QR Verification Badge (only shown if user opted to scan/upload/parse a QR) */}
            {parsedQr && (
              <div className="rounded-xl border border-cyan-500/40 bg-cyan-950/25 p-3.5 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-mono font-bold text-cyan-300 uppercase flex items-center gap-1.5">
                    <QrCode className="h-3.5 w-3.5" />
                    {L('Extracted QR Details', 'ಪಡೆದ QR ವಿವರಗಳು', 'निकाले गए QR विवरण')}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setParsedQr(null);
                      setQrUploadStatus(null);
                    }}
                    className="text-[11px] font-mono text-slate-400 hover:text-white cursor-pointer"
                  >
                    {L('Clear QR tag', 'QR ಟ್ಯಾಗ್ ಅಳಿಸಿ', 'QR टैग साफ़ करें')}
                  </button>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs min-w-0 [overflow-wrap:anywhere]">
                  <div className="min-w-0">
                    <span className="text-slate-400 block">
                      {L('Recipient UPI ID (pa):', 'ಸ್ವೀಕರಿಸುವವರ UPI ID (pa):', 'प्राप्तकर्ता UPI ID (pa):')}
                    </span>
                    <span className="font-mono font-bold text-white break-all">{parsedQr.upiId}</span>
                  </div>
                  <div className="min-w-0">
                    <span className="text-slate-400 block">
                      {L('Recipient Name (pn):', 'ಸ್ವೀಕರಿಸುವವರ ಹೆಸರು (pn):', 'प्राप्तकर्ता नाम (pn):')}
                    </span>
                    <span className="font-semibold text-white">
                      {parsedQr.recipientName ||
                        L('Not embedded in QR', 'QR ನಲ್ಲಿಲ್ಲ', 'QR में शामिल नहीं')}
                    </span>
                  </div>
                  <div className="min-w-0">
                    <span className="text-slate-400 block">
                      {L('Payment Amount (am):', 'ಪಾವತಿ ಮೊತ್ತ (am):', 'भुगतान राशि (am):')}
                    </span>
                    <span className="font-mono font-bold text-cyan-300">
                      {parsedQr.amount
                        ? `₹${Number(parsedQr.amount).toLocaleString('en-IN')}`
                        : L('Open / Enter manually', 'ಮುಕ್ತ / ಕೈಯಾರೆ ನಮೂದಿಸಿ', 'खुला / स्वयं दर्ज करें')}
                    </span>
                  </div>
                  <div className="min-w-0">
                    <span className="text-slate-400 block">
                      {L('Transaction Ref (tr):', 'ವಹಿವಾಟು ಉಲ್ಲೇಖ (tr):', 'लेनदेन रेफ (tr):')}
                    </span>
                    <span className="font-mono text-slate-200 break-all">
                      {parsedQr.transactionRef ||
                        L('Not embedded in QR', 'QR ನಲ್ಲಿಲ್ಲ', 'QR में शामिल नहीं')}
                    </span>
                  </div>
                  {parsedQr.merchantCode && (
                    <div className="min-w-0">
                      <span className="text-slate-400 block">
                        {L('Merchant Code (mc):', 'ವ್ಯಾಪಾರಿ ಕೋಡ್ (mc):', 'मर्चेंट कोड (mc):')}
                      </span>
                      <span className="font-mono text-slate-200">{parsedQr.merchantCode}</span>
                    </div>
                  )}
                  {parsedQr.mode && (
                    <div className="min-w-0">
                      <span className="text-slate-400 block">
                        {L('QR Mode Flag:', 'QR ಮೋಡ್ ಫ್ಲ್ಯಾಗ್:', 'QR मोड फ़्लैग:')}
                      </span>
                      <span className="font-mono text-amber-300">{parsedQr.mode}</span>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Primary Direct UPI Payment Form (No QR Required) */}
            <div className="space-y-3">
              <div>
                <label className="block text-xs font-mono font-bold uppercase text-slate-300 mb-1">
                  {L(
                    'Recipient UPI ID (VPA) or 10-Digit Mobile Number *',
                    'ಸ್ವೀಕರಿಸುವವರ UPI ID (VPA) ಅಥವಾ 10-ಅಂಕಿಯ ಮೊಬೈಲ್ ಸಂಖ್ಯೆ *',
                    'प्राप्तकर्ता UPI ID (VPA) या 10-अंकों का मोबाइल नंबर *'
                  )}
                </label>
                <input
                  type="text"
                  value={upiId}
                  onChange={(e) => {
                    setUpiId(e.target.value);
                    resetDecisionGate();
                  }}
                  placeholder={L(
                    'e.g. merchant@okhdfcbank or 9876543210',
                    'ಉದಾ. merchant@okhdfcbank ಅಥವಾ 9876543210',
                    'उदा. merchant@okhdfcbank या 9876543210'
                  )}
                  className="w-full min-w-0 min-h-[44px] rounded-xl border border-slate-700 bg-[#050a17] px-3.5 py-2.5 text-base sm:text-sm font-mono text-white placeholder-slate-500 focus:border-cyan-500 focus:outline-none"
                />
                {detectedMobileInput && (
                  <div className="mt-2 rounded-xl border border-cyan-500/35 bg-cyan-950/20 p-3 space-y-2 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-mono font-bold text-cyan-300 break-all">
                        {L('Mobile Number Detected', 'ಮೊಬೈಲ್ ಸಂಖ್ಯೆ ಪತ್ತೆಯಾಗಿದೆ', 'मोबाइल नंबर पहचाना गया')} →{' '}
                        {detectedMobileInput}@{preferredPspHandle}
                      </span>
                      <span className="text-[11px] text-amber-300">
                        {L(
                          'Verify bank name inside UPI app',
                          'UPI ಆ್ಯಪ್ ಒಳಗೆ ಬ್ಯಾಂಕ್ ಹೆಸರು ಪರಿಶೀಲಿಸಿ',
                          'UPI ऐप में बैंक नाम सत्यापित करें'
                        )}
                      </span>
                    </div>
                    <select
                      value={preferredPspHandle}
                      onChange={(e) => {
                        setPreferredPspHandle(e.target.value);
                        resetDecisionGate();
                      }}
                      className="w-full min-h-[44px] sm:min-h-0 rounded-lg border border-slate-700 bg-[#040814] px-2.5 py-1.5 text-base sm:text-xs font-mono text-white focus:border-cyan-500 focus:outline-none"
                    >
                      {mobilePspHandleOptions.map((opt) => (
                        <option key={opt.handle} value={opt.handle}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="min-w-0">
                  <label className="block text-xs font-mono font-bold uppercase text-slate-300 mb-1">
                    {L('Amount (INR ₹) *', 'ಮೊತ್ತ (INR ₹) *', 'राशि (INR ₹) *')}
                  </label>
                  <input
                    type="number"
                    min="1"
                    step="0.01"
                    value={amount}
                    onChange={(e) => {
                      setAmount(e.target.value);
                      resetDecisionGate();
                    }}
                    placeholder={L('e.g. 450', 'ಉದಾ. 450', 'उदा. 450')}
                    className="w-full min-w-0 min-h-[44px] rounded-xl border border-slate-700 bg-[#050a17] px-3.5 py-2.5 text-base sm:text-sm font-mono text-white placeholder-slate-500 focus:border-cyan-500 focus:outline-none"
                  />
                </div>
                <div className="min-w-0">
                  <label className="block text-xs font-mono font-bold uppercase text-slate-300 mb-1">
                    {L('Recipient Name (Optional)', 'ಸ್ವೀಕರಿಸುವವರ ಹೆಸರು (ಐಚ್ಛಿಕ)', 'प्राप्तकर्ता का नाम (वैकल्पिक)')}
                  </label>
                  <input
                    type="text"
                    value={recipientName}
                    onChange={(e) => {
                      setRecipientName(e.target.value);
                      resetDecisionGate();
                    }}
                    placeholder={L('From payee or label', 'ಪಾವತಿದಾರ ಅಥವಾ ಲೇಬಲ್', 'प्राप्तकर्ता या लेबल')}
                    className="w-full min-w-0 min-h-[44px] rounded-xl border border-slate-700 bg-[#050a17] px-3.5 py-2.5 text-base sm:text-sm text-white placeholder-slate-500 focus:border-cyan-500 focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="min-w-0">
                  <label className="block text-xs font-mono font-bold uppercase text-slate-300 mb-1">
                    {L('Payment Note (Optional)', 'ಪಾವತಿ ಟಿಪ್ಪಣಿ (ಐಚ್ಛಿಕ)', 'भुगतान नोट (वैकल्पिक)')}
                  </label>
                  <input
                    type="text"
                    value={transactionNote}
                    onChange={(e) => {
                      setTransactionNote(e.target.value);
                      resetDecisionGate();
                    }}
                    placeholder={L('e.g. Coffee invoice', 'ಉದಾ. ಕಾಫಿ ಬಿಲ್', 'उदा. कॉफ़ी बिल')}
                    className="w-full min-w-0 min-h-[44px] rounded-xl border border-slate-700 bg-[#050a17] px-3.5 py-2.5 text-base sm:text-sm text-white placeholder-slate-500 focus:border-cyan-500 focus:outline-none"
                  />
                </div>
                <div className="min-w-0">
                  <label className="block text-xs font-mono font-bold uppercase text-slate-300 mb-1">
                    {L('Transaction Ref / tr (Optional)', 'ವಹಿವಾಟು ಉಲ್ಲೇಖ / tr (ಐಚ್ಛಿಕ)', 'लेनदेन रेफ / tr (वैकल्पिक)')}
                  </label>
                  <input
                    type="text"
                    value={transactionRef}
                    onChange={(e) => {
                      setTransactionRef(e.target.value);
                      resetDecisionGate();
                    }}
                    placeholder={L('Auto-generated if blank', 'ಖಾಲಿ ಬಿಟ್ಟರೆ ಸ್ವಯಂ ರಚನೆ', 'खाली होने पर स्वतः बनेगा')}
                    className="w-full min-w-0 min-h-[44px] rounded-xl border border-slate-700 bg-[#050a17] px-3.5 py-2.5 text-base sm:text-sm font-mono text-white placeholder-slate-500 focus:border-cyan-500 focus:outline-none"
                  />
                </div>
              </div>
            </div>

            {inputError && (
              <div className="rounded-xl border border-rose-500/40 bg-rose-950/30 p-3 text-xs sm:text-sm text-rose-200 flex items-start gap-2">
                <AlertTriangle className="h-4 w-4 text-rose-400 shrink-0 mt-0.5" />
                <span>{inputError}</span>
              </div>
            )}

            <ThreeDButton
              variant="primary"
              size="md"
              className="w-full"
              onClick={handleAnalyzePayment}
              disabled={isAnalyzing}
              icon={
                isAnalyzing ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Sparkles className="h-4 w-4" />
                )
              }
            >
              {isAnalyzing
                ? L('Analyzing Payment Risk...', 'ಪಾವತಿ ಅಪಾಯವನ್ನು ವಿಶ್ಲೇಷಿಸುತ್ತಿದೆ...', 'भुगतान जोखिम का विश्लेषण हो रहा है...')
                : L('Analyze Payment Risk', 'ಪಾವತಿ ಅಪಾಯ ವಿಶ್ಲೇಷಿಸಿ', 'भुगतान जोखिम का विश्लेषण करें')}
            </ThreeDButton>

            {/* Sample Test Scenarios & Optional Raw UPI URI Parser */}
            <div className="rounded-xl border border-slate-800 bg-[#060c1d] p-3.5 space-y-2.5">
              <div className="text-[11px] font-mono uppercase tracking-wider text-slate-400 font-bold">
                {L(
                  'Quick-Load Test Scenarios & Optional URI Parser',
                  'ತ್ವರಿತ ಪರೀಕ್ಷಾ ಸನ್ನಿವೇಶಗಳು ಮತ್ತು ಐಚ್ಛಿಕ URI ಪಾರ್ಸರ್',
                  'त्वरित परीक्षण परिदृश्य और वैकल्पिक URI पार्सर'
                )}
              </div>
              <div className="flex flex-wrap gap-1.5">
                {sampleUpiQrPresets.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => handleParseRawQrUri(preset.uri)}
                    className="min-h-[40px] sm:min-h-0 rounded-lg border border-slate-700 bg-slate-900/90 px-2.5 py-1.5 text-xs font-semibold text-slate-200 hover:border-cyan-400 hover:text-white transition-colors cursor-pointer"
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
              <div className="flex flex-col sm:flex-row gap-2 pt-1">
                <input
                  type="text"
                  value={rawQrPaste}
                  onChange={(e) => setRawQrPaste(e.target.value)}
                  placeholder={L(
                    'Optional: paste upi://pay?pa=... string',
                    'ಐಚ್ಛಿಕ: upi://pay?pa=... ಪಠ್ಯ ಅಂಟಿಸಿ',
                    'वैकल्पिक: upi://pay?pa=... स्ट्रिंग पेस्ट करें'
                  )}
                  className="flex-1 min-w-0 min-h-[44px] sm:min-h-0 rounded-lg border border-slate-700 bg-[#040814] px-3 py-2 text-base sm:text-xs font-mono text-slate-200 placeholder-slate-500 focus:border-cyan-500 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => handleParseRawQrUri(rawQrPaste)}
                  className="w-full sm:w-auto min-h-[44px] sm:min-h-0 rounded-lg border border-cyan-500/40 bg-cyan-950/60 px-3 py-2 sm:py-1.5 text-xs font-mono font-bold text-cyan-300 hover:text-white cursor-pointer shrink-0"
                >
                  {L('Parse URI', 'URI ಪಾರ್ಸ್ ಮಾಡಿ', 'URI पार्स करें')}
                </button>
              </div>
            </div>
          </div>
        </HolographicPanel>

        {/* Right 7 Cols: AI Payment Risk Analysis, Decision & Secure Execution */}
        <HolographicPanel
          title={L(
            '2. AI Payment Risk Analysis & Secure Pay Decision',
            '2. AI ಪಾವತಿ ಅಪಾಯ ವಿಶ್ಲೇಷಣೆ ಮತ್ತು ಸುರಕ್ಷಿತ ಪಾವತಿ ನಿರ್ಧಾರ',
            '2. AI भुगतान जोखिम विश्लेषण और सुरक्षित भुगतान निर्णय'
          )}
          subtitle={L(
            'Database verification, AI anomaly scoring, and protected execution gate',
            'ಡೇಟಾಬೇಸ್ ಪರಿಶೀಲನೆ, AI ಅಪಾಯ ಸ್ಕೋರಿಂಗ್ ಮತ್ತು ಸುರಕ್ಷಿತ ಪಾವತಿ ದ್ವಾರ',
            'डेटाबेस सत्यापन, AI विसंगति स्कोरिंग और सुरक्षित निष्पादन द्वार'
          )}
          icon={<ShieldCheck className="h-5 w-5 text-purple-400" />}
          glow="purple"
          className="lg:col-span-7 min-w-0"
          headerAction={
            analysis && (
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleReportVpaToDb}
                  disabled={vpaReported}
                  className={`rounded-lg border px-2.5 py-1.5 text-xs font-mono font-bold flex items-center gap-1 cursor-pointer ${
                    vpaReported
                      ? 'border-amber-500/40 bg-amber-950/40 text-amber-300'
                      : 'border-slate-700 bg-slate-900 text-slate-300 hover:border-rose-400 hover:text-rose-300'
                  }`}
                >
                  <Flag className="h-3.5 w-3.5" />
                  <span>
                    {vpaReported
                      ? L('VPA Flagged', 'VPA ವರದಿಯಾಗಿದೆ', 'VPA चिह्नित')
                      : L('Report VPA', 'VPA ವರದಿ ಮಾಡಿ', 'VPA रिपोर्ट करें')}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={handleSaveRiskReportToIncidentCenter}
                  disabled={incidentSaved}
                  className={`rounded-lg border px-2.5 py-1.5 text-xs font-mono font-bold flex items-center gap-1 cursor-pointer ${
                    incidentSaved
                      ? 'border-emerald-500/40 bg-emerald-950/40 text-emerald-300'
                      : 'border-cyan-500/40 bg-cyan-950/40 text-cyan-300 hover:text-white'
                  }`}
                >
                  <BookmarkPlus className="h-3.5 w-3.5" />
                  <span>
                    {incidentSaved
                      ? L('Saved to Incidents', 'ಘಟನೆಗಳಿಗೆ ಉಳಿಸಲಾಗಿದೆ', 'घटनाओं में सहेजा गया')
                      : L('Save Incident', 'ಘಟನೆ ಉಳಿಸಿ', 'घटना सहेजें')}
                  </span>
                </button>
              </div>
            )
          }
        >
          {/* Cashfree Return / Backend Verification Status Banner (shown even on redirect reload) */}
          {cashfreePhase === 'verifying_backend' && !analysis && (
            <div className="mb-4 rounded-xl border border-cyan-500/40 bg-cyan-950/25 p-4 flex items-center gap-3 text-sm text-cyan-200">
              <Loader2 className="h-5 w-5 text-cyan-400 animate-spin shrink-0" />
              <span>
                {L(
                  'Verifying Cashfree payment status directly with backend...',
                  'ಬ್ಯಾಕ್‌ಎಂಡ್‌ನೊಂದಿಗೆ ನೇರವಾಗಿ Cashfree ಪಾವತಿ ಸ್ಥಿತಿಯನ್ನು ಪರಿಶೀಲಿಸುತ್ತಿದೆ...',
                  'बैकएंड से सीधे Cashfree भुगतान स्थिति सत्यापित हो रही है...'
                )}
              </span>
            </div>
          )}

          {!analysis && latestExecutionResult && latestExecutionResult.providerMode === 'Cashfree Test Gateway' && (
            <div
              className={`mb-5 rounded-2xl border p-4 space-y-2 ${
                latestExecutionResult.status === 'Successful'
                  ? 'border-emerald-500/60 bg-emerald-950/35 text-emerald-100'
                  : latestExecutionResult.status === 'Awaiting Payment' ||
                      latestExecutionResult.status === 'Pending Verification'
                    ? 'border-amber-500/60 bg-amber-950/35 text-amber-100'
                    : latestExecutionResult.status === 'Cancelled'
                      ? 'border-slate-500/60 bg-slate-900/70 text-slate-200'
                      : 'border-rose-500/60 bg-rose-950/35 text-rose-100'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 font-bold text-sm sm:text-base">
                  {latestExecutionResult.status === 'Successful' ? (
                    <CheckCircle2 className="h-5 w-5 text-emerald-400 shrink-0" />
                  ) : latestExecutionResult.status === 'Awaiting Payment' ||
                    latestExecutionResult.status === 'Pending Verification' ? (
                    <Clock className="h-5 w-5 text-amber-400 shrink-0" />
                  ) : latestExecutionResult.status === 'Cancelled' ? (
                    <Ban className="h-5 w-5 text-slate-400 shrink-0" />
                  ) : (
                    <XCircle className="h-5 w-5 text-rose-400 shrink-0" />
                  )}
                  <span>
                    {latestExecutionResult.status === 'Successful'
                      ? L(
                          'Payment Successful — Verified by Cashfree Backend',
                          'ಪಾವತಿ ಯಶಸ್ವಿ — Cashfree ಬ್ಯಾಕ್‌ಎಂಡ್‌ನಿಂದ ಪರಿಶೀಲಿತ',
                          'भुगतान सफल — Cashfree बैकएंड द्वारा सत्यापित'
                        )
                      : latestExecutionResult.status === 'Failed'
                        ? L(
                            'Payment Failed — Verified by Cashfree Backend',
                            'ಪಾವತಿ ವಿಫಲವಾಗಿದೆ — Cashfree ಬ್ಯಾಕ್‌ಎಂಡ್‌ನಿಂದ ಪರಿಶೀಲಿತ',
                            'भुगतान विफल — Cashfree बैकएंड द्वारा सत्यापित'
                          )
                        : latestExecutionResult.status === 'Cancelled'
                          ? L(
                              'Payment Cancelled — Verified by Cashfree Backend',
                              'ಪಾವತಿ ರದ್ದುಗೊಂಡಿದೆ — Cashfree ಬ್ಯಾಕ್‌ಎಂಡ್‌ನಿಂದ ಪರಿಶೀಲಿತ',
                              'भुगतान रद्द — Cashfree बैकएंड द्वारा सत्यापित'
                            )
                          : L(
                              'Payment Pending Verification — Awaiting Cashfree Confirmation',
                              'ಪಾವತಿ ಪರಿಶೀಲನೆ ಬಾಕಿ — Cashfree ದೃಢೀಕರಣಕ್ಕಾಗಿ ಕಾಯುತ್ತಿದೆ',
                              'भुगतान सत्यापन लंबित — Cashfree पुष्टि की प्रतीक्षा'
                            )}
                  </span>
                </div>
                <span className="text-xs font-mono font-bold">
                  ₹{latestExecutionResult.amount.toLocaleString('en-IN', { minimumFractionDigits: 2 })} INR
                </span>
              </div>
              <p className="text-xs leading-relaxed opacity-90">
                {latestExecutionResult.providerMessage}
              </p>
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono pt-1">
                <span>
                  {L('Order:', 'ಆರ್ಡರ್:', 'ऑर्डर:')} {latestExecutionResult.cashfreeOrderId || latestExecutionResult.utrOrTxnId}
                  {latestExecutionResult.cfPaymentId
                    ? ` · ${L('Payment ID:', 'ಪಾವತಿ ID:', 'भुगतान ID:')} ${latestExecutionResult.cfPaymentId}`
                    : ''}
                </span>
                {latestExecutionResult.cashfreeOrderId && (
                  <button
                    type="button"
                    onClick={() => verifyCashfreeOrderOnBackend(latestExecutionResult.cashfreeOrderId!)}
                    disabled={verifyingOrderId === latestExecutionResult.cashfreeOrderId}
                    className="rounded border border-current/40 px-2.5 py-1 hover:bg-white/10 cursor-pointer flex items-center gap-1"
                  >
                    <RefreshCw className="h-3 w-3" />
                    <span>{L('Re-verify with Cashfree', 'Cashfree ನೊಂದಿಗೆ ಮರು-ಪರಿಶೀಲಿಸಿ', 'Cashfree से पुनः सत्यापित करें')}</span>
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Loading State */}
          {isAnalyzing && (
            <div className="h-80 flex flex-col items-center justify-center gap-4 text-center">
              <Loader2 className="h-10 w-10 text-cyan-400 animate-spin" />
              <div className="text-base font-bold text-white">
                {L(
                  'Scanning UPI Recipient & Payment Context...',
                  'UPI ಸ್ವೀಕರಿಸುವವರು ಮತ್ತು ಪಾವತಿ ಸಂದರ್ಭವನ್ನು ಸ್ಕ್ಯಾನ್ ಮಾಡುತ್ತಿದೆ...',
                  'UPI प्राप्तकर्ता और भुगतान संदर्भ की जांच हो रही है...'
                )}
              </div>
              <p className="text-xs sm:text-sm text-slate-400 max-w-md">
                {aiStatus?.aiAvailable
                  ? L(
                      `Checking FinShield reported scam database, validating PSP handle syntax, and running ${aiStatus.model} + deterministic risk analysis.`,
                      `FinShield ವಂಚನೆ ಡೇಟಾಬೇಸ್, PSP ಹ್ಯಾಂಡಲ್ ಸಿಂಟ್ಯಾಕ್ಸ್ ಪರಿಶೀಲಿಸಿ ${aiStatus.model} + ನಿರ್ಧಾರಿತ ಅಪಾಯ ವಿಶ್ಲೇಷಣೆ ನಡೆಸುತ್ತಿದೆ.`,
                      `FinShield घोटाला डेटाबेस, PSP हैंडल सिंटैक्स जांचकर ${aiStatus.model} + नियतात्मक जोखिम विश्लेषण चलाया जा रहा है।`
                    )
                  : L(
                      'Checking FinShield reported scam database, validating PSP handle/mobile mapping, and running deterministic risk scoring.',
                      'FinShield ವಂಚನೆ ಡೇಟಾಬೇಸ್, PSP ಹ್ಯಾಂಡಲ್/ಮೊಬೈಲ್ ಮ್ಯಾಪಿಂಗ್ ಪರಿಶೀಲಿಸಿ ನಿರ್ಧಾರಿತ ಅಪಾಯ ಸ್ಕೋರಿಂಗ್ ನಡೆಸುತ್ತಿದೆ.',
                      'FinShield घोटाला डेटाबेस, PSP हैंडल/मोबाइल मैपिंग जांचकर नियतात्मक जोखिम स्कोरिंग की जा रही है।'
                    )}
              </p>
            </div>
          )}

          {/* Error State */}
          {!isAnalyzing && analysisError && (
            <div className="rounded-xl border border-rose-500/50 bg-rose-950/30 p-5 space-y-3">
              <div className="flex items-start gap-3">
                <XCircle className="h-6 w-6 text-rose-400 shrink-0" />
                <div>
                  <h4 className="font-bold text-white text-base">
                    {L(
                      'Payment Analysis Could Not Complete',
                      'ಪಾವತಿ ವಿಶ್ಲೇಷಣೆಯನ್ನು ಪೂರ್ಣಗೊಳಿಸಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ',
                      'भुगतान विश्लेषण पूरा नहीं हो सका'
                    )}
                  </h4>
                  <p className="text-sm text-rose-200 mt-1">{analysisError}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={handleAnalyzePayment}
                className="rounded-lg border border-rose-400/50 bg-rose-900/40 px-4 py-2 text-xs font-mono font-bold text-white hover:bg-rose-900/60 cursor-pointer"
              >
                {L('Retry Risk Analysis', 'ಅಪಾಯ ವಿಶ್ಲೇಷಣೆ ಮರುಪ್ರಯತ್ನಿಸಿ', 'जोखिम विश्लेषण पुनः प्रयास करें')}
              </button>
            </div>
          )}

          {/* Empty State */}
          {!isAnalyzing && !analysisError && !analysis && (
            <div className="h-80 flex flex-col items-center justify-center gap-3 text-center px-4">
              <div className="h-14 w-14 rounded-2xl border border-slate-800 bg-[#050a17] flex items-center justify-center text-cyan-400">
                <ShieldCheck className="h-7 w-7" />
              </div>
              <div className="text-base font-bold text-white">
                {L(
                  'Ready for Pre-Payment Risk Screening',
                  'ಪಾವತಿ-ಪೂರ್ವ ಅಪಾಯ ಪರಿಶೀಲನೆಗೆ ಸಿದ್ಧ',
                  'पूर्व-भुगतान जोखिम जांच के लिए तैयार'
                )}
              </div>
              <p className="text-xs sm:text-sm text-slate-400 max-w-md leading-relaxed">
                {L(
                  'Enter a recipient UPI ID / mobile number and INR amount on the left (or optionally scan a QR) to check payment risk before launching your UPI app.',
                  'ನಿಮ್ಮ UPI ಆ್ಯಪ್ ತೆರೆಯುವ ಮೊದಲು ಪಾವತಿ ಅಪಾಯವನ್ನು ಪರಿಶೀಲಿಸಲು ಎಡಭಾಗದಲ್ಲಿ ಸ್ವೀಕರಿಸುವವರ UPI ID / ಮೊಬೈಲ್ ಸಂಖ್ಯೆ ಮತ್ತು ಮೊತ್ತವನ್ನು ನಮೂದಿಸಿ (ಅಥವಾ QR ಸ್ಕ್ಯಾನ್ ಮಾಡಿ).',
                  'अपना UPI ऐप खोलने से पहले भुगतान जोखिम जांचने के लिए बाईं ओर प्राप्तकर्ता UPI ID / मोबाइल नंबर और राशि दर्ज करें (या QR स्कैन करें)।'
                )}
              </p>
            </div>
          )}

          {/* Full Analysis & Decision Report */}
          {!isAnalyzing && analysis && (
            <div className="space-y-5">
              {/* 7-Stage Payment Lifecycle Bar */}
              {activePaymentRecord && (
                <div className="rounded-xl border border-slate-800 bg-[#050a17] p-3.5 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono font-bold text-cyan-300">
                        {activePaymentRecord.id}
                      </span>
                      <span
                        className={`rounded-md px-2 py-0.5 text-[10px] font-mono font-bold border ${
                          activePaymentRecord.paymentStatus === 'Successful'
                            ? 'border-emerald-500/50 bg-emerald-950/50 text-emerald-300'
                            : activePaymentRecord.paymentStatus === 'Failed'
                              ? 'border-rose-500/50 bg-rose-950/50 text-rose-300'
                              : activePaymentRecord.paymentStatus === 'Cancelled'
                                ? 'border-slate-600 bg-slate-900 text-slate-300'
                                : 'border-amber-500/45 bg-amber-950/40 text-amber-200'
                        }`}
                      >
                        {localizeLifecycleStatus(activePaymentRecord.paymentStatus)}
                      </span>
                      <span
                        className={`rounded-md px-2 py-0.5 text-[10px] font-mono border ${
                          activePaymentRecord.serverVerified
                            ? 'border-emerald-500/40 bg-emerald-950/35 text-emerald-300'
                            : 'border-amber-500/40 bg-amber-950/30 text-amber-200'
                        }`}
                      >
                        {activePaymentRecord.webhookVerified
                          ? L('Webhook HMAC Verified', 'ವೆಬ್‌ಹುಕ್ HMAC ಪರಿಶೀಲಿತ', 'वेबहुक HMAC सत्यापित')
                          : activePaymentRecord.serverVerified
                            ? L('Server Verified', 'ಸರ್ವರ್ ಪರಿಶೀಲಿತ', 'सर्वर सत्यापित')
                            : L('External · Unverified', 'ಬಾಹ್ಯ · ಪರಿಶೀಲಿಸಿಲ್ಲ', 'बाहरी · असत्यापित')}
                      </span>
                    </div>
                    <span className="text-[11px] font-mono text-slate-400">
                      {L('Method:', 'ವಿಧಾನ:', 'विधि:')} {localizePaymentMethod(activePaymentRecord.paymentMethod)}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-1.5 text-[10px] font-mono">
                    {(
                      [
                        'Created',
                        'Risk Check Completed',
                        'Awaiting Payment',
                        'Pending Verification',
                        activePaymentRecord.paymentStatus === 'Failed' ||
                        activePaymentRecord.paymentStatus === 'Cancelled'
                          ? activePaymentRecord.paymentStatus
                          : 'Successful',
                      ] as PaymentLifecycleStatus[]
                    ).map((stage, idx) => {
                      const orderMap: Record<PaymentLifecycleStatus, number> = {
                        Created: 0,
                        'Risk Check Completed': 1,
                        'Awaiting Payment': 2,
                        'Pending Verification': 3,
                        Successful: 4,
                        Failed: 4,
                        Cancelled: 4,
                      };
                      const currentStep = orderMap[activePaymentRecord.paymentStatus] ?? 1;
                      const isDone = idx < currentStep;
                      const isCurrent = idx === currentStep;
                      const isBadTerminal =
                        isCurrent && (stage === 'Failed' || stage === 'Cancelled');
                      const isGoodTerminal = isCurrent && stage === 'Successful';
                      const stageLabel = localizeLifecycleStatus(stage);
                      return (
                        <div
                          key={stage}
                          className={`rounded-lg border px-2 py-1 text-center truncate ${
                            isBadTerminal
                              ? 'border-rose-500/50 bg-rose-950/40 text-rose-200 font-bold'
                              : isGoodTerminal
                                ? 'border-emerald-500/50 bg-emerald-950/40 text-emerald-200 font-bold'
                                : isCurrent
                                  ? 'border-cyan-400/60 bg-cyan-950/50 text-cyan-200 font-bold'
                                  : isDone
                                    ? 'border-emerald-500/30 bg-emerald-950/20 text-emerald-300'
                                    : 'border-slate-800 bg-[#03060f] text-slate-500'
                          }`}
                          title={stageLabel}
                        >
                          {stageLabel}
                        </div>
                      );
                    })}
                  </div>

                  {(paymentRecordNotice || activePaymentRecord.statusMessage) && (
                    <p className="text-[11px] text-slate-300 leading-relaxed">
                      {paymentRecordNotice || activePaymentRecord.statusMessage}
                    </p>
                  )}
                </div>
              )}

              {/* Top Verdict + 3D Risk Gauge */}
              <div
                className={`rounded-2xl border p-5 ${
                  analysis.verdict === 'High Risk'
                    ? 'border-rose-500/60 bg-rose-950/25'
                    : analysis.verdict === 'Suspicious'
                      ? 'border-amber-500/60 bg-amber-950/25'
                      : 'border-emerald-500/50 bg-emerald-950/20'
                }`}
              >
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-5 items-center">
                  <div className="sm:col-span-4 flex flex-col items-center gap-2">
                    <RiskGauge3D
                      score={analysis.riskScore}
                      level={analysis.riskCategory}
                      size={170}
                      label={L('Payment Risk', 'ಪಾವತಿ ಅಪಾಯ', 'भुगतान जोखिम')}
                    />
                    <span
                      className={`text-[11px] font-mono px-2.5 py-0.5 rounded-md border text-center ${
                        analysis.aiPowered
                          ? 'border-purple-500/40 bg-purple-950/60 text-purple-200'
                          : 'border-cyan-500/40 bg-cyan-950/50 text-cyan-200'
                      }`}
                    >
                      {analysis.modelName ||
                        (analysis.aiPowered
                          ? L('AI + Deterministic Firewall', 'AI + ನಿರ್ಧಾರಿತ ಫೈರ್‌ವಾಲ್', 'AI + नियतात्मक फ़ायरवॉल')
                          : L('Deterministic Risk Engine', 'ನಿರ್ಧಾರಿತ ಅಪಾಯ ಎಂಜಿನ್', 'नियतात्मक जोखिम इंजन'))}
                    </span>
                  </div>

                  <div className="sm:col-span-8 space-y-2.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`px-3 py-1 rounded-lg text-xs font-mono font-black uppercase tracking-wider border ${
                          analysis.verdict === 'High Risk'
                            ? 'bg-rose-500/20 border-rose-400 text-rose-200'
                            : analysis.verdict === 'Suspicious'
                              ? 'bg-amber-500/20 border-amber-400 text-amber-200'
                              : 'bg-emerald-500/20 border-emerald-400 text-emerald-200'
                        }`}
                      >
                        {analysis.paymentBlocked || analysis.verdict === 'High Risk'
                          ? L(
                              'HIGH RISK — PAYMENT BLOCKED',
                              'ಹೆಚ್ಚಿನ ಅಪಾಯ — ಪಾವತಿ ನಿರ್ಬಂಧಿಸಲಾಗಿದೆ',
                              'उच्च जोखिम — भुगतान अवरुद्ध'
                            )
                          : analysis.verdict === 'Suspicious'
                            ? L(
                                'SUSPICIOUS — VERIFY BEFORE PAYING',
                                'ಅನುಮಾನಾಸ್ಪದ — ಪಾವತಿಸುವ ಮೊದಲು ಪರಿಶೀಲಿಸಿ',
                                'संदिग्ध — भुगतान से पहले सत्यापित करें'
                              )
                            : L(
                                'SAFE (LOW RISK) — UNVERIFIED RECIPIENT',
                                'ಸುರಕ್ಷಿತ (ಕಡಿಮೆ ಅಪಾಯ) — ಪರಿಶೀಲಿಸದ ಸ್ವೀಕರಿಸುವವರು',
                                'सुरक्षित (कम जोखिम) — असत्यापित प्राप्तकर्ता'
                              )}
                      </span>
                      <RiskBadge level={analysis.riskCategory} score={analysis.riskScore} />
                    </div>

                    <div className="text-sm font-mono text-white font-bold break-all">
                      {analysis.effectiveVpa || analysis.upiId}{' '}
                      <span className="text-slate-400 font-normal">
                        ({analysis.recipientName
                          ? `${analysis.recipientName}`
                          : L('Unverified Recipient', 'ಪರಿಶೀಲಿಸದ ಸ್ವೀಕರಿಸುವವರು', 'असत्यापित प्राप्तकर्ता')}) · ₹
                        {analysis.amount.toLocaleString('en-IN')}
                        {analysis.transactionRef ? ` · ${L('Ref:', 'ಉಲ್ಲೇಖ:', 'रेफ:')} ${analysis.transactionRef}` : ''}
                      </span>
                    </div>

                    <p className="text-xs sm:text-sm text-slate-200 leading-relaxed">
                      {analysis.aiSummary}
                    </p>

                    {analysis.fallbackReason && (
                      <div className="text-[11px] font-mono text-slate-400">
                        {L('Engine Note:', 'ಎಂಜಿನ್ ಟಿಪ್ಪಣಿ:', 'इंजन नोट:')} {analysis.fallbackReason}
                      </div>
                    )}

                    <div className="rounded-lg border border-slate-700/80 bg-[#050a17]/90 px-3 py-2 text-[11px] text-slate-300 flex items-start gap-2">
                      <Info className="h-3.5 w-3.5 text-cyan-400 shrink-0 mt-0.5" />
                      <span>{analysis.unreportedDisclaimer}</span>
                    </div>
                  </div>
                </div>
              </div>

              {/* Exact Risk Score Explanation Breakdown */}
              {analysis.scoreBreakdown && analysis.scoreBreakdown.length > 0 && (
                <div className="rounded-xl border border-slate-800 bg-[#060c1d] p-4 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-mono font-bold uppercase tracking-wider text-purple-300">
                      {L(
                        `Why This Risk Score Was Assigned (${analysis.riskScore} / 100)`,
                        `ಈ ಅಪಾಯದ ಅಂಕವನ್ನು ಏಕೆ ನೀಡಲಾಗಿದೆ (${analysis.riskScore} / 100)`,
                        `यह जोखिम स्कोर क्यों दिया गया (${analysis.riskScore} / 100)`
                      )}
                    </span>
                    <span className="text-[11px] font-mono text-slate-400">
                      {L('Exact additive breakdown', 'ನಿಖರ ಸಂಯೋಜಿತ ವಿವರಣೆ', 'सटीक योगात्मक विवरण')}
                    </span>
                  </div>
                  <div className="space-y-1.5">
                    {analysis.scoreBreakdown.map((item, idx) => (
                      <div
                        key={idx}
                        className="rounded-lg border border-slate-800 bg-slate-900/70 px-3 py-2 flex items-start justify-between gap-3 text-xs"
                      >
                        <div>
                          <div className="font-bold text-white">{item.factor}</div>
                          <div className="text-[11px] text-slate-400 mt-0.5">{item.reason}</div>
                        </div>
                        <span className="font-mono font-bold text-cyan-300 shrink-0">
                          +{item.points}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Verified Information vs Unverified Information vs Suspicious Indicators */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="rounded-xl border border-slate-800 bg-[#060c1d] p-4 space-y-2.5">
                  <div className="text-xs font-mono font-bold uppercase tracking-wider text-cyan-300 flex items-center gap-1.5">
                    <BadgeCheck className="h-4 w-4" />
                    <span>
                      {L(
                        'Verified Information (Local Checks Only)',
                        'ಪರಿಶೀಲಿಸಿದ ಮಾಹಿತಿ (ಸ್ಥಳೀಯ ತಪಾಸಣೆ ಮಾತ್ರ)',
                        'सत्यापित जानकारी (केवल स्थानीय जांच)'
                      )}
                    </span>
                  </div>
                  <ul className="space-y-2">
                    {(analysis.verifiedInformation.length > 0
                      ? analysis.verifiedInformation
                      : analysis.verifiedFacts
                    ).map((fact, idx) => (
                      <li
                        key={idx}
                        className="text-xs text-slate-300 flex items-start gap-2 leading-relaxed"
                      >
                        <span className="h-1.5 w-1.5 rounded-full bg-cyan-400 mt-1.5 shrink-0" />
                        <span>{fact}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="rounded-xl border border-amber-500/35 bg-[#060c1d] p-4 space-y-2.5">
                  <div className="text-xs font-mono font-bold uppercase tracking-wider text-amber-300 flex items-center gap-1.5">
                    <AlertTriangle className="h-4 w-4" />
                    <span>
                      {L('Unverified Information', 'ಪರಿಶೀಲಿಸದ ಮಾಹಿತಿ', 'असत्यापित जानकारी')}
                    </span>
                  </div>
                  <ul className="space-y-2">
                    {analysis.unverifiedInformation.map((item, idx) => (
                      <li
                        key={idx}
                        className="text-xs text-amber-100/90 flex items-start gap-2 leading-relaxed"
                      >
                        <span className="h-1.5 w-1.5 rounded-full bg-amber-400 mt-1.5 shrink-0" />
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>

              <div className="rounded-xl border border-slate-800 bg-[#060c1d] p-4 space-y-2.5">
                <div className="text-xs font-mono font-bold uppercase tracking-wider text-rose-300 flex items-center gap-1.5">
                  <ShieldAlert className="h-4 w-4" />
                  <span>
                    {L(
                      `Suspicious Indicators & Recipient Warnings (${analysis.warnings.length})`,
                      `ಅನುಮಾನಾಸ್ಪದ ಸೂಚಕಗಳು ಮತ್ತು ಎಚ್ಚರಿಕೆಗಳು (${analysis.warnings.length})`,
                      `संदिग्ध संकेतक और प्राप्तकर्ता चेतावनियाँ (${analysis.warnings.length})`
                    )}
                  </span>
                </div>
                {analysis.warnings.length === 0 ? (
                  <div className="text-xs text-slate-300 leading-relaxed">
                    {L(
                      'No active fraud database matches detected. Recipient identity remains unverified—confirm the bank-registered name in your UPI app.',
                      'ಯಾವುದೇ ಸಕ್ರಿಯ ವಂಚನೆ ಡೇಟಾಬೇಸ್ ಹೊಂದಾಣಿಕೆ ಪತ್ತೆಯಾಗಿಲ್ಲ. ಸ್ವೀಕರಿಸುವವರ ಗುರುತು ಪರಿಶೀಲಿಸಲ್ಪಟ್ಟಿಲ್ಲ—ನಿಮ್ಮ UPI ಆ್ಯಪ್‌ನಲ್ಲಿ ಬ್ಯಾಂಕ್-ನೋಂದಾಯಿತ ಹೆಸರನ್ನು ದೃಢೀಕರಿಸಿ.',
                      'कोई सक्रिय धोखाधड़ी डेटाबेस मिलान नहीं मिला। प्राप्तकर्ता की पहचान असत्यापित है—अपने UPI ऐप में बैंक-पंजीकृत नाम की पुष्टि करें।'
                    )}
                  </div>
                ) : (
                  <div className="space-y-2 max-h-52 overflow-y-auto pr-1">
                    {analysis.warnings.map((w, idx) => (
                      <div
                        key={idx}
                        className="rounded-lg border border-slate-800 bg-slate-900/80 p-2.5 space-y-1"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-xs font-bold text-white [overflow-wrap:anywhere]">{w.title}</span>
                          <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-800 text-cyan-300 shrink-0">
                            {localizeEvidenceSource(w.evidenceSource)}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-300 leading-relaxed [overflow-wrap:anywhere]">
                          {w.explanation}
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* PAYMENT DECISION GATE */}
              {analysis.paymentBlocked || analysis.verdict === 'High Risk' ? (
                <div className="rounded-2xl border-2 border-rose-500/70 bg-rose-950/35 p-5 space-y-3">
                  <div className="flex items-start gap-3">
                    <Ban className="h-7 w-7 text-rose-400 shrink-0" />
                    <div>
                      <h4 className="text-base sm:text-lg font-black text-white">
                        {L(
                          'Payment Blocked by FinShield Secure Pay',
                          'FinShield ಸುರಕ್ಷಿತ ಪಾವತಿಯಿಂದ ಪಾವತಿ ನಿರ್ಬಂಧಿಸಲಾಗಿದೆ',
                          'FinShield सिक्योर पे द्वारा भुगतान अवरुद्ध'
                        )}
                      </h4>
                      <p className="text-xs sm:text-sm text-rose-200 mt-1 leading-relaxed">
                        {L('Initiating a payment to ', 'ಹೆಚ್ಚಿನ ಅಪಾಯದ ವಂಚನೆ ಸೂಚಕಗಳು ಅಥವಾ ವಂಚನೆ ಡೇಟಾಬೇಸ್ ಹೊಂದಾಣಿಕೆಯ ಕಾರಣದಿಂದ ', 'उच्च-जोखिम धोखाधड़ी संकेतकों या धोखाधड़ी डेटाबेस मिलान के कारण ')}
                        <strong>{analysis.upiId}</strong>
                        {L(
                          ' is disabled inside FinShield due to high-risk fraud indicators or fraud database matches. Do not proceed or share your UPI PIN.',
                          ' ಗೆ FinShield ಒಳಗೆ ಪಾವತಿ ಪ್ರಾರಂಭಿಸುವುದನ್ನು ನಿಷ್ಕ್ರಿಯಗೊಳಿಸಲಾಗಿದೆ. ಮುಂದುವರಿಯಬೇಡಿ ಅಥವಾ ನಿಮ್ಮ UPI PIN ಹಂಚಿಕೊಳ್ಳಬೇಡಿ.',
                          ' को FinShield के अंदर भुगतान शुरू करना अक्षम कर दिया गया है। आगे न बढ़ें और अपना UPI PIN साझा न करें।'
                        )}
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2 pt-1">
                    <ThreeDButton
                      variant="danger"
                      size="sm"
                      onClick={handleSaveRiskReportToIncidentCenter}
                      disabled={incidentSaved}
                    >
                      {incidentSaved
                        ? L('Logged to Incident Center ✓', 'ಘಟನೆ ಕೇಂದ್ರದಲ್ಲಿ ದಾಖಲಾಗಿದೆ ✓', 'घटना केंद्र में लॉग हो गया ✓')
                        : L('Log Threat to Incident Center', 'ಅಪಾಯವನ್ನು ಘಟನೆ ಕೇಂದ್ರದಲ್ಲಿ ದಾಖಲಿಸಿ', 'खतरे को घटना केंद्र में लॉग करें')}
                    </ThreeDButton>
                  </div>
                </div>
              ) : (
                <div className="rounded-2xl border border-cyan-500/40 bg-[#060c1d] p-5 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-3">
                    <div>
                      <div className="text-xs font-mono uppercase tracking-wider text-cyan-400 font-bold">
                        {L('Recipient & Amount Confirmation', 'ಸ್ವೀಕರಿಸುವವರು ಮತ್ತು ಮೊತ್ತ ದೃಢೀಕರಣ', 'प्राप्तकर्ता और राशि पुष्टि')}
                      </div>
                      <h4 className="text-base font-bold text-white mt-0.5">
                        {L(
                          'Confirm Payment Target Before Leaving FinShield',
                          'FinShield ನಿಂದ ಹೊರಡುವ ಮೊದಲು ಪಾವತಿ ಗುರಿಯನ್ನು ದೃಢೀಕರಿಸಿ',
                          'FinShield छोड़ने से पहले भुगतान लक्ष्य की पुष्टि करें'
                        )}
                      </h4>
                    </div>
                    <span className="text-[11px] font-mono text-emerald-300 bg-emerald-950/40 border border-emerald-500/40 px-2.5 py-1 rounded-lg">
                      {L('No UPI PIN Requested Here', 'ಇಲ್ಲಿ UPI PIN ಕೇಳಲಾಗುವುದಿಲ್ಲ', 'यहाँ कोई UPI PIN नहीं मांगा जाता')}
                    </span>
                  </div>

                  {/* Confirmation Summary */}
                  <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 rounded-xl border border-slate-800 bg-[#040814] p-3.5 text-xs min-w-0 [overflow-wrap:anywhere]">
                    <div className="min-w-0">
                      <span className="text-slate-400 block">
                        {L('Recipient Name (Unverified)', 'ಸ್ವೀಕರಿಸುವವರ ಹೆಸರು (ಪರಿಶೀಲಿಸಿಲ್ಲ)', 'प्राप्तकर्ता का नाम (असत्यापित)')}
                      </span>
                      <span className="font-bold text-white text-sm">
                        {analysis.recipientName ||
                          L('Not Provided (Unverified)', 'ನೀಡಿಲ್ಲ (ಪರಿಶೀಲಿಸಿಲ್ಲ)', 'प्रदान नहीं किया (असत्यापित)')}
                      </span>
                    </div>
                    <div className="min-w-0">
                      <span className="text-slate-400 block">
                        {L('Recipient UPI ID', 'ಸ್ವೀಕರಿಸುವವರ UPI ID', 'प्राप्तकर्ता UPI ID')}
                      </span>
                      <span className="font-mono font-bold text-cyan-300 text-sm break-all">
                        {analysis.effectiveVpa || analysis.upiId}
                      </span>
                    </div>
                    <div className="min-w-0">
                      <span className="text-slate-400 block">
                        {L('Transfer Amount', 'ವರ್ಗಾವಣೆ ಮೊತ್ತ', 'स्थानांतरण राशि')}
                      </span>
                      <span className="font-mono font-black text-white text-base">
                        ₹{analysis.amount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                      </span>
                    </div>
                    <div className="min-w-0">
                      <span className="text-slate-400 block">
                        {L('Transaction Ref (tr)', 'ವಹಿವಾಟು ಉಲ್ಲೇಖ (tr)', 'लेनदेन रेफ (tr)')}
                      </span>
                      <span className="font-mono font-semibold text-slate-200 text-sm break-all">
                        {analysis.transactionRef ||
                          transactionRef.trim() ||
                          L('Not specified', 'ನಿರ್ದಿಷ್ಟಪಡಿಸಿಲ್ಲ', 'निर्दिष्ट नहीं')}
                      </span>
                    </div>
                  </div>

                  {/* Mandatory Suspicious Review Checkboxes */}
                  {analysis.verdict === 'Suspicious' && (
                    <div className="rounded-xl border border-amber-500/50 bg-amber-950/25 p-3.5 space-y-2.5">
                      <div className="text-xs font-mono font-bold text-amber-300 uppercase">
                        {L(
                          'Suspicious Recipient Review Required',
                          'ಅನುಮಾನಾಸ್ಪದ ಸ್ವೀಕರಿಸುವವರ ಪರಿಶೀಲನೆ ಅಗತ್ಯವಿದೆ',
                          'संदिग्ध प्राप्तकर्ता समीक्षा आवश्यक'
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => setSuspiciousReviewChecked1((v) => !v)}
                        className="w-full text-left flex items-start gap-2.5 text-xs text-slate-200 cursor-pointer"
                      >
                        {suspiciousReviewChecked1 ? (
                          <CheckSquare className="h-4 w-4 text-amber-400 shrink-0 mt-0.5" />
                        ) : (
                          <Square className="h-4 w-4 text-slate-500 shrink-0 mt-0.5" />
                        )}
                        <span>
                          {L(
                            "I have independently verified the recipient's identity and understand this payment carries elevated risk indicators.",
                            'ನಾನು ಸ್ವೀಕರಿಸುವವರ ಗುರುತನ್ನು ಸ್ವತಂತ್ರವಾಗಿ ಪರಿಶೀಲಿಸಿದ್ದೇನೆ ಮತ್ತು ಈ ಪಾವತಿಯಲ್ಲಿ ಹೆಚ್ಚಿನ ಅಪಾಯ ಸೂಚಕಗಳಿವೆ ಎಂದು ಅರ್ಥಮಾಡಿಕೊಂಡಿದ್ದೇನೆ.',
                            'मैंने प्राप्तकर्ता की पहचान स्वतंत्र रूप से सत्यापित की है और समझता/समझती हूँ कि इस भुगतान में उच्च जोखिम संकेतक हैं।'
                          )}
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setSuspiciousReviewChecked2((v) => !v)}
                        className="w-full text-left flex items-start gap-2.5 text-xs text-slate-200 cursor-pointer"
                      >
                        {suspiciousReviewChecked2 ? (
                          <CheckSquare className="h-4 w-4 text-amber-400 shrink-0 mt-0.5" />
                        ) : (
                          <Square className="h-4 w-4 text-slate-500 shrink-0 mt-0.5" />
                        )}
                        <span>
                          {L(
                            'I confirm I am intentionally SENDING money (not scanning a QR or approving a payment to receive a refund or prize).',
                            'ನಾನು ಉದ್ದೇಶಪೂರ್ವಕವಾಗಿ ಹಣವನ್ನು ಕಳುಹಿಸುತ್ತಿದ್ದೇನೆ (ಮರುಪಾವತಿ ಅಥವಾ ಬಹುಮಾನ ಪಡೆಯಲು QR ಸ್ಕ್ಯಾನ್ ಮಾಡುತ್ತಿಲ್ಲ) ಎಂದು ದೃಢೀಕರಿಸುತ್ತೇನೆ.',
                            'मैं पुष्टि करता/करती हूँ कि मैं जानबूझकर पैसे भेज रहा/रही हूँ (रिफंड या पुरस्कार पाने के लिए QR स्कैन या भुगतान स्वीकृत नहीं कर रहा/रही हूँ)।'
                          )}
                        </span>
                      </button>
                    </div>
                  )}

                  {/* Explicit Execution Confirmation */}
                  <button
                    type="button"
                    onClick={() => setConfirmExecutionChecked((v) => !v)}
                    className="w-full text-left flex items-start gap-2.5 rounded-xl border border-slate-800 bg-slate-900/70 p-3 text-xs text-slate-200 cursor-pointer"
                  >
                    {confirmExecutionChecked ? (
                      <CheckSquare className="h-4 w-4 text-cyan-400 shrink-0 mt-0.5" />
                    ) : (
                      <Square className="h-4 w-4 text-slate-500 shrink-0 mt-0.5" />
                    )}
                    <span>
                      {L('I confirm the recipient UPI ID (', 'ಸ್ವೀಕರಿಸುವವರ UPI ID (', 'मैं पुष्टि करता/करती हूँ कि प्राप्तकर्ता UPI ID (')}
                      <strong>{analysis.effectiveVpa || analysis.upiId}</strong>
                      {L(') and amount (', ') ಮತ್ತು ಮೊತ್ತ (', ') और राशि (')}
                      <strong>₹{analysis.amount.toLocaleString('en-IN')}</strong>
                      {L(
                        ') are accurate. I will enter my UPI PIN ONLY inside my official UPI app.',
                        ') ಸರಿಯಾಗಿವೆ ಎಂದು ನಾನು ದೃಢೀಕರಿಸುತ್ತೇನೆ. ನಾನು ನನ್ನ UPI PIN ಅನ್ನು ನನ್ನ ಅಧಿಕೃತ UPI ಆ್ಯಪ್ ಒಳಗೆ ಮಾತ್ರ ನಮೂದಿಸುತ್ತೇನೆ.',
                        ') सही हैं। मैं अपना UPI PIN केवल अपने आधिकारिक UPI ऐप के अंदर ही दर्ज करूँगा/करूँगी।'
                      )}
                    </span>
                  </button>

                  {executionError && (
                    <div className="rounded-lg border border-rose-500/40 bg-rose-950/30 p-2.5 text-xs text-rose-200">
                      {executionError}
                    </div>
                  )}

                  {/* On Android, allow picking installed UPI app BEFORE tapping Proceed to Pay for single-tap direct intent launch */}
                  {deviceInfo.platform === 'android' && supportedAppLinks.length > 0 && upiUriResult?.ok && (
                    <div className="rounded-xl border border-cyan-500/40 bg-[#050e20] p-3.5 space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs font-mono font-bold uppercase tracking-wider text-cyan-300 flex items-center gap-1.5">
                          <Smartphone className="h-3.5 w-3.5" />
                          {L(
                            'Installed UPI App for Direct Intent (Android)',
                            'ನೇರ ಇಂಟೆಂಟ್‌ಗಾಗಿ ಸ್ಥಾಪಿಸಿದ UPI ಆ್ಯಪ್ (Android)',
                            'डायरेक्ट इंटेंट के लिए इंस्टॉल किया गया UPI ऐप (Android)'
                          )}
                        </span>
                        <span className="text-[11px] font-mono text-slate-400">
                          {L('Prefills', 'ಪೂರ್ವ-ಭರ್ತಿ', 'प्रीफ़िल')} {upiUriResult.upiId} · ₹{upiUriResult.formattedAmount}
                        </span>
                      </div>
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                        {supportedAppLinks
                          .filter((app) => app.supportedOnPlatform)
                          .map((app) => {
                            const active = (selectedAndroidApp?.id || 'generic') === app.id;
                            return (
                              <button
                                key={app.id}
                                type="button"
                                onClick={() => setSelectedAndroidAppId(app.id)}
                                className={`min-h-[44px] rounded-lg border px-2.5 py-2 text-left text-xs transition-all cursor-pointer ${
                                  active
                                    ? 'border-cyan-400 bg-cyan-950/60 text-white shadow-[0_0_12px_rgba(6,182,212,0.25)]'
                                    : 'border-slate-700 bg-slate-900/70 text-slate-300 hover:border-cyan-500/50 hover:text-white'
                                }`}
                              >
                                <div className="font-bold truncate">{app.label}</div>
                                <div className="text-[10px] font-mono text-cyan-300/90 truncate">
                                  {app.shortTag}
                                </div>
                              </button>
                            );
                          })}
                      </div>
                    </div>
                  )}

                  {/* Step 3/4: Explicit PROCEED TO PAY Action */}
                  {!proceedToPayUnlocked ? (
                    deviceInfo.isMobile &&
                    canProceedSuspicious &&
                    confirmExecutionChecked &&
                    (selectedAndroidApp || upiUriResult?.ok) &&
                    upiUriResult?.ok ? (
                      <div className="space-y-2">
                        <a
                          href={selectedAndroidApp ? selectedAndroidApp.uri : upiUriResult.uri}
                          onClick={(e) =>
                            handleMobileUpiAppClick(
                              selectedAndroidApp || {
                                id: 'generic',
                                label: L('Installed UPI App', 'ಸ್ಥಾಪಿಸಿದ UPI ಆ್ಯಪ್', 'इंस्टॉल किया गया UPI ऐप'),
                                shortTag: 'UPI',
                                description: L(
                                  'Direct UPI payment deep link',
                                  'ನೇರ UPI ಪಾವತಿ ಡೀಪ್ ಲಿಂಕ್',
                                  'डायरेक्ट UPI भुगतान डीप लिंक'
                                ),
                                uri: upiUriResult.uri,
                                supportedOnPlatform: true,
                              },
                              e
                            )
                          }
                          className="w-full rounded-xl bg-gradient-to-r from-cyan-500 via-sky-500 to-indigo-500 px-5 py-3.5 text-sm font-black tracking-wide text-slate-950 shadow-[0_0_24px_rgba(6,182,212,0.35)] hover:brightness-110 transition-all flex items-center justify-center gap-2"
                        >
                          <ArrowUpRight className="h-5 w-5 shrink-0" />
                          <span>
                            {L(
                              `Proceed to Pay${selectedAndroidApp ? ` in ${selectedAndroidApp.label}` : ''} — ₹${analysis.amount.toLocaleString('en-IN')}`,
                              `${selectedAndroidApp ? `${selectedAndroidApp.label} ನಲ್ಲಿ ` : ''}ಪಾವತಿಸಲು ಮುಂದುವರಿಯಿರಿ — ₹${analysis.amount.toLocaleString('en-IN')}`,
                              `${selectedAndroidApp ? `${selectedAndroidApp.label} में ` : ''}भुगतान के लिए आगे बढ़ें — ₹${analysis.amount.toLocaleString('en-IN')}`
                            )}
                          </span>
                        </a>
                        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-slate-400 px-1">
                          <span>
                            {L(
                              `UPI PIN is entered ONLY inside ${selectedAndroidApp ? selectedAndroidApp.label : 'your UPI app'}.`,
                              `UPI PIN ಅನ್ನು ${selectedAndroidApp ? selectedAndroidApp.label : 'ನಿಮ್ಮ UPI ಆ್ಯಪ್'} ಒಳಗೆ ಮಾತ್ರ ನಮೂದಿಸಲಾಗುತ್ತದೆ.`,
                              `UPI PIN केवल ${selectedAndroidApp ? selectedAndroidApp.label : 'आपके UPI ऐप'} के अंदर दर्ज किया जाता है।`
                            )}
                          </span>
                          <button
                            type="button"
                            onClick={handleUnlockProceedToPay}
                            className="text-cyan-300 hover:text-white underline underline-offset-2 cursor-pointer"
                          >
                            {L(
                              'Or choose app / Secure Web Checkout / QR',
                              'ಅಥವಾ ಆ್ಯಪ್ / ಸುರಕ್ಷಿತ ವೆಬ್ ಚೆಕ್‌ಔಟ್ / QR ಆಯ್ಕೆಮಾಡಿ',
                              'या ऐप / सिक्योर वेब चेकआउट / QR चुनें'
                            )}
                          </button>
                        </div>
                      </div>
                    ) : (
                      <ThreeDButton
                        variant="primary"
                        size="md"
                        className="w-full"
                        onClick={handleUnlockProceedToPay}
                        icon={<ArrowUpRight className="h-5 w-5" />}
                      >
                        {L(
                          `PROCEED TO PAY — ₹${analysis.amount.toLocaleString('en-IN')}`,
                          `ಪಾವತಿಸಲು ಮುಂದುವರಿಯಿರಿ — ₹${analysis.amount.toLocaleString('en-IN')}`,
                          `भुगतान के लिए आगे बढ़ें — ₹${analysis.amount.toLocaleString('en-IN')}`
                        )}
                      </ThreeDButton>
                    )
                  ) : (
                    <div className="space-y-4">
                      {deviceInfo.isMobile ? (
                        /* MOBILE FLOW: Option A (Pay On This Mobile via UPI Intent) + Optional QR + Option B (Cashfree) */
                        <div className="rounded-xl border border-cyan-500/45 bg-gradient-to-br from-[#06142a] via-[#071124] to-[#0b132b] p-4 space-y-4">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-2">
                              <Smartphone className="h-4 w-4 text-cyan-400" />
                              <span className="text-xs font-mono font-bold uppercase tracking-wider text-cyan-300">
                                {L(
                                  'Option A · Pay On This Mobile (Direct UPI App Intent)',
                                  'ಆಯ್ಕೆ A · ಈ ಮೊಬೈಲ್‌ನಲ್ಲಿ ಪಾವತಿಸಿ (ನೇರ UPI ಆ್ಯಪ್ ಇಂಟೆಂಟ್)',
                                  'विकल्प A · इस मोबाइल पर भुगतान करें (डायरेक्ट UPI ऐप इंटेंट)'
                                )}
                              </span>
                            </div>
                            <span className="rounded-md border border-emerald-500/40 bg-emerald-950/50 px-2 py-0.5 text-[10px] font-mono font-bold text-emerald-200">
                              {L(
                                'UPI PIN Entered Only Inside Official UPI App',
                                'ಅಧಿಕೃತ UPI ಆ್ಯಪ್ ಒಳಗೆ ಮಾತ್ರ UPI PIN ನಮೂದಿಸಿ',
                                'UPI PIN केवल आधिकारिक UPI ऐप के अंदर दर्ज होता है'
                              )}
                            </span>
                          </div>

                          <p className="text-xs text-slate-300 leading-relaxed">
                            {L('Tap an installed UPI app below to launch directly via ', 'ಕೆಳಗಿನ ಸ್ಥಾಪಿಸಿದ UPI ಆ್ಯಪ್ ಟ್ಯಾಪ್ ಮಾಡಿ ನೇರವಾಗಿ ', 'नीचे इंस्टॉल किए गए UPI ऐप पर टैप करें और प्राप्तकर्ता (')}
                            <code className="text-cyan-300">upi://pay</code>
                            {L(' with recipient (', ' ಮೂಲಕ ಸ್ವೀಕರಿಸುವವರು (', ') के साथ सीधे ')}
                            <strong className="font-mono text-cyan-300">
                              {upiUriResult?.ok ? upiUriResult.upiId : analysis.effectiveVpa || analysis.upiId}
                            </strong>
                            {')'}
                            {upiUriResult?.ok && upiUriResult.payeeName
                              ? `, ${L('name', 'ಹೆಸರು', 'नाम')} (${upiUriResult.payeeName}),`
                              : ''}
                            {L(' and amount (', ' ಮತ್ತು ಮೊತ್ತ (', ' और राशि (')}
                            <strong>₹{analysis.amount.toLocaleString('en-IN')}</strong>
                            {L(') prefilled. Authorize using your UPI PIN ', ') ಪೂರ್ವ-ಭರ್ತಿಯೊಂದಿಗೆ ತೆರೆಯಿರಿ. ', ') पहले से भरी हुई पाएं। अपना UPI PIN ')}
                            <strong>
                              {L(
                                'only inside that official app',
                                'ಆ ಅಧಿಕೃತ ಆ್ಯಪ್ ಒಳಗೆ ಮಾತ್ರ ನಿಮ್ಮ UPI PIN ನಮೂದಿಸಿ',
                                'केवल उसी आधिकारिक ऐप के अंदर'
                              )}
                            </strong>
                            {L('.', '.', ' दर्ज करके अधिकृत करें।')}
                          </p>

                          {supportedAppLinks.length > 0 && upiUriResult?.ok ? (
                            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                              {supportedAppLinks
                                .filter((app) => app.supportedOnPlatform)
                                .map((app) => (
                                  <a
                                    key={app.id}
                                    href={app.uri}
                                    onClick={(e) => handleMobileUpiAppClick(app, e)}
                                    className="rounded-xl border border-cyan-500/50 bg-cyan-950/40 hover:bg-cyan-900/55 hover:border-cyan-400 px-3 py-2.5 text-xs font-bold text-white shadow transition-all cursor-pointer flex items-center justify-between gap-1.5"
                                  >
                                    <span>{app.label}</span>
                                    <ArrowUpRight className="h-4 w-4 text-cyan-300 shrink-0" />
                                  </a>
                                ))}
                            </div>
                          ) : (
                            upiUriResult &&
                            !upiUriResult.ok && (
                              <div className="rounded-lg border border-rose-500/40 bg-rose-950/30 p-3 text-xs text-rose-200">
                                {upiUriResult.error}
                              </div>
                            )
                          )}

                          {deviceInfo.isInIframe && typeof window !== 'undefined' && (
                            <div className="rounded-lg border border-amber-500/40 bg-amber-950/25 px-3 py-2.5 text-[11px] text-amber-100 flex flex-wrap items-center justify-between gap-2">
                              <span>
                                {L(
                                  'Embedded frame detected: if your mobile browser blocks upi:// intents inside an iframe, open FinShield directly in your browser tab first:',
                                  'ಎಂಬೆಡೆಡ್ ಫ್ರೇಮ್ ಪತ್ತೆಯಾಗಿದೆ: ನಿಮ್ಮ ಮೊಬೈಲ್ ಬ್ರೌಸರ್ iframe ಒಳಗೆ upi:// ಇಂಟೆಂಟ್‌ಗಳನ್ನು ನಿರ್ಬಂಧಿಸಿದರೆ, ಮೊದಲು FinShield ಅನ್ನು ನೇರ ಬ್ರೌಸರ್ ಟ್ಯಾಬ್‌ನಲ್ಲಿ ತೆರೆಯಿರಿ:',
                                  'एम्बेडेड फ़्रेम मिला: यदि आपका मोबाइल ब्राउज़र iframe में upi:// इंटेंट रोकता है, तो पहले FinShield को सीधे ब्राउज़र टैब में खोलें:'
                                )}
                              </span>
                              <a
                                href={window.location.href}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="rounded-lg border border-amber-400/50 bg-amber-900/50 px-2.5 py-1 font-mono font-bold text-white hover:bg-amber-800/70 inline-flex items-center gap-1"
                              >
                                <ExternalLink className="h-3 w-3" />
                                <span>{L('Open Outside Frame', 'ಫ್ರೇಮ್ ಹೊರಗೆ ತೆರೆಯಿರಿ', 'फ़्रेम के बाहर खोलें')}</span>
                              </a>
                            </div>
                          )}

                          {externalUpiMessage && (
                            <div
                              className={`rounded-lg border p-3 text-xs flex items-start gap-2 ${
                                externalUpiState === 'returned_unconfirmed'
                                  ? 'border-amber-500/55 bg-amber-950/35 text-amber-100'
                                  : externalUpiState === 'launching' || externalUpiState === 'in_external_app'
                                    ? 'border-cyan-500/40 bg-cyan-950/25 text-cyan-200'
                                    : 'border-rose-500/45 bg-rose-950/30 text-rose-200'
                              }`}
                            >
                              {externalUpiState === 'returned_unconfirmed' ? (
                                <Clock className="h-4 w-4 text-amber-400 shrink-0 mt-0.5" />
                              ) : externalUpiState === 'launching' || externalUpiState === 'in_external_app' ? (
                                <Loader2 className="h-4 w-4 text-cyan-400 animate-spin shrink-0 mt-0.5" />
                              ) : (
                                <AlertTriangle className="h-4 w-4 text-rose-400 shrink-0 mt-0.5" />
                              )}
                              <span>{externalUpiMessage}</span>
                            </div>
                          )}

                          {(externalUpiState === 'in_external_app' ||
                            externalUpiState === 'returned_unconfirmed') &&
                            (activeDirectIntentContext || latestExecutionResult) && (
                              <div className="rounded-xl border border-purple-500/40 bg-[#040814] p-3.5 space-y-2.5 text-xs">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <span className="font-mono font-bold text-purple-300 uppercase">
                                    {L(
                                      `${localizeAppLabel(selectedMobileAppLabel)} Return Status (Unverified)`,
                                      `${localizeAppLabel(selectedMobileAppLabel)} ಹಿಂತಿರುಗುವ ಸ್ಥಿತಿ (ಪರಿಶೀಲಿಸಿಲ್ಲ)`,
                                      `${localizeAppLabel(selectedMobileAppLabel)} वापसी स्थिति (असत्यापित)`
                                    )}
                                  </span>
                                  <span className="rounded border border-amber-500/40 bg-amber-950/40 px-2 py-0.5 text-[10px] font-mono text-amber-200">
                                    {L('Launch ≠ Confirmed Settlement', 'ಆ್ಯಪ್ ತೆರೆಯುವುದು ≠ ಪಾವತಿ ದೃಢೀಕರಣ', 'लॉन्च ≠ पुष्ट भुगतान')}
                                  </span>
                                </div>
                                <p className="text-[11px] text-slate-300 leading-relaxed">
                                  {L(
                                    'Consumer UPI apps do not send settlement webhooks back to websites for direct upi://pay intents. Check your UPI app receipt and log the status below (marked Pending Verification until confirmed inside your UPI app).',
                                    'ಗ್ರಾಹಕ UPI ಆ್ಯಪ್‌ಗಳು ನೇರ upi://pay ಇಂಟೆಂಟ್‌ಗಳಿಗೆ ವೆಬ್‌ಸೈಟ್‌ಗೆ ಪಾವತಿ ವೆಬ್‌ಹುಕ್ ಕಳುಹಿಸುವುದಿಲ್ಲ. ನಿಮ್ಮ UPI ಆ್ಯಪ್ ರಸೀದಿ ಪರಿಶೀಲಿಸಿ ಕೆಳಗೆ ಸ್ಥಿತಿಯನ್ನು ದಾಖಲಿಸಿ.',
                                    'उपभोक्ता UPI ऐप डायरेक्ट upi://pay इंटेंट के लिए वेबसाइट पर भुगतान वेबहुक नहीं भेजते। अपनी UPI ऐप रसीद जांचें और नीचे स्थिति दर्ज करें।'
                                  )}
                                </p>
                                <div className="flex flex-col sm:flex-row gap-2">
                                  <input
                                    type="text"
                                    value={mobileReturnUtrInput}
                                    onChange={(e) => setMobileReturnUtrInput(e.target.value)}
                                    placeholder={L(
                                      '12-digit UTR / Ref from UPI app',
                                      'UPI ಆ್ಯಪ್‌ನಿಂದ 12-ಅಂಕಿಯ UTR / ಉಲ್ಲೇಖ',
                                      'UPI ऐप से 12-अंकों का UTR / रेफ'
                                    )}
                                    className="flex-1 min-w-0 min-h-[44px] sm:min-h-0 rounded-lg border border-slate-700 bg-[#050a17] px-3 py-2 sm:py-1.5 text-base sm:text-xs font-mono text-white placeholder-slate-500 focus:border-cyan-500 focus:outline-none"
                                  />
                                  <button
                                    type="button"
                                    disabled={directIntentStatusUpdating}
                                    onClick={() => handleConfirmDirectIntentOutcome('Pending Verification')}
                                    className="min-h-[44px] sm:min-h-0 rounded-lg border border-amber-500/50 bg-amber-950/50 px-3 py-2 sm:py-1.5 font-bold text-amber-200 hover:text-white cursor-pointer disabled:opacity-50"
                                  >
                                    {L(
                                      'Paid in App (Pending Verification)',
                                      'ಆ್ಯಪ್‌ನಲ್ಲಿ ಪಾವತಿಸಲಾಗಿದೆ (ಪರಿಶೀಲನೆ ಬಾಕಿ)',
                                      'ऐप में भुगतान किया (सत्यापन लंबित)'
                                    )}
                                  </button>
                                  <button
                                    type="button"
                                    disabled={directIntentStatusUpdating}
                                    onClick={() => handleConfirmDirectIntentOutcome('Failed')}
                                    className="min-h-[44px] sm:min-h-0 rounded-lg border border-rose-500/50 bg-rose-950/50 px-3 py-2 sm:py-1.5 font-bold text-rose-200 hover:text-white cursor-pointer disabled:opacity-50"
                                  >
                                    {L('Failed', 'ವಿಫಲವಾಗಿದೆ', 'विफल')}
                                  </button>
                                  <button
                                    type="button"
                                    disabled={directIntentStatusUpdating}
                                    onClick={() => handleConfirmDirectIntentOutcome('Cancelled')}
                                    className="min-h-[44px] sm:min-h-0 rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 sm:py-1.5 font-bold text-slate-200 hover:text-white cursor-pointer disabled:opacity-50"
                                  >
                                    {L('Cancelled', 'ರದ್ದುಗೊಂಡಿದೆ', 'रद्द')}
                                  </button>
                                </div>
                                {directIntentReturnError && (
                                  <div className="text-xs text-rose-300">{directIntentReturnError}</div>
                                )}
                              </div>
                            )}

                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <button
                              type="button"
                              onClick={() => setShowQrFallbackOnMobile((v) => !v)}
                              className="text-[11px] font-mono text-cyan-300 hover:text-white underline underline-offset-2 cursor-pointer"
                            >
                              {showQrFallbackOnMobile
                                ? L(
                                    'Hide Scan-to-Pay QR & Copy URI',
                                    'ಸ್ಕ್ಯಾನ್-ಟು-ಪೇ QR ಮತ್ತು ನಕಲು URI ಮರೆಮಾಡಿ',
                                    'स्कैन-टू-पे QR और कॉपी URI छिपाएँ'
                                  )
                                : L(
                                    'Pay from another phone? Show Scan-to-Pay QR & Copy URI',
                                    'ಬೇರೆ ಫೋನ್‌ನಿಂದ ಪಾವತಿಸುವಿರಾ? ಸ್ಕ್ಯಾನ್-ಟು-ಪೇ QR ತೋರಿಸಿ',
                                    'दूसरे फ़ोन से भुगतान करें? स्कैन-टू-पे QR और URI दिखाएँ'
                                  )}
                            </button>
                          </div>

                          {showQrFallbackOnMobile && upiUriResult?.ok && (
                            <div className="rounded-xl border border-slate-800 bg-[#040814] p-3.5 flex flex-col sm:flex-row items-center gap-4">
                              <div className="shrink-0 flex flex-col items-center gap-1.5">
                                {upiQrDataUrl ? (
                                  <div className="rounded-xl bg-white p-2 shadow-md">
                                    <img
                                      src={upiQrDataUrl}
                                      alt={`UPI Payment QR for ${upiUriResult.upiId}`}
                                      className="h-36 w-36 block"
                                    />
                                  </div>
                                ) : upiQrError ? (
                                  <div className="h-36 w-36 rounded-xl border border-rose-500/40 bg-rose-950/20 p-3 flex items-center justify-center text-center text-[11px] text-rose-200">
                                    {L(
                                      'Unable to render UPI payment QR image locally.',
                                      'ಸ್ಥಳೀಯವಾಗಿ UPI ಪಾವತಿ QR ಚಿತ್ರವನ್ನು ರಚಿಸಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ.',
                                      'स्थानीय रूप से UPI भुगतान QR छवि रेंडर करने में असमर्थ।'
                                    )}
                                  </div>
                                ) : (
                                  <div className="h-36 w-36 rounded-xl border border-slate-800 bg-slate-900 flex items-center justify-center">
                                    <Loader2 className="h-6 w-6 text-cyan-400 animate-spin" />
                                  </div>
                                )}
                                <span className="text-[10px] font-mono text-slate-400">
                                  {L('UPI QR (GPay / PhonePe / Paytm)', 'UPI QR (GPay / PhonePe / Paytm)', 'UPI QR (GPay / PhonePe / Paytm)')}
                                </span>
                              </div>
                              <div className="flex-1 w-full space-y-2 text-xs">
                                <div className="rounded-lg border border-slate-800 bg-[#02050d] px-2.5 py-1.5 font-mono text-[11px] text-slate-300 break-all select-all">
                                  {upiUriResult.uri}
                                </div>
                                <div className="flex flex-wrap gap-2">
                                  <button
                                    type="button"
                                    onClick={() => handleCopyUpiText(upiUriResult.upiId, 'vpa')}
                                    className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-[11px] font-mono font-bold text-slate-200 hover:border-cyan-400 hover:text-white cursor-pointer flex items-center gap-1.5"
                                  >
                                    {copiedUpiField === 'vpa' ? (
                                      <Check className="h-3.5 w-3.5 text-emerald-400" />
                                    ) : (
                                      <Copy className="h-3.5 w-3.5 text-cyan-400" />
                                    )}
                                    <span>
                                      {copiedUpiField === 'vpa'
                                        ? L('UPI ID Copied', 'UPI ID ನಕಲಿಸಲಾಗಿದೆ', 'UPI ID कॉपी किया गया')
                                        : L('Copy UPI ID', 'UPI ID ನಕಲಿಸಿ', 'UPI ID कॉपी करें')}
                                    </span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleUpdateExternalQrOutcome('Pending Verification')}
                                    disabled={externalQrUpdating}
                                    className="rounded-lg border border-amber-500/40 bg-amber-950/35 px-2.5 py-1.5 text-[11px] font-mono font-bold text-amber-200 hover:text-white cursor-pointer disabled:opacity-50"
                                  >
                                    {L(
                                      'Log Scanned · Pending Verification',
                                      'ಸ್ಕ್ಯಾನ್ ದಾಖಲಿಸಿ · ಪರಿಶೀಲನೆ ಬಾಕಿ',
                                      'स्कैन लॉग करें · सत्यापन लंबित'
                                    )}
                                  </button>
                                </div>
                              </div>
                            </div>
                          )}
                        </div>
                      ) : (
                        /* LAPTOP & DESKTOP FLOW: Option A (Dynamic UPI QR generated on Proceed to Pay) + Collapsible Handoff */
                        <div className="rounded-xl border border-cyan-500/45 bg-gradient-to-br from-[#06142a] via-[#071124] to-[#0b132b] p-4 space-y-4">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-2">
                              <Monitor className="h-4 w-4 text-cyan-400 shrink-0" />
                              <span className="text-xs font-mono font-bold uppercase tracking-wider text-cyan-300">
                                {L(
                                  'Option A · Desktop-to-Mobile UPI QR Payment',
                                  'ಆಯ್ಕೆ A · ಡೆಸ್ಕ್‌ಟಾಪ್‌ನಿಂದ ಮೊಬೈಲ್‌ಗೆ UPI QR ಪಾವತಿ',
                                  'विकल्प A · डेस्कटॉप-से-मोबाइल UPI QR भुगतान'
                                )}
                              </span>
                            </div>
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="rounded-md border border-cyan-500/40 bg-cyan-950/50 px-2 py-0.5 text-[10px] font-mono font-bold text-cyan-200">
                                {L('Desktop Detected', 'ಡೆಸ್ಕ್‌ಟಾಪ್ ಪತ್ತೆಯಾಗಿದೆ', 'डेस्कटॉप पहचाना गया')}
                              </span>
                              <span
                                className={`rounded-md px-2 py-0.5 text-[10px] font-mono font-bold border ${
                                  qrStatusCheckResult?.verified
                                    ? 'border-emerald-500/50 bg-emerald-950/50 text-emerald-200'
                                    : qrStatusCheckResult?.statusCode === 'failed' ||
                                        qrStatusCheckResult?.statusCode === 'cancelled'
                                      ? 'border-rose-500/50 bg-rose-950/50 text-rose-200'
                                      : 'border-amber-500/50 bg-amber-950/50 text-amber-200'
                                }`}
                              >
                                {L('Status:', 'ಸ್ಥಿತಿ:', 'स्थिति:')}{' '}
                                {qrStatusCheckResult?.statusCode === 'verified_success'
                                  ? L('Successful (Verified)', 'ಯಶಸ್ವಿ (ಪರಿಶೀಲಿತ)', 'सफल (सत्यापित)')
                                  : qrStatusCheckResult?.statusCode === 'failed'
                                    ? L('Failed', 'ವಿಫಲವಾಗಿದೆ', 'विफल')
                                    : qrStatusCheckResult?.statusCode === 'cancelled'
                                      ? L('Cancelled', 'ರದ್ದುಗೊಂಡಿದೆ', 'रद्द')
                                      : L('Pending / Unverified', 'ಬಾಕಿ / ಪರಿಶೀಲಿಸಿಲ್ಲ', 'लंबित / असत्यापित')}
                              </span>
                            </div>
                          </div>

                          {upiUriResult?.ok ? (
                            <div className="rounded-xl border border-cyan-500/30 bg-[#040a18] p-4 space-y-4">
                              <div className="flex flex-col sm:flex-row items-center sm:items-start gap-5">
                                <div className="shrink-0 flex flex-col items-center gap-2 max-w-full sm:w-52">
                                  {upiQrDataUrl ? (
                                    <div className="rounded-2xl bg-white p-2.5 sm:p-3 shadow-[0_0_24px_rgba(6,182,212,0.2)] max-w-full">
                                      <img
                                        src={upiQrDataUrl}
                                        alt={L(
                                          `Dynamic UPI Payment QR for ${upiUriResult.upiId}`,
                                          `${upiUriResult.upiId} ಗಾಗಿ ಡೈನಾಮಿಕ್ UPI ಪಾವತಿ QR`,
                                          `${upiUriResult.upiId} के लिए डायनामिक UPI भुगतान QR`
                                        )}
                                        className="w-40 h-40 sm:h-44 sm:w-44 max-w-full block"
                                      />
                                    </div>
                                  ) : upiQrError ? (
                                    <div className="w-40 h-40 sm:h-44 sm:w-44 max-w-full rounded-xl border border-rose-500/40 bg-rose-950/20 p-3 flex items-center justify-center text-center text-xs text-rose-200">
                                      {L(
                                        'Unable to render UPI payment QR image locally.',
                                        'ಸ್ಥಳೀಯವಾಗಿ UPI ಪಾವತಿ QR ಚಿತ್ರವನ್ನು ರಚಿಸಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ.',
                                        'स्थानीय रूप से UPI भुगतान QR छवि रेंडर करने में असमर्थ।'
                                      )}
                                    </div>
                                  ) : (
                                    <div className="w-40 h-40 sm:h-44 sm:w-44 max-w-full rounded-xl border border-slate-800 bg-slate-900 flex items-center justify-center">
                                      <Loader2 className="h-6 w-6 text-cyan-400 animate-spin" />
                                    </div>
                                  )}
                                  <p className="text-xs font-semibold text-cyan-200 text-center leading-snug">
                                    {L(
                                      'Scan using Google Pay, PhonePe or another supported UPI app.',
                                      'Google Pay, PhonePe ಅಥವಾ ಬೆಂಬಲಿತ UPI ಆ್ಯಪ್ ಬಳಸಿ ಸ್ಕ್ಯಾನ್ ಮಾಡಿ.',
                                      'Google Pay, PhonePe या किसी अन्य समर्थित UPI ऐप से स्कैन करें।'
                                    )}
                                  </p>
                                  {qrGeneratedAtMs !== null && (
                                    <span className="text-[10px] font-mono text-slate-400 text-center">
                                      {L('Generated at', 'ರಚಿಸಿದ ಸಮಯ', 'जनरेट समय')}{' '}
                                      {formatTimeOnlyIST(qrGeneratedAtMs, dateLocale)}
                                    </span>
                                  )}
                                </div>

                                <div className="flex-1 w-full min-w-0 space-y-3 text-xs">
                                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-xl border border-slate-800 bg-[#020611] p-3">
                                    <div className="min-w-0">
                                      <span className="text-[10px] font-mono uppercase text-slate-400 block">
                                        {L('Recipient Name', 'ಸ್ವೀಕರಿಸುವವರ ಹೆಸರು', 'प्राप्तकर्ता का नाम')} (
                                        {upiUriResult.payeeNameSource === 'confirmed'
                                          ? L('Confirmed', 'ದೃಢೀಕೃತ', 'पुष्ट')
                                          : L('From VPA', 'VPA ನಿಂದ', 'VPA से')}
                                        )
                                      </span>
                                      <span className="font-bold text-white text-sm break-words">
                                        {upiUriResult.payeeName}
                                      </span>
                                    </div>
                                    <div className="min-w-0">
                                      <span className="text-[10px] font-mono uppercase text-slate-400 block">
                                        {L('Confirmed Amount (INR)', 'ದೃಢೀಕೃತ ಮೊತ್ತ (INR)', 'पुष्ट राशि (INR)')}
                                      </span>
                                      <span className="font-mono font-black text-cyan-300 text-base">
                                        ₹{analysis.amount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                                      </span>
                                    </div>
                                    <div className="min-w-0">
                                      <span className="text-[10px] font-mono uppercase text-slate-400 block">
                                        {L('Recipient UPI ID (pa)', 'ಸ್ವೀಕರಿಸುವವರ UPI ID (pa)', 'प्राप्तकर्ता UPI ID (pa)')}
                                      </span>
                                      <span className="font-mono font-bold text-cyan-200 break-all">
                                        {upiUriResult.upiId}
                                      </span>
                                    </div>
                                    <div className="min-w-0">
                                      <span className="text-[10px] font-mono uppercase text-slate-400 block">
                                        {L('Reference (tr)', 'ಉಲ್ಲೇಖ (tr)', 'संदर्भ (tr)')}
                                        {analysis.transactionNote ? L(' & Note', ' ಮತ್ತು ಟಿಪ್ಪಣಿ', ' व नोट') : ''}
                                      </span>
                                      <span className="font-mono text-slate-300 break-all">
                                        {upiUriResult.transactionRef}
                                        {analysis.transactionNote ? ` · ${analysis.transactionNote}` : ''}
                                      </span>
                                    </div>
                                  </div>

                                  <div className="flex flex-wrap items-center gap-2">
                                    <button
                                      type="button"
                                      onClick={handleRefreshDesktopQr}
                                      className="min-h-[40px] sm:min-h-0 rounded-lg border border-cyan-500/50 bg-cyan-950/55 px-3 py-2 text-xs font-mono font-bold text-cyan-200 hover:border-cyan-400 hover:text-white cursor-pointer flex items-center gap-1.5"
                                    >
                                      <RefreshCw className="h-3.5 w-3.5 text-cyan-300" />
                                      <span>{L('Refresh / Regenerate QR', 'QR ರಿಫ್ರೆಶ್ / ಮರುರಚಿಸಿ', 'QR रीफ़्रेश / पुनः जनरेट करें')}</span>
                                    </button>

                                    <button
                                      type="button"
                                      onClick={() => void handleCheckQrPaymentStatus()}
                                      disabled={isCheckingQrStatus}
                                      className="min-h-[40px] sm:min-h-0 rounded-lg border border-amber-500/50 bg-amber-950/45 px-3 py-2 text-xs font-mono font-bold text-amber-200 hover:border-amber-400 hover:text-white cursor-pointer flex items-center gap-1.5 disabled:opacity-50"
                                    >
                                      {isCheckingQrStatus ? (
                                        <Loader2 className="h-3.5 w-3.5 animate-spin text-amber-300" />
                                      ) : (
                                        <Clock className="h-3.5 w-3.5 text-amber-300" />
                                      )}
                                      <span>
                                        {isCheckingQrStatus
                                          ? L('Checking Backend...', 'ಬ್ಯಾಕೆಂಡ್ ಪರಿಶೀಲಿಸಲಾಗುತ್ತಿದೆ...', 'बैकएंड जांच हो रही है...')
                                          : L('Check Payment Status', 'ಪಾವತಿ ಸ್ಥಿತಿ ಪರಿಶೀಲಿಸಿ', 'भुगतान स्थिति जांचें')}
                                      </span>
                                    </button>

                                    <button
                                      type="button"
                                      onClick={() => handleCopyUpiText(upiUriResult.upiId, 'vpa')}
                                      className="min-h-[40px] sm:min-h-0 rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-mono font-bold text-slate-200 hover:border-cyan-400 hover:text-white cursor-pointer flex items-center gap-1.5"
                                    >
                                      {copiedUpiField === 'vpa' ? (
                                        <Check className="h-3.5 w-3.5 text-emerald-400" />
                                      ) : (
                                        <Copy className="h-3.5 w-3.5 text-cyan-400" />
                                      )}
                                      <span>
                                        {copiedUpiField === 'vpa'
                                          ? L('UPI ID Copied', 'UPI ID ನಕಲಿಸಲಾಗಿದೆ', 'UPI ID कॉपी किया गया')
                                          : L('Copy UPI ID', 'UPI ID ನಕಲಿಸಿ', 'UPI ID कॉपी करें')}
                                      </span>
                                    </button>

                                    <button
                                      type="button"
                                      onClick={() => handleCopyUpiText(upiUriResult.uri, 'uri')}
                                      className="min-h-[40px] sm:min-h-0 rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-mono font-bold text-slate-200 hover:border-cyan-400 hover:text-white cursor-pointer flex items-center gap-1.5"
                                    >
                                      {copiedUpiField === 'uri' ? (
                                        <Check className="h-3.5 w-3.5 text-emerald-400" />
                                      ) : (
                                        <Copy className="h-3.5 w-3.5 text-cyan-400" />
                                      )}
                                      <span>
                                        {copiedUpiField === 'uri'
                                          ? L('URI Copied', 'URI ನಕಲಿಸಲಾಗಿದೆ', 'URI कॉपी किया गया')
                                          : L('Copy UPI URI', 'UPI URI ನಕಲಿಸಿ', 'UPI URI कॉपी करें')}
                                      </span>
                                    </button>
                                  </div>

                                  {qrStatusCheckResult && (
                                    <div
                                      className={`rounded-xl border p-3 text-xs space-y-1 ${
                                        qrStatusCheckResult.verified
                                          ? 'border-emerald-500/50 bg-emerald-950/35 text-emerald-100'
                                          : qrStatusCheckResult.statusCode === 'failed' ||
                                              qrStatusCheckResult.statusCode === 'cancelled'
                                            ? 'border-rose-500/50 bg-rose-950/35 text-rose-100'
                                            : 'border-amber-500/55 bg-amber-950/35 text-amber-100'
                                      }`}
                                    >
                                      <div className="flex flex-wrap items-center justify-between gap-2 font-mono font-bold">
                                        <span>
                                          {L('Payment Status:', 'ಪಾವತಿ ಸ್ಥಿತಿ:', 'भुगतान स्थिति:')}{' '}
                                          {qrStatusCheckResult.statusCode === 'verified_success'
                                            ? L('Successful (Verified)', 'ಯಶಸ್ವಿ (ಪರಿಶೀಲಿತ)', 'सफल (सत्यापित)')
                                            : qrStatusCheckResult.statusCode === 'failed'
                                              ? L('Failed', 'ವಿಫಲವಾಗಿದೆ', 'विफल')
                                              : qrStatusCheckResult.statusCode === 'cancelled'
                                                ? L('Cancelled', 'ರದ್ದುಗೊಂಡಿದೆ', 'रद्द')
                                                : L('Pending / Unverified', 'ಬಾಕಿ / ಪರಿಶೀಲಿಸಿಲ್ಲ', 'लंबित / असत्यापित')}
                                        </span>
                                        <span className="text-[10px] opacity-80">
                                          {L('Checked at', 'ಪರಿಶೀಲಿಸಿದ ಸಮಯ', 'जांच का समय')}{' '}
                                          {formatTimeOnlyIST(qrStatusCheckResult.checkedAtMs, dateLocale)}
                                        </span>
                                      </div>
                                      <p className="text-[11px] leading-relaxed opacity-95">
                                        {qrStatusCheckResult.messageType === 'server' && qrStatusCheckResult.message
                                          ? qrStatusCheckResult.message
                                          : qrStatusCheckResult.messageType === 'verified_default'
                                            ? L(
                                                'Server payment verification confirmed payment success.',
                                                'ಸರ್ವರ್ ಪಾವತಿ ಪರಿಶೀಲನೆಯು ಪಾವತಿ ಯಶಸ್ಸನ್ನು ದೃಢಪಡಿಸಿದೆ.',
                                                'सर्वर भुगतान सत्यापन ने भुगतान की सफलता की पुष्टि की।'
                                              )
                                            : qrStatusCheckResult.messageType === 'marked_status'
                                              ? L(
                                                  `Payment record ${qrStatusCheckResult.recordId || ''} is marked ${qrStatusCheckResult.statusCode === 'failed' ? 'Failed' : 'Cancelled'}.`,
                                                  `ಪಾವತಿ ದಾಖಲೆ ${qrStatusCheckResult.recordId || ''} ಅನ್ನು ${qrStatusCheckResult.statusCode === 'failed' ? 'ವಿಫಲವಾಗಿದೆ' : 'ರದ್ದುಗೊಂಡಿದೆ'} ಎಂದು ಗುರುತಿಸಲಾಗಿದೆ.`,
                                                  `भुगतान रिकॉर्ड ${qrStatusCheckResult.recordId || ''} को ${qrStatusCheckResult.statusCode === 'failed' ? 'विफल' : 'रद्द'} के रूप में चिह्नित किया गया है।`
                                                )
                                              : qrStatusCheckResult.messageType === 'error_default'
                                                ? L(
                                                    'Unable to reach backend verification right now. Status remains Pending / Unverified.',
                                                    'ಈಗ ಬ್ಯಾಕೆಂಡ್ ಪರಿಶೀಲನೆಯನ್ನು ತಲುಪಲು ಸಾಧ್ಯವಾಗುತ್ತಿಲ್ಲ. ಸ್ಥಿತಿಯು ಬಾಕಿ / ಪರಿಶೀಲಿಸಿಲ್ಲ ಎಂದೇ ಉಳಿದಿದೆ.',
                                                    'अभी बैकएंड सत्यापन से संपर्क नहीं हो पा रहा है। स्थिति लंबित / असत्यापित बनी हुई है।'
                                                  )
                                                : L(
                                                    'Pending / Unverified: No gateway settlement webhook or verified bank confirmation has been received yet. Direct UPI QR payments stay Pending / Unverified on FinShield until you complete a gateway-verified checkout or record your UTR reference.',
                                                    'ಬಾಕಿ / ಪರಿಶೀಲಿಸಿಲ್ಲ: ಇನ್ನೂ ಯಾವುದೇ ಗೇಟ್‌ವೇ ವೆಬ್‌ಹುಕ್ ಅಥವಾ ಬ್ಯಾಂಕ್ ದೃಢೀಕರಣ ಬಂದಿಲ್ಲ. ನೀವು ಗೇಟ್‌ವೇ-ಪರಿಶೀಲಿತ ಚೆಕ್‌ಔಟ್ ಪೂರ್ಣಗೊಳಿಸುವವರೆಗೆ ಅಥವಾ UTR ಉಲ್ಲೇಖ ದಾಖಲಿಸುವವರೆಗೆ ನೇರ UPI QR ಪಾವತಿಗಳು ಬಾಕಿ / ಪರಿಶೀಲಿಸಿಲ್ಲ ಎಂದೇ ಇರುತ್ತವೆ.',
                                                    'लंबित / असत्यापित: अभी तक कोई गेटवे निपटान वेबहुक या सत्यापित बैंक पुष्टि प्राप्त नहीं हुई है। जब तक आप गेटवे-सत्यापित चेकआउट पूरा नहीं करते या UTR दर्ज नहीं करते, प्रत्यक्ष UPI QR भुगतान लंबित / असत्यापित रहते हैं।'
                                                  )}
                                      </p>
                                    </div>
                                  )}

                                  <div className="rounded-lg border border-amber-500/40 bg-amber-950/25 p-2.5 text-[11px] text-amber-100 leading-relaxed">
                                    <strong>{L('Verification Policy:', 'ಪರಿಶೀಲನಾ ನೀತಿ:', 'सत्यापन नीति:')}</strong>{' '}
                                    {L(
                                      'Payment stays Pending / Unverified until the backend receives genuine confirmation from a supported payment gateway (e.g., Cashfree). Scanning this QR or opening Google Pay, PhonePe, or Paytm never marks a payment Successful automatically.',
                                      'ಬೆಂಬಲಿತ ಪಾವತಿ ಗೇಟ್‌ವೇ (ಉದಾ., Cashfree) ಯಿಂದ ಬ್ಯಾಕೆಂಡ್ ನೈಜ ದೃಢೀಕರಣವನ್ನು ಪಡೆಯುವವರೆಗೆ ಪಾವತಿಯು ಬಾಕಿ / ಪರಿಶೀಲಿಸಿಲ್ಲ ಎಂದೇ ಇರುತ್ತದೆ. ಈ QR ಸ್ಕ್ಯಾನ್ ಮಾಡುವುದರಿಂದ ಪಾವತಿ ಸ್ವಯಂಚಾಲಿತವಾಗಿ ಯಶಸ್ವಿ ಆಗುವುದಿಲ್ಲ.',
                                      'जब तक बैकएंड को समर्थित भुगतान गेटवे (जैसे Cashfree) से वास्तविक पुष्टि नहीं मिलती, तब तक भुगतान लंबित / असत्यापित रहता है। इस QR को स्कैन करने से भुगतान अपने आप सफल चिह्नित नहीं होता।'
                                    )}
                                  </div>
                                </div>
                              </div>

                              {/* External QR Outcome Logger (Never self-asserts Successful) */}
                              <div className="rounded-xl border border-slate-800 bg-[#030712] p-3 space-y-2.5 text-xs">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <span className="font-mono font-bold text-slate-200 uppercase">
                                    {L(
                                      'Log UPI QR Payment Outcome (External · Unverified)',
                                      'UPI QR ಪಾವತಿ ಫಲಿತಾಂಶ ದಾಖಲಿಸಿ (ಬಾಹ್ಯ · ಪರಿಶೀಲಿಸಿಲ್ಲ)',
                                      'UPI QR भुगतान परिणाम लॉग करें (बाहरी · असत्यापित)'
                                    )}
                                  </span>
                                  <span className="text-[10px] font-mono text-amber-300">
                                    {L(
                                      'External QR cannot be bank-verified automatically',
                                      'ಬಾಹ್ಯ QR ಅನ್ನು ಸ್ವಯಂಚಾಲಿತವಾಗಿ ಬ್ಯಾಂಕ್-ಪರಿಶೀಲಿಸಲು ಸಾಧ್ಯವಿಲ್ಲ',
                                      'बाहरी QR को स्वचालित रूप से बैंक-सत्यापित नहीं किया जा सकता'
                                    )}
                                  </span>
                                </div>
                                <div className="flex flex-col sm:flex-row gap-2">
                                  <input
                                    type="text"
                                    value={externalQrUtrInput}
                                    onChange={(e) => setExternalQrUtrInput(e.target.value)}
                                    placeholder={L(
                                      'Optional 12-digit UTR / Ref from phone app',
                                      'ಫೋನ್ ಆ್ಯಪ್‌ನಿಂದ ಐಚ್ಛಿಕ 12-ಅಂಕಿಯ UTR / ಉಲ್ಲೇಖ',
                                      'फ़ोन ऐप से वैकल्पिक 12-अंकों का UTR / रेफ'
                                    )}
                                    className="flex-1 min-w-0 min-h-[44px] sm:min-h-0 rounded-lg border border-slate-700 bg-[#050a17] px-3 py-2 text-base sm:text-xs font-mono text-white placeholder-slate-500 focus:border-cyan-500 focus:outline-none"
                                  />
                                  <button
                                    type="button"
                                    disabled={externalQrUpdating}
                                    onClick={() => handleUpdateExternalQrOutcome('Pending Verification')}
                                    className="min-h-[44px] sm:min-h-0 rounded-lg border border-amber-500/50 bg-amber-950/50 px-3 py-2 font-bold text-amber-200 hover:text-white cursor-pointer disabled:opacity-50"
                                  >
                                    {L(
                                      'I Scanned & Paid (Pending Verification)',
                                      'ಸ್ಕ್ಯಾನ್ ಮಾಡಿ ಪಾವತಿಸಿದೆ (ಪರಿಶೀಲನೆ ಬಾಕಿ)',
                                      'मैंने स्कैन करके भुगतान किया (सत्यापन लंबित)'
                                    )}
                                  </button>
                                  <button
                                    type="button"
                                    disabled={externalQrUpdating}
                                    onClick={() => handleUpdateExternalQrOutcome('Failed')}
                                    className="min-h-[44px] sm:min-h-0 rounded-lg border border-rose-500/50 bg-rose-950/50 px-3 py-2 font-bold text-rose-200 hover:text-white cursor-pointer disabled:opacity-50"
                                  >
                                    {L('Mark Failed', 'ವಿಫಲ ಎಂದು ಗುರುತಿಸಿ', 'विफल चिह्नित करें')}
                                  </button>
                                  <button
                                    type="button"
                                    disabled={externalQrUpdating}
                                    onClick={() => handleUpdateExternalQrOutcome('Cancelled')}
                                    className="min-h-[44px] sm:min-h-0 rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 font-bold text-slate-200 hover:text-white cursor-pointer disabled:opacity-50"
                                  >
                                    {L('Mark Cancelled', 'ರದ್ದು ಎಂದು ಗುರುತಿಸಿ', 'रद्द चिह्नित करें')}
                                  </button>
                                </div>
                              </div>
                            </div>
                          ) : (
                            upiUriResult &&
                            !upiUriResult.ok && (
                              <div className="rounded-lg border border-rose-500/40 bg-rose-950/30 p-3 text-xs text-rose-200">
                                {upiUriResult.error}
                              </div>
                            )
                          )}

                          {/* Collapsible Mobile Handoff Link (Preserved for Laptop -> Android Flow) */}
                          <div className="rounded-xl border border-slate-800 bg-[#040a18] p-3">
                            <button
                              type="button"
                              onClick={() => {
                                const next = !showDesktopHandoffPanel;
                                setShowDesktopHandoffPanel(next);
                                if (next && !handoffSession && !handoffLoading) {
                                  void handleCreateHandoffSession();
                                }
                              }}
                              className="w-full flex items-center justify-between gap-2 text-xs font-mono font-bold text-cyan-300 hover:text-white cursor-pointer"
                            >
                              <span className="flex items-center gap-2">
                                <Link2 className="h-4 w-4 text-cyan-400 shrink-0" />
                                <span>
                                  {L(
                                    'Open on Phone via One-Time Handoff Link (No Camera Scan Needed)',
                                    'ಒಂದು-ಬಾರಿಯ ಹ್ಯಾಂಡ್‌ಆಫ್ ಲಿಂಕ್ ಮೂಲಕ ಫೋನ್‌ನಲ್ಲಿ ತೆರೆಯಿರಿ (ಕ್ಯಾಮೆರಾ ಸ್ಕ್ಯಾನ್ ಬೇಕಿಲ್ಲ)',
                                    'वन-टाइम हैंडऑफ़ लिंक से फ़ोन पर खोलें (कैमरा स्कैन आवश्यक नहीं)'
                                  )}
                                </span>
                              </span>
                              {showDesktopHandoffPanel ? (
                                <ChevronUp className="h-4 w-4 shrink-0" />
                              ) : (
                                <ChevronDown className="h-4 w-4 shrink-0" />
                              )}
                            </button>

                            {showDesktopHandoffPanel && (
                              <div className="mt-3 pt-3 border-t border-slate-800 space-y-3 text-xs">
                                <p className="text-slate-300 leading-relaxed">
                                  {L(
                                    'Generate a single-use, 10-minute link to open this verified payment on your Android phone and launch Google Pay, PhonePe, or Paytm directly.',
                                    'ನಿಮ್ಮ Android ಫೋನ್‌ನಲ್ಲಿ ಈ ಪರಿಶೀಲಿತ ಪಾವತಿಯನ್ನು ತೆರೆಯಲು ಮತ್ತು Google Pay, PhonePe ಅಥವಾ Paytm ಅನ್ನು ನೇರವಾಗಿ ಪ್ರಾರಂಭಿಸಲು 10-ನಿಮಿಷದ ಏಕ-ಬಳಕೆಯ ಲಿಂಕ್ ರಚಿಸಿ.',
                                    'अपने Android फ़ोन पर इस सत्यापित भुगतान को खोलने और सीधे Google Pay, PhonePe या Paytm लॉन्च करने के लिए 10-मिनट का सिंगल-यूज़ लिंक बनाएं।'
                                  )}
                                </p>

                                {handoffLoading && (
                                  <div className="rounded-lg border border-cyan-500/35 bg-[#040814] p-3 flex items-center gap-2 text-cyan-200">
                                    <Loader2 className="h-4 w-4 animate-spin text-cyan-400" />
                                    <span>
                                      {L(
                                        'Generating unique single-use payment handoff link...',
                                        'ವಿಶಿಷ್ಟ ಏಕ-ಬಳಕೆಯ ಪಾವತಿ ಹ್ಯಾಂಡ್‌ಆಫ್ ಲಿಂಕ್ ರಚಿಸಲಾಗುತ್ತಿದೆ...',
                                        'अद्वितीय सिंगल-यूज़ भुगतान हैंडऑफ़ लिंक बनाया जा रहा है...'
                                      )}
                                    </span>
                                  </div>
                                )}

                                {handoffError && (
                                  <div className="rounded-lg border border-amber-500/40 bg-amber-950/25 p-3 text-amber-200 flex items-center justify-between gap-2">
                                    <span>{handoffError}</span>
                                    <button
                                      type="button"
                                      onClick={handleCreateHandoffSession}
                                      className="rounded-lg border border-amber-400/50 px-2.5 py-1 text-[11px] font-mono font-bold text-white hover:bg-amber-900/40 cursor-pointer shrink-0"
                                    >
                                      {L('Retry Link', 'ಲಿಂಕ್ ಮರುಪ್ರಯತ್ನಿಸಿ', 'लिंक पुनः प्रयास करें')}
                                    </button>
                                  </div>
                                )}

                                {handoffSession && (
                                  <div className="rounded-xl border border-cyan-500/40 bg-[#040814] p-3.5 space-y-2.5">
                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                      <span className="font-mono font-bold text-white">
                                        {L('Handoff', 'ಹ್ಯಾಂಡ್‌ಆಫ್', 'हैंडऑफ़')} {handoffSession.handoffId}
                                      </span>
                                      <span className="rounded-md px-2 py-0.5 text-[10px] font-mono font-bold border border-amber-500/45 bg-amber-950/45 text-amber-200">
                                        {localizeHandoffStatus(handoffSession.status)}
                                      </span>
                                    </div>
                                    <div className="rounded-lg border border-slate-800 bg-[#02050d] px-3 py-2 font-mono text-[11px] text-cyan-200 break-all select-all">
                                      {handoffSession.handoffUrl}
                                    </div>
                                    <div className="flex flex-wrap gap-2">
                                      <button
                                        type="button"
                                        onClick={() => handleCopyUpiText(handoffSession.handoffUrl, 'handoff')}
                                        className="rounded-lg border border-cyan-500/50 bg-cyan-950/50 px-3 py-1.5 text-xs font-mono font-bold text-cyan-200 hover:text-white cursor-pointer inline-flex items-center gap-1.5"
                                      >
                                        {copiedUpiField === 'handoff' ? (
                                          <Check className="h-3.5 w-3.5 text-emerald-400" />
                                        ) : (
                                          <Copy className="h-3.5 w-3.5 text-cyan-400" />
                                        )}
                                        <span>
                                          {copiedUpiField === 'handoff'
                                            ? L('Link Copied', 'ಲಿಂಕ್ ನಕಲಿಸಲಾಗಿದೆ', 'लिंक कॉपी किया गया')
                                            : L('Copy One-Time Link', 'ಒಂದು-ಬಾರಿಯ ಲಿಂಕ್ ನಕಲಿಸಿ', 'वन-टाइम लिंक कॉपी करें')}
                                        </span>
                                      </button>
                                      <button
                                        type="button"
                                        onClick={handleShareHandoffToPhone}
                                        className="rounded-lg border border-indigo-500/50 bg-indigo-950/45 px-3 py-1.5 text-xs font-mono font-bold text-indigo-200 hover:text-white cursor-pointer inline-flex items-center gap-1.5"
                                      >
                                        <Share2 className="h-3.5 w-3.5" />
                                        <span>{L('Share to Phone', 'ಫೋನ್‌ಗೆ ಹಂಚಿಕೊಳ್ಳಿ', 'फ़ोन पर शेयर करें')}</span>
                                      </button>
                                      <a
                                        href={`https://wa.me/?text=${encodeURIComponent(
                                          `${L('FinShield UPI Payment', 'FinShield UPI ಪಾವತಿ', 'FinShield UPI भुगतान')} (${handoffSession.effectiveVpa} · ₹${handoffSession.amount.toLocaleString('en-IN')}): ${handoffSession.handoffUrl}`
                                        )}`}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="rounded-lg border border-emerald-500/45 bg-emerald-950/40 px-3 py-1.5 text-xs font-mono font-bold text-emerald-200 hover:text-white inline-flex items-center gap-1.5"
                                      >
                                        <MessageSquare className="h-3.5 w-3.5" />
                                        <span>WhatsApp</span>
                                      </a>
                                      <a
                                        href={`mailto:?subject=${encodeURIComponent(
                                          `${L('FinShield Payment Handoff', 'FinShield ಪಾವತಿ ಹ್ಯಾಂಡ್‌ಆಫ್', 'FinShield भुगतान हैंडऑफ़')} — ₹${handoffSession.amount.toLocaleString('en-IN')}`
                                        )}&body=${encodeURIComponent(
                                          `${L('Open this single-use link on your Android phone:', 'ನಿಮ್ಮ Android ಫೋನ್‌ನಲ್ಲಿ ಈ ಏಕ-ಬಳಕೆಯ ಲಿಂಕ್ ತೆರೆಯಿರಿ:', 'अपने Android फ़ोन पर यह सिंगल-यूज़ लिंक खोलें:')}\n\n${handoffSession.handoffUrl}`
                                        )}`}
                                        className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-mono font-bold text-slate-200 hover:text-white inline-flex items-center gap-1.5"
                                      >
                                        <Mail className="h-3.5 w-3.5 text-cyan-400" />
                                        <span>{L('Email', 'ಇಮೇಲ್', 'ईमेल')}</span>
                                      </a>
                                      <button
                                        type="button"
                                        onClick={handleCreateHandoffSession}
                                        className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-mono font-bold text-slate-300 hover:text-white cursor-pointer inline-flex items-center gap-1.5"
                                      >
                                        <RefreshCw className="h-3.5 w-3.5 text-cyan-400" />
                                        <span>{L('New Link', 'ಹೊಸ ಲಿಂಕ್', 'नया लिंक')}</span>
                                      </button>
                                    </div>
                                    {handoffShareNotice && (
                                      <div className="text-[11px] text-cyan-200">{handoffShareNotice}</div>
                                    )}
                                    {handoffQrDataUrl && (
                                      <div className="flex items-center gap-3 pt-1">
                                        <div className="rounded-lg bg-white p-1.5 shrink-0">
                                          <img
                                            src={handoffQrDataUrl}
                                            alt={L('FinShield Handoff QR', 'FinShield ಹ್ಯಾಂಡ್‌ಆಫ್ QR', 'FinShield हैंडऑफ़ QR')}
                                            className="h-20 w-20 block"
                                          />
                                        </div>
                                        <span className="text-[11px] text-slate-400">
                                          {L(
                                            'Optional QR for the one-time handoff link above.',
                                            'ಮೇಲಿನ ಒಂದು-ಬಾರಿಯ ಹ್ಯಾಂಡ್‌ಆಫ್ ಲಿಂಕ್‌ಗಾಗಿ ಐಚ್ಛಿಕ QR.',
                                            'ऊपर दिए गए वन-टाइम हैंडऑफ़ लिंक के लिए वैकल्पिक QR।'
                                          )}
                                        </span>
                                      </div>
                                    )}
                                  </div>
                                )}
                              </div>
                            )}
                          </div>
                        </div>
                      )}

                      {/* Option B: Cashfree Secure Web Checkout (Backend Order + Hosted Checkout + Server Verification) */}
                      <div className="rounded-xl border border-purple-500/45 bg-[#050a17] p-4 space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <CreditCard className="h-4 w-4 text-purple-400" />
                            <span className="text-xs font-mono font-bold uppercase tracking-wider text-purple-300">
                              {L(
                                'Option B · Pay using Secure Web Checkout (Cashfree',
                                'ಆಯ್ಕೆ B · ಸುರಕ್ಷಿತ ವೆಬ್ ಚೆಕ್‌ಔಟ್ ಬಳಸಿ ಪಾವತಿಸಿ (Cashfree',
                                'विकल्प B · सिक्योर वेब चेकआउट से भुगतान करें (Cashfree'
                              )}{' '}
                              {cashfreeConfig.environment === 'production'
                                ? L('Production Live', 'ಪ್ರೊಡಕ್ಷನ್ ಲೈವ್', 'प्रोडक्शन लाइव')
                                : L('Sandbox Test', 'ಸ್ಯಾಂಡ್‌ಬಾಕ್ಸ್ ಪರೀಕ್ಷೆ', 'सैंडबॉक्स टेस्ट')}
                              )
                            </span>
                          </div>
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span
                              className={`rounded-md px-2 py-0.5 text-[10px] font-mono font-bold border ${
                                cashfreeConfig.configured
                                  ? 'border-emerald-500/40 bg-emerald-950/50 text-emerald-300'
                                  : 'border-amber-500/40 bg-amber-950/50 text-amber-300'
                              }`}
                            >
                              {cashfreeConfig.configured
                                ? `${L('Backend Ready', 'ಬ್ಯಾಕೆಂಡ್ ಸಿದ್ಧವಾಗಿದೆ', 'बैकएंड तैयार है')} (${cashfreeConfig.environment})`
                                : L('Server Credentials Missing', 'ಸರ್ವರ್ ರುಜುವಾತುಗಳು ಕಾಣೆಯಾಗಿವೆ', 'सर्वर क्रेडेंशियल उपलब्ध नहीं')}
                            </span>
                            <span
                              className={`rounded-md px-2 py-0.5 text-[10px] font-mono border ${
                                cashfreeConfig.webhookSecretConfigured
                                  ? 'border-cyan-500/40 bg-cyan-950/40 text-cyan-300'
                                  : 'border-slate-700 bg-slate-900 text-slate-400'
                              }`}
                            >
                              {cashfreeConfig.webhookSecretConfigured
                                ? L('Webhook HMAC Configured', 'ವೆಬ್‌ಹುಕ್ HMAC ಕಾನ್ಫಿಗರ್ ಆಗಿದೆ', 'वेबहुक HMAC कॉन्फ़िगर है')
                                : L('Webhook Secret Optional', 'ವೆಬ್‌ಹುಕ್ ರಹಸ್ಯ ಐಚ್ಛಿಕ', 'वेबहुक सीक्रेट वैकल्पिक')}
                            </span>
                          </div>
                        </div>

                        <p className="text-[11px] text-slate-300 leading-relaxed">
                          {L(
                            'Creates an order securely on the backend, opens Cashfree’s official hosted checkout supporting UPI methods enabled for your merchant account, and verifies payment outcome strictly via server verification (',
                            'ಬ್ಯಾಕೆಂಡ್‌ನಲ್ಲಿ ಸುರಕ್ಷಿತವಾಗಿ ಆರ್ಡರ್ ರಚಿಸುತ್ತದೆ, ನಿಮ್ಮ ವ್ಯಾಪಾರಿ ಖಾತೆಗೆ ಸಕ್ರಿಯಗೊಳಿಸಿದ UPI ವಿಧಾನಗಳನ್ನು ಬೆಂಬಲಿಸುವ Cashfree ಅಧಿಕೃತ ಹೋಸ್ಟೆಡ್ ಚೆಕ್‌ಔಟ್ ತೆರೆಯುತ್ತದೆ ಮತ್ತು ಸರ್ವರ್ ಪರಿಶೀಲನೆ (',
                            'बैकएंड पर सुरक्षित रूप से ऑर्डर बनाता है, आपके मर्चेंट खाते के लिए सक्षम UPI विधियों के साथ Cashfree का आधिकारिक होस्टेड चेकआउट खोलता है, और केवल सर्वर सत्यापन ('
                          )}
                          <code className="text-cyan-300">/api/cashfree/verify-order</code>
                          {L(') or signed webhook (', ') ಅಥವಾ ಸಹಿ ಮಾಡಿದ ವೆಬ್‌ಹುಕ್ (', ') या हस्ताक्षरित वेबहुक (')}
                          <code className="text-cyan-300">/api/cashfree/webhook</code>
                          {L(').', ') ಮೂಲಕ ಪಾವತಿ ಫಲಿತಾಂಶವನ್ನು ಕಟ್ಟುನಿಟ್ಟಾಗಿ ಪರಿಶೀಲಿಸುತ್ತದೆ.', ') के माध्यम से भुगतान परिणाम सत्यापित करता है।')}
                          {cashfreeConfig.environment !== 'production' && (
                            <>
                              {' '}
                              {L('In Sandbox mode, test VPAs like', 'ಸ್ಯಾಂಡ್‌ಬಾಕ್ಸ್ ಮೋಡ್‌ನಲ್ಲಿ,', 'सैंडबॉक्स मोड में,')}{' '}
                              <code className="text-cyan-300">testsuccess@gocash</code>,{' '}
                              <code className="text-rose-300">testfailure@gocash</code>,{' '}
                              {L('and', 'ಮತ್ತು', 'और')}{' '}
                              <code className="text-amber-300">testpending@gocash</code>{' '}
                              {L('are supported.', 'ನಂತಹ ಪರೀಕ್ಷಾ VPA ಗಳನ್ನು ಬೆಂಬಲಿಸಲಾಗುತ್ತದೆ.', 'जैसे टेस्ट VPA समर्थित हैं।')}
                            </>
                          )}
                        </p>

                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                          <div>
                            <label className="block text-[10px] font-mono uppercase text-slate-400 mb-1">
                              {L('Payer Name (Optional)', 'ಪಾವತಿದಾರರ ಹೆಸರು (ಐಚ್ಛಿಕ)', 'भुगतानकर्ता का नाम (वैकल्पिक)')}
                            </label>
                            <input
                              type="text"
                              value={cfCustomerName}
                              onChange={(e) => setCfCustomerName(e.target.value)}
                              placeholder={L('Customer Name', 'ಗ್ರಾಹಕರ ಹೆಸರು', 'ग्राहक का नाम')}
                              className="w-full min-h-[44px] sm:min-h-0 rounded-lg border border-slate-700 bg-[#040814] px-2.5 py-2 sm:py-1.5 text-base sm:text-xs text-white placeholder-slate-500 focus:border-cyan-500 focus:outline-none"
                            />
                          </div>
                          <div>
                            <label className="block text-[10px] font-mono uppercase text-slate-400 mb-1">
                              {L('Mobile Number (10-digit) *', 'ಮೊಬೈಲ್ ಸಂಖ್ಯೆ (10-ಅಂಕಿ) *', 'मोबाइल नंबर (10-अंक) *')}
                            </label>
                            <input
                              type="tel"
                              value={cfCustomerPhone}
                              onChange={(e) => setCfCustomerPhone(e.target.value)}
                              placeholder="9876543210"
                              maxLength={14}
                              className="w-full min-h-[44px] sm:min-h-0 rounded-lg border border-slate-700 bg-[#040814] px-2.5 py-2 sm:py-1.5 text-base sm:text-xs font-mono text-white placeholder-slate-500 focus:border-cyan-500 focus:outline-none"
                            />
                          </div>
                          <div>
                            <label className="block text-[10px] font-mono uppercase text-slate-400 mb-1">
                              {L('Email (Optional)', 'ಇಮೇಲ್ (ಐಚ್ಛಿಕ)', 'ईमेल (वैकल्पिक)')}
                            </label>
                            <input
                              type="email"
                              value={cfCustomerEmail}
                              onChange={(e) => setCfCustomerEmail(e.target.value)}
                              placeholder="payer@example.com"
                              className="w-full min-h-[44px] sm:min-h-0 rounded-lg border border-slate-700 bg-[#040814] px-2.5 py-2 sm:py-1.5 text-base sm:text-xs text-white placeholder-slate-500 focus:border-cyan-500 focus:outline-none"
                            />
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-800 bg-[#040814] px-3 py-2">
                          <span className="text-[11px] font-mono text-slate-300">
                            {L('Checkout Mode:', 'ಚೆಕ್‌ಔಟ್ ಮೋಡ್:', 'चेकआउट मोड:')}
                          </span>
                          <div className="flex flex-wrap items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => setCfCheckoutMode('_modal')}
                              className={`min-h-[38px] sm:min-h-0 rounded px-2.5 py-1.5 sm:py-1 text-[11px] font-mono font-bold cursor-pointer transition-colors ${
                                cfCheckoutMode === '_modal'
                                  ? 'bg-cyan-500 text-slate-950'
                                  : 'bg-slate-900 text-slate-300 hover:text-white'
                              }`}
                            >
                              {L('Hosted Modal', 'ಹೋಸ್ಟೆಡ್ ಮೋಡಲ್', 'होस्टेड मोडल')}
                            </button>
                            <button
                              type="button"
                              onClick={() => setCfCheckoutMode('_self')}
                              className={`min-h-[38px] sm:min-h-0 rounded px-2.5 py-1.5 sm:py-1 text-[11px] font-mono font-bold cursor-pointer transition-colors ${
                                cfCheckoutMode === '_self'
                                  ? 'bg-cyan-500 text-slate-950'
                                  : 'bg-slate-900 text-slate-300 hover:text-white'
                              }`}
                            >
                              {L('Full Hosted Page', 'ಪೂರ್ಣ ಹೋಸ್ಟೆಡ್ ಪುಟ', 'पूर्ण होस्टेड पेज')}
                            </button>
                          </div>
                        </div>

                        {!cashfreeConfig.configured && (
                          <div className="rounded-lg border border-amber-500/45 bg-amber-950/30 p-3 text-xs text-amber-100 flex items-start gap-2.5">
                            <Lock className="h-4 w-4 text-amber-400 shrink-0 mt-0.5" />
                            <div>
                              <div className="font-bold text-amber-200">
                                {L(
                                  'Cashfree Server Credentials Required',
                                  'Cashfree ಸರ್ವರ್ ರುಜುವಾತುಗಳು ಅಗತ್ಯವಿದೆ',
                                  'Cashfree सर्वर क्रेडेंशियल आवश्यक हैं'
                                )}
                              </div>
                              <p className="text-[11px] text-amber-100/90 mt-0.5 leading-relaxed">
                                {L(
                                  'Missing server environment variables:',
                                  'ಕಾಣೆಯಾದ ಸರ್ವರ್ ಪರಿಸರ ವೇರಿಯಬಲ್‌ಗಳು:',
                                  'अनुपलब्ध सर्वर एनवायरनमेंट वेरिएबल:'
                                )}{' '}
                                <code className="font-mono text-white">
                                  {(cashfreeConfig.missingVars && cashfreeConfig.missingVars.length > 0
                                    ? cashfreeConfig.missingVars
                                    : ['CASHFREE_APP_ID', 'CASHFREE_SECRET_KEY']
                                  ).join(', ')}
                                </code>
                                {L(
                                  '. Add your Cashfree keys in server environment variables (never in frontend code) to enable backend order creation and verification.',
                                  '. ಬ್ಯಾಕೆಂಡ್ ಆರ್ಡರ್ ರಚನೆ ಮತ್ತು ಪರಿಶೀಲನೆಯನ್ನು ಸಕ್ರಿಯಗೊಳಿಸಲು ನಿಮ್ಮ Cashfree ಕೀಗಳನ್ನು ಸರ್ವರ್ ಪರಿಸರ ವೇರಿಯಬಲ್‌ಗಳಲ್ಲಿ ಸೇರಿಸಿ (ಮುಂಭಾಗದ ಕೋಡ್‌ನಲ್ಲಿ ಎಂದಿಗೂ ಸೇರಿಸಬೇಡಿ).',
                                  '। बैकएंड ऑर्डर निर्माण और सत्यापन सक्षम करने के लिए अपनी Cashfree कुंजियां सर्वर एनवायरनमेंट वेरिएबल में जोड़ें (फ्रंटएंड कोड में कभी नहीं)।'
                                )}
                              </p>
                            </div>
                          </div>
                        )}

                        {(cashfreeError || cashfreeSdkStatus === 'error') && (
                          <div className="rounded-lg border border-rose-500/40 bg-rose-950/35 p-3 text-xs text-rose-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                            <div className="flex items-start gap-2">
                              <AlertTriangle className="h-4 w-4 text-rose-400 shrink-0 mt-0.5" />
                              <span>{cashfreeError || cashfreeSdkError}</span>
                            </div>
                            {cashfreeSdkStatus === 'error' && (
                              <button
                                type="button"
                                onClick={handleRetryCashfreeSdk}
                                disabled={cashfreePhase !== 'idle'}
                                className="rounded-lg border border-rose-400/50 bg-rose-900/50 px-3 py-1.5 text-[11px] font-mono font-bold text-white hover:bg-rose-800/70 transition-colors cursor-pointer flex items-center gap-1.5 shrink-0 self-start sm:self-auto"
                              >
                                <RefreshCw className="h-3.5 w-3.5" />
                                <span>{L('Retry SDK', 'SDK ಮರುಪ್ರಯತ್ನಿಸಿ', 'SDK पुनः प्रयास करें')}</span>
                              </button>
                            )}
                          </div>
                        )}

                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2 text-[10px] font-mono text-slate-400">
                            {cashfreeSdkStatus === 'loading' && (
                              <Loader2 className="h-3 w-3 animate-spin text-cyan-400 shrink-0" />
                            )}
                            <span>
                              {cashfreeSdkReady
                                ? L(
                                    `Cashfree JS SDK v3 (${cashfreeConfig.environment === 'production' ? 'Production' : 'Sandbox'}) ready`,
                                    `Cashfree JS SDK v3 (${cashfreeConfig.environment === 'production' ? 'ಪ್ರೊಡಕ್ಷನ್' : 'ಸ್ಯಾಂಡ್‌ಬಾಕ್ಸ್'}) ಸಿದ್ಧವಾಗಿದೆ`,
                                    `Cashfree JS SDK v3 (${cashfreeConfig.environment === 'production' ? 'प्रोडक्शन' : 'सैंडबॉक्स'}) तैयार है`
                                  )
                                : cashfreeSdkStatus === 'loading'
                                  ? L(
                                      'Loading Cashfree JS SDK v3...',
                                      'Cashfree JS SDK v3 ಲೋಡ್ ಆಗುತ್ತಿದೆ...',
                                      'Cashfree JS SDK v3 लोड हो रहा है...'
                                    )
                                  : L(
                                      'Cashfree JS SDK v3 unavailable · Click Retry SDK',
                                      'Cashfree JS SDK v3 ಲಭ್ಯವಿಲ್ಲ · SDK ಮರುಪ್ರಯತ್ನಿಸಿ ಕ್ಲಿಕ್ ಮಾಡಿ',
                                      'Cashfree JS SDK v3 अनुपलब्ध · SDK पुनः प्रयास करें पर क्लिक करें'
                                    )}
                            </span>
                            {cashfreeSdkStatus === 'error' && (
                              <button
                                type="button"
                                onClick={handleRetryCashfreeSdk}
                                disabled={cashfreePhase !== 'idle'}
                                className="text-cyan-300 hover:text-white underline underline-offset-2 cursor-pointer"
                              >
                                {L('Retry', 'ಮರುಪ್ರಯತ್ನಿಸಿ', 'पुनः प्रयास करें')}
                              </button>
                            )}
                          </div>
                          <button
                            type="button"
                            onClick={handlePayWithCashfree}
                            disabled={cashfreePhase !== 'idle' || !cashfreeConfig.configured}
                            className="w-full sm:w-auto min-h-[44px] rounded-xl border border-purple-400/60 bg-gradient-to-r from-purple-600 to-indigo-600 px-4 py-2.5 text-xs font-bold text-white shadow-lg hover:brightness-110 disabled:opacity-45 disabled:cursor-not-allowed transition-all cursor-pointer flex items-center justify-center text-center gap-2"
                          >
                            {cashfreePhase !== 'idle' ? (
                              <Loader2 className="h-4 w-4 animate-spin" />
                            ) : (
                              <CreditCard className="h-4 w-4" />
                            )}
                            <span>
                              {!cashfreeConfig.configured
                                ? L(
                                    'Configure Cashfree Server Secrets First',
                                    'ಮೊದಲು Cashfree ಸರ್ವರ್ ರಹಸ್ಯಗಳನ್ನು ಕಾನ್ಫಿಗರ್ ಮಾಡಿ',
                                    'पहले Cashfree सर्वर सीक्रेट कॉन्फ़िगर करें'
                                  )
                                : cashfreePhase === 'creating_order'
                                  ? L(
                                      'Creating Cashfree Order...',
                                      'Cashfree ಆರ್ಡರ್ ರಚಿಸಲಾಗುತ್ತಿದೆ...',
                                      'Cashfree ऑर्डर बनाया जा रहा है...'
                                    )
                                  : cashfreePhase === 'checkout_open'
                                    ? L(
                                        'Cashfree Checkout Open...',
                                        'Cashfree ಚೆಕ್‌ಔಟ್ ತೆರೆದಿದೆ...',
                                        'Cashfree चेकआउट खुला है...'
                                      )
                                    : cashfreePhase === 'verifying_backend'
                                      ? L(
                                          'Verifying with Cashfree Backend...',
                                          'Cashfree ಬ್ಯಾಕೆಂಡ್‌ನೊಂದಿಗೆ ಪರಿಶೀಲಿಸಲಾಗುತ್ತಿದೆ...',
                                          'Cashfree बैकएंड से सत्यापित किया जा रहा है...'
                                        )
                                      : L(
                                          `Pay via Secure Web Checkout — ₹${analysis.amount.toLocaleString('en-IN')}`,
                                          `ಸುರಕ್ಷಿತ ವೆಬ್ ಚೆಕ್‌ಔಟ್ ಮೂಲಕ ಪಾವತಿಸಿ — ₹${analysis.amount.toLocaleString('en-IN')}`,
                                          `सिक्योर वेब चेकआउट से भुगतान करें — ₹${analysis.amount.toLocaleString('en-IN')}`
                                        )}
                            </span>
                          </button>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Latest Execution Confirmation Card */}
                  {latestExecutionResult && (
                    <div
                      className={`rounded-2xl border-2 p-4 text-xs space-y-2 ${
                        latestExecutionResult.providerMode === 'Cashfree Test Gateway' &&
                        latestExecutionResult.status === 'Successful'
                          ? 'border-emerald-500/60 bg-emerald-950/35 text-emerald-100'
                          : latestExecutionResult.status === 'Failed'
                            ? 'border-rose-500/60 bg-rose-950/35 text-rose-100'
                            : latestExecutionResult.status === 'Cancelled'
                              ? 'border-slate-500/60 bg-slate-900/70 text-slate-200'
                              : 'border-amber-500/60 bg-amber-950/35 text-amber-100'
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2 font-bold text-sm">
                          {latestExecutionResult.status === 'Successful' ? (
                            <CheckCircle2 className="h-5 w-5 text-emerald-400 shrink-0" />
                          ) : latestExecutionResult.status === 'Pending Verification' ||
                            latestExecutionResult.status === 'Awaiting Payment' ? (
                            <Clock className="h-5 w-5 text-amber-400 shrink-0" />
                          ) : latestExecutionResult.status === 'Cancelled' ? (
                            <Ban className="h-5 w-5 text-slate-400 shrink-0" />
                          ) : (
                            <XCircle className="h-5 w-5 text-rose-400 shrink-0" />
                          )}
                          <span>
                            {latestExecutionResult.providerMode === 'Cashfree Test Gateway'
                              ? latestExecutionResult.status === 'Successful'
                                ? L(
                                    'Payment Successful — Verified by Cashfree Backend',
                                    'ಪಾವತಿ ಯಶಸ್ವಿ — Cashfree ಬ್ಯಾಕೆಂಡ್‌ನಿಂದ ಪರಿಶೀಲಿಸಲಾಗಿದೆ',
                                    'भुगतान सफल — Cashfree बैकएंड द्वारा सत्यापित'
                                  )
                                : latestExecutionResult.status === 'Failed'
                                  ? L(
                                      'Payment Failed — Verified by Cashfree Backend',
                                      'ಪಾವತಿ ವಿಫಲವಾಗಿದೆ — Cashfree ಬ್ಯಾಕೆಂಡ್‌ನಿಂದ ಪರಿಶೀಲಿಸಲಾಗಿದೆ',
                                      'भुगतान विफल — Cashfree बैकएंड द्वारा सत्यापित'
                                    )
                                  : latestExecutionResult.status === 'Cancelled'
                                    ? L(
                                        'Payment Cancelled — Verified by Cashfree Backend',
                                        'ಪಾವತಿ ರದ್ದುಗೊಂಡಿದೆ — Cashfree ಬ್ಯಾಕೆಂಡ್‌ನಿಂದ ಪರಿಶೀಲಿಸಲಾಗಿದೆ',
                                        'भुगतान रद्द — Cashfree बैकएंड द्वारा सत्यापित'
                                      )
                                    : L(
                                        'Payment Pending Verification — Awaiting Cashfree Confirmation',
                                        'ಪಾವತಿ ಪರಿಶೀಲನೆ ಬಾಕಿ — Cashfree ದೃಢೀಕರಣಕ್ಕಾಗಿ ಕಾಯುತ್ತಿದೆ',
                                        'भुगतान सत्यापन लंबित — Cashfree पुष्टि की प्रतीक्षा'
                                      )
                              : L(
                                  `External UPI ${localizeLifecycleStatus(latestExecutionResult.status)} — Unverified by FinShield`,
                                  `ಬಾಹ್ಯ UPI ${localizeLifecycleStatus(latestExecutionResult.status)} — FinShield ನಿಂದ ಪರಿಶೀಲಿಸಿಲ್ಲ`,
                                  `बाहरी UPI ${localizeLifecycleStatus(latestExecutionResult.status)} — FinShield द्वारा असत्यापित`
                                )}
                          </span>
                          <span
                            className={`rounded px-2 py-0.5 text-[10px] font-mono border ${
                              latestExecutionResult.providerMode === 'Cashfree Test Gateway'
                                ? 'border-cyan-400/50 bg-cyan-950/60 text-cyan-200'
                                : 'border-amber-400/50 bg-amber-950/60 text-amber-200'
                            }`}
                          >
                            {latestExecutionResult.providerMode === 'Cashfree Test Gateway'
                              ? L('Cashfree Verified Flow', 'Cashfree ಪರಿಶೀಲಿತ ಹರಿವು', 'Cashfree सत्यापित फ़्लो')
                              : L('External · Not Gateway-Verified', 'ಬಾಹ್ಯ · ಗೇಟ್‌ವೇ-ಪರಿಶೀಲಿಸಿಲ್ಲ', 'बाहरी · गेटवे-सत्यापित नहीं')}
                          </span>
                        </div>
                        <span className="font-mono font-bold">
                          {L('Ref:', 'ಉಲ್ಲೇಖ:', 'रेफ:')} {latestExecutionResult.utrOrTxnId}
                          {latestExecutionResult.cashfreeOrderId
                            ? ` · ${L('Order:', 'ಆರ್ಡರ್:', 'ऑर्डर:')} ${latestExecutionResult.cashfreeOrderId}`
                            : ''}
                        </span>
                      </div>
                      <p className="leading-relaxed">{latestExecutionResult.providerMessage}</p>
                      {latestExecutionResult.providerMode === 'Cashfree Test Gateway' &&
                        latestExecutionResult.cashfreeOrderId && (
                          <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-white/10 font-mono text-[11px]">
                            <span>
                              {latestExecutionResult.paymentMethod
                                ? `${L('Method:', 'ವಿಧಾನ:', 'विधि:')} ${localizePaymentMethod(latestExecutionResult.paymentMethod)}`
                                : `Cashfree (${cashfreeConfig.environment})`}
                              {latestExecutionResult.backendVerified
                                ? ` · ${L('Backend Verified', 'ಬ್ಯಾಕೆಂಡ್ ಪರಿಶೀಲಿತ', 'बैकएंड सत्यापित')}`
                                : ''}
                              {latestExecutionResult.webhookVerified
                                ? ` · ${L('Webhook HMAC Verified', 'ವೆಬ್‌ಹುಕ್ HMAC ಪರಿಶೀಲಿತ', 'वेबहुक HMAC सत्यापित')}`
                                : ''}
                            </span>
                            {(latestExecutionResult.status === 'Pending Verification' ||
                              latestExecutionResult.status === 'Awaiting Payment') && (
                              <button
                                type="button"
                                onClick={() =>
                                  verifyCashfreeOrderOnBackend(latestExecutionResult.cashfreeOrderId!)
                                }
                                disabled={verifyingOrderId === latestExecutionResult.cashfreeOrderId}
                                className="rounded border border-current/40 px-2.5 py-1 hover:bg-white/10 cursor-pointer flex items-center gap-1"
                              >
                                <RefreshCw className="h-3 w-3" />
                                <span>{L('Re-verify Status', 'ಸ್ಥಿತಿ ಮರುಪರಿಶೀಲಿಸಿ', 'स्थिति पुनः सत्यापित करें')}</span>
                              </button>
                            )}
                          </div>
                        )}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </HolographicPanel>
      </div>

      {/* Section 3: SQLite Persistent Payment Tracker & UTR Lookup */}
      <HolographicPanel
        title={L(
          '3. Secure Pay Transaction Tracker & UTR Lookup',
          '3. ಸುರಕ್ಷಿತ ಪಾವತಿ ವಹಿವಾಟು ಟ್ರ್ಯಾಕರ್ ಮತ್ತು UTR ಹುಡುಕಾಟ',
          '3. सिक्योर पे लेनदेन ट्रैकर और UTR खोज'
        )}
        subtitle={L(
          'Session-scoped payment ledger (SQLite) across all 7 lifecycle states plus external UTR logging',
          'ಎಲ್ಲಾ 7 ಜೀವನಚಕ್ರ ಸ್ಥಿತಿಗಳಲ್ಲಿ ಸೆಷನ್-ವ್ಯಾಪ್ತಿಯ ಪಾವತಿ ಲೆಡ್ಜರ್ (SQLite) ಮತ್ತು ಬಾಹ್ಯ UTR ಲಾಗಿಂಗ್',
          'सभी 7 जीवनचक्र स्थितियों में सत्र-स्तरीय भुगतान लेज़र (SQLite) और बाहरी UTR लॉगिंग'
        )}
        icon={<Receipt className="h-5 w-5 text-cyan-400" />}
        glow="cyan"
      >
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Left 5 Cols: Lookup & Record Past UTR */}
          <div className="lg:col-span-5 min-w-0 space-y-5">
            <form onSubmit={handleLookupUtr} className="space-y-2.5">
              <label className="block text-xs font-mono font-bold uppercase text-slate-300">
                {L(
                  'Look Up Payment ID, UTR, or Cashfree Order ID',
                  'ಪಾವತಿ ID, UTR, ಅಥವಾ Cashfree ಆರ್ಡರ್ ID ಹುಡುಕಿ',
                  'भुगतान ID, UTR, या Cashfree ऑर्डर ID खोजें'
                )}
              </label>
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="text"
                  value={utrQuery}
                  onChange={(e) => setUtrQuery(e.target.value)}
                  placeholder={L(
                    'PAY-..., UTR, or FS_CF_... Order ID',
                    'PAY-..., UTR, ಅಥವಾ FS_CF_... ಆರ್ಡರ್ ID',
                    'PAY-..., UTR, या FS_CF_... ऑर्डर ID'
                  )}
                  className="flex-1 min-w-0 min-h-[42px] sm:min-h-0 rounded-xl border border-slate-700 bg-[#050a17] px-3.5 py-2 text-base sm:text-sm font-mono text-white placeholder-slate-500 focus:border-cyan-500 focus:outline-none"
                />
                <button
                  type="submit"
                  className="w-full sm:w-auto min-h-[42px] sm:min-h-0 rounded-xl bg-cyan-500 px-4 py-2 text-xs font-bold text-slate-950 hover:brightness-110 cursor-pointer flex items-center justify-center gap-1.5 shrink-0"
                >
                  <Search className="h-3.5 w-3.5" />
                  <span>{L('Lookup', 'ಹುಡುಕಿ', 'खोजें')}</span>
                </button>
              </div>

              {dbLookupResult && (
                <div className="rounded-xl border border-emerald-500/45 bg-emerald-950/25 p-3 text-xs space-y-1">
                  <div className="flex flex-wrap items-center justify-between gap-1 font-mono font-bold text-white">
                    <span className="break-all">{dbLookupResult.id}</span>
                    <span className="text-emerald-300">
                      {localizeLifecycleStatus(dbLookupResult.paymentStatus)}
                    </span>
                  </div>
                  <div className="text-slate-300 break-words">
                    {L('To', 'ಗೆ', 'प्राप्तकर्ता')} {dbLookupResult.recipientUpiId} · ₹
                    {dbLookupResult.amount.toLocaleString('en-IN')} ·{' '}
                    {localizePaymentMethod(dbLookupResult.paymentMethod)} (
                    {dbLookupResult.serverVerified
                      ? L('Server Verified', 'ಸರ್ವರ್ ಪರಿಶೀಲಿತ', 'सर्वर सत्यापित')
                      : L('External · Unverified', 'ಬಾಹ್ಯ · ಪರಿಶೀಲಿಸಿಲ್ಲ', 'बाहरी · असत्यापित')}
                    )
                  </div>
                  {dbLookupResult.utrRef && (
                    <div className="text-[11px] font-mono text-cyan-300">
                      UTR: {dbLookupResult.utrRef}
                    </div>
                  )}
                </div>
              )}

              {utrLookupResult && (
                <div className="rounded-xl border border-cyan-500/40 bg-cyan-950/25 p-3 text-xs space-y-1">
                  <div className="flex flex-wrap items-center justify-between gap-1 font-mono font-bold text-white">
                    <span className="break-all">{utrLookupResult.utrOrTxnId}</span>
                    <span>{localizeLifecycleStatus(utrLookupResult.status)}</span>
                  </div>
                  <div className="text-slate-300 break-words">
                    {L('To', 'ಗೆ', 'प्राप्तकर्ता')} {utrLookupResult.upiId} · ₹
                    {utrLookupResult.amount.toLocaleString('en-IN')} (
                    {localizePaymentMethod(utrLookupResult.providerMode)})
                  </div>
                </div>
              )}

              {utrLookupNotice && (
                <div className="rounded-xl border border-slate-700 bg-slate-900/80 p-3 text-xs text-slate-300 break-words">
                  {utrLookupNotice}
                </div>
              )}
            </form>

            <form
              onSubmit={handleRecordPastTransaction}
              className="rounded-xl border border-slate-800 bg-[#050a17] p-4 space-y-3"
            >
              <div className="text-xs font-mono font-bold uppercase text-purple-300">
                {L(
                  'Record Past / External UPI Payment UTR',
                  'ಹಿಂದಿನ / ಬಾಹ್ಯ UPI ಪಾವತಿ UTR ದಾಖಲಿಸಿ',
                  'पिछला / बाहरी UPI भुगतान UTR रिकॉर्ड करें'
                )}
              </div>
              <input
                type="text"
                value={recordPastUtrId}
                onChange={(e) => setRecordPastUtrId(e.target.value)}
                placeholder={L(
                  '12-digit UPI UTR / Transaction ID',
                  '12-ಅಂಕಿಯ UPI UTR / ವಹಿವಾಟು ID',
                  '12-अंकों का UPI UTR / लेनदेन ID'
                )}
                className="w-full min-h-[44px] sm:min-h-0 rounded-lg border border-slate-700 bg-[#040814] px-3 py-2 text-base sm:text-xs font-mono text-white placeholder-slate-500 focus:border-cyan-500 focus:outline-none"
              />
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <input
                  type="text"
                  value={recordPastUpiId}
                  onChange={(e) => setRecordPastUpiId(e.target.value)}
                  placeholder={L('Recipient VPA', 'ಸ್ವೀಕರಿಸುವವರ VPA', 'प्राप्तकर्ता VPA')}
                  className="w-full min-w-0 min-h-[44px] sm:min-h-0 rounded-lg border border-slate-700 bg-[#040814] px-3 py-2 text-base sm:text-xs font-mono text-white placeholder-slate-500 focus:border-cyan-500 focus:outline-none"
                />
                <input
                  type="number"
                  min="1"
                  step="0.01"
                  value={recordPastAmount}
                  onChange={(e) => setRecordPastAmount(e.target.value)}
                  placeholder={L('Amount (₹)', 'ಮೊತ್ತ (₹)', 'राशि (₹)')}
                  className="w-full min-w-0 min-h-[44px] sm:min-h-0 rounded-lg border border-slate-700 bg-[#040814] px-3 py-2 text-base sm:text-xs font-mono text-white placeholder-slate-500 focus:border-cyan-500 focus:outline-none"
                />
              </div>
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                <select
                  value={recordPastStatus}
                  onChange={(e) =>
                    setRecordPastStatus(e.target.value as Exclude<PaymentLifecycleStatus, 'Successful'>)
                  }
                  className="flex-1 min-w-0 min-h-[44px] sm:min-h-0 rounded-lg border border-slate-700 bg-[#040814] px-3 py-2 text-base sm:text-xs font-mono text-white"
                >
                  <option value="Pending Verification">
                    {L('External: Pending Verification', 'ಬಾಹ್ಯ: ಪರಿಶೀಲನೆ ಬಾಕಿ', 'बाहरी: सत्यापन लंबित')}
                  </option>
                  <option value="Failed">
                    {L('External: Failed', 'ಬಾಹ್ಯ: ವಿಫಲವಾಗಿದೆ', 'बाहरी: विफल')}
                  </option>
                  <option value="Cancelled">
                    {L('External: Cancelled', 'ಬಾಹ್ಯ: ರದ್ದುಗೊಂಡಿದೆ', 'बाहरी: रद्द')}
                  </option>
                </select>
                <button
                  type="submit"
                  className="w-full sm:w-auto min-h-[44px] sm:min-h-0 rounded-lg border border-purple-500/50 bg-purple-950/60 px-3.5 py-2 text-xs font-mono font-bold text-purple-200 hover:text-white cursor-pointer shrink-0"
                >
                  {L('Save UTR', 'UTR ಉಳಿಸಿ', 'UTR सहेजें')}
                </button>
              </div>
              <p className="text-[11px] text-slate-400">
                {L(
                  'External UTR logs never self-certify as server-verified Successful.',
                  'ಬಾಹ್ಯ UTR ದಾಖಲೆಗಳು ಎಂದಿಗೂ ಸರ್ವರ್-ಪರಿಶೀಲಿತ ಯಶಸ್ವಿ ಎಂದು ಸ್ವಯಂ-ದೃಢೀಕರಿಸುವುದಿಲ್ಲ.',
                  'बाहरी UTR लॉग कभी भी स्वयं को सर्वर-सत्यापित सफल घोषित नहीं करते।'
                )}
              </p>
              {recordPastError && (
                <div className="text-xs text-rose-400">{recordPastError}</div>
              )}
            </form>
          </div>

          {/* Right 7 Cols: SQLite Persistent Payment Ledger */}
          <div className="lg:col-span-7 min-w-0 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <Database className="h-4 w-4 text-cyan-400 shrink-0" />
                <span className="text-xs font-mono font-bold uppercase text-slate-300">
                  {L('Persistent Payment Ledger', 'ನಿರಂತರ ಪಾವತಿ ಲೆಡ್ಜರ್', 'स्थायी भुगतान लेज़र')} ({paymentRecords.length})
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2 max-w-full">
                <span className="rounded border border-slate-700 bg-slate-900 px-2 py-0.5 text-[10px] font-mono text-slate-300 break-all">
                  {sessionInfo?.isAuthenticated && sessionInfo.email
                    ? sessionInfo.email
                    : L('Session-Scoped Storage', 'ಸೆಷನ್-ವ್ಯಾಪ್ತಿಯ ಸಂಗ್ರಹಣೆ', 'सत्र-स्तरीय संग्रहण')}
                </span>
                <button
                  type="button"
                  onClick={() => void refreshPaymentRecords()}
                  disabled={paymentRecordsLoading}
                  className="rounded border border-slate-700 bg-slate-900 px-2 py-0.5 text-[10px] font-mono text-cyan-300 hover:text-white cursor-pointer flex items-center gap-1"
                >
                  <RefreshCw className={`h-3 w-3 ${paymentRecordsLoading ? 'animate-spin' : ''}`} />
                  <span>{L('Refresh', 'ರಿಫ್ರೆಶ್', 'रीफ़्रेश')}</span>
                </button>
              </div>
            </div>

            {paymentRecords.length === 0 ? (
              <div className="h-56 rounded-xl border border-slate-800 bg-[#050a17] flex flex-col items-center justify-center text-center p-4 gap-2">
                <Clock className="h-8 w-8 text-slate-500" />
                <div className="text-sm font-bold text-slate-300">
                  {L(
                    'No Server-Persisted Payment Records Yet',
                    'ಇನ್ನೂ ಯಾವುದೇ ಸರ್ವರ್-ಸಂಗ್ರಹಿಸಿದ ಪಾವತಿ ದಾಖಲೆಗಳಿಲ್ಲ',
                    'अभी तक कोई सर्वर-सहेजा गया भुगतान रिकॉर्ड नहीं है'
                  )}
                </div>
                <p className="text-xs text-slate-500 max-w-sm">
                  {L(
                    'Analyze a payment above to screen risk, pay via UPI QR or Cashfree Secure Web Checkout, or log an external UTR reference.',
                    'ಅಪಾಯ ಪರಿಶೀಲಿಸಲು, UPI QR ಅಥವಾ Cashfree ಸುರಕ್ಷಿತ ವೆಬ್ ಚೆಕ್‌ಔಟ್ ಮೂಲಕ ಪಾವತಿಸಲು ಅಥವಾ ಬಾಹ್ಯ UTR ಉಲ್ಲೇಖವನ್ನು ದಾಖಲಿಸಲು ಮೇಲಿನ ಪಾವತಿಯನ್ನು ವಿಶ್ಲೇಷಿಸಿ.',
                    'जोखिम जांचने, UPI QR या Cashfree सिक्योर वेब चेकआउट से भुगतान करने, या बाहरी UTR संदर्भ लॉग करने के लिए ऊपर भुगतान का विश्लेषण करें।'
                  )}
                </p>
              </div>
            ) : (
              <div className="space-y-2.5 max-h-[60dvh] sm:max-h-96 overflow-y-auto pr-1">
                {paymentRecords.map((rec) => (
                  <div
                    key={rec.id}
                    className="rounded-xl border border-slate-800 bg-[#050a17] p-3.5 space-y-2 min-w-0"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 min-w-0">
                        {rec.paymentStatus === 'Successful' ? (
                          <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
                        ) : rec.paymentStatus === 'Failed' ? (
                          <XCircle className="h-4 w-4 text-rose-400 shrink-0" />
                        ) : rec.paymentStatus === 'Cancelled' ? (
                          <Ban className="h-4 w-4 text-slate-400 shrink-0" />
                        ) : (
                          <Clock className="h-4 w-4 text-amber-400 shrink-0" />
                        )}
                        <span className="font-mono text-xs font-bold text-white break-all">
                          {rec.id}
                        </span>
                        <span
                          className={`rounded px-1.5 py-0.5 text-[10px] font-mono font-bold border ${
                            rec.serverVerified
                              ? 'bg-emerald-950/70 border-emerald-500/40 text-emerald-200'
                              : 'bg-amber-950/60 border-amber-500/40 text-amber-200'
                          }`}
                        >
                          {rec.webhookVerified
                            ? L('WEBHOOK HMAC VERIFIED', 'ವೆಬ್‌ಹುಕ್ HMAC ಪರಿಶೀಲಿತ', 'वेबहुक HMAC सत्यापित')
                            : rec.serverVerified
                              ? L('SERVER VERIFIED', 'ಸರ್ವರ್ ಪರಿಶೀಲಿತ', 'सर्वर सत्यापित')
                              : L('EXTERNAL · UNVERIFIED', 'ಬಾಹ್ಯ · ಪರಿಶೀಲಿಸಿಲ್ಲ', 'बाहरी · असत्यापित')}
                        </span>
                      </div>

                      <span
                        className={`rounded-md px-2 py-0.5 text-[11px] font-mono font-bold border ${
                          rec.paymentStatus === 'Successful'
                            ? 'border-emerald-500/40 bg-emerald-950/40 text-emerald-300'
                            : rec.paymentStatus === 'Failed'
                              ? 'border-rose-500/40 bg-rose-950/40 text-rose-300'
                              : rec.paymentStatus === 'Cancelled'
                                ? 'border-slate-600 bg-slate-900 text-slate-300'
                                : 'border-amber-500/40 bg-amber-950/40 text-amber-300'
                        }`}
                      >
                        {localizeLifecycleStatus(rec.paymentStatus)}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-300 [overflow-wrap:anywhere]">
                      <span className="min-w-0">
                        {L('To', 'ಗೆ', 'प्राप्तकर्ता')}{' '}
                        <strong className="font-mono text-cyan-300 break-all">{rec.recipientUpiId}</strong>
                        {rec.recipientName ? ` (${rec.recipientName})` : ''} ·{' '}
                        <strong className="text-white">
                          ₹{rec.amount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                        </strong>
                      </span>
                      <span className="text-[11px] font-mono text-slate-400">
                        {localizePaymentMethod(rec.paymentMethod)} · {L('Risk:', 'ಅಪಾಯ:', 'जोखिम:')}{' '}
                        {rec.riskScore}/100 ({localizeVerdict(rec.riskClassification)})
                      </span>
                    </div>

                    {rec.statusMessage && (
                      <p className="text-[11px] text-slate-400 leading-relaxed [overflow-wrap:anywhere]">
                        {rec.statusMessage}
                      </p>
                    )}

                    <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] font-mono text-slate-500 [overflow-wrap:anywhere]">
                      <span className="break-all">
                        {rec.providerOrderId ? `${L('Order:', 'ಆರ್ಡರ್:', 'ऑर्डर:')} ${rec.providerOrderId}` : ''}
                        {rec.providerOrderId && rec.utrRef ? ' · ' : ''}
                        {rec.utrRef ? `UTR/Ref: ${rec.utrRef}` : ''}
                      </span>
                      <span>
                        {L('Updated', 'ನವೀಕರಿಸಲಾಗಿದೆ', 'अपडेट किया गया')}{' '}
                        {formatDateTimeIST(rec.updatedAt, dateLocale)}
                      </span>
                    </div>

                    {rec.providerOrderId && rec.paymentMethod === 'Cashfree Secure Checkout' && (
                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-slate-800/80">
                        <span className="text-[10px] font-mono text-slate-400">
                          {rec.cfPaymentId
                            ? `${L('Cashfree Payment ID:', 'Cashfree ಪಾವತಿ ID:', 'Cashfree भुगतान ID:')} ${rec.cfPaymentId}`
                            : L('Cashfree Order', 'Cashfree ಆರ್ಡರ್', 'Cashfree ऑर्डर')}
                        </span>
                        <button
                          type="button"
                          onClick={() => verifyCashfreeOrderOnBackend(rec.providerOrderId!)}
                          disabled={verifyingOrderId === rec.providerOrderId}
                          className="rounded border border-cyan-500/40 bg-cyan-950/40 px-2.5 py-1 text-[11px] font-mono text-cyan-300 hover:text-white cursor-pointer flex items-center gap-1 disabled:opacity-50"
                        >
                          {verifyingOrderId === rec.providerOrderId ? (
                            <Loader2 className="h-3 w-3 animate-spin" />
                          ) : (
                            <RefreshCw className="h-3 w-3" />
                          )}
                          <span>
                            {L(
                              'Verify Status with Cashfree',
                              'Cashfree ನೊಂದಿಗೆ ಸ್ಥಿತಿ ಪರಿಶೀಲಿಸಿ',
                              'Cashfree से स्थिति सत्यापित करें'
                            )}
                          </span>
                        </button>
                      </div>
                    )}

                    {!rec.serverVerified &&
                      rec.paymentMethod !== 'Cashfree Secure Checkout' &&
                      rec.paymentStatus !== 'Successful' &&
                      rec.paymentStatus !== 'Failed' &&
                      rec.paymentStatus !== 'Cancelled' && (
                        <div className="flex flex-wrap items-center gap-2 pt-1.5 border-t border-slate-800/80">
                          <span className="text-[11px] text-slate-400">
                            {L('Update external status:', 'ಬಾಹ್ಯ ಸ್ಥಿತಿ ನವೀಕರಿಸಿ:', 'बाहरी स्थिति अपडेट करें:')}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              void handleUpdateDbPaymentStatus(rec.id, 'Pending Verification')
                            }
                            className="min-h-[38px] sm:min-h-0 rounded border border-amber-500/40 bg-amber-950/40 px-2.5 py-1 sm:py-0.5 text-[11px] font-mono text-amber-200 hover:text-white cursor-pointer"
                          >
                            {L('Pending Verification', 'ಪರಿಶೀಲನೆ ಬಾಕಿ', 'सत्यापन लंबित')}
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleUpdateDbPaymentStatus(rec.id, 'Failed')}
                            className="min-h-[38px] sm:min-h-0 rounded border border-rose-500/40 bg-rose-950/40 px-2.5 py-1 sm:py-0.5 text-[11px] font-mono text-rose-300 hover:text-white cursor-pointer"
                          >
                            {L('Mark Failed', 'ವಿಫಲ ಎಂದು ಗುರುತಿಸಿ', 'विफल चिह्नित करें')}
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleUpdateDbPaymentStatus(rec.id, 'Cancelled')}
                            className="min-h-[38px] sm:min-h-0 rounded border border-slate-700 bg-slate-900 px-2.5 py-1 sm:py-0.5 text-[11px] font-mono text-slate-300 hover:text-white cursor-pointer"
                          >
                            {L('Mark Cancelled', 'ರದ್ದು ಎಂದು ಗುರುತಿಸಿ', 'रद्द चिह्नित करें')}
                          </button>
                        </div>
                      )}
                  </div>
                ))}
              </div>
            )}

            {transactions.length > 0 && (
              <details className="rounded-xl border border-slate-800/80 bg-[#040814] p-3">
                <summary className="cursor-pointer text-[11px] font-mono font-bold text-slate-400 hover:text-slate-200">
                  {L('Local Browser Activity History', 'ಸ್ಥಳೀಯ ಬ್ರೌಸರ್ ಚಟುವಟಿಕೆ ಇತಿಹಾಸ', 'स्थानीय ब्राउज़र गतिविधि इतिहास')} ({transactions.length})
                </summary>
                <div className="mt-2.5 space-y-2 max-h-56 overflow-y-auto pr-1">
                  {transactions.map((tx) => (
                    <div
                      key={tx.id}
                      className="rounded-lg border border-slate-800 bg-[#050a17] p-2.5 text-xs space-y-1"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-mono font-bold text-white">{tx.utrOrTxnId}</span>
                        <span className="font-mono text-[11px] text-slate-300">
                          {localizeLifecycleStatus(tx.status)}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-400">
                        {L('To', 'ಗೆ', 'प्राप्तकर्ता')} {tx.upiId} · ₹
                        {tx.amount.toLocaleString('en-IN', { minimumFractionDigits: 2 })} ·{' '}
                        {localizePaymentMethod(tx.providerMode)}
                      </div>
                      {(tx.status === 'Awaiting Payment' || tx.status === 'Pending Verification') &&
                        !tx.isDemo &&
                        tx.providerMode !== 'Cashfree Test Gateway' && (
                          <div className="flex flex-wrap items-center gap-2 pt-1">
                            <button
                              type="button"
                              onClick={() =>
                                handleUpdatePendingTxStatus(tx.id, 'Pending Verification')
                              }
                              className="min-h-[38px] sm:min-h-0 rounded border border-amber-500/40 bg-amber-950/40 px-2.5 py-1 sm:py-0.5 text-[10px] font-mono text-amber-200 hover:text-white cursor-pointer"
                            >
                              {L('Pending Verification', 'ಪರಿಶೀಲನೆ ಬಾಕಿ', 'सत्यापन लंबित')}
                            </button>
                            <button
                              type="button"
                              onClick={() => handleUpdatePendingTxStatus(tx.id, 'Failed')}
                              className="min-h-[38px] sm:min-h-0 rounded border border-rose-500/40 bg-rose-950/40 px-2.5 py-1 sm:py-0.5 text-[10px] font-mono text-rose-300 hover:text-white cursor-pointer"
                            >
                              {L('Mark Failed', 'ವಿಫಲ ಎಂದು ಗುರುತಿಸಿ', 'विफल चिह्नित करें')}
                            </button>
                            <button
                              type="button"
                              onClick={() => handleUpdatePendingTxStatus(tx.id, 'Cancelled')}
                              className="min-h-[38px] sm:min-h-0 rounded border border-slate-700 bg-slate-900 px-2.5 py-1 sm:py-0.5 text-[10px] font-mono text-slate-300 hover:text-white cursor-pointer"
                            >
                              {L('Mark Cancelled', 'ರದ್ದು ಎಂದು ಗುರುತಿಸಿ', 'रद्द चिह्नित करें')}
                            </button>
                          </div>
                        )}
                    </div>
                  ))}
                </div>
              </details>
            )}
          </div>
        </div>
      </HolographicPanel>
    </div>
  );
};
