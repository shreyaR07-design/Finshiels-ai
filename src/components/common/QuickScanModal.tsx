import React, { useState } from 'react';
import { X, Shield, Sparkles, AlertCircle, RefreshCw, BookmarkPlus } from 'lucide-react';
import { analyzeScamMessage } from '../../services/api';
import { scanUrlSafety } from '../../services/urlEngine';
import { IncidentRecord, ScamAnalysisResult } from '../../types';
import { RiskBadge } from './RiskBadge';
import { ThreeDButton } from '../3d/ThreeDButton';

interface QuickScanModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSaveIncident: (incident: Omit<IncidentRecord, 'id' | 'caseNumber' | 'createdAt' | 'updatedAt' | 'notes'>) => void;
}

export const QuickScanModal: React.FC<QuickScanModalProps> = ({
  isOpen,
  onClose,
  onSaveIncident,
}) => {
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
        const urlOutcome = scanUrlSafety(inputValue);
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
            summary: `Domain ${res.domain}: ${res.indicators.map((i) => i.name).join(', ')}`,
            detectedIndicators: res.indicators.map((i) => ({
              category: i.name,
              flaggedText: res.domain,
              explanation: i.detail,
              severity: i.level === 'danger' ? 'Critical' : i.level === 'warning' ? 'High' : 'Low',
            })),
            recommendedActions: res.recommendedActions,
            safeToEngage: res.safeToVisit,
            scamTypeDetected: res.brandImpersonation ? `Phishing: ${res.brandImpersonation}` : 'Suspicious URL',
            aiPowered: false,
            timestamp: new Date().toISOString(),
            sourceText: inputValue,
          });
        } else {
          setResult(null);
          setErrorMsg(urlOutcome.error || 'Please enter a valid http:// or https:// URL.');
        }
      }
    } catch (e: any) {
      console.error(e);
      setResult(null);
      setErrorMsg(e?.message || 'Unable to complete quick scan. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const handleSaveAsIncident = () => {
    if (!result) return;
    onSaveIncident({
      title: result.scamTypeDetected || 'Quick Triage Case',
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
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md animate-in fade-in duration-150">
      <div className="w-full max-w-xl rounded-2xl border border-cyan-500/40 bg-[#0c1427] p-6 shadow-2xl space-y-5">
        <div className="flex items-center justify-between pb-3 border-b border-slate-800">
          <div className="flex items-center gap-3">
            <Shield className="h-6 w-6 text-cyan-400" />
            <h3 className="text-lg font-bold text-white">Instant Cyber Threat Scanner</h3>
          </div>
          <button
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Tab switch */}
        <div className="flex rounded-xl bg-slate-900 p-1.5 border border-slate-800 text-sm font-semibold">
          <button
            onClick={() => {
              setScanType('message');
              setResult(null);
            }}
            className={`flex-1 py-2 rounded-lg transition-colors cursor-pointer ${
              scanType === 'message'
                ? 'bg-cyan-500 text-slate-950 font-bold shadow-md'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            Suspicious Message / SMS
          </button>
          <button
            onClick={() => {
              setScanType('url');
              setResult(null);
            }}
            className={`flex-1 py-2 rounded-lg transition-colors cursor-pointer ${
              scanType === 'url'
                ? 'bg-cyan-500 text-slate-950 font-bold shadow-md'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            Payment URL / Link
          </button>
        </div>

        <div>
          <textarea
            rows={4}
            value={inputValue}
            onChange={(e) => setInputValue(e.target.value)}
            placeholder={
              scanType === 'message'
                ? 'Paste suspicious SMS, Telegram message, or payment offer...'
                : 'Enter suspicious web link (e.g. http://sbi-online-kyc.xyz)...'
            }
            className="w-full rounded-xl border border-slate-700 bg-[#060a14] p-4 text-sm sm:text-base text-white placeholder-slate-500 focus:border-cyan-500 focus:outline-none leading-relaxed font-sans"
          />
        </div>

        <div className="flex justify-end gap-3">
          <button
            onClick={onClose}
            className="rounded-xl border border-slate-700 px-4 py-2 text-sm font-semibold text-slate-300 hover:text-white transition-colors cursor-pointer"
          >
            Cancel
          </button>

          <ThreeDButton
            variant="primary"
            size="md"
            onClick={handleScan}
            disabled={loading || !inputValue.trim()}
            loading={loading}
            icon={<Sparkles className="h-4 w-4" />}
          >
            Run Instant Triage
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
              <div className="flex items-center gap-2">
                <RiskBadge level={result.riskCategory} score={result.riskScore} size="md" />
                <span
                  className={`rounded-md border px-2 py-0.5 text-[11px] font-mono font-semibold ${
                    result.aiPowered
                      ? 'border-purple-500/40 bg-purple-950/60 text-purple-200'
                      : 'border-cyan-500/40 bg-cyan-950/50 text-cyan-200'
                  }`}
                >
                  {result.aiPowered
                    ? `AI Model${result.modelName ? `: ${result.modelName}` : ''}`
                    : `Rule-Based Analysis`}
                </span>
              </div>
              <span className="text-xs sm:text-sm font-mono font-bold text-cyan-300">
                {result.scamTypeDetected}
              </span>
            </div>
            <p className="text-xs sm:text-sm text-slate-200 leading-relaxed">{result.summary}</p>

            <div className="flex justify-end pt-2 border-t border-slate-800">
              <ThreeDButton
                variant={saved ? 'success' : 'secondary'}
                size="sm"
                onClick={handleSaveAsIncident}
                disabled={saved}
                icon={<BookmarkPlus className="h-4 w-4" />}
              >
                {saved ? 'Saved to Incidents ✓' : 'Save as Incident Case'}
              </ThreeDButton>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
