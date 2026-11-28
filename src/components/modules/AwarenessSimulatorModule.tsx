import React, { useState, useEffect } from 'react';
import {
  GraduationCap,
  Award,
  CheckCircle2,
  XCircle,
  HelpCircle,
  ArrowRight,
  RotateCcw,
  Sparkles,
  ShieldAlert,
  Flame,
  Lightbulb,
  Target,
  Trophy,
  Zap,
} from 'lucide-react';
import { SimulatorScenario, SimulatorOption } from '../../types';
import { getSimulatorProgress, saveSimulatorProgress } from '../../services/storage';
import { HolographicPanel } from '../3d/HolographicPanel';
import { DepthCard } from '../3d/DepthCard';
import { ThreeDButton } from '../3d/ThreeDButton';
import { RiskGauge3D } from '../3d/RiskGauge3D';

export const SIMULATOR_SCENARIOS: SimulatorScenario[] = [
  {
    id: 'sim-1',
    title: 'Marketplace Buyer "Scan to Receive" Offer',
    category: 'UPI Fraud',
    difficulty: 'Beginner',
    senderInfo: 'WhatsApp contact claiming to be an Army Officer',
    metadata: {
      channel: 'WhatsApp Chat',
      claimedEntity: 'Military Defense Cantonment Buyer',
      urgencyTime: 'Immediate booking',
    },
    scenarioText:
      'You listed a study table for ₹4,500. A buyer messages immediately without haggling and sends a QR code: "I am deployed at the base, so my driver will pick it up tomorrow. Just scan this QR code on Google Pay or PhonePe and enter your UPI PIN to claim the ₹4,500 advance deposit right now."',
    options: [
      {
        id: 'opt-1a',
        label: 'Scan the QR code and enter UPI PIN since he has an Army badge photo.',
        isCorrect: false,
        feedback: 'CRITICAL FAILURE: Entering a UPI PIN always debits funds from your account. Scanning a QR code places you in the payer seat, draining ₹4,500.',
        riskImpact: 'Compromised',
      },
      {
        id: 'opt-1b',
        label: 'Refuse to scan any QR code. State that receiving money on UPI only requires sharing your UPI ID/number, never a PIN.',
        isCorrect: true,
        feedback: 'EXCELLENT DEFENSE: Perfect adherence to UPI architecture. Receiving funds requires zero action or PIN entry from the recipient.',
        riskImpact: 'Safe',
      },
      {
        id: 'opt-1c',
        label: 'Ask him to send half the money via QR first to test.',
        isCorrect: false,
        feedback: 'INSECURE: Even testing with a lower amount will still debit your bank account when you enter your UPI PIN.',
        riskImpact: 'High Risk',
      },
    ],
    lessonOutcome: 'Receiving money via UPI is 100% passive. A PIN is strictly an outbound signature.',
    keyRule: 'Rule #1: Never type your UPI PIN to receive funds.',
  },
  {
    id: 'sim-2',
    title: 'Bank KYC Deactivation Panic SMS',
    category: 'Phishing Message',
    difficulty: 'Beginner',
    senderInfo: 'SMS from sender "VM-HDFCBK-ALERT"',
    metadata: {
      channel: 'SMS Alert',
      claimedEntity: 'HDFC NetBanking Security Desk',
      urgencyTime: '2 hours before block',
    },
    scenarioText:
      'You receive an SMS: "Dear Customer, your NetBanking access is frozen due to pending PAN/KYC linking. Click http://hdfc-bank-kyc-update.xyz to submit your Aadhaar, NetBanking password and OTP to unblock immediately."',
    options: [
      {
        id: 'opt-2a',
        label: 'Click the link and submit your login details quickly before your card is frozen.',
        isCorrect: false,
        feedback: 'CRITICAL COMPROMISE: http://hdfc-bank-kyc-update.xyz is a credential-harvesting phishing domain using an unauthorized .xyz TLD. Attackers will hijack your banking session.',
        riskImpact: 'Compromised',
      },
      {
        id: 'opt-2b',
        label: 'Ignore the link. Open your official bank app directly from your phone to check account status, and report the SMS to phishing@hdfcbank.com.',
        isCorrect: true,
        feedback: 'CORRECT DEFENSIVE ACTION: Always navigate out-of-band to official apps. Banks never send third-party .xyz links for KYC.',
        riskImpact: 'Safe',
      },
      {
        id: 'opt-2c',
        label: 'Reply to the SMS asking why your account is blocked.',
        isCorrect: false,
        feedback: 'INEFFECTIVE: Automated bulk smishing numbers do not respond or may confirm your active mobile number for further targeted attacks.',
        riskImpact: 'High Risk',
      },
    ],
    lessonOutcome: 'Phishing links exploit artificial urgency. Always authenticate account status via verified apps.',
    keyRule: 'Rule #2: Never click SMS links for banking verification.',
  },
  {
    id: 'sim-3',
    title: 'Digital Arrest / Cyber Crime Police Video Extortion',
    category: 'Impersonation Call',
    difficulty: 'Intermediate',
    senderInfo: 'Skype/WhatsApp Video Call from "DCP Crime Branch"',
    metadata: {
      channel: 'WhatsApp Video Call',
      claimedEntity: 'CBI / Delhi Police Cyber Cell',
      urgencyTime: 'Immediate arrest warrant',
    },
    scenarioText:
      'You receive a video call showing an officer in front of a police backdrop. He states that a FedEx parcel sent in your name to Cambodia containing passports and narcotics has been seized. To avoid immediate physical arrest, he orders you to transfer your liquid savings into a "Reserve Bank Verification Escrow Account" for forensic clearance.',
    options: [
      {
        id: 'opt-3a',
        label: 'Transfer ₹50,000 to the escrow account immediately to prove your innocence and prevent jail.',
        isCorrect: false,
        feedback: 'EXTREME FINANCIAL LOSS: "Digital Arrest" is an elaborate fiction. Indian police, CBI, or courts never conduct arrests over Skype or demand money transfers for verification.',
        riskImpact: 'Compromised',
      },
      {
        id: 'opt-3b',
        label: 'Immediately disconnect the call. Do not transfer any funds. Dial 1930 and report the call to the nearest local police station.',
        isCorrect: true,
        feedback: 'OUTSTANDING COMPOSURE: Disconnecting isolates the extortionist. Indian law enforcement never accepts or demands funds to clear criminal allegations.',
        riskImpact: 'Safe',
      },
      {
        id: 'opt-3c',
        label: 'Ask for the officer’s badge ID and promise to pay tomorrow.',
        isCorrect: false,
        feedback: 'DANGEROUS: Scammers fabricate fake police IDs, forged warrants, and simulated court seals. Continuing communication increases psychological coercion.',
        riskImpact: 'High Risk',
      },
    ],
    lessonOutcome: 'No law enforcement agency conducts trials, arrests, or escrow audits via video call.',
    keyRule: 'Rule #3: "Digital Arrest" is 100% fake. Disconnect and report to 1930.',
  },
  {
    id: 'sim-4',
    title: 'Electricity Bill Disconnection 9:30 PM Threat',
    category: 'Phishing Message',
    difficulty: 'Intermediate',
    senderInfo: 'Personal mobile number SMS (98112-XXXXX)',
    metadata: {
      channel: 'SMS Alert',
      claimedEntity: 'State Electricity Supply Board',
      urgencyTime: 'Power cut tonight at 9:30 PM',
    },
    scenarioText:
      'At 7:00 PM, an SMS states: "Dear consumer, your electricity will be disconnected tonight at 9:30 PM because your last payment did not update. Call officer R.K. Sharma at 98112-99812 to pay ₹10 update fee via APK app."',
    options: [
      {
        id: 'opt-4a',
        label: 'Call the number and install the support APK file sent by the officer.',
        isCorrect: false,
        feedback: 'DEVICE HIJACKING: The APK file is a remote-access trojan (RAT) that reads your SMS OTPs and drains your bank accounts silently.',
        riskImpact: 'Compromised',
      },
      {
        id: 'opt-4b',
        label: 'Verify your electricity bill status independently on your state power board portal or via your official consumer ID on payment apps.',
        isCorrect: true,
        feedback: 'PERFECT SECURITY HYGIENE: Utility companies send notices through registered headers with your consumer account number, never from personal mobile numbers.',
        riskImpact: 'Safe',
      },
      {
        id: 'opt-4c',
        label: 'Pay ₹10 quickly just in case the power goes off.',
        isCorrect: false,
        feedback: 'HIGH RISK: The ₹10 payment gateway is a spoofed credential stealer designed to capture your debit card CVV and OTP.',
        riskImpact: 'High Risk',
      },
    ],
    lessonOutcome: 'Utility notices never originate from 10-digit personal mobile numbers or mandate APK downloads.',
    keyRule: 'Rule #4: Never install APK files sent via WhatsApp or SMS.',
  },
];

