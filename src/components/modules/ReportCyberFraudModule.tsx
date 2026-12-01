import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  Eye,
  FileSpreadsheet,
  FileText,
  Filter,
  Lock,
  Megaphone,
  PhoneCall,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Upload,
  Users,
} from 'lucide-react';
import {
  CYBERCRIME_CSV_TEMPLATE_URL,
  fetchCommunityAwarenessReports,
  parseCybercrimeCsvFile,
  previewCybercrimeAnonymization,
  publishCommunityAwarenessReport,
} from '../../services/api';
import {
  AnonymizedPatternPreview,
  CommunityAwarenessReport,
  CybercrimeIncidentType,
  CybercrimeReportDraft,
  IncidentRecord,
} from '../../types';
import { HolographicPanel } from '../3d/HolographicPanel';
import { ThreeDButton } from '../3d/ThreeDButton';
import { useToast } from '../common/Toast';

interface ReportCyberFraudModuleProps {
  onSaveAsIncident: (
    incident: Omit<IncidentRecord, 'id' | 'caseNumber' | 'createdAt' | 'updatedAt' | 'notes'>
  ) => Promise<void> | void;
  onNavigate?: (module: string) => void;
}

const INCIDENT_TYPE_OPTIONS: CybercrimeIncidentType[] = [
  'UPI and QR code scams',
  'Phishing and fake websites',
  'OTP and banking fraud',
  'WhatsApp and social media scams',
  'Online shopping fraud',
  'Identity theft',
  'Investment and job scams',
  'Cyberbullying and online safety',
  'AI-generated scams and deepfakes',
  'Other Financial Cyber Fraud',
];

function createEmptyDraft(): CybercrimeReportDraft {
  const now = new Date();
  const localIso = new Date(now.getTime() - now.getTimezoneOffset() * 60000)
    .toISOString()
    .slice(0, 16)
    .replace('T', ' ');

  return {
    incidentType: 'UPI and QR code scams',
    incidentDateTime: localIso,
    suspectedAmount: '',
    transactionRef: '',
    suspectedContact: '',
    description: '',
  };
}

function buildFormattedDossierText(draft: CybercrimeReportDraft): string {
  const amountDisplay = draft.suspectedAmount.trim()
    ? `INR ${draft.suspectedAmount.trim()}`
    : 'Not specified / Attempted fraud';

  return [
    'FINSHIELD AI — STRUCTURED CYBERCRIME INCIDENT DOSSIER',
    '====================================================',
    `Incident Category       : ${draft.incidentType || 'Other Financial Cyber Fraud'}`,
    `Date & Time of Incident : ${draft.incidentDateTime || 'Not specified'}`,
    `Suspected Amount (INR)  : ${amountDisplay}`,
    `Transaction Reference   : ${draft.transactionRef.trim() || 'Not provided'}`,
    `Suspected Phone/Email/URL: ${draft.suspectedContact.trim() || 'Not provided'}`,
    '',
    'Incident Description:',
    draft.description.trim() || 'No description entered yet.',
    '',
    'OFFICIAL REPORTING CHANNELS (INDIA):',
    '- Emergency Financial Fraud Helpline : 1930 (Call immediately for golden-hour fund freeze)',
    '- National Cyber Crime Reporting Portal: https://cybercrime.gov.in/',
    '',
    'Note: Prepared locally for review before submission on the official government portal.',
  ].join('\n');
}

