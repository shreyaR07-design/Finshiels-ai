import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  MessageSquareWarning,
  Sparkles,
  ShieldAlert,
  BookmarkPlus,
  RefreshCw,
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Copy,
  Info,
  ShieldCheck,
  BotMessageSquare,
  RotateCcw,
  Trash2,
  Clock,
  Gift,
  UserX,
  CreditCard,
  SearchCode,
  XCircle,
  History,
  ChevronRight,
  Upload,
  Camera,
  Image as ImageIcon,
  FileAudio,
  X,
  User,
  Phone,
  Flag,
} from 'lucide-react';
import {
  AiStatusInfo,
  HelpCenterSessionInfo,
  ScamAnalysisResult,
  ScamClassification,
  ScamIndicatorCategory,
  ScamScanHistoryEntry,
  IncidentRecord,
} from '../../types';
import { analyzeScamMessage } from '../../services/api';
import {
  createSpamReportInSupabase,
  fetchMySpamReports,
  updateSpamReportStatusInSupabase,
} from '../../services/supabaseService';
import { extractQrPayloadFromDataUrl } from '../../services/imageQrHelper';
import {
  getScamScanHistory,
  saveScamScanHistory,
  deleteScamScanHistoryEntry,
  clearScamScanHistory,
} from '../../services/storage';
import { RiskBadge } from '../common/RiskBadge';
import { RiskGauge3D } from '../3d/RiskGauge3D';
import { HolographicPanel } from '../3d/HolographicPanel';
import { DepthCard } from '../3d/DepthCard';
import { ThreeDButton } from '../3d/ThreeDButton';
import { AudioTranscribeButton } from '../common/AudioTranscribeButton';
import { useToast } from '../common/Toast';
import { useLanguage } from '../../i18n/LanguageContext';
import {
  formatDateOnlyIST,
  formatDateTimeIST,
  formatTimeOnlyIST,
} from '../../utils/dateTime';

interface ScamDetectionModuleProps {
  onSaveAsIncident: (
    incident: Omit<IncidentRecord, 'id' | 'caseNumber' | 'createdAt' | 'updatedAt' | 'notes'>
  ) => Promise<IncidentRecord | void> | void;
  onSyncIncident?: (incident: IncidentRecord) => void;
  onNavigateToCopilot: (contextText: string) => void;
  aiStatus?: AiStatusInfo;
  authSession?: HelpCenterSessionInfo | null;
  onRequireAuth?: (featureLabel?: string) => void;
}

const CHANNEL_OPTIONS = [
  'SMS',
  'Email',
  'WhatsApp Message',
  'Payment Request',
  'Voice Call / Audio',
  'Telegram / Other',
] as const;

const THREAT_DIMENSIONS: {
  category: ScamIndicatorCategory;
  description: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  {
    category: 'Suspicious Words',
    description: 'Phishing vocabulary, credential/OTP bait & deceptive links',
    icon: SearchCode,
  },
  {
    category: 'Urgency Tactics',
    description: 'Artificial countdowns, suspension & penalty threats',
    icon: Clock,
  },
  {
    category: 'Fake Rewards',
    description: 'Unrealistic payouts, lotteries, cashback & bonus traps',
    icon: Gift,
  },
  {
    category: 'Impersonation',
    description: 'Spoofed banks, recruiters, officers & support agents',
    icon: UserX,
  },
  {
    category: 'Payment Requests',
    description: 'Advance deposits, token fees & reverse UPI PIN demands',
    icon: CreditCard,
  },
];

const SAMPLE_MESSAGES: {
  label: string;
  channel: (typeof CHANNEL_OPTIONS)[number];
  badge: string;
  text: string;
}[] = [
  {
    label: 'Bank KYC Phishing SMS',
    channel: 'SMS',
    badge: 'High Risk Sample',
    text: 'Dear HDFC customer, your NetBanking account #8291 will be suspended within 2 hours due to unverified KYC. Immediately update your PAN and submit OTP at http://hdfc-kyc-service.xyz to restore your account.',
  },
  {
    label: 'CEO / Vendor Invoice Email',
    channel: 'Email',
    badge: 'Impersonation Sample',
    text: 'URGENT: Hi, I am in a confidential board meeting and cannot take calls. Please process an immediate wire payment of $4,850 to our new vendor account before 4:00 PM today to avoid contract cancellation. Reply once paid.',
  },
  {
    label: 'WhatsApp Job & Reward Scam',
    channel: 'WhatsApp Message',
    badge: 'Fake Reward Sample',
    text: 'Hello! I am Sarah from Google HR. You have been shortlisted for easy daily review tasks! Earn ₹5,000 to ₹35,000 daily plus a ₹2,500 welcome bonus. Pay a refundable registration fee of ₹1,000 now to unlock your payout.',
  },
  {
    label: 'Reverse UPI PIN Payment Request',
    channel: 'Payment Request',
    badge: 'Payment Trap Sample',
    text: 'I finalized your listing for ₹12,000. I am an Army officer and just sent an official payment request QR. Scan it on Google Pay and enter your 6-digit UPI PIN immediately to claim the ₹12,000 refund into your account.',
  },
  {
    label: 'Utility Disconnection Threat',
    channel: 'SMS',
    badge: 'Urgency Sample',
    text: 'Dear Consumer, your electricity power will be disconnected at 9:30 PM tonight because your last month bill was not updated. Immediately call Mr. Verma at 98112-99812 or pay ₹10 verification fee to prevent blackout.',
  },
  {
    label: 'Legitimate Bank Debit Alert',
    channel: 'SMS',
    badge: 'Safe Control Sample',
    text: `Your a/c no. XX4019 is debited by INR 450.00 on ${formatDateOnlyIST(new Date())} at Swiggy UPI Ref 629104. Avl Bal: INR 28,490.50. If not done by you, SMS BLOCK to 56767.`,
  },
];

