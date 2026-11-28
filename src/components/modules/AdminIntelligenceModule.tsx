import React, { useMemo, useState } from 'react';
import {
  SlidersHorizontal,
  Cpu,
  Search,
  Database,
  Settings2,
  TrendingUp,
} from 'lucide-react';
import { IncidentRecord, ModelBenchmark, RiskLevel } from '../../types';
import {
  BENCHMARK_EVALUATION,
  getScamScanHistory,
  getSimulatorProgress,
  getStoredAnalystFeedback,
  getStoredRuleSensitivity,
  saveAnalystFeedback,
  saveRuleSensitivity,
  StoredAnalystFeedback,
  StoredRuleSensitivity,
} from '../../services/storage';
import {
  getReportedUpiDatabase,
  getSecurePayTransactions,
} from '../../services/securePayEngine';
import { RiskDonutChart, AreaTrendChart } from '../common/Charts';
import { RiskBadge } from '../common/RiskBadge';
import { HolographicPanel } from '../3d/HolographicPanel';
import { DepthCard } from '../3d/DepthCard';
import { ThreeDButton } from '../3d/ThreeDButton';
import { RiskGauge3D } from '../3d/RiskGauge3D';

interface AdminIntelligenceModuleProps {
  incidents: IncidentRecord[];
}

const RULE_OPTIONS = [
  'Urgency Phishing Rule',
  'UPI Reverse PIN Detection Rule',
  'Z-Score Amount Outlier (> 2.5σ)',
  'High-Risk Domain TLD & Typosquatting',
  'Velocity Structuring Burst Rule',
];

