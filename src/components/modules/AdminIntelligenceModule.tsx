import React, { useMemo, useState } from 'react';
import {
  SlidersHorizontal,
  Cpu,
  Search,
  Database,
  Settings2,
  TrendingUp,
} from 'lucide-react';
import {
  HelpCenterSessionInfo,
  IncidentRecord,
  ModelBenchmark,
  RiskLevel,
} from '../../types';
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
import { CybersecurityAdminCasesPanel } from './CybersecurityAdminCasesPanel';
import { useLanguage } from '../../i18n/LanguageContext';
import {
  formatDateTimeIST,
  formatShortDayIST,
  getISTCalendarDayKey,
  getRecentISTDayBuckets,
  sortByNewestCreatedAt,
} from '../../utils/dateTime';

interface AdminIntelligenceModuleProps {
  incidents: IncidentRecord[];
  authSession?: HelpCenterSessionInfo | null;
  backendSynced?: boolean;
  onRequireAuth?: (featureLabel?: string) => void;
  onSessionUpdated?: (session: HelpCenterSessionInfo) => void;
}

const RULE_OPTIONS = [
  'Urgency Phishing Rule',
  'UPI Reverse PIN Detection Rule',
  'Z-Score Amount Outlier (> 2.5σ)',
  'High-Risk Domain TLD & Typosquatting',
  'Velocity Structuring Burst Rule',
];

function formatShortDay(date: Date, locale: string): string {
  return formatShortDayIST(date, locale);
}

