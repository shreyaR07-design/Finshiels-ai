import React, { useState, useEffect } from 'react';
import {
  CreditCard,
  Upload,
  FileSpreadsheet,
  Download,
  AlertTriangle,
  CheckCircle2,
  Search,
  Filter,
  ArrowUpDown,
  FileText,
  BookmarkPlus,
  ShieldAlert,
  Info,
  Clock,
  ArrowRight,
} from 'lucide-react';
import {
  parseAndAnalyzeCsv,
  SYNTHETIC_DATASETS,
  ValidationResult,
} from '../../services/fraudEngine';
import { TransactionAnalysisSummary, TransactionRecord, IncidentRecord } from '../../types';
import { RiskBadge } from '../common/RiskBadge';
import { RiskDonutChart } from '../common/Charts';
import { HolographicPanel } from '../3d/HolographicPanel';
import { DepthCard } from '../3d/DepthCard';
import { ThreeDButton } from '../3d/ThreeDButton';
import { RiskGauge3D } from '../3d/RiskGauge3D';

interface FinancialFraudModuleProps {
  onSaveAsIncident: (incident: Omit<IncidentRecord, 'id' | 'caseNumber' | 'createdAt' | 'updatedAt' | 'notes'>) => void;
}

export const FinancialFraudModule: React.FC<FinancialFraudModuleProps> = ({
  onSaveAsIncident,
}) => {
  const [selectedDatasetIndex, setSelectedDatasetIndex] = useState(0);
  const [summary, setSummary] = useState<TransactionAnalysisSummary | null>(null);
  const [validation, setValidation] = useState<ValidationResult | null>(null);
  const [searchFilter, setSearchFilter] = useState('');
  const [riskFilter, setRiskFilter] = useState<string>('ALL');
  const [sortField, setSortField] = useState<'amount' | 'riskScore' | 'timestamp'>('riskScore');
  const [sortAsc, setSortAsc] = useState(false);
  const [savedSuccess, setSavedSuccess] = useState(false);
  const [showAllRecords, setShowAllRecords] = useState(false);

  // Initialize with synthetic demo dataset
  useEffect(() => {
    loadDataset(0);
  }, []);

  const loadDataset = (idx: number) => {
    setSelectedDatasetIndex(idx);
    const dataset = SYNTHETIC_DATASETS[idx];
    const { summary: resSummary, validation: resValidation } = parseAndAnalyzeCsv(
      dataset.dataCsv,
      dataset.name
    );
    setSummary(resSummary);
    setValidation(resValidation);
    setSavedSuccess(false);
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      const text = typeof event.target?.result === 'string' ? event.target.result : '';
      const { summary: resSummary, validation: resValidation } = parseAndAnalyzeCsv(
        text,
        file.name
      );
      setSummary(resSummary);
      setValidation(resValidation);
      setShowAllRecords(false);
      setSavedSuccess(false);
    };
    reader.onerror = () => {
      setSummary(null);
      setValidation({
        valid: false,
        errors: ['Failed to read the selected CSV file. Please verify file permissions and encoding.'],
        warnings: [],
        parsedRowsCount: 0,
      });
    };
    reader.readAsText(file);
  };

  const handleDownloadDataset = (datasetIndex: number) => {
    const ds = SYNTHETIC_DATASETS[datasetIndex];
    const blob = new Blob([ds.dataCsv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', `${ds.name.toLowerCase().replace(/\s+/g, '_')}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const handleExportSummary = () => {
    if (!summary) return;
    const blob = new Blob([JSON.stringify(summary, null, 2)], {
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

  const handleSaveBatchIncident = () => {
    if (!summary || summary.flaggedCount === 0) return;
    onSaveAsIncident({
      title: `Batch Anomaly Audit: ${summary.datasetName}`,
      source: 'Transaction CSV',
      riskLevel: summary.riskDistribution.Critical > 0 ? 'Critical' : 'High',
      riskScore: summary.avgRiskScore,
      status: 'New',
      summary: `Audited ${summary.totalTransactions} transactions. Flagged ${summary.flaggedCount} high-risk anomalies totaling ₹${summary.totalFlaggedAmount.toLocaleString()}. Identified ${summary.anomaliesDetected.map((a) => a.type).join(', ')}.`,
      rawDataSnippet: `Flagged Records:\n${summary.records
        .filter((r) => r.flagged)
        .slice(0, 3)
        .map((r) => `${r.id} | ₹${r.amount} | ${r.riskFactors.join('; ')}`)
        .join('\n')}`,
      detectedIndicators: summary.anomaliesDetected.map((a) => `${a.type} (${a.count}x)`),
      recommendedActions: [
        'Place temporary settlement hold on flagged recipient accounts.',
        'Trigger step-up 2FA on originating user accounts.',
        'File suspicious activity report with AML compliance desk.',
      ],
    });
    setSavedSuccess(true);
  };

  // Filter and sort records
  const filteredRecords = (summary?.records || [])
    .filter((r) => {
      const matchSearch =
        r.id.toLowerCase().includes(searchFilter.toLowerCase()) ||
        r.accountId.toLowerCase().includes(searchFilter.toLowerCase()) ||
        r.recipientId.toLowerCase().includes(searchFilter.toLowerCase()) ||
        (r.deviceCity && r.deviceCity.toLowerCase().includes(searchFilter.toLowerCase()));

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
            Statistical Z-score variance, rapid-velocity bursts, smurfing structuring, and off-hours risk scoring.
          </p>
        </div>

        <div className="flex items-center gap-3 w-full sm:w-auto">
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

      {/* Dataset Selection & Upload Controls */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Synthetic Datasets Selector */}
        <HolographicPanel
          title="Pre-Configured Datasets"
          subtitle="Realistic test batches for hackathon evaluation"
          icon={<FileSpreadsheet className="h-5 w-5 text-cyan-400" />}
          glow="cyan"
          className="lg:col-span-2 min-w-0"
        >
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {SYNTHETIC_DATASETS.map((ds, idx) => (
              <button
                key={idx}
                onClick={() => loadDataset(idx)}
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

        {/* Custom CSV Upload Box */}
        <HolographicPanel
          title="Upload Custom CSV"
          subtitle="Supports standard banking transaction schemas"
          icon={<Upload className="h-5 w-5 text-purple-400" />}
          glow="purple"
        >
          <div className="flex flex-col items-center justify-center text-center space-y-3 py-2">
            <Upload className="h-8 w-8 text-cyan-400 animate-bounce" />
            <div>
              <label className="inline-block px-4 py-2 rounded-xl bg-cyan-500/20 border border-cyan-500/40 text-sm font-bold text-cyan-300 cursor-pointer hover:bg-cyan-500/30 transition-colors">
                Choose CSV File
                <input
                  type="file"
                  accept=".csv,text/csv"
                  onChange={handleFileUpload}
                  className="hidden"
                />
              </label>
              <p className="text-xs text-slate-400 mt-2 font-mono">
                Headers: amount, timestamp, type, id, recipient
              </p>
            </div>
            <button
              onClick={() => handleDownloadDataset(selectedDatasetIndex)}
              className="text-xs text-slate-400 hover:text-cyan-300 underline font-mono flex items-center gap-1 cursor-pointer pt-1"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Download sample CSV template</span>
            </button>
          </div>
        </HolographicPanel>
      </div>

      {/* CSV Validation Feedback */}
      {validation && (
        <div
          className={`rounded-2xl border p-4 text-sm flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 ${
            validation.valid
              ? 'border-emerald-500/40 bg-emerald-950/30 text-emerald-300'
              : 'border-rose-500/40 bg-rose-950/30 text-rose-300'
          }`}
        >
          <div className="flex items-center gap-3">
            {validation.valid ? (
              <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-400" />
            ) : (
              <AlertTriangle className="h-5 w-5 shrink-0 text-rose-400" />
            )}
            <div>
              <span className="font-bold">
                {validation.valid ? 'Schema Verification Passed' : 'Schema Error'}:
              </span>{' '}
              {validation.valid
                ? `Successfully parsed ${validation.parsedRowsCount} records from "${summary?.datasetName}".`
                : validation.errors.join(', ')}
            </div>
          </div>

          {validation.warnings.length > 0 && (
            <span className="text-xs text-amber-400 font-mono">
              Note: {validation.warnings[0]}
            </span>
          )}
        </div>
      )}

      {/* KPI Overview with DepthCards */}
      {summary && (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <DepthCard glow="cyan">
              <span className="text-xs sm:text-sm uppercase tracking-wider font-mono text-slate-400 font-bold">
                Audited Volume
              </span>
              <div className="text-xl min-[360px]:text-2xl sm:text-3xl font-black font-mono text-white mt-1 break-words">
                ₹{summary.totalVolume.toLocaleString()}
              </div>
              <div className="text-xs sm:text-sm text-cyan-400 font-medium mt-1">
                {summary.totalTransactions} transactions ingested
              </div>
            </DepthCard>

            <DepthCard glow="rose">
              <span className="text-xs sm:text-sm uppercase tracking-wider font-mono text-slate-400 font-bold">
                Flagged Anomalies
              </span>
              <div className="text-xl min-[360px]:text-2xl sm:text-3xl font-black font-mono text-rose-400 mt-1 break-words">
                {summary.flaggedCount}
              </div>
              <div className="text-xs sm:text-sm text-rose-400 font-medium mt-1">
                {Math.round((summary.flaggedCount / (summary.totalTransactions || 1)) * 100)}% anomaly rate
              </div>
            </DepthCard>

            <DepthCard glow="amber">
              <span className="text-xs sm:text-sm uppercase tracking-wider font-mono text-slate-400 font-bold">
                At-Risk Capital
              </span>
              <div className="text-xl min-[360px]:text-2xl sm:text-3xl font-black font-mono text-amber-400 mt-1 break-words">
                ₹{summary.totalFlaggedAmount.toLocaleString()}
              </div>
              <div className="text-xs sm:text-sm text-amber-400 font-medium mt-1">
                Recommended hold amount
              </div>
            </DepthCard>

            <DepthCard glow="purple">
              <span className="text-xs sm:text-sm uppercase tracking-wider font-mono text-slate-400 font-bold">
                Batch Risk Score
              </span>
              <div className="text-xl min-[360px]:text-2xl sm:text-3xl font-black font-mono text-purple-300 mt-1 break-words">
                {summary.avgRiskScore} / 100
              </div>
              <div className="text-xs sm:text-sm text-purple-300 font-medium mt-1">
                Composite anomaly index
              </div>
            </DepthCard>
          </div>

          {/* Anomaly Pattern Rules & 3D Risk Gauge */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {/* Detected Pattern Rules */}
            <HolographicPanel
              title="Identified Fraud Heuristics & Statistical Triggers"
              subtitle={`${summary.anomaliesDetected.length} Anomaly archetypes matched`}
              glow="cyan"
              className="lg:col-span-2 min-w-0"
            >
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

              <div className="rounded-xl bg-slate-900/90 p-4 text-xs sm:text-sm text-slate-300 flex items-start gap-3 border border-slate-800 mt-4">
                <Info className="h-5 w-5 text-cyan-400 shrink-0 mt-0.5" />
                <span className="leading-relaxed">
                  <strong>Statistical Scoring Rationale:</strong> Risk scores combine standard deviation variance (Z-score &gt; 3.0), velocity bursts (&gt; 3 rapid txns in under 10 mins), and structured smurfing thresholds. Flagged items warrant manual AML review.
                </span>
              </div>
            </HolographicPanel>

            {/* 3D Risk Gauge for Batch Risk */}
            <HolographicPanel
              title="Batch Threat Core"
              subtitle="Aggregated risk severity"
              glow="rose"
              className="flex flex-col justify-between"
            >
              <div className="py-2 flex items-center justify-center">
                <RiskGauge3D
                  score={summary.avgRiskScore}
                  level={summary.riskDistribution.Critical > 0 ? 'Critical' : 'High'}
                  size={210}
                  label="Batch Threat Severity"
                />
              </div>

              <div className="pt-4 border-t border-slate-800">
                <ThreeDButton
                  variant={savedSuccess ? 'success' : 'danger'}
                  size="md"
                  onClick={handleSaveBatchIncident}
                  disabled={savedSuccess || summary.flaggedCount === 0}
                  icon={<BookmarkPlus className="h-4 w-4" />}
                  className="w-full"
                >
                  {savedSuccess ? 'Batch Incident Logged ✓' : 'File Batch Case in Repository'}
                </ThreeDButton>
              </div>
            </HolographicPanel>
          </div>

          {/* Search, Filter & Flagged Transactions Table */}
          <HolographicPanel
            title="Audited Transaction Stream"
            subtitle={`Showing ${filteredRecords.length} records`}
            glow="cyan"
            headerAction={
              <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-2 sm:gap-3 w-full sm:w-auto min-w-0">
                {/* Search */}
                <div className="relative w-full sm:w-48 min-w-0">
                  <Search className="absolute left-3 top-3 sm:top-2.5 h-4 w-4 text-slate-400" />
                  <input
                    type="text"
                    value={searchFilter}
                    onChange={(e) => setSearchFilter(e.target.value)}
                    placeholder="Search ID, account..."
                    className="w-full min-h-[44px] sm:min-h-0 rounded-xl border border-slate-700 bg-slate-900 pl-9 pr-3 py-2 sm:py-1.5 text-base sm:text-sm text-slate-200 placeholder-slate-500 focus:border-cyan-500 focus:outline-none"
                  />
                </div>

                {/* Risk Filter */}
                <select
                  value={riskFilter}
                  onChange={(e) => setRiskFilter(e.target.value)}
                  className="w-full sm:w-auto min-w-0 min-h-[44px] sm:min-h-0 rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 sm:py-1.5 text-base sm:text-sm text-slate-200 focus:border-cyan-500 focus:outline-none"
                >
                  <option value="ALL">All Risk Levels</option>
                  <option value="FLAGGED">Only Flagged</option>
                  <option value="CRITICAL">Critical</option>
                  <option value="HIGH">High</option>
                  <option value="MEDIUM">Medium</option>
                  <option value="LOW">Low</option>
                </select>
              </div>
            }
          >
            {/* Mobile-Friendly Card Stream (< 768px) */}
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
                        ₹{txn.amount.toLocaleString()}
                      </div>
                      <div className="mt-1">
                        <RiskBadge level={txn.riskLevel} score={txn.riskScore} size="sm" />
                      </div>
                    </div>
                  </div>

                  <div className="rounded-lg bg-slate-950/70 border border-slate-800/80 px-2.5 py-2 font-mono text-xs">
                    <span className="text-white break-all">{txn.accountId}</span>{' '}
                    <span className="text-cyan-400">→</span>{' '}
                    <span className="text-slate-300 break-all">{txn.recipientId}</span>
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

            {/* Desktop Table (>= 768px) */}
            <div className="hidden md:block w-full max-w-full overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-800 text-xs sm:text-sm font-bold uppercase tracking-wider text-slate-400">
                    <th className="py-3 px-3">Txn ID</th>
                    <th className="py-3 px-3">Timestamp</th>
                    <th className="py-3 px-3">Origin / Target</th>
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
                    <th className="py-3 px-3">Risk Factors</th>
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
                        <div className="font-mono text-white text-xs">{txn.accountId}</div>
                        <div className="font-mono text-slate-400 text-[11px]">→ {txn.recipientId}</div>
                      </td>
                      <td className="py-3.5 px-3 font-mono font-bold text-white text-sm sm:text-base tabular-nums">
                        ₹{txn.amount.toLocaleString()}
                      </td>
                      <td className="py-3.5 px-3">
                        <div className="flex items-center gap-2">
                          <RiskBadge level={txn.riskLevel} score={txn.riskScore} size="sm" />
                          <span className="font-mono font-bold text-xs">{txn.riskScore}/100</span>
                        </div>
                      </td>
                      <td className="py-3.5 px-3">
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
