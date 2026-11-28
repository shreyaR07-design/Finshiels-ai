import React from 'react';
import {
  ShieldAlert,
  CreditCard,
  MessageSquareWarning,
  GlobeLock,
  ArrowRight,
  TrendingUp,
  AlertTriangle,
  Lightbulb,
  FileCheck,
  Zap,
  Clock,
  Sparkles,
  ShieldCheck,
  Activity,
  Scan,
  Compass,
} from 'lucide-react';
import { IncidentRecord, AppNotification, RiskLevel, AiStatusInfo } from '../../types';
import { getScamScanHistory } from '../../services/storage';
import { getSecurePayTransactions } from '../../services/securePayEngine';
import { StatCard } from '../common/StatCard';
import { RiskBadge } from '../common/RiskBadge';
import { AreaTrendChart, RiskDonutChart } from '../common/Charts';
import { SecurityCoreScene } from '../3d/SecurityCoreScene';
import { RiskGauge3D } from '../3d/RiskGauge3D';
import { DepthCard } from '../3d/DepthCard';
import { ThreeDButton } from '../3d/ThreeDButton';
import { HolographicPanel } from '../3d/HolographicPanel';
import { NetworkGraph } from '../common/NetworkGraph';

interface DashboardOverviewProps {
  onNavigate: (module: string) => void;
  incidents: IncidentRecord[];
  notifications: AppNotification[];
  onOpenQuickScan: () => void;
  aiStatus?: AiStatusInfo;
}