export const AdminIntelligenceModule: React.FC<AdminIntelligenceModuleProps> = ({
  incidents,
  authSession,
  backendSynced = false,
  onRequireAuth,
  onSessionUpdated,
}) => {
  const { language, t, localizeIncidentStatus, localizeSource, formatDateTime } = useLanguage();
  const L = (enText: string, knText: string, hiText: string) =>
    language === 'kn' ? knText : language === 'hi' ? hiText : enText;
  const dateLocale = language === 'kn' ? 'kn-IN' : language === 'hi' ? 'hi-IN' : 'en-IN';
  const localizeRuleName = (rule: string) => {
    const map: Record<string, [string, string]> = {
      'Urgency Phishing Rule': ['ತುರ್ತು ಫಿಶಿಂಗ್ ನಿಯಮ', 'तत्काल फ़िशिंग नियम'],
      'UPI Reverse PIN Detection Rule': ['UPI ರಿವರ್ಸ್ PIN ಪತ್ತೆ ನಿಯಮ', 'UPI रिवर्स PIN पहचान नियम'],
      'Z-Score Amount Outlier (> 2.5σ)': ['Z-ಸ್ಕೋರ್ ಮೊತ್ತದ ಅಸಂಗತತೆ (> 2.5σ)', 'Z-स्कोर राशि विसंगति (> 2.5σ)'],
      'High-Risk Domain TLD & Typosquatting': ['ಹೆಚ್ಚಿನ ಅಪಾಯದ ಡೊಮೇನ್ TLD ಮತ್ತು ಟೈಪೋಸ್ಕ್ವಾಟಿಂಗ್', 'उच्च-जोखिम डोमेन TLD और टाइपोस्क्वैटिंग'],
      'Velocity Structuring Burst Rule': ['ವೇಗದ ರಚನಾತ್ಮಕ ಬರ್ಸ್ಟ್ ನಿಯಮ', 'वेग संरचना बर्स्ट नियम'],
    };
    const entry = map[rule];
    if (entry) return language === 'kn' ? entry[0] : language === 'hi' ? entry[1] : rule;
    return rule;
  };
  const localizeFeedbackType = (type: 'True Positive' | 'False Positive') =>
    type === 'True Positive'
      ? L('True Positive', 'ನಿಜವಾದ ಪತ್ತೆ', 'सही पहचान')
      : L('False Positive', 'ತಪ್ಪು ಎಚ್ಚರಿಕೆ', 'गलत अलर्ट');
  const localizeSensitivity = (lvl: StoredRuleSensitivity) =>
    lvl === 'Relaxed'
      ? t('lang.sensitivityRelaxed')
      : lvl === 'Strict'
        ? t('lang.sensitivityStrict')
        : t('lang.sensitivityStandard');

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
        timestamp: new Date().toISOString(),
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

  // Build 7-day trend buckets from actual stored timestamps in Asia/Kolkata (IST)
  const trendData = useMemo(() => {
    const istBuckets = getRecentISTDayBuckets(7);
    const buckets = istBuckets.map((b) => ({
      key: b.key,
      date: b.isToday
        ? L('Today', 'ಇಂದು', 'आज')
        : formatShortDay(b.dateObj, dateLocale),
      total: 0,
      flagged: 0,
    }));

    const bucketMap = new Map(buckets.map((b) => [b.key, b]));

    const recordEvent = (iso: string | undefined, isFlagged: boolean) => {
      const dayKey = getISTCalendarDayKey(iso);
      if (!dayKey) return;
      const target = bucketMap.get(dayKey);
      if (!target) return;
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
  }, [incidents, scamHistory, securePayTxns, language, dateLocale]);

  const filteredIncidents = sortByNewestCreatedAt(
    incidents.filter(
      (i) =>
        i.caseNumber.toLowerCase().includes(anonymizedSearch.toLowerCase()) ||
        i.title.toLowerCase().includes(anonymizedSearch.toLowerCase()) ||
        i.source.toLowerCase().includes(anonymizedSearch.toLowerCase())
    )
  );

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-800/80 pb-5">
        <div className="min-w-0">
          <h2 className="text-xl sm:text-3xl font-black text-white flex items-start sm:items-center gap-2.5 sm:gap-3">
            <SlidersHorizontal className="h-6 w-6 sm:h-7 sm:w-7 text-cyan-400 shrink-0 mt-0.5 sm:mt-0" />
            <span>{t('adminIntel.title')}</span>
          </h2>
          <p className="text-sm sm:text-base text-slate-300 mt-1.5 leading-relaxed">
            {t('adminIntel.subtitle')}
          </p>
        </div>

        <div className="flex items-center gap-2 self-start sm:self-auto shrink-0">
          <span className="text-xs sm:text-sm font-mono text-cyan-300 bg-cyan-950/60 border border-cyan-500/40 px-3.5 py-1.5 rounded-xl font-semibold shadow-sm">
            {L(
              `Local Store Synced (${totalEvaluations} records)`,
              `ಸ್ಥಳೀಯ ಸಂಗ್ರಹ ಸಿಂಕ್ ಆಗಿದೆ (${totalEvaluations} ದಾಖಲೆಗಳು)`,
              `स्थानीय स्टोर सिंक हो गया (${totalEvaluations} रिकॉर्ड)`
            )}
          </span>
        </div>
      </div>

      {/* Cybersecurity Admin Case Management Queue */}
      <CybersecurityAdminCasesPanel
        authSession={authSession}
        backendSynced={backendSynced}
        onRequireAuth={onRequireAuth}
        onSessionUpdated={onSessionUpdated}
      />

      {/* Aggregate KPI Row with DepthCards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <DepthCard glow="cyan">
          <span className="text-xs sm:text-sm uppercase tracking-wider font-mono text-slate-400 font-bold">
            {L('Stored Security Records', 'ಸಂಗ್ರಹಿತ ಭದ್ರತಾ ದಾಖಲೆಗಳು', 'सहेजे गए सुरक्षा रिकॉर्ड')}
          </span>
          <div className="text-2xl sm:text-3xl font-black font-mono text-white mt-1">
            {totalEvaluations}
          </div>
          <div className="text-xs sm:text-sm text-cyan-400 font-medium mt-1">
            {L(
              `${incidents.length} cases · ${scamHistory.length} scans · ${securePayTxns.length} pay txns`,
              `${incidents.length} ಪ್ರಕರಣಗಳು · ${scamHistory.length} ಸ್ಕ್ಯಾನ್‌ಗಳು · ${securePayTxns.length} ಪಾವತಿಗಳು`,
              `${incidents.length} मामले · ${scamHistory.length} स्कैन · ${securePayTxns.length} भुगतान`
            )}
          </div>
        </DepthCard>

        <DepthCard glow="rose">
          <span className="text-xs sm:text-sm uppercase tracking-wider font-mono text-slate-400 font-bold">
            {L('Active Threat Flags', 'ಸಕ್ರಿಯ ಬೆದರಿಕೆ ಗುರುತುಗಳು', 'सक्रिय खतरा फ्लैग')}
          </span>
          <div className="text-2xl sm:text-3xl font-black font-mono text-rose-400 mt-1">
            {totalFlagged}
          </div>
          <div className="text-xs sm:text-sm text-rose-400 font-medium mt-1">
            {L(
              'High/Critical findings & flagged VPAs',
              'ಹೆಚ್ಚು/ಗಂಭೀರ ಅಪಾಯಗಳು ಮತ್ತು ಗುರುತಿಸಿದ VPAಗಳು',
              'उच्च/गंभीर निष्कर्ष और चिह्नित VPA'
            )}
          </div>
        </DepthCard>

        <DepthCard glow="purple">
          <span className="text-xs sm:text-sm uppercase tracking-wider font-mono text-slate-400 font-bold">
            {L('Corpus Benchmark Precision', 'ಕಾರ್ಪಸ್ ಮಾನದಂಡ ನಿಖರತೆ', 'कॉर्पस बेंचमार्क सटीकता')}
          </span>
          <div className="text-2xl sm:text-3xl font-black font-mono text-purple-300 mt-1">
            {benchmark ? `${(benchmark.precision * 100).toFixed(1)}%` : '94.2%'}
          </div>
          <div className="text-xs sm:text-sm text-purple-300 font-medium mt-1">
            {L('Annotated test benchmark (v2.4)', 'ಟಿಪ್ಪಣಿ ಪರೀಕ್ಷಾ ಮಾನದಂಡ (v2.4)', 'एनोटेटेड परीक्षण बेंचमार्क (v2.4)')}
          </div>
        </DepthCard>

        <DepthCard glow="emerald">
          <span className="text-xs sm:text-sm uppercase tracking-wider font-mono text-slate-400 font-bold">
            {L('Simulator Readiness Score', 'ಸಿಮ್ಯುಲೇಟರ್ ಸಿದ್ಧತೆ ಸ್ಕೋರ್', 'सिम्युलेटर तैयारी स्कोर')}
          </span>
          <div className="text-2xl sm:text-3xl font-black font-mono text-emerald-400 mt-1">
            {simProgress.score} / 100
          </div>
          <div className="text-xs sm:text-sm text-emerald-400 font-medium mt-1">
            {L(
              `${simProgress.completedScenarioIds.length} training scenarios completed`,
              `${simProgress.completedScenarioIds.length} ತರಬೇತಿ ಸನ್ನಿವೇಶಗಳು ಪೂರ್ಣಗೊಂಡಿವೆ`,
              `${simProgress.completedScenarioIds.length} प्रशिक्षण परिदृश्य पूर्ण`
            )}
          </div>
        </DepthCard>
      </div>

      {/* Live Telemetry Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <HolographicPanel
          title={t('dashboard.riskDistribution')}
          subtitle={L(
            'Computed from stored cases, scam scans, Secure Pay & VPA watchlist',
            'ಸಂಗ್ರಹಿತ ಪ್ರಕರಣಗಳು, ವಂಚನೆ ಸ್ಕ್ಯಾನ್‌ಗಳು, ಸೆಕ್ಯೂರ್ ಪೇ ಮತ್ತು VPA ಪಟ್ಟಿಯಿಂದ ಲೆಕ್ಕಹಾಕಲಾಗಿದೆ',
            'सहेजे गए मामलों, घोटाला स्कैन, सिक्योर पे और VPA वॉचलिस्ट से गणना की गई'
          )}
          icon={<TrendingUp className="h-5 w-5 text-cyan-400" />}
          glow="cyan"
        >
          <div className="py-3">
            <RiskDonutChart distribution={riskDistribution} size={185} />
          </div>
        </HolographicPanel>

        <HolographicPanel
          title={L('7-Day Stored Telemetry Timeline', '7-ದಿನದ ಸಂಗ್ರಹಿತ ಟೆಲಿಮೆಟ್ರಿ ಟೈಮ್‌ಲೈನ್', '7-दिवसीय सहेजी गई टेलीमेट्री समयरेखा')}
          subtitle={L(
            'Recorded events vs high-risk flags from persistent FinShield logs',
            'FinShield ಲಾಗ್‌ಗಳಿಂದ ದಾಖಲಾದ ಘಟನೆಗಳು ಮತ್ತು ಹೆಚ್ಚಿನ ಅಪಾಯದ ಗುರುತುಗಳು',
            'FinShield लॉग से दर्ज घटनाएं बनाम उच्च-जोखिम फ्लैग'
          )}
          icon={<TrendingUp className="h-5 w-5 text-purple-400" />}
          glow="purple"
          className="lg:col-span-2 min-w-0"
          headerAction={
            <div className="flex items-center gap-3 text-xs font-mono">
              <span className="flex items-center gap-1.5 text-slate-300">
                <span className="h-2.5 w-2.5 rounded-full bg-cyan-400" /> {L('Recorded', 'ದಾಖಲಾದ', 'दर्ज')}
              </span>
              <span className="flex items-center gap-1.5 text-rose-400">
                <span className="h-2.5 w-2.5 rounded-full bg-rose-500" /> {L('Flagged', 'ಗುರುತಿಸಿದ', 'चिह्नित')}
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
            title={L('Static Benchmark Evaluation Matrix', 'ಸ್ಥಿರ ಮಾನದಂಡ ಮೌಲ್ಯಮಾಪನ ಮ್ಯಾಟ್ರಿಕ್ಸ್', 'स्थैतिक बेंचमार्क मूल्यांकन मैट्रिक्स')}
            subtitle={L(
              `${benchmark.datasetName} (${benchmark.sampleSize} annotated reference samples)`,
              `${benchmark.datasetName} (${benchmark.sampleSize} ಟಿಪ್ಪಣಿ ಉಲ್ಲೇಖ ಮಾದರಿಗಳು)`,
              `${benchmark.datasetName} (${benchmark.sampleSize} एनोटेटेड संदर्भ नमूने)`
            )}
            icon={<Cpu className="h-5 w-5 text-purple-400" />}
            glow="purple"
            className="lg:col-span-2 min-w-0"
          >
            <div className="space-y-6">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 sm:gap-3.5">
                <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-2.5 sm:p-4 text-center min-w-0">
                  <span className="text-xs font-mono text-slate-400 uppercase font-bold">
                    {L('Accuracy', 'ನಿಖರತೆ', 'सटीकता')}
                  </span>
                  <div className="text-base min-[360px]:text-lg sm:text-2xl font-black font-mono text-white mt-1 break-words">
                    {(((benchmark.confusionMatrix.truePositives + benchmark.confusionMatrix.trueNegatives) / benchmark.sampleSize) * 100).toFixed(1)}%
                  </div>
                </div>

                <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-2.5 sm:p-4 text-center min-w-0">
                  <span className="text-xs font-mono text-slate-400 uppercase font-bold">
                    {L('Precision', 'ನಿಖರ ಮೌಲ್ಯ', 'प्रिसिजन')}
                  </span>
                  <div className="text-base min-[360px]:text-lg sm:text-2xl font-black font-mono text-cyan-400 mt-1 break-words">
                    {(benchmark.precision * 100).toFixed(1)}%
                  </div>
                </div>

                <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-2.5 sm:p-4 text-center min-w-0">
                  <span className="text-xs font-mono text-slate-400 uppercase font-bold">
                    {L('Recall', 'ಪತ್ತೆ ದರ', 'रीकॉल')}
                  </span>
                  <div className="text-base min-[360px]:text-lg sm:text-2xl font-black font-mono text-emerald-400 mt-1 break-words">
                    {(benchmark.recall * 100).toFixed(1)}%
                  </div>
                </div>

                <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-2.5 sm:p-4 text-center min-w-0">
                  <span className="text-xs font-mono text-slate-400 uppercase font-bold">
                    {L('F1 Score', 'F1 ಸ್ಕೋರ್', 'F1 स्कोर')}
                  </span>
                  <div className="text-base min-[360px]:text-lg sm:text-2xl font-black font-mono text-purple-300 mt-1 break-words">
                    {benchmark.f1Score.toFixed(3)}
                  </div>
                </div>
              </div>

              <div>
                <h4 className="text-xs sm:text-sm font-bold uppercase tracking-wider text-slate-300 mb-3">
                  {L('Reference Confusion Matrix Breakdown', 'ಉಲ್ಲೇಖ ಕನ್ಫ್ಯೂಷನ್ ಮ್ಯಾಟ್ರಿಕ್ಸ್ ವಿವರ', 'संदर्भ कन्फ्यूजन मैट्रिक्स विवरण')}
                </h4>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 font-mono text-xs sm:text-sm">
                  <div className="rounded-xl border border-emerald-500/40 bg-emerald-950/20 p-4">
                    <div className="text-slate-400 text-xs">{L('True Positives (TP)', 'ನಿಜವಾದ ಪಾಸಿಟಿವ್ (TP)', 'ट्रू पॉजिटिव (TP)')}</div>
                    <div className="text-xl sm:text-2xl font-bold text-emerald-400 mt-1">
                      {benchmark.confusionMatrix.truePositives}
                    </div>
                    <div className="text-xs text-emerald-300/80 mt-1">
                      {L('Correctly identified attacks', 'ಸರಿಯಾಗಿ ಗುರುತಿಸಿದ ದಾಳಿಗಳು', 'सही ढंग से पहचाने गए हमले')}
                    </div>
                  </div>

                  <div className="rounded-xl border border-rose-500/40 bg-rose-950/20 p-4">
                    <div className="text-slate-400 text-xs">{L('False Positives (FP)', 'ತಪ್ಪು ಪಾಸಿಟಿವ್ (FP)', 'फॉल्स पॉजिटिव (FP)')}</div>
                    <div className="text-xl sm:text-2xl font-bold text-rose-400 mt-1">
                      {benchmark.confusionMatrix.falsePositives}
                    </div>
                    <div className="text-xs text-rose-300/80 mt-1">
                      {L('Legitimate flagged as scam', 'ನೈಜ ಸಂದೇಶವನ್ನು ವಂಚನೆ ಎಂದು ಗುರುತಿಸಲಾಗಿದೆ', 'वैध संदेश को घोटाला माना गया')}
                    </div>
                  </div>

                  <div className="rounded-xl border border-amber-500/40 bg-amber-950/20 p-4">
                    <div className="text-slate-400 text-xs">{L('False Negatives (FN)', 'ತಪ್ಪು ನೆಗೆಟಿವ್ (FN)', 'फॉल्स नेगेटिव (FN)')}</div>
                    <div className="text-xl sm:text-2xl font-bold text-amber-400 mt-1">
                      {benchmark.confusionMatrix.falseNegatives}
                    </div>
                    <div className="text-xs text-amber-300/80 mt-1">
                      {L('Missed fraudulent attacks', 'ತಪ್ಪಿಹೋದ ವಂಚನೆ ದಾಳಿಗಳು', 'छूटे हुए धोखाधड़ी हमले')}
                    </div>
                  </div>

                  <div className="rounded-xl border border-cyan-500/40 bg-cyan-950/20 p-4">
                    <div className="text-slate-400 text-xs">{L('True Negatives (TN)', 'ನಿಜವಾದ ನೆಗೆಟಿವ್ (TN)', 'ट्रू नेगेटिव (TN)')}</div>
                    <div className="text-xl sm:text-2xl font-bold text-cyan-400 mt-1">
                      {benchmark.confusionMatrix.trueNegatives}
                    </div>
                    <div className="text-xs text-cyan-300/80 mt-1">
                      {L('Correctly cleared nominal traffic', 'ಸರಿಯಾಗಿ ಅನುಮತಿಸಿದ ಸುರಕ್ಷಿತ ಸಂಚಾರ', 'सही ढंग से स्वीकृत सुरक्षित ट्रैफ़िक')}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </HolographicPanel>
        )}

        {/* 3D Model Confidence Core */}
        <HolographicPanel
          title={L('Neural Confidence Core', 'ನ್ಯೂರಲ್ ವಿಶ್ವಾಸಾರ್ಹತೆ ಕೋರ್', 'न्यूरल कॉन्फिडेंस कोर')}
          subtitle={L('Benchmark F1 composite score', 'ಮಾನದಂಡ F1 ಸಂಯೋಜಿತ ಸ್ಕೋರ್', 'बेंचमार्क F1 समग्र स्कोर')}
          glow="cyan"
          className="flex flex-col justify-between"
        >
          <div className="py-2 flex items-center justify-center">
            <RiskGauge3D
              score={Math.round((benchmark?.f1Score || 0.93) * 100)}
              level="Low"
              size={210}
              label={L('Neural Accuracy Index', 'ನ್ಯೂರಲ್ ನಿಖರತಾ ಸೂಚ್ಯಂಕ', 'न्यूरल सटीकता सूचकांक')}
            />
          </div>

          <div className="border-t border-slate-800 pt-4 text-center">
            <p className="text-xs sm:text-sm text-slate-300">
              {L(
                'Tight alignment between local heuristic safeguards (CSV/URL/UPI) and semantic AI or deterministic fallback threat analysis.',
                'ಸ್ಥಳೀಯ ಹ್ಯೂರಿಸ್ಟಿಕ್ ಸುರಕ್ಷತೆಗಳು (CSV/URL/UPI) ಮತ್ತು ಸೆಮ್ಯಾಂಟಿಕ್ AI ಬೆದರಿಕೆ ವಿಶ್ಲೇಷಣೆಯ ನಡುವಿನ ನಿಖರ ಹೊಂದಾಣಿಕೆ.',
                'स्थानीय ह्यूरिस्टिक सुरक्षा (CSV/URL/UPI) और सिमेंटिक AI या नियतात्मक खतरा विश्लेषण के बीच सटीक तालमेल।'
              )}
            </p>
          </div>
        </HolographicPanel>
      </div>

      {/* Stored Incident Audit Table */}
      <HolographicPanel
        title={L('Stored Incident Audit Explorer', 'ಸಂಗ್ರಹಿತ ಘಟನೆ ಆಡಿಟ್ ಅನ್ವೇಷಕ', 'सहेजे गए घटना ऑडिट एक्सप्लोरर')}
        subtitle={L(
          `${filteredIncidents.length} matching case record(s) from persistent repository`,
          `ಶಾಶ್ವತ ಭಂಡಾರದಿಂದ ${filteredIncidents.length} ಹೊಂದಾಣಿಕೆಯ ಪ್ರಕರಣ ದಾಖಲೆಗಳು`,
          `स्थायी भंडार से ${filteredIncidents.length} मेल खाने वाले केस रिकॉर्ड`
        )}
        icon={<Database className="h-5 w-5 text-cyan-400" />}
        glow="cyan"
        headerAction={
          <div className="relative w-full sm:w-auto">
            <Search className="absolute left-3 top-3 sm:top-2.5 h-4 w-4 text-slate-400" />
            <input
              type="text"
              value={anonymizedSearch}
              onChange={(e) => setAnonymizedSearch(e.target.value)}
              placeholder={L('Filter cases by ID, module, title...', 'ID, ಮಾಡ್ಯೂಲ್, ಶೀರ್ಷಿಕೆಯಿಂದ ಫಿಲ್ಟರ್ ಮಾಡಿ...', 'ID, मॉड्यूल, शीर्षक से फ़िल्टर करें...')}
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
                <span>
                  {localizeSource(inc.source)} · {localizeIncidentStatus(inc.status)}
                </span>
                <span>{formatDateTimeIST(inc.createdAt, dateLocale)}</span>
              </div>
            </div>
          ))}
          {filteredIncidents.length === 0 && (
            <div className="py-6 text-center text-slate-400 text-xs">
              {L('No stored incidents match your filter.', 'ನಿಮ್ಮ ಫಿಲ್ಟರ್‌ಗೆ ಯಾವುದೇ ಸಂಗ್ರಹಿತ ಘಟನೆಗಳು ಹೊಂದಿಕೆಯಾಗುತ್ತಿಲ್ಲ.', 'आपके फ़िल्टर से कोई सहेजी गई घटना मेल नहीं खाती।')}
            </div>
          )}
        </div>

        {/* Desktop Table (>= 768px) */}
        <div className="hidden md:block w-full max-w-full overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-800 text-xs font-bold uppercase tracking-wider text-slate-400">
                <th className="py-2.5 px-3">{L('Case #', 'ಪ್ರಕರಣ #', 'केस #')}</th>
                <th className="py-2.5 px-3">{t('casePortal.caseTitle')}</th>
                <th className="py-2.5 px-3">{L('Source Module', 'ಮೂಲ ಮಾಡ್ಯೂಲ್', 'स्रोत मॉड्यूल')}</th>
                <th className="py-2.5 px-3">{t('common.severity')}</th>
                <th className="py-2.5 px-3">{t('common.status')}</th>
                <th className="py-2.5 px-3">{t('common.date')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60 text-xs sm:text-sm">
              {filteredIncidents.slice(0, 12).map((inc) => (
                <tr key={inc.id} className="hover:bg-slate-800/35">
                  <td className="py-2.5 px-3 font-mono font-bold text-cyan-300">{inc.caseNumber}</td>
                  <td className="py-2.5 px-3 font-medium text-white">{inc.title}</td>
                  <td className="py-2.5 px-3 font-mono text-slate-300">{localizeSource(inc.source)}</td>
                  <td className="py-2.5 px-3">
                    <RiskBadge level={inc.riskLevel} score={inc.riskScore} size="sm" />
                  </td>
                  <td className="py-2.5 px-3 font-mono text-slate-300">
                    {localizeIncidentStatus(inc.status)}
                  </td>
                  <td className="py-2.5 px-3 font-mono text-slate-400 whitespace-nowrap">
                    {formatDateTimeIST(inc.createdAt, dateLocale)}
                  </td>
                </tr>
              ))}
              {filteredIncidents.length === 0 && (
                <tr>
                  <td colSpan={6} className="py-6 text-center text-slate-400 text-xs sm:text-sm">
                    {L('No stored incidents match your filter.', 'ನಿಮ್ಮ ಫಿಲ್ಟರ್‌ಗೆ ಯಾವುದೇ ಸಂಗ್ರಹಿತ ಘಟನೆಗಳು ಹೊಂದಿಕೆಯಾಗುತ್ತಿಲ್ಲ.', 'आपके फ़िल्टर से कोई सहेजी गई घटना मेल नहीं खाती।')}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </HolographicPanel>

      {/* Rule Tuning and Sensitivity Controls */}
      <HolographicPanel
        title={t('adminIntel.tabSettings')}
        subtitle={t('lang.sensitivityHint')}
        icon={<Settings2 className="h-5 w-5 text-cyan-400" />}
        glow="cyan"
      >
        <div className="space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-4 rounded-xl border border-slate-800 bg-[#060c1d]">
            <div>
              <div className="text-sm sm:text-base font-bold text-white">
                {t('lang.detectionSensitivity')} ({localizeSensitivity(ruleSensitivity)}):
              </div>
              <div className="text-xs sm:text-sm text-slate-400 mt-0.5">
                {t('lang.sensitivityHint')}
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
                  {localizeSensitivity(lvl)}
                </button>
              ))}
            </div>
          </div>

          {/* Feedback log */}
          <div>
            <h4 className="text-xs sm:text-sm font-bold uppercase tracking-wider text-slate-300 mb-3">
              {L(
                `Analyst Feedback & Disputed Detections (${feedbackList.length})`,
                `ವಿಶ್ಲೇಷಕರ ಪ್ರತಿಕ್ರಿಯೆ ಮತ್ತು ವಿವಾದಿತ ಪತ್ತೆಗಳು (${feedbackList.length})`,
                `विश्लेषक प्रतिक्रिया और विवादित पहचान (${feedbackList.length})`
              )}
            </h4>

            <div className="space-y-2.5 mb-4">
              {feedbackList.map((fb) => (
                <div
                  key={fb.id}
                  className="rounded-xl border border-slate-800 bg-slate-900/60 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                >
                  <div className="space-y-1 min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs sm:text-sm font-bold text-white">
                        {localizeRuleName(fb.rule)}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded text-[11px] font-mono font-bold ${
                          fb.type === 'True Positive'
                            ? 'bg-emerald-950 text-emerald-300 border border-emerald-500/30'
                            : 'bg-rose-950 text-rose-300 border border-rose-500/30'
                        }`}
                      >
                        {localizeFeedbackType(fb.type)}
                      </span>
                    </div>
                    <p className="text-xs sm:text-sm text-slate-300 [overflow-wrap:anywhere]">{fb.comment}</p>
                  </div>

                  <span className="text-xs font-mono text-slate-400 shrink-0">
                    {formatDateTime(fb.timestamp) || fb.timestamp}
                  </span>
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
                    {localizeRuleName(rule)}
                  </option>
                ))}
              </select>

              <input
                type="text"
                value={newFeedbackComment}
                onChange={(e) => setNewFeedbackComment(e.target.value)}
                placeholder={L(
                  'Log false-positive dispute or rule performance comment...',
                  'ತಪ್ಪು-ಪಾಸಿಟಿವ್ ವಿವಾದ ಅಥವಾ ನಿಯಮದ ಕಾರ್ಯಕ್ಷಮತೆಯ ಟಿಪ್ಪಣಿಯನ್ನು ದಾಖಲಿಸಿ...',
                  'गलत-पॉजिटिव विवाद या नियम प्रदर्शन टिप्पणी दर्ज करें...'
                )}
                className="w-full md:flex-1 min-w-0 min-h-[44px] md:min-h-0 rounded-xl border border-slate-700 bg-[#050a17] px-4 py-2.5 text-base sm:text-sm text-slate-200 placeholder-slate-500 focus:border-cyan-500 focus:outline-none"
              />

              <select
                value={newFeedbackType}
                onChange={(e) => setNewFeedbackType(e.target.value as 'True Positive' | 'False Positive')}
                className="w-full md:w-auto min-w-0 min-h-[44px] md:min-h-0 rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-base sm:text-sm text-slate-200 focus:border-cyan-500 focus:outline-none"
              >
                <option value="True Positive">{localizeFeedbackType('True Positive')}</option>
                <option value="False Positive">{localizeFeedbackType('False Positive')}</option>
              </select>

              <ThreeDButton variant="secondary" size="sm" type="submit" className="w-full md:w-auto">
                {L('Submit Feedback', 'ಪ್ರತಿಕ್ರಿಯೆ ಸಲ್ಲಿಸಿ', 'प्रतिक्रिया सबमिट करें')}
              </ThreeDButton>
            </form>
          </div>
        </div>
      </HolographicPanel>
    </div>
  );
};