function getClassificationConfig(classification: ScamClassification) {
  switch (classification) {
    case 'Safe':
      return {
        label: 'Safe',
        subtitle: 'No deceptive fraud signals detected',
        icon: ShieldCheck,
        badgeClass: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40',
        bannerClass: 'border-emerald-500/35 bg-emerald-950/25',
        glow: 'emerald' as const,
        highlightClass: 'bg-emerald-500/20 border-emerald-400/40 text-emerald-200',
      };
    case 'Suspicious':
      return {
        label: 'Suspicious',
        subtitle: 'Caution advised — verify independently before acting',
        icon: AlertTriangle,
        badgeClass: 'bg-amber-500/15 text-amber-300 border-amber-500/40',
        bannerClass: 'border-amber-500/35 bg-amber-950/25',
        glow: 'amber' as const,
        highlightClass: 'bg-amber-500/25 border-amber-400/50 text-amber-100',
      };
    case 'High Risk':
      return {
        label: 'High Risk',
        subtitle: 'Strong scam indicators — do not pay, click, or share codes',
        icon: ShieldAlert,
        badgeClass: 'bg-rose-500/15 text-rose-300 border-rose-500/40',
        bannerClass: 'border-rose-500/40 bg-rose-950/30',
        glow: 'rose' as const,
        highlightClass: 'bg-rose-500/25 border-rose-400/50 text-rose-100',
      };
  }
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function renderHighlightedPayload(
  text: string,
  phrases: string[],
  highlightClass: string
): React.ReactNode {
  const uniquePhrases = Array.from(
    new Set(
      phrases
        .map((p) => p.trim())
        .filter((p) => p.length >= 2)
    )
  ).sort((a, b) => b.length - a.length);

  if (uniquePhrases.length === 0) {
    return text;
  }

  const pattern = new RegExp(`(${uniquePhrases.map(escapeRegex).join('|')})`, 'gi');
  const parts = text.split(pattern);

  return parts.map((part, idx) => {
    const isMatch = uniquePhrases.some((p) => p.toLowerCase() === part.toLowerCase());
    if (!isMatch) {
      return <React.Fragment key={idx}>{part}</React.Fragment>;
    }
    return (
      <mark
        key={idx}
        className={`rounded border px-1 py-0.5 font-semibold ${highlightClass}`}
      >
        {part}
      </mark>
    );
  });
}

export const ScamDetectionModule: React.FC<ScamDetectionModuleProps> = ({
  onSaveAsIncident,
  onSyncIncident,
  onNavigateToCopilot,
  aiStatus,
  authSession,
  onRequireAuth,
}) => {
  const [inputText, setInputText] = useState('');
  const [senderName, setSenderName] = useState('');
  const [senderContact, setSenderContact] = useState('');
  const [contextType, setContextType] = useState<(typeof CHANNEL_OPTIONS)[number]>('SMS');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [result, setResult] = useState<ScamAnalysisResult | null>(null);
  const [recentScans, setRecentScans] = useState<ScamScanHistoryEntry[]>(() => getScamScanHistory());
  const [activeHistoryId, setActiveHistoryId] = useState<string | null>(null);
  const [scannedRecord, setScannedRecord] = useState<IncidentRecord | null>(null);
  const [scanSaveSuccess, setScanSaveSuccess] = useState(false);
  const [scanSaveError, setScanSaveError] = useState<string | null>(null);
  const [savedSuccess, setSavedSuccess] = useState(false);
  const [submittingReport, setSubmittingReport] = useState(false);
  const [reportingId, setReportingId] = useState<string | null>(null);
  const [reportError, setReportError] = useState<string | null>(null);
  const [reportedRecord, setReportedRecord] = useState<IncidentRecord | null>(null);
  const [submittedReports, setSubmittedReports] = useState<IncidentRecord[]>([]);
  const [reportsLoading, setReportsLoading] = useState(false);
  const [reportsError, setReportsError] = useState<string | null>(null);
  const [copySuccess, setCopySuccess] = useState(false);
  const [attachedImage, setAttachedImage] = useState<{
    base64: string;
    mimeType: string;
    name: string;
  } | null>(null);
  const [uploadedAudioMeta, setUploadedAudioMeta] = useState<{
    fileName?: string;
    modelName?: string;
    transcript: string;
  } | null>(null);
  const [audioStatusMsg, setAudioStatusMsg] = useState<string | null>(null);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const cameraStreamRef = useRef<MediaStream | null>(null);
  const reportRef = useRef<HTMLDivElement | null>(null);
  const { addToast } = useToast();
  const { language, t, localizeClassification } = useLanguage();
  const dateLocale = language === 'kn' ? 'kn-IN' : language === 'hi' ? 'hi-IN' : 'en-IN';
  const L = (enText: string, knText: string, hiText: string) =>
    language === 'kn' ? knText : language === 'hi' ? hiText : enText;

  const channelLabel = (ch: string) => {
    if (ch === 'Email') return L('Email', 'ಇಮೇಲ್', 'ईमेल');
    if (ch === 'WhatsApp Message') return L('WhatsApp Message', 'WhatsApp ಸಂದೇಶ', 'WhatsApp संदेश');
    if (ch === 'Payment Request') return L('Payment Request', 'ಪಾವತಿ ವಿನಂತಿ', 'भुगतान अनुरोध');
    if (ch === 'Voice Call / Audio') return L('Voice Call / Audio', 'ಧ್ವನಿ ಕರೆ / ಆಡಿಯೋ', 'वॉयस कॉल / ऑडियो');
    if (ch === 'Telegram / Other') return L('Telegram / Other', 'Telegram / ಇತರೆ', 'Telegram / अन्य');
    return ch;
  };

  const localizedThreatDimensions = THREAT_DIMENSIONS.map((dim) => {
    if (dim.category === 'Suspicious Words') {
      return {
        ...dim,
        label: L('Suspicious Words', 'ಅನುಮಾನಾಸ್ಪದ ಪದಗಳು', 'संदिग्ध शब्द'),
        description: L(dim.description, 'ಫಿಶಿಂಗ್ ಪದಗಳು, OTP ಆಮಿಷ ಮತ್ತು ವಂಚನೆಯ ಲಿಂಕ್‌ಗಳು', 'फ़िशिंग शब्दावली, OTP झांसा और भ्रामक लिंक'),
      };
    }
    if (dim.category === 'Urgency Tactics') {
      return {
        ...dim,
        label: L('Urgency Tactics', 'ತುರ್ತು ಒತ್ತಡ ತಂತ್ರ', 'अत्यावश्यक दबाव की चाल'),
        description: L(dim.description, 'ಖಾತೆ ಸ್ಥಗಿತ, ದಂಡ ಮತ್ತು ತಕ್ಷಣದ ಕ್ರಮದ ಬೆದರಿಕೆಗಳು', 'नकली समयसीमा, खाता बंद करने और जुर्माने की धमकी'),
      };
    }
    if (dim.category === 'Fake Rewards') {
      return {
        ...dim,
        label: L('Fake Rewards', 'ನಕಲಿ ಬಹುಮಾನಗಳು', 'नकली इनाम'),
        description: L(dim.description, 'ಅವಾಸ್ತವಿಕ ಲಾಭ, ಲಾಟರಿ, ಕ್ಯಾಶ್‌ಬ್ಯಾಕ್ ಮತ್ತು ಬೋನಸ್ ಆಮಿಷ', 'अवास्तविक इनाम, लॉटरी, कैशबैक और बोनस जाल'),
      };
    }
    if (dim.category === 'Impersonation') {
      return {
        ...dim,
        label: L('Impersonation', 'ನಕಲಿ ಗುರುತು', 'नकली पहचान'),
        description: L(dim.description, 'ಬ್ಯಾಂಕ್, ನೇಮಕಾತಿದಾರರು ಮತ್ತು ಅಧಿಕಾರಿಗಳ ಸೋಗು', 'नकली बैंक, भर्तीकर्ता, अधिकारी और सहायता एजेंट'),
      };
    }
    return {
      ...dim,
      label: L('Payment Requests', 'ಪಾವತಿ ವಿನಂತಿಗಳು', 'भुगतान अनुरोध'),
      description: L(dim.description, 'ಮುಂಗಡ ಹಣ, ನೋಂದಣಿ ಶುಲ್ಕ ಮತ್ತು UPI PIN ಒತ್ತಾಯ', 'अग्रिम जमा, टोकन शुल्क और रिवर्स UPI PIN की मांग'),
    };
  });

  const sampleTitleByIdx = (idx: number) => {
    const map = [
      L('Bank KYC Phishing SMS', 'ಬ್ಯಾಂಕ್ KYC ಫಿಶಿಂಗ್ SMS', 'बैंक KYC फ़िशिंग SMS'),
      L('CEO / Vendor Invoice Email', 'CEO / ಬಿಲ್ ವಂಚನೆ ಇಮೇಲ್', 'CEO / विक्रेता चालान ईमेल'),
      L('WhatsApp Job & Reward Scam', 'WhatsApp ಉದ್ಯೋಗ ಮತ್ತು ಬಹುಮಾನ ವಂಚನೆ', 'WhatsApp नौकरी और इनाम घोटाला'),
      L('Reverse UPI PIN Payment Request', 'UPI PIN ಪಾವತಿ ವಂಚನೆ', 'रिवर्स UPI PIN भुगतान जाल'),
      L('Utility Disconnection Threat', 'ವಿದ್ಯುತ್ ಕಡಿತ ಬೆದರಿಕೆ SMS', 'बिजली काटने की धमकी SMS'),
      L('Legitimate Bank Debit Alert', 'ನಿಜವಾದ ಬ್ಯಾಂಕ್ ಖರ್ಚು ಸಂದೇಶ', 'वैध बैंक डेबिट अलर्ट'),
    ];
    return map[idx] || SAMPLE_MESSAGES[idx]?.label || '';
  };

  const stopCameraStream = () => {
    if (cameraStreamRef.current) {
      cameraStreamRef.current.getTracks().forEach((track) => track.stop());
      cameraStreamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraOpen(false);
  };

  const loadSubmittedReports = useCallback(async () => {
    if (!authSession?.isAuthenticated) {
      setSubmittedReports([]);
      setReportsError(null);
      setReportsLoading(false);
      return;
    }
    setReportsLoading(true);
    setReportsError(null);
    try {
      const list = await fetchMySpamReports();
      setSubmittedReports(list);
    } catch (err: any) {
      setReportsError(
        err?.message ||
          'Unable to load your submitted spam reports from Supabase.'
      );
    } finally {
      setReportsLoading(false);
    }
  }, [authSession?.isAuthenticated, authSession?.userId]);

  useEffect(() => {
    void loadSubmittedReports();
  }, [loadSubmittedReports]);

  useEffect(() => {
    return () => {
      if (cameraStreamRef.current) {
        cameraStreamRef.current.getTracks().forEach((track) => track.stop());
        cameraStreamRef.current = null;
      }
    };
  }, []);

  const handleOpenCamera = async () => {
    setCameraError(null);
    setValidationError(null);
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setCameraError(
        L(
          'Camera access is not supported in this browser or context. You can upload an image file instead.',
          'ಈ ಬ್ರೌಸರ್‌ನಲ್ಲಿ ಕ್ಯಾಮೆರಾ ಪ್ರವೇಶ ಬೆಂಬಲಿತವಾಗಿಲ್ಲ. ಬದಲಿಗೆ ನೀವು ಚಿತ್ರದ ಫೈಲ್ ಅನ್ನು ಅಪ್‌ಲೋಡ್ ಮಾಡಬಹುದು.',
          'इस ब्राउज़र में कैमरा एक्सेस समर्थित नहीं है। आप इसके बजाय छवि फ़ाइल अपलोड कर सकते हैं।'
        )
      );
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' } },
        audio: false,
      });
      cameraStreamRef.current = stream;
      setCameraOpen(true);
      setTimeout(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          void videoRef.current.play().catch(() => undefined);
        }
      }, 50);
    } catch (err: any) {
      const msg =
        err?.name === 'NotAllowedError'
          ? L(
              'Camera permission was denied. Allow camera access in browser settings or upload an image.',
              'ಕ್ಯಾಮೆರಾ ಅನುಮತಿ ನಿರಾಕರಿಸಲಾಗಿದೆ. ಬ್ರೌಸರ್ ಸೆಟ್ಟಿಂಗ್‌ಗಳಲ್ಲಿ ಅನುಮತಿ ನೀಡಿ ಅಥವಾ ಚಿತ್ರ ಅಪ್‌ಲೋಡ್ ಮಾಡಿ.',
              'कैमरा अनुमति अस्वीकृत। ब्राउज़र सेटिंग में कैमरा अनुमति दें या छवि अपलोड करें।'
            )
          : err?.name === 'NotFoundError'
            ? L(
                'No camera device was detected. Please upload an image screenshot instead.',
                'ಯಾವುದೇ ಕ್ಯಾಮೆರಾ ಸಾಧನ ಕಂಡುಬಂದಿಲ್ಲ. ದಯವಿಟ್ಟು ಸ್ಕ್ರೀನ್‌ಶಾಟ್ ಚಿತ್ರವನ್ನು ಅಪ್‌ಲೋಡ್ ಮಾಡಿ.',
                'कोई कैमरा डिवाइस नहीं मिला। कृपया इसके बजाय स्क्रीनशॉट छवि अपलोड करें।'
              )
            : err?.message ||
              L(
                'Unable to start camera stream.',
                'ಕ್ಯಾಮೆರಾ ಸ್ಟ್ರೀಮ್ ಪ್ರಾರಂಭಿಸಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ.',
                'कैमरा स्ट्रीम शुरू करने में असमर्थ।'
              );
      setCameraError(msg);
      stopCameraStream();
    }
  };

  const handleCaptureCameraFrame = () => {
    const video = videoRef.current;
    if (!video || video.videoWidth === 0 || video.videoHeight === 0) {
      setCameraError(
        L(
          'Camera video frame is not ready yet. Please wait a moment and capture again.',
          'ಕ್ಯಾಮೆರಾ ವೀಡಿಯೊ ಫ್ರೇಮ್ ಇನ್ನೂ ಸಿದ್ಧವಾಗಿಲ್ಲ. ದಯವಿಟ್ಟು ಸ್ವಲ್ಪ ಸಮಯ ಕಾಯಿರಿ ಮತ್ತು ಮತ್ತೆ ಸೆರೆಹಿಡಿಯಿರಿ.',
          'कैमरा वीडियो फ़्रेम अभी तैयार नहीं है। कृपया थोड़ा प्रतीक्षा करें और फिर से कैप्चर करें।'
        )
      );
      return;
    }
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      setCameraError(L('Could not read camera frame.', 'ಕ್ಯಾಮೆರಾ ಫ್ರೇಮ್ ಓದಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ.', 'कैमरा फ़्रेम पढ़ने में असमर्थ।'));
      return;
    }
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const dataUrl = canvas.toDataURL('image/png');
    setAttachedImage({
      base64: dataUrl,
      mimeType: 'image/png',
      name: `camera-capture-${Date.now()}.png`,
    });
    setResult(null);
    setErrorMsg(null);
    setValidationError(null);
    stopCameraStream();
  };

  const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const allowedTypes = ['image/png', 'image/jpeg', 'image/webp', 'image/gif'];
    if (!allowedTypes.includes(file.type)) {
      setValidationError(
        L(
          'Unsupported image format. Please upload a PNG, JPEG, WebP, or GIF image.',
          'ಬೆಂಬಲಿತವಲ್ಲದ ಚಿತ್ರದ ಸ್ವರೂಪ. ದಯವಿಟ್ಟು PNG, JPEG, WebP ಅಥವಾ GIF ಚಿತ್ರವನ್ನು ಅಪ್‌ಲೋಡ್ ಮಾಡಿ.',
          'असमर्थित छवि प्रारूप। कृपया PNG, JPEG, WebP या GIF छवि अपलोड करें।'
        )
      );
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setValidationError(
        L(
          'Image size exceeds the 10MB limit. Please choose a smaller file.',
          'ಚಿತ್ರದ ಗಾತ್ರ 10MB ಮಿತಿಯನ್ನು ಮೀರಿದೆ. ದಯವಿಟ್ಟು ಚಿಕ್ಕ ಫೈಲ್ ಆಯ್ಕೆಮಾಡಿ.',
          'छवि का आकार 10MB की सीमा से अधिक है। कृपया छोटी फ़ाइल चुनें।'
        )
      );
      return;
    }

    const reader = new FileReader();
    reader.onload = (ev) => {
      const dataUrl = ev.target?.result;
      if (typeof dataUrl === 'string' && dataUrl.startsWith('data:image/')) {
        setAttachedImage({
          base64: dataUrl,
          mimeType: file.type,
          name: file.name,
        });
        setValidationError(null);
        setErrorMsg(null);
        setResult(null);
        setActiveHistoryId(null);
      } else {
        setValidationError(
          L('Unable to read the selected image file.', 'ಆಯ್ಕೆಮಾಡಿದ ಚಿತ್ರ ಫೈಲ್ ಓದಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ.', 'चयनित छवि फ़ाइल पढ़ने में असमर्थ।')
        );
      }
    };
    reader.onerror = () => {
      setValidationError(
        L(
          'Failed to read the selected image file. Please try another file.',
          'ಆಯ್ಕೆಮಾಡಿದ ಚಿತ್ರ ಫೈಲ್ ಓದಲು ವಿಫಲವಾಗಿದೆ. ದಯವಿಟ್ಟು ಬೇರೆ ಫೈಲ್ ಪ್ರಯತ್ನಿಸಿ.',
          'चयनित छवि फ़ाइल पढ़ने में विफल। कृपया दूसरी फ़ाइल आज़माएँ।'
        )
      );
    };
    reader.readAsDataURL(file);
  };

  const runAnalysis = async (
    textToAnalyze: string,
    channel: string,
    imagePayload?: { base64: string; mimeType: string; name: string } | null
  ) => {
    const trimmed = textToAnalyze.trim();
    const activeImage = imagePayload !== undefined ? imagePayload : attachedImage;
    if (!trimmed && !activeImage) {
      setValidationError(
        L(
          'Please paste a suspicious SMS, email, WhatsApp message, or attach an image/camera capture before running AI analysis.',
          'ವಿಶ್ಲೇಷಣೆಗೂ ಮುನ್ನ ದಯವಿಟ್ಟು ಅನುಮಾನಾಸ್ಪದ SMS, ಇಮೇಲ್, WhatsApp ಸಂದೇಶವನ್ನು ಅಂಟಿಸಿ ಅಥವಾ ಚಿತ್ರ ಲಗತ್ತಿಸಿ.',
          'विश्लेषण चलाने से पहले कृपया संदिग्ध SMS, ईमेल, WhatsApp संदेश पेस्ट करें या छवि संलग्न करें।'
        )
      );
      return;
    }

    if (trimmed.length > 10000) {
      setValidationError(
        L(
          'Message exceeds the 10,000 character limit. Please shorten the text.',
          'ಸಂದೇಶವು 10,000 ಅಕ್ಷರಗಳ ಮಿತಿಯನ್ನು ಮೀರಿದೆ. ದಯವಿಟ್ಟು ಪಠ್ಯವನ್ನು ಚಿಕ್ಕದಾಗಿಸಿ.',
          'संदेश 10,000 अक्षरों की सीमा से अधिक है। कृपया टेक्स्ट छोटा करें।'
        )
      );
      return;
    }

    setValidationError(null);
    setErrorMsg(null);
    setReportError(null);
    setScanSaveError(null);
    setScanSaveSuccess(false);
    setScannedRecord(null);
    setLoading(true);
    setSavedSuccess(false);
    setReportedRecord(null);

    try {
      let qrPayload: string | undefined;
      if (activeImage?.base64) {
        const extractedQr = await extractQrPayloadFromDataUrl(activeImage.base64);
        if (extractedQr) {
          qrPayload = extractedQr;
        }
      }

      const data = await analyzeScamMessage(
        trimmed,
        channel,
        activeImage
          ? {
              imageBase64: activeImage.base64,
              mimeType: activeImage.mimeType,
              ...(qrPayload ? { qrPayload } : {}),
            }
          : undefined
      );
      setResult(data);
      const historyMessage =
        trimmed || data.extractedText || `[Image Scan: ${activeImage?.name || 'Camera/Image'}]`;
      const updatedHistory = saveScamScanHistory({
        channel,
        messageText: historyMessage,
        result: data,
      });
      setRecentScans(updatedHistory);
      setActiveHistoryId(updatedHistory[0]?.id ?? null);

      const messageContent = (trimmed || data.extractedText || data.sourceText || '').trim();
      const trimmedSenderName = senderName.trim();
      const trimmedSenderContact = senderContact.trim();

      if (messageContent && authSession?.isAuthenticated) {
        const scanPayload: Omit<IncidentRecord, 'id' | 'caseNumber' | 'createdAt' | 'updatedAt' | 'notes'> = {
          title: data.scamTypeDetected || `${channel} Scan`,
          source: channel as IncidentRecord['source'],
          riskLevel: data.riskCategory,
          riskScore: data.riskScore,
          status: 'Scanned',
          senderName: trimmedSenderName || undefined,
          senderContact: trimmedSenderContact || undefined,
          summary: data.summary,
          rawDataSnippet: messageContent,
          detectedIndicators: data.detectedIndicators.map((i) => `${i.category}: ${i.flaggedText}`),
          recommendedActions: data.recommendedActions,
        };

        try {
          const savedScan = onSaveAsIncident
            ? await onSaveAsIncident(scanPayload)
            : await createSpamReportInSupabase(scanPayload);

          if (savedScan && typeof savedScan === 'object' && 'id' in savedScan) {
            setScannedRecord(savedScan);
          }
          setScanSaveSuccess(true);
          setScanSaveError(null);
          await loadSubmittedReports();

          addToast({
            type:
              data.classification === 'High Risk'
                ? 'warning'
                : data.classification === 'Suspicious'
                  ? 'info'
                  : 'success',
            title: localizeClassification(data.classification),
            message: L(
              `${data.scamTypeDetected} (${data.riskScore}/100) — Scan saved to Supabase.`,
              `${data.scamTypeDetected} (${data.riskScore}/100) — ಸ್ಕ್ಯಾನ್ Supabase ನಲ್ಲಿ ಉಳಿಸಲಾಗಿದೆ.`,
              `${data.scamTypeDetected} (${data.riskScore}/100) — स्कैन Supabase में सहेजा गया।`
            ),
          });
        } catch (saveErr: any) {
          const actualSaveError =
            saveErr?.message ||
            L(
              'Analysis completed, but saving scan record to Supabase failed.',
              'ವಿಶ್ಲೇಷಣೆ ಪೂರ್ಣಗೊಂಡಿದೆ, ಆದರೆ Supabase ನಲ್ಲಿ ಸ್ಕ್ಯಾನ್ ಉಳಿಸಲು ವಿಫಲವಾಗಿದೆ.',
              'विश्लेषण पूरा हुआ, लेकिन Supabase में स्कैन सहेजना विफल रहा।'
            );
          setScannedRecord(null);
          setScanSaveSuccess(false);
          setScanSaveError(actualSaveError);
          addToast({
            type: 'warning',
            title: L('Supabase Save Failed', 'Supabase ಉಳಿಸುವಿಕೆ ವಿಫಲವಾಗಿದೆ', 'Supabase सहेजना विफल'),
            message: actualSaveError,
          });
        }
      } else {
        setScannedRecord(null);
        setScanSaveSuccess(false);
        setScanSaveError(null);
        addToast({
          type:
            data.classification === 'High Risk'
              ? 'warning'
              : data.classification === 'Suspicious'
                ? 'info'
                : 'success',
          title: localizeClassification(data.classification),
          message: `${data.scamTypeDetected} (${data.riskScore}/100)`,
        });
      }
    } catch (err: any) {
      const message =
        err?.message ||
        L(
          'Unable to complete AI scam analysis. Please check your connection and try again.',
          'ವಂಚನೆ ವಿಶ್ಲೇಷಣೆ ಪೂರ್ಣಗೊಳಿಸಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ. ದಯವಿಟ್ಟು ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ.',
          'घोटाला विश्लेषण पूरा करने में असमर्थ। कृपया पुनः प्रयास करें।'
        );
      setResult(null);
      setActiveHistoryId(null);
      setErrorMsg(message);
      addToast({
        type: 'warning',
        title: L('Analysis Failed', 'ವಿಶ್ಲೇಷಣೆ ವಿಫಲವಾಗಿದೆ', 'विश्लेषण विफल रहा'),
        message,
      });
    } finally {
      setLoading(false);
    }
  };

  const handleAnalyze = () => {
    void runAnalysis(inputText, contextType, attachedImage);
  };

  const handleLoadSample = (sample: (typeof SAMPLE_MESSAGES)[number]) => {
    setInputText(sample.text);
    setContextType(sample.channel);
    setUploadedAudioMeta(null);
    setAudioStatusMsg(null);
    setResult(null);
    setActiveHistoryId(null);
    setErrorMsg(null);
    setValidationError(null);
    setScannedRecord(null);
    setScanSaveSuccess(false);
    setScanSaveError(null);
    setSavedSuccess(false);
    setReportError(null);
    setReportedRecord(null);
  };

  const handleClear = () => {
    setInputText('');
    setSenderName('');
    setSenderContact('');
    setAttachedImage(null);
    setUploadedAudioMeta(null);
    setAudioStatusMsg(null);
    stopCameraStream();
    setCameraError(null);
    setResult(null);
    setActiveHistoryId(null);
    setErrorMsg(null);
    setValidationError(null);
    setScannedRecord(null);
    setScanSaveSuccess(false);
    setScanSaveError(null);
    setSavedSuccess(false);
    setReportError(null);
    setReportedRecord(null);
  };

  const handleSelectHistoryEntry = (entry: ScamScanHistoryEntry) => {
    setInputText(entry.messageText);
    setUploadedAudioMeta(
      entry.channel === 'Voice Call / Audio'
        ? { transcript: entry.messageText, modelName: entry.result.modelName }
        : null
    );
    setAudioStatusMsg(null);
    const matchingChannel = CHANNEL_OPTIONS.find((ch) => ch === entry.channel);
    if (matchingChannel) {
      setContextType(matchingChannel);
    }
    setResult({
      ...entry.result,
      sourceText: entry.result.sourceText || entry.messageText,
    });
    setActiveHistoryId(entry.id);
    setErrorMsg(null);
    setValidationError(null);
    setScannedRecord(null);
    setScanSaveSuccess(false);
    setScanSaveError(null);
    setSavedSuccess(false);
    setReportError(null);
    setReportedRecord(null);
    setTimeout(() => {
      reportRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 50);
  };

  const handleDeleteHistoryEntry = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    const updated = deleteScamScanHistoryEntry(id);
    setRecentScans(updated);
    if (activeHistoryId === id) {
      setActiveHistoryId(null);
    }
  };

  const handleClearHistory = () => {
    clearScamScanHistory();
    setRecentScans([]);
    setActiveHistoryId(null);
    addToast({
      type: 'info',
      title: L('History Cleared', 'ಇತಿಹಾಸ ತೆರವುಗೊಳಿಸಲಾಗಿದೆ', 'इतिहास साफ़ किया गया'),
      message: L(
        'All saved scam scan history has been removed.',
        'ಉಳಿಸಲಾದ ಎಲ್ಲಾ ವಂಚನೆ ಸ್ಕ್ಯಾನ್ ಇತಿಹಾಸವನ್ನು ತೆಗೆದುಹಾಕಲಾಗಿದೆ.',
        'सहेजा गया सारा घोटाला स्कैन इतिहास हटा दिया गया है।'
      ),
    });
  };

  const handleSaveIncident = async () => {
    if (!authSession?.isAuthenticated) {
      onRequireAuth?.(
        L(
          'Report Scam to Your Account',
          'ನಿಮ್ಮ ಖಾತೆಗೆ ವಂಚನೆ ವರದಿ ಮಾಡಿ',
          'अपने खाते में घोटाला रिपोर्ट करें'
        )
      );
      return;
    }

    const messageContent = (result?.extractedText || result?.sourceText || inputText).trim();
    if (!messageContent) {
      const msg = L(
        'Please enter or analyze a suspicious message before submitting a scam report.',
        'ವಂಚನೆ ವರದಿಯನ್ನು ಸಲ್ಲಿಸುವ ಮೊದಲು ದಯವಿಟ್ಟು ಅನುಮಾನಾಸ್ಪದ ಸಂದೇಶವನ್ನು ನಮೂದಿಸಿ ಅಥವಾ ವಿಶ್ಲೇಷಿಸಿ.',
        'घोटाला रिपोर्ट सबमिट करने से पहले कृपया एक संदिग्ध संदेश दर्ज करें या उसका विश्लेषण करें।'
      );
      setValidationError(msg);
      setReportError(msg);
      return;
    }

    if (savedSuccess && reportedRecord?.status === 'Reported') {
      return;
    }

    setSubmittingReport(true);
    setReportError(null);
    setValidationError(null);

    const trimmedSenderName = senderName.trim();
    const trimmedSenderContact = senderContact.trim();

    // Check if this message already has a Scanned record in Supabase so we update instead of duplicating
    const matchingExistingScanned =
      scannedRecord && scannedRecord.status !== 'Reported'
        ? scannedRecord
        : submittedReports.find(
            (rep) =>
              rep.status === 'Scanned' &&
              rep.rawDataSnippet.trim() === messageContent &&
              rep.source === contextType
          ) || null;

    try {
      let savedRecord: IncidentRecord;

      if (matchingExistingScanned?.id) {
        savedRecord = await updateSpamReportStatusInSupabase(
          matchingExistingScanned.id,
          'Reported',
          {
            senderName: trimmedSenderName,
            senderContact: trimmedSenderContact,
            source: contextType,
            messageContent,
            reason: result?.summary,
            riskLevel: result?.riskCategory,
          }
        );
        onSyncIncident?.(savedRecord);
      } else {
        const payload: Omit<IncidentRecord, 'id' | 'caseNumber' | 'createdAt' | 'updatedAt' | 'notes'> = {
          title:
            result?.scamTypeDetected ||
            (trimmedSenderName
              ? `${trimmedSenderName} (${contextType})`
              : `Reported ${contextType} Scam`),
          source: contextType,
          riskLevel: result?.riskCategory || 'Medium',
          riskScore: result?.riskScore ?? 60,
          status: 'Reported',
          senderName: trimmedSenderName || undefined,
          senderContact: trimmedSenderContact || undefined,
          summary:
            result?.summary ||
            `User-reported suspicious ${contextType} message submitted via Scam & Phishing Lab`,
          rawDataSnippet: messageContent,
          detectedIndicators: result
            ? result.detectedIndicators.map((i) => `${i.category}: ${i.flaggedText}`)
            : [],
          recommendedActions: result?.recommendedActions || [
            'Block the reported sender or contact and avoid clicking untrusted links.',
            'Never share OTPs, passwords, or UPI PINs with any caller or message.',
            'Report financial fraud at 1930 or https://cybercrime.gov.in/.',
          ],
        };

        const created = onSaveAsIncident
          ? await onSaveAsIncident(payload)
          : await createSpamReportInSupabase(payload);

        if (!created || typeof created !== 'object' || !('id' in created)) {
          throw new Error('Supabase did not return the saved spam report record.');
        }
        savedRecord = created;
      }

      setScannedRecord(savedRecord);
      setReportedRecord(savedRecord);
      setSavedSuccess(true);
      setScanSaveError(null);

      await loadSubmittedReports();

      addToast({
        type: 'success',
        title: L('Scam Report Submitted', 'ವಂಚನೆ ವರದಿ ಸಲ್ಲಿಸಲಾಗಿದೆ', 'घोटाला रिपोर्ट सबमिट की गई'),
        message: matchingExistingScanned
          ? L(
              'Scan record status updated to "Reported" in Supabase.',
              'ಸ್ಕ್ಯಾನ್ ದಾಖಲೆಯ ಸ್ಥಿತಿಯನ್ನು Supabase ನಲ್ಲಿ "Reported" ಎಂದು ನವೀಕರಿಸಲಾಗಿದೆ.',
              'Supabase में स्कैन रिकॉर्ड की स्थिति "Reported" में अपडेट कर दी गई है।'
            )
          : L(
              'Your spam report has been saved to Supabase.',
              'ನಿಮ್ಮ ಸ್ಪ್ಯಾಮ್ ವರದಿಯನ್ನು Supabase ನಲ್ಲಿ ಉಳಿಸಲಾಗಿದೆ.',
              'आपकी स्पैम रिपोर्ट Supabase में सहेजी गई है।'
            ),
      });
    } catch (err: any) {
      const actualError =
        err?.message ||
        L(
          'Unable to save spam report to Supabase.',
          'Supabase ನಲ್ಲಿ ಸ್ಪ್ಯಾಮ್ ವರದಿಯನ್ನು ಉಳಿಸಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ.',
          'Supabase में स्पैम रिपोर्ट सहेजने में असमर्थ।'
        );
      setSavedSuccess(false);
      setReportedRecord(null);
      setReportError(actualError);
      addToast({
        type: 'warning',
        title: L('Report Submission Failed', 'ವರದಿ ಸಲ್ಲಿಕೆ ವಿಫಲವಾಗಿದೆ', 'रिपोर्ट सबमिशन विफल रहा'),
        message: actualError,
      });
    } finally {
      setSubmittingReport(false);
    }
  };

  const handleReportExistingRecord = async (report: IncidentRecord) => {
    if (!authSession?.isAuthenticated) {
      onRequireAuth?.(
        L(
          'Report Scam to Your Account',
          'ನಿಮ್ಮ ಖಾತೆಗೆ ವಂಚನೆ ವರದಿ ಮಾಡಿ',
          'अपने खाते में घोटाला रिपोर्ट करें'
        )
      );
      return;
    }
    if (report.status === 'Reported' || reportingId === report.id) return;
    setReportingId(report.id);
    setReportError(null);
    try {
      const updated = await updateSpamReportStatusInSupabase(report.id, 'Reported');
      onSyncIncident?.(updated);
      if (scannedRecord?.id === updated.id) {
        setScannedRecord(updated);
        setReportedRecord(updated);
        setSavedSuccess(true);
      }
      await loadSubmittedReports();
      addToast({
        type: 'success',
        title: L('Scam Reported', 'ವಂಚನೆ ವರದಿಯಾಗಿದೆ', 'घोटाला रिपोर्ट किया गया'),
        message: L(
          `${updated.caseNumber} status updated to Reported in Supabase.`,
          `${updated.caseNumber} ಸ್ಥಿತಿಯನ್ನು Supabase ನಲ್ಲಿ ವರದಿ ಮಾಡಲಾಗಿದೆ ಎಂದು ನವೀಕರಿಸಲಾಗಿದೆ.`,
          `${updated.caseNumber} की स्थिति Supabase में Reported अपडेट की गई।`
        ),
      });
    } catch (err: any) {
      const actualError =
        err?.message ||
        L(
          'Unable to update report status in Supabase.',
          'Supabase ನಲ್ಲಿ ವರದಿ ಸ್ಥಿತಿಯನ್ನು ನವೀಕರಿಸಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ.',
          'Supabase में रिपोर्ट स्थिति अपडेट करने में असमर्थ।'
        );
      setReportError(actualError);
      addToast({
        type: 'warning',
        title: L('Status Update Failed', 'ಸ್ಥಿತಿ ನವೀಕರಣ ವಿಫಲವಾಗಿದೆ', 'स्थिति अपडेट विफल'),
        message: actualError,
      });
    } finally {
      setReportingId(null);
    }
  };

  const copyToClipboard = () => {
    if (!result) return;
    const summaryText = [
      `[FinShield AI ${L('Scam Analysis Report', 'ವಂಚನೆ ವಿಶ್ಲೇಷಣಾ ವರದಿ', 'घोटाला विश्लेषण रिपोर्ट')}]`,
      `${L('Classification', 'ವರ್ಗೀಕರಣ', 'वर्गीकरण')}: ${localizeClassification(result.classification)}`,
      `${L('Risk Score', 'ಅಪಾಯದ ಸ್ಕೋರ್', 'जोखिम स्कोर')}: ${result.riskScore}/100`,
      `${L('Threat Type', 'ಬೆದರಿಕೆ ಪ್ರಕಾರ', 'खतरे का प्रकार')}: ${result.scamTypeDetected}`,
      `${L('Summary', 'ಸಾರಾಂಶ', 'सारांश')}: ${result.summary}`,
      `${L('Warning Signs', 'ಎಚ್ಚರಿಕೆ ಚಿಹ್ನೆಗಳು', 'चेतावनी संकेत')}: ${
        result.detectedIndicators.length > 0
          ? result.detectedIndicators.map((i) => `[${i.category}] "${i.flaggedText}" — ${i.explanation}`).join(' | ')
          : L('None detected', 'ಯಾವುದೂ ಪತ್ತೆಯಾಗಿಲ್ಲ', 'कोई नहीं मिला')
      }`,
      `${L('Recommended Actions', 'ಶಿಫಾರಸು ಮಾಡಿದ ಕ್ರಮಗಳು', 'अनुशंसित कार्रवाइयाँ')}: ${result.recommendedActions.join(' ; ')}`,
    ].join('\n');

    navigator.clipboard.writeText(summaryText);
    setCopySuccess(true);
    addToast({
      type: 'info',
      title: L('Report Copied', 'ವರದಿ ನಕಲಿಸಲಾಗಿದೆ', 'रिपोर्ट कॉपी की गई'),
      message: L('Analysis report copied to clipboard.', 'ವಿಶ್ಲೇಷಣಾ ವರದಿಯನ್ನು ಕ್ಲಿಪ್‌ಬೋರ್ಡ್‌ಗೆ ನಕಲಿಸಲಾಗಿದೆ.', 'विश्लेषण रिपोर्ट क्लिपबोर्ड पर कॉपी की गई।'),
    });
    setTimeout(() => setCopySuccess(false), 2000);
  };

  const categoryCounts = useMemo(() => {
    const counts: Record<ScamIndicatorCategory, number> = {
      'Suspicious Words': 0,
      'Urgency Tactics': 0,
      'Fake Rewards': 0,
      Impersonation: 0,
      'Payment Requests': 0,
    };

    if (!result) return counts;

    for (const ind of result.detectedIndicators) {
      const cat = ind.category as ScamIndicatorCategory;
      if (cat in counts) {
        counts[cat] += 1;
      }
    }

    if (
      result.suspiciousKeywords &&
      result.suspiciousKeywords.length > 0 &&
      counts['Suspicious Words'] === 0 &&
      result.classification !== 'Safe'
    ) {
      counts['Suspicious Words'] = result.suspiciousKeywords.length;
    }

    return counts;
  }, [result]);

  const highlightPhrases = useMemo(() => {
    if (!result) return [];
    return [
      ...result.detectedIndicators.map((i) => i.flaggedText),
      ...(result.suspiciousKeywords || []),
    ];
  }, [result]);

  const verdictConfig = result ? getClassificationConfig(result.classification) : null;
  const VerdictIcon = verdictConfig?.icon || ShieldCheck;

  return (
    <div className="space-y-8">
      {/* Module Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-800/80 pb-5">
        <div className="min-w-0">
          <h2 className="text-xl sm:text-3xl font-black text-white flex items-start sm:items-center gap-2.5 sm:gap-3">
            <MessageSquareWarning className="h-6 w-6 sm:h-7 sm:w-7 text-cyan-400 shrink-0 mt-0.5 sm:mt-0" />
            <span>{t('scamDetection.title')}</span>
          </h2>
          <p className="text-sm sm:text-base text-slate-300 mt-1.5 leading-relaxed">
            {t('scamDetection.subtitle')}
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0 self-start sm:self-auto">
          <span
            title={aiStatus?.reason || undefined}
            className="text-xs sm:text-sm font-mono text-purple-200 bg-purple-950/60 border border-purple-500/40 px-3 py-1.5 rounded-xl flex items-center gap-2 shadow-sm font-semibold"
          >
            <Sparkles className="h-4 w-4 text-purple-400 shrink-0" />
            <span className="truncate">
              {aiStatus?.aiAvailable
                ? aiStatus.model
                : aiStatus?.model || L('Rule-Based + Local OCR', 'ನಿಯಮ-ಆಧಾರಿತ + ಸ್ಥಳೀಯ OCR', 'नियम-आधारित + स्थानीय OCR')}
            </span>
          </span>
        </div>
      </div>

      {/* Sample Test Messages */}
      <div>
        <div className="flex items-center justify-between gap-2 mb-3">
          <label className="block text-xs sm:text-sm font-bold uppercase tracking-wider text-slate-300">
            {t('scamDetection.samplesLabel')}
          </label>
          <span className="text-xs font-mono text-slate-400 hidden sm:inline">
            {L('Includes scam traps & safe baseline', 'ವಂಚನೆ ಬಲೆಗಳು ಮತ್ತು ಸುರಕ್ಷಿತ ಉದಾಹರಣೆ ಒಳಗೊಂಡಿದೆ', 'घोटाले के जाल और सुरक्षित उदाहरण शामिल हैं')}
          </span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
          {SAMPLE_MESSAGES.map((sample, idx) => (
            <button
              key={idx}
              type="button"
              onClick={() => handleLoadSample(sample)}
              disabled={loading}
              className="rounded-xl border border-slate-800 bg-[#0c1427]/90 px-3.5 py-2.5 text-left hover:border-cyan-500/50 hover:bg-[#112040] transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed group"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs sm:text-sm font-semibold text-slate-100 group-hover:text-white truncate">
                  {sampleTitleByIdx(idx)}
                </span>
                <span className="text-[10px] font-mono uppercase px-2 py-0.5 rounded bg-slate-900 border border-slate-700 text-cyan-300 shrink-0">
                  {channelLabel(sample.channel)}
                </span>
              </div>
              <p className="text-xs text-slate-400 mt-1 line-clamp-1">{sample.text}</p>
            </button>
          ))}
        </div>
      </div>

      {/* Main Message Input Panel */}
      <HolographicPanel
        title={t('scamDetection.panelTitle')}
        subtitle={t('scamDetection.panelSubtitle')}
        glow="cyan"
        headerAction={
          <div className="flex items-center gap-2.5 w-full sm:w-auto min-w-0">
            <label htmlFor="scam-channel-select" className="text-xs sm:text-sm font-semibold text-slate-300 shrink-0">
              {t('scamDetection.channelLabel')}
            </label>
            <select
              id="scam-channel-select"
              value={contextType}
              onChange={(e) => {
                setContextType(e.target.value as (typeof CHANNEL_OPTIONS)[number]);
                if (reportError) setReportError(null);
                if (savedSuccess) setSavedSuccess(false);
              }}
              disabled={loading || submittingReport}
              className="flex-1 min-w-0 sm:flex-initial min-h-[44px] sm:min-h-0 rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-base sm:text-sm text-slate-200 focus:border-cyan-500 focus:outline-none disabled:opacity-60"
            >
              {CHANNEL_OPTIONS.map((channel) => (
                <option key={channel} value={channel}>
                  {channelLabel(channel)}
                </option>
              ))}
            </select>
          </div>
        }
      >
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label
                htmlFor="scam-sender-name"
                className="block text-xs font-semibold text-slate-300 mb-1.5 flex items-center gap-1.5"
              >
                <User className="h-3.5 w-3.5 text-cyan-400" />
                <span>
                  {L('Sender Name (Optional)', 'ಕಳುಹಿಸುವವರ ಹೆಸರು (ಐಚ್ಛಿಕ)', 'प्रेषक का नाम (वैकल्पिक)')}
                </span>
              </label>
              <input
                id="scam-sender-name"
                type="text"
                value={senderName}
                onChange={(e) => {
                  setSenderName(e.target.value);
                  if (reportError) setReportError(null);
                  if (savedSuccess) setSavedSuccess(false);
                }}
                disabled={loading || submittingReport}
                placeholder={L(
                  'e.g. HDFC-Alert, Google HR, Unknown',
                  'ಉದಾ. HDFC-Alert, Google HR, ಅಜ್ಞಾತ',
                  'जैसे HDFC-Alert, Google HR, अज्ञात'
                )}
                className="w-full rounded-xl border border-slate-700 bg-[#050a17] px-3.5 py-2.5 text-sm text-slate-100 placeholder-slate-500 focus:border-cyan-500 focus:ring-1 focus:ring-cyan-500 focus:outline-none disabled:opacity-60"
              />
            </div>

            <div>
              <label
                htmlFor="scam-sender-contact"
                className="block text-xs font-semibold text-slate-300 mb-1.5 flex items-center gap-1.5"
              >
                <Phone className="h-3.5 w-3.5 text-cyan-400" />
                <span>
                  {L(
                    'Phone Number / Sender Contact (Optional)',
                    'ಫೋನ್ ಸಂಖ್ಯೆ / ಕಳುಹಿಸುವವರ ಸಂಪರ್ಕ (ಐಚ್ಛಿಕ)',
                    'फ़ोन नंबर / प्रेषक संपर्क (वैकल्पिक)'
                  )}
                </span>
              </label>
              <input
                id="scam-sender-contact"
                type="text"
                value={senderContact}
                onChange={(e) => {
                  setSenderContact(e.target.value);
                  if (reportError) setReportError(null);
                  if (savedSuccess) setSavedSuccess(false);
                }}
                disabled={loading || submittingReport}
                placeholder={L(
                  'e.g. +91 98112-99812, email, or UPI ID',
                  'ಉದಾ. +91 98112-99812, ಇಮೇಲ್ ಅಥವಾ UPI ID',
                  'जैसे +91 98112-99812, ईमेल, या UPI ID'
                )}
                className="w-full rounded-xl border border-slate-700 bg-[#050a17] px-3.5 py-2.5 text-sm text-slate-100 placeholder-slate-500 focus:border-cyan-500 focus:ring-1 focus:ring-cyan-500 focus:outline-none disabled:opacity-60"
              />
            </div>
          </div>

          <div className="space-y-2">
            <textarea
              rows={5}
              value={inputText}
              onChange={(e) => {
                setInputText(e.target.value);
                if (!e.target.value.trim()) setUploadedAudioMeta(null);
                if (validationError) setValidationError(null);
                if (errorMsg) setErrorMsg(null);
                if (reportError) setReportError(null);
                if (scanSaveError) setScanSaveError(null);
                if (scanSaveSuccess) setScanSaveSuccess(false);
                if (scannedRecord) setScannedRecord(null);
                if (savedSuccess) setSavedSuccess(false);
                if (reportedRecord) setReportedRecord(null);
                if (result) setResult(null);
                if (activeHistoryId) setActiveHistoryId(null);
              }}
              disabled={loading || submittingReport}
              aria-label={t('scamDetection.placeholder')}
              placeholder={t('scamDetection.placeholder')}
              className="w-full rounded-xl border border-slate-700 bg-[#050a17] p-4 text-base sm:text-lg text-slate-100 placeholder-slate-500 focus:border-cyan-500 focus:ring-1 focus:ring-cyan-500 focus:outline-none font-sans leading-relaxed shadow-inner disabled:opacity-60"
            />

            <div className="flex items-center justify-between text-xs font-mono text-slate-400 px-1">
              <span>
                {inputText.trim().length} / 10,000 {L('characters', 'ಅಕ್ಷರಗಳು', 'अक्षर')}
              </span>
              <span>
                {t('scamDetection.channelLabel')} {channelLabel(contextType)}
              </span>
            </div>
          </div>

          {validationError && (
            <div
              role="alert"
              className="rounded-xl border border-amber-500/40 bg-amber-950/30 px-4 py-3 text-xs sm:text-sm text-amber-200 flex items-center gap-2.5"
            >
              <AlertTriangle className="h-4 w-4 text-amber-400 shrink-0" />
              <span>{validationError}</span>
            </div>
          )}

          {cameraError && (
            <div
              role="alert"
              className="rounded-xl border border-rose-500/40 bg-rose-950/30 px-4 py-3 text-xs sm:text-sm text-rose-200 flex items-center justify-between gap-2.5"
            >
              <div className="flex items-center gap-2.5">
                <AlertCircle className="h-4 w-4 text-rose-400 shrink-0" />
                <span>{cameraError}</span>
              </div>
              <button
                type="button"
                onClick={() => setCameraError(null)}
                className="text-xs text-rose-300 hover:text-white cursor-pointer"
              >
                {t('common.dismiss')}
              </button>
            </div>
          )}

          {cameraOpen && (
            <div className="rounded-2xl border border-cyan-500/40 bg-[#050a17] p-4 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-mono uppercase tracking-wider text-cyan-300 font-bold flex items-center gap-2">
                  <Camera className="h-4 w-4" />
                  {L('Live Scam Photo / Screen Capture', 'ನೇರ ವಂಚನೆ ಫೋಟೋ / ಪರದೆ ಸೆರೆಹಿಡಿಯುವಿಕೆ', 'लाइव घोटाला फ़ोटो / स्क्रीन कैप्चर')}
                </span>
                <button
                  type="button"
                  onClick={stopCameraStream}
                  className="rounded-lg p-1 text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
                  aria-label={t('common.close')}
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <video
                ref={videoRef}
                autoPlay
                playsInline
                muted
                className="w-full max-h-64 rounded-xl bg-black object-contain border border-slate-800"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={stopCameraStream}
                  className="rounded-xl border border-slate-700 px-3.5 py-2 text-xs font-semibold text-slate-300 hover:text-white cursor-pointer"
                >
                  {t('common.cancel')}
                </button>
                <ThreeDButton
                  variant="primary"
                  size="sm"
                  onClick={handleCaptureCameraFrame}
                  icon={<Camera className="h-4 w-4" />}
                >
                  {L('Capture Snapshot', 'ಫೋಟೋ ಸೆರೆಹಿಡಿಯಿರಿ', 'स्नैपशॉट कैप्चर करें')}
                </ThreeDButton>
              </div>
            </div>
          )}

          {attachedImage && (
            <div className="rounded-xl border border-cyan-500/30 bg-[#060c1d] p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <img
                  src={attachedImage.base64}
                  alt={attachedImage.name}
                  className="h-14 w-14 rounded-lg object-cover border border-slate-700 shrink-0"
                />
                <div className="min-w-0">
                  <div className="text-xs font-mono text-cyan-300 font-bold flex items-center gap-1.5">
                    <ImageIcon className="h-3.5 w-3.5 shrink-0" />
                    <span className="truncate">{attachedImage.name}</span>
                  </div>
                  <div className="text-xs text-slate-400 mt-0.5">
                    {L(
                      'Attached for screenshot OCR, QR extraction & scam inspection',
                      'ಸ್ಕ್ರೀನ್‌ಶಾಟ್ OCR, QR ಪರಿಶೀಲನೆ ಮತ್ತು ವಂಚನೆ ತಪಾಸಣೆಗಾಗಿ ಲಗತ್ತಿಸಲಾಗಿದೆ',
                      'स्क्रीनशॉट OCR, QR निष्कर्षण और घोटाला जांच के लिए संलग्न'
                    )}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setAttachedImage(null)}
                disabled={loading}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1 text-xs font-semibold text-slate-300 hover:text-rose-300 hover:border-rose-500/40 cursor-pointer self-start sm:self-center"
              >
                <X className="h-3.5 w-3.5" />
                <span>{t('common.remove')}</span>
              </button>
            </div>
          )}

          {audioStatusMsg && (
            <div className="rounded-xl border border-cyan-500/35 bg-cyan-950/25 px-4 py-3 text-xs sm:text-sm text-cyan-200 flex items-center gap-2.5">
              <RefreshCw className="h-4 w-4 text-cyan-400 animate-spin shrink-0" />
              <span>{audioStatusMsg}</span>
            </div>
          )}

          {uploadedAudioMeta && !audioStatusMsg && (
            <div className="rounded-xl border border-purple-500/35 bg-[#060c1d] p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-start gap-3 min-w-0">
                <div className="rounded-lg bg-purple-500/15 border border-purple-500/30 p-2 text-purple-300 shrink-0">
                  <FileAudio className="h-5 w-5" />
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-mono text-purple-300 font-bold flex flex-wrap items-center gap-1.5">
                    <span>
                      {L(
                        'Uploaded Audio Transcript',
                        'ಅಪ್‌ಲೋಡ್ ಮಾಡಿದ ಆಡಿಯೋ ಪ್ರತಿಲೇಖನ',
                        'अपलोड किया गया ऑडियो ट्रांसक्रिप्ट'
                      )}
                    </span>
                    {uploadedAudioMeta.fileName && (
                      <span className="truncate text-slate-300">· {uploadedAudioMeta.fileName}</span>
                    )}
                  </div>
                  <div className="text-xs text-slate-400 mt-0.5 truncate">
                    {uploadedAudioMeta.modelName || L('Speech-to-Text Engine', 'ಧ್ವನಿ-ಪಠ್ಯ ಎಂಜಿನ್', 'स्पीच-टू-टेक्स्ट इंजन')}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setUploadedAudioMeta(null)}
                disabled={loading}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1 text-xs font-semibold text-slate-300 hover:text-rose-300 hover:border-rose-500/40 cursor-pointer self-start sm:self-center"
              >
                <X className="h-3.5 w-3.5" />
                <span>{t('common.remove')}</span>
              </button>
            </div>
          )}

          {/* Scan Actions */}
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pt-1">
            <div className="text-xs sm:text-sm text-slate-400 flex items-center gap-2">
              <Info className="h-4 w-4 text-cyan-400 shrink-0" />
              <span>{t('scamDetection.privacyNote')}</span>
            </div>

            <div className="flex flex-wrap items-center gap-2 sm:gap-3 w-full lg:w-auto justify-stretch sm:justify-end">
              <label className="inline-flex min-h-[44px] flex-1 sm:flex-initial items-center justify-center gap-1.5 rounded-xl border border-cyan-500/40 bg-cyan-950/30 px-3 py-2 text-xs sm:text-sm font-semibold text-cyan-200 hover:bg-cyan-950/60 transition-colors cursor-pointer whitespace-nowrap">
                <Upload className="h-4 w-4 text-cyan-400 shrink-0" />
                <span>{t('scamDetection.uploadImage')}</span>
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/gif"
                  onChange={handleImageUpload}
                  disabled={loading}
                  className="hidden"
                />
              </label>

              <button
                type="button"
                onClick={() => (cameraOpen ? stopCameraStream() : void handleOpenCamera())}
                disabled={loading}
                className="inline-flex min-h-[44px] flex-1 sm:flex-initial items-center justify-center gap-1.5 rounded-xl border border-purple-500/40 bg-purple-950/30 px-3 py-2 text-xs sm:text-sm font-semibold text-purple-200 hover:bg-purple-950/60 transition-colors cursor-pointer disabled:opacity-40 whitespace-nowrap"
              >
                <Camera className="h-4 w-4 text-purple-400 shrink-0" />
                <span>
                  {cameraOpen
                    ? L('Stop Camera', 'ಕ್ಯಾಮೆರಾ ನಿಲ್ಲಿಸಿ', 'कैमरा रोकें')
                    : t('scamDetection.cameraScan')}
                </span>
              </button>

              <AudioTranscribeButton
                label={t('scamDetection.recordVoice')}
                allowFileUpload
                disabled={loading}
                onStatusChange={(st) => {
                  if (st.phase === 'processing' || st.phase === 'requesting') {
                    setAudioStatusMsg(
                      st.message ||
                        L('Processing audio clip...', 'ಆಡಿಯೋ ಕ್ಲಿಪ್ ಪ್ರಕ್ರಿಯೆಗೊಳಿಸಲಾಗುತ್ತಿದೆ...', 'ऑडियो क्लिप प्रोसेस हो रही है...')
                    );
                    setValidationError(null);
                    setErrorMsg(null);
                  } else {
                    setAudioStatusMsg(null);
                  }
                }}
                onTranscript={(text, meta) => {
                  setAudioStatusMsg(null);
                  setValidationError(null);
                  setErrorMsg(null);
                  setActiveHistoryId(null);
                  if (meta?.source === 'upload') {
                    setInputText(text);
                    setContextType('Voice Call / Audio');
                    setUploadedAudioMeta({
                      fileName: meta.fileName,
                      modelName: meta.modelName,
                      transcript: text,
                    });
                    setResult(null);
                    addToast({
                      type: 'success',
                      title: L('Audio Clip Transcribed', 'ಆಡಿಯೋ ಕ್ಲಿಪ್ ಪ್ರತಿಲೇಖನ ಪೂರ್ಣಗೊಂಡಿದೆ', 'ऑडियो क्लिप ट्रांसक्राइब हो गई'),
                      message: L(
                        `Transcribed via ${meta?.modelName || 'speech engine'}. Running scam detection...`,
                        `${meta?.modelName || 'ಧ್ವನಿ ಎಂಜಿನ್'} ಮೂಲಕ ಪ್ರತಿಲೇಖನಗೊಂಡಿದೆ. ವಂಚನೆ ಪತ್ತೆಹಚ್ಚುವಿಕೆ ಪ್ರಾರಂಭವಾಗಿದೆ...`,
                        `${meta?.modelName || 'स्पीच इंजन'} द्वारा ट्रांसक्राइब किया गया। घोटाला जांच शुरू की जा रही है...`
                      ),
                    });
                    void runAnalysis(text, 'Voice Call / Audio', attachedImage);
                    return;
                  }

                  setInputText((prev) => (prev.trim() ? `${prev.trim()}\n${text}` : text));
                  setContextType('Voice Call / Audio');
                  setResult(null);
                  addToast({
                    type: 'success',
                    title: L('Speech Transcribed', 'ಧ್ವನಿಯನ್ನು ಪಠ್ಯಕ್ಕೆ ಪರಿವರ್ತಿಸಲಾಗಿದೆ', 'ऑडियो को टेक्स्ट में बदला गया'),
                    message: L(
                      `Audio converted to text via ${meta?.modelName || 'speech engine'}. Ready to analyze.`,
                      `${meta?.modelName || 'ಧ್ವನಿ ಎಂಜಿನ್'} ಮೂಲಕ ಪಠ್ಯಕ್ಕೆ ಪರಿವರ್ತಿಸಲಾಗಿದೆ. ವಿಶ್ಲೇಷಿಸಲು ಸಿದ್ಧವಾಗಿದೆ.`,
                      `${meta?.modelName || 'स्पीच इंजन'} के ज़रिए टेक्स्ट में बदला गया। विश्लेषण के लिए तैयार है।`
                    ),
                  });
                }}
                onError={(msg) => {
                  setAudioStatusMsg(null);
                  setUploadedAudioMeta(null);
                  setValidationError(msg);
                  addToast({
                    type: 'warning',
                    title: L('Audio Transcription Issue', 'ಆಡಿಯೋ ಪ್ರತಿಲೇಖನ ಸಮಸ್ಯೆ', 'ऑडियो ट्रांसक्रिप्शन समस्या'),
                    message: msg,
                  });
                }}
              />

              <button
                type="button"
                onClick={handleClear}
                disabled={loading || submittingReport || (!inputText && !senderName && !senderContact && !attachedImage && !uploadedAudioMeta && !result && !errorMsg && !validationError && !reportError)}
                className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-slate-800 px-3.5 py-2 text-xs sm:text-sm font-semibold text-slate-300 hover:text-white hover:border-slate-600 transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
              >
                <Trash2 className="h-4 w-4" />
                <span>{t('common.clear')}</span>
              </button>

              <ThreeDButton
                variant={savedSuccess ? 'success' : 'secondary'}
                size="md"
                onClick={handleSaveIncident}
                disabled={loading || submittingReport || savedSuccess || (!inputText.trim() && !result?.extractedText && !result?.sourceText)}
                loading={submittingReport}
                className="w-full sm:w-auto"
                icon={<Flag className="h-4 w-4" />}
              >
                {submittingReport
                  ? L('Reporting...', 'ವರದಿ ಸಲ್ಲಿಸಲಾಗುತ್ತಿದೆ...', 'रिपोर्ट सबमिट हो रही है...')
                  : savedSuccess
                    ? L('Scam Reported', 'ವಂಚನೆ ವರದಿಯಾಗಿದೆ', 'घोटाला रिपोर्ट किया गया')
                    : L('Report Scam', 'ವಂಚನೆ ವರದಿ ಮಾಡಿ', 'घोटाला रिपोर्ट करें')}
              </ThreeDButton>

              <ThreeDButton
                variant="primary"
                size="md"
                onClick={handleAnalyze}
                disabled={loading || submittingReport}
                loading={loading}
                className="w-full sm:w-auto"
                icon={<Sparkles className="h-5 w-5" />}
              >
                {loading
                  ? t('scamDetection.analyzing')
                  : attachedImage && !inputText.trim()
                    ? L('Analyze Image', 'ಚಿತ್ರ ವಿಶ್ಲೇಷಿಸಿ', 'छवि का विश्लेषण करें')
                    : t('scamDetection.analyzeBtn')}
              </ThreeDButton>
            </div>
          </div>

          {scanSaveError && (
            <div
              role="alert"
              className="rounded-xl border border-rose-500/40 bg-rose-950/30 px-4 py-3 text-xs sm:text-sm text-rose-200 flex items-center justify-between gap-2.5"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <AlertCircle className="h-4 w-4 text-rose-400 shrink-0" />
                <span className="[overflow-wrap:anywhere]">{scanSaveError}</span>
              </div>
              <button
                type="button"
                onClick={() => setScanSaveError(null)}
                className="text-xs text-rose-300 hover:text-white cursor-pointer shrink-0"
              >
                {t('common.dismiss')}
              </button>
            </div>
          )}

          {scanSaveSuccess && !savedSuccess && (
            <div
              role="status"
              className="rounded-xl border border-emerald-500/40 bg-emerald-950/30 px-4 py-3 text-xs sm:text-sm text-emerald-200 flex items-center gap-2.5"
            >
              <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
              <span>
                {L(
                  `Scan result saved to Supabase (${scannedRecord?.caseNumber ? `${scannedRecord.caseNumber} · ` : ''}Status: Scanned) and added to My Submitted Reports.`,
                  `ಸ್ಕ್ಯಾನ್ ಫಲಿತಾಂಶವನ್ನು Supabase ನಲ್ಲಿ ಉಳಿಸಲಾಗಿದೆ (${scannedRecord?.caseNumber ? `${scannedRecord.caseNumber} · ` : ''}ಸ್ಥಿತಿ: Scanned) ಮತ್ತು ನನ್ನ ಸಲ್ಲಿಸಿದ ವರದಿಗಳಿಗೆ ಸೇರಿಸಲಾಗಿದೆ.`,
                  `स्कैन परिणाम Supabase में सहेजा गया (${scannedRecord?.caseNumber ? `${scannedRecord.caseNumber} · ` : ''}स्थिति: Scanned) और मेरी सबमिट की गई रिपोर्ट में जोड़ा गया।`
                )}
              </span>
            </div>
          )}

          {reportError && (
            <div
              role="alert"
              className="rounded-xl border border-rose-500/40 bg-rose-950/30 px-4 py-3 text-xs sm:text-sm text-rose-200 flex items-center justify-between gap-2.5"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <AlertCircle className="h-4 w-4 text-rose-400 shrink-0" />
                <span className="[overflow-wrap:anywhere]">{reportError}</span>
              </div>
              <button
                type="button"
                onClick={() => setReportError(null)}
                className="text-xs text-rose-300 hover:text-white cursor-pointer shrink-0"
              >
                {t('common.dismiss')}
              </button>
            </div>
          )}

          {savedSuccess && (
            <div
              role="status"
              className="rounded-xl border border-emerald-500/40 bg-emerald-950/30 px-4 py-3 text-xs sm:text-sm text-emerald-200 flex items-center gap-2.5"
            >
              <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
              <span>
                {L(
                  `Scam report saved to Supabase${reportedRecord?.caseNumber ? ` (${reportedRecord.caseNumber} · Status: Reported)` : ''} and updated in My Submitted Reports.`,
                  `ವಂಚನೆ ವರದಿಯನ್ನು Supabase ನಲ್ಲಿ ಉಳಿಸಲಾಗಿದೆ${reportedRecord?.caseNumber ? ` (${reportedRecord.caseNumber} · ಸ್ಥಿತಿ: Reported)` : ''} ಮತ್ತು ನನ್ನ ಸಲ್ಲಿಸಿದ ವರದಿಗಳಲ್ಲಿ ನವೀಕರಿಸಲಾಗಿದೆ.`,
                  `घोटाला रिपोर्ट Supabase में सहेजी गई है${reportedRecord?.caseNumber ? ` (${reportedRecord.caseNumber} · स्थिति: Reported)` : ''} और मेरी सबमिट की गई रिपोर्ट में अपडेट की गई है।`
                )}
              </span>
            </div>
          )}
        </div>
      </HolographicPanel>

      {/* LOADING STATE */}
      {loading && (
        <HolographicPanel
          title={L('AI Threat Analysis in Progress', 'AI ಬೆದರಿಕೆ ವಿಶ್ಲೇಷಣೆ ಪ್ರಗತಿಯಲ್ಲಿದೆ', 'AI खतरा विश्लेषण प्रगति पर है')}
          subtitle={L(
            'Evaluating message semantics, urgency cues, impersonation, rewards, and payment traps',
            'ಸಂದೇಶದ ಅರ್ಥ, ತುರ್ತು ಒತ್ತಡ, ನಕಲಿ ಗುರುತು, ಬಹುಮಾನ ಮತ್ತು ಪಾವತಿ ಬಲೆಗಳನ್ನು ಪರಿಶೀಲಿಸಲಾಗುತ್ತಿದೆ',
            'संदेश के अर्थ, अत्यावश्यक दबाव, नकली पहचान, इनाम और भुगतान जाल का मूल्यांकन हो रहा है'
          )}
          glow="cyan"
        >
          <div aria-busy="true" className="py-6 space-y-5">
            <div className="flex items-center justify-between text-sm text-cyan-200">
              <div className="flex items-center gap-3 font-semibold">
                <RefreshCw className="h-5 w-5 animate-spin text-cyan-400" />
                <span>
                  {aiStatus?.aiAvailable
                    ? L(
                        `Querying ${aiStatus.model} Security Classifier...`,
                        `${aiStatus.model} ಭದ್ರತಾ ವಿಶ್ಲೇಷಕವನ್ನು ಸಂಪರ್ಕಿಸಲಾಗುತ್ತಿದೆ...`,
                        `${aiStatus.model} सुरक्षा वर्गीकरणकर्ता से पूछताछ हो रही है...`
                      )
                    : L(
                        'Running FinShield Rule-Based & OCR Security Classifier...',
                        'FinShield ನಿಯಮ-ಆಧಾರಿತ ಮತ್ತು OCR ಭದ್ರತಾ ವಿಶ್ಲೇಷಕವನ್ನು ಚಲಾಯಿಸಲಾಗುತ್ತಿದೆ...',
                        'FinShield नियम-आधारित और OCR सुरक्षा वर्गीकरणकर्ता चलाया जा रहा है...'
                      )}
                </span>
              </div>
              <span className="font-mono text-xs text-slate-400">{channelLabel(contextType)}</span>
            </div>

            <div className="h-2.5 w-full bg-slate-900 rounded-full overflow-hidden border border-slate-800">
              <div className="h-full bg-gradient-to-r from-cyan-400 via-blue-500 to-purple-500 animate-pulse w-3/4 rounded-full" />
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 pt-2">
              {localizedThreatDimensions.map((dim) => (
                <div
                  key={dim.category}
                  className="rounded-xl border border-slate-800 bg-[#060c1d] p-3 animate-pulse min-w-0"
                >
                  <div className="h-3 w-full max-w-[5rem] bg-slate-800 rounded mb-2" />
                  <div className="h-2.5 w-full bg-slate-900 rounded" />
                </div>
              ))}
            </div>
          </div>
        </HolographicPanel>
      )}

      {/* ERROR STATE */}
      {!loading && errorMsg && (
        <HolographicPanel
          title={L('AI Analysis Error', 'AI ವಿಶ್ಲೇಷಣೆ ದೋಷ', 'AI विश्लेषण त्रुटि')}
          subtitle={L('Could not complete automated scam evaluation', 'ಸ್ವಯಂಚಾಲಿತ ವಂಚನೆ ಮೌಲ್ಯಮಾಪನ ಪೂರ್ಣಗೊಳಿಸಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ', 'स्वचालित घोटाला मूल्यांकन पूरा नहीं हो सका')}
          glow="rose"
        >
          <div
            role="alert"
            className="rounded-xl border border-rose-500/40 bg-rose-950/30 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
          >
            <div className="flex items-start gap-3.5">
              <XCircle className="h-6 w-6 text-rose-400 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <h3 className="text-base font-bold text-white">
                  {L('Real-Time AI Scan Interrupted', 'ನೈಜ-ಸಮಯದ AI ಸ್ಕ್ಯಾನ್ ಸ್ಥಗಿತಗೊಂಡಿದೆ', 'रीयल-टाइम AI स्कैन बाधित हुआ')}
                </h3>
                <p className="text-sm text-rose-200 leading-relaxed">{errorMsg}</p>
              </div>
            </div>

            <div className="flex items-center gap-2.5 shrink-0">
              <button
                type="button"
                onClick={() => setErrorMsg(null)}
                className="rounded-xl border border-slate-700 bg-slate-900 px-3.5 py-2 text-xs sm:text-sm font-semibold text-slate-300 hover:text-white transition-colors cursor-pointer"
              >
                {t('common.dismiss')}
              </button>
              <ThreeDButton
                variant="primary"
                size="sm"
                onClick={handleAnalyze}
                icon={<RotateCcw className="h-4 w-4" />}
              >
                {t('common.retry')}
              </ThreeDButton>
            </div>
          </div>
        </HolographicPanel>
      )}

      {/* EMPTY STATE */}
      {!loading && !errorMsg && !result && (
        <HolographicPanel
          title={L('Ready to Inspect Suspicious Messages', 'ಅನುಮಾನಾಸ್ಪದ ಸಂದೇಶಗಳನ್ನು ಪರಿಶೀಲಿಸಲು ಸಿದ್ಧವಾಗಿದೆ', 'संदिग्ध संदेशों की जांच के लिए तैयार')}
          subtitle={t('scamDetection.noResultYet')}
          glow="purple"
        >
          <div className="py-4 space-y-6">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 rounded-2xl border border-slate-800 bg-[#060c1d] p-5">
              <div className="flex items-start gap-3.5">
                <div className="rounded-xl bg-cyan-500/10 border border-cyan-500/30 p-3 text-cyan-400 shrink-0">
                  <Sparkles className="h-6 w-6" />
                </div>
                <div className="space-y-1">
                  <h3 className="text-base sm:text-lg font-bold text-white">
                    {L(
                      'Paste a message above or pick a sample scenario',
                      'ಮೇಲೆ ಸಂದೇಶವನ್ನು ಅಂಟಿಸಿ ಅಥವಾ ಮಾದರಿ ಸನ್ನಿವೇಶವನ್ನು ಆಯ್ಕೆಮಾಡಿ',
                      'ऊपर एक संदेश पेस्ट करें या एक नमूना चुनें'
                    )}
                  </h3>
                  <p className="text-xs sm:text-sm text-slate-300 leading-relaxed max-w-2xl">
                    {L(
                      'FinShield AI classifies every submission as Safe, Suspicious, or High Risk with a 0–100 score, highlighted warning phrases, and tailored safety steps.',
                      'FinShield AI ಪ್ರತಿಯೊಂದು ಸಂದೇಶವನ್ನು ಸುರಕ್ಷಿತ, ಅನುಮಾನಾಸ್ಪದ ಅಥವಾ ಹೆಚ್ಚಿನ ಅಪಾಯ ಎಂದು 0–100 ಸ್ಕೋರ್, ಎಚ್ಚರಿಕೆ ಪದಗಳು ಮತ್ತು ಸುರಕ್ಷತಾ ಹಂತಗಳೊಂದಿಗೆ ವರ್ಗೀಕರಿಸುತ್ತದೆ.',
                      'FinShield AI प्रत्येक संदेश को 0–100 स्कोर, हाइलाइट किए गए चेतावनी शब्दों और सुरक्षा कदमों के साथ सुरक्षित, संदिग्ध या उच्च जोखिम के रूप में वर्गीकृत करता है।'
                    )}
                  </p>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
              {localizedThreatDimensions.map((dim) => {
                const Icon = dim.icon;
                return (
                  <div
                    key={dim.category}
                    className="rounded-xl border border-slate-800/90 bg-slate-900/50 p-3.5 space-y-1.5"
                  >
                    <div className="flex items-center gap-2 text-xs font-bold text-cyan-300">
                      <Icon className="h-4 w-4 text-cyan-400 shrink-0" />
                      <span>{dim.label}</span>
                    </div>
                    <p className="text-xs text-slate-400 leading-relaxed">{dim.description}</p>
                  </div>
                );
              })}
            </div>
          </div>
        </HolographicPanel>
      )}

      {/* CLEAN ANALYSIS REPORT */}
      {!loading && !errorMsg && result && verdictConfig && (
        <div ref={reportRef}>
          <HolographicPanel
            title={L('AI Scam Analysis Report', 'AI ವಂಚನೆ ವಿಶ್ಲೇಷಣಾ ವರದಿ', 'AI घोटाला विश्लेषण रिपोर्ट')}
            subtitle={`${L('Detected Pattern:', 'ಪತ್ತೆಯಾದ ಮಾದರಿ:', 'पता चला पैटर्न:')} ${result.scamTypeDetected}`}
            glow={verdictConfig.glow}
            headerAction={
              <div className="flex flex-wrap items-center gap-2.5 sm:gap-3 w-full sm:w-auto">
                <button
                  type="button"
                  onClick={copyToClipboard}
                  className="min-h-[40px] sm:min-h-0 flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs sm:text-sm font-semibold text-slate-300 hover:text-white transition-colors cursor-pointer"
                >
                  <Copy className="h-4 w-4" />
                  <span>{copySuccess ? t('common.copied') : L('Copy Report', 'ವರದಿ ನಕಲಿಸಿ', 'रिपोर्ट कॉपी करें')}</span>
                </button>

                <ThreeDButton
                  variant={savedSuccess ? 'success' : 'secondary'}
                  size="sm"
                  icon={<BookmarkPlus className="h-4 w-4" />}
                  onClick={handleSaveIncident}
                  disabled={savedSuccess || submittingReport}
                  loading={submittingReport}
                >
                  {submittingReport
                    ? L('Reporting...', 'ವರದಿ ಸಲ್ಲಿಸಲಾಗುತ್ತಿದೆ...', 'रिपोर्ट सबमिट हो रही है...')
                    : savedSuccess
                      ? L('Scam Reported', 'ವಂಚನೆ ವರದಿಯಾಗಿದೆ', 'घोटाला रिपोर्ट किया गया')
                      : L('Report Scam', 'ವಂಚನೆ ವರದಿ ಮಾಡಿ', 'घोटाला रिपोर्ट करें')}
                </ThreeDButton>
              </div>
            }
          >
            <div className="space-y-8">
              {scanSaveError && (
                <div
                  role="alert"
                  className="rounded-xl border border-rose-500/40 bg-rose-950/30 px-4 py-3 text-xs sm:text-sm text-rose-200 flex items-center justify-between gap-2.5"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <AlertCircle className="h-4 w-4 text-rose-400 shrink-0" />
                    <span className="[overflow-wrap:anywhere]">{scanSaveError}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setScanSaveError(null)}
                    className="text-xs text-rose-300 hover:text-white cursor-pointer shrink-0"
                  >
                    {t('common.dismiss')}
                  </button>
                </div>
              )}

              {scanSaveSuccess && !savedSuccess && (
                <div
                  role="status"
                  className="rounded-xl border border-emerald-500/40 bg-emerald-950/30 px-4 py-3 text-xs sm:text-sm text-emerald-200 flex items-center gap-2.5"
                >
                  <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
                  <span>
                    {L(
                      `Scan result saved to Supabase (${scannedRecord?.caseNumber ? `${scannedRecord.caseNumber} · ` : ''}Status: Scanned).`,
                      `ಸ್ಕ್ಯಾನ್ ಫಲಿತಾಂಶವನ್ನು Supabase ನಲ್ಲಿ ಉಳಿಸಲಾಗಿದೆ (${scannedRecord?.caseNumber ? `${scannedRecord.caseNumber} · ` : ''}ಸ್ಥಿತಿ: Scanned).`,
                      `स्कैन परिणाम Supabase में सहेजा गया (${scannedRecord?.caseNumber ? `${scannedRecord.caseNumber} · ` : ''}स्थिति: Scanned).`
                    )}
                  </span>
                </div>
              )}

              {reportError && (
                <div
                  role="alert"
                  className="rounded-xl border border-rose-500/40 bg-rose-950/30 px-4 py-3 text-xs sm:text-sm text-rose-200 flex items-center justify-between gap-2.5"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <AlertCircle className="h-4 w-4 text-rose-400 shrink-0" />
                    <span className="[overflow-wrap:anywhere]">{reportError}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setReportError(null)}
                    className="text-xs text-rose-300 hover:text-white cursor-pointer shrink-0"
                  >
                    {t('common.dismiss')}
                  </button>
                </div>
              )}

              {savedSuccess && (
                <div
                  role="status"
                  className="rounded-xl border border-emerald-500/40 bg-emerald-950/30 px-4 py-3 text-xs sm:text-sm text-emerald-200 flex items-center gap-2.5"
                >
                  <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
                  <span>
                    {L(
                      `Scam report saved to Supabase${reportedRecord?.caseNumber ? ` (${reportedRecord.caseNumber} · Status: Reported)` : ''} and updated in My Submitted Reports.`,
                      `ವಂಚನೆ ವರದಿಯನ್ನು Supabase ನಲ್ಲಿ ಉಳಿಸಲಾಗಿದೆ${reportedRecord?.caseNumber ? ` (${reportedRecord.caseNumber} · ಸ್ಥಿತಿ: Reported)` : ''} ಮತ್ತು ನನ್ನ ಸಲ್ಲಿಸಿದ ವರದಿಗಳಲ್ಲಿ ನವೀಕರಿಸಲಾಗಿದೆ.`,
                      `घोटाला रिपोर्ट Supabase में सहेजी गई है${reportedRecord?.caseNumber ? ` (${reportedRecord.caseNumber} · स्थिति: Reported)` : ''} और मेरी सबमिट की गई रिपोर्ट में अपडेट की गई है।`
                    )}
                  </span>
                </div>
              )}

              {/* Classification Verdict Banner */}
              <div
                className={`rounded-2xl border p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${verdictConfig.bannerClass}`}
              >
                <div className="flex items-start sm:items-center gap-3.5 min-w-0">
                  <div className={`rounded-xl border p-2.5 shrink-0 ${verdictConfig.badgeClass}`}>
                    <VerdictIcon className="h-6 w-6" />
                  </div>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-mono uppercase tracking-wider text-slate-300 font-semibold">
                        {L('AI Verdict:', 'AI ತೀರ್ಪು:', 'AI निर्णय:')}
                      </span>
                      <span
                        className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1 text-xs sm:text-sm font-black uppercase tracking-wide ${verdictConfig.badgeClass}`}
                      >
                        <VerdictIcon className="h-4 w-4" />
                        {localizeClassification(result.classification)}
                      </span>
                      <RiskBadge level={result.riskCategory} score={result.riskScore} size="sm" />
                    </div>
                    <p className="text-xs sm:text-sm text-slate-200 mt-1.5">
                      {result.classification === 'Safe'
                        ? L('No deceptive fraud signals detected', 'ಯಾವುದೇ ವಂಚನೆ ಸಂಕೇತಗಳು ಪತ್ತೆಯಾಗಿಲ್ಲ', 'कोई भ्रामक धोखाधड़ी संकेत नहीं मिला')
                        : result.classification === 'Suspicious'
                          ? L('Caution advised — verify independently before acting', 'ಎಚ್ಚರಿಕೆ ಅಗತ್ಯವಿದೆ — ಮುಂದುವರಿಯುವ ಮೊದಲು ಸ್ವತಂತ್ರವಾಗಿ ಪರಿಶೀಲಿಸಿ', 'सावधानी बरतें — कार्रवाई करने से पहले स्वतंत्र रूप से सत्यापित करें')
                          : L('Strong scam indicators — do not pay, click, or share codes', 'ಬಲವಾದ ವಂಚನೆ ಸಂಕೇತಗಳು — ಪಾವತಿಸಬೇಡಿ, ಕ್ಲಿಕ್ ಮಾಡಬೇಡಿ ಅಥವಾ ಕೋಡ್ ಹಂಚಿಕೊಳ್ಳಬೇಡಿ', 'मजबूत घोटाले के संकेत — भुगतान न करें, क्लिक न करें, या कोड साझा न करें')}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-4 text-left sm:text-right shrink-0">
                  {result.classification !== 'Safe' && (
                    <ThreeDButton
                      variant={savedSuccess ? 'success' : 'secondary'}
                      size="sm"
                      icon={<Flag className="h-4 w-4" />}
                      onClick={handleSaveIncident}
                      disabled={savedSuccess || submittingReport}
                      loading={submittingReport}
                    >
                      {submittingReport
                        ? L('Reporting...', 'ವರದಿ ಸಲ್ಲಿಸಲಾಗುತ್ತಿದೆ...', 'रिपोर्ट सबमिट हो रही है...')
                        : savedSuccess
                          ? L('Scam Reported', 'ವಂಚನೆ ವರದಿಯಾಗಿದೆ', 'घोटाला रिपोर्ट किया गया')
                          : L('Report Scam', 'ವಂಚನೆ ವರದಿ ಮಾಡಿ', 'घोटाला रिपोर्ट करें')}
                    </ThreeDButton>
                  )}
                  <div>
                    <div className="text-[11px] font-mono uppercase text-slate-400">
                      {L('Risk Score', 'ಅಪಾಯದ ಸ್ಕೋರ್', 'जोखिम स्कोर')}
                    </div>
                    <div className="text-2xl sm:text-3xl font-black font-mono text-white">
                      {result.riskScore}
                      <span className="text-sm text-slate-400 font-normal">/100</span>
                    </div>
                  </div>
                </div>
              </div>

              {/* Split Layout: 3D Risk Gauge + Summary & Highlighted Message */}
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 pb-6 border-b border-slate-800">
                <div className="rounded-2xl border border-slate-800 bg-[#060c1d] p-6 flex flex-col items-center justify-center text-center space-y-3">
                  <span className="text-xs font-mono uppercase tracking-wider text-slate-400 font-bold">
                    {L('3D Threat Core Telemetry', '3D ಬೆದರಿಕೆ ಕೋರ್ ಟೆಲಿಮೆಟ್ರಿ', '3D थ्रेट कोर टेलीमेट्री')}
                  </span>

                  <RiskGauge3D
                    score={result.riskScore}
                    level={result.riskCategory}
                    size={200}
                    label={L('Scam Risk Score', 'ವಂಚನೆ ಅಪಾಯ ಸ್ಕೋರ್', 'घोटाला जोखिम स्कोर')}
                  />

                  <div className="text-sm sm:text-base font-bold text-white pt-2">
                    {result.scamTypeDetected}
                  </div>

                  <span
                    className={`text-xs font-mono px-3 py-1 rounded-lg border font-semibold ${
                      result.aiPowered
                        ? 'text-purple-300 bg-purple-950/60 border-purple-500/40'
                        : 'text-cyan-200 bg-cyan-950/50 border-cyan-500/40'
                    }`}
                  >
                    {result.modelName ||
                      (result.aiPowered
                        ? L('AI Classification', 'AI ವರ್ಗೀಕರಣ', 'AI वर्गीकरण')
                        : L('Rule-Based Heuristic Engine', 'ನಿಯಮ-ಆಧಾರಿತ ಎಂಜಿನ್', 'नियम-आधारित इंजन'))}
                  </span>
                  {result.fallbackReason && (
                    <span className="text-[11px] font-mono text-slate-400 leading-snug">
                      {result.fallbackReason}
                    </span>
                  )}
                </div>

                <div className="lg:col-span-2 min-w-0 space-y-4 flex flex-col justify-between">
                  <div className="space-y-4 min-w-0">
                    <div>
                      <h3 className="text-lg sm:text-xl font-bold text-white mb-2">
                        {L('Executive Threat Assessment', 'ಮುಖ್ಯ ಬೆದರಿಕೆ ಮೌಲ್ಯಮಾಪನ', 'कार्यकारी खतरा मूल्यांकन')}
                      </h3>
                      <p className="text-sm sm:text-base text-slate-200 leading-relaxed bg-slate-900/70 p-4 rounded-xl border border-slate-800 [overflow-wrap:anywhere]">
                        {result.summary}
                      </p>
                    </div>

                    {/* Highlighted Inspected Message */}
                    <div className="text-sm sm:text-base text-slate-200 leading-relaxed font-sans bg-[#050a17] p-3.5 sm:p-4 rounded-xl border border-slate-800 space-y-2.5 min-w-0">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs font-mono text-cyan-400 uppercase tracking-wider font-bold">
                          {result.extractedText && !inputText.trim()
                            ? L(
                                'Extracted Image Text (Flagged Phrases Highlighted):',
                                'ಚಿತ್ರದಿಂದ ಪಡೆದ ಪಠ್ಯ (ಎಚ್ಚರಿಕೆ ಪದಗಳು ಹೈಲೈಟ್ ಆಗಿವೆ):',
                                'छवि से निकाला गया टेक्स्ट (चिह्नित वाक्यांश हाइलाइट):'
                              )
                            : uploadedAudioMeta || contextType === 'Voice Call / Audio'
                              ? L(
                                  'Detected Audio Transcript (Flagged Phrases Highlighted):',
                                  'ಪತ್ತೆಯಾದ ಆಡಿಯೋ ಪ್ರತಿಲೇಖನ (ಎಚ್ಚರಿಕೆ ಪದಗಳು ಹೈಲೈಟ್ ಆಗಿವೆ):',
                                  'पता चला ऑडियो ट्रांसक्रिप्ट (चिह्नित वाक्यांश हाइलाइट):'
                                )
                              : L(
                                  'Inspected Message (Flagged Phrases Highlighted):',
                                  'ಪರಿಶೀಲಿಸಿದ ಸಂದೇಶ (ಎಚ್ಚರಿಕೆ ಪದಗಳು ಹೈಲೈಟ್ ಆಗಿವೆ):',
                                  'जांचा गया संदेश (चिह्नित वाक्यांश हाइलाइट):'
                                )}
                        </span>
                        {highlightPhrases.length > 0 && (
                          <span className="text-[11px] font-mono text-slate-400">
                            {highlightPhrases.length} {L('flagged term(s)', 'ಗುರುತಿಸಿದ ಪದ(ಗಳು)', 'चिह्नित शब्द')}
                          </span>
                        )}
                      </div>
                      <div className="font-mono text-xs sm:text-sm text-slate-200 [overflow-wrap:anywhere] whitespace-pre-wrap bg-slate-950 p-3 sm:p-3.5 rounded-lg border border-slate-800 leading-relaxed">
                        {renderHighlightedPayload(
                          result.extractedText || result.sourceText || inputText,
                          highlightPhrases,
                          verdictConfig.highlightClass
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3 text-xs sm:text-sm text-slate-400 pt-1 font-mono">
                    <span>
                      {L('Safe to Engage:', 'ಸಂಪರ್ಕಿಸಲು ಸುರಕ್ಷಿತವೇ:', 'संपर्क करना सुरक्षित:')}{' '}
                      <strong className={result.safeToEngage ? 'text-emerald-400' : 'text-rose-400'}>
                        {result.safeToEngage
                          ? L('YES (SAFE)', 'ಹೌದು (ಸುರಕ್ಷಿತ)', 'हाँ (सुरक्षित)')
                          : L('NO (DO NOT ENGAGE)', 'ಇಲ್ಲ (ಪ್ರತಿಕ್ರಿಯಿಸಬೇಡಿ)', 'नहीं (संपर्क न करें)')}
                      </strong>
                    </span>
                    <span>
                      {L('Analyzed:', 'ವಿಶ್ಲೇಷಿಸಿದ ಸಮಯ:', 'विश्लेषण समय:')}{' '}
                      {formatTimeOnlyIST(result.timestamp, dateLocale, true)}
                    </span>
                  </div>
                </div>
              </div>

              {/* 5-Dimension Detection Matrix */}
              <div className="space-y-3">
                <h4 className="text-sm sm:text-base font-bold uppercase tracking-wider text-slate-300">
                  {L('5-Point Threat Signal Breakdown', '5-ಅಂಶಗಳ ಬೆದರಿಕೆ ಸಂಕೇತ ವಿಶ್ಲೇಷಣೆ', '5-बिंदु खतरा संकेत विवरण')}
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
                  {localizedThreatDimensions.map((dim) => {
                    const Icon = dim.icon;
                    const count = categoryCounts[dim.category];
                    const isTriggered = count > 0;
                    return (
                      <div
                        key={dim.category}
                        className={`rounded-xl border p-3.5 transition-colors min-w-0 ${
                          isTriggered
                            ? 'border-rose-500/40 bg-rose-950/20'
                            : 'border-slate-800 bg-slate-900/40'
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5 min-w-0">
                          <div className="flex items-center gap-2 text-xs font-bold text-white min-w-0">
                            <Icon className={`h-4 w-4 shrink-0 ${isTriggered ? 'text-rose-400' : 'text-emerald-400'}`} />
                            <span className="break-words">{dim.label}</span>
                          </div>
                          <span
                            className={`shrink-0 text-[11px] font-mono font-bold px-2 py-0.5 rounded-md border ${
                              isTriggered
                                ? 'bg-rose-500/20 text-rose-300 border-rose-500/40'
                                : 'bg-emerald-500/10 text-emerald-300 border-emerald-500/30'
                            }`}
                          >
                            {isTriggered
                              ? `${count} ${L('found', 'ಪತ್ತೆ', 'मिले')}`
                              : L('Clear', 'ಸ್ವಚ್ಛ', 'सुरक्षित')}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-400 leading-snug [overflow-wrap:anywhere]">{dim.description}</p>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Detailed Warning Sign Explanations */}
              <div className="space-y-4">
                <h4 className="text-sm sm:text-base font-bold uppercase tracking-wider text-slate-300 flex items-center gap-2">
                  <AlertCircle className="h-5 w-5 text-cyan-400" />
                  <span>
                    {L('Detected Warning Signs & Explanations', 'ಪತ್ತೆಯಾದ ಎಚ್ಚರಿಕೆ ಚಿಹ್ನೆಗಳು ಮತ್ತು ವಿವರಣೆಗಳು', 'पाए गए चेतावनी संकेत और स्पष्टीकरण')} (
                    {result.detectedIndicators.length})
                  </span>
                </h4>

                {result.detectedIndicators.length === 0 ? (
                  <div className="rounded-xl border border-emerald-900/40 bg-emerald-950/20 p-5 text-sm text-emerald-300 flex items-center gap-3">
                    <CheckCircle2 className="h-5 w-5 text-emerald-400 shrink-0" />
                    <span>
                      {L(
                        'No suspicious words, urgency tactics, fake rewards, impersonation, or payment traps were detected in this message.',
                        'ಈ ಸಂದೇಶದಲ್ಲಿ ಯಾವುದೇ ಅನುಮಾನಾಸ್ಪದ ಪದಗಳು, ತುರ್ತು ತಂತ್ರಗಳು, ನಕಲಿ ಬಹುಮಾನಗಳು, ನಕಲಿ ಗುರುತು ಅಥವಾ ಪಾವತಿ ಬಲೆಗಳು ಪತ್ತೆಯಾಗಿಲ್ಲ.',
                        'इस संदेश में कोई संदिग्ध शब्द, अत्यावश्यक चाल, नकली इनाम, नकली पहचान या भुगतान जाल नहीं मिला।'
                      )}
                    </span>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {result.detectedIndicators.map((ind, i) => (
                      <DepthCard
                        key={i}
                        glow={ind.severity === 'Low' ? 'emerald' : ind.severity === 'Medium' ? 'amber' : 'rose'}
                      >
                        <div className="flex items-start justify-between gap-3 mb-2">
                          <span className="text-xs font-mono font-bold uppercase text-rose-300 bg-rose-950/80 px-2.5 py-1 rounded-lg border border-rose-500/30">
                            {localizedThreatDimensions.find((d) => d.category === ind.category)?.label || ind.category}
                          </span>
                          <RiskBadge level={ind.severity} size="sm" />
                        </div>
                        <div className="text-sm sm:text-base font-bold text-white font-mono bg-slate-950/70 p-2.5 rounded-lg border border-slate-800 break-words">
                          &ldquo;{ind.flaggedText}&rdquo;
                        </div>
                        <p className="text-xs sm:text-sm text-slate-300 mt-2.5 leading-relaxed">
                          {ind.explanation}
                        </p>
                      </DepthCard>
                    ))}
                  </div>
                )}
              </div>

              {/* Recommended Safety Actions */}
              <div className="space-y-3 pt-2">
                <h4 className="text-sm sm:text-base font-bold uppercase tracking-wider text-slate-300 flex items-center gap-2">
                  <ShieldCheck className="h-5 w-5 text-emerald-400" />
                  <span>{L('Recommended Safety Actions', 'ಶಿಫಾರಸು ಮಾಡಿದ ಸುರಕ್ಷತಾ ಕ್ರಮಗಳು', 'अनुशंसित सुरक्षा कार्रवाइयाँ')}</span>
                </h4>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {result.recommendedActions.map((action, i) => (
                    <div
                      key={i}
                      className="flex items-start gap-3 rounded-xl border border-slate-800 bg-slate-900/60 p-4 text-xs sm:text-sm text-slate-200"
                    >
                      <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-cyan-950/80 text-cyan-300 font-mono text-xs font-bold border border-cyan-500/30">
                        {i + 1}
                      </span>
                      <span className="leading-relaxed">{action}</span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Copilot Follow-up Action */}
              <div className="rounded-xl border border-purple-500/30 bg-purple-950/30 p-4 sm:p-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
                <div className="flex items-start sm:items-center gap-3">
                  <BotMessageSquare className="h-6 w-6 text-purple-400 shrink-0 mt-0.5 sm:mt-0" />
                  <div>
                    <div className="font-bold text-sm sm:text-base text-white">
                      {L(
                        'Need personalized incident response guidance?',
                        'ವೈಯಕ್ತಿಕ ಘಟನೆ ಪ್ರತಿಕ್ರಿಯೆ ಮಾರ್ಗದರ್ಶನ ಬೇಕೇ?',
                        'क्या आपको व्यक्तिगत घटना प्रतिक्रिया मार्गदर्शन चाहिए?'
                      )}
                    </div>
                    <div className="text-xs sm:text-sm text-purple-200 mt-0.5">
                      {L(
                        'Consult AI Financial Safety Copilot for step-by-step reporting or bank verification help.',
                        'ಹಂತ-ಹಂತದ ವರದಿ ಅಥವಾ ಬ್ಯಾಂಕ್ ಪರಿಶೀಲನೆ ಸಹಾಯಕ್ಕಾಗಿ AI ಆರ್ಥಿಕ ಸುರಕ್ಷತಾ ಸಹಾಯಕವನ್ನು ಸಂಪರ್ಕಿಸಿ.',
                        'चरण-दर-चरण रिपोर्टिंग या बैंक सत्यापन सहायता के लिए AI वित्तीय सुरक्षा सहायक से परामर्श लें।'
                      )}
                    </div>
                  </div>
                </div>

                <ThreeDButton
                  variant="ai"
                  size="md"
                  className="w-full sm:w-auto"
                  onClick={() =>
                    onNavigateToCopilot(
                      L(
                        `I analyzed a suspicious ${contextType}: "${result.sourceText || inputText}". It was classified as ${result.classification} (${result.riskScore}/100 - ${result.scamTypeDetected}). What should I do now?`,
                        `ನಾನು ಅನುಮಾನಾಸ್ಪದ ${channelLabel(contextType)} ಅನ್ನು ವಿಶ್ಲೇಷಿಸಿದೆ: "${result.sourceText || inputText}". ಇದನ್ನು ${localizeClassification(result.classification)} (${result.riskScore}/100 - ${result.scamTypeDetected}) ಎಂದು ವರ್ಗೀಕರಿಸಲಾಗಿದೆ. ನಾನು ಈಗ ಏನು ಮಾಡಬೇಕು?`,
                        `मैंने एक संदिग्ध ${channelLabel(contextType)} का विश्लेषण किया: "${result.sourceText || inputText}"। इसे ${localizeClassification(result.classification)} (${result.riskScore}/100 - ${result.scamTypeDetected}) के रूप में वर्गीकृत किया गया। मुझे अब क्या करना चाहिए?`
                      )
                    )
                  }
                >
                  {L('Ask Safety Copilot', 'ಸುರಕ್ಷತಾ ಸಹಾಯಕವನ್ನು ಕೇಳಿ', 'सुरक्षा सहायक से पूछें')}
                </ThreeDButton>
              </div>
            </div>
          </HolographicPanel>
        </div>
      )}

      {/* MY SUBMITTED REPORTS (SUPABASE-BACKED) */}
      <HolographicPanel
        title={L('My Submitted Reports', 'ನನ್ನ ಸಲ್ಲಿಸಿದ ವರದಿಗಳು', 'मेरी सबमिट की गई रिपोर्ट')}
        subtitle={
          submittedReports.length > 0
            ? L(
                `${submittedReports.length} scam report(s) stored in Supabase, ordered newest first`,
                `Supabase ನಲ್ಲಿ ${submittedReports.length} ವಂಚನೆ ವರದಿ(ಗಳು) ಸಂಗ್ರಹವಾಗಿವೆ (ಹೊಸದು ಮೊದಲು)`,
                `Supabase में ${submittedReports.length} घोटाला रिपोर्ट सहेजी गई हैं (नवीनतम पहले)`
              )
            : L(
                'Reports you submit from the Scam & Phishing Lab are stored securely in Supabase',
                'ಸ್ಕ್ಯಾಮ್ ಮತ್ತು ಫಿಶಿಂಗ್ ಲ್ಯಾಬ್‌ನಿಂದ ನೀವು ಸಲ್ಲಿಸುವ ವರದಿಗಳು Supabase ನಲ್ಲಿ ಸುರಕ್ಷಿತವಾಗಿ ಸಂಗ್ರಹವಾಗುತ್ತವೆ',
                'स्कैम और फ़िशिंग लैब से आपके द्वारा सबमिट की गई रिपोर्ट Supabase में सुरक्षित रूप से सहेजी जाती हैं'
              )
        }
        icon={<Flag className="h-5 w-5 text-cyan-400" />}
        glow="cyan"
        headerAction={
          authSession?.isAuthenticated ? (
            <button
              type="button"
              onClick={() => void loadSubmittedReports()}
              disabled={reportsLoading}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs sm:text-sm font-semibold text-slate-300 hover:border-cyan-500/50 hover:text-cyan-200 transition-colors cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${reportsLoading ? 'animate-spin' : ''}`} />
              <span>{L('Refresh', 'ರಿಫ್ರೆಶ್', 'रीफ़्रेश')}</span>
            </button>
          ) : undefined
        }
      >
        {!authSession?.isAuthenticated ? (
          <div className="rounded-xl border border-cyan-500/30 bg-cyan-950/20 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-start gap-3 text-xs sm:text-sm text-slate-300">
              <Flag className="h-5 w-5 text-cyan-400 shrink-0 mt-0.5" />
              <div>
                <div className="font-bold text-white">
                  {L(
                    'Sign in to save & view your personal scam reports',
                    'ನಿಮ್ಮ ವೈಯಕ್ತಿಕ ವಂಚನೆ ವರದಿಗಳನ್ನು ಉಳಿಸಲು ಮತ್ತು ವೀಕ್ಷಿಸಲು ಸೈನ್ ಇನ್ ಮಾಡಿ',
                    'अपनी व्यक्तिगत घोटाला रिपोर्ट सहेजने और देखने के लिए साइन इन करें'
                  )}
                </div>
                <p className="mt-1 text-slate-400">
                  {L(
                    'You can test any sample or custom message publicly above without logging in. Sign in to store reports in Supabase and track history.',
                    'ಲಾಗಿನ್ ಆಗದೆ ಮೇಲೆ ಯಾವುದೇ ಮಾದರಿ ಅಥವಾ ಕಸ್ಟಮ್ ಸಂದೇಶವನ್ನು ನೀವು ಸಾರ್ವಜನಿಕವಾಗಿ ಪರೀಕ್ಷಿಸಬಹುದು. Supabase ನಲ್ಲಿ ವರದಿಗಳನ್ನು ಉಳಿಸಲು ಸೈನ್ ಇನ್ ಮಾಡಿ.',
                    'आप लॉग इन किए बिना ऊपर किसी भी नमूने या कस्टम संदेश का परीक्षण कर सकते हैं। Supabase में रिपोर्ट सहेजने के लिए साइन इन करें।'
                  )}
                </p>
              </div>
            </div>
            {onRequireAuth && (
              <ThreeDButton
                type="button"
                variant="primary"
                size="sm"
                onClick={() =>
                  onRequireAuth(
                    L(
                      'My Submitted Scam Reports',
                      'ನನ್ನ ಸಲ್ಲಿಸಿದ ವಂಚನೆ ವರದಿಗಳು',
                      'मेरी सबमिट की गई घोटाला रिपोर्ट'
                    )
                  )
                }
                className="shrink-0"
              >
                {L('Sign In to View Reports', 'ವರದಿಗಳನ್ನು ವೀಕ್ಷಿಸಲು ಸೈನ್ ಇನ್ ಮಾಡಿ', 'रिपोर्ट देखने के लिए साइन इन करें')}
              </ThreeDButton>
            )}
          </div>
        ) : reportsLoading && submittedReports.length === 0 ? (
          <div className="rounded-xl border border-slate-800 bg-[#060c1d] p-5 flex items-center gap-3 text-xs sm:text-sm text-cyan-200">
            <RefreshCw className="h-4 w-4 animate-spin text-cyan-400 shrink-0" />
            <span>
              {L(
                'Loading your submitted reports from Supabase...',
                'Supabase ನಿಂದ ನಿಮ್ಮ ಸಲ್ಲಿಸಿದ ವರದಿಗಳನ್ನು ಲೋಡ್ ಮಾಡಲಾಗುತ್ತಿದೆ...',
                'Supabase से आपकी सबमिट की गई रिपोर्ट लोड हो रही हैं...'
              )}
            </span>
          </div>
        ) : reportsError ? (
          <div
            role="alert"
            className="rounded-xl border border-rose-500/40 bg-rose-950/30 p-4 flex items-center justify-between gap-3 text-xs sm:text-sm text-rose-200"
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <AlertCircle className="h-4 w-4 text-rose-400 shrink-0" />
              <span className="[overflow-wrap:anywhere]">{reportsError}</span>
            </div>
            <button
              type="button"
              onClick={() => void loadSubmittedReports()}
              className="rounded-lg border border-rose-500/40 px-2.5 py-1 text-xs font-semibold text-rose-200 hover:bg-rose-950/60 cursor-pointer shrink-0"
            >
              {t('common.retry')}
            </button>
          </div>
        ) : submittedReports.length === 0 ? (
          <div className="rounded-xl border border-slate-800 bg-[#060c1d] p-5 flex items-center gap-3.5 text-xs sm:text-sm text-slate-400">
            <Flag className="h-5 w-5 text-slate-500 shrink-0" />
            <span>
              {L(
                'No spam reports submitted yet. Enter a suspicious message above and click "Report Scam" to save it to your account.',
                'ಇನ್ನೂ ಯಾವುದೇ ಸ್ಪ್ಯಾಮ್ ವರದಿಗಳನ್ನು ಸಲ್ಲಿಸಲಾಗಿಲ್ಲ. ಮೇಲೆ ಅನುಮಾನಾಸ್ಪದ ಸಂದೇಶವನ್ನು ನಮೂದಿಸಿ ಮತ್ತು "ವಂಚನೆ ವರದಿ ಮಾಡಿ" ಕ್ಲಿಕ್ ಮಾಡಿ.',
                'अभी तक कोई स्पैम रिपोर्ट सबमिट नहीं की गई है। ऊपर एक संदिग्ध संदेश दर्ज करें और "घोटाला रिपोर्ट करें" पर क्लिक करें।'
              )}
            </span>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {submittedReports.map((report) => (
              <div
                key={report.id}
                className="rounded-xl border border-slate-800 bg-[#060c1d] p-4 space-y-3 flex flex-col justify-between min-w-0"
              >
                <div className="space-y-2.5 min-w-0">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2 min-w-0">
                      <span className="text-xs font-mono font-bold text-cyan-300 bg-cyan-950/60 border border-cyan-500/30 px-2 py-0.5 rounded-md">
                        {report.caseNumber}
                      </span>
                      <RiskBadge level={report.riskLevel} size="sm" />
                      <span className="text-[11px] font-mono uppercase px-2 py-0.5 rounded bg-slate-900 border border-slate-700 text-slate-300">
                        {channelLabel(report.source)}
                      </span>
                    </div>
                    <span
                      className={`text-[11px] font-mono px-2 py-0.5 rounded border ${
                        report.status === 'Reported'
                          ? 'bg-rose-500/15 border-rose-500/35 text-rose-300'
                          : report.status === 'Scanned'
                            ? 'bg-cyan-500/15 border-cyan-500/35 text-cyan-300'
                            : 'bg-amber-500/15 border-amber-500/30 text-amber-300'
                      }`}
                    >
                      {report.status}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-300">
                    {report.senderName && (
                      <span className="inline-flex items-center gap-1 min-w-0">
                        <User className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                        <span className="font-semibold text-white truncate">{report.senderName}</span>
                      </span>
                    )}
                    {report.senderContact && (
                      <span className="inline-flex items-center gap-1 min-w-0 font-mono text-slate-300">
                        <Phone className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                        <span className="truncate">{report.senderContact}</span>
                      </span>
                    )}
                  </div>

                  <p className="text-xs text-slate-200 font-mono bg-slate-950/80 p-2.5 rounded-lg border border-slate-800 line-clamp-3 [overflow-wrap:anywhere]">
                    {report.rawDataSnippet}
                  </p>

                  {report.summary && (
                    <p className="text-xs text-slate-300 leading-relaxed line-clamp-2 [overflow-wrap:anywhere]">
                      {report.summary}
                    </p>
                  )}
                </div>

                <div className="pt-1 flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-slate-400">
                  <span>
                    {formatDateTimeIST(report.createdAt, dateLocale)}
                  </span>
                  {report.status === 'Scanned' && report.riskLevel !== 'Low' && (
                    <button
                      type="button"
                      onClick={() => void handleReportExistingRecord(report)}
                      disabled={reportingId === report.id}
                      className="inline-flex items-center gap-1 rounded-lg border border-rose-500/40 bg-rose-950/40 px-2.5 py-1 text-[11px] font-semibold text-rose-200 hover:bg-rose-900/50 transition-colors cursor-pointer disabled:opacity-50"
                    >
                      <Flag className="h-3 w-3" />
                      <span>
                        {reportingId === report.id
                          ? L('Reporting...', 'ವರದಿ...', 'रिपोर्टिंग...')
                          : L('Report Scam', 'ವಂಚನೆ ವರದಿ ಮಾಡಿ', 'घोटाला रिपोर्ट करें')}
                      </span>
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </HolographicPanel>

      {/* RECENT SCANS HISTORY PANEL */}
      <HolographicPanel
        title={t('scamDetection.recentScans')}
        subtitle={
          recentScans.length > 0
            ? L(
                `${recentScans.length} saved analysis report(s) persisted locally for quick access`,
                `ತ್ವರಿತ ಪ್ರವೇಶಕ್ಕಾಗಿ ${recentScans.length} ಉಳಿಸಿದ ವಿಶ್ಲೇಷಣಾ ವರದಿ(ಗಳು) ಸ್ಥಳೀಯವಾಗಿ ಸಂಗ್ರಹವಾಗಿವೆ`,
                `त्वरित पहुँच के लिए ${recentScans.length} सहेजी गई विश्लेषण रिपोर्ट स्थानीय रूप से संग्रहीत हैं`
              )
            : L(
                'Completed scam checks are saved locally for quick recall',
                'ಪೂರ್ಣಗೊಂಡ ವಂಚನೆ ಪರಿಶೀಲನೆಗಳು ತ್ವರಿತ ವೀಕ್ಷಣೆಗಾಗಿ ಸ್ಥಳೀಯವಾಗಿ ಉಳಿಸಲ್ಪಡುತ್ತವೆ',
                'पूर्ण किए गए घोटाला स्कैन त्वरित संदर्भ के लिए स्थानीय रूप से सहेजे जाते हैं'
              )
        }
        icon={<History className="h-5 w-5 text-cyan-400" />}
        glow="cyan"
        headerAction={
          recentScans.length > 0 ? (
            <button
              type="button"
              onClick={handleClearHistory}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs sm:text-sm font-semibold text-slate-300 hover:border-rose-500/50 hover:text-rose-300 transition-colors cursor-pointer"
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span>{t('scamDetection.clearHistory')}</span>
            </button>
          ) : undefined
        }
      >
        {recentScans.length === 0 ? (
          <div className="rounded-xl border border-slate-800 bg-[#060c1d] p-5 flex items-center gap-3.5 text-xs sm:text-sm text-slate-400">
            <History className="h-5 w-5 text-slate-500 shrink-0" />
            <span>
              {L(
                'No recent scans saved yet. Run an AI message check above to persist results here for instant review.',
                'ಇನ್ನೂ ಯಾವುದೇ ಇತ್ತೀಚಿನ ಸ್ಕ್ಯಾನ್‌ಗಳು ಉಳಿಸಲಾಗಿಲ್ಲ. ಫಲಿತಾಂಶಗಳನ್ನು ಇಲ್ಲಿ ಉಳಿಸಲು ಮೇಲೆ ಸಂದೇಶ ಪರಿಶೀಲನೆ ನಡೆಸಿ.',
                'अभी तक कोई हालिया स्कैन सहेजा नहीं गया है। परिणाम यहाँ सहेजने के लिए ऊपर संदेश जांच चलाएँ।'
              )}
            </span>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
            {recentScans.map((entry) => {
              const entryConfig = getClassificationConfig(entry.result.classification);
              const EntryIcon = entryConfig.icon;
              const isSelected = activeHistoryId === entry.id;

              return (
                <div
                  key={entry.id}
                  role="button"
                  tabIndex={0}
                  onClick={() => handleSelectHistoryEntry(entry)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      handleSelectHistoryEntry(entry);
                    }
                  }}
                  className={`group relative rounded-xl border p-3.5 sm:p-4 text-left transition-all cursor-pointer flex flex-col justify-between gap-3 min-w-0 ${
                    isSelected
                      ? 'border-cyan-400/70 bg-[#0f1d3a] shadow-[0_0_20px_-6px_rgba(34,211,238,0.35)]'
                      : 'border-slate-800 bg-[#060c1d] hover:border-cyan-500/40 hover:bg-[#0b152c]'
                  }`}
                >
                  <div className="space-y-2.5 min-w-0">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <span
                        className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-0.5 text-xs font-bold ${entryConfig.badgeClass}`}
                      >
                        <EntryIcon className="h-3.5 w-3.5 shrink-0" />
                        <span>{localizeClassification(entry.result.classification)}</span>
                        <span className="font-mono opacity-80">({entry.result.riskScore}/100)</span>
                      </span>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <span className="text-[10px] font-mono uppercase px-2 py-0.5 rounded bg-slate-900 border border-slate-700 text-slate-300">
                          {channelLabel(entry.channel)}
                        </span>
                        <button
                          type="button"
                          aria-label={`${t('common.delete')} ${formatDateTimeIST(entry.scannedAt, dateLocale)}`}
                          onClick={(e) => handleDeleteHistoryEntry(entry.id, e)}
                          className="rounded-lg p-1.5 text-slate-500 hover:text-rose-400 hover:bg-rose-950/40 transition-colors cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>

                    <div className="text-xs sm:text-sm font-bold text-white line-clamp-1">
                      {entry.result.scamTypeDetected}
                    </div>

                    <p className="text-xs text-slate-300 line-clamp-2 [overflow-wrap:anywhere] leading-relaxed font-mono bg-slate-950/70 p-2 rounded-lg border border-slate-800/80">
                      {entry.messageText}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[11px] font-mono text-slate-400">
                    <span>
                      {formatDateTimeIST(entry.scannedAt, dateLocale)}
                    </span>
                    <span className="inline-flex items-center gap-1 text-cyan-400 group-hover:text-cyan-300 font-semibold">
                      <span>
                        {isSelected
                          ? L('Viewing', 'ವೀಕ್ಷಿಸಲಾಗುತ್ತಿದೆ', 'देख रहे हैं')
                          : t('common.open')}
                      </span>
                      <ChevronRight className="h-3.5 w-3.5" />
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </HolographicPanel>
    </div>
  );
};
