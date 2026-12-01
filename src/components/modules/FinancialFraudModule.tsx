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
} from 'lucide-react';
import { SYNTHETIC_DATASETS } from '../../services/fraudEngine';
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
import {
  CybercrimePortalSubmitResponse,
  submitCybercrimeComplaintToPortal,
} from '../../services/api';
import {
  DualCsvCaseDraftSummary,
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
}

const MAX_CSV_UPLOAD_BYTES = 2 * 1024 * 1024;

export const FinancialFraudModule: React.FC<FinancialFraudModuleProps> = ({
  incidents = [],
  onSaveAsIncident,
  onSyncIncident,
}) => {
  const [selectedDatasetIndex, setSelectedDatasetIndex] = useState<number | null>(0);
  const [suspectedParsed, setSuspectedParsed] = useState<ParsedSuspectedCsvFile | null>(null);
  const [supportingParsed, setSupportingParsed] = useState<ParsedSupportingCsvFile | null>(null);
  const [complainantNote, setComplainantNote] = useState('');

  const [searchFilter, setSearchFilter] = useState('');
  const [riskFilter, setRiskFilter] = useState<string>('ALL');
  const [sortField, setSortField] = useState<'amount' | 'riskScore' | 'timestamp'>('riskScore');
  const [sortAsc, setSortAsc] = useState(false);
  const [showAllRecords, setShowAllRecords] = useState(false);

  const [submittingComplaint, setSubmittingComplaint] = useState(false);
  const [portalResult, setPortalResult] = useState<CybercrimePortalSubmitResponse | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);

  // Initialize with pre-configured paired datasets
  useEffect(() => {
    loadDatasetPair(0);
  }, []);

  const loadDatasetPair = (idx: number) => {
    const dataset = SYNTHETIC_DATASETS[idx];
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
    setPortalResult(null);
    setSubmitError(null);
    setShowAllRecords(false);
  };

  const handleSuspectedCsvUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setSelectedDatasetIndex(null);
    setPortalResult(null);
    setSubmitError(null);

    if (file.size > MAX_CSV_UPLOAD_BYTES) {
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
          errors: [`"${file.name}" exceeds the 2 MB limit.`],
          warnings: [],
          parsedRowsCount: 0,
        },
        metadataByIndex: [],
        errors: [`"${file.name}" exceeds the 2 MB limit.`],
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
          errors: ['Failed to read Suspected / Fraudulent Transactions CSV.'],
          warnings: [],
          parsedRowsCount: 0,
        },
        metadataByIndex: [],
        errors: ['Failed to read Suspected / Fraudulent Transactions CSV.'],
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
    setPortalResult(null);
    setSubmitError(null);

    if (file.size > MAX_CSV_UPLOAD_BYTES) {
      setSupportingParsed({
        ok: false,
        fileName: file.name,
        contentHash: `err-${file.name}`,
        detectedColumns: [],
        records: [],
        errors: [`"${file.name}" exceeds the 2 MB limit.`],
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
        errors: ['Failed to read Supporting Transaction Details CSV.'],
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

  // ONE action: Submit Cybercrime Complaint (checks authorised portal API; never fakes success or blindly redirects)
  const handleSubmitCybercrimeComplaint = async () => {
    if (!complaintDraft || complaintDraft.suspiciousCount === 0 || submittingComplaint) {
      return;
    }

    setSubmittingComplaint(true);
    setSubmitError(null);

    const highestScore =
      complaintDraft.suspiciousTransactions.length > 0
        ? Math.max(...complaintDraft.suspiciousTransactions.map((t) => t.riskScore))
        : summary?.avgRiskScore || 65;

    const caseRiskLevel: RiskLevel = complaintDraft.suspiciousTransactions.some(
      (t) => t.riskLevel === 'Critical'
    )
      ? 'Critical'
      : 'High';

    const payload = {
      title: `Cybercrime Complaint: ${complaintDraft.suspectedFileName} (${complaintDraft.suspiciousCount} suspicious)`,
      summary: `Analyzed ${complaintDraft.totalTransactionsReviewed} transactions across "${complaintDraft.suspectedFileName}" and "${complaintDraft.supportingFileName}". Detected ${complaintDraft.suspiciousCount} suspicious transactions totaling INR ${complaintDraft.suspectedFraudAmount.toLocaleString('en-IN')} (${complaintDraft.dateRangeLabel}).`,
      rawDataSnippet: [
        `Suspected CSV: ${complaintDraft.suspectedFileName}`,
        `Supporting CSV: ${complaintDraft.supportingFileName || 'N/A'}`,
        `Transaction IDs: ${complaintDraft.transactionIds.join(', ') || 'None'}`,
        `Payment References: ${complaintDraft.paymentReferences.join(' | ') || 'None'}`,
        ...complaintDraft.suspiciousTransactions
          .slice(0, 5)
          .map(
            (t) =>
              `${t.transactionId} | INR ${t.amount} | ${t.upiId || t.recipientId}${
                t.utrRef ? ` | ${t.utrRef}` : ''
              } | ${t.fraudIndicators.join('; ')}`
          ),
      ].join('\n'),
      riskLevel: caseRiskLevel,
      riskScore: Math.max(highestScore, summary?.avgRiskScore || 0),
      suspectedAmount: complaintDraft.suspectedFraudAmount,
      detectedIndicators:
        complaintDraft.fraudIndicators.length > 0
          ? complaintDraft.fraudIndicators
          : ['Cross-checked Transaction Fraud Dossier'],
      recommendedActions: [
        'Download and review the prepared PDF complaint draft.',
        'Complete official complaint filing on https://cybercrime.gov.in/.',
        'For urgent financial fraud fund-freeze assistance in India, call Helpline 1930.',
      ],
      caseReport: complaintDraft,
    };

    try {
      const result = await submitCybercrimeComplaintToPortal(payload);
      setPortalResult(result);
      if (result.incident) {
        onSyncIncident?.(result.incident);
      }
      if (!result.submitted && result.error) {
        setSubmitError(result.error);
      }
    } catch {
      // Offline/local fallback: store as ready-to-submit draft locally in Case History
      try {
        const localSaved = await onSaveAsIncident({
          ...payload,
          source: 'Transaction CSV',
          status: 'New',
          caseReport: {
            ...complaintDraft,
            portalSubmissionStatus: 'Ready for Official Submission',
          },
        });
        const resolvedLocal: IncidentRecord =
          localSaved && 'caseNumber' in localSaved
            ? localSaved
            : {
                ...payload,
                id: `inc-${Date.now()}`,
                caseNumber: `CASE-2026-${Math.floor(1000 + Math.random() * 8999)}`,
                source: 'Transaction CSV',
                status: 'New',
                notes: [],
                createdAt: new Date().toISOString(),
                updatedAt: new Date().toISOString(),
                caseReport: {
                  ...complaintDraft,
                  portalSubmissionStatus: 'Ready for Official Submission',
                },
              };
        setPortalResult({
          submitted: false,
          configured: false,
          status: 'Ready for Official Submission',
          officialUrl: 'https://cybercrime.gov.in/',
          incident: resolvedLocal,
          message:
            'No authorised National Cyber Crime Reporting Portal API is available. Your complaint has been saved as a ready-to-submit draft in Case History; please complete final submission on https://cybercrime.gov.in/.',
        });
      } catch (err: any) {
        setSubmitError(err?.message || 'Failed to prepare cybercrime complaint draft.');
      }
    } finally {
      setSubmittingComplaint(false);
    }
  };

  const activeCaseRecord = portalResult?.incident || existingBatchIncident;
  const isConfirmedSubmitted =
    portalResult?.submitted === true ||
    activeCaseRecord?.caseReport?.portalSubmissionStatus === 'Complaint Successfully Submitted';
  const confirmedReference =
    portalResult?.submissionReference ||
    activeCaseRecord?.caseReport?.portalReferenceNumber;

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
            <span>Financial Transaction Fraud &amp; Anomaly Audit</span>
          </h2>
          <p className="text-sm sm:text-base text-slate-300 mt-1.5 leading-relaxed">
            Statistical Z-score variance, rapid-velocity bursts, supporting-evidence correlation, and automated cybercrime complaint preparation.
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
            Export Audit Summary
          </ThreeDButton>
        </div>
      </div>

      {/* Pre-Configured Datasets Selector */}
      <HolographicPanel
        title="Pre-Configured Datasets"
        subtitle="Paired transaction & supporting evidence batches for evaluation"
        icon={<FileSpreadsheet className="h-5 w-5 text-cyan-400" />}
        glow="cyan"
      >
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {SYNTHETIC_DATASETS.map((ds, idx) => (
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
          title="1. Suspected / Fraudulent Transactions CSV"
          subtitle="Primary transaction records (ID, timestamp, amount, sender, recipient, UPI)"
          icon={<Upload className="h-5 w-5 text-cyan-400" />}
          glow="cyan"
        >
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="inline-flex min-h-[40px] items-center gap-2 px-4 py-2 rounded-xl bg-cyan-500/20 border border-cyan-500/40 text-sm font-bold text-cyan-200 cursor-pointer hover:bg-cyan-500/30 transition-colors">
                <Upload className="h-4 w-4 text-cyan-300" />
                <span>Upload Suspected CSV</span>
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
                <span>Sample CSV</span>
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
                      ? `Validated · ${suspectedParsed.summary.totalTransactions} transactions detected`
                      : suspectedParsed.errors.join(' ')}
                  </div>
                </div>
              </div>
            )}
          </div>
        </HolographicPanel>

        <HolographicPanel
          title="2. Supporting Transaction Details CSV"
          subtitle="Bank channels, UTR references, device/IP info, and dispute evidence"
          icon={<FileText className="h-5 w-5 text-purple-400" />}
          glow="purple"
        >
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="inline-flex min-h-[40px] items-center gap-2 px-4 py-2 rounded-xl bg-purple-500/20 border border-purple-500/40 text-sm font-bold text-purple-200 cursor-pointer hover:bg-purple-500/30 transition-colors">
                <Upload className="h-4 w-4 text-purple-300" />
                <span>Upload Supporting CSV</span>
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
                <span>Sample CSV</span>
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
                      ? `Validated · ${supportingParsed.records.length} supporting records correlated`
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
                Upload Supporting Transaction Details CSV to prepare your consolidated complaint draft. Never include OTPs or UPI PINs.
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
                Audited Volume
              </span>
              <div className="text-xl min-[360px]:text-2xl sm:text-3xl font-black font-mono text-white mt-1 break-words tabular-nums">
                ₹{summary.totalVolume.toLocaleString('en-IN')}
              </div>
              <div className="text-xs sm:text-sm text-cyan-400 font-medium mt-1">
                {summary.totalTransactions} transactions reviewed
              </div>
            </DepthCard>

            <DepthCard glow="rose">
              <span className="text-xs sm:text-sm uppercase tracking-wider font-mono text-slate-400 font-bold">
                Suspicious Transactions
              </span>
              <div className="text-xl min-[360px]:text-2xl sm:text-3xl font-black font-mono text-rose-400 mt-1 break-words tabular-nums">
                {effectiveFlaggedCount}
              </div>
              <div className="text-xs sm:text-sm text-rose-400 font-medium mt-1">
                {Math.round((effectiveFlaggedCount / (summary.totalTransactions || 1)) * 100)}% anomaly rate
              </div>
            </DepthCard>

            <DepthCard glow="amber">
              <span className="text-xs sm:text-sm uppercase tracking-wider font-mono text-slate-400 font-bold">
                Suspected Fraud Amount
              </span>
              <div className="text-xl min-[360px]:text-2xl sm:text-3xl font-black font-mono text-amber-400 mt-1 break-words tabular-nums">
                ₹{effectiveSuspectedAmount.toLocaleString('en-IN')}
              </div>
              <div className="text-xs sm:text-sm text-amber-400 font-medium mt-1">
                Correlated flagged exposure
              </div>
            </DepthCard>

            <DepthCard glow="purple">
              <span className="text-xs sm:text-sm uppercase tracking-wider font-mono text-slate-400 font-bold">
                Batch Risk Score
              </span>
              <div className="text-xl min-[360px]:text-2xl sm:text-3xl font-black font-mono text-purple-300 mt-1 break-words tabular-nums">
                {summary.avgRiskScore} / 100
              </div>
              <div className="text-xs sm:text-sm text-purple-300 font-medium mt-1">
                Composite anomaly index
              </div>
            </DepthCard>
          </div>

          {/* Fraud Heuristics & 3D Risk Gauge */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <HolographicPanel
              title="Identified Fraud Heuristics & Statistical Triggers"
              subtitle={`${summary.anomaliesDetected.length} anomaly archetypes matched`}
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
                          {anomaly.count} hits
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
                    No statistical velocity spikes, structuring thresholds, or watchlist counterparties triggered in this batch.
                  </span>
                </div>
              )}

              <div className="rounded-xl bg-slate-900/90 p-4 text-xs sm:text-sm text-slate-300 flex items-start gap-3 border border-slate-800 mt-4">
                <Info className="h-5 w-5 text-cyan-400 shrink-0 mt-0.5" />
                <span className="leading-relaxed">
                  <strong>Statistical Scoring Rationale:</strong> Risk scores combine Z-score variance, rapid transfer velocity (&lt; 3 mins), structured smurfing thresholds, and supporting evidence telemetry from both uploaded CSV files.
                </span>
              </div>
            </HolographicPanel>

            <HolographicPanel
              title="Batch Threat Core"
              subtitle="Aggregated risk severity"
              glow="rose"
              className="flex flex-col justify-center"
            >
              <div className="py-2 flex items-center justify-center">
                <RiskGauge3D
                  score={summary.avgRiskScore}
                  level={effectiveBatchRiskLevel}
                  size={210}
                  label="Batch Threat Severity"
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
                isConfirmedSubmitted ? (
                  <span className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-500/45 bg-emerald-950/50 px-3 py-1.5 text-xs font-bold text-emerald-200">
                    <CheckCircle2 className="h-3.5 w-3.5 text-emerald-300" />
                    <span>Complaint Successfully Submitted</span>
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 rounded-xl border border-amber-500/45 bg-amber-950/50 px-3 py-1.5 text-xs font-bold text-amber-200">
                    <Clock className="h-3.5 w-3.5 text-amber-300" />
                    <span>
                      {activeCaseRecord
                        ? `Ready-to-Submit Draft Saved (${activeCaseRecord.caseNumber})`
                        : 'Complaint Draft Ready'}
                    </span>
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
                      Case History ID
                    </div>
                    <div className="text-sm sm:text-base font-black font-mono text-cyan-300 mt-1">
                      {activeCaseRecord?.caseNumber || 'Draft (Unsaved)'}
                    </div>
                  </div>
                </div>

                {/* Transaction IDs, Amounts, Dates, Risk Scores & Supporting Evidence */}
                <div className="rounded-xl border border-slate-800 bg-[#050a17] p-4 space-y-3">
                  <div className="text-xs font-mono uppercase tracking-wider font-bold text-cyan-300">
                    Prepared Complaint Draft Details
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

                  <div>
                    <label className="block text-[11px] font-mono uppercase tracking-wider text-slate-400 mb-1">
                      Optional Complainant Statement (Included in Draft)
                    </label>
                    <textarea
                      rows={2}
                      value={complainantNote}
                      onChange={(e) => {
                        setComplainantNote(e.target.value);
                        setPortalResult(null);
                      }}
                      placeholder="Optional context about caller, bank dispute ticket, or unauthorized debit (never enter OTP/PIN)..."
                      className="w-full rounded-xl border border-slate-700 bg-slate-950 p-2.5 text-xs text-white placeholder-slate-500 focus:border-cyan-500 focus:outline-none"
                    />
                  </div>
                </div>

                {/* Submission Result / Honest Portal API Feedback */}
                {isConfirmedSubmitted && confirmedReference ? (
                  <div className="rounded-xl border border-emerald-500/45 bg-emerald-950/30 p-4 space-y-1.5 text-xs sm:text-sm text-emerald-100">
                    <div className="font-bold text-emerald-300 flex items-center gap-2">
                      <CheckCircle2 className="h-4 w-4 shrink-0" />
                      <span>Complaint Successfully Submitted</span>
                    </div>
                    <div>
                      Authorised National Cyber Crime Reporting Portal Reference Number:{' '}
                      <span className="font-mono font-bold text-white">{confirmedReference}</span>
                    </div>
                  </div>
                ) : (portalResult || existingBatchIncident) && (
                  <div className="rounded-xl border border-amber-500/40 bg-amber-950/25 p-4 space-y-2 text-xs sm:text-sm text-amber-100 leading-relaxed">
                    <div className="font-bold text-amber-300 flex items-center gap-2">
                      <Clock className="h-4 w-4 shrink-0" />
                      <span>
                        Saved as Ready-to-Submit Draft
                        {activeCaseRecord?.caseNumber ? ` (${activeCaseRecord.caseNumber})` : ''}
                      </span>
                    </div>
                    <p>
                      {portalResult?.message ||
                        'No authorised National Cyber Crime Reporting Portal API is configured. Your complaint has been saved as a ready-to-submit draft in Case History. You must complete official submission yourself on https://cybercrime.gov.in/ (or dial Helpline 1930 in India).'}
                    </p>
                  </div>
                )}

                {submitError && (
                  <div
                    role="alert"
                    className="rounded-xl border border-rose-500/40 bg-rose-950/35 px-3.5 py-2.5 text-xs sm:text-sm text-rose-200"
                  >
                    {submitError}
                  </div>
                )}

                {/* Single Primary Submission Action + Optional Draft PDF Export */}
                <div className="flex flex-col sm:flex-row flex-wrap items-stretch sm:items-center gap-3">
                  <ThreeDButton
                    variant={isConfirmedSubmitted ? 'success' : 'danger'}
                    size="md"
                    loading={submittingComplaint}
                    disabled={submittingComplaint || isConfirmedSubmitted}
                    onClick={() => void handleSubmitCybercrimeComplaint()}
                    icon={<Send className="h-4 w-4" />}
                    className="w-full sm:w-auto"
                  >
                    {isConfirmedSubmitted
                      ? `Submitted (Ref: ${confirmedReference})`
                      : 'Submit Cybercrime Complaint'}
                  </ThreeDButton>

                  <ThreeDButton
                    variant="secondary"
                    size="md"
                    icon={<Download className="h-4 w-4" />}
                    onClick={() =>
                      exportCaseReportPdf(complaintDraft, activeCaseRecord?.caseNumber)
                    }
                    className="w-full sm:w-auto"
                  >
                    Download Complaint PDF
                  </ThreeDButton>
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
                        {new Date(txn.timestamp).toLocaleString(undefined, {
                          month: 'short',
                          day: 'numeric',
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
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
                        {new Date(txn.timestamp).toLocaleString(undefined, {
                          month: 'short',
                          day: 'numeric',
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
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