export const ReportCyberFraudModule: React.FC<ReportCyberFraudModuleProps> = ({
  onSaveAsIncident,
}) => {
  const { addToast } = useToast();
  const fileInputRef = useRef<HTMLInputElement>(null);

  // CSV Upload & Extraction State
  const [csvParsing, setCsvParsing] = useState(false);
  const [csvError, setCsvError] = useState<string | null>(null);
  const [csvWarnings, setCsvWarnings] = useState<string[]>([]);
  const [uploadedFileName, setUploadedFileName] = useState<string | null>(null);
  const [parsedRows, setParsedRows] = useState<CybercrimeReportDraft[]>([]);
  const [activeRowIdx, setActiveRowIdx] = useState(0);

  // Editable Structured Cybercrime Report State
  const [draft, setDraft] = useState<CybercrimeReportDraft>(() => createEmptyDraft());
  const [copiedDossier, setCopiedDossier] = useState(false);
  const [savingIncident, setSavingIncident] = useState(false);
  const [savedIncidentConfirmed, setSavedIncidentConfirmed] = useState(false);

  // Anonymised Community Awareness Sharing State
  const [consentShareAnon, setConsentShareAnon] = useState(false);
  const [anonPreview, setAnonPreview] = useState<AnonymizedPatternPreview | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [publishingAnon, setPublishingAnon] = useState(false);
  const [publishError, setPublishError] = useState<string | null>(null);

  // Public Anonymised Awareness Feed State
  const [communityReports, setCommunityReports] = useState<CommunityAwarenessReport[]>([]);
  const [feedLoading, setFeedLoading] = useState(true);
  const [feedCategoryFilter, setFeedCategoryFilter] = useState<string>('All');
  const [feedSearch, setFeedSearch] = useState('');

  const loadCommunityFeed = useCallback(async () => {
    setFeedLoading(true);
    try {
      const items = await fetchCommunityAwarenessReports({
        category: feedCategoryFilter,
        q: feedSearch,
      });
      setCommunityReports(items);
    } catch (err: any) {
      console.error('Failed to fetch community awareness reports:', err);
    } finally {
      setFeedLoading(false);
    }
  }, [feedCategoryFilter, feedSearch]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadCommunityFeed();
    }, 180);
    return () => window.clearTimeout(timer);
  }, [loadCommunityFeed]);

  // Keep live anonymised preview updated whenever the report narrative or fields change
  useEffect(() => {
    const desc = draft.description.trim();
    if (desc.length < 10) {
      setAnonPreview(null);
      return;
    }

    const timer = window.setTimeout(async () => {
      setPreviewLoading(true);
      try {
        const preview = await previewCybercrimeAnonymization({
          incidentType: draft.incidentType,
          incidentDateTime: draft.incidentDateTime,
          suspectedAmount: draft.suspectedAmount,
          transactionRef: draft.transactionRef,
          suspectedContact: draft.suspectedContact,
          description: desc,
        });
        setAnonPreview(preview);
      } catch {
        setAnonPreview(null);
      } finally {
        setPreviewLoading(false);
      }
    }, 280);

    return () => window.clearTimeout(timer);
  }, [
    draft.incidentType,
    draft.incidentDateTime,
    draft.suspectedAmount,
    draft.transactionRef,
    draft.suspectedContact,
    draft.description,
  ]);

  const formattedDossier = useMemo(() => buildFormattedDossierText(draft), [draft]);

  const handleFileSelected = async (file: File | undefined) => {
    if (!file) return;
    setCsvError(null);
    setCsvWarnings([]);

    const lower = file.name.toLowerCase();
    if (
      !lower.endsWith('.csv') &&
      !lower.endsWith('.txt') &&
      !lower.endsWith('.tsv') &&
      file.type &&
      !file.type.includes('csv') &&
      !file.type.includes('text')
    ) {
      setCsvError(
        `Unsupported file "${file.name}". Please upload a .csv, .tsv, or .txt incident report template.`
      );
      return;
    }

    if (file.size > 512 * 1024) {
      setCsvError('File exceeds 512 KB. Please upload a smaller cybercrime incident CSV file.');
      return;
    }

    setCsvParsing(true);
    try {
      const csvContent = await file.text();
      const result = await parseCybercrimeCsvFile({
        fileName: file.name,
        csvContent,
      });

      setUploadedFileName(result.fileName);
      setCsvWarnings(result.warnings || []);
      setParsedRows(result.reports);
      setActiveRowIdx(0);
      if (result.reports[0]) {
        setDraft({ ...result.reports[0] });
        setSavedIncidentConfirmed(false);
      }

      addToast({
        type: 'success',
        title: 'CSV Validated & Extracted',
        message: `Loaded ${result.totalRowsParsed} structured incident record${result.totalRowsParsed === 1 ? '' : 's'} from ${result.fileName}.`,
      });
    } catch (err: any) {
      setParsedRows([]);
      setUploadedFileName(null);
      setCsvError(err?.message || 'Unable to parse the uploaded CSV file.');
      addToast({
        type: 'warning',
        title: 'CSV Validation Failed',
        message: err?.message || 'Check file columns and try again.',
      });
    } finally {
      setCsvParsing(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  const handleSelectParsedRow = (idx: number) => {
    const row = parsedRows[idx];
    if (!row) return;
    setActiveRowIdx(idx);
    setDraft({ ...row });
    setSavedIncidentConfirmed(false);
  };

  const handleCopyDossier = async () => {
    try {
      await navigator.clipboard.writeText(formattedDossier);
      setCopiedDossier(true);
      addToast({
        type: 'success',
        title: 'Report Copied',
        message: 'Structured incident summary copied for official portal submission.',
      });
      window.setTimeout(() => setCopiedDossier(false), 2500);
    } catch {
      addToast({
        type: 'warning',
        title: 'Clipboard Unavailable',
        message: 'Download the dossier text file instead.',
      });
    }
  };

  const handleDownloadDossier = () => {
    const blob = new Blob([formattedDossier], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `finshield-cybercrime-report-${Date.now()}.txt`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const handleSaveToIncidentCenter = async () => {
    if (!draft.description.trim()) {
      addToast({
        type: 'warning',
        title: 'Description Required',
        message: 'Enter an incident description before saving a private case dossier.',
      });
      return;
    }

    setSavingIncident(true);
    try {
      const amountNum = Number(draft.suspectedAmount.replace(/[^0-9.]/g, '')) || 0;
      const riskLevel: IncidentRecord['riskLevel'] =
        amountNum >= 10000 ? 'Critical' : amountNum > 0 ? 'High' : 'Medium';
      const riskScore = amountNum >= 10000 ? 90 : amountNum > 0 ? 78 : 58;

      await onSaveAsIncident({
        title: `Cyber Fraud Dossier: ${draft.incidentType}`,
        source: 'Manual Report',
        riskLevel,
        riskScore,
        status: 'Under Review',
        summary: draft.description.trim().slice(0, 1800),
        rawDataSnippet: formattedDossier,
        detectedIndicators: [
          `Category: ${draft.incidentType}`,
          ...(draft.suspectedAmount ? [`Suspected Amount: INR ${draft.suspectedAmount}`] : []),
          ...(draft.transactionRef ? [`Ref/UTR: ${draft.transactionRef}`] : []),
          ...(draft.suspectedContact ? [`Suspect Contact: ${draft.suspectedContact}`] : []),
        ],
        recommendedActions: [
          'Call 1930 immediately if funds were debited to request a golden-hour freeze.',
          'Submit this reviewed dossier on https://cybercrime.gov.in/ with bank statement/SMS proof.',
          'Notify your bank fraud desk and block compromised cards/accounts.',
        ],
      });

      setSavedIncidentConfirmed(true);
      addToast({
        type: 'success',
        title: 'Saved to Incident Center',
        message: 'Private cybercrime case dossier added to Module 7: Incident Center.',
      });
    } catch (err: any) {
      addToast({
        type: 'warning',
        title: 'Save Failed',
        message: err?.message || 'Unable to save case to Incident Center.',
      });
    } finally {
      setSavingIncident(false);
    }
  };

  const handlePublishAnonymisedPattern = async (e: React.FormEvent) => {
    e.preventDefault();
    setPublishError(null);

    if (!consentShareAnon) {
      setPublishError(
        'Please confirm the anonymisation consent checkbox before sharing with the community.'
      );
      return;
    }

    if (draft.description.trim().length < 15) {
      setPublishError(
        'Please enter at least 15 characters in Description of the Incident before publishing.'
      );
      return;
    }

    setPublishingAnon(true);
    try {
      const res = await publishCommunityAwarenessReport({
        incidentType: draft.incidentType,
        incidentDateTime: draft.incidentDateTime,
        suspectedAmount: draft.suspectedAmount,
        transactionRef: draft.transactionRef,
        suspectedContact: draft.suspectedContact,
        description: draft.description,
        consentToShareAnonymized: true,
      });

      setConsentShareAnon(false);
      setAnonPreview(res.preview);
      await loadCommunityFeed();
      addToast({
        type: 'success',
        title: 'Anonymised Pattern Published',
        message:
          'Personal details were stripped server-side and the sanitized scam pattern is now visible in Community Awareness.',
      });
    } catch (err: any) {
      setPublishError(err?.message || 'Could not publish anonymised report.');
      addToast({
        type: 'warning',
        title: 'Publish Failed',
        message: err?.message || 'Unable to publish anonymised pattern.',
      });
    } finally {
      setPublishingAnon(false);
    }
  };

  return (
    <div className="space-y-6 sm:space-y-8 min-w-0">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-slate-800/80 pb-5">
        <div className="min-w-0">
          <h2 className="text-xl sm:text-3xl font-black text-white flex items-start sm:items-center gap-2.5 sm:gap-3">
            <ShieldAlert className="h-6 w-6 sm:h-7 sm:w-7 text-rose-400 shrink-0 mt-0.5 sm:mt-0" />
            <span>Report Cyber Fraud</span>
          </h2>
          <p className="text-sm sm:text-base text-slate-300 mt-1.5 leading-relaxed">
            Upload CSV incident logs or prepare a structured cybercrime report, review every detail before official submission on cybercrime.gov.in, and optionally warn others anonymously.
          </p>
        </div>

        <a
          href="https://cybercrime.gov.in/"
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-rose-600 to-amber-600 px-5 py-2.5 text-sm font-bold text-white shadow-lg shadow-rose-900/30 hover:from-rose-500 hover:to-amber-500 transition-all shrink-0"
        >
          <ExternalLink className="h-4 w-4 shrink-0" />
          <span>Report on Official Cyber Crime Portal</span>
        </a>
      </div>

      {/* Emergency Helpline 1930 & Truthfulness Notice */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-7 rounded-2xl border border-rose-500/45 bg-gradient-to-br from-rose-950/60 via-[#120b18] to-[#0b1224] p-5 shadow-lg space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="inline-flex items-center gap-2 rounded-lg border border-rose-400/50 bg-rose-900/50 px-3 py-1 text-xs font-mono font-bold text-rose-100 uppercase tracking-wider">
              <PhoneCall className="h-3.5 w-3.5 text-rose-300" />
              <span>Emergency Golden-Hour Guidance</span>
            </div>
            <span className="text-xs font-mono font-bold text-amber-300">
              National Helpline: 1930
            </span>
          </div>

          <h3 className="text-base sm:text-lg font-extrabold text-white">
            Lost Money to Cyber Fraud? Call <span className="text-rose-300 font-mono">1930</span> Immediately
          </h3>
          <p className="text-xs sm:text-sm text-slate-200 leading-relaxed">
            In India, dialling <strong>1930</strong> within the first golden hour alerts banks and payment aggregators on the Citizen Financial Cyber Fraud Reporting &amp; Management System to help freeze stolen funds before withdrawal. Keep your transaction reference (UTR/RRN), date/time, and suspect phone/UPI handle ready.
          </p>
          <div className="flex flex-wrap items-center gap-2.5 pt-1">
            <a
              href="tel:1930"
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-rose-400/50 bg-rose-900/60 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-rose-800/70 transition-colors"
            >
              <PhoneCall className="h-3.5 w-3.5" />
              <span>Dial 1930 (Helpline)</span>
            </a>
            <a
              href="https://cybercrime.gov.in/"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-amber-400/45 bg-amber-950/50 px-3.5 py-1.5 text-xs font-bold text-amber-100 hover:bg-amber-900/50 transition-colors"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              <span>cybercrime.gov.in</span>
            </a>
          </div>
        </div>

        <div className="lg:col-span-5 rounded-2xl border border-cyan-500/35 bg-[#0a1328]/90 p-5 space-y-2.5">
          <div className="inline-flex items-center gap-2 rounded-lg border border-cyan-500/40 bg-cyan-950/50 px-2.5 py-1 text-[11px] font-mono font-bold text-cyan-200 uppercase">
            <Lock className="h-3.5 w-3.5 text-cyan-400" />
            <span>How FinShield Handles Reports</span>
          </div>
          <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
            FinShield AI prepares and structures your incident dossier for you to review and edit. <strong className="text-white">FinShield does not automatically file complaints with police or government servers.</strong>
          </p>
          <p className="text-xs text-slate-400 leading-relaxed">
            When ready, click <strong>Report on Official Cyber Crime Portal</strong> to submit your report directly on <span className="font-mono text-cyan-300">cybercrime.gov.in</span>. Never enter UPI PINs, OTPs, or banking passwords here.
          </p>
        </div>
      </div>

      {/* STEP 1: CSV / Template Upload & Validation */}
      <HolographicPanel
        title="1. Upload Incident CSV or Report Template (Optional)"
        subtitle="Extract incident type, date/time, amount, transaction reference, suspect contact, and narrative automatically"
        icon={<FileSpreadsheet className="h-5 w-5 text-cyan-400" />}
        glow="cyan"
      >
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-dashed border-cyan-500/40 bg-[#050a17] p-4 sm:p-5">
            <div className="space-y-1 min-w-0">
              <div className="text-sm font-bold text-white">
                {uploadedFileName
                  ? `Loaded: ${uploadedFileName} (${parsedRows.length} row${parsedRows.length === 1 ? '' : 's'})`
                  : 'Select a CSV or supported text incident template (.csv, .tsv, .txt)'}
              </div>
              <p className="text-xs text-slate-400 leading-relaxed">
                Supports standard headers: <span className="font-mono text-cyan-300">incident_type, date_time, suspected_amount, transaction_ref, suspected_contact, description</span> (max 512 KB).
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              <a
                href={CYBERCRIME_CSV_TEMPLATE_URL}
                download="finshield-cybercrime-report-template.csv"
                className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-3.5 py-2 text-xs font-bold text-slate-200 hover:border-cyan-400 hover:text-white transition-colors"
              >
                <Download className="h-4 w-4 text-cyan-400" />
                <span>Download CSV Template</span>
              </a>

              <input
                ref={fileInputRef}
                type="file"
                accept=".csv,.txt,.tsv,text/csv,text/plain"
                onChange={(e) => void handleFileSelected(e.target.files?.[0])}
                className="hidden"
              />

              <ThreeDButton
                type="button"
                variant="primary"
                size="sm"
                disabled={csvParsing}
                onClick={() => fileInputRef.current?.click()}
                icon={
                  csvParsing ? (
                    <RefreshCw className="h-4 w-4 animate-spin" />
                  ) : (
                    <Upload className="h-4 w-4" />
                  )
                }
              >
                {csvParsing ? 'Validating CSV...' : 'Upload CSV File'}
              </ThreeDButton>
            </div>
          </div>

          {csvError && (
            <div
              role="alert"
              className="rounded-xl border border-rose-500/45 bg-rose-950/40 px-4 py-3 text-xs sm:text-sm text-rose-200 flex items-start gap-2.5"
            >
              <AlertCircle className="h-4 w-4 text-rose-400 shrink-0 mt-0.5" />
              <span>{csvError}</span>
            </div>
          )}

          {csvWarnings.length > 0 && (
            <div className="rounded-xl border border-amber-500/40 bg-amber-950/30 px-4 py-3 text-xs text-amber-100 space-y-1">
              {csvWarnings.map((warn, i) => (
                <div key={i} className="flex items-start gap-2">
                  <AlertTriangle className="h-4 w-4 text-amber-400 shrink-0 mt-0.5" />
                  <span>{warn}</span>
                </div>
              ))}
            </div>
          )}

          {parsedRows.length > 1 && (
            <div className="space-y-2">
              <div className="text-xs font-mono font-bold uppercase tracking-wider text-slate-400">
                Extracted Records ({parsedRows.length}) — Select Row to Review &amp; Edit
              </div>
              <div className="flex flex-wrap gap-2">
                {parsedRows.map((row, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => handleSelectParsedRow(idx)}
                    className={`min-h-[38px] rounded-xl border px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                      activeRowIdx === idx
                        ? 'border-cyan-400 bg-cyan-950/60 text-white'
                        : 'border-slate-800 bg-slate-900/70 text-slate-300 hover:border-slate-700'
                    }`}
                  >
                    Row #{row.rowNumber || idx + 1}: {row.incidentType}
                    {row.suspectedAmount ? ` (INR ${row.suspectedAmount})` : ''}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </HolographicPanel>

      {/* STEP 2: Review & Edit Structured Cybercrime Report */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        <div className="xl:col-span-7">
          <HolographicPanel
            title="2. Review & Edit Structured Incident Report"
            subtitle="Verify extracted fields or fill manually before copying to the official Cyber Crime Portal"
            icon={<FileText className="h-5 w-5 text-emerald-400" />}
            glow="emerald"
          >
            <div className="space-y-4">
              {draft.warnings && draft.warnings.length > 0 && (
                <div className="rounded-xl border border-amber-500/40 bg-amber-950/30 px-3.5 py-2.5 text-xs text-amber-100 space-y-1">
                  {draft.warnings.map((w, i) => (
                    <div key={i} className="flex items-start gap-2">
                      <AlertTriangle className="h-3.5 w-3.5 text-amber-400 shrink-0 mt-0.5" />
                      <span>{w}</span>
                    </div>
                  ))}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                    Incident Type
                  </label>
                  <select
                    value={draft.incidentType}
                    onChange={(e) =>
                      setDraft((prev) => ({ ...prev, incidentType: e.target.value }))
                    }
                    className="w-full min-h-[44px] rounded-xl border border-slate-700 bg-[#050a17] px-3.5 py-2 text-base sm:text-sm text-white focus:border-cyan-500 focus:outline-none"
                  >
                    {INCIDENT_TYPE_OPTIONS.map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                    Date and Time
                  </label>
                  <input
                    type="text"
                    value={draft.incidentDateTime}
                    onChange={(e) =>
                      setDraft((prev) => ({ ...prev, incidentDateTime: e.target.value }))
                    }
                    placeholder="YYYY-MM-DD HH:MM"
                    className="w-full min-h-[44px] rounded-xl border border-slate-700 bg-[#050a17] px-3.5 py-2 text-base sm:text-sm text-white placeholder-slate-500 focus:border-cyan-500 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                    Suspected Amount (INR)
                  </label>
                  <input
                    type="text"
                    inputMode="decimal"
                    value={draft.suspectedAmount}
                    onChange={(e) =>
                      setDraft((prev) => ({ ...prev, suspectedAmount: e.target.value }))
                    }
                    placeholder="e.g. 4500 (or 0 if attempted)"
                    className="w-full min-h-[44px] rounded-xl border border-slate-700 bg-[#050a17] px-3.5 py-2 text-base sm:text-sm font-mono text-white placeholder-slate-500 focus:border-cyan-500 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                    Transaction Reference / UTR (if provided)
                  </label>
                  <input
                    type="text"
                    value={draft.transactionRef}
                    onChange={(e) =>
                      setDraft((prev) => ({ ...prev, transactionRef: e.target.value }))
                    }
                    placeholder="e.g. UTR / RRN / Order ID"
                    className="w-full min-h-[44px] rounded-xl border border-slate-700 bg-[#050a17] px-3.5 py-2 text-base sm:text-sm font-mono text-white placeholder-slate-500 focus:border-cyan-500 focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                  Suspected Phone Number, Email, UPI ID, or Website
                </label>
                <input
                  type="text"
                  value={draft.suspectedContact}
                  onChange={(e) =>
                    setDraft((prev) => ({ ...prev, suspectedContact: e.target.value }))
                  }
                  placeholder="e.g. suspect phone number, phishing link, or fake handle"
                  className="w-full min-h-[44px] rounded-xl border border-slate-700 bg-[#050a17] px-3.5 py-2 text-base sm:text-sm text-white placeholder-slate-500 focus:border-cyan-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                  Description of the Incident
                </label>
                <textarea
                  rows={5}
                  value={draft.description}
                  onChange={(e) =>
                    setDraft((prev) => ({ ...prev, description: e.target.value }))
                  }
                  placeholder="Describe what happened, how the scammer contacted you, and what action occurred. Never enter your OTP, UPI PIN, or NetBanking password."
                  className="w-full rounded-xl border border-slate-700 bg-[#050a17] px-3.5 py-2.5 text-base sm:text-sm text-white placeholder-slate-500 focus:border-cyan-500 focus:outline-none leading-relaxed"
                />
              </div>

              <div className="flex flex-wrap items-center gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => void handleSaveToIncidentCenter()}
                  disabled={savingIncident}
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-emerald-500/45 bg-emerald-950/45 px-4 py-2 text-xs sm:text-sm font-bold text-emerald-100 hover:bg-emerald-900/50 transition-colors cursor-pointer"
                >
                  {savedIncidentConfirmed ? (
                    <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                  ) : (
                    <ShieldCheck className="h-4 w-4 text-emerald-400" />
                  )}
                  <span>
                    {savingIncident
                      ? 'Saving Dossier...'
                      : savedIncidentConfirmed
                        ? 'Saved to Incident Center'
                        : 'Save Private Dossier'}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setDraft(createEmptyDraft());
                    setSavedIncidentConfirmed(false);
                  }}
                  className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900/80 px-3.5 py-2 text-xs font-semibold text-slate-300 hover:text-white transition-colors cursor-pointer"
                >
                  Clear Fields
                </button>
              </div>
            </div>
          </HolographicPanel>
        </div>

        {/* Right Column: Generated Structured Dossier + Official Portal Action */}
        <div className="xl:col-span-5">
          <HolographicPanel
            title="Generated Cybercrime Report Preview"
            subtitle="Ready to review, copy, download, and submit externally"
            icon={<ShieldAlert className="h-5 w-5 text-rose-400" />}
            glow="rose"
          >
            <div className="space-y-4">
              <pre className="max-h-72 overflow-y-auto rounded-xl border border-slate-800 bg-[#050a17] p-3.5 text-xs font-mono text-slate-200 whitespace-pre-wrap [overflow-wrap:anywhere] leading-relaxed">
                {formattedDossier}
              </pre>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => void handleCopyDossier()}
                  className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-cyan-500/40 bg-cyan-950/45 px-3.5 py-2 text-xs font-bold text-cyan-100 hover:bg-cyan-900/50 transition-colors cursor-pointer"
                >
                  {copiedDossier ? (
                    <Check className="h-4 w-4 text-emerald-400" />
                  ) : (
                    <Copy className="h-4 w-4 text-cyan-400" />
                  )}
                  <span>{copiedDossier ? 'Copied Summary' : 'Copy for Portal'}</span>
                </button>

                <button
                  type="button"
                  onClick={handleDownloadDossier}
                  className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-slate-700 bg-slate-900 px-3.5 py-2 text-xs font-bold text-slate-200 hover:border-cyan-400 hover:text-white transition-colors cursor-pointer"
                >
                  <Download className="h-4 w-4 text-cyan-400" />
                  <span>Download Report (.txt)</span>
                </button>
              </div>

              <a
                href="https://cybercrime.gov.in/"
                target="_blank"
                rel="noopener noreferrer"
                className="flex w-full min-h-[48px] items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-rose-600 to-amber-600 px-4 py-2.5 text-sm font-bold text-white shadow-lg shadow-rose-900/25 hover:from-rose-500 hover:to-amber-500 transition-all"
              >
                <ExternalLink className="h-4 w-4 shrink-0" />
                <span>Report on Official Cyber Crime Portal</span>
              </a>
            </div>
          </HolographicPanel>
        </div>
      </div>

      {/* STEP 3: Anonymised Community Awareness Sharing + Feed */}
      <HolographicPanel
        title="3. Anonymised Community Awareness Sharing"
        subtitle="Help others spot emerging scam patterns while automatically stripping all personal identifiers (PII)"
        icon={<Megaphone className="h-5 w-5 text-purple-400" />}
        glow="purple"
      >
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
          {/* Publish Sanitized Pattern Form */}
          <form onSubmit={handlePublishAnonymisedPattern} className="xl:col-span-5 space-y-4">
            <div className="rounded-xl border border-purple-500/35 bg-purple-950/25 p-4 space-y-2.5">
              <div className="flex items-center gap-2 text-xs font-mono font-bold text-purple-200 uppercase">
                <Eye className="h-4 w-4 text-purple-400" />
                <span>Live Server Anonymisation Preview</span>
              </div>

              {previewLoading ? (
                <div className="text-xs text-slate-400">Analyzing and stripping identifiers...</div>
              ) : anonPreview ? (
                <div className="space-y-2 text-xs">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="rounded border border-cyan-500/40 bg-cyan-950/50 px-2 py-0.5 font-mono text-[11px] text-cyan-200">
                      {anonPreview.incidentType}
                    </span>
                    <span className="rounded border border-slate-700 bg-slate-900 px-2 py-0.5 font-mono text-[11px] text-slate-300">
                      {anonPreview.amountBand}
                    </span>
                    <span className="rounded border border-slate-700 bg-slate-900 px-2 py-0.5 font-mono text-[11px] text-slate-400">
                      {anonPreview.timeframeLabel}
                    </span>
                  </div>
                  <div className="text-slate-300">
                    <strong className="text-slate-100">Pattern Signal:</strong>{' '}
                    {anonPreview.anonymizedIndicator}
                  </div>
                  <p className="rounded-lg border border-slate-800 bg-[#050a17] p-2.5 text-slate-200 leading-relaxed [overflow-wrap:anywhere]">
                    {anonPreview.anonymizedSummary}
                  </p>
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {anonPreview.redactionNotes.map((note, idx) => (
                      <span
                        key={idx}
                        className="rounded border border-emerald-500/35 bg-emerald-950/40 px-2 py-0.5 text-[10px] font-mono text-emerald-200"
                      >
                        ✓ {note}
                      </span>
                    ))}
                  </div>
                </div>
              ) : (
                <p className="text-xs text-slate-400 leading-relaxed">
                  Fill in the incident description above (at least 10 characters) to inspect how personal names, phone numbers, email addresses, UPI IDs, bank numbers, OTPs, and transaction references are stripped before publishing.
                </p>
              )}
            </div>

            <label className="flex items-start gap-2.5 rounded-xl border border-slate-800 bg-slate-900/60 p-3.5 text-xs text-slate-200 cursor-pointer">
              <input
                type="checkbox"
                checked={consentShareAnon}
                onChange={(e) => setConsentShareAnon(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded border-slate-600 bg-slate-950 text-purple-500 focus:ring-purple-500"
              />
              <span className="leading-relaxed">
                I explicitly consent to share an <strong>anonymised scam pattern</strong> with FinShield users. Personal names, phone numbers, emails, bank/UPI details, OTPs, and transaction references are strictly excluded.
              </span>
            </label>

            {publishError && (
              <div
                role="alert"
                className="rounded-xl border border-rose-500/40 bg-rose-950/35 px-3.5 py-2.5 text-xs text-rose-200 flex items-start gap-2"
              >
                <AlertCircle className="h-4 w-4 text-rose-400 shrink-0 mt-0.5" />
                <span>{publishError}</span>
              </div>
            )}

            <ThreeDButton
              type="submit"
              variant="ai"
              size="md"
              disabled={publishingAnon}
              className="w-full"
              icon={
                publishingAnon ? (
                  <RefreshCw className="h-4 w-4 animate-spin" />
                ) : (
                  <Megaphone className="h-4 w-4" />
                )
              }
            >
              {publishingAnon
                ? 'Sanitising & Publishing...'
                : 'Share Anonymised Pattern to Community'}
            </ThreeDButton>
          </form>

          {/* Community Scam Awareness Feed */}
          <div className="xl:col-span-7 space-y-4 min-w-0">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
              <div className="flex items-center gap-2 text-sm font-bold text-white">
                <Users className="h-4 w-4 text-cyan-400 shrink-0" />
                <span>Community Scam Awareness Patterns</span>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="relative flex-1 sm:w-48">
                  <Search className="absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-400" />
                  <input
                    type="text"
                    value={feedSearch}
                    onChange={(e) => setFeedSearch(e.target.value)}
                    placeholder="Filter patterns..."
                    aria-label="Filter community awareness patterns"
                    className="w-full min-h-[38px] rounded-lg border border-slate-700 bg-[#050a17] pl-8 pr-3 py-1.5 text-xs text-white placeholder-slate-500 focus:border-cyan-500 focus:outline-none"
                  />
                </div>
                <div className="relative">
                  <Filter className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-400 pointer-events-none" />
                  <select
                    value={feedCategoryFilter}
                    onChange={(e) => setFeedCategoryFilter(e.target.value)}
                    aria-label="Filter community patterns by category"
                    className="min-h-[38px] rounded-lg border border-slate-700 bg-[#050a17] pl-8 pr-3 py-1.5 text-xs text-white focus:border-cyan-500 focus:outline-none"
                  >
                    <option value="All">All Categories</option>
                    {INCIDENT_TYPE_OPTIONS.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </div>

            {feedLoading ? (
              <div className="rounded-xl border border-slate-800 bg-[#050a17] p-8 text-center text-xs text-slate-400">
                Loading anonymised community scam patterns...
              </div>
            ) : communityReports.length === 0 ? (
              <div className="rounded-xl border border-slate-800 bg-[#050a17] p-8 text-center space-y-2">
                <ShieldCheck className="h-8 w-8 text-slate-500 mx-auto" />
                <div className="text-sm font-bold text-white">
                  No anonymised community patterns shared yet
                </div>
                <p className="text-xs text-slate-400 max-w-md mx-auto leading-relaxed">
                  Review your incident report and publish an anonymised pattern on the left to help other users recognize this scam tactic without exposing any personal information.
                </p>
              </div>
            ) : (
              <div className="space-y-3 max-h-[30rem] overflow-y-auto pr-1">
                {communityReports.map((item) => (
                  <article
                    key={item.id}
                    className="rounded-xl border border-slate-800 bg-[#050a17]/90 p-4 space-y-2"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="rounded border border-cyan-500/40 bg-cyan-950/55 px-2 py-0.5 text-[11px] font-mono font-bold text-cyan-200">
                          {item.incidentType}
                        </span>
                        <span className="rounded border border-amber-500/35 bg-amber-950/40 px-2 py-0.5 text-[11px] font-mono text-amber-200">
                          {item.amountBand}
                        </span>
                      </div>
                      <span className="text-[11px] font-mono text-slate-400">
                        {item.timeframeLabel}
                      </span>
                    </div>

                    <div className="text-xs font-semibold text-purple-200">
                      Vector: {item.anonymizedIndicator}
                    </div>

                    <p className="text-xs text-slate-300 leading-relaxed [overflow-wrap:anywhere]">
                      {item.anonymizedSummary}
                    </p>

                    {item.redactionNotes.length > 0 && (
                      <div className="flex flex-wrap gap-1.5 pt-1">
                        {item.redactionNotes.map((note, nIdx) => (
                          <span
                            key={nIdx}
                            className="rounded bg-slate-900 border border-slate-800 px-2 py-0.5 text-[10px] font-mono text-emerald-300"
                          >
                            {note}
                          </span>
                        ))}
                      </div>
                    )}
                  </article>
                ))}
              </div>
            )}
          </div>
        </div>
      </HolographicPanel>
    </div>
  );
};
