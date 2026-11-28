import React, { useState } from 'react';
import {
  GlobeLock,
  Search,
  ShieldCheck,
  AlertOctagon,
  AlertTriangle,
  BookmarkPlus,
  ExternalLink,
  ShieldAlert,
  Info,
  CheckCircle2,
  Lock,
  Unlock,
} from 'lucide-react';
import { scanUrlSafety, SAMPLE_URLS } from '../../services/urlEngine';
import { UrlScanResult, IncidentRecord } from '../../types';
import { RiskBadge } from '../common/RiskBadge';
import { RiskGauge3D } from '../3d/RiskGauge3D';
import { HolographicPanel } from '../3d/HolographicPanel';
import { DepthCard } from '../3d/DepthCard';
import { ThreeDButton } from '../3d/ThreeDButton';

interface UrlScannerModuleProps {
  onSaveAsIncident: (incident: Omit<IncidentRecord, 'id' | 'caseNumber' | 'createdAt' | 'updatedAt' | 'notes'>) => void;
}

export const UrlScannerModule: React.FC<UrlScannerModuleProps> = ({
  onSaveAsIncident,
}) => {
  const [urlInput, setUrlInput] = useState(SAMPLE_URLS[0].url);
  const [scanning, setScanning] = useState(false);
  const [result, setResult] = useState<UrlScanResult | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [savedSuccess, setSavedSuccess] = useState(false);

  const handleScan = () => {
    setErrorMessage(null);
    setSavedSuccess(false);
    if (!urlInput.trim()) {
      setErrorMessage('Please provide a URL to analyze.');
      return;
    }

    setScanning(true);
    setTimeout(() => {
      const scanOutcome = scanUrlSafety(urlInput);
      if (!scanOutcome.valid || !scanOutcome.result) {
        setErrorMessage(scanOutcome.error || 'Failed to parse URL.');
        setResult(null);
      } else {
        setResult(scanOutcome.result);
      }
      setScanning(false);
    }, 450);
  };

  const handleSaveIncident = () => {
    if (!result) return;
    onSaveAsIncident({
      title: result.brandImpersonation
        ? `Phishing Domain Impersonating ${result.brandImpersonation}`
        : `Deceptive URL: ${result.domain}`,
      source: 'URL Scanner',
      riskLevel: result.riskCategory,
      riskScore: result.riskScore,
      status: 'New',
      summary: `Target URL "${result.url}" scored ${result.riskScore}/100. Evaluated domain "${result.domain}" with ${result.indicators.filter((i) => i.level !== 'safe').length} active security warnings.`,
      rawDataSnippet: `URL: ${result.url}\nDomain: ${result.domain}\nHTTPS: ${result.isHttps ? 'Yes' : 'No'}\nIndicators:\n${result.indicators.map((i) => `${i.name} [${i.level}]: ${i.detail}`).join('\n')}`,
      detectedIndicators: result.indicators.map((i) => `${i.name} (${i.level})`),
      recommendedActions: result.recommendedActions,
    });
    setSavedSuccess(true);
  };

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-800/80 pb-5">
        <div className="min-w-0">
          <h2 className="text-xl sm:text-3xl font-black text-white flex items-start sm:items-center gap-2.5 sm:gap-3">
            <GlobeLock className="h-6 w-6 sm:h-7 sm:w-7 text-cyan-400 shrink-0 mt-0.5 sm:mt-0" />
            <span>URL Phishing &amp; Domain Impersonation Scanner</span>
          </h2>
          <p className="text-sm sm:text-base text-slate-300 mt-1.5 leading-relaxed">
            Structural syntax auditing, brand typosquatting, high-risk TLD checks, and spoofing indicators.
          </p>
        </div>

        <span className="self-start sm:self-auto text-xs sm:text-sm font-mono text-cyan-300 bg-cyan-950/60 border border-cyan-500/40 px-3.5 py-1.5 rounded-xl font-semibold shadow-sm shrink-0">
          Passive Heuristic Sandbox
        </span>
      </div>

      {/* Preset Fictional URLs */}
      <div>
        <label className="block text-xs sm:text-sm font-bold uppercase tracking-wider text-slate-300 mb-3">
          Test Sample Deceptive URLs (Click to test):
        </label>
        <div className="flex flex-wrap gap-2.5">
          {SAMPLE_URLS.map((sample, idx) => (
            <button
              key={idx}
              onClick={() => {
                setUrlInput(sample.url);
                setResult(null);
                setErrorMessage(null);
                setSavedSuccess(false);
              }}
              className="min-h-[44px] sm:min-h-[38px] rounded-xl border border-slate-800 bg-[#0c1427]/90 px-3.5 py-2 text-xs sm:text-sm text-slate-200 hover:border-cyan-500/50 hover:bg-[#112040] hover:text-white transition-all text-left cursor-pointer font-medium [overflow-wrap:anywhere]"
            >
              {sample.label}
            </button>
          ))}
        </div>
      </div>

      {/* URL Input Holographic Panel */}
      <HolographicPanel
        title="URL Target Ingestion"
        subtitle="Audits structural characteristics without executing remote code"
        icon={<GlobeLock className="h-5 w-5 text-cyan-400" />}
        glow="cyan"
      >
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row items-center gap-3">
            <div className="relative flex-1 w-full">
              <Search className="absolute left-4 top-3.5 h-5 w-5 text-slate-400" />
              <input
                type="text"
                value={urlInput}
                onChange={(e) => {
                  setUrlInput(e.target.value);
                  setResult(null);
                  if (errorMessage) setErrorMessage(null);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !scanning) {
                    handleScan();
                  }
                }}
                placeholder="https://example.com/login?token=..."
                className="w-full min-w-0 min-h-[46px] rounded-xl border border-slate-700 bg-[#050a17] pl-12 pr-4 py-3 text-base text-slate-100 placeholder-slate-500 focus:border-cyan-500 focus:outline-none font-mono"
              />
            </div>

            <ThreeDButton
              variant="primary"
              size="md"
              onClick={handleScan}
              disabled={scanning}
              loading={scanning}
              icon={<Search className="h-5 w-5" />}
              className="w-full sm:w-auto"
            >
              Scan URL Safety
            </ThreeDButton>
          </div>

          {errorMessage && (
            <div className="rounded-xl border border-rose-500/40 bg-rose-950/40 p-3.5 text-sm text-rose-300">
              {errorMessage}
            </div>
          )}

          <div className="text-xs sm:text-sm text-slate-400 flex items-center gap-2">
            <Info className="h-4 w-4 text-cyan-400 shrink-0" />
            <span>Inspection is 100% passive: FinShield analyzes lexical entropy and typosquatting tokens without loading remote JavaScript.</span>
          </div>
        </div>
      </HolographicPanel>

      {/* Scan Results Display with 3D Risk Gauge */}
      {result && (
        <HolographicPanel
          title="Domain Threat Profile & Lexical Analysis"
          subtitle={`Evaluated: ${result.domain}`}
          glow={result.riskCategory === 'Critical' || result.riskCategory === 'High' ? 'rose' : 'emerald'}
          headerAction={
            <ThreeDButton
              variant={savedSuccess ? 'success' : 'secondary'}
              size="sm"
              icon={<BookmarkPlus className="h-4 w-4" />}
              onClick={handleSaveIncident}
              disabled={savedSuccess}
            >
              {savedSuccess ? 'Logged ✓' : 'Save to Incident Center'}
            </ThreeDButton>
          }
        >
          <div className="space-y-8">
            {/* Top Split: 3D Gauge on Left, Domain Details on Right */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 pb-6 border-b border-slate-800">
              <div className="rounded-2xl border border-slate-800 bg-[#060c1d] p-6 flex flex-col items-center justify-center text-center space-y-3">
                <span className="text-xs font-mono uppercase tracking-wider text-slate-400 font-bold">
                  Phishing Threat Score
                </span>

                <RiskGauge3D
                  score={result.riskScore}
                  level={result.riskCategory}
                  size={200}
                  label="Domain Risk"
                />

                <div className="text-sm sm:text-base font-bold text-white pt-2">
                  {result.riskCategory} Threat Level
                </div>
              </div>

              <div className="lg:col-span-2 min-w-0 space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-3.5 min-w-0">
                    <span className="text-xs font-mono text-slate-400 uppercase font-bold">Protocol</span>
                    <div className="text-base sm:text-lg font-bold text-white flex items-center gap-2 mt-1">
                      {result.isHttps ? (
                        <>
                          <Lock className="h-4 w-4 text-emerald-400 shrink-0" />
                          <span className="text-emerald-400">HTTPS Valid</span>
                        </>
                      ) : (
                        <>
                          <Unlock className="h-4 w-4 text-rose-400 shrink-0" />
                          <span className="text-rose-400">Insecure HTTP</span>
                        </>
                      )}
                    </div>
                  </div>

                  <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-3.5 min-w-0">
                    <span className="text-xs font-mono text-slate-400 uppercase font-bold">Top-Level Domain</span>
                    <div className="text-base sm:text-lg font-bold text-cyan-400 font-mono mt-1 break-all">
                      .{result.domain.split('.').pop() || 'com'}
                    </div>
                  </div>

                  <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-3.5 min-w-0">
                    <span className="text-xs font-mono text-slate-400 uppercase font-bold">Brand Target</span>
                    <div className="text-base sm:text-lg font-bold text-amber-400 mt-1 break-words">
                      {result.brandImpersonation || 'None Detected'}
                    </div>
                  </div>
                </div>

                <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-4 font-mono text-xs sm:text-sm text-slate-200 [overflow-wrap:anywhere] leading-relaxed">
                  <span className="text-cyan-400 font-bold block mb-1">Target URL String:</span>
                  {result.url}
                </div>
              </div>
            </div>

            {/* Security Indicators with DepthCards */}
            <div className="space-y-4">
              <h4 className="text-sm sm:text-base font-bold uppercase tracking-wider text-slate-300">
                Structural & Syntactic Indicators ({result.indicators.length})
              </h4>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {result.indicators.map((ind, idx) => (
                  <DepthCard
                    key={idx}
                    glow={
                      ind.level === 'danger'
                        ? 'rose'
                        : ind.level === 'warning'
                        ? 'amber'
                        : 'emerald'
                    }
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 mb-2 min-w-0">
                      <span className="text-sm sm:text-base font-bold text-white min-w-0 [overflow-wrap:anywhere]">{ind.name}</span>
                      <span
                        className={`shrink-0 px-2.5 py-0.5 rounded-full text-xs font-mono font-bold uppercase border ${
                          ind.level === 'danger'
                            ? 'bg-rose-950/80 text-rose-300 border-rose-500/40'
                            : ind.level === 'warning'
                            ? 'bg-amber-950/80 text-amber-300 border-amber-500/40'
                            : 'bg-emerald-950/80 text-emerald-300 border-emerald-500/40'
                        }`}
                      >
                        {ind.level}
                      </span>
                    </div>
                    <p className="text-xs sm:text-sm text-slate-300 leading-relaxed [overflow-wrap:anywhere]">{ind.detail}</p>
                  </DepthCard>
                ))}
              </div>
            </div>

            {/* Recommendations */}
            <div className="space-y-3 pt-2">
              <h4 className="text-sm sm:text-base font-bold uppercase tracking-wider text-slate-300 flex items-center gap-2">
                <ShieldCheck className="h-5 w-5 text-emerald-400" />
                <span>Recommended Defense Measures</span>
              </h4>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {result.recommendedActions.map((action, i) => (
                  <div
                    key={i}
                    className="flex items-start gap-3 rounded-xl border border-slate-800 bg-slate-900/60 p-4 text-xs sm:text-sm text-slate-200"
                  >
                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-cyan-950 text-cyan-300 font-mono text-xs font-bold border border-cyan-500/30">
                      {i + 1}
                    </span>
                    <span className="leading-relaxed">{action}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </HolographicPanel>
      )}
    </div>
  );
};
