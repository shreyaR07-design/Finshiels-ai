import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import {
  Smartphone,
  ShieldCheck,
  AlertTriangle,
  CheckSquare,
  Square,
  QrCode,
  ArrowUpRight,
  Monitor,
  Lock,
  Copy,
  Check,
  PhoneCall,
  CheckCircle2,
  BookmarkPlus,
  Shield,
  Ban,
  Share2,
  Mail,
  MessageSquare,
  Link2,
  Loader2,
  Clock,
  ChevronDown,
  ChevronUp,
  RefreshCw,
} from 'lucide-react';
import {
  analyzeUpiScenario,
  UPI_DEMO_SCENARIOS,
  BEFORE_YOU_PAY_CHECKLIST,
} from '../../services/upiEngine';
import { useUpiIntent } from '../../hooks/useUpiIntent';
import {
  createMobileHandoffSession,
  createOrUpdatePaymentRecord,
  fetchPaymentRecordById,
  getMobileHandoffSession,
} from '../../services/api';
import { generateDirectUpiTransactionRef } from '../../services/securePayEngine';
import {
  UpiSafetyCheck,
  IncidentRecord,
  AiStatusInfo,
  MobileHandoffSession,
  PaymentRecord,
} from '../../types';
import { RiskBadge } from '../common/RiskBadge';
import { RiskGauge3D } from '../3d/RiskGauge3D';
import { HolographicPanel } from '../3d/HolographicPanel';
import { ThreeDButton } from '../3d/ThreeDButton';
import { FinShieldSecurePay } from './FinShieldSecurePay';

interface UpiQrCodePanelProps {
  deepLink: string;
  upiId: string;
  amount: string;
  recipientName?: string;
  transactionNote?: string;
  transactionRef?: string;
  generatedAt?: string | null;
  isStale?: boolean;
  onRefreshQr?: () => void;
  onCheckPaymentStatus?: () => void;
  checkingStatus?: boolean;
  statusCheckResult?: {
    statusLabel: string;
    message: string;
    checkedAt: string;
    verified: boolean;
  } | null;
  onCopyUri?: () => void;
  copiedUri?: boolean;
}