export const DashboardOverview: React.FC<DashboardOverviewProps> = ({
  onNavigate,
  incidents,
  notifications,
  onOpenQuickScan,
  aiStatus,
}) => {
  const scamScans = getScamScanHistory();
  const securePayTxns = getSecurePayTransactions();

  const highRiskCount =
    incidents.filter((i) => i.riskLevel === 'High' || i.riskLevel === 'Critical').length +
    scamScans.filter((s) => s.result.riskCategory === 'High' || s.result.riskCategory === 'Critical').length +
    securePayTxns.filter((t) => t.verdict === 'High Risk').length;

  const openIncidentsCount = incidents.filter(
    (i) => i.status === 'New' || i.status === 'Under Review'
  ).length;

  const totalScansExecuted = incidents.length + scamScans.length + securePayTxns.length;

  const riskDistribution: Record<RiskLevel, number> = {
    Low:
      incidents.filter((i) => i.riskLevel === 'Low').length +
      scamScans.filter((s) => s.result.riskCategory === 'Low').length +
      securePayTxns.filter((t) => t.verdict === 'Low Risk').length,
    Medium:
      incidents.filter((i) => i.riskLevel === 'Medium').length +
      scamScans.filter((s) => s.result.riskCategory === 'Medium').length +
      securePayTxns.filter((t) => t.verdict === 'Suspicious').length,
    High:
      incidents.filter((i) => i.riskLevel === 'High').length +
      scamScans.filter((s) => s.result.riskCategory === 'High').length +
      securePayTxns.filter((t) => t.verdict === 'High Risk').length,
    Critical:
      incidents.filter((i) => i.riskLevel === 'Critical').length +
      scamScans.filter((s) => s.result.riskCategory === 'Critical').length,
  };

  const trendData = (() => {
    const now = new Date();
    const buckets: { key: string; date: string; total: number; flagged: number }[] = [];
    for (let offset = 6; offset >= 0; offset -= 1) {
      const d = new Date(now);
      d.setHours(0, 0, 0, 0);
      d.setDate(d.getDate() - offset);
      buckets.push({
        key: d.toISOString().slice(0, 10),
        date: offset === 0 ? 'Today' : d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }),
        total: 0,
        flagged: 0,
      });
    }
    const bucketMap = new Map(buckets.map((b) => [b.key, b]));
    const fallbackToday = buckets[buckets.length - 1];
    const addPoint = (iso: string | undefined, isFlagged: boolean) => {
      const parsed = iso ? new Date(iso) : null;
      const dayKey =
        parsed && !Number.isNaN(parsed.getTime()) ? parsed.toISOString().slice(0, 10) : '';
      const target = bucketMap.get(dayKey) || (dayKey < buckets[0].key ? buckets[0] : fallbackToday);
      target.total += 1;
      if (isFlagged) target.flagged += 1;
    };
    for (const inc of incidents) {
      addPoint(inc.createdAt, inc.riskLevel === 'High' || inc.riskLevel === 'Critical');
    }
    for (const scan of scamScans) {
      addPoint(
        scan.scannedAt,
        scan.result.riskCategory === 'High' || scan.result.riskCategory === 'Critical'
      );
    }
    for (const txn of securePayTxns) {
      addPoint(txn.createdAt, txn.verdict === 'High Risk' || txn.verdict === 'Suspicious');
    }
    return buckets.map(({ date, total, flagged }) => ({ date, total, flagged }));
  })();

  const avgPlatformScore =
    incidents.length > 0
      ? Math.round(incidents.reduce((sum, i) => sum + i.riskScore, 0) / incidents.length)
      : 0;
  const platformRiskLevel: RiskLevel =
    avgPlatformScore >= 80
      ? 'Critical'
      : avgPlatformScore >= 55
        ? 'High'
        : avgPlatformScore >= 30
          ? 'Medium'
          : 'Low';

  return (
    <div className="space-y-8">
      {/* Command Center Title Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6 border-b border-slate-800/80 pb-6">
        <div>
          <div className="flex flex-wrap items-center gap-2 sm:gap-3 mb-2">
            <span className="rounded-full bg-cyan-950/80 border border-cyan-500/50 px-3 sm:px-3.5 py-1 text-xs sm:text-sm font-mono font-bold text-cyan-300 uppercase tracking-widest">
              DEFENSE MATRIX ACTIVE
            </span>
            <span className="hidden sm:inline text-slate-600">·</span>
            <span className="text-xs sm:text-base font-mono text-purple-300 flex items-center gap-1.5 font-semibold">
              <Sparkles className="h-4 w-4 shrink-0" />
              <span>{aiStatus?.aiAvailable ? aiStatus.model : aiStatus?.model || 'Rule-Based + Local OCR'}</span>
            </span>
          </div>

          <h1 className="text-xl min-[360px]:text-2xl sm:text-4xl lg:text-5xl font-black tracking-tight text-white flex items-center gap-3">
            Financial Security Command Center
          </h1>
          <p className="text-sm sm:text-lg text-slate-300 font-normal mt-2 max-w-3xl leading-relaxed">
            Multi-dimensional threat detection across digital payments, phishing messages, malicious URLs, and transactional fraud.
          </p>
        </div>

        {/* Global Action & Quick Scanner Launcher */}
        <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-3 w-full lg:w-auto self-start lg:self-center">
          <ThreeDButton
            variant="primary"
            size="md"
            icon={<Scan className="h-5 w-5" />}
            onClick={onOpenQuickScan}
            className="w-full sm:w-auto"
          >
            Launch Instant Scanner
          </ThreeDButton>

          <ThreeDButton
            variant="ai"
            size="md"
            icon={<Sparkles className="h-5 w-5" />}
            onClick={() => onNavigate('copilot')}
            className="w-full sm:w-auto"
          >
            AI Safety Copilot
          </ThreeDButton>
        </div>
      </div>

      {/* 3D Security Core Hero Viewport */}
      <div className="relative min-w-0">
        <SecurityCoreScene onNavigateToModule={onNavigate} />
      </div>

      {/* Primary KPI Row with 3D DepthCards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5 sm:gap-4">
        <DepthCard glow="cyan">
          <div className="flex items-start justify-between gap-2.5 min-w-0">
            <div className="space-y-1 min-w-0 flex-1">
              <span className="text-xs sm:text-sm uppercase tracking-wider font-mono text-slate-400 font-bold block">
                Stored Security Events
              </span>
              <div className="text-2xl sm:text-3xl font-black font-mono text-white">
                {totalScansExecuted}
              </div>
              <div className="text-xs sm:text-sm text-cyan-400 font-medium">
                {incidents.length} cases · {scamScans.length} scans
              </div>
            </div>
            <div className="p-2.5 sm:p-3 rounded-xl bg-cyan-950/60 border border-cyan-500/30 text-cyan-400 shrink-0">
              <FileCheck className="h-5 w-5 sm:h-6 sm:w-6" />
            </div>
          </div>
          <div className="mt-3 text-xs sm:text-sm text-slate-400">
            Messages, URLs, CSVs &amp; Vision OCR
          </div>
        </DepthCard>

        <DepthCard glow="rose">
          <div className="flex items-start justify-between gap-2.5 min-w-0">
            <div className="space-y-1 min-w-0 flex-1">
              <span className="text-xs sm:text-sm uppercase tracking-wider font-mono text-slate-400 font-bold block">
                High-Risk Anomalies
              </span>
              <div className="text-2xl sm:text-3xl font-black font-mono text-rose-400">
                {highRiskCount}
              </div>
              <div className="text-xs sm:text-sm text-rose-400 font-medium">
                Active stored threat detections
              </div>
            </div>
            <div className="p-2.5 sm:p-3 rounded-xl bg-rose-950/60 border border-rose-500/30 text-rose-400 shrink-0">
              <ShieldAlert className="h-5 w-5 sm:h-6 sm:w-6" />
            </div>
          </div>
          <div className="mt-3 text-xs sm:text-sm text-slate-400">
            Critical &amp; High Threat Score
          </div>
        </DepthCard>

        <DepthCard glow="amber" onClick={() => onNavigate('incidents')}>
          <div className="flex items-start justify-between gap-2.5 min-w-0">
            <div className="space-y-1 min-w-0 flex-1">
              <span className="text-xs sm:text-sm uppercase tracking-wider font-mono text-slate-400 font-bold block">
                Active Incident Cases
              </span>
              <div className="text-2xl sm:text-3xl font-black font-mono text-amber-400">
                {openIncidentsCount}
              </div>
              <div className="text-xs sm:text-sm text-amber-400 font-medium">Awaiting triage</div>
            </div>
            <div className="p-2.5 sm:p-3 rounded-xl bg-amber-950/60 border border-amber-500/30 text-amber-400 shrink-0">
              <AlertTriangle className="h-5 w-5 sm:h-6 sm:w-6" />
            </div>
          </div>
          <div className="mt-3 text-xs sm:text-sm text-cyan-400 font-semibold flex items-center gap-1">
            <span>View Incident Center</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </div>
        </DepthCard>

        <DepthCard glow="purple">
          <div className="flex items-start justify-between gap-2.5 min-w-0">
            <div className="space-y-1 min-w-0 flex-1">
              <span className="text-xs sm:text-sm uppercase tracking-wider font-mono text-slate-400 font-bold block">
                Defense Latency
              </span>
              <div className="text-2xl sm:text-3xl font-black font-mono text-purple-300">195 ms</div>
              <div className="text-xs sm:text-sm text-emerald-400 font-medium">Real-time inference</div>
            </div>
            <div className="p-2.5 sm:p-3 rounded-xl bg-purple-950/60 border border-purple-500/30 text-purple-400 shrink-0">
              <Clock className="h-5 w-5 sm:h-6 sm:w-6" />
            </div>
          </div>
          <div className="mt-3 text-xs sm:text-sm text-slate-400">
            Sub-second heuristic verification
          </div>
        </DepthCard>
      </div>

      {/* 3D Risk Gauge & Threat Velocity Row */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Real 3D WebGL Risk Gauge */}
        <HolographicPanel
          title="Dynamic Threat Index"
          subtitle="Real-time WebGL risk level telemetry"
          icon={<Activity className="h-5 w-5" />}
          glow="cyan"
          className="flex flex-col justify-between"
        >
          <div className="py-2 flex items-center justify-center">
            <RiskGauge3D
              score={avgPlatformScore}
              level={platformRiskLevel}
              size={230}
              label="Platform Risk Score"
            />
          </div>

          <div className="border-t border-slate-800/80 pt-4 mt-2 text-center">
            <p className="text-xs sm:text-sm text-slate-300 font-medium">
              Elevated threat state due to detected KYC phishing campaign & rapid off-hours card bursts.
            </p>
          </div>
        </HolographicPanel>

        {/* Threat Trend Area Chart */}
        <HolographicPanel
          title="Detection Velocity Trends"
          subtitle="Evaluations versus flagged fraudulent patterns over 7 days"
          icon={<TrendingUp className="h-5 w-5" />}
          glow="purple"
          className="lg:col-span-2 min-w-0"
          headerAction={
            <div className="flex flex-wrap items-center gap-3 text-xs sm:text-sm font-mono">
              <span className="flex items-center gap-1.5 text-slate-300">
                <span className="h-2.5 w-2.5 rounded-full bg-cyan-400 shrink-0" /> Total Scanned
              </span>
              <span className="flex items-center gap-1.5 text-rose-400">
                <span className="h-2.5 w-2.5 rounded-full bg-rose-500 shrink-0" /> Flagged
              </span>
            </div>
          }
        >
          <AreaTrendChart data={trendData} height={230} />
        </HolographicPanel>
      </div>

      {/* Network Transaction Flow Graph */}
      <div>
        <NetworkGraph />
      </div>

      {/* Quick Jump 3D Module Grid */}
      <div>
        <h3 className="text-xl sm:text-2xl font-bold text-white mb-4 flex items-center gap-2">
          <span>Security Modules & Workspaces</span>
        </h3>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <DepthCard glow="cyan" onClick={() => onNavigate('scam')}>
            <div className="rounded-xl bg-cyan-500/15 p-3 w-fit text-cyan-400 border border-cyan-500/30">
              <MessageSquareWarning className="h-6 w-6" />
            </div>
            <div className="mt-3 font-bold text-base sm:text-lg text-white">
              AI Scam Detection
            </div>
            <div className="text-xs sm:text-sm text-slate-300 mt-1 leading-relaxed">
              Detect deceptive SMS, WhatsApp, and KYC phishing offers with{' '}
              {aiStatus?.aiAvailable ? `${aiStatus.model} + rule-based checks` : 'heuristic & OCR analysis'}.
            </div>
            <div className="mt-4 flex items-center gap-1 text-xs sm:text-sm font-semibold text-cyan-400">
              <span>Open Scanner</span>
              <ArrowRight className="h-4 w-4" />
            </div>
          </DepthCard>

          <DepthCard glow="purple" onClick={() => onNavigate('fraud')}>
            <div className="rounded-xl bg-purple-500/15 p-3 w-fit text-purple-400 border border-purple-500/30">
              <CreditCard className="h-6 w-6" />
            </div>
            <div className="mt-3 font-bold text-base sm:text-lg text-white">
              Financial Fraud Audit
            </div>
            <div className="text-xs sm:text-sm text-slate-300 mt-1 leading-relaxed">
              Upload payment CSVs for statistical Z-score outlier and velocity anomaly scoring.
            </div>
            <div className="mt-4 flex items-center gap-1 text-xs sm:text-sm font-semibold text-purple-400">
              <span>Audit Transactions</span>
              <ArrowRight className="h-4 w-4" />
            </div>
          </DepthCard>

          <DepthCard glow="rose" onClick={() => onNavigate('url')}>
            <div className="rounded-xl bg-rose-500/15 p-3 w-fit text-rose-400 border border-rose-500/30">
              <GlobeLock className="h-6 w-6" />
            </div>
            <div className="mt-3 font-bold text-base sm:text-lg text-white">
              URL Safety Scanner
            </div>
            <div className="text-xs sm:text-sm text-slate-300 mt-1 leading-relaxed">
              Inspect suspicious links, detect brand typosquatting, and verify SSL indicators.
            </div>
            <div className="mt-4 flex items-center gap-1 text-xs sm:text-sm font-semibold text-rose-400">
              <span>Check URL</span>
              <ArrowRight className="h-4 w-4" />
            </div>
          </DepthCard>

          <DepthCard glow="amber" onClick={() => onNavigate('incidents')}>
            <div className="rounded-xl bg-amber-500/15 p-3 w-fit text-amber-400 border border-amber-500/30">
              <ShieldAlert className="h-6 w-6" />
            </div>
            <div className="mt-3 font-bold text-base sm:text-lg text-white">
              Incident Reporting Center
            </div>
            <div className="text-xs sm:text-sm text-slate-300 mt-1 leading-relaxed">
              Manage tracked fraud cases, export JSON/CSV reports, and connect to 1930 Helpline.
            </div>
            <div className="mt-4 flex items-center gap-1 text-xs sm:text-sm font-semibold text-amber-400">
              <span>Manage Cases</span>
              <ArrowRight className="h-4 w-4" />
            </div>
          </DepthCard>
        </div>
      </div>

      {/* Bottom Section: Threat Distribution & Active Incidents Stream */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Risk Distribution Matrix */}
        <HolographicPanel
          title="Threat Distribution Matrix"
          subtitle="Cumulative risk category breakdown"
          glow="cyan"
        >
          <div className="my-auto py-3">
            <RiskDonutChart distribution={riskDistribution} size={180} />
          </div>

          <div className="border-t border-slate-800/80 pt-4 text-center">
            <span className="text-xs font-mono text-slate-400">
              *Evaluated across all active module streams & benchmark datasets
            </span>
          </div>
        </HolographicPanel>

        {/* Active Cyber Incident Stream */}
        <HolographicPanel
          title="Active Cyber Incident Stream"
          subtitle="Latest flagged threats in persistent repository"
          icon={<ShieldAlert className="h-5 w-5 text-rose-400" />}
          glow="purple"
          className="lg:col-span-2 min-w-0"
          headerAction={
            <button
              type="button"
              onClick={() => onNavigate('incidents')}
              className="min-h-[40px] sm:min-h-0 text-xs sm:text-sm font-semibold text-cyan-400 hover:text-cyan-300 flex items-center gap-1 cursor-pointer"
            >
              <span>Open Repository</span>
              <ArrowRight className="h-4 w-4" />
            </button>
          }
        >
          <div className="divide-y divide-slate-800/60">
            {incidents.slice(0, 4).map((inc) => (
              <div
                key={inc.id}
                onClick={() => onNavigate('incidents')}
                className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-800/40 px-2 sm:px-3 rounded-xl transition-colors cursor-pointer min-w-0"
              >
                <div className="space-y-1 min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2 min-w-0">
                    <span className="font-mono text-xs sm:text-sm font-bold text-cyan-300 shrink-0">
                      {inc.caseNumber}
                    </span>
                    <span className="text-sm sm:text-base font-semibold text-white break-words">{inc.title}</span>
                  </div>
                  <p className="text-xs sm:text-sm text-slate-300 line-clamp-2 sm:line-clamp-1 [overflow-wrap:anywhere]">{inc.summary}</p>
                </div>

                <div className="flex flex-wrap items-center gap-2.5 sm:gap-3 shrink-0">
                  <RiskBadge level={inc.riskLevel} score={inc.riskScore} size="md" />
                  <span className="rounded-lg bg-slate-800/90 px-2.5 py-1 text-xs font-mono font-semibold text-slate-300 border border-slate-700">
                    {inc.status}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </HolographicPanel>
      </div>
    </div>
  );
};
