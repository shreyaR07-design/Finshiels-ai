import React, { useState } from 'react';
import {
  SlidersHorizontal,
  Cpu,
  BarChart3,
  CheckCircle2,
  AlertTriangle,
  RefreshCw,
  Search,
  Database,
  ShieldAlert,
  Sparkles,
  Info,
  Layers,
  Settings2,
  TrendingUp,
} from 'lucide-react';
import { IncidentRecord, ModelBenchmark } from '../../types';
import { BENCHMARK_EVALUATION } from '../../services/storage';
import { RiskDonutChart, AreaTrendChart } from '../common/Charts';
import { RiskBadge } from '../common/RiskBadge';
import { HolographicPanel } from '../3d/HolographicPanel';
import { DepthCard } from '../3d/DepthCard';
import { ThreeDButton } from '../3d/ThreeDButton';
import { RiskGauge3D } from '../3d/RiskGauge3D';

interface AdminIntelligenceModuleProps {
  incidents: IncidentRecord[];
}

export const AdminIntelligenceModule: React.FC<AdminIntelligenceModuleProps> = ({
  incidents,
}) => {
  const [benchmark] = useState<ModelBenchmark | null>(BENCHMARK_EVALUATION);
  const [anonymizedSearch, setAnonymizedSearch] = useState('');
  const [ruleSensitivity, setRuleSensitivity] = useState<'Standard' | 'Strict' | 'Relaxed'>('Standard');
  const [feedbackFeedbackList, setFeedbackList] = useState<
    { id: string; rule: string; type: 'True Positive' | 'False Positive'; comment: string; timestamp: string }[]
  >([
    {
      id: 'fb-1',
      rule: 'UPI Reverse PIN Detection Rule',
      type: 'True Positive',
      comment: 'Intercepted 12 marketplace QR scan traps successfully.',
      timestamp: 'Today, 11:20 AM',
    },
    {
      id: 'fb-2',
      rule: 'Z-Score Amount Outlier (> 2.5σ)',
      type: 'False Positive',
      comment: 'Flagged festive bonus payroll; adjust threshold for end-of-month corporate accounts.',
      timestamp: 'Yesterday, 04:45 PM',
    },
  ]);
  const [newFeedbackRule, setNewFeedbackRule] = useState('Urgency Phishing Rule');
  const [newFeedbackType, setNewFeedbackType] = useState<'True Positive' | 'False Positive'>('True Positive');
  const [newFeedbackComment, setNewFeedbackComment] = useState('');

  const handleAddFeedback = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newFeedbackComment.trim()) return;
    setFeedbackList([
      {
        id: `fb-${Date.now()}`,
        rule: newFeedbackRule,
        type: newFeedbackType,
        comment: newFeedbackComment.trim(),
        timestamp: 'Just now',
      },
      ...feedbackFeedbackList,
    ]);
    setNewFeedbackComment('');
  };

  const trendData = [
    { date: 'Oct 11', total: 45, flagged: 8 },
    { date: 'Oct 12', total: 60, flagged: 14 },
    { date: 'Oct 13', total: 80, flagged: 19 },
    { date: 'Oct 14', total: 110, flagged: 29 },
    { date: 'Oct 15', total: 135, flagged: 34 },
    { date: 'Oct 16', total: 160, flagged: 42 },
    { date: 'Today', total: 185, flagged: 48 },
  ];

  const totalEvaluations = 185 + incidents.length;
  const totalFlagged = 48 + incidents.filter((i) => i.riskLevel === 'High' || i.riskLevel === 'Critical').length;

  const riskDistribution = {
    Low: 45,
    Medium: 62,
    High: 48,
    Critical: 30,
  };

  const filteredIncidents = incidents.filter(
    (i) =>
      i.caseNumber.toLowerCase().includes(anonymizedSearch.toLowerCase()) ||
      i.title.toLowerCase().includes(anonymizedSearch.toLowerCase()) ||
      i.source.toLowerCase().includes(anonymizedSearch.toLowerCase())
  );

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-800/80 pb-5">
        <div>
          <h2 className="text-2xl sm:text-3xl font-black text-white flex items-center gap-3">
            <SlidersHorizontal className="h-7 w-7 text-cyan-400" />
            <span>Admin Intelligence & Model Benchmarking Center</span>
          </h2>
          <p className="text-sm sm:text-base text-slate-300 mt-1.5 leading-relaxed">
            Evaluation metrics, heuristic threshold tuning, precision vs recall curves, and model benchmarking.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <span className="text-xs sm:text-sm font-mono text-cyan-300 bg-cyan-950/60 border border-cyan-500/40 px-3.5 py-1.5 rounded-xl font-semibold shadow-sm">
            Telemetry Feed: Online
          </span>
        </div>
      </div>

      {/* Aggregate KPI Row with DepthCards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <DepthCard glow="cyan">
          <span className="text-xs sm:text-sm uppercase tracking-wider font-mono text-slate-400 font-bold">
            Cumulative Ingested
          </span>
          <div className="text-2xl sm:text-3xl font-black font-mono text-white mt-1">
            {totalEvaluations}
          </div>
          <div className="text-xs sm:text-sm text-cyan-400 font-medium mt-1">
            Across 9 cyber modules
          </div>
        </DepthCard>

        <DepthCard glow="rose">
          <span className="text-xs sm:text-sm uppercase tracking-wider font-mono text-slate-400 font-bold">
            Aggregated Threat Flags
          </span>
          <div className="text-2xl sm:text-3xl font-black font-mono text-rose-400 mt-1">
            {totalFlagged}
          </div>
          <div className="text-xs sm:text-sm text-rose-400 font-medium mt-1">
            Critical & High severity
          </div>
        </DepthCard>

        <DepthCard glow="purple">
          <span className="text-xs sm:text-sm uppercase tracking-wider font-mono text-slate-400 font-bold">
            Model Precision
          </span>
          <div className="text-2xl sm:text-3xl font-black font-mono text-purple-300 mt-1">
            {benchmark ? `${(benchmark.precision * 100).toFixed(1)}%` : '96.2%'}
          </div>
          <div className="text-xs sm:text-sm text-purple-300 font-medium mt-1">
            Validated against synthetic test sets
          </div>
        </DepthCard>

        <DepthCard glow="emerald">
          <span className="text-xs sm:text-sm uppercase tracking-wider font-mono text-slate-400 font-bold">
            Recall Rate
          </span>
          <div className="text-2xl sm:text-3xl font-black font-mono text-emerald-400 mt-1">
            {benchmark ? `${(benchmark.recall * 100).toFixed(1)}%` : '94.8%'}
          </div>
          <div className="text-xs sm:text-sm text-emerald-400 font-medium mt-1">
            Minimal false negatives
          </div>
        </DepthCard>
      </div>

      {/* Benchmark Matrix & 3D Accuracy Core */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Model Evaluation Matrix */}
        {benchmark && (
          <HolographicPanel
            title="Benchmark Evaluation Matrix"
            subtitle={`${benchmark.datasetName} evaluated on ${benchmark.sampleSize} samples`}
            icon={<Cpu className="h-5 w-5 text-purple-400" />}
            glow="purple"
            className="lg:col-span-2"
          >
            <div className="space-y-6">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5">
                <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-4 text-center">
                  <span className="text-xs font-mono text-slate-400 uppercase font-bold">Accuracy</span>
                  <div className="text-xl sm:text-2xl font-black font-mono text-white mt-1">
                    {(((benchmark.confusionMatrix.truePositives + benchmark.confusionMatrix.trueNegatives) / benchmark.sampleSize) * 100).toFixed(1)}%
                  </div>
                </div>

                <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-4 text-center">
                  <span className="text-xs font-mono text-slate-400 uppercase font-bold">Precision</span>
                  <div className="text-xl sm:text-2xl font-black font-mono text-cyan-400 mt-1">
                    {(benchmark.precision * 100).toFixed(1)}%
                  </div>
                </div>

                <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-4 text-center">
                  <span className="text-xs font-mono text-slate-400 uppercase font-bold">Recall</span>
                  <div className="text-xl sm:text-2xl font-black font-mono text-emerald-400 mt-1">
                    {(benchmark.recall * 100).toFixed(1)}%
                  </div>
                </div>

                <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-4 text-center">
                  <span className="text-xs font-mono text-slate-400 uppercase font-bold">F1 Score</span>
                  <div className="text-xl sm:text-2xl font-black font-mono text-purple-300 mt-1">
                    {benchmark.f1Score.toFixed(3)}
                  </div>
                </div>
              </div>

              {/* Confusion Matrix Table */}
              <div>
                <h4 className="text-xs sm:text-sm font-bold uppercase tracking-wider text-slate-300 mb-3">
                  Confusion Matrix Breakdown
                </h4>

                <div className="grid grid-cols-2 gap-3 font-mono text-xs sm:text-sm">
                  <div className="rounded-xl border border-emerald-500/40 bg-emerald-950/20 p-4">
                    <div className="text-slate-400 text-xs">True Positives (TP)</div>
                    <div className="text-xl sm:text-2xl font-bold text-emerald-400 mt-1">
                      {benchmark.confusionMatrix.truePositives}
                    </div>
                    <div className="text-xs text-emerald-300/80 mt-1">Correctly identified attacks</div>
                  </div>

                  <div className="rounded-xl border border-rose-500/40 bg-rose-950/20 p-4">
                    <div className="text-slate-400 text-xs">False Positives (FP)</div>
                    <div className="text-xl sm:text-2xl font-bold text-rose-400 mt-1">
                      {benchmark.confusionMatrix.falsePositives}
                    </div>
                    <div className="text-xs text-rose-300/80 mt-1">Legitimate flagged as scam</div>
                  </div>

                  <div className="rounded-xl border border-amber-500/40 bg-amber-950/20 p-4">
                    <div className="text-slate-400 text-xs">False Negatives (FN)</div>
                    <div className="text-xl sm:text-2xl font-bold text-amber-400 mt-1">
                      {benchmark.confusionMatrix.falseNegatives}
                    </div>
                    <div className="text-xs text-amber-300/80 mt-1">Missed fraudulent attacks</div>
                  </div>

                  <div className="rounded-xl border border-cyan-500/40 bg-cyan-950/20 p-4">
                    <div className="text-slate-400 text-xs">True Negatives (TN)</div>
                    <div className="text-xl sm:text-2xl font-bold text-cyan-400 mt-1">
                      {benchmark.confusionMatrix.trueNegatives}
                    </div>
                    <div className="text-xs text-cyan-300/80 mt-1">Correctly cleared nominal traffic</div>
                  </div>
                </div>
              </div>
            </div>
          </HolographicPanel>
        )}

        {/* 3D Model Confidence Core */}
        <HolographicPanel
          title="Neural Confidence Core"
          subtitle="Real-time F1 composite score"
          glow="cyan"
          className="flex flex-col justify-between"
        >
          <div className="py-2 flex items-center justify-center">
            <RiskGauge3D
              score={Math.round((benchmark?.f1Score || 0.955) * 100)}
              level="Low"
              size={210}
              label="Neural Accuracy Index"
            />
          </div>

          <div className="border-t border-slate-800 pt-4 text-center">
            <p className="text-xs sm:text-sm text-slate-300">
              Low divergence score indicates tight alignment between local heuristic safeguards and Gemini 3.8 Flash model.
            </p>
          </div>
        </HolographicPanel>
      </div>

      {/* Rule Tuning and Sensitivity Controls */}
      <HolographicPanel
        title="Rule Sensitivity & Threshold Calibration"
        subtitle="Tune detection aggression across false positive vs coverage tradeoffs"
        icon={<Settings2 className="h-5 w-5 text-cyan-400" />}
        glow="cyan"
      >
        <div className="space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-4 rounded-xl border border-slate-800 bg-[#060c1d]">
            <div>
              <div className="text-sm sm:text-base font-bold text-white">
                Global Risk Gate Rigor:
              </div>
              <div className="text-xs sm:text-sm text-slate-400 mt-0.5">
                Adjusts standard deviation Z-score thresholds and keyword urgency multipliers.
              </div>
            </div>

            <div className="flex items-center gap-2">
              {(['Relaxed', 'Standard', 'Strict'] as const).map((lvl) => (
                <button
                  key={lvl}
                  onClick={() => setRuleSensitivity(lvl)}
                  className={`px-4 py-2 rounded-xl text-xs sm:text-sm font-bold transition-all cursor-pointer ${
                    ruleSensitivity === lvl
                      ? 'bg-cyan-500 text-slate-950 shadow-md font-bold'
                      : 'border border-slate-800 bg-slate-900 text-slate-400 hover:text-white'
                  }`}
                >
                  {lvl} Mode
                </button>
              ))}
            </div>
          </div>

          {/* Feedback log */}
          <div>
            <h4 className="text-xs sm:text-sm font-bold uppercase tracking-wider text-slate-300 mb-3">
              Analyst Feedback & Disputed Detections
            </h4>

            <div className="space-y-2.5 mb-4">
              {feedbackFeedbackList.map((fb) => (
                <div
                  key={fb.id}
                  className="rounded-xl border border-slate-800 bg-slate-900/60 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                >
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="text-xs sm:text-sm font-bold text-white">{fb.rule}</span>
                      <span
                        className={`px-2 py-0.5 rounded text-[11px] font-mono font-bold ${
                          fb.type === 'True Positive'
                            ? 'bg-emerald-950 text-emerald-300 border border-emerald-500/30'
                            : 'bg-rose-950 text-rose-300 border border-rose-500/30'
                        }`}
                      >
                        {fb.type}
                      </span>
                    </div>
                    <p className="text-xs sm:text-sm text-slate-300">{fb.comment}</p>
                  </div>

                  <span className="text-xs font-mono text-slate-400 shrink-0">{fb.timestamp}</span>
                </div>
              ))}
            </div>

            {/* Add Feedback Form */}
            <form onSubmit={handleAddFeedback} className="flex flex-col sm:flex-row gap-2.5 pt-2">
              <input
                type="text"
                value={newFeedbackComment}
                onChange={(e) => setNewFeedbackComment(e.target.value)}
                placeholder="Log false-positive dispute or rule performance comment..."
                className="flex-1 rounded-xl border border-slate-700 bg-[#050a17] px-4 py-2.5 text-xs sm:text-sm text-slate-200 placeholder-slate-500 focus:border-cyan-500 focus:outline-none"
              />

              <select
                value={newFeedbackType}
                onChange={(e) => setNewFeedbackType(e.target.value as any)}
                className="rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs sm:text-sm text-slate-200 focus:border-cyan-500 focus:outline-none"
              >
                <option value="True Positive">True Positive</option>
                <option value="False Positive">False Positive</option>
              </select>

              <ThreeDButton variant="secondary" size="sm" type="submit">
                Submit Feedback
              </ThreeDButton>
            </form>
          </div>
        </div>
      </HolographicPanel>
    </div>
  );
};