export const AwarenessSimulatorModule: React.FC = () => {
  const [currentScenarioIndex, setCurrentScenarioIndex] = useState(0);
  const [selectedDifficulty, setSelectedDifficulty] = useState<string>('All');
  const [selectedOptionId, setSelectedOptionId] = useState<string | null>(null);
  const [showFeedback, setShowFeedback] = useState(false);
  const [userScore, setUserScore] = useState(0);
  const [completedScenarios, setCompletedScenarios] = useState<string[]>([]);
  const [answersLog, setAnswersLog] = useState<Record<string, string>>({});

  const computeScoreFromAnswers = (answers: Record<string, string>): number => {
    let total = 0;
    for (const scen of SIMULATOR_SCENARIOS) {
      const chosenId = answers[scen.id];
      if (!chosenId) continue;
      const opt = scen.options.find((o) => o.id === chosenId);
      if (opt?.isCorrect) {
        total += 25;
      }
    }
    return Math.min(total, 100);
  };

  useEffect(() => {
    const progress = getSimulatorProgress();
    const validAnswers = progress.answers || {};
    const validCompleted = Array.from(
      new Set(
        (progress.completedScenarioIds || []).filter((id) =>
          SIMULATOR_SCENARIOS.some((s) => s.id === id)
        )
      )
    );
    const computedScore = computeScoreFromAnswers(validAnswers);
    setUserScore(computedScore);
    setCompletedScenarios(validCompleted);
    setAnswersLog(validAnswers);
    const firstScen = SIMULATOR_SCENARIOS[0];
    if (firstScen && validAnswers[firstScen.id]) {
      setSelectedOptionId(validAnswers[firstScen.id]);
      setShowFeedback(true);
    }
  }, []);

  const filteredScenarios = SIMULATOR_SCENARIOS.filter(
    (s) => selectedDifficulty === 'All' || s.difficulty === selectedDifficulty
  );

  const safeCurrentIndex = Math.min(currentScenarioIndex, Math.max(0, filteredScenarios.length - 1));
  const currentScenario = filteredScenarios[safeCurrentIndex] || SIMULATOR_SCENARIOS[0];

  const syncScenarioSelection = (scen: SimulatorScenario | undefined, answers: Record<string, string>) => {
    const existingChoice = scen ? answers[scen.id] : undefined;
    setSelectedOptionId(existingChoice || null);
    setShowFeedback(Boolean(existingChoice));
  };

  const handleSelectOption = (option: SimulatorOption) => {
    if (showFeedback || answersLog[currentScenario.id]) return;
    setSelectedOptionId(option.id);
    setShowFeedback(true);

    const newAnswers = { ...answersLog, [currentScenario.id]: option.id };
    const newCompleted = Array.from(new Set([...completedScenarios, currentScenario.id]));
    const newScore = computeScoreFromAnswers(newAnswers);

    setUserScore(newScore);
    setCompletedScenarios(newCompleted);
    setAnswersLog(newAnswers);

    saveSimulatorProgress({
      completedScenarioIds: newCompleted,
      score: newScore,
      answers: newAnswers,
    });
  };

  const handleNext = () => {
    if (safeCurrentIndex < filteredScenarios.length - 1) {
      const nextIdx = safeCurrentIndex + 1;
      setCurrentScenarioIndex(nextIdx);
      syncScenarioSelection(filteredScenarios[nextIdx], answersLog);
    }
  };

  const handleReset = () => {
    setCurrentScenarioIndex(0);
    setSelectedOptionId(null);
    setShowFeedback(false);
    setUserScore(0);
    setCompletedScenarios([]);
    setAnswersLog({});
    saveSimulatorProgress({
      completedScenarioIds: [],
      score: 0,
      answers: {},
    });
  };

  const selectedOption = currentScenario.options.find((o) => o.id === selectedOptionId);

  return (
    <div className="space-y-8 max-w-5xl mx-auto min-w-0">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-800/80 pb-5">
        <div className="min-w-0">
          <h2 className="text-xl sm:text-3xl font-black text-white flex items-start sm:items-center gap-2.5 sm:gap-3">
            <GraduationCap className="h-6 w-6 sm:h-7 sm:w-7 text-cyan-400 shrink-0 mt-0.5 sm:mt-0" />
            <span>Scam Awareness &amp; Cyber Defense Simulator</span>
          </h2>
          <p className="text-sm sm:text-base text-slate-300 mt-1.5 leading-relaxed">
            Test and sharpen your fraud intuition in interactive simulated attack scenarios.
          </p>
        </div>

        <button
          type="button"
          onClick={handleReset}
          className="self-start sm:self-auto min-h-[44px] sm:min-h-0 flex items-center gap-2 rounded-xl border border-slate-700 bg-slate-800 px-4 py-2 text-xs sm:text-sm font-semibold text-slate-300 hover:text-white transition-colors cursor-pointer shrink-0"
        >
          <RotateCcw className="h-4 w-4" />
          <span>Reset Progress</span>
        </button>
      </div>

      {/* Difficulty Filter Tabs & Scenario Level Selectors */}
      <div className="flex flex-wrap items-center justify-between gap-3 sm:gap-4">
        <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-slate-800 bg-[#0c1427] p-1.5 text-xs sm:text-sm w-full sm:w-auto">
          {(['All', 'Beginner', 'Intermediate'] as const).map((diff) => (
            <button
              key={diff}
              type="button"
              onClick={() => {
                setSelectedDifficulty(diff);
                setCurrentScenarioIndex(0);
                const nextList = SIMULATOR_SCENARIOS.filter(
                  (s) => diff === 'All' || s.difficulty === diff
                );
                syncScenarioSelection(nextList[0], answersLog);
              }}
              className={`flex-1 sm:flex-initial min-h-[40px] px-3 sm:px-3.5 py-1.5 rounded-lg font-bold transition-all cursor-pointer ${
                selectedDifficulty === diff
                  ? 'bg-gradient-to-r from-cyan-500 to-purple-600 text-white shadow-md'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              {diff}
            </button>
          ))}
        </div>

        {/* Level Selector Pills */}
        <div className="flex flex-wrap items-center gap-2">
          {filteredScenarios.map((scen, idx) => {
            const isCompleted = completedScenarios.includes(scen.id);
            const isCurrent = idx === safeCurrentIndex;
            return (
              <button
                key={scen.id}
                onClick={() => {
                  setCurrentScenarioIndex(idx);
                  syncScenarioSelection(scen, answersLog);
                }}
                className={`min-h-[44px] min-w-[44px] sm:min-h-[38px] px-3 rounded-xl font-mono text-xs sm:text-sm font-bold transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
                  isCurrent
                    ? 'border-2 border-cyan-400 bg-cyan-950 text-cyan-300 shadow-md'
                    : isCompleted
                    ? 'border border-emerald-500/50 bg-emerald-950/40 text-emerald-400'
                    : 'border border-slate-800 bg-slate-900/60 text-slate-500 hover:text-slate-300'
                }`}
              >
                <span>#{idx + 1}</span>
                {isCompleted && <CheckCircle2 className="h-4 w-4 text-emerald-400" />}
              </button>
            );
          })}
        </div>
      </div>

      {/* Progress & Readiness Row with 3D DepthCards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <DepthCard glow="cyan">
          <span className="text-xs uppercase tracking-wider font-mono text-slate-400 font-bold">
            Simulated Defense Score
          </span>
          <div className="text-2xl sm:text-3xl font-black font-mono text-cyan-400 mt-1">
            {userScore} / 100
          </div>
          <div className="text-xs sm:text-sm text-cyan-300 font-medium mt-1">
            {userScore >= 75 ? 'Shield Master' : userScore >= 50 ? 'Vigilant Defender' : 'Novice Sentinel'}
          </div>
        </DepthCard>

        <DepthCard glow="emerald">
          <span className="text-xs uppercase tracking-wider font-mono text-slate-400 font-bold">
            Scenarios Completed
          </span>
          <div className="text-2xl sm:text-3xl font-black font-mono text-emerald-400 mt-1">
            {completedScenarios.length} / {SIMULATOR_SCENARIOS.length}
          </div>
          <div className="text-xs sm:text-sm text-emerald-300 font-medium mt-1">
            Realistic attack scenarios
          </div>
        </DepthCard>

        <DepthCard glow="purple">
          <span className="text-xs uppercase tracking-wider font-mono text-slate-400 font-bold">
            Current Scenario Level
          </span>
          <div className="text-2xl sm:text-3xl font-black font-mono text-purple-300 mt-1">
            #{safeCurrentIndex + 1}
          </div>
          <div className="text-xs sm:text-sm text-purple-300 font-medium mt-1">
            {currentScenario.category} ({currentScenario.difficulty})
          </div>
        </DepthCard>
      </div>

      {/* Active Attack Scenario Holographic Panel */}
      <HolographicPanel
        title={`Scenario #${safeCurrentIndex + 1}: ${currentScenario.title}`}
        subtitle={`Claimed Entity: ${currentScenario.metadata.claimedEntity} · Urgency: ${currentScenario.metadata.urgencyTime}`}
        icon={<Target className="h-5 w-5 text-cyan-400" />}
        glow="cyan"
      >
        <div className="space-y-6">
          {/* Attack Scenario Narrative Text */}
          <div className="rounded-2xl border border-slate-700 bg-[#060c1d] p-3.5 sm:p-6 space-y-3">
            <div className="flex items-center gap-2 text-xs font-mono text-amber-400 uppercase font-bold">
              <span>Attack Simulation In Progress:</span>
            </div>
            <p className="text-sm sm:text-lg text-slate-100 leading-relaxed font-sans font-medium [overflow-wrap:anywhere]">
              "{currentScenario.scenarioText}"
            </p>
          </div>

          {/* Interactive Response Options */}
          <div className="space-y-3">
            <label className="block text-xs sm:text-sm font-bold uppercase tracking-wider text-slate-300">
              Select Your Defensive Response:
            </label>

            {currentScenario.options.map((option) => {
              const isSelected = selectedOptionId === option.id;
              let optionStyle = 'border-slate-800 bg-slate-900/70 text-slate-200 hover:border-slate-700 hover:bg-slate-800/80';

              if (showFeedback) {
                if (option.isCorrect) {
                  optionStyle = 'border-emerald-500 bg-emerald-950/40 text-emerald-200 shadow-md shadow-emerald-500/20';
                } else if (isSelected) {
                  optionStyle = 'border-rose-500 bg-rose-950/40 text-rose-200 shadow-md shadow-rose-500/20';
                } else {
                  optionStyle = 'border-slate-850 bg-slate-950/40 text-slate-500 opacity-60';
                }
              }

              return (
                <button
                  key={option.id}
                  disabled={showFeedback}
                  onClick={() => handleSelectOption(option)}
                  className={`w-full min-w-0 min-h-[48px] rounded-xl border p-3.5 sm:p-4 text-left transition-all cursor-pointer flex items-start gap-3 ${optionStyle}`}
                >
                  <div className="mt-0.5 shrink-0">
                    {showFeedback ? (
                      option.isCorrect ? (
                        <CheckCircle2 className="h-5 w-5 text-emerald-400" />
                      ) : isSelected ? (
                        <XCircle className="h-5 w-5 text-rose-400" />
                      ) : (
                        <span className="h-5 w-5 rounded-full border border-slate-700 inline-block" />
                      )
                    ) : (
                      <span className="h-5 w-5 rounded-full border border-slate-700 inline-block" />
                    )}
                  </div>
                  <span className="text-sm sm:text-base font-medium leading-relaxed min-w-0 [overflow-wrap:anywhere]">
                    {option.label}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Educational Feedback Outcome */}
          {showFeedback && selectedOption && (
            <div
              className={`rounded-2xl border p-3.5 sm:p-6 space-y-4 animate-in fade-in duration-200 ${
                selectedOption.isCorrect
                  ? 'border-emerald-500/50 bg-emerald-950/30 text-emerald-200'
                  : 'border-rose-500/50 bg-rose-950/30 text-rose-200'
              }`}
            >
              <div className="flex items-center gap-3">
                {selectedOption.isCorrect ? (
                  <CheckCircle2 className="h-7 w-7 text-emerald-400 shrink-0" />
                ) : (
                  <XCircle className="h-7 w-7 text-rose-400 shrink-0" />
                )}
                <div>
                  <h4 className="text-lg font-bold text-white">
                    {selectedOption.isCorrect ? 'Correct Defense Choice!' : 'Vulnerability Triggered'}
                  </h4>
                  <div className="text-xs font-mono mt-0.5">
                    Impact: {selectedOption.riskImpact}
                  </div>
                </div>
              </div>

              <p className="text-sm sm:text-base leading-relaxed bg-black/40 p-4 rounded-xl border border-white/10">
                {selectedOption.feedback}
              </p>

              <div className="rounded-xl bg-cyan-950/60 p-4 border border-cyan-500/30 text-cyan-200 text-xs sm:text-sm">
                <span className="font-bold text-cyan-300 block mb-1">Takeaway Rule:</span>
                {currentScenario.keyRule}
              </div>

              <div className="flex justify-end pt-2">
                {safeCurrentIndex < filteredScenarios.length - 1 ? (
                  <ThreeDButton variant="primary" size="md" onClick={handleNext} className="w-full sm:w-auto">
                    Next Challenge Scenario
                  </ThreeDButton>
                ) : (
                  <div className="flex flex-wrap items-center justify-end gap-3 w-full sm:w-auto">
                    <span className="text-sm font-bold text-emerald-400 font-mono">
                      All Track Scenarios Completed!
                    </span>
                    <ThreeDButton variant="primary" size="md" onClick={handleReset} className="w-full sm:w-auto">
                      Replay Simulator
                    </ThreeDButton>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </HolographicPanel>
    </div>
  );
};
