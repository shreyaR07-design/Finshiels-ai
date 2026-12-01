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
import { useLanguage } from '../../i18n/LanguageContext';
import { getLanguageMeta } from '../../i18n/types';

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
  notifications: _notifications,
  onOpenQuickScan,
  aiStatus,
}) => {
  const { language, t, localizeIncidentStatus } = useLanguage();
  const L = (enText: string, knText: string, hiText: string) =>
    language === 'kn' ? knText : language === 'hi' ? hiText : enText;
  const dateLocale = getLanguageMeta(language).dateLocale;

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
        date:
          offset === 0
            ? L('Today', 'ಇಂದು', 'आज')
            : d.toLocaleDateString(dateLocale, { month: 'short', day: 'numeric' }),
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
              {L('DEFENSE MATRIX ACTIVE', 'ರಕ್ಷಣಾ ವ್ಯವಸ್ಥೆ ಸಕ್ರಿಯವಾಗಿದೆ', 'रक्षा प्रणाली सक्रिय है')}
            </span>
            <span className="hidden sm:inline text-slate-600">·</span>
            <span className="text-xs sm:text-base font-mono text-purple-300 flex items-center gap-1.5 font-semibold">
              <Sparkles className="h-4 w-4 shrink-0" />
              <span>
                {aiStatus?.aiAvailable
                  ? aiStatus.model
                  : aiStatus?.model || L('Rule-Based + Local OCR', 'ನಿಯಮ-ಆಧಾರಿತ + ಸ್ಥಳೀಯ OCR', 'नियम-आधारित + स्थानीय OCR')}
              </span>
            </span>
          </div>

          <h1 className="text-xl min-[360px]:text-2xl sm:text-4xl lg:text-5xl font-black tracking-tight text-white flex items-center gap-3">
            {t('dashboard.title')}
          </h1>
          <p className="text-sm sm:text-lg text-slate-300 font-normal mt-2 max-w-3xl leading-relaxed">
            {t('dashboard.subtitle')}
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
            {t('nav.quickScan')}
          </ThreeDButton>

          <ThreeDButton
            variant="ai"
            size="md"
            icon={<Sparkles className="h-5 w-5" />}
            onClick={() => onNavigate('copilot')}
            className="w-full sm:w-auto"
          >
            {t('nav.mod.safetyCopilot')}
          </ThreeDButton>

          <ThreeDButton
            variant="secondary"
            size="md"
            icon={<ShieldAlert className="h-5 w-5 text-cyan-400" />}
            onClick={() => onNavigate('incidents')}
            className="w-full sm:w-auto"
          >
            {t('dashboard.openCasePortal')}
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
                {L('Stored Security Events', 'ಸಂಗ್ರಹಿಸಿದ ಭದ್ರತಾ ಘಟನೆಗಳು', 'सहेजे गए सुरक्षा स्कैन')}
              </span>
              <div className="text-2xl sm:text-3xl font-black font-mono text-white">
                {totalScansExecuted}
              </div>
              <div className="text-xs sm:text-sm text-cyan-400 font-medium">
                {L(
                  `${incidents.length} cases · ${scamScans.length} scans`,
                  `${incidents.length} ಪ್ರಕರಣಗಳು · ${scamScans.length} ಸ್ಕ್ಯಾನ್‌ಗಳು`,
                  `${incidents.length} मामले · ${scamScans.length} स्कैन`
                )}
              </div>
            </div>
            <div className="p-2.5 sm:p-3 rounded-xl bg-cyan-950/60 border border-cyan-500/30 text-cyan-400 shrink-0">
              <FileCheck className="h-5 w-5 sm:h-6 sm:w-6" />
            </div>
          </div>
          <div className="mt-3 text-xs sm:text-sm text-slate-400">
            {L('Messages, URLs, CSVs & Vision OCR', 'ಸಂದೇಶಗಳು, URL ಗಳು, CSV ಮತ್ತು OCR', 'संदेश, URL, CSV और विज़न OCR')}
          </div>
        </DepthCard>

        <DepthCard glow="rose">
          <div className="flex items-start justify-between gap-2.5 min-w-0">
            <div className="space-y-1 min-w-0 flex-1">
              <span className="text-xs sm:text-sm uppercase tracking-wider font-mono text-slate-400 font-bold block">
                {t('dashboard.kpiHighRisk')}
              </span>
              <div className="text-2xl sm:text-3xl font-black font-mono text-rose-400">
                {highRiskCount}
              </div>
              <div className="text-xs sm:text-sm text-rose-400 font-medium">
                {L('Active stored threat detections', 'ಪತ್ತೆಯಾದ ಸಕ್ರಿಯ ಅಪಾಯಗಳು', 'सक्रिय पहचाने गए खतरे')}
              </div>
            </div>
            <div className="p-2.5 sm:p-3 rounded-xl bg-rose-950/60 border border-rose-500/30 text-rose-400 shrink-0">
              <ShieldAlert className="h-5 w-5 sm:h-6 sm:w-6" />
            </div>
          </div>
          <div className="mt-3 text-xs sm:text-sm text-slate-400">
            {L('Critical & High Threat Score', 'ಗಂಭೀರ ಮತ್ತು ಹೆಚ್ಚಿನ ಅಪಾಯದ ಸ್ಕೋರ್', 'गंभीर और उच्च जोखिम स्कोर')}
          </div>
        </DepthCard>

        <DepthCard glow="amber" onClick={() => onNavigate('incidents')}>
          <div className="flex items-start justify-between gap-2.5 min-w-0">
            <div className="space-y-1 min-w-0 flex-1">
              <span className="text-xs sm:text-sm uppercase tracking-wider font-mono text-slate-400 font-bold block">
                {t('dashboard.kpiCases')}
              </span>
              <div className="text-2xl sm:text-3xl font-black font-mono text-amber-400">
                {openIncidentsCount}
              </div>
              <div className="text-xs sm:text-sm text-amber-400 font-medium">
                {L('Awaiting triage', 'ಪರಿಶೀಲನೆಗೆ ಬಾಕಿ ಇದೆ', 'समीक्षा की प्रतीक्षा में')}
              </div>
            </div>
            <div className="p-2.5 sm:p-3 rounded-xl bg-amber-950/60 border border-amber-500/30 text-amber-400 shrink-0">
              <AlertTriangle className="h-5 w-5 sm:h-6 sm:w-6" />
            </div>
          </div>
          <div className="mt-3 text-xs sm:text-sm text-cyan-400 font-semibold flex items-center gap-1">
            <span>{L('View Incident Center', 'ದೂರು ಕೇಂದ್ರವನ್ನು ನೋಡಿ', 'शिकायत केंद्र देखें')}</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </div>
        </DepthCard>

        <DepthCard glow="purple">
          <div className="flex items-start justify-between gap-2.5 min-w-0">
            <div className="space-y-1 min-w-0 flex-1">
              <span className="text-xs sm:text-sm uppercase tracking-wider font-mono text-slate-400 font-bold block">
                {L('Defense Latency', 'ರಕ್ಷಣಾ ವೇಗ', 'सुरक्षा विलंबता')}
              </span>
              <div className="text-2xl sm:text-3xl font-black font-mono text-purple-300">195 ms</div>
              <div className="text-xs sm:text-sm text-emerald-400 font-medium">
                {L('Real-time inference', 'ತತ್‌ಕ್ಷಣ ವಿಶ್ಲೇಷಣೆ', 'रीयल-टाइम विश्लेषण')}
              </div>
            </div>
            <div className="p-2.5 sm:p-3 rounded-xl bg-purple-950/60 border border-purple-500/30 text-purple-400 shrink-0">
              <Clock className="h-5 w-5 sm:h-6 sm:w-6" />
            </div>
          </div>
          <div className="mt-3 text-xs sm:text-sm text-slate-400">
            {L('Sub-second heuristic verification', 'ಸೆಕೆಂಡ್‌ಗಿಂತ ಕಡಿಮೆ ಸಮಯದಲ್ಲಿ ಪರಿಶೀಲನೆ', 'एक सेकंड से कम में त्वरित जांच')}
          </div>
        </DepthCard>
      </div>

      {/* 3D Risk Gauge & Threat Velocity Row */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Real 3D WebGL Risk Gauge */}
        <HolographicPanel
          title={L('Dynamic Threat Index', 'ಕ್ರಿಯಾತ್ಮಕ ಅಪಾಯ ಸೂಚ್ಯಂಕ', 'गतिशील जोखिम सूचकांक')}
          subtitle={L('Real-time WebGL risk level telemetry', 'ತತ್‌ಕ್ಷಣದ ಅಪಾಯ ಮಟ್ಟದ ಮಾಪನ', 'रीयल-टाइम जोखिम स्तर टेलीमेट्री')}
          icon={<Activity className="h-5 w-5" />}
          glow="cyan"
          className="flex flex-col justify-between"
        >
          <div className="py-2 flex items-center justify-center">
            <RiskGauge3D
              score={avgPlatformScore}
              level={platformRiskLevel}
              size={230}
              label={L('Platform Risk Score', 'ಪ್ಲಾಟ್‌ಫಾರ್ಮ್ ಅಪಾಯ ಸ್ಕೋರ್', 'प्लेटफ़ॉर्म जोखिम स्कोर')}
            />
          </div>

          <div className="border-t border-slate-800/80 pt-4 mt-2 text-center">
            <p className="text-xs sm:text-sm text-slate-300 font-medium">
              {L(
                'Elevated threat state due to detected KYC phishing campaign & rapid off-hours card bursts.',
                'KYC ಫಿಶಿಂಗ್ ದಾಳಿ ಮತ್ತು ಅನುಮಾನಾಸ್ಪದ ವಹಿವಾಟುಗಳಿಂದ ಎಚ್ಚರಿಕೆ ಮಟ್ಟ ಹೆಚ್ಚಾಗಿದೆ.',
                'पहचाने गए KYC फ़िशिंग अभियान और असामान्य लेनदेन के कारण चेतावनी स्तर बढ़ा है।'
              )}
            </p>
          </div>
        </HolographicPanel>

        {/* Threat Trend Area Chart */}
        <HolographicPanel
          title={t('dashboard.activityTrend')}
          subtitle={L(
            'Evaluations versus flagged fraudulent patterns over 7 days',
            'ಕಳೆದ 7 ದಿನಗಳಲ್ಲಿ ಪರಿಶೀಲಿಸಿದ ಮತ್ತು ಗುರುತಿಸಿದ ವಂಚನೆ ಮಾದರಿಗಳು',
            'पिछले 7 दिनों में जांचे गए बनाम चिह्नित धोखाधड़ी पैटर्न'
          )}
          icon={<TrendingUp className="h-5 w-5" />}
          glow="purple"
          className="lg:col-span-2 min-w-0"
          headerAction={
            <div className="flex flex-wrap items-center gap-3 text-xs sm:text-sm font-mono">
              <span className="flex items-center gap-1.5 text-slate-300">
                <span className="h-2.5 w-2.5 rounded-full bg-cyan-400 shrink-0" /> {t('charts.scansTotal')}
              </span>
              <span className="flex items-center gap-1.5 text-rose-400">
                <span className="h-2.5 w-2.5 rounded-full bg-rose-500 shrink-0" /> {t('charts.fraudBlocked')}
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
          <span>{t('dashboard.quickActions')}</span>
        </h3>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <DepthCard glow="cyan" onClick={() => onNavigate('scam')}>
            <div className="rounded-xl bg-cyan-500/15 p-3 w-fit text-cyan-400 border border-cyan-500/30">
              <MessageSquareWarning className="h-6 w-6" />
            </div>
            <div className="mt-3 font-bold text-base sm:text-lg text-white">
              {t('nav.mod.scamDetection')}
            </div>
            <div className="text-xs sm:text-sm text-slate-300 mt-1 leading-relaxed">
              {t('nav.mod.scamDetectionDesc')}
            </div>
            <div className="mt-4 flex items-center gap-1 text-xs sm:text-sm font-semibold text-cyan-400">
              <span>{t('dashboard.openScanner')}</span>
              <ArrowRight className="h-4 w-4" />
            </div>
          </DepthCard>

          <DepthCard glow="purple" onClick={() => onNavigate('fraud')}>
            <div className="rounded-xl bg-purple-500/15 p-3 w-fit text-purple-400 border border-purple-500/30">
              <CreditCard className="h-6 w-6" />
            </div>
            <div className="mt-3 font-bold text-base sm:text-lg text-white">
              {t('nav.mod.financialFraud')}
            </div>
            <div className="text-xs sm:text-sm text-slate-300 mt-1 leading-relaxed">
              {t('nav.mod.financialFraudDesc')}
            </div>
            <div className="mt-4 flex items-center gap-1 text-xs sm:text-sm font-semibold text-purple-400">
              <span>{t('financial.runAudit')}</span>
              <ArrowRight className="h-4 w-4" />
            </div>
          </DepthCard>

          <DepthCard glow="rose" onClick={() => onNavigate('url')}>
            <div className="rounded-xl bg-rose-500/15 p-3 w-fit text-rose-400 border border-rose-500/30">
              <GlobeLock className="h-6 w-6" />
            </div>
            <div className="mt-3 font-bold text-base sm:text-lg text-white">
              {t('nav.mod.urlScanner')}
            </div>
            <div className="text-xs sm:text-sm text-slate-300 mt-1 leading-relaxed">
              {t('nav.mod.urlScannerDesc')}
            </div>
            <div className="mt-4 flex items-center gap-1 text-xs sm:text-sm font-semibold text-rose-400">
              <span>{t('urlScanner.scanBtn')}</span>
              <ArrowRight className="h-4 w-4" />
            </div>
          </DepthCard>

          <DepthCard glow="amber" onClick={() => onNavigate('incidents')}>
            <div className="rounded-xl bg-amber-500/15 p-3 w-fit text-amber-400 border border-amber-500/30">
              <ShieldAlert className="h-6 w-6" />
            </div>
            <div className="mt-3 font-bold text-base sm:text-lg text-white">
              {t('nav.mod.incidentCenter')}
            </div>
            <div className="text-xs sm:text-sm text-slate-300 mt-1 leading-relaxed">
              {t('nav.mod.incidentCenterDesc')}
            </div>
            <div className="mt-4 flex items-center gap-1 text-xs sm:text-sm font-semibold text-amber-400">
              <span>{t('dashboard.openCasePortal')}</span>
              <ArrowRight className="h-4 w-4" />
            </div>
          </DepthCard>
        </div>
      </div>

      {/* Bottom Section: Threat Distribution & Active Incidents Stream */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Risk Distribution Matrix */}
        <HolographicPanel
          title={t('dashboard.riskDistribution')}
          subtitle={L('Cumulative risk category breakdown', 'ಒಟ್ಟು ಅಪಾಯ ವರ್ಗಗಳ ವಿವರ', 'संचयी जोखिम श्रेणी विवरण')}
          glow="cyan"
        >
          <div className="my-auto py-3">
            <RiskDonutChart distribution={riskDistribution} size={180} />
          </div>

          <div className="border-t border-slate-800/80 pt-4 text-center">
            <span className="text-xs font-mono text-slate-400">
              {L(
                '*Evaluated across all active module streams & benchmark datasets',
                '*ಎಲ್ಲಾ ಸಕ್ರಿಯ ಭದ್ರತಾ ವಿಭಾಗಗಳಿಂದ ಮೌಲ್ಯಮಾಪನ ಮಾಡಲಾಗಿದೆ',
                '*सभी सक्रिय सुरक्षा मॉड्यूल और डेटासेट से मूल्यांकित'
              )}
            </span>
          </div>
        </HolographicPanel>

        {/* Active Cyber Incident Stream */}
        <HolographicPanel
          title={t('dashboard.recentThreats')}
          subtitle={L('Latest flagged threats in persistent repository', 'ಸಂಗ್ರಹಿಸಿರುವ ಇತ್ತೀಚಿನ ಭದ್ರತಾ ಪ್ರಕರಣಗಳು', 'डेटाबेस में दर्ज नवीनतम खतरे')}
          icon={<ShieldAlert className="h-5 w-5 text-rose-400" />}
          glow="purple"
          className="lg:col-span-2 min-w-0"
          headerAction={
            <button
              type="button"
              onClick={() => onNavigate('incidents')}
              className="min-h-[40px] sm:min-h-0 text-xs sm:text-sm font-semibold text-cyan-400 hover:text-cyan-300 flex items-center gap-1 cursor-pointer"
            >
              <span>{L('Open Repository', 'ದೂರು ಪಟ್ಟಿ ತೆರೆಯಿರಿ', 'मामले खोलें')}</span>
              <ArrowRight className="h-4 w-4" />
            </button>
          }
        >
          <div className="divide-y divide-slate-800/60">
            {incidents.length === 0 ? (
              <p className="py-6 text-sm text-slate-400 text-center">
                {t('dashboard.noRecentScans')}
              </p>
            ) : (
              incidents.slice(0, 4).map((inc) => (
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
                      {localizeIncidentStatus(inc.status)}
                    </span>
                  </div>
                </div>
              ))
            )}
          </div>
        </HolographicPanel>
      </div>
    </div>
  );
};
