import React, { useState } from 'react';
import {
  Smartphone,
  ShieldCheck,
  AlertTriangle,
  CheckSquare,
  Square,
  QrCode,
  ArrowRight,
  Info,
  PhoneCall,
  CheckCircle2,
  BookmarkPlus,
  Shield,
} from 'lucide-react';
import {
  analyzeUpiScenario,
  UPI_DEMO_SCENARIOS,
  BEFORE_YOU_PAY_CHECKLIST,
} from '../../services/upiEngine';
import { UpiSafetyCheck, IncidentRecord } from '../../types';
import { RiskBadge } from '../common/RiskBadge';
import { RiskGauge3D } from '../3d/RiskGauge3D';
import { HolographicPanel } from '../3d/HolographicPanel';
import { DepthCard } from '../3d/DepthCard';
import { ThreeDButton } from '../3d/ThreeDButton';
import { FinShieldSecurePay } from './FinShieldSecurePay';

interface UpiSafetyModuleProps {
  onSaveAsIncident: (incident: Omit<IncidentRecord, 'id' | 'caseNumber' | 'createdAt' | 'updatedAt' | 'notes'>) => void;
}

export const UpiSafetyModule: React.FC<UpiSafetyModuleProps> = ({
  onSaveAsIncident,
}) => {
  const [activeView, setActiveView] = useState<'secure-pay' | 'collect-defense'>('secure-pay');
  const [selectedScenarioId, setSelectedScenarioId] = useState(UPI_DEMO_SCENARIOS[0].id);
  const [scenarioInput, setScenarioInput] = useState(UPI_DEMO_SCENARIOS[0].promptText);
  const [safetyCheck, setSafetyCheck] = useState<UpiSafetyCheck | null>(
    analyzeUpiScenario(UPI_DEMO_SCENARIOS[0].promptText)
  );
  const [checkedRules, setCheckedRules] = useState<Record<string, boolean>>({});
  const [savedSuccess, setSavedSuccess] = useState(false);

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

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-800/80 pb-5">
        <div>
          <h2 className="text-2xl sm:text-3xl font-black text-white flex items-center gap-3">
            <Smartphone className="h-7 w-7 text-cyan-400" />
            <span>FinShield Secure Pay &amp; UPI Payment Safety</span>
          </h2>
          <p className="text-sm sm:text-base text-slate-300 mt-1.5 leading-relaxed">
            AI-powered UPI QR verification, pre-payment risk firewall, and defense against fake collect requests &amp; PIN traps.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <span className="text-xs sm:text-sm font-mono text-cyan-300 bg-cyan-950/60 border border-cyan-500/40 px-3.5 py-1.5 rounded-xl font-semibold shadow-sm">
            National Cyber Helpline 1930 Ready
          </span>
        </div>
      </div>

      {/* Mode Switcher: Secure Pay vs Reverse Collect Defense */}
      <div className="flex flex-wrap items-center gap-2 p-1.5 rounded-2xl border border-slate-800 bg-[#060c1d] w-fit">
        <button
          type="button"
          onClick={() => setActiveView('secure-pay')}
          className={`flex items-center gap-2 rounded-xl px-4 py-2.5 text-xs sm:text-sm font-bold transition-all cursor-pointer ${
            activeView === 'secure-pay'
              ? 'bg-gradient-to-r from-cyan-500 to-blue-600 text-slate-950 shadow-lg'
              : 'text-slate-300 hover:text-white'
          }`}
        >
          <Shield className="h-4 w-4" />
          <span>FinShield Secure Pay (QR &amp; UPI Protection)</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveView('collect-defense')}
          className={`flex items-center gap-2 rounded-xl px-4 py-2.5 text-xs sm:text-sm font-bold transition-all cursor-pointer ${
            activeView === 'collect-defense'
              ? 'bg-gradient-to-r from-cyan-500 to-purple-600 text-white shadow-lg'
              : 'text-slate-300 hover:text-white'
          }`}
        >
          <QrCode className="h-4 w-4" />
          <span>Scam Scenario Lab &amp; Safety Checklist</span>
        </button>
      </div>

      {activeView === 'secure-pay' ? (
        <FinShieldSecurePay onSaveAsIncident={onSaveAsIncident} />
      ) : (
        <div className="space-y-8">
      {/* The Fundamental Golden Law of UPI */}
      <div className="rounded-2xl border border-cyan-500/40 bg-gradient-to-r from-cyan-950/40 via-[#0a1836] to-purple-950/40 p-5 sm:p-6 shadow-xl">
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-cyan-500/20 text-cyan-400 border border-cyan-500/40 shadow-inner">
              <QrCode className="h-7 w-7" />
            </div>
            <div>
              <div className="text-xs sm:text-sm font-mono uppercase tracking-widest text-cyan-400 font-bold">
                The Non-Negotiable Rule of UPI
              </div>
              <h3 className="text-lg sm:text-xl font-black text-white mt-0.5 tracking-tight">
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
              className={`rounded-xl border p-4 text-left transition-all cursor-pointer ${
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
          className="lg:col-span-2"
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
                className="w-full rounded-xl border border-slate-700 bg-[#050a17] p-4 text-base text-slate-100 placeholder-slate-500 focus:border-cyan-500 focus:outline-none font-sans leading-relaxed shadow-inner"
              />

              <div className="flex justify-end">
                <ThreeDButton
                  variant="primary"
                  size="md"
                  onClick={handleAnalyzeCustom}
                >
                  Verify Payment Safety
                </ThreeDButton>
              </div>
            </div>

            {/* Assessment Result with 3D Risk Gauge */}
            {safetyCheck && (
              <div className="rounded-2xl border border-slate-800 bg-[#060c1d] p-6 space-y-6">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-6 items-center">
                  <div className="flex justify-center sm:justify-start">
                    <RiskGauge3D
                      score={safetyCheck.riskScore}
                      level={safetyCheck.riskCategory}
                      size={180}
                      label="Transaction Threat"
                    />
                  </div>

                  <div className="sm:col-span-2 space-y-2 text-left">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-mono font-bold text-slate-400 uppercase">
                        Matched Vector:
                      </span>
                      <span className="text-sm font-bold text-rose-400">
                        {safetyCheck.signalsFound[0]?.title || 'Custom Scenario'}
                      </span>
                    </div>

                    <h4 className="text-lg sm:text-xl font-bold text-white tracking-tight">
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
                        <div>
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
                    <div>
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
