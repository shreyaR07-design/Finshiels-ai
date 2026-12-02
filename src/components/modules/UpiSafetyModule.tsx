import React, { useEffect, useMemo, useRef, useState } from 'react';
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
  getBeforeYouPayChecklist,
  getUpiDemoScenarios,
} from '../../services/upiEngine';
import { useUpiIntent } from '../../hooks/useUpiIntent';
import {
  createMobileHandoffSession,
  createOrUpdatePaymentRecord,
  fetchPaymentRecordById,
  getMobileHandoffSession,
} from '../../services/api';
import { generateDirectUpiTransactionRef } from '../../services/securePayEngine';
import { useLanguage } from '../../i18n/LanguageContext';
import { getLanguageMeta } from '../../i18n/types';
import { formatTimeOnlyIST } from '../../utils/dateTime';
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

type QuickStatusCode = 'verified_success' | 'failed' | 'cancelled' | 'pending_unverified';

interface QuickStatusCheckState {
  statusCode: QuickStatusCode;
  message?: string;
  messageType: 'server' | 'marked_status' | 'pending_default' | 'verified_default' | 'error_default';
  recordId?: string;
  checkedAtMs: number;
  verified: boolean;
}

interface UpiQrCodePanelProps {
  deepLink: string;
  upiId: string;
  amount: string;
  recipientName?: string;
  transactionNote?: string;
  transactionRef?: string;
  generatedAtMs?: number | null;
  isStale?: boolean;
  onRefreshQr?: () => void;
  onCheckPaymentStatus?: () => void;
  checkingStatus?: boolean;
  statusCheckResult?: QuickStatusCheckState | null;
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
  generatedAtMs,
  isStale = false,
  onRefreshQr,
  onCheckPaymentStatus,
  checkingStatus = false,
  statusCheckResult,
  onCopyUri,
  copiedUri = false,
}) => {
  const { language } = useLanguage();
  const L = (en: string, kn: string, hi: string) =>
    language === 'kn' ? kn : language === 'hi' ? hi : en;
  const dateLocale = getLanguageMeta(language).dateLocale;

  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [qrError, setQrError] = useState<boolean>(false);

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
          setQrError(false);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setQrDataUrl(null);
          setQrError(true);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [deepLink]);

  const localizeStatusCode = (code?: QuickStatusCode) => {
    if (code === 'verified_success') {
      return L(
        'Successful (Gateway Verified)',
        'ಯಶಸ್ವಿ (ಗೇಟ್‌ವೇ ಪರಿಶೀಲಿತ)',
        'सफल (गेटवे सत्यापित)'
      );
    }
    if (code === 'failed') {
      return L('Failed', 'ವಿಫಲವಾಗಿದೆ', 'विफल');
    }
    if (code === 'cancelled') {
      return L('Cancelled', 'ರದ್ದುಗೊಂಡಿದೆ', 'रद्द');
    }
    return L('Pending / Unverified', 'ಬಾಕಿ ಇದೆ / ಪರಿಶೀಲಿಸಿಲ್ಲ', 'लंबित / असत्यापित');
  };

  const resolvedStatusLabel = localizeStatusCode(statusCheckResult?.statusCode);
  const resolvedStatusMessage = statusCheckResult
    ? statusCheckResult.message
      ? statusCheckResult.message
      : statusCheckResult.messageType === 'verified_default'
        ? L(
            'Payment confirmed by backend payment gateway verification.',
            'ಬ್ಯಾಕ್‌ಎಂಡ್ ಪಾವತಿ ಗೇಟ್‌ವೇ ಪರಿಶೀಲನೆಯಿಂದ ಪಾವತಿ ದೃಢೀಕರಿಸಲ್ಪಟ್ಟಿದೆ.',
            'बैकएंड पेमेंट गेटवे सत्यापन द्वारा भुगतान की पुष्टि की गई है।'
          )
        : statusCheckResult.messageType === 'marked_status'
          ? L(
              `Payment record ${statusCheckResult.recordId || ''} is marked ${resolvedStatusLabel}.`,
              `ಪಾವತಿ ದಾಖಲೆ ${statusCheckResult.recordId || ''} ಅನ್ನು ${resolvedStatusLabel} ಎಂದು ಗುರುತಿಸಲಾಗಿದೆ.`,
              `भुगतान रिकॉर्ड ${statusCheckResult.recordId || ''} को ${resolvedStatusLabel} के रूप में चिह्नित किया गया है।`
            )
          : statusCheckResult.messageType === 'error_default'
            ? L(
                'Unable to verify payment status with backend right now. Status remains Pending / Unverified.',
                'ಈಗ ಬ್ಯಾಕ್‌ಎಂಡ್‌ನೊಂದಿಗೆ ಪಾವತಿ ಸ್ಥಿತಿಯನ್ನು ಪರಿಶೀಲಿಸಲು ಸಾಧ್ಯವಾಗುತ್ತಿಲ್ಲ. ಸ್ಥಿತಿ ಬಾಕಿ ಇದೆ / ಪರಿಶೀಲಿಸಿಲ್ಲ ಎಂದು ಉಳಿದಿದೆ.',
                'अभी बैकएंड से भुगतान स्थिति सत्यापित नहीं हो सकी। स्थिति लंबित / असत्यापित बनी हुई है।'
              )
            : L(
                'No confirmed payment notification received from a supported payment gateway yet. Scanning this UPI QR in Google Pay, PhonePe, or Paytm never marks a payment Successful automatically.',
                'ಬೆಂಬಲಿತ ಪಾವತಿ ಗೇಟ್‌ವೇಯಿಂದ ಇನ್ನೂ ಯಾವುದೇ ದೃಢೀಕೃತ ಪಾವತಿ ಅಧಿಸೂಚನೆ ಬಂದಿಲ್ಲ. Google Pay, PhonePe ಅಥವಾ Paytm ನಲ್ಲಿ ಈ UPI QR ಸ್ಕ್ಯಾನ್ ಮಾಡುವುದರಿಂದ ಪಾವತಿ ಸ್ವಯಂಚಾಲಿತವಾಗಿ ಯಶಸ್ವಿ ಎಂದು ಗುರುತಿಸಲ್ಪಡುವುದಿಲ್ಲ.',
                'समर्थित पेमेंट गेटवे से अभी तक कोई पुष्ट भुगतान सूचना प्राप्त नहीं हुई है। Google Pay, PhonePe या Paytm में इस UPI QR को स्कैन करने से भुगतान अपने-आप सफल चिह्नित नहीं होता है।'
              )
    : '';

  return (
    <div className="rounded-xl border border-cyan-500/45 bg-[#050a17] p-4 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-3">
        <div className="flex items-center gap-2 text-cyan-300 font-mono text-xs font-bold uppercase">
          <QrCode className="h-4 w-4 shrink-0" />
          <span>{L('Dynamic UPI Payment QR Code', 'ಡೈನಾಮಿಕ್ UPI ಪಾವತಿ QR ಕೋಡ್', 'डायनामिक UPI भुगतान QR कोड')}</span>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {isStale && (
            <span className="rounded-md border border-rose-500/50 bg-rose-950/50 px-2 py-0.5 text-[10px] font-mono font-bold text-rose-200">
              {L(
                'Details Changed · Refresh QR Required',
                'ವಿವರಗಳು ಬದಲಾಗಿವೆ · QR ರಿಫ್ರೆಶ್ ಅಗತ್ಯವಿದೆ',
                'विवरण बदल गए · QR रीफ्रेश आवश्यक'
              )}
            </span>
          )}
          <span
            className={`rounded-md px-2.5 py-0.5 text-[10px] font-mono font-bold border ${
              statusCheckResult?.verified
                ? 'border-emerald-500/50 bg-emerald-950/50 text-emerald-200'
                : statusCheckResult?.statusCode === 'failed' ||
                    statusCheckResult?.statusCode === 'cancelled'
                  ? 'border-rose-500/50 bg-rose-950/50 text-rose-200'
                  : 'border-amber-500/50 bg-amber-950/50 text-amber-200'
            }`}
          >
            {L('Status:', 'ಸ್ಥಿತಿ:', 'स्थिति:')} {resolvedStatusLabel}
          </span>
        </div>
      </div>

      <div className="flex flex-col sm:flex-row items-center sm:items-start gap-5">
        <div className="shrink-0 flex flex-col items-center gap-2 max-w-full sm:w-52">
          <div className="relative rounded-2xl bg-white p-2.5 shadow-md max-w-full">
            {qrDataUrl ? (
              <img
                src={qrDataUrl}
                alt={L(
                  `UPI QR code for ${upiId}`,
                  `${upiId} ಗಾಗಿ UPI QR ಕೋಡ್`,
                  `${upiId} के लिए UPI QR कोड`
                )}
                className={`h-40 w-40 sm:h-44 sm:w-44 max-w-full block transition-opacity ${
                  isStale ? 'opacity-20 blur-[2px]' : 'opacity-100'
                }`}
              />
            ) : (
              <div className="h-40 w-40 sm:h-44 sm:w-44 max-w-full rounded-xl border border-slate-800 bg-slate-900 flex items-center justify-center p-3 text-center text-xs text-rose-300">
                {qrError
                  ? L(
                      'Unable to encode UPI payment QR image in this browser.',
                      'ಈ ಬ್ರೌಸರ್‌ನಲ್ಲಿ UPI ಪಾವತಿ QR ಚಿತ್ರವನ್ನು ರಚಿಸಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ.',
                      'इस ब्राउज़र में UPI भुगतान QR छवि बनाना संभव नहीं हुआ।'
                    )
                  : L('Generating UPI QR...', 'UPI QR ರಚಿಸಲಾಗುತ್ತಿದೆ...', 'UPI QR बन रहा है...')}
              </div>
            )}
            {isStale && (
              <div className="absolute inset-0 flex flex-col items-center justify-center p-3 text-center bg-slate-950/70 rounded-2xl">
                <AlertTriangle className="h-6 w-6 text-amber-400 mb-1" />
                <span className="text-[11px] font-bold text-white leading-snug">
                  {L('Payment details updated', 'ಪಾವತಿ ವಿವರಗಳನ್ನು ನವೀಕರಿಸಲಾಗಿದೆ', 'भुगतान विवरण अपडेट किए गए')}
                </span>
                <span className="text-[10px] text-amber-200 mt-0.5">
                  {L('Click Refresh / Regenerate QR', 'ರಿಫ್ರೆಶ್ / QR ಮರುರಚಿಸಿ ಕ್ಲಿಕ್ ಮಾಡಿ', 'रीफ़्रेश / QR पुनः बनाएं पर क्लिक करें')}
                </span>
              </div>
            )}
          </div>
          <p className="text-xs font-semibold text-cyan-200 text-center leading-snug">
            {L(
              'Scan using Google Pay, PhonePe or another supported UPI app.',
              'Google Pay, PhonePe ಅಥವಾ ಇತರ ಬೆಂಬಲಿತ UPI ಆ್ಯಪ್ ಬಳಸಿ ಸ್ಕ್ಯಾನ್ ಮಾಡಿ.',
              'Google Pay, PhonePe या किसी अन्य समर्थित UPI ऐप से स्कैन करें।'
            )}
          </p>
          {generatedAtMs && !isStale && (
            <span className="text-[10px] font-mono text-slate-400 text-center">
              {L('Generated at', 'ರಚಿಸಿದ ಸಮಯ', 'बनाने का समय')}{' '}
              {formatTimeOnlyIST(generatedAtMs, dateLocale)}
            </span>
          )}
        </div>

        <div className="flex-1 w-full min-w-0 space-y-3 text-xs [overflow-wrap:anywhere]">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-xl border border-slate-800 bg-[#02050d] p-3">
            <div className="min-w-0">
              <span className="text-[10px] font-mono uppercase text-slate-400 block">
                {L('Recipient Name', 'ಸ್ವೀಕರಿಸುವವರ ಹೆಸರು', 'प्राप्तकर्ता का नाम')}
              </span>
              <span className="font-bold text-white text-sm break-words">
                {recipientName ||
                  L(
                    'Unverified Payee (Confirm in UPI App)',
                    'ಪರಿಶೀಲಿಸದ ಸ್ವೀಕರಿಸುವವರು (UPI ಆ್ಯಪ್‌ನಲ್ಲಿ ಖಚಿತಪಡಿಸಿ)',
                    'असत्यापित प्राप्तकर्ता (UPI ऐप में पुष्टि करें)'
                  )}
              </span>
            </div>
            <div className="min-w-0">
              <span className="text-[10px] font-mono uppercase text-slate-400 block">
                {L('Confirmed Amount (INR)', 'ದೃಢೀಕೃತ ಮೊತ್ತ (INR)', 'पुष्ट राशि (INR)')}
              </span>
              <span className="font-mono font-black text-cyan-300 text-base">
                ₹{Number(amount).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
              </span>
            </div>
            <div className="min-w-0">
              <span className="text-[10px] font-mono uppercase text-slate-400 block">
                {L('Payee UPI ID (pa)', 'ಸ್ವೀಕರಿಸುವವರ UPI ID (pa)', 'प्राप्तकर्ता UPI ID (pa)')}
              </span>
              <span className="font-mono font-bold text-cyan-200 break-all">{upiId}</span>
            </div>
            <div className="min-w-0">
              <span className="text-[10px] font-mono uppercase text-slate-400 block">
                {L('Reference (tr)', 'ಉಲ್ಲೇಖ (tr)', 'संदर्भ (tr)')}
                {transactionNote ? L(' & Note', ' ಮತ್ತು ಟಿಪ್ಪಣಿ', ' और नोट') : ''}
              </span>
              <span className="font-mono text-slate-300 break-all">
                {transactionRef || L('Dynamic UPI Ref', 'ಡೈನಾಮಿಕ್ UPI ಉಲ್ಲೇಖ', 'डायनामिक UPI संदर्भ')}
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
                <span>{L('Refresh / Regenerate QR', 'ರಿಫ್ರೆಶ್ / QR ಮರುರಚಿಸಿ', 'रीफ़्रेश / QR पुनः बनाएं')}</span>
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
                <span>
                  {checkingStatus
                    ? L('Checking Backend...', 'ಬ್ಯಾಕ್‌ಎಂಡ್ ಪರಿಶೀಲಿಸಲಾಗುತ್ತಿದೆ...', 'बैकएंड जांचा जा रहा है...')
                    : L('Check Payment Status', 'ಪಾವತಿ ಸ್ಥಿತಿ ಪರಿಶೀಲಿಸಿ', 'भुगतान स्थिति जांचें')}
                </span>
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
                <span>
                  {copiedUri
                    ? L('URI Copied', 'URI ನಕಲಿಸಲಾಗಿದೆ', 'URI कॉपी हो गया')
                    : L('Copy UPI URI', 'UPI URI ನಕಲಿಸಿ', 'UPI URI कॉपी करें')}
                </span>
              </button>
            )}
          </div>

          {statusCheckResult && (
            <div
              className={`rounded-xl border p-3 text-xs space-y-1 ${
                statusCheckResult.verified
                  ? 'border-emerald-500/50 bg-emerald-950/35 text-emerald-100'
                  : statusCheckResult.statusCode === 'failed' ||
                      statusCheckResult.statusCode === 'cancelled'
                    ? 'border-rose-500/50 bg-rose-950/35 text-rose-100'
                    : 'border-amber-500/55 bg-amber-950/35 text-amber-100'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2 font-mono font-bold">
                <span>
                  {L('Payment Status:', 'ಪಾವತಿ ಸ್ಥಿತಿ:', 'भुगतान स्थिति:')} {resolvedStatusLabel}
                </span>
                <span className="text-[10px] opacity-80">
                  {L('Checked at', 'ಪರಿಶೀಲಿಸಿದ ಸಮಯ', 'जांच का समय')}{' '}
                  {formatTimeOnlyIST(statusCheckResult.checkedAtMs, dateLocale)}
                </span>
              </div>
              <p className="text-[11px] leading-relaxed opacity-95">{resolvedStatusMessage}</p>
            </div>
          )}

          <div className="rounded-lg border border-slate-800 bg-[#02050d] px-2.5 py-1.5 font-mono text-[11px] text-slate-300 break-all select-all">
            {deepLink}
          </div>

          <p className="text-[11px] text-amber-200/90 leading-relaxed">
            {language === 'kn' ? (
              <>
                ಬೆಂಬಲಿತ ಬ್ಯಾಕ್‌ಎಂಡ್ ಪಾವತಿ ಗೇಟ್‌ವೇ ವೆಬ್‌ಹುಕ್/ಆರ್ಡರ್ ಪರಿಶೀಲನೆಯಿಂದ ದೃಢೀಕರಿಸುವವರೆಗೆ ಪಾವತಿಯು <strong>ಬಾಕಿ ಇದೆ / ಪರಿಶೀಲಿಸಿಲ್ಲ</strong> ಸ್ಥಿತಿಯಲ್ಲಿರುತ್ತದೆ. ಬ್ರೌಸರ್‌ನಲ್ಲಿ ಎಂದಿಗೂ UPI PIN ನಮೂದಿಸಬೇಡಿ.
              </>
            ) : language === 'hi' ? (
              <>
                समर्थित बैकएंड पेमेंट गेटवे वेबहुक/ऑर्डर जांच से पुष्टि होने तक भुगतान <strong>लंबित / असत्यापित</strong> रहता है। ब्राउज़र में कभी भी UPI PIN दर्ज न करें।
              </>
            ) : (
              <>
                Payment remains <strong>Pending / Unverified</strong> until verified by a supported backend payment gateway webhook/order check. Never enter a UPI PIN inside a browser.
              </>
            )}
          </p>
        </div>
      </div>
    </div>
  );
};

interface UpiSafetyModuleProps {
  onSaveAsIncident: (incident: Omit<IncidentRecord, 'id' | 'caseNumber' | 'createdAt' | 'updatedAt' | 'notes'>) => void;
  aiStatus?: AiStatusInfo;
  isAuthenticated?: boolean;
  onRequireAuth?: (featureLabel?: string) => void;
}

export const UpiSafetyModule: React.FC<UpiSafetyModuleProps> = ({
  onSaveAsIncident,
  aiStatus,
  isAuthenticated = false,
  onRequireAuth,
}) => {
  const { language } = useLanguage();
  const L = (en: string, kn: string, hi: string) =>
    language === 'kn' ? kn : language === 'hi' ? hi : en;

  const demoScenarios = useMemo(() => getUpiDemoScenarios(language), [language]);
  const checklistItems = useMemo(() => getBeforeYouPayChecklist(language), [language]);

  const [activeView, setActiveView] = useState<'secure-pay' | 'collect-defense'>('secure-pay');
  const [selectedScenarioId, setSelectedScenarioId] = useState(() => demoScenarios[0].id);
  const [scenarioInput, setScenarioInput] = useState(() => demoScenarios[0].promptText);
  const [safetyCheck, setSafetyCheck] = useState<UpiSafetyCheck | null>(() =>
    analyzeUpiScenario(demoScenarios[0].promptText, language)
  );
  const [checkedRules, setCheckedRules] = useState<Record<string, boolean>>({});
  const [savedSuccess, setSavedSuccess] = useState(false);

  const selectedScenarioIdRef = useRef(selectedScenarioId);
  selectedScenarioIdRef.current = selectedScenarioId;
  const scenarioInputRef = useRef(scenarioInput);
  scenarioInputRef.current = scenarioInput;
  const hasSafetyCheckRef = useRef(Boolean(safetyCheck));
  hasSafetyCheckRef.current = Boolean(safetyCheck);

  useEffect(() => {
    const activeScenId = selectedScenarioIdRef.current;
    if (activeScenId) {
      const localizedScenarios = getUpiDemoScenarios(language);
      const scen = localizedScenarios.find((s) => s.id === activeScenId);
      if (scen) {
        setScenarioInput(scen.promptText);
        setSafetyCheck(analyzeUpiScenario(scen.promptText, language));
        return;
      }
    }
    if (hasSafetyCheckRef.current && scenarioInputRef.current.trim()) {
      setSafetyCheck(analyzeUpiScenario(scenarioInputRef.current, language));
    }
  }, [language]);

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
  const [quickQrGeneratedAtMs, setQuickQrGeneratedAtMs] = useState<number | null>(null);
  const [quickCheckingStatus, setQuickCheckingStatus] = useState(false);
  const [quickStatusResult, setQuickStatusResult] = useState<QuickStatusCheckState | null>(null);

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
    language,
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
      setDesktopShareNotice(
        L(
          'Clipboard access blocked. Please select and copy the link manually.',
          'ಕ್ಲಿಪ್‌ಬೋರ್ಡ್ ಪ್ರವೇಶ ನಿರ್ಬಂಧಿಸಲಾಗಿದೆ. ದಯವಿಟ್ಟು ಲಿಂಕ್ ಅನ್ನು ಕೈಯಾರೆ ಆಯ್ಕೆಮಾಡಿ ನಕಲಿಸಿ.',
          'क्लिपबोर्ड एक्सेस अवरुद्ध है। कृपया लिंक को स्वयं चुनकर कॉपी करें।'
        )
      );
    }
  };

  const handleCreateDesktopHandoff = async () => {
    if (validation.isValidating || !validation.ready) return;
    if (validation.verdict === 'Suspicious' && !quickSuspiciousAck) {
      setDesktopHandoffError(
        L(
          'Please acknowledge the suspicious recipient warning above before generating your one-time mobile link.',
          'ನಿಮ್ಮ ಒಂದು-ಬಾರಿಯ ಮೊಬೈಲ್ ಲಿಂಕ್ ರಚಿಸುವ ಮೊದಲು ದಯವಿಟ್ಟು ಮೇಲಿನ ಅನುಮಾನಾಸ್ಪದ ಸ್ವೀಕರಿಸುವವರ ಎಚ್ಚರಿಕೆಯನ್ನು ದೃಢೀಕರಿಸಿ.',
          'अपना वन-टाइम मोबाइल लिंक बनाने से पहले कृपया ऊपर दी गई संदिग्ध प्राप्तकर्ता चेतावनी की पुष्टि करें।'
        )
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
        err?.message ||
          L(
            'Unable to generate one-time mobile payment link. Please use the dynamic UPI QR code above.',
            'ಒಂದು-ಬಾರಿಯ ಮೊಬೈಲ್ ಪಾವತಿ ಲಿಂಕ್ ರಚಿಸಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ. ದಯವಿಟ್ಟು ಮೇಲಿನ ಡೈನಾಮಿಕ್ UPI QR ಕೋಡ್ ಬಳಸಿ.',
            'वन-टाइम मोबाइल भुगतान लिंक बनाना संभव नहीं हुआ। कृपया ऊपर दिए गए डायनामिक UPI QR कोड का उपयोग करें।'
          )
      );
    } finally {
      setDesktopHandoffLoading(false);
    }
  };

  const handleShareDesktopHandoff = async () => {
    if (!desktopHandoffSession) return;
    setDesktopShareNotice(null);
    const amountLabel = `₹${desktopHandoffSession.amount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}`;
    const shareTitle = L(
      `FinShield Payment Handoff (${amountLabel})`,
      `FinShield ಪಾವತಿ ಹ್ಯಾಂಡ್‌ಆಫ್ (${amountLabel})`,
      `FinShield भुगतान हैंडऑफ़ (${amountLabel})`
    );
    const shareText = L(
      `Open this single-use FinShield link on your Android phone to pay ${desktopHandoffSession.effectiveVpa} (${amountLabel})${desktopHandoffSession.transactionNote ? ` — Note: ${desktopHandoffSession.transactionNote}` : ''}:`,
      `${desktopHandoffSession.effectiveVpa} ಗೆ (${amountLabel}) ಪಾವತಿಸಲು ನಿಮ್ಮ Android ಫೋನ್‌ನಲ್ಲಿ ಈ ಏಕ-ಬಳಕೆಯ FinShield ಲಿಂಕ್ ತೆರೆಯಿರಿ${desktopHandoffSession.transactionNote ? ` — ಟಿಪ್ಪಣಿ: ${desktopHandoffSession.transactionNote}` : ''}:`,
      `${desktopHandoffSession.effectiveVpa} को (${amountLabel}) भुगतान करने के लिए अपने Android फ़ोन पर यह सिंगल-यूज़ FinShield लिंक खोलें${desktopHandoffSession.transactionNote ? ` — नोट: ${desktopHandoffSession.transactionNote}` : ''}:`
    );

    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: shareTitle,
          text: shareText,
          url: desktopHandoffSession.handoffUrl,
        });
        setDesktopShareNotice(
          L(
            'Share sheet opened. Tap the link on your Android phone to continue.',
            'ಶೇರ್ ಶೀಟ್ ತೆರೆಯಲಾಗಿದೆ. ಮುಂದುವರಿಸಲು ನಿಮ್ಮ Android ಫೋನ್‌ನಲ್ಲಿ ಲಿಂಕ್ ಟ್ಯಾಪ್ ಮಾಡಿ.',
            'शेयर शीट खुल गई है। जारी रखने के लिए अपने Android फ़ोन पर लिंक टैप करें।'
          )
        );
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
      L(
        'Payment message + one-time link copied! Paste it into WhatsApp ("Message Yourself"), Chrome "Send to your devices", or email to open on your phone.',
        'ಪಾವತಿ ಸಂದೇಶ + ಒಂದು-ಬಾರಿಯ ಲಿಂಕ್ ನಕಲಿಸಲಾಗಿದೆ! ನಿಮ್ಮ ಫೋನ್‌ನಲ್ಲಿ ತೆರೆಯಲು WhatsApp, Chrome ಅಥವಾ ಇಮೇಲ್‌ನಲ್ಲಿ ಪೇಸ್ಟ್ ಮಾಡಿ.',
        'भुगतान संदेश + वन-टाइम लिंक कॉपी हो गया है! अपने फ़ोन पर खोलने के लिए इसे WhatsApp, Chrome या ईमेल में पेस्ट करें।'
      )
    );
  };

  const generateDesktopQuickQr = async () => {
    if (validation.isValidating || !validation.ready) return;
    if (validation.verdict === 'Suspicious' && !quickSuspiciousAck) {
      setDesktopHandoffError(
        L(
          'Please acknowledge the suspicious recipient warning above before generating the payment QR code.',
          'ಪಾವತಿ QR ಕೋಡ್ ರಚಿಸುವ ಮೊದಲು ದಯವಿಟ್ಟು ಮೇಲಿನ ಅನುಮಾನಾಸ್ಪದ ಸ್ವೀಕರಿಸುವವರ ಎಚ್ಚರಿಕೆಯನ್ನು ದೃಢೀಕರಿಸಿ.',
          'भुगतान QR कोड बनाने से पहले कृपया ऊपर दी गई संदिग्ध प्राप्तकर्ता चेतावनी की पुष्टि करें।'
        )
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
    setQuickQrGeneratedAtMs(Date.now());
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
        statusMessage: L(
          'Dynamic UPI QR generated on desktop. Status: Pending / Unverified until backend receives gateway confirmation.',
          'ಡೆಸ್ಕ್‌ಟಾಪ್‌ನಲ್ಲಿ ಡೈನಾಮಿಕ್ UPI QR ರಚಿಸಲಾಗಿದೆ. ಬ್ಯಾಕ್‌ಎಂಡ್‌ಗೆ ಗೇಟ್‌ವೇ ದೃಢೀಕರಣ ಸಿಗುವವರೆಗೆ ಸ್ಥಿತಿ ಬಾಕಿ ಇದೆ / ಪರಿಶೀಲಿಸಿಲ್ಲ.',
          'डेस्कटॉप पर डायनामिक UPI QR बनाया गया है। बैकएंड को गेटवे पुष्टि मिलने तक स्थिति लंबित / असत्यापित रहेगी।'
        ),
      });
      setQuickPaymentRecord(saved);
    } catch {
      // Keep generated UPI QR usable even if persistence call fails transiently
    }
  };

  const handleCheckQuickQrStatus = async () => {
    setQuickCheckingStatus(true);
    const checkedAtMs = Date.now();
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
          statusCode: 'verified_success',
          message: latestRecord.statusMessage || undefined,
          messageType: latestRecord.statusMessage ? 'server' : 'verified_default',
          checkedAtMs,
        });
      } else if (
        latestRecord?.paymentStatus === 'Failed' ||
        latestRecord?.paymentStatus === 'Cancelled'
      ) {
        setQuickStatusResult({
          verified: false,
          statusCode: latestRecord.paymentStatus === 'Failed' ? 'failed' : 'cancelled',
          message: latestRecord.statusMessage || undefined,
          messageType: latestRecord.statusMessage ? 'server' : 'marked_status',
          recordId: latestRecord.id,
          checkedAtMs,
        });
      } else {
        setQuickStatusResult({
          verified: false,
          statusCode: 'pending_unverified',
          messageType: 'pending_default',
          checkedAtMs,
        });
      }
    } catch (err: any) {
      setQuickStatusResult({
        verified: false,
        statusCode: 'pending_unverified',
        message: err?.message || undefined,
        messageType: err?.message ? 'server' : 'error_default',
        checkedAtMs,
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
          L(
            `Triggered UPI deep link for ${result.payload.pa} (₹${result.payload.am}). Authorize using your UPI PIN only inside your official UPI app.`,
            `${result.payload.pa} (₹${result.payload.am}) ಗಾಗಿ UPI ಡೀಪ್ ಲಿಂಕ್ ತೆರೆಯಲಾಗಿದೆ. ನಿಮ್ಮ ಅಧಿಕೃತ UPI ಆ್ಯಪ್‌ನಲ್ಲಿ ಮಾತ್ರ UPI PIN ನಮೂದಿಸಿ.`,
            `${result.payload.pa} (₹${result.payload.am}) के लिए UPI डीप लिंक शुरू किया गया। केवल अपने आधिकारिक UPI ऐप में ही UPI PIN से अनुमति दें।`
          )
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
    const scen = demoScenarios.find((s) => s.id === scenId);
    if (scen) {
      setScenarioInput(scen.promptText);
      setSafetyCheck(analyzeUpiScenario(scen.promptText, language));
      setSavedSuccess(false);
    }
  };

  const handleAnalyzeCustom = () => {
    if (!scenarioInput.trim()) return;
    setSafetyCheck(analyzeUpiScenario(scenarioInput, language));
    setSavedSuccess(false);
  };

  const toggleChecklist = (id: string) => {
    setCheckedRules((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const handleSaveIncident = async () => {
    if (!safetyCheck) return;
    if (!isAuthenticated) {
      onRequireAuth?.(L('Save UPI Threat Report', 'UPI ಅಪಾಯ ವರದಿ ಉಳಿಸಿ', 'UPI खतरा रिपोर्ट सहेजें'));
      return;
    }
    try {
      await onSaveAsIncident({
        title: L(
          `UPI Payment Threat: ${safetyCheck.signalsFound[0]?.title || 'Suspicious Payment Request'}`,
          `UPI ಪಾವತಿ ಬೆದರಿಕೆ: ${safetyCheck.signalsFound[0]?.title || 'ಅನುಮಾನಾಸ್ಪದ ಪಾವತಿ ವಿನಂತಿ'}`,
          `UPI भुगतान ख़तरा: ${safetyCheck.signalsFound[0]?.title || 'संदिग्ध भुगतान अनुरोध'}`
        ),
        source: 'UPI Assistant',
        riskLevel: safetyCheck.riskCategory,
        riskScore: safetyCheck.riskScore,
        status: 'New',
        summary: safetyCheck.guidance,
        rawDataSnippet: scenarioInput,
        detectedIndicators: safetyCheck.signalsFound.map((s) => `${s.title}: ${s.detail}`),
        recommendedActions: [
          L(
            'Never enter your UPI PIN to receive money under any circumstances.',
            'ಯಾವುದೇ ಸಂದರ್ಭದಲ್ಲೂ ಹಣ ಪಡೆಯಲು ನಿಮ್ಮ UPI PIN ಅನ್ನು ನಮೂದಿಸಬೇಡಿ.',
            'किसी भी परिस्थिति में पैसे पाने के लिए कभी भी अपना UPI PIN दर्ज न करें।'
          ),
          L(
            'Decline any pending collect request in Google Pay, PhonePe, or Paytm.',
            'Google Pay, PhonePe ಅಥವಾ Paytm ನಲ್ಲಿರುವ ಯಾವುದೇ ಬಾಕಿ ಕಲೆಕ್ಟ್ ವಿನಂತಿಯನ್ನು ತಿರಸ್ಕರಿಸಿ.',
            'Google Pay, PhonePe या Paytm में किसी भी लंबित कलेक्ट रिक्वेस्ट को अस्वीकार करें।'
          ),
          L(
            'Report the mobile number/VPA to the National Cybercrime Portal (1930).',
            'ಮೊಬೈಲ್ ಸಂಖ್ಯೆ/VPA ಅನ್ನು ರಾಷ್ಟ್ರೀಯ ಸೈಬರ್ ಅಪರಾಧ ಪೋರ್ಟಲ್ (1930) ಗೆ ವರದಿ ಮಾಡಿ.',
            'मोबाइल नंबर/VPA की रिपोर्ट राष्ट्रीय साइबर क्राइम पोर्टल (1930) पर करें।'
          ),
        ],
      });
      setSavedSuccess(true);
    } catch {
      setSavedSuccess(false);
    }
  };

  const canProceedQuickPay =
    !validation.isValidating &&
    validation.ready &&
    (validation.verdict !== 'Suspicious' || quickSuspiciousAck) &&
    !desktopHandoffLoading;

  const localizeHandoffBadge = (status: MobileHandoffSession['status']) => {
    if (status === 'failed') return L('FAILED', 'ವಿಫಲವಾಗಿದೆ', 'विफल');
    if (status === 'cancelled') return L('CANCELLED', 'ರದ್ದುಗೊಂಡಿದೆ', 'रद्द');
    if (status === 'completed_unverified') {
      return L('PENDING VERIFICATION', 'ಪರಿಶೀಲನೆ ಬಾಕಿ ಇದೆ', 'सत्यापन लंबित');
    }
    if (status === 'app_launched') {
      return L(
        'PENDING · UPI APP OPENED ON PHONE',
        'ಬಾಕಿ · ಫೋನ್‌ನಲ್ಲಿ UPI ಆ್ಯಪ್ ತೆರೆಯಲಾಗಿದೆ',
        'लंबित · फ़ोन पर UPI ऐप खुला'
      );
    }
    if (status === 'mobile_opened') {
      return L(
        'PENDING · OPENED ON PHONE',
        'ಬಾಕಿ · ಫೋನ್‌ನಲ್ಲಿ ತೆರೆಯಲಾಗಿದೆ',
        'लंबित · फ़ोन पर खोला गया'
      );
    }
    return L(
      'PENDING · SINGLE-USE (10 MIN)',
      'ಬಾಕಿ · ಏಕ-ಬಳಕೆ (10 ನಿಮಿಷ)',
      'लंबित · एक बार उपयोग (10 मिनट)'
    );
  };

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-800/80 pb-5">
        <div className="min-w-0">
          <h2 className="text-xl sm:text-3xl font-black text-white flex items-start sm:items-center gap-2.5 sm:gap-3">
            <Smartphone className="h-6 w-6 sm:h-7 sm:w-7 text-cyan-400 shrink-0 mt-0.5 sm:mt-0" />
            <span>
              {L(
                'FinShield Secure Pay & UPI Payment Safety',
                'FinShield ಸುರಕ್ಷಿತ ಪಾವತಿ ಮತ್ತು UPI ಪಾವತಿ ಸುರಕ್ಷತೆ',
                'FinShield सिक्योर पे और UPI भुगतान सुरक्षा'
              )}
            </span>
          </h2>
          <p className="text-sm sm:text-base text-slate-300 mt-1.5 leading-relaxed">
            {aiStatus?.aiAvailable
              ? L(
                  `Hybrid (${aiStatus.model} + deterministic firewall) UPI QR verification, pre-payment risk firewall, and collect-request defense.`,
                  `ಹೈಬ್ರಿಡ್ (${aiStatus.model} + ನಿರ್ಧಾರಿತ ಫೈರ್‌ವಾಲ್) UPI QR ಪರಿಶೀಲನೆ, ಪಾವತಿ ಪೂರ್ವ ಅಪಾಯ ತಡೆ ಮತ್ತು ಕಲೆಕ್ಟ್-ವಿನಂತಿ ರಕ್ಷಣೆ.`,
                  `हाइब्रिड (${aiStatus.model} + नियतात्मक फ़ायरवॉल) UPI QR सत्यापन, भुगतान-पूर्व जोखिम सुरक्षा और कलेक्ट-रिक्वेस्ट बचाव।`
                )
              : L(
                  'Deterministic pre-payment UPI risk firewall, local QR inspection, one-time mobile payment handoff, and reverse-PIN defense.',
                  'ಪಾವತಿ ಪೂರ್ವ UPI ಅಪಾಯ ಫೈರ್‌ವಾಲ್, ಸ್ಥಳೀಯ QR ಪರಿಶೀಲನೆ, ಒಂದು-ಬಾರಿಯ ಮೊಬೈಲ್ ಪಾವತಿ ಹ್ಯಾಂಡ್‌ಆಫ್ ಮತ್ತು ರಿವರ್ಸ್-PIN ರಕ್ಷಣೆ.',
                  'भुगतान-पूर्व UPI जोखिम फ़ायरवॉल, स्थानीय QR जांच, वन-टाइम मोबाइल भुगतान हैंडऑफ़ और रिवर्स-PIN सुरक्षा।'
                )}
          </p>
        </div>

        <div className="flex items-center gap-2 self-start sm:self-auto shrink-0">
          <span className="text-xs sm:text-sm font-mono text-cyan-300 bg-cyan-950/60 border border-cyan-500/40 px-3 sm:px-3.5 py-1.5 rounded-xl font-semibold shadow-sm">
            {L(
              'National Cyber Helpline 1930 Ready',
              'ರಾಷ್ಟ್ರೀಯ ಸೈಬರ್ ಸಹಾಯವಾಣಿ 1930 ಸಿದ್ಧವಾಗಿದೆ',
              'राष्ट्रीय साइबर हेल्पलाइन 1930 तैयार'
            )}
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
          <span>
            {L(
              'FinShield Secure Pay (QR & UPI Protection)',
              'FinShield ಸುರಕ್ಷಿತ ಪಾವತಿ (QR ಮತ್ತು UPI ರಕ್ಷಣೆ)',
              'FinShield सिक्योर पे (QR और UPI सुरक्षा)'
            )}
          </span>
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
          <span>
            {L(
              'Reverse PIN Assistant & Scam Lab',
              'ರಿವರ್ಸ್ PIN ಸಹಾಯಕ ಮತ್ತು ವಂಚನೆ ಪ್ರಯೋಗಾಲಯ',
              'रिवर्स PIN सहायक और घोटाला लैब'
            )}
          </span>
        </button>
      </div>

      {activeView === 'secure-pay' ? (
        <div className="space-y-6">
          <FinShieldSecurePay
            onSaveAsIncident={onSaveAsIncident}
            aiStatus={aiStatus}
            isAuthenticated={isAuthenticated}
            onRequireAuth={onRequireAuth}
            onValidatedTargetChange={(target) => {
              if (!target) return;
              setQuickPa(target.upiId);
              setQuickPn(target.recipientName || '');
              setQuickAm(String(target.amount));
              setQuickTn(target.transactionNote || '');
              setQuickPaymentRecord(null);
              setQuickQrGeneratedAtMs(null);
              resetHandoffOnInputChange();
              resetIntent();
              setQuickQrStale(false);
            }}
          />

          {/* Device-Conditional UPI Payment Launcher (Mobile Direct Intent vs Desktop Dynamic UPI QR) */}
          <HolographicPanel
            title={L(
              'Device-Aware UPI Payment Handoff',
              'ಸಾಧನ-ಅರಿತ UPI ಪಾವತಿ ಹ್ಯಾಂಡ್‌ಆಫ್',
              'डिवाइस-आधारित UPI भुगतान हैंडऑफ़'
            )}
            subtitle={
              deviceInfo.isMobile
                ? L(
                    'Mobile browser detected — validates UPI ID & risk score before direct Proceed to Pay launch',
                    'ಮೊಬೈಲ್ ಬ್ರೌಸರ್ ಪತ್ತೆಯಾಗಿದೆ — ನೇರ ಪಾವತಿ ಪ್ರಾರಂಭಿಸುವ ಮೊದಲು UPI ID ಮತ್ತು ಅಪಾಯದ ಅಂಕವನ್ನು ಪರಿಶೀಲಿಸುತ್ತದೆ',
                    'मोबाइल ब्राउज़र पहचाना गया — सीधे भुगतान शुरू करने से पहले UPI ID और जोखिम स्कोर की जांच करता है'
                  )
                : L(
                    'Desktop browser detected — click Proceed to Pay to generate a dynamic UPI payment QR code',
                    'ಡೆಸ್ಕ್‌ಟಾಪ್ ಬ್ರೌಸರ್ ಪತ್ತೆಯಾಗಿದೆ — ಡೈನಾಮಿಕ್ UPI ಪಾವತಿ QR ಕೋಡ್ ರಚಿಸಲು ಪಾವತಿಸಲು ಮುಂದುವರಿಯಿರಿ ಕ್ಲಿಕ್ ಮಾಡಿ',
                    'डेस्कटॉप ब्राउज़र पहचाना गया — डायनामिक UPI भुगतान QR कोड बनाने के लिए भुगतान के लिए आगे बढ़ें पर क्लिक करें'
                  )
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
                <span>
                  {deviceInfo.isMobile
                    ? L('Mobile Direct Intent', 'ಮೊಬೈಲ್ ನೇರ ಇಂಟೆಂಟ್', 'मोबाइल डायरेक्ट इंटेंट')
                    : L('Desktop Dynamic QR', 'ಡೆಸ್ಕ್‌ಟಾಪ್ ಡೈನಾಮಿಕ್ QR', 'डेस्कटॉप डायनामिक QR')}
                </span>
              </span>
            }
          >
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <div className="min-w-0">
                  <label className="block text-[11px] font-mono font-bold uppercase text-slate-400 mb-1">
                    {L('Recipient UPI ID (pa)', 'ಸ್ವೀಕರಿಸುವವರ UPI ID (pa)', 'प्राप्तकर्ता UPI ID (pa)')}
                  </label>
                  <input
                    type="text"
                    value={quickPa}
                    onChange={(e) => {
                      setQuickPa(e.target.value);
                      resetHandoffOnInputChange();
                    }}
                    placeholder={L('merchant@okhdfcbank', 'merchant@okhdfcbank', 'merchant@okhdfcbank')}
                    className="w-full min-w-0 min-h-[44px] rounded-xl border border-slate-700 bg-[#050a17] px-3 py-2 text-base sm:text-sm font-mono text-white placeholder-slate-500 focus:border-cyan-500 focus:outline-none"
                  />
                </div>
                <div className="min-w-0">
                  <label className="block text-[11px] font-mono font-bold uppercase text-slate-400 mb-1">
                    {L('Payee Name (pn)', 'ಸ್ವೀಕರಿಸುವವರ ಹೆಸರು (pn)', 'प्राप्तकर्ता का नाम (pn)')}
                  </label>
                  <input
                    type="text"
                    value={quickPn}
                    onChange={(e) => {
                      setQuickPn(e.target.value);
                      resetHandoffOnInputChange();
                    }}
                    placeholder={L('Payee Name', 'ಸ್ವೀಕರಿಸುವವರ ಹೆಸರು', 'प्राप्तकर्ता का नाम')}
                    className="w-full min-w-0 min-h-[44px] rounded-xl border border-slate-700 bg-[#050a17] px-3 py-2 text-base sm:text-sm text-white placeholder-slate-500 focus:border-cyan-500 focus:outline-none"
                  />
                </div>
                <div className="min-w-0">
                  <label className="block text-[11px] font-mono font-bold uppercase text-slate-400 mb-1">
                    {L('Amount INR (am)', 'ಮೊತ್ತ INR (am)', 'राशि INR (am)')}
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
                    {L('Note (tn)', 'ಟಿಪ್ಪಣಿ (tn)', 'नोट (tn)')}
                  </label>
                  <input
                    type="text"
                    value={quickTn}
                    onChange={(e) => {
                      setQuickTn(e.target.value);
                      resetHandoffOnInputChange();
                    }}
                    placeholder={L('Optional note', 'ಐಚ್ಛಿಕ ಟಿಪ್ಪಣಿ', 'वैकल्पिक नोट')}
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
                    <span>{L('1. UPI ID Format', '1. UPI ID ಸ್ವರೂಪ', '1. UPI ID प्रारूप')}</span>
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
                    <span>{L('2. Risk Scoring', '2. ಅಪಾಯದ ಮೌಲ್ಯಮಾಪನ', '2. जोखिम स्कोरिंग')}</span>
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
                        ? L('3. Blocked', '3. ನಿರ್ಬಂಧಿಸಲಾಗಿದೆ', '3. अवरुद्ध')
                        : validation.stage === 'ready'
                          ? L('3. Ready to Pay', '3. ಪಾವತಿಗೆ ಸಿದ್ಧ', '3. भुगतान के लिए तैयार')
                          : L('3. Gate Pending', '3. ಗೇಟ್ ಬಾಕಿ ಇದೆ', '3. गेट लंबित')}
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
                    {validation.error ||
                      intentError ||
                      L(
                        'Enter a valid recipient UPI ID and amount.',
                        'ಮಾನ್ಯವಾದ ಸ್ವೀಕರಿಸುವವರ UPI ID ಮತ್ತು ಮೊತ್ತವನ್ನು ನಮೂದಿಸಿ.',
                        'एक मान्य प्राप्तकर्ता UPI ID और राशि दर्ज करें।'
                      )}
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
                    <strong>
                      {L(
                        `Suspicious Risk Score (${validation.riskScore}/100):`,
                        `ಅನುಮಾನಾಸ್ಪದ ಅಪಾಯದ ಅಂಕ (${validation.riskScore}/100):`,
                        `संदिग्ध जोखिम स्कोर (${validation.riskScore}/100):`
                      )}
                    </strong>{' '}
                    {L(
                      'Check to confirm you have verified this recipient and are intentionally sending money before enabling Proceed to Pay.',
                      'ಪಾವತಿಸಲು ಮುಂದುವರಿಯಿರಿ ಸಕ್ರಿಯಗೊಳಿಸುವ ಮೊದಲು ನೀವು ಈ ಸ್ವೀಕರಿಸುವವರನ್ನು ಪರಿಶೀಲಿಸಿದ್ದೀರಿ ಮತ್ತು ಉದ್ದೇಶಪೂರ್ವಕವಾಗಿ ಹಣ ಕಳುಹಿಸುತ್ತಿದ್ದೀರಿ ಎಂದು ಖಚಿತಪಡಿಸಲು ಗುರುತಿಸಿ.',
                      'भुगतान के लिए आगे बढ़ें सक्षम करने से पहले पुष्टि करने के लिए टिक करें कि आपने प्राप्तकर्ता को सत्यापित कर लिया है और जानबूझकर पैसे भेज रहे हैं।'
                    )}
                  </span>
                </button>
              )}

              {/* Primary Proceed to Pay CTA (disabled until validation finishes cleanly) */}
              <div className="rounded-xl border border-cyan-500/40 bg-[#050a17] p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-mono font-bold text-cyan-300 uppercase">
                    {isMobile
                      ? L(
                          'Mobile Browser · Direct UPI Intent Ready',
                          'ಮೊಬೈಲ್ ಬ್ರೌಸರ್ · ನೇರ UPI ಇಂಟೆಂಟ್ ಸಿದ್ಧವಾಗಿದೆ',
                          'मोबाइल ब्राउज़र · डायरेक्ट UPI इंटेंट तैयार'
                        )
                      : L(
                          'Desktop Browser · Dynamic UPI QR Ready',
                          'ಡೆಸ್ಕ್‌ಟಾಪ್ ಬ್ರೌಸರ್ · ಡೈನಾಮಿಕ್ UPI QR ಸಿದ್ಧವಾಗಿದೆ',
                          'डेस्कटॉप ब्राउज़र · डायनामिक UPI QR तैयार'
                        )}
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
                          ? L(
                              'Generating One-Time Phone Link...',
                              'ಒಂದು-ಬಾರಿಯ ಫೋನ್ ಲಿಂಕ್ ರಚಿಸಲಾಗುತ್ತಿದೆ...',
                              'वन-टाइम फ़ोन लिंक बन रहा है...'
                            )
                          : L(
                              'Validating UPI ID & Risk Score...',
                              'UPI ID ಮತ್ತು ಅಪಾಯದ ಅಂಕವನ್ನು ಪರಿಶೀಲಿಸಲಾಗುತ್ತಿದೆ...',
                              'UPI ID और जोखिम स्कोर की जांच हो रही है...'
                            )}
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
                          ? L('Proceed to Pay', 'ಪಾವತಿಸಲು ಮುಂದುವರಿಯಿರಿ', 'भुगतान के लिए आगे बढ़ें')
                          : L(
                              'Proceed to Pay · Generate UPI QR',
                              'ಪಾವತಿಸಲು ಮುಂದುವರಿಯಿರಿ · UPI QR ರಚಿಸಿ',
                              'भुगतान के लिए आगे बढ़ें · UPI QR बनाएं'
                            )}
                      </span>
                    </>
                  )}
                </button>

                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-slate-400">
                  <span>
                    {L(
                      'UPI PIN is entered ONLY inside your official UPI app.',
                      'UPI PIN ಅನ್ನು ನಿಮ್ಮ ಅಧಿಕೃತ UPI ಆ್ಯಪ್ ಒಳಗೆ ಮಾತ್ರ ನಮೂದಿಸಲಾಗುತ್ತದೆ.',
                      'UPI PIN केवल आपके आधिकारिक UPI ऐप के अंदर ही दर्ज किया जाता है।'
                    )}
                  </span>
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
                      <span>
                        {copiedField === 'uri'
                          ? L('URI Copied', 'URI ನಕಲಿಸಲಾಗಿದೆ', 'URI कॉपी हो गया')
                          : L('Copy UPI URI', 'UPI URI ನಕಲಿಸಿ', 'UPI URI कॉपी करें')}
                      </span>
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
                  generatedAtMs={quickQrGeneratedAtMs}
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
                        ? L(
                            'Hide One-Time Phone Link',
                            'ಒಂದು-ಬಾರಿಯ ಫೋನ್ ಲಿಂಕ್ ಮರೆಮಾಡಿ',
                            'वन-टाइम फ़ोन लिंक छिपाएं'
                          )
                        : L(
                            'Prefer a one-time phone link instead? Open Payment Link Options',
                            'ಬದಲಿಗೆ ಒಂದು-ಬಾರಿಯ ಫೋನ್ ಲಿಂಕ್ ಬೇಕೇ? ಪಾವತಿ ಲಿಂಕ್ ಆಯ್ಕೆಗಳನ್ನು ತೆರೆಯಿರಿ',
                            'इसके बजाय वन-टाइम फ़ोन लिंक पसंद करेंगे? भुगतान लिंक विकल्प खोलें'
                          )}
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
                            {L(
                              `Open Payment on Your Phone (${desktopHandoffSession.handoffId})`,
                              `ನಿಮ್ಮ ಫೋನ್‌ನಲ್ಲಿ ಪಾವತಿ ತೆರೆಯಿರಿ (${desktopHandoffSession.handoffId})`,
                              `अपने फ़ोन पर भुगतान खोलें (${desktopHandoffSession.handoffId})`
                            )}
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
                          <span>{localizeHandoffBadge(desktopHandoffSession.status)}</span>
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
                          <span>
                            {copiedField === 'handoff'
                              ? L('Link Copied', 'ಲಿಂಕ್ ನಕಲಿಸಲಾಗಿದೆ', 'लिंक कॉपी हो गया')
                              : L('Copy One-Time Link', 'ಒಂದು-ಬಾರಿಯ ಲಿಂಕ್ ನಕಲಿಸಿ', 'वन-टाइम लिंक कॉपी करें')}
                          </span>
                        </button>

                        <button
                          type="button"
                          onClick={handleShareDesktopHandoff}
                          className="min-h-[40px] sm:min-h-0 rounded-lg border border-indigo-500/50 bg-indigo-950/45 px-3 py-2 text-xs font-mono font-bold text-indigo-200 hover:border-indigo-400 hover:text-white cursor-pointer inline-flex items-center gap-1.5"
                        >
                          <Share2 className="h-3.5 w-3.5" />
                          <span>{L('Share to Phone', 'ಫೋನ್‌ಗೆ ಹಂಚಿಕೊಳ್ಳಿ', 'फ़ोन पर शेयर करें')}</span>
                        </button>

                        <a
                          href={`https://wa.me/?text=${encodeURIComponent(
                            L(
                              `FinShield UPI Payment (${desktopHandoffSession.effectiveVpa} · ₹${desktopHandoffSession.amount.toLocaleString('en-IN')}): ${desktopHandoffSession.handoffUrl}`,
                              `FinShield UPI ಪಾವತಿ (${desktopHandoffSession.effectiveVpa} · ₹${desktopHandoffSession.amount.toLocaleString('en-IN')}): ${desktopHandoffSession.handoffUrl}`,
                              `FinShield UPI भुगतान (${desktopHandoffSession.effectiveVpa} · ₹${desktopHandoffSession.amount.toLocaleString('en-IN')}): ${desktopHandoffSession.handoffUrl}`
                            )
                          )}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="min-h-[40px] sm:min-h-0 rounded-lg border border-emerald-500/45 bg-emerald-950/40 px-3 py-2 text-xs font-mono font-bold text-emerald-200 hover:border-emerald-400 hover:text-white inline-flex items-center gap-1.5"
                        >
                          <MessageSquare className="h-3.5 w-3.5" />
                          <span>{L('WhatsApp to Phone', 'ಫೋನ್‌ಗೆ WhatsApp ಮಾಡಿ', 'फ़ोन पर WhatsApp करें')}</span>
                        </a>

                        <a
                          href={`mailto:?subject=${encodeURIComponent(
                            L(
                              `FinShield Payment Handoff — ₹${desktopHandoffSession.amount.toLocaleString('en-IN')}`,
                              `FinShield ಪಾವತಿ ಹ್ಯಾಂಡ್‌ಆಫ್ — ₹${desktopHandoffSession.amount.toLocaleString('en-IN')}`,
                              `FinShield भुगतान हैंडऑफ़ — ₹${desktopHandoffSession.amount.toLocaleString('en-IN')}`
                            )
                          )}&body=${encodeURIComponent(
                            L(
                              `Open this single-use link on your Android phone to complete your UPI payment to ${desktopHandoffSession.effectiveVpa} (₹${desktopHandoffSession.amount.toLocaleString('en-IN')}):\n\n${desktopHandoffSession.handoffUrl}`,
                              `${desktopHandoffSession.effectiveVpa} (₹${desktopHandoffSession.amount.toLocaleString('en-IN')}) ಗೆ ನಿಮ್ಮ UPI ಪಾವತಿ ಪೂರ್ಣಗೊಳಿಸಲು Android ಫೋನ್‌ನಲ್ಲಿ ಈ ಲಿಂಕ್ ತೆರೆಯಿರಿ:\n\n${desktopHandoffSession.handoffUrl}`,
                              `${desktopHandoffSession.effectiveVpa} (₹${desktopHandoffSession.amount.toLocaleString('en-IN')}) को अपना UPI भुगतान पूरा करने के लिए Android फ़ोन पर यह वन-टाइम लिंक खोलें:\n\n${desktopHandoffSession.handoffUrl}`
                            )
                          )}`}
                          className="min-h-[40px] sm:min-h-0 rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-mono font-bold text-slate-200 hover:border-cyan-400 hover:text-white inline-flex items-center gap-1.5"
                        >
                          <Mail className="h-3.5 w-3.5 text-cyan-400" />
                          <span>{L('Email to Phone', 'ಫೋನ್‌ಗೆ ಇಮೇಲ್ ಮಾಡಿ', 'फ़ोन पर ईमेल करें')}</span>
                        </a>

                        <button
                          type="button"
                          onClick={handleCreateDesktopHandoff}
                          className="min-h-[40px] sm:min-h-0 rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-mono font-bold text-slate-300 hover:border-cyan-400 hover:text-white cursor-pointer inline-flex items-center gap-1.5"
                        >
                          <RefreshCw className="h-3.5 w-3.5 text-cyan-400" />
                          <span>{L('New One-Time Link', 'ಹೊಸ ಒಂದು-ಬಾರಿಯ ಲಿಂಕ್', 'नया वन-टाइम लिंक')}</span>
                        </button>
                      </div>

                      {desktopShareNotice && (
                        <div className="rounded-lg border border-cyan-500/35 bg-cyan-950/25 px-3 py-2 text-[11px] text-cyan-200">
                          {desktopShareNotice}
                        </div>
                      )}

                      <p className="text-[11px] text-slate-300 leading-relaxed">
                        {desktopHandoffSession.statusMessage ||
                          L(
                            'Pending — Waiting for you to open the one-time link on your Android phone.',
                            'ಬಾಕಿ ಇದೆ — ನಿಮ್ಮ Android ಫೋನ್‌ನಲ್ಲಿ ಒಂದು-ಬಾರಿಯ ಲಿಂಕ್ ತೆರೆಯಲು ಕಾಯಲಾಗುತ್ತಿದೆ.',
                            'लंबित — आपके Android फ़ोन पर वन-टाइम लिंक खोलने की प्रतीक्षा है।'
                          )}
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
                    {L(
                      'The Non-Negotiable Rule of UPI',
                      'UPI ನ ಬದಲಾಗದ ಸುವರ್ಣ ನಿಯಮ',
                      'UPI का अटल नियम'
                    )}
                  </div>
                  <h3 className="text-base sm:text-xl font-black text-white mt-0.5 tracking-tight">
                    {L(
                      'You NEVER enter a UPI PIN to receive money.',
                      'ಹಣ ಪಡೆಯಲು ನೀವು ಎಂದಿಗೂ UPI PIN ನಮೂದಿಸಬೇಕಾಗಿಲ್ಲ.',
                      'पैसे प्राप्त करने के लिए आपको कभी भी UPI PIN दर्ज नहीं करना होता है।'
                    )}
                  </h3>
                  <p className="text-xs sm:text-sm text-slate-300 mt-1">
                    {L(
                      'Entering your UPI PIN authorises a debit from your account. No bank or marketplace buyer requires your PIN to credit funds.',
                      'ನಿಮ್ಮ UPI PIN ನಮೂದಿಸುವುದು ನಿಮ್ಮ ಖಾತೆಯಿಂದ ಹಣ ಕಡಿತವಾಗುವುದನ್ನು ಅನುಮೋದಿಸುತ್ತದೆ. ಹಣ ಜಮೆ ಮಾಡಲು ಯಾವುದೇ ಬ್ಯಾಂಕ್ ಅಥವಾ ಖರೀದಿದಾರರಿಗೆ ನಿಮ್ಮ PIN ಅಗತ್ಯವಿಲ್ಲ.',
                      'आपका UPI PIN दर्ज करने से आपके खाते से पैसे कटने की अनुमति मिलती है। खाते में पैसे भेजने के लिए किसी भी बैंक या खरीदार को आपके PIN की आवश्यकता नहीं होती।'
                    )}
                  </p>
                </div>
              </div>
            </div>
          </div>

          {/* Preset Scenarios with Cards */}
          <div>
            <label className="block text-xs sm:text-sm font-bold uppercase tracking-wider text-slate-300 mb-3">
              {L(
                'Explore Common Digital Payment Scams:',
                'ಸಾಮಾನ್ಯ ಡಿಜಿಟಲ್ ಪಾವತಿ ವಂಚನೆಗಳನ್ನು ಪರಿಶೀಲಿಸಿ:',
                'आम डिजिटल भुगतान घोटालों को देखें:'
              )}
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {demoScenarios.map((scen) => (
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
              title={L('Payment Scenario Assessment', 'ಪಾವತಿ ಸನ್ನಿವೇಶ ಮೌಲ್ಯಮಾಪನ', 'भुगतान परिदृश्य मूल्यांकन')}
              subtitle={L(
                'Input the message or instructions received from the payer/payee',
                'ಪಾವತಿದಾರ/ಸ್ವೀಕರಿಸುವವರಿಂದ ಬಂದ ಸಂದೇಶ ಅಥವಾ ಸೂಚನೆಗಳನ್ನು ನಮೂದಿಸಿ',
                'भुगतानकर्ता या प्राप्तकर्ता से प्राप्त संदेश या निर्देश दर्ज करें'
              )}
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
                    {savedSuccess
                      ? L('Logged ✓', 'ದಾಖಲಿಸಲಾಗಿದೆ ✓', 'दर्ज किया गया ✓')
                      : L('File Incident', 'ಘಟನೆ ದಾಖಲಿಸಿ', 'घटना दर्ज करें')}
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
                    placeholder={L(
                      'Describe what the buyer/seller asked you to do in your UPI app...',
                      'ಖರೀದಿದಾರ/ಮಾರಾಟಗಾರರು ನಿಮ್ಮ UPI ಆ್ಯಪ್‌ನಲ್ಲಿ ಏನು ಮಾಡಲು ಕೇಳಿದರು ಎಂಬುದನ್ನು ವಿವರಿಸಿ...',
                      'बताएं कि खरीदार/विक्रेता ने आपसे अपने UPI ऐप में क्या करने को कहा...'
                    )}
                    className="w-full rounded-xl border border-slate-700 bg-[#050a17] p-3.5 sm:p-4 text-base text-slate-100 placeholder-slate-500 focus:border-cyan-500 focus:outline-none font-sans leading-relaxed shadow-inner"
                  />

                  <div className="flex justify-end">
                    <ThreeDButton
                      variant="primary"
                      size="md"
                      onClick={handleAnalyzeCustom}
                      className="w-full sm:w-auto"
                    >
                      {L('Verify Payment Safety', 'ಪಾವತಿ ಸುರಕ್ಷತೆ ಪರಿಶೀಲಿಸಿ', 'भुगतान सुरक्षा जांचें')}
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
                          label={L('Transaction Threat', 'ವಹಿವಾಟು ಬೆದರಿಕೆ', 'लेनदेन ख़तरा')}
                        />
                      </div>

                      <div className="sm:col-span-2 min-w-0 space-y-2 text-left">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-2 min-w-0">
                            <span className="text-xs font-mono font-bold text-slate-400 uppercase">
                              {L('Matched Vector:', 'ಹೊಂದಾಣಿಕೆಯಾದ ತಂತ್ರ:', 'पहचाना गया तरीका:')}
                            </span>
                            <span className="text-sm font-bold text-rose-400 [overflow-wrap:anywhere]">
                              {safetyCheck.signalsFound[0]?.title ||
                                L('Custom Scenario', 'ಕಸ್ಟಮ್ ಸನ್ನಿವೇಶ', 'कस्टम परिदृश्य')}
                            </span>
                          </div>
                          <RiskBadge level={safetyCheck.riskCategory} score={safetyCheck.riskScore} />
                        </div>

                        <h4 className="text-base sm:text-xl font-bold text-white tracking-tight [overflow-wrap:anywhere]">
                          {safetyCheck.guidance}
                        </h4>

                        <div className="text-xs sm:text-sm text-slate-300 leading-relaxed bg-slate-900/80 p-3 rounded-xl border border-slate-800">
                          <strong>{L('Immediate Directive:', 'ತಕ್ಷಣದ ಸೂಚನೆ:', 'तत्काल निर्देश:')}</strong>{' '}
                          {safetyCheck.isCollectRequestScam
                            ? L(
                                '🚨 STOP! Do NOT enter your UPI PIN. This will instantly debit your bank balance.',
                                '🚨 ನಿಲ್ಲಿಸಿ! ನಿಮ್ಮ UPI PIN ನಮೂದಿಸಬೇಡಿ. ಇದು ತಕ್ಷಣವೇ ನಿಮ್ಮ ಬ್ಯಾಂಕ್ ಖಾತೆಯಿಂದ ಹಣ ಕಡಿತಗೊಳಿಸುತ್ತದೆ.',
                                '🚨 रुकें! अपना UPI PIN दर्ज न करें। इससे तुरंत आपके बैंक खाते से पैसे कट जाएंगे।'
                              )
                            : L(
                                'Review payee handle before authorizing any debit.',
                                'ಯಾವುದೇ ಪಾವತಿಯನ್ನು ಅನುಮೋದಿಸುವ ಮೊದಲು ಸ್ವೀಕರಿಸುವವರ ಹ್ಯಾಂಡಲ್ ಪರಿಶೀಲಿಸಿ.',
                                'किसी भी भुगतान की अनुमति देने से पहले प्राप्तकर्ता का UPI हैंडल जांचें।'
                              )}
                        </div>
                      </div>
                    </div>

                    {/* Signals / Red Flags List */}
                    <div className="space-y-3 pt-3 border-t border-slate-800">
                      <h5 className="text-xs sm:text-sm font-bold uppercase tracking-wider text-slate-400 flex items-center gap-2">
                        <AlertTriangle className="h-4 w-4 text-amber-400" />
                        <span>
                          {L(
                            `Identified Risk Signals (${safetyCheck.signalsFound.length})`,
                            `ಪತ್ತೆಯಾದ ಅಪಾಯದ ಸಂಕೇತಗಳು (${safetyCheck.signalsFound.length})`,
                            `पहचाने गए जोखिम संकेत (${safetyCheck.signalsFound.length})`
                          )}
                        </span>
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
                          <span>
                            {L(
                              `Violated UPI Security Rules (${safetyCheck.ruleViolations.length})`,
                              `ಉಲ್ಲಂಘಿಸಿದ UPI ಭದ್ರತಾ ನಿಯಮಗಳು (${safetyCheck.ruleViolations.length})`,
                              `उल्लंघित UPI सुरक्षा नियम (${safetyCheck.ruleViolations.length})`
                            )}
                          </span>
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
                          <span>
                            {L(
                              'Mandatory Safety & Verification Steps',
                              'ಕಡ್ಡಾಯ ಸುರಕ್ಷತೆ ಮತ್ತು ಪರಿಶೀಲನಾ ಹಂತಗಳು',
                              'अनिवार्य सुरक्षा और सत्यापन कदम'
                            )}
                          </span>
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
              title={L('Before You Pay Checklist', 'ಪಾವತಿಸುವ ಮೊದಲು ಪರಿಶೀಲನಾ ಪಟ್ಟಿ', 'भुगतान से पहले जांच सूची')}
              subtitle={L('Mandatory verification points', 'ಕಡ್ಡಾಯ ಪರಿಶೀಲನಾ ಅಂಶಗಳು', 'अनिवार्य सत्यापन बिंदु')}
              icon={<ShieldCheck className="h-5 w-5 text-emerald-400" />}
              glow="emerald"
            >
              <div className="space-y-4">
                <div className="text-xs sm:text-sm text-slate-300 leading-relaxed">
                  {L(
                    'Verify these critical checkpoints before confirming any digital payment or scan:',
                    'ಯಾವುದೇ ಡಿಜಿಟಲ್ ಪಾವತಿ ಅಥವಾ ಸ್ಕ್ಯಾನ್ ದೃಢೀಕರಿಸುವ ಮೊದಲು ಈ ಪ್ರಮುಖ ಅಂಶಗಳನ್ನು ಪರಿಶೀಲಿಸಿ:',
                    'किसी भी डिजिटल भुगतान या स्कैन की पुष्टि करने से पहले इन महत्वपूर्ण बिंदुओं को जांचें:'
                  )}
                </div>

                <div className="space-y-2.5">
                  {checklistItems.map((item) => {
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
                      {language === 'kn' ? (
                        <>
                          ಮೋಸದ UPI ವಹಿವಾಟಿಗೆ ಬಲಿಯಾಗಿದ್ದೀರಾ? ತಕ್ಷಣವೇ ಬ್ಯಾಂಕ್ ಖಾತೆ ಫ್ರೀಜ್ ಮಾಡಲು <strong>1930</strong> ಗೆ ಕರೆ ಮಾಡಿ.
                        </>
                      ) : language === 'hi' ? (
                        <>
                          धोखाधड़ी से UPI भुगतान हो गया है? तुरंत बैंक खाता फ़्रीज़ कराने के लिए <strong>1930</strong> डायल करें।
                        </>
                      ) : (
                        <>
                          Victim of a fraudulent UPI debit? Dial <strong>1930</strong> immediately to request a golden-hour bank account freeze.
                        </>
                      )}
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
