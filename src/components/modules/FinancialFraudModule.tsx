import React, { useState, useEffect, useMemo } from 'react';
import {
  CreditCard,
  Upload,
  FileSpreadsheet,
  Download,
  AlertTriangle,
  CheckCircle2,
  Search,
  ArrowUpDown,
  FileText,
  ShieldAlert,
  Info,
  Send,
  Clock,
  ShieldCheck,
  ExternalLink,
  AlertCircle,
} from 'lucide-react';
import { getSyntheticDatasets } from '../../services/fraudEngine';
import { useLanguage } from '../../i18n/LanguageContext';
import { getLanguageMeta } from '../../i18n/types';
import { formatDateTimeIST } from '../../utils/dateTime';
import {
  buildDualCsvCaseAnalysis,
  exportCaseReportPdf,
  ParsedSupportingCsvFile,
  ParsedSuspectedCsvFile,
  SAMPLE_SUPPORTING_DETAILS_CSV,
  SAMPLE_SUSPECTED_TRANSACTIONS_CSV,
  SYNTHETIC_SUPPORTING_CSVS,
  validateAndParseSupportingCsv,
  validateAndParseSuspectedCsv,
} from '../../services/transactionCaseHelper';
import { submitCybersecurityCase } from '../../services/api';
import {
  CybersecurityCaseRecord,
  CybersecuritySeverityLevel,
  DualCsvCaseDraftSummary,
  HelpCenterSessionInfo,
  IncidentRecord,
  RiskLevel,
} from '../../types';
import { RiskBadge } from '../common/RiskBadge';
import { HolographicPanel } from '../3d/HolographicPanel';
import { DepthCard } from '../3d/DepthCard';
import { ThreeDButton } from '../3d/ThreeDButton';
import { RiskGauge3D } from '../3d/RiskGauge3D';

interface FinancialFraudModuleProps {
  incidents?: IncidentRecord[];
  onSaveAsIncident: (
    incident: Omit<IncidentRecord, 'id' | 'caseNumber' | 'createdAt' | 'updatedAt' | 'notes'>
  ) => Promise<IncidentRecord | void> | void;
  onSyncIncident?: (incident: IncidentRecord) => void;
  authSession?: HelpCenterSessionInfo | null;
  onRequireAuth?: (featureLabel?: string) => void;
}

const MAX_CSV_UPLOAD_BYTES = 2 * 1024 * 1024;

function createSubmissionKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `txcase-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export const FinancialFraudModule: React.FC<FinancialFraudModuleProps> = ({
  incidents = [],
  onSaveAsIncident,
  authSession,
  onRequireAuth,
}) => {
  const { language, localizeCaseStatus, formatDateTime } = useLanguage();
  const dateLocale = getLanguageMeta(language).dateLocale;
  const L = (enText: string, knText: string, hiText: string) =>
    language === 'kn' ? knText : language === 'hi' ? hiText : enText;
  const datasets = useMemo(() => getSyntheticDatasets(language), [language]);

  const [selectedDatasetIndex, setSelectedDatasetIndex] = useState<number | null>(0);
  const [suspectedParsed, setSuspectedParsed] = useState<ParsedSuspectedCsvFile | null>(null);
  const [supportingParsed, setSupportingParsed] = useState<ParsedSupportingCsvFile | null>(null);
  const [reporterName, setReporterName] = useState(authSession?.displayName || '');
  const [reporterEmail, setReporterEmail] = useState(authSession?.email || '');
  const [complainantNote, setComplainantNote] = useState('');

  const [searchFilter, setSearchFilter] = useState('');
  const [riskFilter, setRiskFilter] = useState<string>('ALL');
  const [sortField, setSortField] = useState<'amount' | 'riskScore' | 'timestamp'>('riskScore');
  const [sortAsc, setSortAsc] = useState(false);
  const [showAllRecords, setShowAllRecords] = useState(false);

  const [submittingComplaint, setSubmittingComplaint] = useState(false);
  const [submittedDbCase, setSubmittedDbCase] = useState<CybersecurityCaseRecord | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [idempotencyKey, setIdempotencyKey] = useState<string>(() => createSubmissionKey());

  // Initialize with pre-configured paired datasets
  useEffect(() => {
    loadDatasetPair(0);
  }, []);

  const loadDatasetPair = (idx: number) => {
    const dataset = getSyntheticDatasets(language)[idx];
    const supportingDs = SYNTHETIC_SUPPORTING_CSVS[idx] || SYNTHETIC_SUPPORTING_CSVS[0];
    setSelectedDatasetIndex(idx);
    setSuspectedParsed(
      validateAndParseSuspectedCsv(
        dataset.dataCsv,
        `${dataset.name.toLowerCase().replace(/[^a-z0-9]+/g, '_')}.csv`
      )
    );
    setSupportingParsed(
      validateAndParseSupportingCsv(supportingDs.dataCsv, supportingDs.fileName)
    );
    setSubmittedDbCase(null);
    setSubmitError(null);
    setIdempotencyKey(createSubmissionKey());
    setShowAllRecords(false);
  };

  const handleSuspectedCsvUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setSelectedDatasetIndex(null);
    setSubmittedDbCase(null);
    setSubmitError(null);
    setIdempotencyKey(createSubmissionKey());

    if (file.size > MAX_CSV_UPLOAD_BYTES) {
      const sizeMsg = L(
        `"${file.name}" exceeds the 2 MB limit.`,
        `"${file.name}" 2 MB ಮಿತಿಯನ್ನು ಮೀರಿದೆ.`,
        `"${file.name}" 2 MB सीमा से अधिक है।`
      );
      setSuspectedParsed({
        ok: false,
        fileName: file.name,
        batchFingerprint: `err-${file.name}`,
        summary: {
          datasetName: file.name,
          totalTransactions: 0,
          flaggedCount: 0,
          totalFlaggedAmount: 0,
          totalVolume: 0,
          avgRiskScore: 0,
          riskDistribution: { Low: 0, Medium: 0, High: 0, Critical: 0 },
          anomaliesDetected: [],
          records: [],
        },
        validation: {
          valid: false,
          errors: [sizeMsg],
          warnings: [],
          parsedRowsCount: 0,
        },
        metadataByIndex: [],
        errors: [sizeMsg],
        warnings: [],
      });
      return;
    }

    const reader = new FileReader();
    reader.onload = (event) => {
      const text = typeof event.target?.result === 'string' ? event.target.result : '';
      setSuspectedParsed(validateAndParseSuspectedCsv(text, file.name));
      setShowAllRecords(false);
    };
    reader.onerror = () => {
      const readErr = L(
        'Failed to read Suspected / Fraudulent Transactions CSV.',
        'ಶಂಕಿತ / ವಂಚನೆ ವಹಿವಾಟುಗಳ CSV ಓದಲು ವಿಫಲವಾಗಿದೆ.',
        'संदिग्ध / धोखाधड़ी लेनदेन CSV पढ़ने में विफल।'
      );
      setSuspectedParsed({
        ok: false,
        fileName: file.name,
        batchFingerprint: `err-${file.name}`,
        summary: {
          datasetName: file.name,
          totalTransactions: 0,
          flaggedCount: 0,
          totalFlaggedAmount: 0,
          totalVolume: 0,
          avgRiskScore: 0,
          riskDistribution: { Low: 0, Medium: 0, High: 0, Critical: 0 },
          anomaliesDetected: [],
          records: [],
        },
        validation: {
          valid: false,
          errors: [readErr],
          warnings: [],
          parsedRowsCount: 0,
        },
        metadataByIndex: [],
        errors: [readErr],
        warnings: [],
      });
    };
    reader.readAsText(file);
  };

  const handleSupportingCsvUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setSelectedDatasetIndex(null);
    setSubmittedDbCase(null);
    setSubmitError(null);
    setIdempotencyKey(createSubmissionKey());

    if (file.size > MAX_CSV_UPLOAD_BYTES) {
      setSupportingParsed({
        ok: false,
        fileName: file.name,
        contentHash: `err-${file.name}`,
        detectedColumns: [],
        records: [],
        errors: [
          L(
            `"${file.name}" exceeds the 2 MB limit.`,
            `"${file.name}" 2 MB ಮಿತಿಯನ್ನು ಮೀರಿದೆ.`,
            `"${file.name}" 2 MB सीमा से अधिक है।`
          ),
        ],
        warnings: [],
      });
      return;
    }

    const reader = new FileReader();
    reader.onload = (event) => {
      const text = typeof event.target?.result === 'string' ? event.target.result : '';
      setSupportingParsed(validateAndParseSupportingCsv(text, file.name));
    };
    reader.onerror = () => {
      setSupportingParsed({
        ok: false,
        fileName: file.name,
        contentHash: `err-${file.name}`,
        detectedColumns: [],
        records: [],
        errors: [
          L(
            'Failed to read Supporting Transaction Details CSV.',
            'ಪೂರಕ ವಹಿವಾಟು ವಿವರಗಳ CSV ಓದಲು ವಿಫಲವಾಗಿದೆ.',
            'सहायक लेनदेन विवरण CSV पढ़ने में विफल।'
          ),
        ],
        warnings: [],
      });
    };
    reader.readAsText(file);
  };

  const downloadCsvTemplate = (csvText: string, fileName: string) => {
    const blob = new Blob([csvText], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', fileName);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const summary = suspectedParsed?.ok ? suspectedParsed.summary : null;

  // Automatically prepare complaint draft from the two uploaded CSV files & analysis results
  const complaintDraft = useMemo<DualCsvCaseDraftSummary | null>(() => {
    if (!suspectedParsed?.ok || !supportingParsed?.ok) return null;
    return buildDualCsvCaseAnalysis(suspectedParsed, supportingParsed, complainantNote);
  }, [suspectedParsed, supportingParsed, complainantNote]);

  // Check if Incident Center already holds a draft/submitted record for this CSV pair
  const existingBatchIncident = useMemo(() => {
    if (!complaintDraft?.batchFingerprint) return null;
    return (
      incidents.find(
        (inc) => inc.caseReport?.batchFingerprint === complaintDraft.batchFingerprint
      ) || null
    );
  }, [incidents, complaintDraft?.batchFingerprint]);

  const crossCheckLookup = useMemo(() => {
    const map = new Map<
      string,
      {
        upiId?: string;
        utrRef?: string;
        bankChannel?: string;
        riskScore: number;
        riskLevel: RiskLevel;
        fraudIndicators: string[];
        supportingEvidence: string[];
      }
    >();
    if (!complaintDraft) return map;
    for (const item of complaintDraft.suspiciousTransactions) {
      map.set(item.transactionId, item);
    }
    return map;
  }, [complaintDraft]);

  const enrichedRecords = useMemo(() => {
    if (!summary) return [];
    return summary.records.map((rec, idx) => {
      const meta = suspectedParsed?.metadataByIndex[idx];
      const correlated = crossCheckLookup.get(rec.id);
      return {
        ...rec,
        upiId: correlated?.upiId || meta?.upiId,
        utrRef: correlated?.utrRef || meta?.utrRef,
        bankChannel: correlated?.bankChannel,
        riskScore: correlated ? correlated.riskScore : rec.riskScore,
        riskLevel: correlated ? correlated.riskLevel : rec.riskLevel,
        riskFactors: correlated ? correlated.fraudIndicators : rec.riskFactors,
        supportingEvidence: correlated?.supportingEvidence || [],
        flagged: correlated ? true : rec.flagged,
      };
    });
  }, [summary, suspectedParsed, crossCheckLookup]);

  const effectiveFlaggedCount = complaintDraft
    ? complaintDraft.suspiciousCount
    : summary?.flaggedCount || 0;

  const effectiveSuspectedAmount = complaintDraft
    ? complaintDraft.suspectedFraudAmount
    : summary?.totalFlaggedAmount || 0;

  const effectiveBatchRiskLevel: RiskLevel = useMemo(() => {
    if (enrichedRecords.some((r) => r.riskLevel === 'Critical')) return 'Critical';
    if (enrichedRecords.some((r) => r.riskLevel === 'High')) return 'High';
    if (enrichedRecords.some((r) => r.riskLevel === 'Medium')) return 'Medium';
    return 'Low';
  }, [enrichedRecords]);

  // Direct internal submission into CybersecurityCases DB (no external portal API key required)
  const handleSubmitCybercrimeComplaint = async () => {
    if (!authSession?.isAuthenticated) {
      onRequireAuth?.(
        L(
          'Submit Cybercrime Fraud Case',
          'ಸೈಬರ್ ಅಪರಾಧ ವಂಚನೆ ಪ್ರಕರಣ ಸಲ್ಲಿಸಿ',
          'साइबर अपराध धोखाधड़ी मामला दर्ज करें'
        )
      );
      return;
    }
    if (!complaintDraft || complaintDraft.suspiciousCount === 0 || submittingComplaint) {
      return;
    }

    const trimmedName = reporterName.trim();
    const trimmedEmail = reporterEmail.trim();
    if (trimmedName.length < 2) {
      setSubmitError(
        L(
          'Please enter your Reporter Name (minimum 2 characters) before submitting.',
          'ಸಲ್ಲಿಸುವ ಮೊದಲು ದಯವಿಟ್ಟು ನಿಮ್ಮ ವರದಿಗಾರರ ಹೆಸರನ್ನು (ಕನಿಷ್ಠ 2 ಅಕ್ಷರಗಳು) ನಮೂದಿಸಿ.',
          'सबमिट करने से पहले कृपया अपना रिपोर्टर नाम (न्यूनतम 2 अक्षर) दर्ज करें।'
        )
      );
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setSubmitError(
        L(
          'Please enter a valid Reporter Email address before submitting.',
          'ಸಲ್ಲಿಸುವ ಮೊದಲು ದಯವಿಟ್ಟು ಮಾನ್ಯ ವರದಿಗಾರರ ಇಮೇಲ್ ವಿಳಾಸವನ್ನು ನಮೂದಿಸಿ.',
          'सबमिट करने से पहले कृपया एक मान्य रिपोर्टर ईमेल पता दर्ज करें।'
        )
      );
      return;
    }

    setSubmittingComplaint(true);
    setSubmitError(null);

    const highestScore =
      complaintDraft.suspiciousTransactions.length > 0
        ? Math.max(...complaintDraft.suspiciousTransactions.map((t) => t.riskScore))
        : summary?.avgRiskScore || 65;

    const caseRiskLevel: CybersecuritySeverityLevel = complaintDraft.suspiciousTransactions.some(
      (t) => t.riskLevel === 'Critical'
    )
      ? 'Critical'
      : 'High';

    const caseTitle = `Transaction Fraud Case: ${complaintDraft.suspectedFileName} (${complaintDraft.suspiciousCount} suspicious)`;
    const descriptionLines = [
      `Analyzed ${complaintDraft.totalTransactionsReviewed} transactions across "${complaintDraft.suspectedFileName}" and "${complaintDraft.supportingFileName}".`,
      `Detected ${complaintDraft.suspiciousCount} suspicious transactions totaling INR ${complaintDraft.suspectedFraudAmount.toLocaleString('en-IN')} (${complaintDraft.dateRangeLabel}).`,
      complainantNote.trim() ? `Complainant Statement: ${complainantNote.trim()}` : '',
      'Top Flagged Transactions:',
      ...complaintDraft.suspiciousTransactions
        .slice(0, 8)
        .map(
          (t) =>
            `- ${t.transactionId} | INR ${t.amount} | ${t.upiId || t.recipientId}${
              t.utrRef ? ` | ${t.utrRef}` : ''
            } | ${t.fraudIndicators.join('; ')}`
        ),
    ].filter(Boolean);

    const evidenceNotes = [
      `Transaction IDs: ${complaintDraft.transactionIds.join(', ') || 'None'}`,
      `Payment Refs: ${complaintDraft.paymentReferences.join(' | ') || 'None'}`,
    ].join(' | ');

    try {
      const { caseRecord } = await submitCybersecurityCase({
        reporterName: trimmedName,
        reporterEmail: trimmedEmail,
        caseTitle,
        incidentType: 'Transaction Ledger Anomaly',
        description: descriptionLines.join('\n'),
        severityLevel: caseRiskLevel,
        evidenceNotes,
        idempotencyKey,
      });

      setSubmittedDbCase(caseRecord);
      setComplainantNote('');
      setIdempotencyKey(createSubmissionKey());

      // Also sync summary into Incident Center Threat Repository best-effort
      try {
        await onSaveAsIncident({
          title: caseTitle,
          summary: descriptionLines.slice(0, 2).join(' '),
          rawDataSnippet: descriptionLines.join('\n'),
          riskLevel: caseRiskLevel,
          riskScore: Math.max(highestScore, summary?.avgRiskScore || 0),
          suspectedAmount: complaintDraft.suspectedFraudAmount,
          detectedIndicators:
            complaintDraft.fraudIndicators.length > 0
              ? complaintDraft.fraudIndicators
              : ['Cross-checked Transaction Fraud Dossier'],
          recommendedActions: [
            'Track case progress in Incident Center -> My Reports / Track Cases.',
            'Download and review the prepared PDF complaint draft.',
            'Complete any independent official filing on https://cybercrime.gov.in/ or dial 1930 in India.',
          ],
          source: 'Transaction CSV',
          status: 'New',
          caseReport: complaintDraft,
        });
      } catch {
        // Non-fatal: CybersecurityCases DB save already succeeded
      }
    } catch (err: any) {
      setSubmitError(
        err?.message ||
          L(
            'Database submission failed. Your case was not saved. Please verify your details and retry.',
            'ಡೇಟಾಬೇಸ್ ಸಲ್ಲಿಕೆ ವಿಫಲವಾಗಿದೆ. ನಿಮ್ಮ ದೂರನ್ನು ಉಳಿಸಲಾಗಿಲ್ಲ. ದಯವಿಟ್ಟು ವಿವರಗಳನ್ನು ಪರಿಶೀಲಿಸಿ ಮತ್ತು ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ.',
            'डेटाबेस सबमिशन विफल रहा। आपका केस सहेजा नहीं गया। कृपया विवरण जांचें और पुनः प्रयास करें।'
          )
      );
    } finally {
      setSubmittingComplaint(false);
    }
  };

  const activeCaseRecord = existingBatchIncident;
  const isConfirmedSubmitted = Boolean(submittedDbCase);

  const handleExportSummary = () => {
    if (!summary) return;
    const payload = complaintDraft ? { summary, complaintDraft } : summary;
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', `finshield_fraud_audit_${Date.now()}.json`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const filteredRecords = enrichedRecords
    .filter((r) => {
      const q = searchFilter.toLowerCase();
      const matchSearch =
        r.id.toLowerCase().includes(q) ||
        r.accountId.toLowerCase().includes(q) ||
        r.recipientId.toLowerCase().includes(q) ||
        (r.upiId && r.upiId.toLowerCase().includes(q)) ||
        (r.utrRef && r.utrRef.toLowerCase().includes(q)) ||
        (r.deviceCity && r.deviceCity.toLowerCase().includes(q));

      const matchRisk =
        riskFilter === 'ALL'
          ? true
          : riskFilter === 'FLAGGED'
          ? r.flagged
          : r.riskLevel.toUpperCase() === riskFilter.toUpperCase();

      return matchSearch && matchRisk;
    })
    .sort((a, b) => {
      if (sortField === 'amount') {
        return sortAsc ? a.amount - b.amount : b.amount - a.amount;
      }
      if (sortField === 'riskScore') {
        return sortAsc ? a.riskScore - b.riskScore : b.riskScore - a.riskScore;
      }
      return sortAsc
        ? new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime()
        : new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime();
    });

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-800/80 pb-5">
        <div className="min-w-0">
          <h2 className="text-xl sm:text-3xl font-black text-white flex items-start sm:items-center gap-2.5 sm:gap-3">
            <CreditCard className="h-6 w-6 sm:h-7 sm:w-7 text-cyan-400 shrink-0 mt-0.5 sm:mt-0" />
            <span>
              {L(
                'Financial Transaction Fraud & Anomaly Audit',
                'ಹಣಕಾಸು ವಹಿವಾಟು ವಂಚನೆ ಮತ್ತು ಅಸಹಜತೆ ಲೆಕ್ಕಪರಿಶೋಧನೆ',
                'वित्तीय लेनदेन धोखाधड़ी और विसंगति ऑडिट'
              )}
            </span>
          </h2>
          <p className="text-sm sm:text-base text-slate-300 mt-1.5 leading-relaxed">
            {L(
              'Statistical Z-score variance, rapid-velocity bursts, supporting-evidence correlation, and automated cybercrime complaint preparation.',
              'ಸಾಂಖ್ಯಿಕ Z-ಸ್ಕೋರ್ ವ್ಯತ್ಯಾಸ, ವೇಗದ ವಹಿವಾಟು ಸ್ಫೋಟಗಳು, ಪೂರಕ ಸಾಕ್ಷ್ಯ ಹೊಂದಾಣಿಕೆ ಮತ್ತು ಸ್ವಯಂಚಾಲಿತ ಸೈಬರ್ ಅಪರಾಧ ದೂರು ತಯಾರಿ.',
              'सांख्यिकीय Z-स्कोर विचरण, तेज़-गति लेनदेन बर्स्ट, सहायक साक्ष्य सहसंबंध और स्वचालित साइबर अपराध शिकायत तैयारी।'
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 w-full sm:w-auto">
          <ThreeDButton
            variant="secondary"
            size="md"
            icon={<Download className="h-4 w-4" />}
            onClick={handleExportSummary}
            disabled={!summary}
            className="w-full sm:w-auto"
          >
            {L('Export Audit Summary', 'ಲೆಕ್ಕಪರಿಶೋಧನೆ ಸಾರಾಂಶ ರಫ್ತು ಮಾಡಿ', 'ऑडिट सारांश निर्यात करें')}
          </ThreeDButton>
        </div>
      </div>

      {/* Pre-Configured Datasets Selector */}
      <HolographicPanel
        title={L('Pre-Configured Datasets', 'ಪೂರ್ವ-ಸಂರಚಿತ ಡೇಟಾಸೆಟ್‌ಗಳು', 'पूर्व-कॉन्फ़िगर डेटासेट')}
        subtitle={L(
          'Paired transaction & supporting evidence batches for evaluation',
          'ಮೌಲ್ಯಮಾಪನಕ್ಕಾಗಿ ಜೋಡಿಸಲಾದ ವಹಿವಾಟು ಮತ್ತು ಪೂರಕ ಸಾಕ್ಷ್ಯ ಬ್ಯಾಚ್‌ಗಳು',
          'मूल्यांकन के लिए युग्मित लेनदेन और सहायक साक्ष्य बैच'
        )}
        icon={<FileSpreadsheet className="h-5 w-5 text-cyan-400" />}
        glow="cyan"
      >
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {datasets.map((ds, idx) => (
            <button
              key={idx}
              type="button"
              onClick={() => loadDatasetPair(idx)}
              className={`rounded-xl border p-4 text-left transition-all cursor-pointer ${
                selectedDatasetIndex === idx
                  ? 'border-cyan-400 bg-cyan-950/40 text-white shadow-lg shadow-cyan-500/20'
                  : 'border-slate-800 bg-slate-900/60 text-slate-300 hover:border-slate-700 hover:text-white'
              }`}
            >
              <div className="font-bold text-sm sm:text-base leading-snug text-white">
                {ds.name}
              </div>
              <div className="text-xs sm:text-sm text-slate-400 mt-1.5 line-clamp-2 leading-relaxed">
                {ds.description}
              </div>
            </button>
          ))}
        </div>
      </HolographicPanel>

      {/* Single Pair of CSV Uploads */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <HolographicPanel
          title={L(
            '1. Suspected / Fraudulent Transactions CSV',
            '1. ಶಂಕಿತ / ವಂಚನೆ ವಹಿವಾಟುಗಳ CSV',
            '1. संदिग्ध / धोखाधड़ी लेनदेन CSV'
          )}
          subtitle={L(
            'Primary transaction records (ID, timestamp, amount, sender, recipient, UPI)',
            'ಪ್ರಾಥಮಿಕ ವಹಿವಾಟು ದಾಖಲೆಗಳು (ID, ಸಮಯ, ಮೊತ್ತ, ಕಳುಹಿಸುವವರು, ಸ್ವೀಕರಿಸುವವರು, UPI)',
            'प्राथमिक लेनदेन रिकॉर्ड (ID, समय, राशि, प्रेषक, प्राप्तकर्ता, UPI)'
          )}
          icon={<Upload className="h-5 w-5 text-cyan-400" />}
          glow="cyan"
        >
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="inline-flex min-h-[40px] items-center gap-2 px-4 py-2 rounded-xl bg-cyan-500/20 border border-cyan-500/40 text-sm font-bold text-cyan-200 cursor-pointer hover:bg-cyan-500/30 transition-colors">
                <Upload className="h-4 w-4 text-cyan-300" />
                <span>{L('Upload Suspected CSV', 'ಶಂಕಿತ CSV ಅಪ್‌ಲೋಡ್ ಮಾಡಿ', 'संदिग्ध CSV अपलोड करें')}</span>
                <input
                  type="file"
                  accept=".csv,text/csv"
                  onChange={handleSuspectedCsvUpload}
                  className="hidden"
                />
              </label>

              <button
                type="button"
                onClick={() =>
                  downloadCsvTemplate(
                    SAMPLE_SUSPECTED_TRANSACTIONS_CSV,
                    'sample_suspected_transactions.csv'
                  )
                }
                className="text-xs text-slate-400 hover:text-cyan-300 underline font-mono inline-flex items-center gap-1 cursor-pointer"
              >
                <Download className="h-3.5 w-3.5" />
                <span>{L('Sample CSV', 'ಮಾದರಿ CSV', 'सैंपल CSV')}</span>
              </button>
            </div>

            {suspectedParsed && (
              <div
                className={`rounded-xl border p-3.5 text-xs sm:text-sm flex items-start gap-2.5 ${
                  suspectedParsed.ok
                    ? 'border-emerald-500/40 bg-emerald-950/25 text-emerald-200'
                    : 'border-rose-500/40 bg-rose-950/30 text-rose-200'
                }`}
              >
                {suspectedParsed.ok ? (
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400 mt-0.5" />
                ) : (
                  <AlertTriangle className="h-4 w-4 shrink-0 text-rose-400 mt-0.5" />
                )}
                <div className="min-w-0 space-y-1">
                  <div className="font-mono font-bold break-all">
                    {suspectedParsed.fileName}
                  </div>
                  <div>
                    {suspectedParsed.ok
                      ? L(
                          `Validated · ${suspectedParsed.summary.totalTransactions} transactions detected`,
                          `ಪರಿಶೀಲಿಸಲಾಗಿದೆ · ${suspectedParsed.summary.totalTransactions} ವಹಿವಾಟುಗಳು ಪತ್ತೆಯಾಗಿವೆ`,
                          `सत्यापित · ${suspectedParsed.summary.totalTransactions} लेनदेन मिले`
                        )
                      : suspectedParsed.errors.join(' ')}
                  </div>
                </div>
              </div>
            )}
          </div>
        </HolographicPanel>

        <HolographicPanel
          title={L(
            '2. Supporting Transaction Details CSV',
            '2. ಪೂರಕ ವಹಿವಾಟು ವಿವರಗಳ CSV',
            '2. सहायक लेनदेन विवरण CSV'
          )}
          subtitle={L(
            'Bank channels, UTR references, device/IP info, and dispute evidence',
            'ಬ್ಯಾಂಕ್ ಚಾನೆಲ್‌ಗಳು, UTR ಉಲ್ಲೇಖಗಳು, ಸಾಧನ/IP ಮಾಹಿತಿ ಮತ್ತು ವಿವಾದ ಸಾಕ್ಷ್ಯ',
            'बैंक चैनल, UTR संदर्भ, डिवाइस/IP जानकारी और विवाद साक्ष्य'
          )}
          icon={<FileText className="h-5 w-5 text-purple-400" />}
          glow="purple"
        >
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="inline-flex min-h-[40px] items-center gap-2 px-4 py-2 rounded-xl bg-purple-500/20 border border-purple-500/40 text-sm font-bold text-purple-200 cursor-pointer hover:bg-purple-500/30 transition-colors">
                <Upload className="h-4 w-4 text-purple-300" />
                <span>{L('Upload Supporting CSV', 'ಪೂರಕ CSV ಅಪ್‌ಲೋಡ್ ಮಾಡಿ', 'सहायक CSV अपलोड करें')}</span>
                <input
                  type="file"
                  accept=".csv,text/csv"
                  onChange={handleSupportingCsvUpload}
                  className="hidden"
                />
              </label>

              <button
                type="button"
                onClick={() =>
                  downloadCsvTemplate(
                    SAMPLE_SUPPORTING_DETAILS_CSV,
                    'sample_supporting_details.csv'
                  )
                }
                className="text-xs text-slate-400 hover:text-cyan-300 underline font-mono inline-flex items-center gap-1 cursor-pointer"
              >
                <Download className="h-3.5 w-3.5" />
                <span>{L('Sample CSV', 'ಮಾದರಿ CSV', 'सैंपल CSV')}</span>
              </button>
            </div>

            {supportingParsed ? (
              <div
                className={`rounded-xl border p-3.5 text-xs sm:text-sm flex items-start gap-2.5 ${
                  supportingParsed.ok
                    ? 'border-emerald-500/40 bg-emerald-950/25 text-emerald-200'
                    : 'border-rose-500/40 bg-rose-950/30 text-rose-200'
                }`}
              >
                {supportingParsed.ok ? (
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400 mt-0.5" />
                ) : (
                  <AlertTriangle className="h-4 w-4 shrink-0 text-rose-400 mt-0.5" />
                )}
                <div className="min-w-0 space-y-1">
                  <div className="font-mono font-bold break-all">
                    {supportingParsed.fileName}
                  </div>
                  <div>
                    {supportingParsed.ok
                      ? L(
                          `Validated · ${supportingParsed.records.length} supporting records correlated`,
                          `ಪರಿಶೀಲಿಸಲಾಗಿದೆ · ${supportingParsed.records.length} ಪೂರಕ ದಾಖಲೆಗಳನ್ನು ಹೊಂದಿಸಲಾಗಿದೆ`,
                          `सत्यापित · ${supportingParsed.records.length} सहायक रिकॉर्ड सहसंबद्ध`
                        )
                      : supportingParsed.errors.join(' ')}
                  </div>
                  {supportingParsed.warnings.length > 0 && (
                    <div className="text-amber-300 font-mono text-[11px]">
                      {supportingParsed.warnings[0]}
                    </div>
                  )}
                </div>
              </div>
            ) : (
              <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-3.5 text-xs text-slate-400">
                {L(
                  'Upload Supporting Transaction Details CSV to prepare your consolidated complaint draft. Never include OTPs or UPI PINs.',
                  'ನಿಮ್ಮ ಏಕೀಕೃತ ದೂರು ಕರಡನ್ನು ಸಿದ್ಧಪಡಿಸಲು ಪೂರಕ ವಹಿವಾಟು ವಿವರಗಳ CSV ಅಪ್‌ಲೋಡ್ ಮಾಡಿ. OTP ಅಥವಾ UPI PIN ಅನ್ನು ಎಂದಿಗೂ ಸೇರಿಸಬೇಡಿ.',
                  'अपना समेकित शिकायत ड्राफ्ट तैयार करने के लिए सहायक लेनदेन विवरण CSV अपलोड करें। कभी भी OTP या UPI PIN शामिल न करें।'
                )}
              </div>
            )}
          </div>
        </HolographicPanel>
      </div>

      {/* KPI Overview */}
      {summary && (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <DepthCard glow="cyan">
              <span className="text-xs sm:text-sm uppercase tracking-wider font-mono text-slate-400 font-bold">
                {L('Audited Volume', 'ಲೆಕ್ಕಪರಿಶೋಧಿಸಿದ ಮೊತ್ತ', 'ऑडिट की गई राशि')}
              </span>
              <div className="text-xl min-[360px]:text-2xl sm:text-3xl font-black font-mono text-white mt-1 break-words tabular-nums">
                ₹{summary.totalVolume.toLocaleString('en-IN')}
              </div>
              <div className="text-xs sm:text-sm text-cyan-400 font-medium mt-1">
                {L(
                  `${summary.totalTransactions} transactions reviewed`,
                  `${summary.totalTransactions} ವಹಿವಾಟುಗಳನ್ನು ಪರಿಶೀಲಿಸಲಾಗಿದೆ`,
                  `${summary.totalTransactions} लेनदेन की समीक्षा`
                )}
              </div>
            </DepthCard>

            <DepthCard glow="rose">
              <span className="text-xs sm:text-sm uppercase tracking-wider font-mono text-slate-400 font-bold">
                {L('Suspicious Transactions', 'ಶಂಕಿತ ವಹಿವಾಟುಗಳು', 'संदिग्ध लेनदेन')}
              </span>
              <div className="text-xl min-[360px]:text-2xl sm:text-3xl font-black font-mono text-rose-400 mt-1 break-words tabular-nums">
                {effectiveFlaggedCount}
              </div>
              <div className="text-xs sm:text-sm text-rose-400 font-medium mt-1">
                {L(
                  `${Math.round((effectiveFlaggedCount / (summary.totalTransactions || 1)) * 100)}% anomaly rate`,
                  `${Math.round((effectiveFlaggedCount / (summary.totalTransactions || 1)) * 100)}% ಅಸಹಜ ದರ`,
                  `${Math.round((effectiveFlaggedCount / (summary.totalTransactions || 1)) * 100)}% विसंगति दर`
                )}
              </div>
            </DepthCard>

            <DepthCard glow="amber">
              <span className="text-xs sm:text-sm uppercase tracking-wider font-mono text-slate-400 font-bold">
                {L('Suspected Fraud Amount', 'ಶಂಕಿತ ವಂಚನೆ ಮೊತ್ತ', 'संदिग्ध धोखाधड़ी राशि')}
              </span>
              <div className="text-xl min-[360px]:text-2xl sm:text-3xl font-black font-mono text-amber-400 mt-1 break-words tabular-nums">
                ₹{effectiveSuspectedAmount.toLocaleString('en-IN')}
              </div>
              <div className="text-xs sm:text-sm text-amber-400 font-medium mt-1">
                {L('Correlated flagged exposure', 'ಸಂಬಂಧಿತ ಅಪಾಯದ ಮೊತ್ತ', 'सहसंबद्ध जोखिम राशि')}
              </div>
            </DepthCard>

            <DepthCard glow="purple">
              <span className="text-xs sm:text-sm uppercase tracking-wider font-mono text-slate-400 font-bold">
                {L('Batch Risk Score', 'ಬ್ಯಾಚ್ ಅಪಾಯದ ಸ್ಕೋರ್', 'बैच जोखिम स्कोर')}
              </span>
              <div className="text-xl min-[360px]:text-2xl sm:text-3xl font-black font-mono text-purple-300 mt-1 break-words tabular-nums">
                {summary.avgRiskScore} / 100
              </div>
              <div className="text-xs sm:text-sm text-purple-300 font-medium mt-1">
                {L('Composite anomaly index', 'ಸಂಯೋಜಿತ ಅಸಹಜತೆ ಸೂಚ್ಯಂಕ', 'समग्र विसंगति सूचकांक')}
              </div>
            </DepthCard>
          </div>

          {/* Fraud Heuristics & 3D Risk Gauge */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <HolographicPanel
              title={L(
                'Identified Fraud Heuristics & Statistical Triggers',
                'ಗುರುತಿಸಲಾದ ವಂಚನೆ ಮಾದರಿಗಳು ಮತ್ತು ಸಾಂಖ್ಯಿಕ ಸೂಚನೆಗಳು',
                'पहचाने गए धोखाधड़ी पैटर्न और सांख्यिकीय ट्रिगर'
              )}
              subtitle={L(
                `${summary.anomaliesDetected.length} anomaly archetypes matched`,
                `${summary.anomaliesDetected.length} ಅಸಹಜ ಮಾದರಿಗಳು ಹೊಂದಿಕೆಯಾಗಿವೆ`,
                `${summary.anomaliesDetected.length} विसंगति पैटर्न मेल खाए`
              )}
              glow="cyan"
              className="lg:col-span-2 min-w-0"
            >
              {summary.anomaliesDetected.length > 0 ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 pt-1">
                  {summary.anomaliesDetected.map((anomaly, idx) => (
                    <div
                      key={idx}
                      className="rounded-xl border border-slate-800 bg-slate-900/70 p-4 space-y-1.5 min-w-0"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 min-w-0">
                        <span className="text-sm font-bold text-white break-words">
                          {anomaly.type}
                        </span>
                        <span className="rounded-lg bg-rose-950/80 border border-rose-500/40 px-2.5 py-0.5 text-xs font-mono font-bold text-rose-300 shrink-0">
                          {anomaly.count} {L('hits', 'ಪ್ರಕರಣಗಳು', 'मामले')}
                        </span>
                      </div>
                      <p className="text-xs sm:text-sm text-slate-300 leading-relaxed [overflow-wrap:anywhere]">
                        {anomaly.description}
                      </p>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="rounded-xl border border-emerald-500/30 bg-emerald-950/20 p-4 text-sm text-emerald-200 flex items-center gap-2.5">
                  <ShieldCheck className="h-5 w-5 text-emerald-400 shrink-0" />
                  <span>
                    {L(
                      'No statistical velocity spikes, structuring thresholds, or watchlist counterparties triggered in this batch.',
                      'ಈ ಬ್ಯಾಚ್‌ನಲ್ಲಿ ಯಾವುದೇ ವೇಗದ ವಹಿವಾಟು ಏರಿಕೆಗಳು ಅಥವಾ ಅನುಮಾನಾಸ್ಪದ ಖಾತೆಗಳು ಪತ್ತೆಯಾಗಿಲ್ಲ.',
                      'इस बैच में कोई तेज़ गति स्पाइक, स्ट्रक्चरिंग सीमा या संदिग्ध खाता ट्रिगर नहीं हुआ।'
                    )}
                  </span>
                </div>
              )}

              <div className="rounded-xl bg-slate-900/90 p-4 text-xs sm:text-sm text-slate-300 flex items-start gap-3 border border-slate-800 mt-4">
                <Info className="h-5 w-5 text-cyan-400 shrink-0 mt-0.5" />
                <span className="leading-relaxed">
                  <strong>
                    {L(
                      'Statistical Scoring Rationale:',
                      'ಸಾಂಖ್ಯಿಕ ಸ್ಕೋರಿಂಗ್ ವಿವರಣೆ:',
                      'सांख्यिकीय स्कोरिंग तर्क:'
                    )}
                  </strong>{' '}
                  {L(
                    'Risk scores combine Z-score variance, rapid transfer velocity (< 3 mins), structured smurfing thresholds, and supporting evidence telemetry from both uploaded CSV files.',
                    'ಅಪಾಯದ ಸ್ಕೋರ್‌ಗಳು Z-ಸ್ಕೋರ್ ವ್ಯತ್ಯಾಸ, ತ್ವರಿತ ವರ್ಗಾವಣೆ ವೇಗ (< 3 ನಿಮಿಷ), ರಚಿತ ಸ್ಮರ್ಫಿಂಗ್ ಮಿತಿಗಳು ಮತ್ತು ಅಪ್‌ಲೋಡ್ ಮಾಡಿದ ಎರಡೂ CSV ಫೈಲ್‌ಗಳ ಪೂರಕ ಸಾಕ್ಷ್ಯವನ್ನು ಸಂಯೋಜಿಸುತ್ತವೆ.',
                    'जोखिम स्कोर Z-स्कोर विचरण, तेज़ ट्रांसफ़र गति (< 3 मिनट), स्ट्रक्चर्ड स्मर्फिंग सीमा और दोनों अपलोड की गई CSV फ़ाइलों के सहायक साक्ष्य को जोड़ते हैं।'
                  )}
                </span>
              </div>
            </HolographicPanel>

            <HolographicPanel
              title={L('Batch Threat Core', 'ಬ್ಯಾಚ್ ಅಪಾಯ ಕೇಂದ್ರ', 'बैच खतरा केंद्र')}
              subtitle={L('Aggregated risk severity', 'ಒಟ್ಟು ಅಪಾಯದ ತೀವ್ರತೆ', 'समग्र जोखिम गंभीरता')}
              glow="rose"
              className="flex flex-col justify-center"
            >
              <div className="py-2 flex items-center justify-center">
                <RiskGauge3D
                  score={summary.avgRiskScore}
                  level={effectiveBatchRiskLevel}
                  size={210}
                  label={L('Batch Threat Severity', 'ಬ್ಯಾಚ್ ಅಪಾಯದ ತೀವ್ರತೆ', 'बैच खतरा गंभीरता')}
                />
              </div>
            </HolographicPanel>
          </div>

          {/* ONE Cybercrime Case Workflow — Automatic Draft + Submit Cybercrime Complaint */}
          <HolographicPanel
            title="Cybercrime Case & Complaint Draft"
            subtitle="Automatically prepared from both uploaded CSV files and fraud analysis results"
            icon={<ShieldAlert className="h-5 w-5 text-rose-400" />}
            glow={isConfirmedSubmitted ? 'emerald' : 'rose'}
                headerAction={
              complaintDraft && complaintDraft.suspiciousCount > 0 ? (
                submittedDbCase ? (
                  <span className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-500/45 bg-emerald-950/50 px-3 py-1.5 text-xs font-bold text-emerald-200">
                    <CheckCircle2 className="h-3.5 w-3.5 text-emerald-300" />
                    <span>Submitted ({submittedDbCase.caseId})</span>
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 rounded-xl border border-amber-500/45 bg-amber-950/50 px-3 py-1.5 text-xs font-bold text-amber-200">
                    <Clock className="h-3.5 w-3.5 text-amber-300" />
                    <span>Ready for Cybersecurity Case Submission</span>
                  </span>
                )
              ) : undefined
            }
          >
            {!complaintDraft ? (
              <div className="rounded-xl border border-amber-500/35 bg-amber-950/20 p-4 text-sm text-amber-200">
                Upload valid Suspected Transactions CSV and Supporting Transaction Details CSV files above to prepare your cybercrime complaint draft.
              </div>
            ) : complaintDraft.suspiciousCount === 0 ? (
              <div className="rounded-xl border border-emerald-500/30 bg-emerald-950/20 p-4 text-sm text-emerald-200 flex items-center gap-2.5">
                <CheckCircle2 className="h-5 w-5 text-emerald-400 shrink-0" />
                <span>
                  All {complaintDraft.totalTransactionsReviewed} analyzed transactions passed fraud checks with zero suspicious records. No cybercrime complaint draft is required.
                </span>
              </div>
            ) : (
              <div className="space-y-5">
                {/* Auto-prepared Complaint Draft Summary */}
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                  <div className="rounded-xl border border-slate-800 bg-[#050a17] p-3.5">
                    <div className="text-[11px] font-mono uppercase text-slate-400">
                      Suspicious Transactions
                    </div>
                    <div className="text-base sm:text-lg font-black font-mono text-rose-400 mt-1">
                      {complaintDraft.suspiciousCount} / {complaintDraft.totalTransactionsReviewed}
                    </div>
                  </div>
                  <div className="rounded-xl border border-slate-800 bg-[#050a17] p-3.5">
                    <div className="text-[11px] font-mono uppercase text-slate-400">
                      Total Suspected Amount
                    </div>
                    <div className="text-base sm:text-lg font-black font-mono text-amber-400 mt-1 tabular-nums">
                      ₹{complaintDraft.suspectedFraudAmount.toLocaleString('en-IN')}
                    </div>
                  </div>
                  <div className="rounded-xl border border-slate-800 bg-[#050a17] p-3.5">
                    <div className="text-[11px] font-mono uppercase text-slate-400">
                      Date Window
                    </div>
                    <div className="text-xs sm:text-sm font-mono text-slate-200 mt-1 leading-snug">
                      {complaintDraft.dateRangeLabel}
                    </div>
                  </div>
                  <div className="rounded-xl border border-slate-800 bg-[#050a17] p-3.5">
                    <div className="text-[11px] font-mono uppercase text-slate-400">
                      Submitted Case ID
                    </div>
                    <div className="text-sm sm:text-base font-black font-mono text-cyan-300 mt-1">
                      {submittedDbCase?.caseId || activeCaseRecord?.caseNumber || 'Pending Submission'}
                    </div>
                  </div>
                </div>

                {/* Transaction IDs, Amounts, Dates, Risk Scores & Supporting Evidence */}
                <div className="rounded-xl border border-slate-800 bg-[#050a17] p-4 space-y-3">
                  <div className="text-xs font-mono uppercase tracking-wider font-bold text-cyan-300">
                    Prepared Cybersecurity Case Details
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs sm:text-sm text-slate-300">
                    <div>
                      <span className="font-mono text-slate-400">Transaction IDs: </span>
                      <span className="font-mono text-cyan-200">
                        {complaintDraft.transactionIds.join(', ')}
                      </span>
                    </div>
                    <div>
                      <span className="font-mono text-slate-400">Payment / UPI Refs: </span>
                      <span className="font-mono text-slate-200 break-all">
                        {complaintDraft.paymentReferences.join(' | ') || 'Account IDs only'}
                      </span>
                    </div>
                  </div>

                  <div className="space-y-2 max-h-52 overflow-y-auto pr-1 pt-1">
                    {complaintDraft.suspiciousTransactions.map((t) => (
                      <div
                        key={t.transactionId}
                        className="rounded-lg border border-rose-500/25 bg-rose-950/15 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                      >
                        <div className="space-y-0.5 min-w-0">
                          <div className="font-mono font-bold text-cyan-300">
                            {t.transactionId}{' '}
                            <span className="text-slate-400 font-normal">
                              · {t.timestamp} · {t.upiId || t.recipientId}
                              {t.utrRef ? ` · ${t.utrRef}` : ''}
                            </span>
                          </div>
                          <div className="text-rose-200/90 [overflow-wrap:anywhere]">
                            {t.fraudIndicators.join(' · ')}
                          </div>
                          {t.supportingEvidence.length > 0 && (
                            <div className="text-purple-200/90 [overflow-wrap:anywhere]">
                              {t.supportingEvidence.join(' · ')}
                            </div>
                          )}
                        </div>
                        <div className="flex items-center gap-3 shrink-0">
                          <span className="font-mono font-black text-white tabular-nums">
                            ₹{t.amount.toLocaleString('en-IN')}
                          </span>
                          <RiskBadge level={t.riskLevel} score={t.riskScore} size="sm" />
                        </div>
                      </div>
                    ))}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                    <div>
                      <label className="block text-[11px] font-mono uppercase tracking-wider text-slate-400 mb-1">
                        Reporter Name *
                      </label>
                      <input
                        type="text"
                        value={reporterName}
                        onChange={(e) => setReporterName(e.target.value)}
                        placeholder="Your full name"
                        className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white placeholder-slate-500 focus:border-cyan-500 focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-mono uppercase tracking-wider text-slate-400 mb-1">
                        Reporter Email *
                      </label>
                      <input
                        type="email"
                        value={reporterEmail}
                        onChange={(e) => setReporterEmail(e.target.value)}
                        placeholder="name@example.com"
                        className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white placeholder-slate-500 focus:border-cyan-500 focus:outline-none"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-[11px] font-mono uppercase tracking-wider text-slate-400 mb-1">
                      Optional Complainant Statement (Included in Case Submission)
                    </label>
                    <textarea
                      rows={2}
                      value={complainantNote}
                      onChange={(e) => {
                        setComplainantNote(e.target.value);
                      }}
                      placeholder="Optional context about caller, bank dispute ticket, or unauthorized debit (never enter OTP/PIN)..."
                      className="w-full rounded-xl border border-slate-700 bg-slate-950 p-2.5 text-xs text-white placeholder-slate-500 focus:border-cyan-500 focus:outline-none"
                    />
                  </div>
                </div>

                {/* Database Confirmation After Successful Save */}
                {submittedDbCase && (
                  <div
                    role="status"
                    className="rounded-xl border border-emerald-500/45 bg-emerald-950/35 p-4 space-y-2.5 text-xs sm:text-sm text-emerald-100"
                  >
                    <div className="font-bold text-emerald-300 flex items-center gap-2 text-sm sm:text-base">
                      <CheckCircle2 className="h-5 w-5 shrink-0" />
                      <span>Your cybersecurity case has been successfully submitted!</span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 font-mono text-xs">
                      <div className="rounded-lg border border-emerald-500/30 bg-[#050a17]/80 p-2.5">
                        <div className="text-[10px] uppercase text-slate-400">Unique Case ID</div>
                        <div className="font-bold text-cyan-300 mt-0.5">{submittedDbCase.caseId}</div>
                      </div>
                      <div className="rounded-lg border border-emerald-500/30 bg-[#050a17]/80 p-2.5">
                        <div className="text-[10px] uppercase text-slate-400">Submission Date &amp; Time</div>
                        <div className="font-semibold text-white mt-0.5">
                          {formatDateTimeIST(submittedDbCase.submittedAt, getLanguageMeta(language).dateLocale)}
                        </div>
                      </div>
                      <div className="rounded-lg border border-emerald-500/30 bg-[#050a17]/80 p-2.5">
                        <div className="text-[10px] uppercase text-slate-400">Status</div>
                        <div className="font-bold text-emerald-300 mt-0.5">
                          {submittedDbCase.caseStatus.toUpperCase()}
                        </div>
                      </div>
                    </div>
                    <p className="text-xs sm:text-sm text-emerald-100/90">
                      Your report has been received by the Cybersecurity Department. You can track its progress in your dashboard.
                    </p>
                  </div>
                )}

                {submitError && (
                  <div
                    role="alert"
                    className="rounded-xl border border-rose-500/40 bg-rose-950/35 px-3.5 py-2.5 text-xs sm:text-sm text-rose-200 flex items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-2">
                      <AlertCircle className="h-4 w-4 text-rose-400 shrink-0" />
                      <span>{submitError}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleSubmitCybercrimeComplaint()}
                      disabled={submittingComplaint}
                      className="shrink-0 rounded-lg border border-rose-400/45 bg-rose-900/50 px-3 py-1 text-xs font-bold text-white hover:bg-rose-800/60 cursor-pointer"
                    >
                      Retry
                    </button>
                  </div>
                )}

                {/* Internal Case Submission + Separate PDF Export & Official Government Portal Link */}
                <div className="flex flex-col sm:flex-row flex-wrap items-stretch sm:items-center gap-3">
                  <ThreeDButton
                    variant={isConfirmedSubmitted ? 'success' : 'primary'}
                    size="md"
                    loading={submittingComplaint}
                    disabled={submittingComplaint || isConfirmedSubmitted}
                    onClick={() => void handleSubmitCybercrimeComplaint()}
                    icon={<Send className="h-4 w-4" />}
                    className="w-full sm:w-auto"
                  >
                    {submittingComplaint
                      ? 'Submitting Case...'
                      : isConfirmedSubmitted
                        ? `Submitted (${submittedDbCase?.caseId})`
                        : 'Submit Case'}
                  </ThreeDButton>

                  <ThreeDButton
                    variant="secondary"
                    size="md"
                    icon={<Download className="h-4 w-4" />}
                    onClick={() =>
                      exportCaseReportPdf(
                        complaintDraft,
                        submittedDbCase?.caseId || activeCaseRecord?.caseNumber
                      )
                    }
                    className="w-full sm:w-auto"
                  >
                    Download Complaint PDF
                  </ThreeDButton>

                  <a
                    href="https://cybercrime.gov.in/"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="w-full sm:w-auto inline-flex min-h-[44px] sm:min-h-0 items-center justify-center gap-2 rounded-xl border border-slate-700 bg-slate-900/80 px-4 py-2 text-xs sm:text-sm font-semibold text-slate-200 hover:border-cyan-500/40 hover:text-white transition-colors"
                  >
                    <ExternalLink className="h-4 w-4 text-cyan-300" />
                    <span>File Separately on cybercrime.gov.in</span>
                  </a>
                </div>
              </div>
            )}
          </HolographicPanel>

          {/* Audited Transaction Stream */}
          <HolographicPanel
            title="Audited Transaction Stream"
            subtitle={`Showing ${filteredRecords.length} cross-checked records`}
            glow="cyan"
            headerAction={
              <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-2 sm:gap-3 w-full sm:w-auto min-w-0">
                <div className="relative w-full sm:w-52 min-w-0">
                  <Search className="absolute left-3 top-3 sm:top-2.5 h-4 w-4 text-slate-400" />
                  <input
                    type="text"
                    value={searchFilter}
                    onChange={(e) => setSearchFilter(e.target.value)}
                    placeholder="Search ID, UPI, UTR..."
                    className="w-full min-h-[44px] sm:min-h-0 rounded-xl border border-slate-700 bg-slate-900 pl-9 pr-3 py-2 sm:py-1.5 text-base sm:text-sm text-slate-200 placeholder-slate-500 focus:border-cyan-500 focus:outline-none"
                  />
                </div>

                <select
                  value={riskFilter}
                  onChange={(e) => setRiskFilter(e.target.value)}
                  className="w-full sm:w-auto min-w-0 min-h-[44px] sm:min-h-0 rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 sm:py-1.5 text-base sm:text-sm text-slate-200 focus:border-cyan-500 focus:outline-none"
                >
                  <option value="ALL">All Risk Levels</option>
                  <option value="FLAGGED">Only Suspicious</option>
                  <option value="CRITICAL">Critical</option>
                  <option value="HIGH">High</option>
                  <option value="MEDIUM">Medium</option>
                  <option value="LOW">Low</option>
                </select>
              </div>
            }
          >
            {/* Mobile Card Stream */}
            <div className="md:hidden space-y-3">
              {(showAllRecords ? filteredRecords : filteredRecords.slice(0, 15)).map((txn) => (
                <div
                  key={txn.id}
                  className={`rounded-xl border p-3.5 space-y-2.5 ${
                    txn.flagged
                      ? 'border-rose-500/35 bg-rose-950/15'
                      : 'border-slate-800 bg-[#050a17]'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-mono text-xs font-bold text-cyan-300 truncate">{txn.id}</div>
                      <div className="font-mono text-[11px] text-slate-400 mt-0.5">
                        {formatDateTimeIST(txn.timestamp, getLanguageMeta(language).dateLocale)}
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="font-mono font-black text-white text-base tabular-nums">
                        ₹{txn.amount.toLocaleString('en-IN')}
                      </div>
                      <div className="mt-1">
                        <RiskBadge level={txn.riskLevel} score={txn.riskScore} size="sm" />
                      </div>
                    </div>
                  </div>

                  <div className="rounded-lg bg-slate-950/70 border border-slate-800/80 px-2.5 py-2 font-mono text-xs space-y-1">
                    <div>
                      <span className="text-white break-all">{txn.accountId}</span>{' '}
                      <span className="text-cyan-400">→</span>{' '}
                      <span className="text-slate-300 break-all">{txn.upiId || txn.recipientId}</span>
                    </div>
                    {txn.utrRef && (
                      <div className="text-[11px] text-slate-400">UTR: {txn.utrRef}</div>
                    )}
                  </div>

                  {txn.riskFactors.length > 0 ? (
                    <div className="flex flex-wrap gap-1.5">
                      {txn.riskFactors.map((rf, rIdx) => (
                        <span
                          key={rIdx}
                          className="rounded px-2 py-0.5 text-[11px] font-mono bg-rose-950/60 border border-rose-500/30 text-rose-300"
                        >
                          {rf}
                        </span>
                      ))}
                    </div>
                  ) : (
                    <div className="text-slate-500 text-xs font-mono">Risk Factors: None (Normal)</div>
                  )}
                </div>
              ))}
            </div>

            {/* Desktop Table */}
            <div className="hidden md:block w-full max-w-full overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-800 text-xs sm:text-sm font-bold uppercase tracking-wider text-slate-400">
                    <th className="py-3 px-3">Txn ID</th>
                    <th className="py-3 px-3">Timestamp</th>
                    <th className="py-3 px-3">Payee / UPI &amp; UTR</th>
                    <th
                      className="py-3 px-3 cursor-pointer hover:text-white"
                      onClick={() => {
                        setSortField('amount');
                        setSortAsc(!sortAsc);
                      }}
                    >
                      <div className="flex items-center gap-1">
                        <span>Amount</span>
                        <ArrowUpDown className="h-3.5 w-3.5" />
                      </div>
                    </th>
                    <th
                      className="py-3 px-3 cursor-pointer hover:text-white"
                      onClick={() => {
                        setSortField('riskScore');
                        setSortAsc(!sortAsc);
                      }}
                    >
                      <div className="flex items-center gap-1">
                        <span>Risk Score</span>
                        <ArrowUpDown className="h-3.5 w-3.5" />
                      </div>
                    </th>
                    <th className="py-3 px-3">Fraud Indicators &amp; Evidence</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60 text-xs sm:text-sm">
                  {(showAllRecords ? filteredRecords : filteredRecords.slice(0, 15)).map((txn) => (
                    <tr
                      key={txn.id}
                      className={`hover:bg-slate-800/40 transition-colors ${
                        txn.flagged ? 'bg-rose-950/15' : ''
                      }`}
                    >
                      <td className="py-3.5 px-3 font-mono font-bold text-cyan-300">
                        {txn.id}
                      </td>
                      <td className="py-3.5 px-3 font-mono text-slate-400">
                        {formatDateTimeIST(txn.timestamp, getLanguageMeta(language).dateLocale)}
                      </td>
                      <td className="py-3.5 px-3">
                        <div className="font-mono text-white text-xs">
                          {txn.accountId} → {txn.upiId || txn.recipientId}
                        </div>
                        {txn.utrRef && (
                          <div className="font-mono text-slate-400 text-[11px]">
                            UTR: {txn.utrRef}
                          </div>
                        )}
                      </td>
                      <td className="py-3.5 px-3 font-mono font-bold text-white text-sm sm:text-base tabular-nums">
                        ₹{txn.amount.toLocaleString('en-IN')}
                      </td>
                      <td className="py-3.5 px-3">
                        <div className="flex items-center gap-2">
                          <RiskBadge level={txn.riskLevel} score={txn.riskScore} size="sm" />
                          <span className="font-mono font-bold text-xs">{txn.riskScore}/100</span>
                        </div>
                      </td>
                      <td className="py-3.5 px-3 space-y-1.5">
                        {txn.riskFactors.length > 0 ? (
                          <div className="flex flex-wrap gap-1">
                            {txn.riskFactors.map((rf, rIdx) => (
                              <span
                                key={rIdx}
                                className="rounded px-2 py-0.5 text-[11px] font-mono bg-rose-950/60 border border-rose-500/30 text-rose-300"
                              >
                                {rf}
                              </span>
                            ))}
                          </div>
                        ) : (
                          <span className="text-slate-500 text-xs font-mono">None (Normal)</span>
                        )}
                        {txn.supportingEvidence.length > 0 && (
                          <div className="text-[11px] text-purple-200/90 leading-snug">
                            {txn.supportingEvidence[0]}
                          </div>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {filteredRecords.length > 15 && (
              <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2.5 pt-4 border-t border-slate-800 mt-4 text-xs sm:text-sm text-slate-400">
                <span>
                  Showing {showAllRecords ? filteredRecords.length : 15} of {filteredRecords.length} matching records
                </span>
                <button
                  type="button"
                  onClick={() => setShowAllRecords((prev) => !prev)}
                  className="w-full sm:w-auto min-h-[40px] rounded-xl border border-slate-700 bg-slate-900 px-3.5 py-1.5 text-xs font-semibold text-cyan-300 hover:border-cyan-500/50 hover:text-white transition-colors cursor-pointer"
                >
                  {showAllRecords ? 'Show Top 15' : `Show All (${filteredRecords.length})`}
                </button>
              </div>
            )}
          </HolographicPanel>
        </>
      )}
    </div>
  );
};
