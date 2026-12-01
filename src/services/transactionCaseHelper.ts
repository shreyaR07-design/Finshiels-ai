import { jsPDF } from 'jspdf';
import {
  DualCsvCaseDraftSummary,
  DualCsvSuspiciousTransaction,
  IncidentRecord,
  RiskLevel,
  TransactionAnalysisSummary,
  TransactionFraudCaseRecord,
} from '../types';
import {
  parseAndAnalyzeCsv,
  parseDelimitedLine,
  ValidationResult,
} from './fraudEngine';

import { formatDateTimeIST } from '../utils/dateTime';

const MAX_CASE_CSV_BYTES = 2 * 1024 * 1024; // 2 MB

const sampleUtcDay = (daysAgo: number): string =>
  new Date(Date.now() - daysAgo * 86400000).toISOString().slice(0, 10);

const SAMPLE_YESTERDAY_UTC = sampleUtcDay(1);
const SAMPLE_TODAY_UTC = sampleUtcDay(0);

export const SAMPLE_SUSPECTED_TRANSACTIONS_CSV = [
  'transaction_id,timestamp,account_id,recipient_id,upi_id,utr,amount,type,status,device_city',
  `TXN-98101,${SAMPLE_YESTERDAY_UTC}T02:14:22Z,ACC-4410,MULE-VERIFY,refund.desk@ybl,UTR633018472910,49900.00,UPI_COLLECT,FLAGGED,Kolkata`,
  `TXN-98102,${SAMPLE_YESTERDAY_UTC}T02:15:40Z,ACC-4410,MULE-VERIFY,refund.desk@ybl,UTR633018473102,49900.00,UPI_COLLECT,COMPLETED,Unknown (VPN)`,
  `TXN-98103,${SAMPLE_YESTERDAY_UTC}T02:17:05Z,ACC-4410,MULE-CASH,kyc.update@okaxis,UTR633018473589,99500.00,UPI_COLLECT,COMPLETED,Unknown (Proxy)`,
  `TXN-98104,${SAMPLE_YESTERDAY_UTC}T11:20:00Z,ACC-4410,MERCH-GROCERY,groceries@okhdfcbank,UTR633019110221,640.00,P2P_TRANSFER,COMPLETED,Bengaluru`,
].join('\n');

export const SAMPLE_SUPPORTING_DETAILS_CSV = [
  'transaction_id,utr,upi_id,timestamp,bank_channel,device_info,dispute_reason,supporting_evidence',
  `TXN-98101,UTR633018472910,refund.desk@ybl,${SAMPLE_YESTERDAY_UTC}T02:14:22Z,UPI Collect / Axis PSP,Android Device #A1,Unauthorized QR collect fraud,Caller impersonated courier agent and sent collect request claiming Rs 49900 refund verification`,
  `TXN-98102,UTR633018473102,refund.desk@ybl,${SAMPLE_YESTERDAY_UTC}T02:15:40Z,UPI Collect / Axis PSP,Proxy Relay IP 185.x,Rapid duplicate unauthorized debit,Second debit within 78 seconds triggered SMS velocity alert and bank fraud ticket`,
  `TXN-98103,UTR633018473589,kyc.update@okaxis,${SAMPLE_YESTERDAY_UTC}T02:17:05Z,UPI Intent / HDFC PSP,Tor / VPN Exit Node,Phishing KYC link redirect,Link led to lookalike bank KYC portal requesting card details before UPI mandate`,
].join('\n');

export const SYNTHETIC_SUPPORTING_CSVS: { fileName: string; dataCsv: string }[] = [
  {
    fileName: 'supporting_details_mixed_demo.csv',
    dataCsv: [
      'transaction_id,utr,upi_id,timestamp,bank_channel,device_info,dispute_reason,supporting_evidence',
      `TXN-90412,UTR41029938101,mule.collect99@ybl,${SAMPLE_YESTERDAY_UTC}T02:14:22Z,UPI Collect / Axis PSP,Mumbai Cell Tower,Unauthorized nocturnal collect debit,Customer reported courier scam caller prompting verification for Rs 99990`,
      `TXN-90413,UTR41029938144,mule.collect99@ybl,${SAMPLE_YESTERDAY_UTC}T02:16:05Z,UPI Collect / Axis PSP,Mumbai Cell Tower,Rapid duplicate collect debit,Second unauthorized debit within 2 minutes to identical mule VPA`,
      `TXN-90414,UTR41029938189,mule.collect99@ybl,${SAMPLE_YESTERDAY_UTC}T02:18:11Z,UPI Collect / Axis PSP,Mumbai Cell Tower,Structured threshold transfer,Third consecutive Rs 99990 nocturnal transfer flagged by velocity rule`,
      `TXN-90417,UTR41029939902,crypto.escrow44@okaxis,${SAMPLE_YESTERDAY_UTC}T11:45:00Z,IMPS / Crypto Exchange,Unknown (Tor IP),Anomalous crypto off-ramp,Account accessed from Tor exit node prior to Rs 485000 outward settlement`,
      `TXN-90420,UTR41029940210,offshore.desk@icici,${SAMPLE_YESTERDAY_UTC}T15:40:22Z,Online Gateway / ICICI,Nicosia IP Relay,Unverified offshore gateway,Three consecutive Rs 75000 bursts routed through high-risk gateway`,
    ].join('\n'),
  },
  {
    fileName: 'supporting_details_retail_clean.csv',
    dataCsv: [
      'transaction_id,utr,upi_id,timestamp,bank_channel,device_info,dispute_reason,supporting_evidence',
      `TXN-1001,UTR90011223344,grocery.mart@okhdfcbank,${SAMPLE_TODAY_UTC}T09:00:10Z,Card POS / HDFC,Bengaluru Trusted Device,,Routine verified retail merchant settlement`,
      `TXN-1002,UTR90011223399,uber.india@ybl,${SAMPLE_TODAY_UTC}T10:15:30Z,UPI AutoPay / Axis,Mumbai Trusted Device,,Verified transport merchant payment`,
    ].join('\n'),
  },
  {
    fileName: 'supporting_details_account_takeover.csv',
    dataCsv: [
      'transaction_id,utr,upi_id,timestamp,bank_channel,device_info,dispute_reason,supporting_evidence',
      `TXN-8801,UTR77120088101,verify.kyc88@ybl,${SAMPLE_TODAY_UTC}T03:10:00Z,UPI Collect / SBI PSP,Kolkata Mobile,Account takeover initial probe,Victim clicked fake bank KYC SMS link before unauthorized nocturnal debit`,
      `TXN-8802,UTR77120088155,verify.kyc88@ybl,${SAMPLE_TODAY_UTC}T03:11:15Z,UPI Collect / SBI PSP,London (VPN),Impossible geo-velocity hop,Session hopped from Kolkata to London VPN within 75 seconds`,
      `TXN-8803,UTR77120088190,verify.kyc88@ybl,${SAMPLE_TODAY_UTC}T03:12:30Z,UPI Collect / SBI PSP,Moscow (Proxy),Automated smurfing script,Structured Rs 49900 debit repeated via proxy exit node`,
      `TXN-8805,UTR77120088240,mule.cashout@okaxis,${SAMPLE_TODAY_UTC}T03:15:00Z,Crypto Off-Ramp,Seychelles Relay,High-value mule cashout,Remaining account balance swept to offshore crypto mule address`,
    ].join('\n'),
  },
];

