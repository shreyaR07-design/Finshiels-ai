import React, { useEffect, useState } from 'react';
import {
  ShieldAlert,
  Search,
  Download,
  PlusCircle,
  CheckCircle2,
  X,
  Printer,
  ChevronRight,
  Database,
  AlertCircle,
  ExternalLink,
  FileText,
} from 'lucide-react';
import { IncidentRecord, RiskLevel } from '../../types';
import { RiskBadge } from '../common/RiskBadge';
import {
  addIncidentNote,
  getStoredIncidents,
  replaceStoredIncidents,
  saveIncident,
  updateIncidentStatus,
} from '../../services/storage';
import { addServerIncidentNote, updateServerIncidentStatus } from '../../services/api';
import { exportIncidentRecordPdf } from '../../services/transactionCaseHelper';
import { HolographicPanel } from '../3d/HolographicPanel';
import { DepthCard } from '../3d/DepthCard';
import { ThreeDButton } from '../3d/ThreeDButton';

interface IncidentCenterModuleProps {
  incidents: IncidentRecord[];
  onRefreshIncidents: () => void;
  onCreateIncident?: (
    incident: Omit<IncidentRecord, 'id' | 'caseNumber' | 'createdAt' | 'updatedAt' | 'notes'>
  ) => Promise<IncidentRecord | void> | void;
  onOpenCreateModal?: () => void;
  focusedIncidentId?: string | null;
  onFocusedIncidentHandled?: () => void;
}

const SOURCE_OPTIONS: IncidentRecord['source'][] = [
  'Manual Report',
  'Message Scanner',
  'Transaction CSV',
  'URL Scanner',
  'UPI Assistant',
  'Screenshot OCR',
  'FinShield Secure Pay',
];