function formatShortDay(date: Date): string {
  return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

export const AdminIntelligenceModule: React.FC<AdminIntelligenceModuleProps> = ({
  incidents,
}) => {
  const [benchmark] = useState<ModelBenchmark | null>(BENCHMARK_EVALUATION);
  const [anonymizedSearch, setAnonymizedSearch] = useState('');
  const [ruleSensitivity, setRuleSensitivity] = useState<StoredRuleSensitivity>(() =>
    getStoredRuleSensitivity()
  );
  const [feedbackList, setFeedbackList] = useState<StoredAnalystFeedback[]>(() =>
    getStoredAnalystFeedback()
  );
  const [newFeedbackRule, setNewFeedbackRule] = useState(RULE_OPTIONS[0]);
  const [newFeedbackType, setNewFeedbackType] = useState<'True Positive' | 'False Positive'>(
    'True Positive'
  );
  const [newFeedbackComment, setNewFeedbackComment] = useState('');

  const scamHistory = useMemo(() => getScamScanHistory(), [incidents]);
  const securePayTxns = useMemo(() => getSecurePayTransactions(), [incidents]);
  const reportedUpis = useMemo(() => getReportedUpiDatabase(), [incidents]);
  const simProgress = useMemo(() => getSimulatorProgress(), [incidents]);

  const handleSelectSensitivity = (level: StoredRuleSensitivity) => {
    setRuleSensitivity(level);
    saveRuleSensitivity(level);
  };

  const handleAddFeedback = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newFeedbackComment.trim()) return;
    const updated: StoredAnalystFeedback[] = [
      {
        id: `fb-${Date.now()}`,
        rule: newFeedbackRule,
        type: newFeedbackType,
        comment: newFeedbackComment.trim(),
        timestamp: new Date().toLocaleString(),
      },
      ...feedbackList,
    ];
    setFeedbackList(updated);
    saveAnalystFeedback(updated);
    setNewFeedbackComment('');
  };

  // Real telemetry aggregates computed from actual stored records across modules
  const riskDistribution = useMemo(() => {
    const dist: Record<RiskLevel, number> = {
      Low: 0,
      Medium: 0,
      High: 0,
      Critical: 0,
    };

    for (const inc of incidents) {
      dist[inc.riskLevel] = (dist[inc.riskLevel] || 0) + 1;
    }
    for (const scan of scamHistory) {
      dist[scan.result.riskCategory] = (dist[scan.result.riskCategory] || 0) + 1;
    }
    for (const txn of securePayTxns) {
      if (txn.verdict === 'Low Risk') dist.Low += 1;
      else if (txn.verdict === 'Suspicious') dist.Medium += 1;
      else dist.High += 1;
    }
    for (const vpa of reportedUpis) {
      dist[vpa.severity] = (dist[vpa.severity] || 0) + 1;
    }
    return dist;
  }, [incidents, scamHistory, securePayTxns, reportedUpis]);

  const totalEvaluations =
    incidents.length + scamHistory.length + securePayTxns.length + reportedUpis.length;
  const totalFlagged =
    incidents.filter((i) => i.riskLevel === 'High' || i.riskLevel === 'Critical').length +
    scamHistory.filter((s) => s.result.riskCategory === 'High' || s.result.riskCategory === 'Critical').length +
    securePayTxns.filter((t) => t.verdict === 'High Risk' || t.verdict === 'Suspicious').length +
    reportedUpis.length;

  // Build 7-day trend buckets from actual stored timestamps
  const trendData = useMemo(() => {
    const now = new Date();
    const buckets: { key: string; date: string; total: number; flagged: number }[] = [];

    for (let offset = 6; offset >= 0; offset -= 1) {
      const d = new Date(now);
      d.setHours(0, 0, 0, 0);
      d.setDate(d.getDate() - offset);
      const key = d.toISOString().slice(0, 10);
      buckets.push({
        key,
        date: offset === 0 ? 'Today' : formatShortDay(d),
        total: 0,
        flagged: 0,
      });
    }

    const bucketMap = new Map(buckets.map((b) => [b.key, b]));
    const fallbackToday = buckets[buckets.length - 1];

    const recordEvent = (iso: string | undefined, isFlagged: boolean) => {
      const parsed = iso ? new Date(iso) : null;
      const dayKey =
        parsed && !Number.isNaN(parsed.getTime()) ? parsed.toISOString().slice(0, 10) : '';
      const target = bucketMap.get(dayKey) || (dayKey < buckets[0].key ? buckets[0] : fallbackToday);
      target.total += 1;
      if (isFlagged) target.flagged += 1;
    };

    for (const inc of incidents) {
      recordEvent(inc.createdAt, inc.riskLevel === 'High' || inc.riskLevel === 'Critical');
    }
    for (const scan of scamHistory) {
      recordEvent(
        scan.scannedAt,
        scan.result.riskCategory === 'High' || scan.result.riskCategory === 'Critical'
      );
    }
    for (const txn of securePayTxns) {
      recordEvent(txn.createdAt, txn.verdict === 'High Risk' || txn.verdict === 'Suspicious');
    }

    return buckets.map(({ date, total, flagged }) => ({ date, total, flagged }));
  }, [incidents, scamHistory, securePayTxns]);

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
        <div className="min-w-0">
          <h2 className="text-xl sm:text-3xl font-black text-white flex items-start sm:items-center gap-2.5 sm:gap-3">
            <SlidersHorizontal className="h-6 w-6 sm:h-7 sm:w-7 text-cyan-400 shrink-0 mt-0.5 sm:mt-0" />
            <span>Admin Intelligence &amp; Model Benchmarking Center</span>
          </h2>
          <p className="text-sm sm:text-base text-slate-300 mt-1.5 leading-relaxed">
            Live telemetry from stored cases &amp; scans, rule threshold calibration, and annotated corpus evaluation.
          </p>
        </div>

        <div className="flex items-center gap-2 self-start sm:self-auto shrink-0">
          <span className="text-xs sm:text-sm font-mono text-cyan-300 bg-cyan-950/60 border border-cyan-500/40 px-3.5 py-1.5 rounded-xl font-semibold shadow-sm">
            Local Store Synced ({totalEvaluations} records)
          </span>
        </div>
      </div>

      {/* Aggregate KPI Row with DepthCards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <DepthCard glow="cyan">
          <span className="text-xs sm:text-sm uppercase tracking-wider font-mono text-slate-400 font-bold">
            Stored Security Records
          </span>
          <div className="text-2xl sm:text-3xl font-black font-mono text-white mt-1">
            {totalEvaluations}
          </div>
          <div className="text-xs sm:text-sm text-cyan-400 font-medium mt-1">
            {incidents.length} cases · {scamHistory.length} scans · {securePayTxns.length} pay txns
          </div>
        </DepthCard>

        <DepthCard glow="rose">
          <span className="text-xs sm:text-sm uppercase tracking-wider font-mono text-slate-400 font-bold">
            Active Threat Flags
          </span>
          <div className="text-2xl sm:text-3xl font-black font-mono text-rose-400 mt-1">
            {totalFlagged}
          </div>
          <div className="text-xs sm:text-sm text-rose-400 font-medium mt-1">
            High/Critical findings &amp; flagged VPAs
          </div>
        </DepthCard>

        <DepthCard glow="purple">
          <span className="text-xs sm:text-sm uppercase tracking-wider font-mono text-slate-400 font-bold">
            Corpus Benchmark Precision
          </span>
          <div className="text-2xl sm:text-3xl font-black font-mono text-purple-300 mt-1">
            {benchmark ? `${(benchmark.precision * 100).toFixed(1)}%` : '94.2%'}
          </div>
          <div className="text-xs sm:text-sm text-purple-300 font-medium mt-1">
            Annotated test benchmark (v2.4)
          </div>
        </DepthCard>

        <DepthCard glow="emerald">
          <span className="text-xs sm:text-sm uppercase tracking-wider font-mono text-slate-400 font-bold">
            Simulator Readiness Score
          </span>
          <div className="text-2xl sm:text-3xl font-black font-mono text-emerald-400 mt-1">
            {simProgress.score} / 100
          </div>
          <div className="text-xs sm:text-sm text-emerald-400 font-medium mt-1">
            {simProgress.completedScenarioIds.length} training scenarios completed
          </div>
        </DepthCard>
      </div>

      {/* Live Telemetry Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <HolographicPanel
          title="Live Risk Severity Breakdown"
          subtitle="Computed from stored cases, scam scans, Secure Pay & VPA watchlist"
          icon={<TrendingUp className="h-5 w-5 text-cyan-400" />}
          glow="cyan"
        >
          <div className="py-3">
            <RiskDonutChart distribution={riskDistribution} size={185} />
          </div>
        </HolographicPanel>

        <HolographicPanel
          title="7-Day Stored Telemetry Timeline"
          subtitle="Recorded events vs high-risk flags from persistent FinShield logs"
          icon={<TrendingUp className="h-5 w-5 text-purple-400" />}
          glow="purple"
          className="lg:col-span-2 min-w-0"
          headerAction={
            <div className="flex items-center gap-3 text-xs font-mono">
              <span className="flex items-center gap-1.5 text-slate-300">
                <span className="h-2.5 w-2.5 rounded-full bg-cyan-400" /> Recorded
              </span>
              <span className="flex items-center gap-1.5 text-rose-400">
                <span className="h-2.5 w-2.5 rounded-full bg-rose-500" /> Flagged
              </span>
            </div>
          }
        >
          <AreaTrendChart data={trendData} height={220} />
        </HolographicPanel>
      </div>

      {/* Benchmark Matrix & 3D Accuracy Core */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {benchmark && (
          <HolographicPanel
            title="Static Benchmark Evaluation Matrix"
            subtitle={`${benchmark.datasetName} (${benchmark.sampleSize} annotated reference samples)`}
            icon={<Cpu className="h-5 w-5 text-purple-400" />}
            glow="purple"
            className="lg:col-span-2 min-w-0"
          >
            <div className="space-y-6">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 sm:gap-3.5">
                <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-2.5 sm:p-4 text-center min-w-0">
                  <span className="text-xs font-mono text-slate-400 uppercase font-bold">Accuracy</span>
                  <div className="text-base min-[360px]:text-lg sm:text-2xl font-black font-mono text-white mt-1 break-words">
                    {(((benchmark.confusionMatrix.truePositives + benchmark.confusionMatrix.trueNegatives) / benchmark.sampleSize) * 100).toFixed(1)}%
                  </div>
                </div>

                <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-2.5 sm:p-4 text-center min-w-0">
                  <span className="text-xs font-mono text-slate-400 uppercase font-bold">Precision</span>
                  <div className="text-base min-[360px]:text-lg sm:text-2xl font-black font-mono text-cyan-400 mt-1 break-words">
                    {(benchmark.precision * 100).toFixed(1)}%
                  </div>
                </div>

                <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-2.5 sm:p-4 text-center min-w-0">
                  <span className="text-xs font-mono text-slate-400 uppercase font-bold">Recall</span>
                  <div className="text-base min-[360px]:text-lg sm:text-2xl font-black font-mono text-emerald-400 mt-1 break-words">
                    {(benchmark.recall * 100).toFixed(1)}%
                  </div>
                </div>

                <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-2.5 sm:p-4 text-center min-w-0">
                  <span className="text-xs font-mono text-slate-400 uppercase font-bold">F1 Score</span>
                  <div className="text-base min-[360px]:text-lg sm:text-2xl font-black font-mono text-purple-300 mt-1 break-words">
                    {benchmark.f1Score.toFixed(3)}
                  </div>
                </div>
              </div>

              <div>
                <h4 className="text-xs sm:text-sm font-bold uppercase tracking-wider text-slate-300 mb-3">
                  Reference Confusion Matrix Breakdown
                </h4>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 font-mono text-xs sm:text-sm">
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
          subtitle="Benchmark F1 composite score"
          glow="cyan"
          className="flex flex-col justify-between"
        >
          <div className="py-2 flex items-center justify-center">
            <RiskGauge3D
              score={Math.round((benchmark?.f1Score || 0.93) * 100)}
              level="Low"
              size={210}
              label="Neural Accuracy Index"
            />
          </div>

          <div className="border-t border-slate-800 pt-4 text-center">
            <p className="text-xs sm:text-sm text-slate-300">
              Tight alignment between local heuristic safeguards (CSV/URL/UPI) and semantic AI or deterministic fallback threat analysis.
            </p>
          </div>
        </HolographicPanel>
      </div>

      {/* Stored Incident Audit Table */}
      <HolographicPanel
        title="Stored Incident Audit Explorer"
        subtitle={`${filteredIncidents.length} matching case record(s) from persistent repository`}
        icon={<Database className="h-5 w-5 text-cyan-400" />}
        glow="cyan"
        headerAction={
          <div className="relative w-full sm:w-auto">
            <Search className="absolute left-3 top-3 sm:top-2.5 h-4 w-4 text-slate-400" />
            <input
              type="text"
              value={anonymizedSearch}
              onChange={(e) => setAnonymizedSearch(e.target.value)}
              placeholder="Filter cases by ID, module, title..."
              className="w-full sm:w-56 min-h-[44px] sm:min-h-0 rounded-xl border border-slate-700 bg-slate-900 pl-9 pr-3 py-2 sm:py-1.5 text-base sm:text-sm text-slate-200 placeholder-slate-500 focus:border-cyan-500 focus:outline-none"
            />
          </div>
        }
      >
        {/* Mobile Card View (< 768px) */}
        <div className="md:hidden space-y-3">
          {filteredIncidents.slice(0, 12).map((inc) => (
            <div
              key={inc.id}
              className="rounded-xl border border-slate-800 bg-[#050a17] p-3.5 space-y-2"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-xs font-bold text-cyan-300">{inc.caseNumber}</span>
                <RiskBadge level={inc.riskLevel} score={inc.riskScore} size="sm" />
              </div>
              <div className="text-sm font-semibold text-white break-words">{inc.title}</div>
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono text-slate-400">
                <span>{inc.source} · {inc.status}</span>
                <span>{new Date(inc.createdAt).toLocaleDateString()}</span>
              </div>
            </div>
          ))}
          {filteredIncidents.length === 0 && (
            <div className="py-6 text-center text-slate-400 text-xs">
              No stored incidents match your filter.
            </div>
          )}
        </div>

        {/* Desktop Table (>= 768px) */}
        <div className="hidden md:block w-full max-w-full overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-800 text-xs font-bold uppercase tracking-wider text-slate-400">
                <th className="py-2.5 px-3">Case #</th>
                <th className="py-2.5 px-3">Title</th>
                <th className="py-2.5 px-3">Source Module</th>
                <th className="py-2.5 px-3">Risk</th>
                <th className="py-2.5 px-3">Status</th>
                <th className="py-2.5 px-3">Created</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60 text-xs sm:text-sm">
              {filteredIncidents.slice(0, 12).map((inc) => (
                <tr key={inc.id} className="hover:bg-slate-800/35">
                  <td className="py-2.5 px-3 font-mono font-bold text-cyan-300">{inc.caseNumber}</td>
                  <td className="py-2.5 px-3 font-medium text-white">{inc.title}</td>
                  <td className="py-2.5 px-3 font-mono text-slate-300">{inc.source}</td>
                  <td className="py-2.5 px-3">
                    <RiskBadge level={inc.riskLevel} score={inc.riskScore} size="sm" />
                  </td>
                  <td className="py-2.5 px-3 font-mono text-slate-300">{inc.status}</td>
                  <td className="py-2.5 px-3 font-mono text-slate-400">
                    {new Date(inc.createdAt).toLocaleDateString()}
                  </td>
                </tr>
              ))}
              {filteredIncidents.length === 0 && (
                <tr>
                  <td colSpan={6} className="py-6 text-center text-slate-400 text-xs sm:text-sm">
                    No stored incidents match your filter.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </HolographicPanel>

      {/* Rule Tuning and Sensitivity Controls */}
      <HolographicPanel
        title="Rule Sensitivity & Threshold Calibration"
        subtitle="Persisted heuristic sensitivity applied to CSV fraud & URL phishing engines"
        icon={<Settings2 className="h-5 w-5 text-cyan-400" />}
        glow="cyan"
      >
        <div className="space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-4 rounded-xl border border-slate-800 bg-[#060c1d]">
            <div>
              <div className="text-sm sm:text-base font-bold text-white">
                Global Risk Gate Rigor ({ruleSensitivity} Mode Active):
              </div>
              <div className="text-xs sm:text-sm text-slate-400 mt-0.5">
                Adjusts standard deviation Z-score thresholds and domain/URL risk sensitivity immediately.
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
              {(['Relaxed', 'Standard', 'Strict'] as const).map((lvl) => (
                <button
                  key={lvl}
                  type="button"
                  onClick={() => handleSelectSensitivity(lvl)}
                  className={`flex-1 sm:flex-initial min-h-[44px] sm:min-h-0 px-3.5 sm:px-4 py-2 rounded-xl text-xs sm:text-sm font-bold transition-all cursor-pointer ${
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
              Analyst Feedback &amp; Disputed Detections ({feedbackList.length})
            </h4>

            <div className="space-y-2.5 mb-4">
              {feedbackList.map((fb) => (
                <div
                  key={fb.id}
                  className="rounded-xl border border-slate-800 bg-slate-900/60 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                >
                  <div className="space-y-1 min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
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
                    <p className="text-xs sm:text-sm text-slate-300 [overflow-wrap:anywhere]">{fb.comment}</p>
                  </div>

                  <span className="text-xs font-mono text-slate-400 shrink-0">{fb.timestamp}</span>
                </div>
              ))}
            </div>

            {/* Add Feedback Form */}
            <form onSubmit={handleAddFeedback} className="flex flex-col md:flex-row gap-2.5 pt-2">
              <select
                value={newFeedbackRule}
                onChange={(e) => setNewFeedbackRule(e.target.value)}
                className="w-full md:w-auto min-w-0 min-h-[44px] md:min-h-0 rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-base sm:text-sm text-slate-200 focus:border-cyan-500 focus:outline-none"
              >
                {RULE_OPTIONS.map((rule) => (
                  <option key={rule} value={rule}>
                    {rule}
                  </option>
                ))}
              </select>

              <input
                type="text"
                value={newFeedbackComment}
                onChange={(e) => setNewFeedbackComment(e.target.value)}
                placeholder="Log false-positive dispute or rule performance comment..."
                className="w-full md:flex-1 min-w-0 min-h-[44px] md:min-h-0 rounded-xl border border-slate-700 bg-[#050a17] px-4 py-2.5 text-base sm:text-sm text-slate-200 placeholder-slate-500 focus:border-cyan-500 focus:outline-none"
              />

              <select
                value={newFeedbackType}
                onChange={(e) => setNewFeedbackType(e.target.value as 'True Positive' | 'False Positive')}
                className="w-full md:w-auto min-w-0 min-h-[44px] md:min-h-0 rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-base sm:text-sm text-slate-200 focus:border-cyan-500 focus:outline-none"
              >
                <option value="True Positive">True Positive</option>
                <option value="False Positive">False Positive</option>
              </select>

              <ThreeDButton variant="secondary" size="sm" type="submit" className="w-full md:w-auto">
                Submit Feedback
              </ThreeDButton>
            </form>
          </div>
        </div>
      </HolographicPanel>
    </div>
  );
};
