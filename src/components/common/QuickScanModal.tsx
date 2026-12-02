import React, { useState } from 'react';
import { X, Shield, Sparkles, AlertCircle, BookmarkPlus } from 'lucide-react';
import { analyzeScamMessage } from '../../services/api';
import { scanUrlSafety } from '../../services/urlEngine';
import { IncidentRecord, ScamAnalysisResult } from '../../types';
import { RiskBadge } from './RiskBadge';
import { ThreeDButton } from '../3d/ThreeDButton';
import { useLanguage } from '../../i18n/LanguageContext';

interface QuickScanModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSaveIncident: (incident: Omit<IncidentRecord, 'id' | 'caseNumber' | 'createdAt' | 'updatedAt' | 'notes'>) => void;
  isAuthenticated?: boolean;
  onRequireAuth?: (featureLabel?: string) => void;
}

export const QuickScanModal: React.FC<QuickScanModalProps> = ({
  isOpen,
  onClose,
  onSaveIncident,
  isAuthenticated = false,
  onRequireAuth,
}) => {
  const { language, t } = useLanguage();
  const L = (enText: string, knText: string, hiText: string) =>
    language === 'kn' ? knText : language === 'hi' ? hiText : enText;

  const [scanType, setScanType] = useState<'message' | 'url'>('message');
  const [inputValue, setInputValue] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [result, setResult] = useState<ScamAnalysisResult | null>(null);
  const [saved, setSaved] = useState(false);

  if (!isOpen) return null;

  const handleScan = async () => {
    if (!inputValue.trim()) return;
    setLoading(true);
    setErrorMsg(null);
    setSaved(false);

    try {
      if (scanType === 'message') {
        const data = await analyzeScamMessage(inputValue, 'Quick Scan');
        setResult(data);
      } else {
        const urlOutcome = scanUrlSafety(inputValue, language);
        if (urlOutcome.valid && urlOutcome.result) {
          const res = urlOutcome.result;
          setResult({
            classification:
              res.riskCategory === 'Low'
                ? 'Safe'
                : res.riskCategory === 'Medium'
                  ? 'Suspicious'
                  : 'High Risk',
            riskCategory: res.riskCategory,
            riskScore: res.riskScore,
            summary: `${L('Domain', 'ಡೊಮೇನ್', 'डोमेन')} ${res.domain}: ${res.indicators.map((i) => i.name).join(', ')}`,
            detectedIndicators: res.indicators.map((i) => ({
              category: i.name,
              flaggedText: res.domain,
              explanation: i.detail,
              severity: i.level === 'danger' ? 'Critical' : i.level === 'warning' ? 'High' : 'Low',
            })),
            recommendedActions: res.recommendedActions,
            safeToEngage: res.safeToVisit,
            scamTypeDetected: res.brandImpersonation
              ? L(
                  `Phishing: ${res.brandImpersonation}`,
                  `ಫಿಶಿಂಗ್: ${res.brandImpersonation}`,
                  `फ़िशिंग: ${res.brandImpersonation}`
                )
              : L('Suspicious URL', 'ಸಂಶಯಾಸ್ಪದ URL', 'संदिग्ध URL'),
            aiPowered: false,
            timestamp: new Date().toISOString(),
            sourceText: inputValue,
          });
        } else {
          setResult(null);
          setErrorMsg(urlOutcome.error || t('urlScanner.invalidUrl'));
        }
      }
    } catch (e: any) {
      console.error(e);
      setResult(null);
      setErrorMsg(
        e?.message ||
          L(
            'Unable to complete quick scan. Please try again.',
            'ತ್ವರಿತ ಸ್ಕ್ಯಾನ್ ಪೂರ್ಣಗೊಳಿಸಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ. ದಯವಿಟ್ಟು ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ.',
            'त्वरित स्कैन पूरा नहीं हो सका। कृपया पुनः प्रयास करें।'
          )
      );
    } finally {
      setLoading(false);
    }
  };

  const handleSaveAsIncident = async () => {
    if (!result) return;
    if (!isAuthenticated) {
      onClose();
      onRequireAuth?.(L('Quick Scan Incident Case', 'ತ್ವರಿತ ಸ್ಕ್ಯಾನ್ ಪ್ರಕರಣ ಉಳಿಕೆ', 'त्वरित स्कैन मामला सहेजना'));
      return;
    }
    try {
      await onSaveIncident({
        title: result.scamTypeDetected || L('Quick Triage Case', 'ತ್ವರಿತ ಸ್ಕ್ಯಾನ್ ಪ್ರಕರಣ', 'त्वरित स्कैन मामला'),
        source: scanType === 'message' ? 'Message Scanner' : 'URL Scanner',
        riskLevel: result.riskCategory,
        riskScore: result.riskScore,
        status: 'New',
        summary: result.summary,
        rawDataSnippet: inputValue,
        detectedIndicators: result.detectedIndicators.map((i) => `${i.category}: ${i.flaggedText}`),
        recommendedActions: result.recommendedActions,
      });
      setSaved(true);
    } catch (err: any) {
      setErrorMsg(
        err?.message ||
          L('Unable to save spam report.', 'ಸ್ಪ್ಯಾಮ್ ವರದಿಯನ್ನು ಉಳಿಸಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ.', 'स्पैम रिपोर्ट सहेजने में असमर्थ।')
      );
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-2.5 sm:p-4 bg-black/80 backdrop-blur-md animate-in fade-in duration-150">
      <div className="w-full max-w-xl max-h-[90dvh] overflow-y-auto rounded-2xl border border-cyan-500/40 bg-[#0c1427] p-4 sm:p-6 shadow-2xl space-y-4 sm:space-y-5">
        <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-800">
          <div className="flex items-center gap-2.5 min-w-0">
            <Shield className="h-5 w-5 sm:h-6 sm:w-6 text-cyan-400 shrink-0" />
            <h3 className="text-base sm:text-lg font-bold text-white truncate">{t('quickScan.title')}</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('common.close')}
            className="flex h-10 w-10 items-center justify-center rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer shrink-0"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Tab switch */}
        <div className="grid grid-cols-1 sm:grid-cols-2 rounded-xl bg-slate-900 p-1.5 border border-slate-800 text-xs sm:text-sm font-semibold gap-1">
          <button
            type="button"
            onClick={() => {
              setScanType('message');
              setResult(null);
            }}
            className={`min-h-[42px] py-2 px-2 rounded-lg transition-colors cursor-pointer ${
              scanType === 'message'
                ? 'bg-cyan-500 text-slate-950 font-bold shadow-md'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            {L('Suspicious Message / SMS', 'ಸಂಶಯಾಸ್ಪದ ಸಂದೇಶ / SMS', 'संदिग्ध संदेश / SMS')}
          </button>
          <button
            type="button"
            onClick={() => {
              setScanType('url');
              setResult(null);
            }}
            className={`min-h-[42px] py-2 px-2 rounded-lg transition-colors cursor-pointer ${
              scanType === 'url'
                ? 'bg-cyan-500 text-slate-950 font-bold shadow-md'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            {L('Payment URL / Link', 'ಪಾವತಿ URL / ಲಿಂಕ್', 'भुगतान URL / लिंक')}
          </button>
        </div>

        <div>
          <textarea
            rows={4}
            value={inputValue}
            onChange={(e) => setInputValue(e.target.value)}
            placeholder={
              scanType === 'message'
                ? L(
                    'Paste suspicious SMS, WhatsApp message, or payment offer...',
                    'ಸಂಶಯಾಸ್ಪದ SMS, WhatsApp ಸಂದೇಶ ಅಥವಾ ಪಾವತಿ ಆಫರ್ ಅನ್ನು ಇಲ್ಲಿ ಅಂಟಿಸಿ...',
                    'संदिग्ध SMS, WhatsApp संदेश या भुगतान प्रस्ताव यहाँ पेस्ट करें...'
                  )
                : L(
                    'Enter suspicious web link (e.g. http://sbi-online-kyc.xyz)...',
                    'ಸಂಶಯಾಸ್ಪದ ವೆಬ್ ಲಿಂಕ್ ನಮೂದಿಸಿ (ಉದಾ. http://sbi-online-kyc.xyz)...',
                    'संदिग्ध वेब लिंक दर्ज करें (जैसे http://sbi-online-kyc.xyz)...'
                  )
            }
            className="w-full rounded-xl border border-slate-700 bg-[#060a14] p-3.5 sm:p-4 text-base text-white placeholder-slate-500 focus:border-cyan-500 focus:outline-none leading-relaxed font-sans"
          />
        </div>

        <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5 sm:gap-3">
          <button
            type="button"
            onClick={onClose}
            className="w-full sm:w-auto min-h-[44px] rounded-xl border border-slate-700 px-4 py-2.5 sm:py-2 text-sm font-semibold text-slate-300 hover:text-white transition-colors cursor-pointer"
          >
            {t('common.cancel')}
          </button>

          <ThreeDButton
            variant="primary"
            size="md"
            onClick={handleScan}
            disabled={loading || !inputValue.trim()}
            loading={loading}
            className="w-full sm:w-auto min-h-[44px]"
            icon={<Sparkles className="h-4 w-4" />}
          >
            {loading ? t('quickScan.scanning') : t('quickScan.analyzeBtn')}
          </ThreeDButton>
        </div>

        {errorMsg && (
          <div
            role="alert"
            className="rounded-xl border border-rose-500/40 bg-rose-950/40 p-3.5 text-xs sm:text-sm text-rose-200 flex items-start gap-2.5"
          >
            <AlertCircle className="h-4 w-4 text-rose-400 shrink-0 mt-0.5" />
            <span>{errorMsg}</span>
          </div>
        )}

        {/* Quick result */}
        {result && (
          <div className="rounded-xl border border-slate-800 bg-slate-900/90 p-4 space-y-3 animate-in fade-in duration-150">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2 min-w-0">
                <RiskBadge level={result.riskCategory} score={result.riskScore} size="md" />
                <span
                  className={`rounded-md border px-2 py-0.5 text-[11px] font-mono font-semibold ${
                    result.aiPowered
                      ? 'border-purple-500/40 bg-purple-950/60 text-purple-200'
                      : 'border-cyan-500/40 bg-cyan-950/50 text-cyan-200'
                  }`}
                >
                  {result.aiPowered
                    ? `${t('common.aiPowered')}${result.modelName ? `: ${result.modelName}` : ''}`
                    : t('common.ruleBased')}
                </span>
              </div>
              <span className="text-xs sm:text-sm font-mono font-bold text-cyan-300 break-words">
                {result.scamTypeDetected}
              </span>
            </div>
            <p className="text-xs sm:text-sm text-slate-200 leading-relaxed [overflow-wrap:anywhere]">{result.summary}</p>

            <div className="flex flex-wrap justify-end pt-2 border-t border-slate-800">
              <ThreeDButton
                variant={saved ? 'success' : 'secondary'}
                size="sm"
                onClick={handleSaveAsIncident}
                disabled={saved}
                className="w-full sm:w-auto min-h-[42px] sm:min-h-0"
                icon={<BookmarkPlus className="h-4 w-4" />}
              >
                {saved
                  ? L('Saved to Incidents ✓', 'ಪ್ರಕರಣಗಳಿಗೆ ಉಳಿಸಲಾಗಿದೆ ✓', 'मामलों में सहेजा गया ✓')
                  : L('Save as Incident Case', 'ಪ್ರಕರಣವಾಗಿ ಉಳಿಸಿ', 'मामले के रूप में सहेजें')}
              </ThreeDButton>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