export const IncidentCenterModule: React.FC<IncidentCenterModuleProps> = ({
  incidents,
  onRefreshIncidents,
  onCreateIncident,
  focusedIncidentId,
  onFocusedIncidentHandled,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [riskFilter, setRiskFilter] = useState<string>('ALL');
  const [selectedIncident, setSelectedIncident] = useState<IncidentRecord | null>(null);
  const [newNoteText, setNewNoteText] = useState('');
  const [updatingAction, setUpdatingAction] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [printingIncident, setPrintingIncident] = useState<IncidentRecord | null>(null);

  // Manual Incident Entry modal state
  const [manualModalOpen, setManualModalOpen] = useState(false);
  const [manualTitle, setManualTitle] = useState('');
  const [manualSource, setManualSource] = useState<IncidentRecord['source']>('Manual Report');
  const [manualRiskLevel, setManualRiskLevel] = useState<RiskLevel>('High');
  const [manualRiskScore, setManualRiskScore] = useState<number>(75);
  const [manualSummary, setManualSummary] = useState('');
  const [manualRawSnippet, setManualRawSnippet] = useState('');
  const [manualError, setManualError] = useState<string | null>(null);
  const [manualSubmitting, setManualSubmitting] = useState(false);

  useEffect(() => {
    const clearPrint = () => setPrintingIncident(null);
    window.addEventListener('afterprint', clearPrint);
    return () => window.removeEventListener('afterprint', clearPrint);
  }, []);

  // Keep selectedIncident synced when incidents list refreshes
  useEffect(() => {
    if (!selectedIncident) return;
    const latest = incidents.find((item) => item.id === selectedIncident.id);
    if (latest) {
      setSelectedIncident(latest);
    }
  }, [incidents, selectedIncident?.id]);

  // Open incident dossier directly when selected via global Navbar search
  useEffect(() => {
    if (!focusedIncidentId) return;
    const target = incidents.find((item) => item.id === focusedIncidentId);
    if (target) {
      setActionError(null);
      setSelectedIncident(target);
      onFocusedIncidentHandled?.();
    }
  }, [focusedIncidentId, incidents, onFocusedIncidentHandled]);

  // Filtering
  const filteredIncidents = incidents.filter((inc) => {
    const matchQuery =
      inc.caseNumber.toLowerCase().includes(searchQuery.toLowerCase()) ||
      inc.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
      inc.summary.toLowerCase().includes(searchQuery.toLowerCase()) ||
      inc.source.toLowerCase().includes(searchQuery.toLowerCase());

    const matchStatus = statusFilter === 'ALL' || inc.status === statusFilter;
    const matchRisk = riskFilter === 'ALL' || inc.riskLevel.toUpperCase() === riskFilter.toUpperCase();

    return matchQuery && matchStatus && matchRisk;
  });

  const syncUpdatedRecordToLocal = (updatedRecord: IncidentRecord) => {
    const current = getStoredIncidents();
    const exists = current.some((inc) => inc.id === updatedRecord.id);
    const next = exists
      ? current.map((inc) => (inc.id === updatedRecord.id ? updatedRecord : inc))
      : [updatedRecord, ...current];
    replaceStoredIncidents(next);
  };

  const handleStatusChange = async (newStatus: IncidentRecord['status']) => {
    if (!selectedIncident || updatingAction) return;
    setUpdatingAction(true);
    setActionError(null);
    try {
      const updated = await updateServerIncidentStatus(selectedIncident.id, newStatus);
      syncUpdatedRecordToLocal(updated);
      setSelectedIncident(updated);
      onRefreshIncidents();
    } catch {
      const localUpdated = updateIncidentStatus(selectedIncident.id, newStatus);
      if (localUpdated) {
        setSelectedIncident(localUpdated);
        onRefreshIncidents();
      } else {
        setActionError('Unable to update case status right now.');
      }
    } finally {
      setUpdatingAction(false);
    }
  };

  const handleAddNote = async () => {
    if (!selectedIncident || !newNoteText.trim() || updatingAction) return;
    const noteText = newNoteText.trim();
    setUpdatingAction(true);
    setActionError(null);
    try {
      const updated = await addServerIncidentNote(selectedIncident.id, noteText);
      syncUpdatedRecordToLocal(updated);
      setSelectedIncident(updated);
      setNewNoteText('');
      onRefreshIncidents();
    } catch {
      const localUpdated = addIncidentNote(selectedIncident.id, noteText);
      if (localUpdated) {
        setSelectedIncident(localUpdated);
        setNewNoteText('');
        onRefreshIncidents();
      } else {
        setActionError('Unable to append investigation note.');
      }
    } finally {
      setUpdatingAction(false);
    }
  };

  const handleExportJson = () => {
    const blob = new Blob([JSON.stringify(incidents, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', `finshield_incidents_export_${Date.now()}.json`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const handlePrintReport = (inc: IncidentRecord) => {
    setPrintingIncident(inc);
    setTimeout(() => {
      window.print();
    }, 60);
  };

  const handleManualSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualTitle.trim() || !manualSummary.trim()) {
      setManualError('Please provide both an incident title and a concise threat summary.');
      return;
    }

    setManualError(null);
    setManualSubmitting(true);
    const clampedScore = Math.max(0, Math.min(100, Math.round(Number(manualRiskScore) || 0)));

    const payload: Omit<IncidentRecord, 'id' | 'caseNumber' | 'createdAt' | 'updatedAt' | 'notes'> = {
      title: manualTitle.trim(),
      source: manualSource,
      riskLevel: manualRiskLevel,
      riskScore: clampedScore,
      status: 'New',
      summary: manualSummary.trim(),
      rawDataSnippet: manualRawSnippet.trim() || manualSummary.trim(),
      detectedIndicators: [`Manually Logged (${manualSource})`, `Severity: ${manualRiskLevel}`],
      recommendedActions: [
        'Preserve screenshot, SMS headers, or UTR confirmation evidence.',
        'If monetary transfer occurred, contact National Cyber Helpline 1930 immediately.',
      ],
    };

    try {
      if (onCreateIncident) {
        await onCreateIncident(payload);
      } else {
        saveIncident(payload);
        onRefreshIncidents();
      }
      setManualTitle('');
      setManualSummary('');
      setManualRawSnippet('');
      setManualRiskLevel('High');
      setManualRiskScore(75);
      setManualSource('Manual Report');
      setManualModalOpen(false);
    } catch (err: any) {
      setManualError(err?.message || 'Unable to save manual incident report.');
    } finally {
      setManualSubmitting(false);
    }
  };

  const newCount = incidents.filter((i) => i.status === 'New').length;
  const underReviewCount = incidents.filter((i) => i.status === 'Under Review').length;
  const resolvedCount = incidents.filter((i) => i.status === 'Resolved').length;

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-800/80 pb-5">
        <div className="min-w-0">
          <h2 className="text-xl sm:text-3xl font-black text-white flex items-start sm:items-center gap-2.5 sm:gap-3">
            <ShieldAlert className="h-6 w-6 sm:h-7 sm:w-7 text-cyan-400 shrink-0 mt-0.5 sm:mt-0" />
            <span>Incident Reporting &amp; Cyber Threat Repository</span>
          </h2>
          <p className="text-sm sm:text-base text-slate-300 mt-1.5 leading-relaxed">
            Persistent case management, evidentiary payload logging, and automated cybercrime dossier generation.
          </p>
        </div>

        <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-2.5 sm:gap-3 w-full sm:w-auto">
          <ThreeDButton
            variant="secondary"
            size="md"
            icon={<Download className="h-4 w-4" />}
            onClick={handleExportJson}
            className="w-full sm:w-auto"
          >
            Export All Cases
          </ThreeDButton>

          <ThreeDButton
            variant="primary"
            size="md"
            icon={<PlusCircle className="h-4 w-4" />}
            onClick={() => {
              setManualError(null);
              setManualModalOpen(true);
            }}
            className="w-full sm:w-auto"
          >
            Manual Incident Entry
          </ThreeDButton>
        </div>
      </div>

      {/* Triage Overview DepthCards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <DepthCard glow="rose">
          <span className="text-xs sm:text-sm uppercase tracking-wider font-mono text-slate-400 font-bold">
            New Unassigned Threats
          </span>
          <div className="text-2xl sm:text-3xl font-black font-mono text-rose-400 mt-1">
            {newCount}
          </div>
          <div className="text-xs sm:text-sm text-rose-400 font-medium mt-1">
            Requires immediate analyst triage
          </div>
        </DepthCard>

        <DepthCard glow="amber">
          <span className="text-xs sm:text-sm uppercase tracking-wider font-mono text-slate-400 font-bold">
            Active Under Investigation
          </span>
          <div className="text-2xl sm:text-3xl font-black font-mono text-amber-400 mt-1">
            {underReviewCount}
          </div>
          <div className="text-xs sm:text-sm text-amber-400 font-medium mt-1">
            In review or settlement hold
          </div>
        </DepthCard>

        <DepthCard glow="emerald">
          <span className="text-xs sm:text-sm uppercase tracking-wider font-mono text-slate-400 font-bold">
            Resolved & Remediated
          </span>
          <div className="text-2xl sm:text-3xl font-black font-mono text-emerald-400 mt-1">
            {resolvedCount}
          </div>
          <div className="text-xs sm:text-sm text-emerald-400 font-medium mt-1">
            Bank account freezes confirmed
          </div>
        </DepthCard>
      </div>

      {/* Filter and Fraud Case History Holographic Panel */}
      <HolographicPanel
        title="Fraud Case History & Incident Dossier Repository"
        subtitle={`Showing ${filteredIncidents.length} of ${incidents.length} logged cases`}
        icon={<Database className="h-5 w-5 text-cyan-400" />}
        glow="cyan"
        headerAction={
          <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-2 sm:gap-3 w-full sm:w-auto">
            <div className="relative w-full sm:w-auto">
              <Search className="absolute left-3 top-3 sm:top-2.5 h-4 w-4 text-slate-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search case, token, source..."
                className="w-full sm:w-48 min-h-[44px] sm:min-h-0 rounded-xl border border-slate-700 bg-slate-900 pl-9 pr-3 py-2 sm:py-1.5 text-base sm:text-sm text-slate-200 placeholder-slate-500 focus:border-cyan-500 focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-1 min-[400px]:grid-cols-2 sm:flex items-center gap-2 w-full sm:w-auto">
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="w-full sm:w-auto sm:min-w-[130px] min-w-0 min-h-[44px] sm:min-h-0 rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 sm:py-1.5 text-base sm:text-sm text-slate-200 focus:border-cyan-500 focus:outline-none"
              >
                <option value="ALL">All Statuses</option>
                <option value="New">New</option>
                <option value="Under Review">Under Review</option>
                <option value="Resolved">Resolved</option>
                <option value="False Positive">False Positive</option>
              </select>

              <select
                value={riskFilter}
                onChange={(e) => setRiskFilter(e.target.value)}
                className="w-full sm:w-auto sm:min-w-[130px] min-w-0 min-h-[44px] sm:min-h-0 rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 sm:py-1.5 text-base sm:text-sm text-slate-200 focus:border-cyan-500 focus:outline-none"
              >
                <option value="ALL">All Risk Levels</option>
                <option value="CRITICAL">Critical</option>
                <option value="HIGH">High</option>
                <option value="MEDIUM">Medium</option>
                <option value="LOW">Low</option>
              </select>
            </div>
          </div>
        }
      >
        <div className="divide-y divide-slate-800/80">
          {filteredIncidents.length === 0 ? (
            <div className="py-12 text-center space-y-3">
              <ShieldAlert className="h-10 w-10 text-slate-600 mx-auto" />
              <div className="text-base font-bold text-slate-300">
                No matching incident dossiers found.
              </div>
              <p className="text-xs sm:text-sm text-slate-400 max-w-sm mx-auto">
                Run a scam analysis or log a manual incident report to persist a case in the repository.
              </p>
            </div>
          ) : (
            filteredIncidents.map((inc) => (
              <div
                key={inc.id}
                onClick={() => {
                  setActionError(null);
                  setSelectedIncident(inc);
                }}
                className="py-4 px-2 hover:bg-slate-800/40 rounded-xl transition-colors cursor-pointer flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4"
              >
                <div className="space-y-1.5 flex-1 min-w-0 w-full">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-sm font-bold text-cyan-300">
                      {inc.caseNumber}
                    </span>
                    <span className="rounded-lg bg-slate-800 px-2.5 py-0.5 text-xs font-mono text-slate-300 border border-slate-700">
                      {inc.source}
                    </span>
                    <RiskBadge level={inc.riskLevel} score={inc.riskScore} size="sm" />
                    {typeof inc.suspectedAmount === 'number' && (
                      <span className="rounded-lg bg-amber-950/70 border border-amber-500/40 px-2.5 py-0.5 text-xs font-mono font-bold text-amber-300 tabular-nums">
                        ₹{inc.suspectedAmount.toLocaleString('en-IN')}
                      </span>
                    )}
                    <span
                      className={`rounded-lg px-2.5 py-0.5 text-xs font-semibold ${
                        inc.status === 'New'
                          ? 'bg-rose-950/80 text-rose-300 border border-rose-500/40'
                          : inc.status === 'Under Review'
                          ? 'bg-amber-950/80 text-amber-300 border border-amber-500/40'
                          : inc.status === 'Resolved'
                          ? 'bg-emerald-950/80 text-emerald-300 border border-emerald-500/40'
                          : 'bg-slate-800 text-slate-400 border border-slate-700'
                      }`}
                    >
                      {inc.status}
                    </span>
                  </div>

                  <h4 className="text-base sm:text-lg font-bold text-white [overflow-wrap:anywhere]">{inc.title}</h4>
                  <p className="text-xs sm:text-sm text-slate-300 line-clamp-2 leading-relaxed [overflow-wrap:anywhere]">
                    {inc.summary}
                  </p>
                </div>

                <div className="flex items-center justify-between sm:justify-end gap-3 w-full sm:w-auto shrink-0 text-slate-400">
                  <span className="text-xs font-mono text-slate-400">
                    {new Date(inc.createdAt).toLocaleDateString()}
                  </span>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      exportIncidentRecordPdf(inc);
                    }}
                    title="Download PDF Case Report"
                    className="inline-flex items-center gap-1 rounded-lg border border-cyan-500/35 bg-cyan-950/40 px-2.5 py-1.5 text-xs font-semibold text-cyan-200 hover:bg-cyan-900/50 transition-colors cursor-pointer"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>PDF</span>
                  </button>
                  <ChevronRight className="h-5 w-5 text-cyan-400" />
                </div>
              </div>
            ))
          )}
        </div>
      </HolographicPanel>

      {/* Manual Incident Entry Modal */}
      {manualModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/80 backdrop-blur-sm">
          <form
            onSubmit={handleManualSubmit}
            className="w-full max-w-xl max-h-[90dvh] overflow-y-auto rounded-2xl border border-cyan-500/40 bg-[#0c1427] p-4 sm:p-6 shadow-2xl space-y-4"
          >
            <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-800">
              <div className="flex items-center gap-2.5 min-w-0">
                <PlusCircle className="h-5 w-5 text-cyan-400 shrink-0" />
                <h3 className="text-base sm:text-lg font-bold text-white">Manual Incident Case Entry</h3>
              </div>
              <button
                type="button"
                onClick={() => setManualModalOpen(false)}
                aria-label="Close modal"
                className="h-10 w-10 shrink-0 flex items-center justify-center rounded-lg text-slate-400 hover:bg-slate-800 hover:text-white cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="space-y-3">
              <div>
                <label className="block text-xs font-mono uppercase text-slate-300 mb-1">
                  Incident Title *
                </label>
                <input
                  type="text"
                  value={manualTitle}
                  onChange={(e) => setManualTitle(e.target.value)}
                  placeholder="e.g., Suspicious Courier Customs Payment Demand"
                  className="w-full min-h-[44px] sm:min-h-0 rounded-xl border border-slate-700 bg-[#050a17] px-3.5 py-2.5 text-base sm:text-sm text-white placeholder-slate-500 focus:border-cyan-500 focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-mono uppercase text-slate-300 mb-1">
                    Source Module
                  </label>
                  <select
                    value={manualSource}
                    onChange={(e) => setManualSource(e.target.value as IncidentRecord['source'])}
                    className="w-full min-h-[44px] sm:min-h-0 rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-base sm:text-sm text-slate-200 focus:border-cyan-500 focus:outline-none"
                  >
                    {SOURCE_OPTIONS.map((src) => (
                      <option key={src} value={src}>
                        {src}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-mono uppercase text-slate-300 mb-1">
                    Risk Level
                  </label>
                  <select
                    value={manualRiskLevel}
                    onChange={(e) => setManualRiskLevel(e.target.value as RiskLevel)}
                    className="w-full min-h-[44px] sm:min-h-0 rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-base sm:text-sm text-slate-200 focus:border-cyan-500 focus:outline-none"
                  >
                    <option value="Low">Low</option>
                    <option value="Medium">Medium</option>
                    <option value="High">High</option>
                    <option value="Critical">Critical</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-mono uppercase text-slate-300 mb-1">
                    Risk Score (0-100)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    value={manualRiskScore}
                    onChange={(e) => setManualRiskScore(Number(e.target.value))}
                    className="w-full min-h-[44px] sm:min-h-0 rounded-xl border border-slate-700 bg-[#050a17] px-3 py-2 text-base sm:text-sm text-white focus:border-cyan-500 focus:outline-none font-mono"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-mono uppercase text-slate-300 mb-1">
                  Summary &amp; Context *
                </label>
                <textarea
                  rows={3}
                  value={manualSummary}
                  onChange={(e) => setManualSummary(e.target.value)}
                  placeholder="Describe the scam vector, caller claim, domain, or VPA involved..."
                  className="w-full rounded-xl border border-slate-700 bg-[#050a17] p-3 text-base sm:text-sm text-white placeholder-slate-500 focus:border-cyan-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-mono uppercase text-slate-300 mb-1">
                  Raw Evidence / SMS / VPA / URL Snippet
                </label>
                <textarea
                  rows={2}
                  value={manualRawSnippet}
                  onChange={(e) => setManualRawSnippet(e.target.value)}
                  placeholder="Optional raw payload text or transaction reference..."
                  className="w-full rounded-xl border border-slate-700 bg-[#050a17] p-3 text-base sm:text-sm font-mono text-cyan-200 placeholder-slate-500 focus:border-cyan-500 focus:outline-none"
                />
              </div>

              {manualError && (
                <div role="alert" className="rounded-xl border border-rose-500/40 bg-rose-950/35 px-3.5 py-2.5 text-xs sm:text-sm text-rose-200 flex items-center gap-2">
                  <AlertCircle className="h-4 w-4 text-rose-400 shrink-0" />
                  <span>{manualError}</span>
                </div>
              )}
            </div>

            <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5 sm:gap-3 pt-2 border-t border-slate-800">
              <button
                type="button"
                onClick={() => setManualModalOpen(false)}
                className="w-full sm:w-auto min-h-[44px] sm:min-h-0 rounded-xl border border-slate-700 px-4 py-2 text-sm font-semibold text-slate-300 hover:text-white cursor-pointer"
              >
                Cancel
              </button>
              <ThreeDButton
                variant="primary"
                size="md"
                type="submit"
                disabled={manualSubmitting}
                loading={manualSubmitting}
                className="w-full sm:w-auto"
              >
                Create Incident Case
              </ThreeDButton>
            </div>
          </form>
        </div>
      )}

      {/* Incident Detail Modal */}
      {selectedIncident && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/75 backdrop-blur-sm animate-in fade-in duration-150">
          <div className="w-full max-w-2xl max-h-[90dvh] overflow-y-auto rounded-2xl border border-cyan-500/40 bg-[#0c1427] p-4 sm:p-6 shadow-2xl space-y-5 sm:space-y-6">
            {/* Modal Header */}
            <div className="flex items-start justify-between gap-2 pb-4 border-b border-slate-800">
              <div className="space-y-1.5 min-w-0">
                <div className="flex flex-wrap items-center gap-2.5">
                  <span className="font-mono text-sm sm:text-base font-bold text-cyan-400">
                    {selectedIncident.caseNumber}
                  </span>
                  <RiskBadge
                    level={selectedIncident.riskLevel}
                    score={selectedIncident.riskScore}
                    size="md"
                  />
                </div>
                <h3 className="text-lg sm:text-xl font-bold text-white tracking-tight [overflow-wrap:anywhere]">
                  {selectedIncident.title}
                </h3>
              </div>

              <button
                type="button"
                onClick={() => setSelectedIncident(null)}
                aria-label="Close dossier"
                className="h-10 w-10 shrink-0 flex items-center justify-center rounded-lg text-slate-400 hover:bg-slate-800 hover:text-white transition-colors cursor-pointer"
              >
                <X className="h-6 w-6" />
              </button>
            </div>

            {actionError && (
              <div role="alert" className="rounded-xl border border-rose-500/40 bg-rose-950/35 px-3.5 py-2.5 text-xs sm:text-sm text-rose-200">
                {actionError}
              </div>
            )}

            {/* Status change selector */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-slate-800 bg-[#060a14] p-4">
              <span className="text-sm font-semibold text-slate-300">Case Investigation Status:</span>
              <div className="flex flex-wrap items-center gap-2">
                {(['New', 'Under Review', 'Resolved', 'False Positive'] as const).map((st) => (
                  <button
                    key={st}
                    disabled={updatingAction}
                    onClick={() => void handleStatusChange(st)}
                    className={`min-h-[40px] sm:min-h-0 rounded-lg px-3 py-1.5 text-xs font-semibold transition-all cursor-pointer disabled:opacity-50 ${
                      selectedIncident.status === st
                        ? 'bg-cyan-500 text-slate-950 font-bold shadow-md'
                        : 'border border-slate-800 bg-slate-900 text-slate-400 hover:text-white'
                    }`}
                  >
                    {st}
                  </button>
                ))}
              </div>
            </div>

            {/* Case Details */}
            <div className="space-y-4 text-sm sm:text-base text-slate-200">
              {typeof selectedIncident.suspectedAmount === 'number' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-xl border border-amber-500/30 bg-amber-950/20 p-3.5">
                  <div>
                    <div className="text-[11px] font-mono uppercase text-amber-300/80">
                      Suspected Fraud Amount
                    </div>
                    <div className="text-lg font-black font-mono text-amber-300 tabular-nums mt-0.5">
                      ₹{selectedIncident.suspectedAmount.toLocaleString('en-IN')}
                    </div>
                  </div>
                  {selectedIncident.caseReport && (
                    <div>
                      <div className="text-[11px] font-mono uppercase text-slate-400">
                        Suspicious / Total Reviewed
                      </div>
                      <div className="text-sm font-bold font-mono text-white mt-1">
                        {selectedIncident.caseReport.suspiciousCount} suspicious of{' '}
                        {selectedIncident.caseReport.totalTransactionsReviewed} transactions
                      </div>
                    </div>
                  )}
                </div>
              )}

              <div>
                <h5 className="text-xs uppercase font-bold tracking-wider text-slate-400 mb-1">
                  Incident Summary
                </h5>
                <p className="bg-slate-900/80 p-3.5 sm:p-4 rounded-xl border border-slate-800 leading-relaxed text-slate-200 [overflow-wrap:anywhere]">
                  {selectedIncident.summary}
                </p>
              </div>

              {selectedIncident.caseReport && (
                <div className="rounded-xl border border-slate-800 bg-[#060a14] p-3.5 space-y-2 text-xs sm:text-sm">
                  <div className="flex items-center gap-2 font-mono uppercase text-[11px] font-bold text-cyan-300">
                    <FileText className="h-3.5 w-3.5" />
                    <span>Consolidated CSV Evidence Summary</span>
                  </div>
                  <div className="text-slate-300">
                    <span className="text-slate-400 font-mono">Source CSV: </span>
                    <span className="font-mono">{selectedIncident.caseReport.suspectedFileName}</span>
                    {selectedIncident.caseReport.supportingFileName && (
                      <>
                        {' + '}
                        <span className="font-mono">{selectedIncident.caseReport.supportingFileName}</span>
                      </>
                    )}
                  </div>
                  {selectedIncident.caseReport.paymentReferences.length > 0 && (
                    <div className="text-slate-300 break-all">
                      <span className="text-slate-400 font-mono">UPI / UTR Refs: </span>
                      <span className="font-mono">
                        {selectedIncident.caseReport.paymentReferences.join(' | ')}
                      </span>
                    </div>
                  )}
                </div>
              )}

              <div>
                <h5 className="text-xs uppercase font-bold tracking-wider text-slate-400 mb-1">
                  Raw Ingested Evidence
                </h5>
                <pre className="bg-[#050a17] p-3.5 sm:p-4 rounded-xl border border-slate-800 font-mono text-xs sm:text-sm text-cyan-300 whitespace-pre-wrap [overflow-wrap:anywhere] max-h-40 overflow-y-auto">
                  {selectedIncident.rawDataSnippet}
                </pre>
              </div>

              {selectedIncident.detectedIndicators.length > 0 && (
                <div>
                  <h5 className="text-xs uppercase font-bold tracking-wider text-slate-400 mb-1">
                    Flagged Security Indicators
                  </h5>
                  <div className="flex flex-wrap gap-2">
                    {selectedIncident.detectedIndicators.map((ind, i) => (
                      <span
                        key={i}
                        className="rounded-lg bg-rose-950/60 border border-rose-500/40 px-3 py-1 text-xs font-mono text-rose-300"
                      >
                        {ind}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              <div>
                <h5 className="text-xs uppercase font-bold tracking-wider text-slate-400 mb-1">
                  Mandatory Action Directives
                </h5>
                <ul className="space-y-2">
                  {selectedIncident.recommendedActions.map((act, i) => (
                    <li
                      key={i}
                      className="flex items-start gap-2.5 bg-slate-900/60 p-3 rounded-xl border border-slate-800 text-xs sm:text-sm text-slate-200"
                    >
                      <CheckCircle2 className="h-4 w-4 text-cyan-400 shrink-0 mt-0.5" />
                      <span>{act}</span>
                    </li>
                  ))}
                </ul>
              </div>

              {/* Analyst Notes */}
              <div>
                <h5 className="text-xs uppercase font-bold tracking-wider text-slate-400 mb-2">
                  Analyst Investigation Log ({selectedIncident.notes?.length || 0})
                </h5>
                <div className="space-y-2 mb-3 max-h-36 overflow-y-auto">
                  {selectedIncident.notes?.map((n) => (
                    <div
                      key={n.id}
                      className="rounded-lg bg-[#050a17] p-3 text-xs border border-slate-800 space-y-1"
                    >
                      <div className="flex items-center justify-between text-slate-400 font-mono text-[11px]">
                        <span>{n.author}</span>
                        <span>{new Date(n.createdAt).toLocaleTimeString()}</span>
                      </div>
                      <p className="text-slate-200 text-xs sm:text-sm">{n.text}</p>
                    </div>
                  ))}
                </div>

                <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                  <input
                    type="text"
                    value={newNoteText}
                    onChange={(e) => setNewNoteText(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        void handleAddNote();
                      }
                    }}
                    placeholder="Append internal investigation note..."
                    className="w-full sm:flex-1 min-h-[44px] sm:min-h-0 rounded-xl border border-slate-700 bg-slate-900 px-3.5 py-2 text-base sm:text-sm text-slate-200 placeholder-slate-500 focus:border-cyan-500 focus:outline-none"
                  />
                  <ThreeDButton
                    variant="secondary"
                    size="sm"
                    disabled={updatingAction || !newNoteText.trim()}
                    onClick={() => void handleAddNote()}
                    className="w-full sm:w-auto min-h-[44px] sm:min-h-0"
                  >
                    Append Note
                  </ThreeDButton>
                </div>
              </div>
            </div>

            {/* Official Self-Filing Notice */}
            <div className="rounded-xl border border-amber-500/35 bg-amber-950/20 p-3 text-xs text-amber-100 leading-relaxed">
              FinShield AI stores this dossier for your records and prepares a downloadable PDF report. You must review the evidence and submit any official complaint yourself on{' '}
              <span className="font-mono underline">https://cybercrime.gov.in/</span> (or call 1930 in India).
            </div>

            {/* Modal Actions */}
            <div className="flex flex-col-reverse sm:flex-row sm:flex-wrap sm:items-center justify-between gap-2.5 pt-4 border-t border-slate-800">
              <div className="flex flex-col sm:flex-row flex-wrap gap-2 w-full sm:w-auto">
                <button
                  type="button"
                  onClick={() => exportIncidentRecordPdf(selectedIncident)}
                  className="w-full sm:w-auto min-h-[44px] sm:min-h-0 flex items-center justify-center gap-1.5 rounded-xl border border-cyan-500/45 bg-cyan-950/50 px-4 py-2 text-xs sm:text-sm font-semibold text-cyan-100 hover:bg-cyan-900/60 transition-colors cursor-pointer"
                >
                  <Download className="h-4 w-4 text-cyan-300" />
                  <span>Download PDF Report</span>
                </button>

                <a
                  href="https://cybercrime.gov.in/"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full sm:w-auto min-h-[44px] sm:min-h-0 flex items-center justify-center gap-1.5 rounded-xl border border-rose-500/45 bg-rose-600/20 px-4 py-2 text-xs sm:text-sm font-semibold text-rose-100 hover:bg-rose-600/30 transition-colors"
                >
                  <ExternalLink className="h-4 w-4 text-rose-300" />
                  <span>Official Cybercrime Portal</span>
                </a>

                <button
                  type="button"
                  onClick={() => handlePrintReport(selectedIncident)}
                  className="w-full sm:w-auto min-h-[44px] sm:min-h-0 flex items-center justify-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800 px-4 py-2 text-xs sm:text-sm font-semibold text-slate-200 hover:text-white transition-colors cursor-pointer"
                >
                  <Printer className="h-4 w-4" />
                  <span>Print</span>
                </button>
              </div>

              <ThreeDButton
                variant="primary"
                size="md"
                onClick={() => setSelectedIncident(null)}
                className="w-full sm:w-auto"
              >
                Close Case Dossier
              </ThreeDButton>
            </div>
          </div>
        </div>
      )}

      {/* Print-Only Safe Dossier Container (Rendered cleanly inside iframe without window.open) */}
      {printingIncident && (
        <div className="finshield-print-dossier space-y-4">
          <h1 className="text-xl font-bold border-b-2 border-slate-900 pb-2">
            FinShield AI Incident Case Dossier: {printingIncident.caseNumber}
          </h1>
          <p>
            <strong>Title:</strong> {printingIncident.title}
          </p>
          <p>
            <strong>Source Module:</strong> {printingIncident.source} |{' '}
            <strong>Risk Level:</strong> {printingIncident.riskLevel} ({printingIncident.riskScore}/100) |{' '}
            <strong>Status:</strong> {printingIncident.status}
          </p>
          <div>
            <h2 className="text-xs font-bold uppercase text-slate-600 mb-1">Summary</h2>
            <p>{printingIncident.summary}</p>
          </div>
          <div>
            <h2 className="text-xs font-bold uppercase text-slate-600 mb-1">Raw Evidentiary Payload</h2>
            <pre className="bg-slate-100 p-3 rounded text-xs whitespace-pre-wrap">
              {printingIncident.rawDataSnippet}
            </pre>
          </div>
          <div>
            <h2 className="text-xs font-bold uppercase text-slate-600 mb-1">Recommended Countermeasures</h2>
            <ul className="list-disc pl-5 text-sm">
              {printingIncident.recommendedActions.map((act, idx) => (
                <li key={idx}>{act}</li>
              ))}
            </ul>
          </div>
          <p className="text-xs text-slate-500 border-t border-slate-300 pt-2 mt-6">
            Generated by FinShield AI Security Platform · National Cyber Helpline: 1930
          </p>
        </div>
      )}
    </div>
  );
};