const UpiQrCodePanel: React.FC<UpiQrCodePanelProps> = ({
  deepLink,
  upiId,
  amount,
  recipientName,
  transactionNote,
  transactionRef,
  generatedAt,
  isStale = false,
  onRefreshQr,
  onCheckPaymentStatus,
  checkingStatus = false,
  statusCheckResult,
  onCopyUri,
  copiedUri = false,
}) => {
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [qrError, setQrError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    QRCode.toDataURL(deepLink, {
      width: 224,
      margin: 2,
      errorCorrectionLevel: 'M',
      color: {
        dark: '#040814',
        light: '#ffffff',
      },
    })
      .then((url) => {
        if (!cancelled) {
          setQrDataUrl(url);
          setQrError(null);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setQrDataUrl(null);
          setQrError('Unable to encode UPI payment QR image in this browser.');
        }
      });
    return () => {
      cancelled = true;
    };
  }, [deepLink]);

  return (
    <div className="rounded-xl border border-cyan-500/45 bg-[#050a17] p-4 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-3">
        <div className="flex items-center gap-2 text-cyan-300 font-mono text-xs font-bold uppercase">
          <QrCode className="h-4 w-4 shrink-0" />
          <span>Dynamic UPI Payment QR Code</span>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {isStale && (
            <span className="rounded-md border border-rose-500/50 bg-rose-950/50 px-2 py-0.5 text-[10px] font-mono font-bold text-rose-200">
              Details Changed · Refresh QR Required
            </span>
          )}
          <span
            className={`rounded-md px-2.5 py-0.5 text-[10px] font-mono font-bold border ${
              statusCheckResult?.verified
                ? 'border-emerald-500/50 bg-emerald-950/50 text-emerald-200'
                : statusCheckResult?.statusLabel === 'Failed' ||
                    statusCheckResult?.statusLabel === 'Cancelled'
                  ? 'border-rose-500/50 bg-rose-950/50 text-rose-200'
                  : 'border-amber-500/50 bg-amber-950/50 text-amber-200'
            }`}
          >
            Status: {statusCheckResult?.statusLabel || 'Pending / Unverified'}
          </span>
        </div>
      </div>

      <div className="flex flex-col sm:flex-row items-center sm:items-start gap-5">
        <div className="shrink-0 flex flex-col items-center gap-2 max-w-full sm:w-52">
          <div className="relative rounded-2xl bg-white p-2.5 shadow-md max-w-full">
            {qrDataUrl ? (
              <img
                src={qrDataUrl}
                alt={`UPI QR code for ${upiId}`}
                className={`h-40 w-40 sm:h-44 sm:w-44 max-w-full block transition-opacity ${
                  isStale ? 'opacity-20 blur-[2px]' : 'opacity-100'
                }`}
              />
            ) : (
              <div className="h-40 w-40 sm:h-44 sm:w-44 max-w-full rounded-xl border border-slate-800 bg-slate-900 flex items-center justify-center p-3 text-center text-xs text-rose-300">
                {qrError || 'Generating UPI QR...'}
              </div>
            )}
            {isStale && (
              <div className="absolute inset-0 flex flex-col items-center justify-center p-3 text-center bg-slate-950/70 rounded-2xl">
                <AlertTriangle className="h-6 w-6 text-amber-400 mb-1" />
                <span className="text-[11px] font-bold text-white leading-snug">
                  Payment details updated
                </span>
                <span className="text-[10px] text-amber-200 mt-0.5">
                  Click Refresh / Regenerate QR
                </span>
              </div>
            )}
          </div>
          <p className="text-xs font-semibold text-cyan-200 text-center leading-snug">
            Scan using Google Pay, PhonePe or another supported UPI app.
          </p>
          {generatedAt && !isStale && (
            <span className="text-[10px] font-mono text-slate-400 text-center">
              Generated at {generatedAt}
            </span>
          )}
        </div>

        <div className="flex-1 w-full min-w-0 space-y-3 text-xs [overflow-wrap:anywhere]">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-xl border border-slate-800 bg-[#02050d] p-3">
            <div className="min-w-0">
              <span className="text-[10px] font-mono uppercase text-slate-400 block">
                Recipient Name
              </span>
              <span className="font-bold text-white text-sm break-words">
                {recipientName || 'Unverified Payee (Confirm in UPI App)'}
              </span>
            </div>
            <div className="min-w-0">
              <span className="text-[10px] font-mono uppercase text-slate-400 block">
                Confirmed Amount (INR)
              </span>
              <span className="font-mono font-black text-cyan-300 text-base">
                ₹{Number(amount).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
              </span>
            </div>
            <div className="min-w-0">
              <span className="text-[10px] font-mono uppercase text-slate-400 block">
                Payee UPI ID (pa)
              </span>
              <span className="font-mono font-bold text-cyan-200 break-all">{upiId}</span>
            </div>
            <div className="min-w-0">
              <span className="text-[10px] font-mono uppercase text-slate-400 block">
                Reference (tr){transactionNote ? ' & Note' : ''}
              </span>
              <span className="font-mono text-slate-300 break-all">
                {transactionRef || 'Dynamic UPI Ref'}
                {transactionNote ? ` · ${transactionNote}` : ''}
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {onRefreshQr && (
              <button
                type="button"
                onClick={onRefreshQr}
                className={`min-h-[40px] sm:min-h-0 rounded-lg border px-3 py-2 text-xs font-mono font-bold cursor-pointer inline-flex items-center gap-1.5 ${
                  isStale
                    ? 'border-amber-400 bg-amber-500 text-slate-950 hover:brightness-110'
                    : 'border-cyan-500/50 bg-cyan-950/55 text-cyan-200 hover:border-cyan-400 hover:text-white'
                }`}
              >
                <RefreshCw className="h-3.5 w-3.5" />
                <span>Refresh / Regenerate QR</span>
              </button>
            )}

            {onCheckPaymentStatus && (
              <button
                type="button"
                onClick={onCheckPaymentStatus}
                disabled={checkingStatus}
                className="min-h-[40px] sm:min-h-0 rounded-lg border border-amber-500/50 bg-amber-950/45 px-3 py-2 text-xs font-mono font-bold text-amber-200 hover:border-amber-400 hover:text-white cursor-pointer inline-flex items-center gap-1.5 disabled:opacity-50"
              >
                {checkingStatus ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-amber-300" />
                ) : (
                  <Clock className="h-3.5 w-3.5 text-amber-300" />
                )}
                <span>{checkingStatus ? 'Checking Backend...' : 'Check Payment Status'}</span>
              </button>
            )}

            {onCopyUri && (
              <button
                type="button"
                onClick={onCopyUri}
                className="min-h-[40px] sm:min-h-0 rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-mono font-bold text-slate-200 hover:border-cyan-400 hover:text-white cursor-pointer inline-flex items-center gap-1.5"
              >
                {copiedUri ? (
                  <Check className="h-3.5 w-3.5 text-emerald-400" />
                ) : (
                  <Copy className="h-3.5 w-3.5 text-cyan-400" />
                )}
                <span>{copiedUri ? 'URI Copied' : 'Copy UPI URI'}</span>
              </button>
            )}
          </div>

          {statusCheckResult && (
            <div
              className={`rounded-xl border p-3 text-xs space-y-1 ${
                statusCheckResult.verified
                  ? 'border-emerald-500/50 bg-emerald-950/35 text-emerald-100'
                  : statusCheckResult.statusLabel === 'Failed' ||
                      statusCheckResult.statusLabel === 'Cancelled'
                    ? 'border-rose-500/50 bg-rose-950/35 text-rose-100'
                    : 'border-amber-500/55 bg-amber-950/35 text-amber-100'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2 font-mono font-bold">
                <span>Payment Status: {statusCheckResult.statusLabel}</span>
                <span className="text-[10px] opacity-80">Checked at {statusCheckResult.checkedAt}</span>
              </div>
              <p className="text-[11px] leading-relaxed opacity-95">{statusCheckResult.message}</p>
            </div>
          )}

          <div className="rounded-lg border border-slate-800 bg-[#02050d] px-2.5 py-1.5 font-mono text-[11px] text-slate-300 break-all select-all">
            {deepLink}
          </div>

          <p className="text-[11px] text-amber-200/90 leading-relaxed">
            Payment remains <strong>Pending / Unverified</strong> until verified by a supported backend payment gateway webhook/order check. Never enter a UPI PIN inside a browser.
          </p>
        </div>
      </div>
    </div>
  );
};

interface UpiSafetyModuleProps {
  onSaveAsIncident: (incident: Omit<IncidentRecord, 'id' | 'caseNumber' | 'createdAt' | 'updatedAt' | 'notes'>) => void;
  aiStatus?: AiStatusInfo;
}

export const UpiSafetyModule: React.FC<UpiSafetyModuleProps> = ({
  onSaveAsIncident,
  aiStatus,
}) => {
  const [activeView, setActiveView] = useState<'secure-pay' | 'collect-defense'>('secure-pay');
  const [selectedScenarioId, setSelectedScenarioId] = useState(UPI_DEMO_SCENARIOS[0].id);
  const [scenarioInput, setScenarioInput] = useState(UPI_DEMO_SCENARIOS[0].promptText);
  const [safetyCheck, setSafetyCheck] = useState<UpiSafetyCheck | null>(
    analyzeUpiScenario(UPI_DEMO_SCENARIOS[0].promptText)
  );
  const [checkedRules, setCheckedRules] = useState<Record<string, boolean>>({});
  const [savedSuccess, setSavedSuccess] = useState(false);

  const [quickPa, setQuickPa] = useState('bluebottle.roasters@okhdfcbank');
  const [quickPn, setQuickPn] = useState('Blue Bottle Roasters');
  const [quickAm, setQuickAm] = useState('450');
  const [quickTn, setQuickTn] = useState('FinShield Safe Payment');
  const [quickSuspiciousAck, setQuickSuspiciousAck] = useState(false);
  const [copiedField, setCopiedField] = useState<'uri' | 'handoff' | null>(null);
  const [mobileLaunchNotice, setMobileLaunchNotice] = useState<string | null>(null);

  // Desktop QR & optional one-time mobile handoff session state
  const [desktopHandoffSession, setDesktopHandoffSession] = useState<MobileHandoffSession | null>(null);
  const [desktopHandoffLoading, setDesktopHandoffLoading] = useState(false);
  const [desktopHandoffError, setDesktopHandoffError] = useState<string | null>(null);
  const [desktopShareNotice, setDesktopShareNotice] = useState<string | null>(null);
  const [showQuickHandoffPanel, setShowQuickHandoffPanel] = useState(false);
  const [quickPaymentRecord, setQuickPaymentRecord] = useState<PaymentRecord | null>(null);
  const [quickQrStale, setQuickQrStale] = useState(false);
  const [quickQrGeneratedAt, setQuickQrGeneratedAt] = useState<string | null>(null);
  const [quickCheckingStatus, setQuickCheckingStatus] = useState(false);
  const [quickStatusResult, setQuickStatusResult] = useState<{
    statusLabel: string;
    message: string;
    checkedAt: string;
    verified: boolean;
  } | null>(null);

  // Device-aware UPI deep-link vs desktop dynamic QR via useUpiIntent hook (with live staged validation)
  const {
    deviceInfo,
    isMobile,
    isDesktop,
    payload: qrIntentPayload,
    status: intentStatus,
    error: intentError,
    validation,
    triggerPayment,
    resetIntent,
  } = useUpiIntent(undefined, {
    validationTarget: {
      pa: quickPa,
      pn: quickPn,
      am: quickAm,
      tn: quickTn,
    },
  });

  const resetHandoffOnInputChange = () => {
    setMobileLaunchNotice(null);
    setDesktopHandoffSession(null);
    setDesktopHandoffError(null);
    setDesktopShareNotice(null);
    setQuickSuspiciousAck(false);
    setQuickStatusResult(null);
    if (qrIntentPayload) {
      setQuickQrStale(true);
    }
  };

  // Poll desktop one-time handoff session status while awaiting phone interaction
  useEffect(() => {
    if (!desktopHandoffSession?.handoffId) return;
    if (
      desktopHandoffSession.status !== 'awaiting_open' &&
      desktopHandoffSession.status !== 'awaiting_scan' &&
      desktopHandoffSession.status !== 'mobile_opened' &&
      desktopHandoffSession.status !== 'app_launched'
    ) {
      return;
    }

    const timer = window.setInterval(() => {
      getMobileHandoffSession(desktopHandoffSession.handoffId)
        .then((latest) => {
          setDesktopHandoffSession((prev) => {
            if (!prev) return latest;
            const merged: MobileHandoffSession = {
              ...latest,
              handoffUrl: prev.handoffUrl,
            };
            if (
              prev.status === merged.status &&
              prev.updatedAt === merged.updatedAt &&
              prev.utrRef === merged.utrRef
            ) {
              return prev;
            }
            return merged;
          });
        })
        .catch(() => undefined);
    }, 2500);

    return () => window.clearInterval(timer);
  }, [desktopHandoffSession?.handoffId, desktopHandoffSession?.status]);

  const handleCopyText = async (text: string, field: 'uri' | 'handoff') => {
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(text);
      } else {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
      }
      setCopiedField(field);
      window.setTimeout(() => {
        setCopiedField((prev) => (prev === field ? null : prev));
      }, 2000);
    } catch {
      setDesktopShareNotice('Clipboard access blocked. Please select and copy the link manually.');
    }
  };

  const handleCreateDesktopHandoff = async () => {
    if (validation.isValidating || !validation.ready) return;
    if (validation.verdict === 'Suspicious' && !quickSuspiciousAck) {
      setDesktopHandoffError(
        'Please acknowledge the suspicious recipient warning above before generating your one-time mobile link.'
      );
      return;
    }

    setDesktopHandoffLoading(true);
    setDesktopHandoffError(null);
    setDesktopShareNotice(null);

    try {
      const session = await createMobileHandoffSession({
        upiId: quickPa.trim(),
        recipientName: quickPn.trim() || undefined,
        amount: Number(quickAm),
        transactionNote: quickTn.trim() || undefined,
        verdict: validation.verdict || 'Low Risk',
        riskScore: validation.riskScore ?? 0,
        confirmedByUser: true,
        suspiciousReviewConfirmed:
          validation.verdict === 'Suspicious' ? quickSuspiciousAck : true,
      });
      setDesktopHandoffSession(session);
      setShowQuickHandoffPanel(true);
    } catch (err: any) {
      setDesktopHandoffError(
        err?.message || 'Unable to generate one-time mobile payment link. Please use the dynamic UPI QR code above.'
      );
    } finally {
      setDesktopHandoffLoading(false);
    }
  };

  const handleShareDesktopHandoff = async () => {
    if (!desktopHandoffSession) return;
    setDesktopShareNotice(null);
    const amountLabel = `₹${desktopHandoffSession.amount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}`;
    const shareTitle = `FinShield Payment Handoff (${amountLabel})`;
    const shareText = `Open this single-use FinShield link on your Android phone to pay ${desktopHandoffSession.effectiveVpa} (${amountLabel})${desktopHandoffSession.transactionNote ? ` — Note: ${desktopHandoffSession.transactionNote}` : ''}:`;

    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: shareTitle,
          text: shareText,
          url: desktopHandoffSession.handoffUrl,
        });
        setDesktopShareNotice('Share sheet opened. Tap the link on your Android phone to continue.');
        return;
      } catch (err: any) {
        if (err?.name === 'AbortError') return;
      }
    }

    await handleCopyText(
      `${shareText}\n${desktopHandoffSession.handoffUrl}`,
      'handoff'
    );
    setDesktopShareNotice(
      'Payment message + one-time link copied! Paste it into WhatsApp ("Message Yourself"), Chrome "Send to your devices", or email to open on your phone.'
    );
  };

  const generateDesktopQuickQr = async () => {
    if (validation.isValidating || !validation.ready) return;
    if (validation.verdict === 'Suspicious' && !quickSuspiciousAck) {
      setDesktopHandoffError(
        'Please acknowledge the suspicious recipient warning above before generating the payment QR code.'
      );
      return;
    }

    setDesktopHandoffError(null);
    setDesktopShareNotice(null);
    const freshRef = generateDirectUpiTransactionRef();
    const result = triggerPayment({
      pa: quickPa,
      pn: quickPn,
      am: quickAm,
      tn: quickTn,
      tr: freshRef,
    });

    if (!result.ok) {
      setDesktopHandoffError(result.error);
      return;
    }

    setQuickQrStale(false);
    setQuickQrGeneratedAt(new Date().toLocaleTimeString('en-IN'));
    setQuickStatusResult(null);

    try {
      const saved = await createOrUpdatePaymentRecord({
        upiId: result.payload.pa,
        recipientName: result.payload.pn,
        amount: Number(result.payload.am),
        paymentNote: result.payload.tn,
        transactionRef: freshRef,
        paymentMethod: 'UPI QR',
        paymentStatus: 'Pending Verification',
        riskScore: validation.riskScore ?? 0,
        riskClassification: validation.verdict || 'Low Risk',
        statusMessage:
          'Dynamic UPI QR generated on desktop. Status: Pending / Unverified until backend receives gateway confirmation.',
      });
      setQuickPaymentRecord(saved);
    } catch {
      // Keep generated UPI QR usable even if persistence call fails transiently
    }
  };

  const handleCheckQuickQrStatus = async () => {
    setQuickCheckingStatus(true);
    const checkedAt = new Date().toLocaleTimeString('en-IN');
    try {
      let latestRecord: PaymentRecord | null = quickPaymentRecord;
      if (quickPaymentRecord?.id) {
        latestRecord = await fetchPaymentRecordById(quickPaymentRecord.id);
        setQuickPaymentRecord(latestRecord);
      }

      if (desktopHandoffSession?.handoffId) {
        const latestHandoff = await getMobileHandoffSession(
          desktopHandoffSession.handoffId
        ).catch(() => null);
        if (latestHandoff) {
          setDesktopHandoffSession((prev) =>
            prev ? { ...latestHandoff, handoffUrl: prev.handoffUrl } : latestHandoff
          );
        }
      }

      const verifiedSuccess = Boolean(
        latestRecord?.serverVerified && latestRecord?.paymentStatus === 'Successful'
      );

      if (verifiedSuccess && latestRecord) {
        setQuickStatusResult({
          verified: true,
          statusLabel: 'Successful (Gateway Verified)',
          message:
            latestRecord.statusMessage ||
            'Payment confirmed by backend payment gateway verification.',
          checkedAt,
        });
      } else if (
        latestRecord?.paymentStatus === 'Failed' ||
        latestRecord?.paymentStatus === 'Cancelled'
      ) {
        setQuickStatusResult({
          verified: false,
          statusLabel: latestRecord.paymentStatus,
          message:
            latestRecord.statusMessage ||
            `Payment record ${latestRecord.id} is marked ${latestRecord.paymentStatus}.`,
          checkedAt,
        });
      } else {
        setQuickStatusResult({
          verified: false,
          statusLabel: 'Pending / Unverified',
          message:
            'No confirmed payment notification received from a supported payment gateway yet. Scanning this UPI QR in Google Pay, PhonePe, or Paytm never marks a payment Successful automatically.',
          checkedAt,
        });
      }
    } catch (err: any) {
      setQuickStatusResult({
        verified: false,
        statusLabel: 'Pending / Unverified',
        message:
          err?.message ||
          'Unable to verify payment status with backend right now. Status remains Pending / Unverified.',
        checkedAt,
      });
    } finally {
      setQuickCheckingStatus(false);
    }
  };

  const handleProceedToPay = async () => {
    if (validation.isValidating || !validation.ready) return;

    if (isMobile) {
      const result = triggerPayment({
        pa: quickPa,
        pn: quickPn,
        am: quickAm,
        tn: quickTn,
      });
      if (result.ok) {
        setMobileLaunchNotice(
          `Triggered UPI deep link for ${result.payload.pa} (₹${result.payload.am}). Authorize using your UPI PIN only inside your official UPI app.`
        );
      } else {
        setMobileLaunchNotice(result.error);
      }
      return;
    }

    await generateDesktopQuickQr();
  };

  const handleSelectScenario = (scenId: string) => {
    setSelectedScenarioId(scenId);
    const scen = UPI_DEMO_SCENARIOS.find((s) => s.id === scenId);
    if (scen) {
      setScenarioInput(scen.promptText);
      setSafetyCheck(analyzeUpiScenario(scen.promptText));
      setSavedSuccess(false);
    }
  };

  const handleAnalyzeCustom = () => {
    if (!scenarioInput.trim()) return;
    setSafetyCheck(analyzeUpiScenario(scenarioInput));
    setSavedSuccess(false);
  };

  const toggleChecklist = (id: string) => {
    setCheckedRules((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const handleSaveIncident = () => {
    if (!safetyCheck) return;
    onSaveAsIncident({
      title: `UPI Payment Threat: ${safetyCheck.signalsFound[0]?.title || 'Suspicious Payment Request'}`,
      source: 'UPI Assistant',
      riskLevel: safetyCheck.riskCategory,
      riskScore: safetyCheck.riskScore,
      status: 'New',
      summary: safetyCheck.guidance,
      rawDataSnippet: scenarioInput,
      detectedIndicators: safetyCheck.signalsFound.map((s) => `${s.title}: ${s.detail}`),
      recommendedActions: [
        'Never enter your UPI PIN to receive money under any circumstances.',
        'Decline any pending collect request in Google Pay, PhonePe, or Paytm.',
        'Report the mobile number/VPA to the National Cybercrime Portal (1930).',
      ],
    });
    setSavedSuccess(true);
  };

  const canProceedQuickPay =
    !validation.isValidating &&
    validation.ready &&
    (validation.verdict !== 'Suspicious' || quickSuspiciousAck) &&
    !desktopHandoffLoading;

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-800/80 pb-5">
        <div className="min-w-0">
          <h2 className="text-xl sm:text-3xl font-black text-white flex items-start sm:items-center gap-2.5 sm:gap-3">
            <Smartphone className="h-6 w-6 sm:h-7 sm:w-7 text-cyan-400 shrink-0 mt-0.5 sm:mt-0" />
            <span>FinShield Secure Pay &amp; UPI Payment Safety</span>
          </h2>
          <p className="text-sm sm:text-base text-slate-300 mt-1.5 leading-relaxed">
            {aiStatus?.aiAvailable
              ? `Hybrid (${aiStatus.model} + deterministic firewall) UPI QR verification, pre-payment risk firewall, and collect-request defense.`
              : 'Deterministic pre-payment UPI risk firewall, local QR inspection, one-time mobile payment handoff, and reverse-PIN defense.'}
          </p>
        </div>

        <div className="flex items-center gap-2 self-start sm:self-auto shrink-0">
          <span className="text-xs sm:text-sm font-mono text-cyan-300 bg-cyan-950/60 border border-cyan-500/40 px-3 sm:px-3.5 py-1.5 rounded-xl font-semibold shadow-sm">
            National Cyber Helpline 1930 Ready
          </span>
        </div>
      </div>

      {/* Mode Switcher: Secure Pay vs Reverse Collect Defense */}
      <div className="grid grid-cols-1 sm:inline-flex sm:flex-wrap items-center gap-2 p-1.5 rounded-2xl border border-slate-800 bg-[#060c1d] w-full sm:w-fit">
        <button
          type="button"
          onClick={() => setActiveView('secure-pay')}
          className={`flex w-full sm:w-auto min-h-[44px] items-center justify-center sm:justify-start gap-2 rounded-xl px-4 py-2.5 text-xs sm:text-sm font-bold transition-all cursor-pointer ${
            activeView === 'secure-pay'
              ? 'bg-gradient-to-r from-cyan-500 to-blue-600 text-slate-950 shadow-lg'
              : 'text-slate-300 hover:text-white'
          }`}
        >
          <Shield className="h-4 w-4 shrink-0" />
          <span>FinShield Secure Pay (QR &amp; UPI Protection)</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveView('collect-defense')}
          className={`flex w-full sm:w-auto min-h-[44px] items-center justify-center sm:justify-start gap-2 rounded-xl px-4 py-2.5 text-xs sm:text-sm font-bold transition-all cursor-pointer ${
            activeView === 'collect-defense'
              ? 'bg-gradient-to-r from-cyan-500 to-purple-600 text-white shadow-lg'
              : 'text-slate-300 hover:text-white'
          }`}
        >
          <QrCode className="h-4 w-4 shrink-0" />
          <span>Reverse PIN Assistant &amp; Scam Lab</span>
        </button>
      </div>

      {activeView === 'secure-pay' ? (
        <div className="space-y-6">
          <FinShieldSecurePay
            onSaveAsIncident={onSaveAsIncident}
            aiStatus={aiStatus}
            onValidatedTargetChange={(target) => {
              if (!target) return;
              setQuickPa(target.upiId);
              setQuickPn(target.recipientName || '');
              setQuickAm(String(target.amount));
              setQuickTn(target.transactionNote || '');
              setQuickPaymentRecord(null);
              setQuickQrGeneratedAt(null);
              resetHandoffOnInputChange();
              resetIntent();
              setQuickQrStale(false);
            }}
          />

          {/* Device-Conditional UPI Payment Launcher (Mobile Direct Intent vs Desktop Dynamic UPI QR) */}
          <HolographicPanel
            title="Device-Aware UPI Payment Handoff"
            subtitle={
              deviceInfo.isMobile
                ? 'Mobile browser detected — validates UPI ID & risk score before direct Proceed to Pay launch'
                : 'Desktop browser detected — click Proceed to Pay to generate a dynamic UPI payment QR code'
            }
            icon={
              deviceInfo.isMobile ? (
                <Smartphone className="h-5 w-5 text-cyan-400" />
              ) : (
                <Monitor className="h-5 w-5 text-cyan-400" />
              )
            }
            glow="cyan"
            headerAction={
              <span className="rounded-lg border border-emerald-500/40 bg-emerald-950/40 px-2.5 py-1 text-[11px] font-mono font-semibold text-emerald-300 inline-flex items-center gap-1.5">
                <Lock className="h-3.5 w-3.5" />
                <span>{deviceInfo.isMobile ? 'Mobile Direct Intent' : 'Desktop Dynamic QR'}</span>
              </span>
            }
          >
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <div className="min-w-0">
                  <label className="block text-[11px] font-mono font-bold uppercase text-slate-400 mb-1">
                    Recipient UPI ID (pa)
                  </label>
                  <input
                    type="text"
                    value={quickPa}
                    onChange={(e) => {
                      setQuickPa(e.target.value);
                      resetHandoffOnInputChange();
                    }}
                    placeholder="merchant@okhdfcbank"
                    className="w-full min-w-0 min-h-[44px] rounded-xl border border-slate-700 bg-[#050a17] px-3 py-2 text-base sm:text-sm font-mono text-white placeholder-slate-500 focus:border-cyan-500 focus:outline-none"
                  />
                </div>
                <div className="min-w-0">
                  <label className="block text-[11px] font-mono font-bold uppercase text-slate-400 mb-1">
                    Payee Name (pn)
                  </label>
                  <input
                    type="text"
                    value={quickPn}
                    onChange={(e) => {
                      setQuickPn(e.target.value);
                      resetHandoffOnInputChange();
                    }}
                    placeholder="Payee Name"
                    className="w-full min-w-0 min-h-[44px] rounded-xl border border-slate-700 bg-[#050a17] px-3 py-2 text-base sm:text-sm text-white placeholder-slate-500 focus:border-cyan-500 focus:outline-none"
                  />
                </div>
                <div className="min-w-0">
                  <label className="block text-[11px] font-mono font-bold uppercase text-slate-400 mb-1">
                    Amount INR (am)
                  </label>
                  <input
                    type="number"
                    min="1"
                    step="0.01"
                    value={quickAm}
                    onChange={(e) => {
                      setQuickAm(e.target.value);
                      resetHandoffOnInputChange();
                    }}
                    placeholder="450"
                    className="w-full min-w-0 min-h-[44px] rounded-xl border border-slate-700 bg-[#050a17] px-3 py-2 text-base sm:text-sm font-mono text-white placeholder-slate-500 focus:border-cyan-500 focus:outline-none"
                  />
                </div>
                <div className="min-w-0">
                  <label className="block text-[11px] font-mono font-bold uppercase text-slate-400 mb-1">
                    Note (tn)
                  </label>
                  <input
                    type="text"
                    value={quickTn}
                    onChange={(e) => {
                      setQuickTn(e.target.value);
                      resetHandoffOnInputChange();
                    }}
                    placeholder="Optional note"
                    className="w-full min-w-0 min-h-[44px] rounded-xl border border-slate-700 bg-[#050a17] px-3 py-2 text-base sm:text-sm text-white placeholder-slate-500 focus:border-cyan-500 focus:outline-none"
                  />
                </div>
              </div>

              {/* Visual Progress Indicator for useUpiIntent Format Validation & Risk Scoring */}
              <div className="rounded-xl border border-slate-800 bg-[#050a17] p-3.5 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-2 font-mono font-bold">
                    {validation.isValidating ? (
                      <Loader2 className="h-4 w-4 text-cyan-400 animate-spin shrink-0" />
                    ) : validation.ready ? (
                      <ShieldCheck
                        className={`h-4 w-4 shrink-0 ${
                          validation.verdict === 'Suspicious'
                            ? 'text-amber-400'
                            : 'text-emerald-400'
                        }`}
                      />
                    ) : validation.blocked ? (
                      <Ban className="h-4 w-4 text-rose-400 shrink-0" />
                    ) : (
                      <AlertTriangle className="h-4 w-4 text-amber-400 shrink-0" />
                    )}
                    <span
                      className={
                        validation.isValidating
                          ? 'text-cyan-300'
                          : validation.ready
                            ? validation.verdict === 'Suspicious'
                              ? 'text-amber-200'
                              : 'text-emerald-300'
                            : validation.blocked
                              ? 'text-rose-300'
                              : 'text-amber-200'
                      }
                    >
                      {validation.stageLabel}
                    </span>
                  </div>
                  <span className="font-mono text-[11px] text-slate-400">
                    {validation.progress}%
                  </span>
                </div>

                <div
                  className="w-full h-2 rounded-full bg-slate-900 overflow-hidden border border-slate-800"
                  role="progressbar"
                  aria-valuenow={validation.progress}
                  aria-valuemin={0}
                  aria-valuemax={100}
                >
                  <div
                    className={`h-full transition-all duration-200 rounded-full ${
                      validation.blocked
                        ? 'bg-rose-500'
                        : validation.stage === 'invalid'
                          ? 'bg-amber-500'
                          : validation.ready && validation.verdict === 'Suspicious'
                            ? 'bg-amber-400'
                            : validation.ready
                              ? 'bg-emerald-400'
                              : 'bg-gradient-to-r from-cyan-400 to-indigo-500'
                    }`}
                    style={{ width: `${validation.progress}%` }}
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-[11px] font-mono">
                  <div
                    className={`rounded-lg border px-2.5 py-1.5 flex items-center gap-1.5 ${
                      validation.stage === 'checking_format'
                        ? 'border-cyan-500/60 bg-cyan-950/40 text-cyan-200'
                        : validation.stage === 'invalid'
                          ? 'border-amber-500/50 bg-amber-950/30 text-amber-200'
                          : validation.progress >= 75
                            ? 'border-emerald-500/40 bg-emerald-950/25 text-emerald-300'
                            : 'border-slate-800 bg-slate-900/60 text-slate-500'
                    }`}
                  >
                    <span>1. UPI ID Format</span>
                  </div>
                  <div
                    className={`rounded-lg border px-2.5 py-1.5 flex items-center gap-1.5 ${
                      validation.stage === 'scoring_risk'
                        ? 'border-cyan-500/60 bg-cyan-950/40 text-cyan-200'
                        : validation.stage === 'blocked'
                          ? 'border-rose-500/50 bg-rose-950/35 text-rose-200'
                          : validation.stage === 'ready'
                            ? 'border-emerald-500/40 bg-emerald-950/25 text-emerald-300'
                            : 'border-slate-800 bg-slate-900/60 text-slate-500'
                    }`}
                  >
                    <span>2. Risk Scoring</span>
                  </div>
                  <div
                    className={`rounded-lg border px-2.5 py-1.5 flex items-center gap-1.5 ${
                      validation.stage === 'ready'
                        ? 'border-emerald-500/40 bg-emerald-950/25 text-emerald-300'
                        : validation.stage === 'blocked'
                          ? 'border-rose-500/50 bg-rose-950/35 text-rose-200'
                          : 'border-slate-800 bg-slate-900/60 text-slate-500'
                    }`}
                  >
                    <span>
                      {validation.stage === 'blocked'
                        ? '3. Blocked'
                        : validation.stage === 'ready'
                          ? '3. Ready to Pay'
                          : '3. Gate Pending'}
                    </span>
                  </div>
                </div>
              </div>

              {!validation.isValidating && (!validation.ready || intentStatus === 'blocked') && (
                <div
                  className={`rounded-xl border p-3.5 text-xs sm:text-sm flex items-start gap-2.5 ${
                    validation.blocked || intentStatus === 'blocked'
                      ? 'border-rose-500/60 bg-rose-950/35 text-rose-200'
                      : 'border-amber-500/40 bg-amber-950/25 text-amber-200'
                  }`}
                >
                  {validation.blocked || intentStatus === 'blocked' ? (
                    <Ban className="h-5 w-5 text-rose-400 shrink-0 mt-0.5" />
                  ) : (
                    <AlertTriangle className="h-5 w-5 text-amber-400 shrink-0 mt-0.5" />
                  )}
                  <span>
                    {validation.error || intentError || 'Enter a valid recipient UPI ID and amount.'}
                  </span>
                </div>
              )}

              {validation.ready && validation.verdict === 'Suspicious' && (
                <button
                  type="button"
                  onClick={() => setQuickSuspiciousAck((v) => !v)}
                  className="w-full text-left rounded-xl border border-amber-500/50 bg-amber-950/25 p-3 text-xs text-amber-100 flex items-start gap-2.5 cursor-pointer"
                >
                  {quickSuspiciousAck ? (
                    <CheckSquare className="h-4 w-4 text-amber-400 shrink-0 mt-0.5" />
                  ) : (
                    <Square className="h-4 w-4 text-amber-400 shrink-0 mt-0.5" />
                  )}
                  <span>
                    <strong>Suspicious Risk Score ({validation.riskScore}/100):</strong> Check to confirm you have verified this recipient and are intentionally sending money before enabling Proceed to Pay.
                  </span>
                </button>
              )}

              {/* Primary Proceed to Pay CTA (disabled until validation finishes cleanly) */}
              <div className="rounded-xl border border-cyan-500/40 bg-[#050a17] p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-mono font-bold text-cyan-300 uppercase">
                    {isMobile
                      ? 'Mobile Browser · Direct UPI Intent Ready'
                      : 'Desktop Browser · Dynamic UPI QR Ready'}
                  </span>
                  {validation.ready && validation.effectiveVpa && validation.formattedAmount && (
                    <span className="font-mono text-slate-300">
                      {validation.effectiveVpa} · ₹{validation.formattedAmount}
                    </span>
                  )}
                </div>

                <button
                  type="button"
                  disabled={!canProceedQuickPay}
                  onClick={handleProceedToPay}
                  className="w-full min-h-[48px] rounded-xl bg-gradient-to-r from-cyan-500 via-sky-500 to-indigo-500 px-4 sm:px-5 py-3 text-sm font-black tracking-wide text-slate-950 shadow-[0_0_24px_rgba(6,182,212,0.35)] hover:brightness-110 transition-all flex items-center justify-center text-center leading-snug gap-2 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
                >
                  {validation.isValidating || desktopHandoffLoading ? (
                    <>
                      <Loader2 className="h-5 w-5 animate-spin shrink-0" />
                      <span>
                        {desktopHandoffLoading
                          ? 'Generating One-Time Phone Link...'
                          : 'Validating UPI ID & Risk Score...'}
                      </span>
                    </>
                  ) : (
                    <>
                      {isMobile ? (
                        <ArrowUpRight className="h-5 w-5 shrink-0" />
                      ) : (
                        <QrCode className="h-5 w-5 shrink-0" />
                      )}
                      <span>
                        {isMobile
                          ? 'Proceed to Pay'
                          : 'Proceed to Pay · Generate UPI QR'}
                      </span>
                    </>
                  )}
                </button>

                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-slate-400">
                  <span>UPI PIN is entered ONLY inside your official UPI app.</span>
                  {validation.uri && (
                    <button
                      type="button"
                      onClick={() => handleCopyText(validation.uri!, 'uri')}
                      className="text-cyan-300 hover:text-white inline-flex items-center gap-1 cursor-pointer"
                    >
                      {copiedField === 'uri' ? (
                        <Check className="h-3.5 w-3.5 text-emerald-400" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" />
                      )}
                      <span>{copiedField === 'uri' ? 'URI Copied' : 'Copy UPI URI'}</span>
                    </button>
                  )}
                </div>

                {mobileLaunchNotice && (
                  <div className="rounded-lg border border-cyan-500/40 bg-cyan-950/25 p-2.5 text-xs text-cyan-200">
                    {mobileLaunchNotice}
                  </div>
                )}

                {desktopHandoffError && (
                  <div className="rounded-lg border border-rose-500/40 bg-rose-950/30 p-3 text-xs text-rose-200">
                    {desktopHandoffError}
                  </div>
                )}
              </div>

              {/* Desktop Dynamic UPI Payment QR Panel (generated on Proceed to Pay click) */}
              {isDesktop && intentStatus === 'qr_ready' && qrIntentPayload && (
                <UpiQrCodePanel
                  deepLink={qrIntentPayload.uri}
                  upiId={qrIntentPayload.pa}
                  amount={qrIntentPayload.am}
                  recipientName={qrIntentPayload.pn}
                  transactionNote={qrIntentPayload.tn}
                  transactionRef={qrIntentPayload.tr}
                  generatedAt={quickQrGeneratedAt}
                  isStale={quickQrStale}
                  onRefreshQr={() => void generateDesktopQuickQr()}
                  onCheckPaymentStatus={() => void handleCheckQuickQrStatus()}
                  checkingStatus={quickCheckingStatus}
                  statusCheckResult={quickStatusResult}
                  onCopyUri={() => void handleCopyText(qrIntentPayload.uri, 'uri')}
                  copiedUri={copiedField === 'uri'}
                />
              )}

              {/* Optional Collapsible One-Time Mobile Link on Desktop */}
              {isDesktop && validation.ready && (
                <div className="pt-1 space-y-3">
                  <button
                    type="button"
                    onClick={() => {
                      const next = !showQuickHandoffPanel;
                      setShowQuickHandoffPanel(next);
                      if (next && !desktopHandoffSession && !desktopHandoffLoading) {
                        void handleCreateDesktopHandoff();
                      }
                    }}
                    className="text-[11px] font-mono font-bold text-cyan-300 hover:text-white inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Link2 className="h-3.5 w-3.5" />
                    <span>
                      {showQuickHandoffPanel
                        ? 'Hide One-Time Phone Link'
                        : 'Prefer a one-time phone link instead? Open Payment Link Options'}
                    </span>
                    {showQuickHandoffPanel ? (
                      <ChevronUp className="h-3.5 w-3.5" />
                    ) : (
                      <ChevronDown className="h-3.5 w-3.5" />
                    )}
                  </button>

                  {showQuickHandoffPanel && desktopHandoffSession && (
                    <div className="rounded-xl border border-cyan-500/45 bg-[#040814] p-4 space-y-3 text-xs">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <Link2 className="h-4 w-4 text-cyan-400 shrink-0" />
                          <span className="font-mono font-bold text-white uppercase">
                            Open Payment on Your Phone ({desktopHandoffSession.handoffId})
                          </span>
                        </div>
                        <span
                          className={`rounded-md px-2.5 py-0.5 text-[10px] font-mono font-bold border inline-flex items-center gap-1 ${
                            desktopHandoffSession.status === 'failed' ||
                            desktopHandoffSession.status === 'cancelled'
                              ? 'border-rose-500/50 bg-rose-950/50 text-rose-300'
                              : 'border-amber-500/45 bg-amber-950/45 text-amber-200'
                          }`}
                        >
                          <Clock className="h-3 w-3" />
                          <span>
                            {desktopHandoffSession.status === 'failed'
                              ? 'FAILED'
                              : desktopHandoffSession.status === 'cancelled'
                                ? 'CANCELLED'
                                : desktopHandoffSession.status === 'completed_unverified'
                                  ? 'PENDING VERIFICATION'
                                  : desktopHandoffSession.status === 'app_launched'
                                    ? 'PENDING · UPI APP OPENED ON PHONE'
                                    : desktopHandoffSession.status === 'mobile_opened'
                                      ? 'PENDING · OPENED ON PHONE'
                                      : 'PENDING · SINGLE-USE (10 MIN)'}
                          </span>
                        </span>
                      </div>

                      <div className="rounded-lg border border-slate-800 bg-[#02050d] px-3 py-2 font-mono text-[11px] text-cyan-200 break-all select-all">
                        {desktopHandoffSession.handoffUrl}
                      </div>

                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() => handleCopyText(desktopHandoffSession.handoffUrl, 'handoff')}
                          className="min-h-[40px] sm:min-h-0 rounded-lg border border-cyan-500/50 bg-cyan-950/50 px-3 py-2 text-xs font-mono font-bold text-cyan-200 hover:border-cyan-400 hover:text-white cursor-pointer inline-flex items-center gap-1.5"
                        >
                          {copiedField === 'handoff' ? (
                            <Check className="h-3.5 w-3.5 text-emerald-400" />
                          ) : (
                            <Copy className="h-3.5 w-3.5 text-cyan-400" />
                          )}
                          <span>{copiedField === 'handoff' ? 'Link Copied' : 'Copy One-Time Link'}</span>
                        </button>

                        <button
                          type="button"
                          onClick={handleShareDesktopHandoff}
                          className="min-h-[40px] sm:min-h-0 rounded-lg border border-indigo-500/50 bg-indigo-950/45 px-3 py-2 text-xs font-mono font-bold text-indigo-200 hover:border-indigo-400 hover:text-white cursor-pointer inline-flex items-center gap-1.5"
                        >
                          <Share2 className="h-3.5 w-3.5" />
                          <span>Share to Phone</span>
                        </button>

                        <a
                          href={`https://wa.me/?text=${encodeURIComponent(
                            `FinShield UPI Payment (${desktopHandoffSession.effectiveVpa} · ₹${desktopHandoffSession.amount.toLocaleString('en-IN')}): ${desktopHandoffSession.handoffUrl}`
                          )}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="min-h-[40px] sm:min-h-0 rounded-lg border border-emerald-500/45 bg-emerald-950/40 px-3 py-2 text-xs font-mono font-bold text-emerald-200 hover:border-emerald-400 hover:text-white inline-flex items-center gap-1.5"
                        >
                          <MessageSquare className="h-3.5 w-3.5" />
                          <span>WhatsApp to Phone</span>
                        </a>

                        <a
                          href={`mailto:?subject=${encodeURIComponent(
                            `FinShield Payment Handoff — ₹${desktopHandoffSession.amount.toLocaleString('en-IN')}`
                          )}&body=${encodeURIComponent(
                            `Open this single-use link on your Android phone to complete your UPI payment to ${desktopHandoffSession.effectiveVpa} (₹${desktopHandoffSession.amount.toLocaleString('en-IN')}):\n\n${desktopHandoffSession.handoffUrl}`
                          )}`}
                          className="min-h-[40px] sm:min-h-0 rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-mono font-bold text-slate-200 hover:border-cyan-400 hover:text-white inline-flex items-center gap-1.5"
                        >
                          <Mail className="h-3.5 w-3.5 text-cyan-400" />
                          <span>Email to Phone</span>
                        </a>

                        <button
                          type="button"
                          onClick={handleCreateDesktopHandoff}
                          className="min-h-[40px] sm:min-h-0 rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-mono font-bold text-slate-300 hover:border-cyan-400 hover:text-white cursor-pointer inline-flex items-center gap-1.5"
                        >
                          <RefreshCw className="h-3.5 w-3.5 text-cyan-400" />
                          <span>New One-Time Link</span>
                        </button>
                      </div>

                      {desktopShareNotice && (
                        <div className="rounded-lg border border-cyan-500/35 bg-cyan-950/25 px-3 py-2 text-[11px] text-cyan-200">
                          {desktopShareNotice}
                        </div>
                      )}

                      <p className="text-[11px] text-slate-300 leading-relaxed">
                        {desktopHandoffSession.statusMessage ||
                          'Pending — Waiting for you to open the one-time link on your Android phone.'}
                        {desktopHandoffSession.utrRef ? ` (UTR: ${desktopHandoffSession.utrRef})` : ''}
                      </p>
                    </div>
                  )}
                </div>
              )}
            </div>
          </HolographicPanel>
        </div>
      ) : (
        <div className="space-y-8">
      {/* The Fundamental Golden Law of UPI */}
      <div className="rounded-2xl border border-cyan-500/40 bg-gradient-to-r from-cyan-950/40 via-[#0a1836] to-purple-950/40 p-4 sm:p-6 shadow-xl">
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div className="flex items-start sm:items-center gap-3.5 sm:gap-4 min-w-0">
            <div className="flex h-11 w-11 sm:h-12 sm:w-12 shrink-0 items-center justify-center rounded-2xl bg-cyan-500/20 text-cyan-400 border border-cyan-500/40 shadow-inner">
              <QrCode className="h-6 w-6 sm:h-7 sm:w-7" />
            </div>
            <div className="min-w-0">
              <div className="text-xs sm:text-sm font-mono uppercase tracking-widest text-cyan-400 font-bold">
                The Non-Negotiable Rule of UPI
              </div>
              <h3 className="text-base sm:text-xl font-black text-white mt-0.5 tracking-tight">
                You NEVER enter a UPI PIN to receive money.
              </h3>
              <p className="text-xs sm:text-sm text-slate-300 mt-1">
                Entering your UPI PIN authorises a debit from your account. No bank or marketplace buyer requires your PIN to credit funds.
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Preset Scenarios with Cards */}
      <div>
        <label className="block text-xs sm:text-sm font-bold uppercase tracking-wider text-slate-300 mb-3">
          Explore Common Digital Payment Scams:
        </label>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {UPI_DEMO_SCENARIOS.map((scen) => (
            <button
              key={scen.id}
              onClick={() => handleSelectScenario(scen.id)}
              className={`min-h-[44px] rounded-xl border p-4 text-left transition-all cursor-pointer [overflow-wrap:anywhere] ${
                selectedScenarioId === scen.id
                  ? 'border-cyan-400 bg-cyan-950/50 text-white shadow-lg shadow-cyan-500/20'
                  : 'border-slate-800 bg-[#0c1427]/80 text-slate-300 hover:border-slate-700 hover:text-white'
              }`}
            >
              <div className="text-xs font-mono font-bold text-cyan-400 uppercase tracking-wider">
                {scen.category}
              </div>
              <div className="font-bold text-sm sm:text-base text-white mt-1 leading-snug">
                {scen.title}
              </div>
            </button>
          ))}
        </div>
      </div>

      {/* Main Workspace Split: Scenario Evaluation on Left, Checklist on Right */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left 2 Cols: Ingestion & Safety Check */}
        <HolographicPanel
          title="Payment Scenario Assessment"
          subtitle="Input the message or instructions received from the payer/payee"
          icon={<Smartphone className="h-5 w-5 text-cyan-400" />}
          glow="cyan"
          className="lg:col-span-2 min-w-0"
          headerAction={
            safetyCheck && (
              <ThreeDButton
                variant={savedSuccess ? 'success' : 'secondary'}
                size="sm"
                icon={<BookmarkPlus className="h-4 w-4" />}
                onClick={handleSaveIncident}
                disabled={savedSuccess}
              >
                {savedSuccess ? 'Logged ✓' : 'File Incident'}
              </ThreeDButton>
            )
          }
        >
          <div className="space-y-6">
            <div className="space-y-2">
              <textarea
                rows={3}
                value={scenarioInput}
                onChange={(e) => {
                  setScenarioInput(e.target.value);
                  setSelectedScenarioId('');
                  setSafetyCheck(null);
                  setSavedSuccess(false);
                }}
                placeholder="Describe what the buyer/seller asked you to do in your UPI app..."
                className="w-full rounded-xl border border-slate-700 bg-[#050a17] p-3.5 sm:p-4 text-base text-slate-100 placeholder-slate-500 focus:border-cyan-500 focus:outline-none font-sans leading-relaxed shadow-inner"
              />

              <div className="flex justify-end">
                <ThreeDButton
                  variant="primary"
                  size="md"
                  onClick={handleAnalyzeCustom}
                  className="w-full sm:w-auto"
                >
                  Verify Payment Safety
                </ThreeDButton>
              </div>
            </div>

            {/* Assessment Result with 3D Risk Gauge */}
            {safetyCheck && (
              <div className="rounded-2xl border border-slate-800 bg-[#060c1d] p-4 sm:p-6 space-y-6">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-6 items-center">
                  <div className="flex justify-center sm:justify-start min-w-0">
                    <RiskGauge3D
                      score={safetyCheck.riskScore}
                      level={safetyCheck.riskCategory}
                      size={180}
                      label="Transaction Threat"
                    />
                  </div>

                  <div className="sm:col-span-2 min-w-0 space-y-2 text-left">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2 min-w-0">
                        <span className="text-xs font-mono font-bold text-slate-400 uppercase">
                          Matched Vector:
                        </span>
                        <span className="text-sm font-bold text-rose-400 [overflow-wrap:anywhere]">
                          {safetyCheck.signalsFound[0]?.title || 'Custom Scenario'}
                        </span>
                      </div>
                      <RiskBadge level={safetyCheck.riskCategory} score={safetyCheck.riskScore} />
                    </div>

                    <h4 className="text-base sm:text-xl font-bold text-white tracking-tight [overflow-wrap:anywhere]">
                      {safetyCheck.guidance}
                    </h4>

                    <div className="text-xs sm:text-sm text-slate-300 leading-relaxed bg-slate-900/80 p-3 rounded-xl border border-slate-800">
                      <strong>Immediate Directive:</strong>{' '}
                      {safetyCheck.isCollectRequestScam
                        ? '🚨 STOP! Do NOT enter your UPI PIN. This will instantly debit your bank balance.'
                        : 'Review payee handle before authorizing any debit.'}
                    </div>
                  </div>
                </div>

                {/* Signals / Red Flags List */}
                <div className="space-y-3 pt-3 border-t border-slate-800">
                  <h5 className="text-xs sm:text-sm font-bold uppercase tracking-wider text-slate-400 flex items-center gap-2">
                    <AlertTriangle className="h-4 w-4 text-amber-400" />
                    <span>Identified Risk Signals ({safetyCheck.signalsFound.length})</span>
                  </h5>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {safetyCheck.signalsFound.map((sig, idx) => (
                      <div
                        key={idx}
                        className="rounded-xl border border-rose-500/30 bg-rose-950/20 p-3 text-xs sm:text-sm text-rose-300 flex items-start gap-2.5"
                      >
                        <span className="h-2 w-2 rounded-full bg-rose-400 shrink-0 mt-1.5" />
                        <div className="min-w-0 [overflow-wrap:anywhere]">
                          <div className="font-bold text-white">{sig.title}</div>
                          <div className="text-xs text-slate-300 mt-0.5">{sig.detail}</div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                {safetyCheck.ruleViolations.length > 0 && (
                  <div className="space-y-2.5 pt-3 border-t border-slate-800">
                    <h5 className="text-xs sm:text-sm font-bold uppercase tracking-wider text-rose-300 flex items-center gap-2">
                      <Shield className="h-4 w-4 text-rose-400" />
                      <span>Violated UPI Security Rules ({safetyCheck.ruleViolations.length})</span>
                    </h5>
                    <ul className="space-y-2">
                      {safetyCheck.ruleViolations.map((violation, idx) => (
                        <li
                          key={idx}
                          className="rounded-xl border border-rose-500/35 bg-rose-950/25 px-3.5 py-2.5 text-xs sm:text-sm text-rose-200"
                        >
                          {violation}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {safetyCheck.verificationSteps.length > 0 && (
                  <div className="space-y-2.5 pt-3 border-t border-slate-800">
                    <h5 className="text-xs sm:text-sm font-bold uppercase tracking-wider text-emerald-300 flex items-center gap-2">
                      <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                      <span>Mandatory Safety &amp; Verification Steps</span>
                    </h5>
                    <ul className="space-y-2">
                      {safetyCheck.verificationSteps.map((step, idx) => (
                        <li
                          key={idx}
                          className="flex items-start gap-2.5 rounded-xl border border-slate-800 bg-slate-900/70 px-3.5 py-2.5 text-xs sm:text-sm text-slate-200"
                        >
                          <span className="font-mono text-xs font-bold text-cyan-400 mt-0.5">{idx + 1}.</span>
                          <span>{step}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            )}
          </div>
        </HolographicPanel>

        {/* Right 1 Col: "Before You Pay" Interactive Verification Checklist */}
        <HolographicPanel
          title="Before You Pay Checklist"
          subtitle="Mandatory verification points"
          icon={<ShieldCheck className="h-5 w-5 text-emerald-400" />}
          glow="emerald"
        >
          <div className="space-y-4">
            <div className="text-xs sm:text-sm text-slate-300 leading-relaxed">
              Verify these critical checkpoints before confirming any digital payment or scan:
            </div>

            <div className="space-y-2.5">
              {BEFORE_YOU_PAY_CHECKLIST.map((item) => {
                const isChecked = !!checkedRules[item.id];
                return (
                  <div
                    key={item.id}
                    onClick={() => toggleChecklist(item.id)}
                    className={`rounded-xl border p-3.5 transition-all cursor-pointer flex items-start gap-3 ${
                      isChecked
                        ? 'border-emerald-500/50 bg-emerald-950/30 text-emerald-200'
                        : 'border-slate-800 bg-slate-900/60 text-slate-300 hover:border-slate-700'
                    }`}
                  >
                    <div className="mt-0.5 shrink-0 text-cyan-400">
                      {isChecked ? (
                        <CheckSquare className="h-5 w-5 text-emerald-400" />
                      ) : (
                        <Square className="h-5 w-5 text-slate-500" />
                      )}
                    </div>
                    <div className="min-w-0 [overflow-wrap:anywhere]">
                      <div className="text-sm font-bold text-white">{item.rule}</div>
                      <div className="text-xs text-slate-400 mt-0.5 leading-relaxed">
                        {item.explanation}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="pt-2">
              <div className="rounded-xl bg-cyan-950/40 border border-cyan-500/30 p-3.5 flex items-center gap-3 text-xs sm:text-sm text-cyan-300">
                <PhoneCall className="h-5 w-5 text-cyan-400 shrink-0" />
                <span>
                  Victim of a fraudulent UPI debit? Dial <strong>1930</strong> immediately to request a golden-hour bank account freeze.
                </span>
              </div>
            </div>
          </div>
        </HolographicPanel>
      </div>
        </div>
      )}
    </div>
  );
};