export interface SuspectedRowMetadata {
  transactionId: string;
  upiId?: string;
  utrRef?: string;
  rawStatus?: string;
  rawTimestamp?: string;
}

export interface ParsedSuspectedCsvFile {
  ok: boolean;
  fileName: string;
  batchFingerprint: string;
  summary: TransactionAnalysisSummary;
  validation: ValidationResult;
  metadataByIndex: SuspectedRowMetadata[];
  errors: string[];
  warnings: string[];
}

export interface SupportingDetailRow {
  rowNumber: number;
  transactionId?: string;
  utrRef?: string;
  upiId?: string;
  timestamp?: string;
  amount?: number;
  bankChannel?: string;
  deviceInfo?: string;
  disputeReason?: string;
  supportingEvidence?: string;
  hasFraudContext: boolean;
}

export interface ParsedSupportingCsvFile {
  ok: boolean;
  fileName: string;
  contentHash: string;
  detectedColumns: string[];
  records: SupportingDetailRow[];
  errors: string[];
  warnings: string[];
}

function redactCredentialTokens(text: string): string {
  return text
    .replace(
      /\b(otp|one[- ]time[- ]password|upi\s*pin|atm\s*pin|mpin|cvv|password|passcode)\s*[:=\-#]?\s*[A-Za-z0-9*]{3,18}\b/gi,
      '$1: [REDACTED]'
    )
    .trim();
}

function normalizeHeader(raw: string): string {
  return raw
    .replace(/^\uFEFF/, '')
    .trim()
    .toLowerCase()
    .replace(/['"]/g, '')
    .replace(/\([^)]*\)/g, ' ')
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

function detectCsvDelimiter(lines: string[]): ',' | ';' | '\t' {
  const candidates: (',' | ';' | '\t')[] = [',', ';', '\t'];
  let best: ',' | ';' | '\t' = ',';
  let bestScore = -1;
  for (const delim of candidates) {
    let score = 0;
    for (const line of lines.slice(0, 6)) {
      let inQuotes = false;
      for (let i = 0; i < line.length; i += 1) {
        if (line[i] === '"') inQuotes = !inQuotes;
        else if (!inQuotes && line[i] === delim) score += 1;
      }
    }
    if (score > bestScore) {
      bestScore = score;
      best = delim;
    }
  }
  return best;
}

function splitNonEmptyCsvLines(content: string): string[] {
  return content
    .replace(/^\uFEFF/, '')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .split('\n')
    .filter((l) => l.trim().length > 0);
}

function findHeaderColumnIndex(headers: string[], aliases: string[]): number {
  for (const alias of aliases) {
    const exact = headers.indexOf(alias);
    if (exact !== -1) return exact;
  }
  for (const alias of aliases) {
    const partial = headers.findIndex((h) => h.includes(alias));
    if (partial !== -1) return partial;
  }
  return -1;
}

function extractUpiVpa(text: string | undefined): string | undefined {
  if (!text) return undefined;
  const match = text.match(/\b[a-zA-Z0-9._-]{2,64}@[a-zA-Z0-9]{2,24}\b/);
  if (!match) return undefined;
  const candidate = match[0];
  if (/\.[a-z]{2,}$/i.test(candidate.split('@')[1] || '')) {
    return undefined;
  }
  return candidate;
}

function hashTextPair(label: string, content: string): string {
  const normalized = content.replace(/\r\n/g, '\n').trim();
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < normalized.length; i += 1) {
    const code = normalized.charCodeAt(i);
    h1 ^= code;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= code + i;
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  const cleanLabel = label.toLowerCase().replace(/[^a-z0-9_-]+/g, '_').slice(0, 24);
  return `${cleanLabel}-${(h1 >>> 0).toString(16)}-${(h2 >>> 0).toString(16)}`;
}

function precheckCsvFileContent(content: string, fileName: string): string | null {
  if (!content || !content.trim()) {
    return `File "${fileName}" is empty. Please upload a populated UTF-8 CSV file.`;
  }
  if (content.length > MAX_CASE_CSV_BYTES) {
    return `File "${fileName}" exceeds the 2 MB CSV upload limit.`;
  }
  if (content.includes('\u0000')) {
    return `File "${fileName}" contains binary bytes instead of UTF-8 CSV text.`;
  }
  return null;
}

function createEmptySummary(fileName: string): TransactionAnalysisSummary {
  return {
    datasetName: fileName,
    totalTransactions: 0,
    flaggedCount: 0,
    totalFlaggedAmount: 0,
    totalVolume: 0,
    avgRiskScore: 0,
    riskDistribution: { Low: 0, Medium: 0, High: 0, Critical: 0 },
    anomaliesDetected: [],
    records: [],
  };
}

export function validateAndParseSuspectedCsv(
  csvContent: string,
  fileName: string
): ParsedSuspectedCsvFile {
  const batchFingerprint = hashTextPair(fileName, csvContent || '');
  const precheckError = precheckCsvFileContent(csvContent, fileName);
  if (precheckError) {
    return {
      ok: false,
      fileName,
      batchFingerprint,
      summary: createEmptySummary(fileName),
      validation: { valid: false, errors: [precheckError], warnings: [], parsedRowsCount: 0 },
      metadataByIndex: [],
      errors: [precheckError],
      warnings: [],
    };
  }

  const { summary, validation } = parseAndAnalyzeCsv(csvContent, fileName);
  if (!validation.valid || summary.records.length === 0) {
    return {
      ok: false,
      fileName,
      batchFingerprint,
      summary,
      validation,
      metadataByIndex: [],
      errors: validation.errors.length > 0 ? validation.errors : ['No valid transaction rows parsed.'],
      warnings: validation.warnings,
    };
  }

  const lines = splitNonEmptyCsvLines(csvContent);
  const delim = detectCsvDelimiter(lines);
  let headerIdx = 0;
  for (let i = 0; i < Math.min(lines.length - 1, 15); i += 1) {
    const cols = parseDelimitedLine(lines[i], delim).map(normalizeHeader);
    if (cols.length >= 2 && cols.some((c) => c.includes('amount') || c.includes('debit') || c.includes('credit'))) {
      headerIdx = i;
      break;
    }
  }
  const headers = parseDelimitedLine(lines[headerIdx], delim).map(normalizeHeader);
  const idIdx = findHeaderColumnIndex(headers, ['transaction_id', 'txn_id', 'txnid', 'id']);
  const upiIdx = findHeaderColumnIndex(headers, ['upi_id', 'vpa', 'payee_upi', 'recipient_upi', 'upi']);
  const utrIdx = findHeaderColumnIndex(headers, ['utr', 'rrn', 'utr_no', 'payment_ref', 'reference', 'ref_no']);
  const statusIdx = findHeaderColumnIndex(headers, ['status', 'state', 'txn_status']);
  const timeIdx = findHeaderColumnIndex(headers, ['timestamp', 'date_time', 'transaction_date', 'date', 'time']);

  const metadataByIndex: SuspectedRowMetadata[] = [];
  let recordCursor = 0;
  for (let i = headerIdx + 1; i < lines.length && recordCursor < summary.records.length; i += 1) {
    const cols = parseDelimitedLine(lines[i], delim);
    if (cols.length < 2 || cols.every((c) => !c)) continue;
    const matchedRec = summary.records[recordCursor];
    const rowUpi =
      (upiIdx !== -1 ? extractUpiVpa(cols[upiIdx]) || redactCredentialTokens(cols[upiIdx] || '') : undefined) ||
      extractUpiVpa(matchedRec.recipientId);
    const rowUtr = utrIdx !== -1 && cols[utrIdx] ? redactCredentialTokens(cols[utrIdx]) : undefined;
    const rawStatus = statusIdx !== -1 && cols[statusIdx] ? cols[statusIdx].trim().toUpperCase() : undefined;
    const rawTimestamp = timeIdx !== -1 && cols[timeIdx] ? cols[timeIdx].trim() : matchedRec.timestamp;

    metadataByIndex.push({
      transactionId: idIdx !== -1 && cols[idIdx] ? redactCredentialTokens(cols[idIdx]) : matchedRec.id,
      ...(rowUpi ? { upiId: rowUpi } : {}),
      ...(rowUtr ? { utrRef: rowUtr } : {}),
      ...(rawStatus ? { rawStatus } : {}),
      ...(rawTimestamp ? { rawTimestamp } : {}),
    });
    recordCursor += 1;
  }

  return {
    ok: true,
    fileName,
    batchFingerprint,
    summary,
    validation,
    metadataByIndex,
    errors: [],
    warnings: validation.warnings,
  };
}

export function validateAndParseSupportingCsv(
  csvContent: string,
  fileName: string
): ParsedSupportingCsvFile {
  const contentHash = hashTextPair(fileName, csvContent || '');
  const precheckError = precheckCsvFileContent(csvContent, fileName);
  if (precheckError) {
    return {
      ok: false,
      fileName,
      contentHash,
      detectedColumns: [],
      records: [],
      errors: [precheckError],
      warnings: [],
    };
  }

  const lines = splitNonEmptyCsvLines(csvContent);
  if (lines.length < 2) {
    return {
      ok: false,
      fileName,
      contentHash,
      detectedColumns: [],
      records: [],
      errors: [
        'Supporting Transaction Details CSV must contain a header row and at least one supporting detail row.',
      ],
      warnings: [],
    };
  }

  const delim = detectCsvDelimiter(lines);
  const rawHeaders = parseDelimitedLine(lines[0], delim);
  const headers = rawHeaders.map(normalizeHeader);

  if (headers.length < 2 || headers.every((h) => !h)) {
    return {
      ok: false,
      fileName,
      contentHash,
      detectedColumns: rawHeaders,
      records: [],
      errors: ['Could not parse structured CSV headers from Supporting Transaction Details CSV.'],
      warnings: [],
    };
  }

  const txnIdIdx = findHeaderColumnIndex(headers, ['transaction_id', 'txn_id', 'txnid', 'order_id', 'id']);
  const utrIdx = findHeaderColumnIndex(headers, ['utr', 'rrn', 'payment_ref', 'reference', 'ref_no', 'txn_ref']);
  const upiIdx = findHeaderColumnIndex(headers, ['upi_id', 'vpa', 'payee_upi', 'recipient_upi', 'upi', 'payee']);
  const timeIdx = findHeaderColumnIndex(headers, ['timestamp', 'date_time', 'txn_date', 'date', 'time']);
  const amountIdx = findHeaderColumnIndex(headers, ['amount', 'txn_amount', 'loss_amount', 'value']);
  const bankIdx = findHeaderColumnIndex(headers, ['bank_channel', 'bank', 'psp', 'channel', 'payment_mode']);
  const deviceIdx = findHeaderColumnIndex(headers, ['device_info', 'device', 'ip_address', 'ip', 'location', 'city']);
  const reasonIdx = findHeaderColumnIndex(headers, ['dispute_reason', 'fraud_reason', 'reason', 'category', 'alert']);
  const evidenceIdx = findHeaderColumnIndex(headers, [
    'supporting_evidence',
    'evidence',
    'remarks',
    'notes',
    'description',
    'details',
  ]);

  const recognizedCount = [
    txnIdIdx,
    utrIdx,
    upiIdx,
    timeIdx,
    amountIdx,
    bankIdx,
    deviceIdx,
    reasonIdx,
    evidenceIdx,
  ].filter((idx) => idx !== -1).length;

  if (recognizedCount < 2) {
    return {
      ok: false,
      fileName,
      contentHash,
      detectedColumns: rawHeaders,
      records: [],
      errors: [
        'Unsupported Supporting CSV schema. Include columns such as transaction_id, utr, upi_id, timestamp, dispute_reason, or supporting_evidence.',
      ],
      warnings: [],
    };
  }

  const warnings: string[] = [];
  const sensitiveCols = rawHeaders.filter((h) =>
    /\b(otp|pin|password|passcode|cvv|mpin)\b/i.test(h)
  );
  if (sensitiveCols.length > 0) {
    warnings.push(
      `Ignored credential-named column(s): ${sensitiveCols.join(', ')}. Never upload OTPs or UPI PINs.`
    );
  }

  const records: SupportingDetailRow[] = [];
  for (let i = 1; i < lines.length; i += 1) {
    const cols = parseDelimitedLine(lines[i], delim);
    if (cols.length < 2 || cols.every((c) => !c)) continue;

    const getCell = (idx: number) =>
      idx >= 0 && idx < cols.length ? redactCredentialTokens(cols[idx].trim()) : '';

    const transactionId = getCell(txnIdIdx) || undefined;
    const utrRef = getCell(utrIdx) || undefined;
    const rawUpi = getCell(upiIdx);
    const upiId = extractUpiVpa(rawUpi) || (rawUpi || undefined);
    const timestamp = getCell(timeIdx) || undefined;
    const rawAmt = getCell(amountIdx).replace(/[₹$,\s]/g, '');
    const parsedAmt = rawAmt && /^\d+(?:\.\d+)?$/.test(rawAmt) ? Number(rawAmt) : undefined;
    const bankChannel = getCell(bankIdx) || undefined;
    const deviceInfo = getCell(deviceIdx) || undefined;
    const disputeReason = getCell(reasonIdx) || undefined;
    const supportingEvidence = getCell(evidenceIdx) || undefined;

    if (!transactionId && !utrRef && !upiId && !disputeReason && !supportingEvidence) {
      continue;
    }

    const combinedNarrative = `${disputeReason || ''} ${supportingEvidence || ''} ${deviceInfo || ''}`;
    const hasFraudContext =
      Boolean(disputeReason || supportingEvidence) ||
      /\b(fraud|scam|unauthorized|phish|kyc|mule|collect|dispute|chargeback|vpn|tor|proxy|spoof|unknown)\b/i.test(
        combinedNarrative
      );

    records.push({
      rowNumber: i,
      transactionId,
      utrRef,
      upiId,
      timestamp,
      amount: parsedAmt,
      bankChannel,
      deviceInfo,
      disputeReason,
      supportingEvidence,
      hasFraudContext,
    });
  }

  if (records.length === 0) {
    return {
      ok: false,
      fileName,
      contentHash,
      detectedColumns: rawHeaders,
      records: [],
      errors: ['Supporting CSV contains headers, but no valid supporting transaction rows were found.'],
      warnings,
    };
  }

  return {
    ok: true,
    fileName,
    contentHash,
    detectedColumns: rawHeaders,
    records,
    errors: [],
    warnings,
  };
}

function formatDateRangeLabel(isoTimestamps: string[]): string {
  const parsed = isoTimestamps
    .map((ts) => ({ raw: ts, ms: Date.parse(ts) }))
    .filter((item) => Number.isFinite(item.ms))
    .sort((a, b) => a.ms - b.ms);

  if (parsed.length === 0) {
    return isoTimestamps[0] || 'Timestamp not specified';
  }
  const fmt = (ms: number) => formatDateTimeIST(ms, 'en-IN');
  if (parsed.length === 1 || parsed[0].ms === parsed[parsed.length - 1].ms) {
    return fmt(parsed[0].ms);
  }
  return `${fmt(parsed[0].ms)} to ${fmt(parsed[parsed.length - 1].ms)}`;
}

export function buildDualCsvCaseAnalysis(
  suspected: ParsedSuspectedCsvFile,
  supporting: ParsedSupportingCsvFile,
  complainantNote = ''
): DualCsvCaseDraftSummary {
  const cleanNote = redactCredentialTokens(complainantNote).slice(0, 2000);
  const suspiciousTransactions: DualCsvSuspiciousTransaction[] = [];

  const allIndicators = new Set<string>();
  const allEvidence = new Set<string>();
  const paymentRefSet = new Set<string>();
  const timestampSet = new Set<string>();
  const txnIdSet = new Set<string>();

  for (let idx = 0; idx < suspected.summary.records.length; idx += 1) {
    const rec = suspected.summary.records[idx];
    const meta = suspected.metadataByIndex[idx];
    const upiId = meta?.upiId || extractUpiVpa(rec.recipientId);
    const utrRef = meta?.utrRef;
    const rawStatus = meta?.rawStatus || rec.status;
    const timestamp = meta?.rawTimestamp || rec.timestamp;

    const matchedSupportRows = supporting.records.filter((sup) => {
      if (sup.transactionId && sup.transactionId.toLowerCase() === rec.id.toLowerCase()) {
        return true;
      }
      if (utrRef && sup.utrRef && sup.utrRef.toLowerCase() === utrRef.toLowerCase()) {
        return true;
      }
      if (upiId && sup.upiId && sup.upiId.toLowerCase() === upiId.toLowerCase()) {
        if (sup.amount === undefined || Math.abs(sup.amount - rec.amount) < 0.01) {
          return true;
        }
      }
      return false;
    });

    const mergedUpi = upiId || matchedSupportRows.find((m) => m.upiId)?.upiId;
    const mergedUtr = utrRef || matchedSupportRows.find((m) => m.utrRef)?.utrRef;
    const mergedChannel = matchedSupportRows.find((m) => m.bankChannel)?.bankChannel;

    const rowIndicators = [...rec.riskFactors];
    const rowEvidence: string[] = [];

    const explicitlyFlaggedInCsv =
      rawStatus === 'FLAGGED' ||
      rawStatus === 'DISPUTED' ||
      rawStatus === 'SUSPICIOUS' ||
      rawStatus === 'FRAUD';

    if (explicitlyFlaggedInCsv && !rowIndicators.some((f) => f.includes('CSV status'))) {
      rowIndicators.push(`Flagged in uploaded ledger (status: ${rawStatus})`);
    }

    let supportCorroboratesFraud = false;
    for (const sup of matchedSupportRows) {
      if (sup.disputeReason) {
        rowEvidence.push(`Dispute Reason: ${sup.disputeReason}`);
        supportCorroboratesFraud = true;
      }
      if (sup.supportingEvidence) {
        rowEvidence.push(`Evidence: ${sup.supportingEvidence}`);
        supportCorroboratesFraud = true;
      }
      if (sup.bankChannel) {
        rowEvidence.push(`Channel: ${sup.bankChannel}`);
      }
      if (sup.deviceInfo) {
        rowEvidence.push(`Device/Network: ${sup.deviceInfo}`);
        if (/(vpn|tor|proxy|unknown)/i.test(sup.deviceInfo)) {
          rowIndicators.push(`Supporting telemetry flagged anomalous device/network (${sup.deviceInfo})`);
          supportCorroboratesFraud = true;
        }
      }
    }

    const isSuspicious =
      rec.flagged ||
      rec.riskScore >= 40 ||
      explicitlyFlaggedInCsv ||
      (matchedSupportRows.length > 0 && supportCorroboratesFraud);

    if (isSuspicious) {
      let effectiveScore = rec.riskScore;
      let effectiveLevel: RiskLevel = rec.riskLevel;

      if (supportCorroboratesFraud && effectiveScore < 65) {
        effectiveScore = Math.max(effectiveScore, 72);
        effectiveLevel = effectiveScore >= 75 ? 'Critical' : 'High';
      } else if (explicitlyFlaggedInCsv && effectiveScore < 55) {
        effectiveScore = Math.max(effectiveScore, 60);
        effectiveLevel = 'High';
      }

      if (rowIndicators.length === 0 && supportCorroboratesFraud) {
        rowIndicators.push('Corroborated by Supporting Transaction Details dispute/evidence record');
      }

      txnIdSet.add(rec.id);
      timestampSet.add(timestamp);
      if (mergedUpi) paymentRefSet.add(`UPI: ${mergedUpi}`);
      if (mergedUtr) paymentRefSet.add(`UTR/Ref: ${mergedUtr}`);
      if (!mergedUpi && rec.recipientId) paymentRefSet.add(`Payee: ${rec.recipientId}`);

      rowIndicators.forEach((ind) => allIndicators.add(ind));
      rowEvidence.forEach((ev) => allEvidence.add(ev));

      suspiciousTransactions.push({
        transactionId: rec.id,
        timestamp,
        accountId: rec.accountId,
        recipientId: rec.recipientId,
        ...(mergedUpi ? { upiId: mergedUpi } : {}),
        ...(mergedUtr ? { utrRef: mergedUtr } : {}),
        ...(mergedChannel ? { bankChannel: mergedChannel } : {}),
        amount: rec.amount,
        type: rec.type,
        status: rawStatus,
        riskScore: effectiveScore,
        riskLevel: effectiveLevel,
        fraudIndicators: rowIndicators,
        supportingEvidence: rowEvidence,
        matchedSupportingRow: matchedSupportRows.length > 0,
      });
    }
  }

  for (const sup of supporting.records) {
    if (sup.hasFraudContext && sup.supportingEvidence) {
      allEvidence.add(sup.supportingEvidence);
    }
    if (sup.upiId) paymentRefSet.add(`UPI: ${sup.upiId}`);
    if (sup.utrRef) paymentRefSet.add(`UTR/Ref: ${sup.utrRef}`);
  }

  const suspectedFraudAmount =
    Math.round(suspiciousTransactions.reduce((sum, item) => sum + item.amount, 0) * 100) / 100;
  const timestamps = Array.from(timestampSet);
  const dateRangeLabel = formatDateRangeLabel(
    timestamps.length > 0
      ? timestamps
      : suspected.summary.records.map((r) => r.timestamp)
  );
  const transactionIds = Array.from(txnIdSet);
  const paymentReferences = Array.from(paymentRefSet);
  const fraudIndicators = Array.from(allIndicators);
  const supportingEvidence = Array.from(allEvidence);

  const combinedFingerprint = `${suspected.batchFingerprint}::${supporting.contentHash}`;

  const reportLines: string[] = [
    'FINSHIELD AI — STRUCTURED CYBERCRIME COMPLAINT DRAFT',
    '====================================================================',
    `Prepared At               : ${formatDateTimeIST(new Date(), 'en-IN')}`,
    `Suspected Transactions CSV: ${suspected.fileName}`,
    `Supporting Details CSV    : ${supporting.fileName}`,
    '',
    '1. CASE SUMMARY METRICS',
    '--------------------------------------------------------------------',
    `Total Transactions Reviewed : ${suspected.summary.totalTransactions}`,
    `Suspicious Transactions     : ${suspiciousTransactions.length}`,
    `Suspected Fraud Amount      : INR ${suspectedFraudAmount.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`,
    `Date & Time Window          : ${dateRangeLabel}`,
    `Transaction IDs             : ${transactionIds.length > 0 ? transactionIds.join(', ') : 'None flagged'}`,
    `UPI IDs / Payment References: ${paymentReferences.length > 0 ? paymentReferences.join(' | ') : 'Not available in uploaded CSVs'}`,
    '',
    '2. IDENTIFIED FRAUD INDICATORS',
    '--------------------------------------------------------------------',
    ...(fraudIndicators.length > 0
      ? fraudIndicators.map((ind, i) => `  ${i + 1}. ${ind}`)
      : ['  - No automated fraud indicators triggered.']),
    '',
    '3. CORROBORATING SUPPORTING EVIDENCE',
    '--------------------------------------------------------------------',
    ...(supportingEvidence.length > 0
      ? supportingEvidence.map((ev, i) => `  ${i + 1}. ${ev}`)
      : ['  - No matching supporting evidence remarks supplied.']),
    '',
    '4. ITEMIZED SUSPICIOUS TRANSACTIONS',
    '--------------------------------------------------------------------',
    ...(suspiciousTransactions.length > 0
      ? suspiciousTransactions.map(
          (t, i) =>
            `  [${i + 1}] ${t.transactionId} | ${t.timestamp} | INR ${t.amount.toLocaleString('en-IN')} | Risk: ${t.riskLevel} (${t.riskScore}/100)\n` +
            `      Payee/UPI: ${t.upiId || t.recipientId}${t.utrRef ? ` | UTR/Ref: ${t.utrRef}` : ''}\n` +
            `      Indicators: ${t.fraudIndicators.join('; ') || 'Manual dispute'}\n` +
            (t.supportingEvidence.length > 0
              ? `      Evidence: ${t.supportingEvidence.join('; ')}`
              : '')
        )
      : ['  No suspicious transactions detected in uploaded batch.']),
  ];

  if (cleanNote) {
    reportLines.push(
      '',
      '5. COMPLAINANT STATEMENT / ADDITIONAL CONTEXT',
      '--------------------------------------------------------------------',
      cleanNote
    );
  }

  return {
    batchFingerprint: combinedFingerprint,
    suspectedFileName: suspected.fileName,
    supportingFileName: supporting.fileName,
    totalTransactionsReviewed: suspected.summary.totalTransactions,
    suspiciousCount: suspiciousTransactions.length,
    suspectedFraudAmount,
    dateRangeLabel,
    transactionIds,
    timestamps,
    paymentReferences,
    fraudIndicators,
    supportingEvidence,
    suspiciousTransactions,
    complainantNote: cleanNote,
    reportText: reportLines.join('\n'),
  };
}

export function exportCaseReportPdf(
  dossier: DualCsvCaseDraftSummary | TransactionFraudCaseRecord,
  caseRefOverride?: string
): void {
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'pt',
    format: 'a4',
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const marginX = 42;
  const maxWidth = pageWidth - marginX * 2;
  let y = 46;

  const ensureSpace = (needed = 24) => {
    if (y + needed > pageHeight - 48) {
      doc.addPage();
      y = 48;
    }
  };

  const addSectionTitle = (title: string) => {
    ensureSpace(30);
    y += 8;
    doc.setFillColor(15, 23, 42);
    doc.rect(marginX, y - 13, maxWidth, 20, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.setTextColor(34, 211, 238);
    doc.text(title.toUpperCase(), marginX + 8, y);
    doc.setTextColor(15, 23, 42);
    y += 18;
  };

  const addWrappedLines = (
    text: string,
    opts?: { bold?: boolean; fontSize?: number; color?: [number, number, number]; indent?: number }
  ) => {
    const fontSize = opts?.fontSize ?? 9.5;
    const indent = opts?.indent ?? 0;
    doc.setFont('helvetica', opts?.bold ? 'bold' : 'normal');
    doc.setFontSize(fontSize);
    const rgb = opts?.color ?? [30, 41, 59];
    doc.setTextColor(rgb[0], rgb[1], rgb[2]);

    const lines = doc.splitTextToSize(text, maxWidth - indent);
    for (const line of lines) {
      ensureSpace(fontSize + 6);
      doc.text(String(line), marginX + indent, y);
      y += fontSize + 4.5;
    }
  };

  const resolvedCaseRef =
    caseRefOverride || ('caseRef' in dossier && dossier.caseRef ? dossier.caseRef : '');
  const portalConfirmed =
    'portalSubmissionStatus' in dossier &&
    dossier.portalSubmissionStatus === 'Complaint Successfully Submitted' &&
    Boolean(dossier.portalReferenceNumber);
  const statusBanner = portalConfirmed
    ? `Submitted Ref: ${dossier.portalReferenceNumber}`
    : 'Status: Ready for Official Portal Submission (Draft)';

  doc.setFillColor(6, 10, 20);
  doc.rect(0, 0, pageWidth, 84, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.setTextColor(255, 255, 255);
  doc.text('FINSHIELD AI — CYBERCRIME COMPLAINT DOSSIER', marginX, 34);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(148, 163, 184);
  const caseRefLabel = resolvedCaseRef ? `Case ID: ${resolvedCaseRef}` : 'Complaint Draft';
  doc.text(
    `${caseRefLabel}  |  Generated: ${formatDateTimeIST(new Date(), 'en-IN')}  |  ${statusBanner}`,
    marginX,
    54
  );
  doc.setTextColor(251, 191, 36);
  doc.text(
    portalConfirmed
      ? `Confirmed Portal Reference: ${dossier.portalReferenceNumber}`
      : 'Complete final complaint submission on https://cybercrime.gov.in/ (or call 1930 in India).',
    marginX,
    70
  );

  y = 106;

  addSectionTitle('1. Uploaded Evidence Files');
  addWrappedLines(`Suspected / Fraudulent Transactions CSV: ${dossier.suspectedFileName}`, { bold: true });
  if (dossier.supportingFileName) {
    addWrappedLines(`Supporting Transaction Details CSV: ${dossier.supportingFileName}`, { bold: true });
  }

  addSectionTitle('2. Executive Case Summary');
  addWrappedLines(`Total Transactions Reviewed: ${dossier.totalTransactionsReviewed}`, { bold: true });
  addWrappedLines(`Suspicious Transactions Identified: ${dossier.suspiciousCount}`, {
    bold: true,
    color: [185, 28, 28],
  });
  addWrappedLines(
    `Suspected Fraud Amount: INR ${dossier.suspectedFraudAmount.toLocaleString('en-IN', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })}`,
    { bold: true, color: [185, 28, 28] }
  );
  addWrappedLines(`Incident Date & Time Window: ${dossier.dateRangeLabel}`);
  addWrappedLines(
    `Suspicious Transaction IDs: ${
      dossier.transactionIds.length > 0 ? dossier.transactionIds.join(', ') : 'None'
    }`
  );
  addWrappedLines(
    `UPI IDs / Payment References: ${
      dossier.paymentReferences.length > 0
        ? dossier.paymentReferences.join(' | ')
        : 'None supplied'
    }`
  );

  addSectionTitle('3. Fraud Indicators & Supporting Evidence');
  if (dossier.fraudIndicators.length > 0) {
    addWrappedLines('Detected Fraud Indicators:', { bold: true });
    dossier.fraudIndicators.forEach((ind, idx) => {
      addWrappedLines(`${idx + 1}. ${ind}`, { indent: 10 });
    });
  } else {
    addWrappedLines('No automated heuristic triggers flagged.');
  }

  y += 4;
  if (dossier.supportingEvidence.length > 0) {
    addWrappedLines('Supporting Evidence & Dispute Telemetry:', { bold: true });
    dossier.supportingEvidence.forEach((ev, idx) => {
      addWrappedLines(`${idx + 1}. ${ev}`, { indent: 10 });
    });
  }

  addSectionTitle('4. Itemized Suspicious Transactions');
  if (dossier.suspiciousTransactions.length === 0) {
    addWrappedLines('No suspicious transactions flagged in the uploaded batch.');
  } else {
    dossier.suspiciousTransactions.forEach((txn, idx) => {
      ensureSpace(64);
      addWrappedLines(
        `#${idx + 1} ${txn.transactionId}  |  ${txn.timestamp}  |  INR ${txn.amount.toLocaleString('en-IN')}  |  ${txn.riskLevel} (${txn.riskScore}/100)`,
        { bold: true, color: [15, 23, 42] }
      );
      addWrappedLines(
        `Account: ${txn.accountId} -> Payee/UPI: ${txn.upiId || txn.recipientId}${
          txn.utrRef ? ` | UTR/Ref: ${txn.utrRef}` : ''
        }`,
        { indent: 10, fontSize: 9 }
      );
      if (txn.fraudIndicators.length > 0) {
        addWrappedLines(`Indicators: ${txn.fraudIndicators.join('; ')}`, {
          indent: 10,
          fontSize: 8.8,
          color: [153, 27, 27],
        });
      }
      if (txn.supportingEvidence.length > 0) {
        addWrappedLines(`Evidence: ${txn.supportingEvidence.join('; ')}`, {
          indent: 10,
          fontSize: 8.8,
        });
      }
      y += 4;
    });
  }

  if (dossier.complainantNote) {
    addSectionTitle('5. Complainant Statement');
    addWrappedLines(dossier.complainantNote);
  }

  addSectionTitle('6. Portal Submission Status');
  addWrappedLines(
    portalConfirmed
      ? `Complaint Successfully Submitted via authorised portal API. Official Reference Number: ${dossier.portalReferenceNumber}.`
      : 'Ready-to-Submit Draft: No authorised automated portal API is configured. Please review these details and complete final submission on https://cybercrime.gov.in/ (or call 1930 in India).',
    { fontSize: 9, color: [71, 85, 105] }
  );

  const fileSlug = resolvedCaseRef || `DRAFT-${Date.now()}`;
  doc.save(`finshield-cybercrime-case-${fileSlug}.pdf`);
}

export function exportIncidentRecordPdf(incident: IncidentRecord): void {
  if (incident.caseReport) {
    exportCaseReportPdf(incident.caseReport, incident.caseNumber);
    return;
  }

  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'pt',
    format: 'a4',
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const marginX = 42;
  const maxWidth = pageWidth - marginX * 2;
  let y = 46;

  const ensureSpace = (needed = 24) => {
    if (y + needed > pageHeight - 48) {
      doc.addPage();
      y = 48;
    }
  };

  const addSectionTitle = (title: string) => {
    ensureSpace(30);
    y += 8;
    doc.setFillColor(15, 23, 42);
    doc.rect(marginX, y - 13, maxWidth, 20, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.setTextColor(34, 211, 238);
    doc.text(title.toUpperCase(), marginX + 8, y);
    doc.setTextColor(15, 23, 42);
    y += 18;
  };

  const addWrappedLines = (
    text: string,
    opts?: { bold?: boolean; fontSize?: number; color?: [number, number, number]; indent?: number }
  ) => {
    const fontSize = opts?.fontSize ?? 9.5;
    const indent = opts?.indent ?? 0;
    doc.setFont('helvetica', opts?.bold ? 'bold' : 'normal');
    doc.setFontSize(fontSize);
    const rgb = opts?.color ?? [30, 41, 59];
    doc.setTextColor(rgb[0], rgb[1], rgb[2]);

    const lines = doc.splitTextToSize(text, maxWidth - indent);
    for (const line of lines) {
      ensureSpace(fontSize + 6);
      doc.text(String(line), marginX + indent, y);
      y += fontSize + 4.5;
    }
  };

  doc.setFillColor(6, 10, 20);
  doc.rect(0, 0, pageWidth, 84, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.setTextColor(255, 255, 255);
  doc.text('FINSHIELD AI — INCIDENT & FRAUD CASE DOSSIER', marginX, 34);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(148, 163, 184);
  doc.text(
    `Case ID: ${incident.caseNumber}  |  Logged: ${formatDateTimeIST(incident.createdAt, 'en-IN')}  |  Status: ${incident.status}`,
    marginX,
    54
  );
  doc.setTextColor(251, 191, 36);
  doc.text(
    'Review this dossier and complete any official reporting at https://cybercrime.gov.in/ (or dial 1930).',
    marginX,
    70
  );

  y = 106;

  addSectionTitle('1. Case Overview');
  addWrappedLines(`Title: ${incident.title}`, { bold: true });
  addWrappedLines(`Source Module: ${incident.source}`);
  addWrappedLines(`Risk Assessment: ${incident.riskLevel} (${incident.riskScore}/100)`, {
    bold: true,
    color: incident.riskLevel === 'Critical' || incident.riskLevel === 'High' ? [185, 28, 28] : [30, 41, 59],
  });
  if (typeof incident.suspectedAmount === 'number') {
    addWrappedLines(
      `Suspected Fraud Amount: INR ${incident.suspectedAmount.toLocaleString('en-IN', {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      })}`,
      { bold: true, color: [185, 28, 28] }
    );
  }

  addSectionTitle('2. Incident Summary & Evidence');
  addWrappedLines(incident.summary);
  y += 4;
  addWrappedLines('Raw Evidence Snippet:', { bold: true });
  addWrappedLines(incident.rawDataSnippet, { indent: 8, fontSize: 9 });

  addSectionTitle('3. Detected Fraud Indicators');
  if (incident.detectedIndicators.length > 0) {
    incident.detectedIndicators.forEach((ind, idx) => {
      addWrappedLines(`${idx + 1}. ${ind}`, { indent: 8 });
    });
  } else {
    addWrappedLines('No automated indicators recorded.');
  }

  addSectionTitle('4. Recommended Actions & Official Reporting');
  incident.recommendedActions.forEach((act, idx) => {
    addWrappedLines(`${idx + 1}. ${act}`, { indent: 8 });
  });
  y += 6;
  addWrappedLines(
    'Official Cybercrime Reporting Portal: https://cybercrime.gov.in/ | India Helpline: 1930.',
    { fontSize: 9, color: [71, 85, 105] }
  );

  doc.save(`finshield-cybercrime-case-${incident.caseNumber}.pdf`);
}
