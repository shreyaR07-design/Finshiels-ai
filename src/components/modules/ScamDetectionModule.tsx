import React, { useEffect, useMemo, useRef, useState } from 'react';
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
  X,
} from 'lucide-react';
import {
  AiStatusInfo,
  ScamAnalysisResult,
  ScamClassification,
  ScamIndicatorCategory,
  ScamScanHistoryEntry,
  IncidentRecord,
} from '../../types';
import { analyzeScamMessage } from '../../services/api';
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

interface ScamDetectionModuleProps {
  onSaveAsIncident: (
    incident: Omit<IncidentRecord, 'id' | 'caseNumber' | 'createdAt' | 'updatedAt' | 'notes'>
  ) => void;
  onNavigateToCopilot: (contextText: string) => void;
  aiStatus?: AiStatusInfo;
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
    text: 'Your a/c no. XX4019 is debited by INR 450.00 on 16-OCT-2026 at Swiggy UPI Ref 629104. Avl Bal: INR 28,490.50. If not done by you, SMS BLOCK to 56767.',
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
  onNavigateToCopilot,
  aiStatus,
}) => {
  const [inputText, setInputText] = useState('');
  const [contextType, setContextType] = useState<(typeof CHANNEL_OPTIONS)[number]>('SMS');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [result, setResult] = useState<ScamAnalysisResult | null>(null);
  const [recentScans, setRecentScans] = useState<ScamScanHistoryEntry[]>(() => getScamScanHistory());
  const [activeHistoryId, setActiveHistoryId] = useState<string | null>(null);
  const [savedSuccess, setSavedSuccess] = useState(false);
  const [copySuccess, setCopySuccess] = useState(false);
  const [attachedImage, setAttachedImage] = useState<{
    base64: string;
    mimeType: string;
    name: string;
  } | null>(null);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const cameraStreamRef = useRef<MediaStream | null>(null);
  const reportRef = useRef<HTMLDivElement | null>(null);
  const { addToast } = useToast();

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
      setCameraError('Camera access is not supported in this browser or context. You can upload an image file instead.');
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
          ? 'Camera permission was denied. Allow camera access in browser settings or upload an image.'
          : err?.name === 'NotFoundError'
            ? 'No camera device was detected. Please upload an image screenshot instead.'
            : err?.message || 'Unable to start camera stream.';
      setCameraError(msg);
      stopCameraStream();
    }
  };

  const handleCaptureCameraFrame = () => {
    const video = videoRef.current;
    if (!video || video.videoWidth === 0 || video.videoHeight === 0) {
      setCameraError('Camera video frame is not ready yet. Please wait a moment and capture again.');
      return;
    }
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      setCameraError('Could not read camera frame.');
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
      setValidationError('Unsupported image format. Please upload a PNG, JPEG, WebP, or GIF image.');
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setValidationError('Image size exceeds the 10MB limit. Please choose a smaller file.');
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
        setValidationError('Unable to read the selected image file.');
      }
    };
    reader.onerror = () => {
      setValidationError('Failed to read the selected image file. Please try another file.');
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
        'Please paste a suspicious SMS, email, WhatsApp message, or attach an image/camera capture before running AI analysis.'
      );
      return;
    }

    if (trimmed.length > 10000) {
      setValidationError('Message exceeds the 10,000 character limit. Please shorten the text.');
      return;
    }

    setValidationError(null);
    setErrorMsg(null);
    setLoading(true);
    setSavedSuccess(false);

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
      addToast({
        type:
          data.classification === 'High Risk'
            ? 'warning'
            : data.classification === 'Suspicious'
              ? 'info'
              : 'success',
        title: `Classification: ${data.classification}`,
        message: `${data.scamTypeDetected} (Risk Score: ${data.riskScore}/100)`,
      });
    } catch (err: any) {
      const message =
        err?.message || 'Unable to complete AI scam analysis. Please check your connection and try again.';
      setResult(null);
      setActiveHistoryId(null);
      setErrorMsg(message);
      addToast({
        type: 'warning',
        title: 'AI Analysis Failed',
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
    setResult(null);
    setActiveHistoryId(null);
    setErrorMsg(null);
    setValidationError(null);
    setSavedSuccess(false);
  };

  const handleClear = () => {
    setInputText('');
    setAttachedImage(null);
    stopCameraStream();
    setCameraError(null);
    setResult(null);
    setActiveHistoryId(null);
    setErrorMsg(null);
    setValidationError(null);
    setSavedSuccess(false);
  };

  const handleSelectHistoryEntry = (entry: ScamScanHistoryEntry) => {
    setInputText(entry.messageText);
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
    setSavedSuccess(false);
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
      title: 'History Cleared',
      message: 'All saved scam scan history has been removed.',
    });
  };

  const handleSaveIncident = () => {
    if (!result) return;
    onSaveAsIncident({
      title: result.scamTypeDetected || `${result.classification} Financial Message`,
      source: 'Message Scanner',
      riskLevel: result.riskCategory,
      riskScore: result.riskScore,
      status: 'New',
      summary: result.summary,
      rawDataSnippet: result.sourceText || inputText,
      detectedIndicators: result.detectedIndicators.map((i) => `${i.category}: ${i.flaggedText}`),
      recommendedActions: result.recommendedActions,
    });
    setSavedSuccess(true);
    addToast({
      type: 'success',
      title: 'Incident Logged',
      message: 'Case saved to the Incident Center.',
    });
  };

  const copyToClipboard = () => {
    if (!result) return;
    const summaryText = [
      `[FinShield AI Scam Analysis Report]`,
      `Classification: ${result.classification}`,
      `Risk Score: ${result.riskScore}/100`,
      `Threat Type: ${result.scamTypeDetected}`,
      `Summary: ${result.summary}`,
      `Warning Signs: ${
        result.detectedIndicators.length > 0
          ? result.detectedIndicators.map((i) => `[${i.category}] "${i.flaggedText}" — ${i.explanation}`).join(' | ')
          : 'None detected'
      }`,
      `Recommended Actions: ${result.recommendedActions.join(' ; ')}`,
    ].join('\n');

    navigator.clipboard.writeText(summaryText);
    setCopySuccess(true);
    addToast({
      type: 'info',
      title: 'Report Copied',
      message: 'Analysis report copied to clipboard.',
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
            <span>AI Scam &amp; Social-Engineering Detection Workspace</span>
          </h2>
          <p className="text-sm sm:text-base text-slate-300 mt-1.5 leading-relaxed">
            Paste suspicious SMS messages, emails, WhatsApp chats, or payment requests for real-time AI threat inspection.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0 self-start sm:self-auto">
          <span
            title={aiStatus?.reason || undefined}
            className="text-xs sm:text-sm font-mono text-purple-200 bg-purple-950/60 border border-purple-500/40 px-3 py-1.5 rounded-xl flex items-center gap-2 shadow-sm font-semibold"
          >
            <Sparkles className="h-4 w-4 text-purple-400 shrink-0" />
            <span className="truncate">{aiStatus?.aiAvailable ? aiStatus.model : aiStatus?.model || 'Rule-Based + Local OCR'}</span>
          </span>
        </div>
      </div>

      {/* Sample Test Messages */}
      <div>
        <div className="flex items-center justify-between gap-2 mb-3">
          <label className="block text-xs sm:text-sm font-bold uppercase tracking-wider text-slate-300">
            Sample Test Messages (Click to load into workspace):
          </label>
          <span className="text-xs font-mono text-slate-400 hidden sm:inline">
            Includes scam traps &amp; safe baseline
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
                  {sample.label}
                </span>
                <span className="text-[10px] font-mono uppercase px-2 py-0.5 rounded bg-slate-900 border border-slate-700 text-cyan-300 shrink-0">
                  {sample.channel}
                </span>
              </div>
              <p className="text-xs text-slate-400 mt-1 line-clamp-1">{sample.text}</p>
            </button>
          ))}
        </div>
      </div>

      {/* Main Message Input Panel */}
      <HolographicPanel
        title="Message Ingestion & Payload Inspection"
        subtitle="Analyze SMS, email, WhatsApp correspondence, or payment demands"
        glow="cyan"
        headerAction={
          <div className="flex items-center gap-2.5 w-full sm:w-auto min-w-0">
            <label htmlFor="scam-channel-select" className="text-xs sm:text-sm font-semibold text-slate-300 shrink-0">
              Channel:
            </label>
            <select
              id="scam-channel-select"
              value={contextType}
              onChange={(e) => setContextType(e.target.value as (typeof CHANNEL_OPTIONS)[number])}
              disabled={loading}
              className="flex-1 min-w-0 sm:flex-initial min-h-[44px] sm:min-h-0 rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-base sm:text-sm text-slate-200 focus:border-cyan-500 focus:outline-none disabled:opacity-60"
            >
              {CHANNEL_OPTIONS.map((channel) => (
                <option key={channel} value={channel}>
                  {channel}
                </option>
              ))}
            </select>
          </div>
        }
      >
        <div className="space-y-4">
          <div className="space-y-2">
            <textarea
              rows={5}
              value={inputText}
              onChange={(e) => {
                setInputText(e.target.value);
                if (validationError) setValidationError(null);
                if (errorMsg) setErrorMsg(null);
                if (result) setResult(null);
                if (activeHistoryId) setActiveHistoryId(null);
              }}
              disabled={loading}
              aria-label="Suspicious message text input"
              placeholder="Paste suspicious SMS, email, WhatsApp message, or payment request here..."
              className="w-full rounded-xl border border-slate-700 bg-[#050a17] p-4 text-base sm:text-lg text-slate-100 placeholder-slate-500 focus:border-cyan-500 focus:ring-1 focus:ring-cyan-500 focus:outline-none font-sans leading-relaxed shadow-inner disabled:opacity-60"
            />

            <div className="flex items-center justify-between text-xs font-mono text-slate-400 px-1">
              <span>{inputText.trim().length} / 10,000 characters</span>
              <span>Channel: {contextType}</span>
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
                Dismiss
              </button>
            </div>
          )}

          {cameraOpen && (
            <div className="rounded-2xl border border-cyan-500/40 bg-[#050a17] p-4 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-mono uppercase tracking-wider text-cyan-300 font-bold flex items-center gap-2">
                  <Camera className="h-4 w-4" />
                  Live Scam Photo / Screen Capture
                </span>
                <button
                  type="button"
                  onClick={stopCameraStream}
                  className="rounded-lg p-1 text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
                  aria-label="Close camera"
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
                  Cancel
                </button>
                <ThreeDButton
                  variant="primary"
                  size="sm"
                  onClick={handleCaptureCameraFrame}
                  icon={<Camera className="h-4 w-4" />}
                >
                  Capture Snapshot
                </ThreeDButton>
              </div>
            </div>
          )}

          {attachedImage && (
            <div className="rounded-xl border border-cyan-500/30 bg-[#060c1d] p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <img
                  src={attachedImage.base64}
                  alt="Attached scam screenshot"
                  className="h-14 w-14 rounded-lg object-cover border border-slate-700 shrink-0"
                />
                <div className="min-w-0">
                  <div className="text-xs font-mono text-cyan-300 font-bold flex items-center gap-1.5">
                    <ImageIcon className="h-3.5 w-3.5 shrink-0" />
                    <span className="truncate">{attachedImage.name}</span>
                  </div>
                  <div className="text-xs text-slate-400 mt-0.5">
                    Attached for screenshot OCR, QR extraction &amp; scam inspection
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
                <span>Remove Image</span>
              </button>
            </div>
          )}

          {/* Scan Actions */}
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pt-1">
            <div className="text-xs sm:text-sm text-slate-400 flex items-center gap-2">
              <Info className="h-4 w-4 text-cyan-400 shrink-0" />
              <span>Never paste real banking passwords, PINs, OTPs, or full card CVVs.</span>
            </div>

            <div className="flex flex-wrap items-center gap-2 sm:gap-3 w-full lg:w-auto justify-stretch sm:justify-end">
              <label className="inline-flex min-h-[44px] flex-1 sm:flex-initial items-center justify-center gap-1.5 rounded-xl border border-cyan-500/40 bg-cyan-950/30 px-3 py-2 text-xs sm:text-sm font-semibold text-cyan-200 hover:bg-cyan-950/60 transition-colors cursor-pointer whitespace-nowrap">
                <Upload className="h-4 w-4 text-cyan-400 shrink-0" />
                <span>Upload Image</span>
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
                <span>{cameraOpen ? 'Stop Camera' : 'Camera Scan'}</span>
              </button>

              <AudioTranscribeButton
                label="Record Voice / Call"
                allowFileUpload
                disabled={loading}
                onTranscript={(text, meta) => {
                  setInputText((prev) => (prev.trim() ? `${prev.trim()}\n${text}` : text));
                  setContextType('Voice Call / Audio');
                  setValidationError(null);
                  setErrorMsg(null);
                  setResult(null);
                  setActiveHistoryId(null);
                  addToast({
                    type: 'success',
                    title: 'Speech Transcribed',
                    message: `Audio converted to text via ${meta?.modelName || 'speech engine'}. Ready to analyze.`,
                  });
                }}
                onError={(msg) => {
                  setValidationError(msg);
                  addToast({
                    type: 'warning',
                    title: 'Audio Transcription Issue',
                    message: msg,
                  });
                }}
              />

              <button
                type="button"
                onClick={handleClear}
                disabled={loading || (!inputText && !attachedImage && !result && !errorMsg && !validationError)}
                className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-slate-800 px-3.5 py-2 text-xs sm:text-sm font-semibold text-slate-300 hover:text-white hover:border-slate-600 transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
              >
                <Trash2 className="h-4 w-4" />
                <span>Clear</span>
              </button>

              <ThreeDButton
                variant="primary"
                size="md"
                onClick={handleAnalyze}
                disabled={loading}
                loading={loading}
                className="w-full sm:w-auto"
                icon={<Sparkles className="h-5 w-5" />}
              >
                {loading ? 'Analyzing with AI...' : attachedImage && !inputText.trim() ? 'Analyze Image' : 'Analyze Message'}
              </ThreeDButton>
            </div>
          </div>
        </div>
      </HolographicPanel>

      {/* LOADING STATE */}
      {loading && (
        <HolographicPanel
          title="AI Threat Analysis in Progress"
          subtitle="Evaluating message semantics, urgency cues, impersonation, rewards, and payment traps"
          glow="cyan"
        >
          <div aria-busy="true" className="py-6 space-y-5">
            <div className="flex items-center justify-between text-sm text-cyan-200">
              <div className="flex items-center gap-3 font-semibold">
                <RefreshCw className="h-5 w-5 animate-spin text-cyan-400" />
                <span>
                  {aiStatus?.aiAvailable
                    ? `Querying ${aiStatus.model} Security Classifier...`
                    : 'Running FinShield Rule-Based & OCR Security Classifier...'}
                </span>
              </div>
              <span className="font-mono text-xs text-slate-400">{contextType}</span>
            </div>

            <div className="h-2.5 w-full bg-slate-900 rounded-full overflow-hidden border border-slate-800">
              <div className="h-full bg-gradient-to-r from-cyan-400 via-blue-500 to-purple-500 animate-pulse w-3/4 rounded-full" />
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 pt-2">
              {THREAT_DIMENSIONS.map((dim) => (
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
          title="AI Analysis Error"
          subtitle="Could not complete automated scam evaluation"
          glow="rose"
        >
          <div
            role="alert"
            className="rounded-xl border border-rose-500/40 bg-rose-950/30 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
          >
            <div className="flex items-start gap-3.5">
              <XCircle className="h-6 w-6 text-rose-400 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <h3 className="text-base font-bold text-white">Real-Time AI Scan Interrupted</h3>
                <p className="text-sm text-rose-200 leading-relaxed">{errorMsg}</p>
              </div>
            </div>

            <div className="flex items-center gap-2.5 shrink-0">
              <button
                type="button"
                onClick={() => setErrorMsg(null)}
                className="rounded-xl border border-slate-700 bg-slate-900 px-3.5 py-2 text-xs sm:text-sm font-semibold text-slate-300 hover:text-white transition-colors cursor-pointer"
              >
                Dismiss
              </button>
              <ThreeDButton
                variant="primary"
                size="sm"
                onClick={handleAnalyze}
                icon={<RotateCcw className="h-4 w-4" />}
              >
                Retry Analysis
              </ThreeDButton>
            </div>
          </div>
        </HolographicPanel>
      )}

      {/* EMPTY STATE */}
      {!loading && !errorMsg && !result && (
        <HolographicPanel
          title="Ready to Inspect Suspicious Messages"
          subtitle="No message has been analyzed yet"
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
                    Paste a message above or pick a sample scenario
                  </h3>
                  <p className="text-xs sm:text-sm text-slate-300 leading-relaxed max-w-2xl">
                    FinShield AI classifies every submission as <strong className="text-emerald-300">Safe</strong>,{' '}
                    <strong className="text-amber-300">Suspicious</strong>, or{' '}
                    <strong className="text-rose-300">High Risk</strong> with a 0–100 score, highlighted warning phrases, and tailored safety steps.
                  </p>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
              {THREAT_DIMENSIONS.map((dim) => {
                const Icon = dim.icon;
                return (
                  <div
                    key={dim.category}
                    className="rounded-xl border border-slate-800/90 bg-slate-900/50 p-3.5 space-y-1.5"
                  >
                    <div className="flex items-center gap-2 text-xs font-bold text-cyan-300">
                      <Icon className="h-4 w-4 text-cyan-400 shrink-0" />
                      <span>{dim.category}</span>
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
            title="AI Scam Analysis Report"
            subtitle={`Detected Pattern: ${result.scamTypeDetected}`}
            glow={verdictConfig.glow}
          headerAction={
            <div className="flex flex-wrap items-center gap-2.5 sm:gap-3 w-full sm:w-auto">
              <button
                type="button"
                onClick={copyToClipboard}
                className="min-h-[40px] sm:min-h-0 flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs sm:text-sm font-semibold text-slate-300 hover:text-white transition-colors cursor-pointer"
              >
                <Copy className="h-4 w-4" />
                <span>{copySuccess ? 'Copied!' : 'Copy Report'}</span>
              </button>

              <ThreeDButton
                variant={savedSuccess ? 'success' : 'secondary'}
                size="sm"
                icon={<BookmarkPlus className="h-4 w-4" />}
                onClick={handleSaveIncident}
                disabled={savedSuccess}
              >
                {savedSuccess ? 'Incident Logged' : 'Log Incident Case'}
              </ThreeDButton>
            </div>
          }
        >
          <div className="space-y-8">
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
                      AI Verdict:
                    </span>
                    <span
                      className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1 text-xs sm:text-sm font-black uppercase tracking-wide ${verdictConfig.badgeClass}`}
                    >
                      <VerdictIcon className="h-4 w-4" />
                      {verdictConfig.label}
                    </span>
                    <RiskBadge level={result.riskCategory} score={result.riskScore} size="sm" />
                  </div>
                  <p className="text-xs sm:text-sm text-slate-200 mt-1.5">{verdictConfig.subtitle}</p>
                </div>
              </div>

              <div className="flex items-center gap-4 text-left sm:text-right shrink-0">
                <div>
                  <div className="text-[11px] font-mono uppercase text-slate-400">Risk Score</div>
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
                  3D Threat Core Telemetry
                </span>

                <RiskGauge3D
                  score={result.riskScore}
                  level={result.riskCategory}
                  size={200}
                  label="Scam Risk Score"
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
                  {result.modelName || (result.aiPowered ? 'AI Classification' : 'Rule-Based Heuristic Engine')}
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
                      Executive Threat Assessment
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
                          ? 'Extracted Image Text (Flagged Phrases Highlighted):'
                          : 'Inspected Message (Flagged Phrases Highlighted):'}
                      </span>
                      {highlightPhrases.length > 0 && (
                        <span className="text-[11px] font-mono text-slate-400">
                          {highlightPhrases.length} flagged term(s)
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
                    Safe to Engage:{' '}
                    <strong className={result.safeToEngage ? 'text-emerald-400' : 'text-rose-400'}>
                      {result.safeToEngage ? 'YES (SAFE)' : 'NO (DO NOT ENGAGE)'}
                    </strong>
                  </span>
                  <span>Analyzed: {new Date(result.timestamp).toLocaleTimeString()}</span>
                </div>
              </div>
            </div>

            {/* 5-Dimension Detection Matrix */}
            <div className="space-y-3">
              <h4 className="text-sm sm:text-base font-bold uppercase tracking-wider text-slate-300">
                5-Point Threat Signal Breakdown
              </h4>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
                {THREAT_DIMENSIONS.map((dim) => {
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
                          <span className="break-words">{dim.category}</span>
                        </div>
                        <span
                          className={`shrink-0 text-[11px] font-mono font-bold px-2 py-0.5 rounded-md border ${
                            isTriggered
                              ? 'bg-rose-500/20 text-rose-300 border-rose-500/40'
                              : 'bg-emerald-500/10 text-emerald-300 border-emerald-500/30'
                          }`}
                        >
                          {isTriggered ? `${count} found` : 'Clear'}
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
                <span>Detected Warning Signs &amp; Explanations ({result.detectedIndicators.length})</span>
              </h4>

              {result.detectedIndicators.length === 0 ? (
                <div className="rounded-xl border border-emerald-900/40 bg-emerald-950/20 p-5 text-sm text-emerald-300 flex items-center gap-3">
                  <CheckCircle2 className="h-5 w-5 text-emerald-400 shrink-0" />
                  <span>
                    No suspicious words, urgency tactics, fake rewards, impersonation, or payment traps were detected in this message.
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
                          {ind.category}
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
                <span>Recommended Safety Actions</span>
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
                    Need personalized incident response guidance?
                  </div>
                  <div className="text-xs sm:text-sm text-purple-200 mt-0.5">
                    Consult AI Financial Safety Copilot for step-by-step reporting or bank verification help.
                  </div>
                </div>
              </div>

              <ThreeDButton
                variant="ai"
                size="md"
                className="w-full sm:w-auto"
                onClick={() =>
                  onNavigateToCopilot(
                    `I analyzed a suspicious ${contextType}: "${result.sourceText || inputText}". It was classified as ${result.classification} (${result.riskScore}/100 - ${result.scamTypeDetected}). What should I do now?`
                  )
                }
              >
                Ask Safety Copilot
              </ThreeDButton>
            </div>
          </div>
        </HolographicPanel>
        </div>
      )}

      {/* RECENT SCANS HISTORY PANEL */}
      <HolographicPanel
        title="Recent Scans"
        subtitle={
          recentScans.length > 0
            ? `${recentScans.length} saved analysis ${recentScans.length === 1 ? 'report' : 'reports'} persisted locally for quick access`
            : 'Completed scam checks are saved locally for quick recall'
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
              <span>Clear History</span>
            </button>
          ) : undefined
        }
      >
        {recentScans.length === 0 ? (
          <div className="rounded-xl border border-slate-800 bg-[#060c1d] p-5 flex items-center gap-3.5 text-xs sm:text-sm text-slate-400">
            <History className="h-5 w-5 text-slate-500 shrink-0" />
            <span>
              No recent scans saved yet. Run an AI message check above to persist results here for instant review.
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
                        <span>{entryConfig.label}</span>
                        <span className="font-mono opacity-80">({entry.result.riskScore}/100)</span>
                      </span>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <span className="text-[10px] font-mono uppercase px-2 py-0.5 rounded bg-slate-900 border border-slate-700 text-slate-300">
                          {entry.channel}
                        </span>
                        <button
                          type="button"
                          aria-label={`Delete scan from ${new Date(entry.scannedAt).toLocaleString()}`}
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
                    <span>{new Date(entry.scannedAt).toLocaleString()}</span>
                    <span className="inline-flex items-center gap-1 text-cyan-400 group-hover:text-cyan-300 font-semibold">
                      <span>{isSelected ? 'Viewing' : 'Open'}</span>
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
