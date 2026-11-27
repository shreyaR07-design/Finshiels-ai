import { TransactionRecord, TransactionAnalysisSummary, RiskLevel } from '../types';
import { getStoredRuleSensitivity } from './storage';

export const SYNTHETIC_DATASETS: { name: string; description: string; dataCsv: string }[] = [
  {
    name: 'Mixed Digital Payment Traffic (Hackathon Demo)',
    description: 'Realistic multi-channel payment records containing high-frequency burst fraud, velocity anomalies, and structuring.',
    dataCsv: `transaction_id,timestamp,account_id,recipient_id,amount,type,status,device_city
TXN-90412,2026-10-15T02:14:22Z,ACC-8839,MULE-9912,99990.00,UPI_COLLECT,COMPLETED,Mumbai
TXN-90413,2026-10-15T02:16:05Z,ACC-8839,MULE-9912,99990.00,UPI_COLLECT,COMPLETED,Mumbai
TXN-90414,2026-10-15T02:18:11Z,ACC-8839,MULE-9912,99990.00,UPI_COLLECT,COMPLETED,Mumbai
TXN-90415,2026-10-15T08:30:10Z,ACC-1022,MERCH-AMZN,1450.50,CARD_PURCHASE,COMPLETED,Bengaluru
TXN-90416,2026-10-15T09:12:44Z,ACC-4491,ACC-8812,500.00,P2P_TRANSFER,COMPLETED,Delhi
TXN-90417,2026-10-15T11:45:00Z,ACC-7734,MULE-4411,485000.00,CRYPTO_EXCHANGE,PENDING,Unknown (Tor IP)
TXN-90418,2026-10-15T12:02:19Z,ACC-9901,MERCH-SWIGGY,340.00,UPI_COLLECT,COMPLETED,Pune
TXN-90419,2026-10-15T13:20:00Z,ACC-3310,ACC-5521,2500.00,P2P_TRANSFER,COMPLETED,Hyderabad
TXN-90420,2026-10-15T15:40:22Z,ACC-1102,CASINO-OFFSHORE,75000.00,ONLINE_GATEWAY,COMPLETED,Nicosia
TXN-90421,2026-10-15T15:41:02Z,ACC-1102,CASINO-OFFSHORE,75000.00,ONLINE_GATEWAY,COMPLETED,Nicosia
TXN-90422,2026-10-15T15:41:45Z,ACC-1102,CASINO-OFFSHORE,75000.00,ONLINE_GATEWAY,COMPLETED,Nicosia
TXN-90423,2026-10-15T18:10:11Z,ACC-6621,ACC-2290,120.00,UPI_COLLECT,COMPLETED,Chennai
TXN-90424,2026-10-15T19:33:50Z,ACC-5541,MERCH-DMART,4320.00,CARD_PURCHASE,COMPLETED,Kolkata
TXN-90425,2026-10-15T23:55:01Z,ACC-7719,ACC-9941,195000.00,P2P_TRANSFER,COMPLETED,Ahmedabad`,
  },
  {
    name: 'Clean Retail E-Commerce Batch',
    description: 'Standard consumer grocery, ride-share, and merchant settlements with nominal variance and zero fraudulent spikes.',
    dataCsv: `transaction_id,timestamp,account_id,recipient_id,amount,type,status,device_city
TXN-1001,2026-10-16T09:00:10Z,ACC-01,MERCH-GROCERY,450.00,CARD_PURCHASE,COMPLETED,Bengaluru
TXN-1002,2026-10-16T10:15:30Z,ACC-02,MERCH-UBER,280.00,UPI_COLLECT,COMPLETED,Mumbai
TXN-1003,2026-10-16T11:30:15Z,ACC-03,MERCH-COFFEE,180.00,UPI_COLLECT,COMPLETED,Delhi
TXN-1004,2026-10-16T13:45:00Z,ACC-04,MERCH-FLIPKART,2499.00,CARD_PURCHASE,COMPLETED,Hyderabad
TXN-1005,2026-10-16T15:10:20Z,ACC-05,ACC-06,1200.00,P2P_TRANSFER,COMPLETED,Chennai`,
  },
  {
    name: 'Rapid Account Takeover & Structuring Stream',
    description: 'High-velocity smurfing transactions just below banking thresholds, paired with impossible geo-velocity travel.',
    dataCsv: `transaction_id,timestamp,account_id,recipient_id,amount,type,status,device_city
TXN-8801,2026-10-16T03:10:00Z,ACC-TARGET,MULE-X,49900.00,UPI_COLLECT,COMPLETED,Kolkata
TXN-8802,2026-10-16T03:11:15Z,ACC-TARGET,MULE-X,49900.00,UPI_COLLECT,COMPLETED,London (VPN)
TXN-8803,2026-10-16T03:12:30Z,ACC-TARGET,MULE-X,49900.00,UPI_COLLECT,COMPLETED,Moscow (Proxy)
TXN-8804,2026-10-16T03:13:45Z,ACC-TARGET,MULE-X,49900.00,UPI_COLLECT,COMPLETED,Unknown
TXN-8805,2026-10-16T03:15:00Z,ACC-TARGET,MULE-Y,98000.00,CRYPTO_EXCHANGE,PENDING,Seychelles`,
  },
];

export interface ValidationResult {
  valid: boolean;
  errors: string[];
  warnings: string[];
  parsedRowsCount: number;
}

const AMOUNT_HEADER_PATTERNS = [
  'amount',
  'transaction_amount',
  'txn_amount',
  'tx_amount',
  'payment_amount',
  'transfer_amount',
  'order_amount',
  'net_amount',
  'gross_amount',
  'amt',
  'value',
  'price',
  'total',
  'inr',
  'sum',
];

const DEBIT_HEADER_PATTERNS = ['debit', 'withdrawal', 'dr_amount', 'paid_out', 'outflow'];
const CREDIT_HEADER_PATTERNS = ['credit', 'deposit', 'cr_amount', 'paid_in', 'inflow'];

function normalizeHeaderName(raw: string): string {
  return raw
    .replace(/^\uFEFF/, '')
    .trim()
    .toLowerCase()
    .replace(/['"]/g, '')
    .replace(/\([^)]*\)/g, ' ')
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

function detectDelimiter(sampleLines: string[]): ',' | ';' | '\t' {
  const candidates: (',' | ';' | '\t')[] = [',', ';', '\t'];
  let best: ',' | ';' | '\t' = ',';
  let bestScore = -1;

  for (const delim of candidates) {
    let score = 0;
    for (const line of sampleLines.slice(0, 6)) {
      let inQuotes = false;
      let count = 0;
      for (let i = 0; i < line.length; i++) {
        const ch = line[i];
        if (ch === '"') inQuotes = !inQuotes;
        else if (!inQuotes && ch === delim) count++;
      }
      score += count;
    }
    if (score > bestScore) {
      bestScore = score;
      best = delim;
    }
  }
  return best;
}

export function parseDelimitedLine(line: string, delimiter: string = ','): string[] {
  const result: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === delimiter && !inQuotes) {
      result.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result.map((c) => c.replace(/^["']|["']$/g, '').trim());
}

function headerMatchesAny(normalizedHeader: string, patterns: string[]): boolean {
  if (!normalizedHeader) return false;
  return patterns.some((p) => {
    if (normalizedHeader === p) return true;
    const tokens = normalizedHeader.split('_');
    if (tokens.includes(p)) return true;
    return p.length >= 4 && normalizedHeader.includes(p);
  });
}

function parseNumericAmount(rawValue: string | undefined): number | null {
  if (!rawValue) return null;
  let cleaned = rawValue.trim();
  if (!cleaned || cleaned === '-' || cleaned === '--' || /^n\/?a$/i.test(cleaned)) {
    return null;
  }

  let isNegative = false;
  if (/^\(.*\)$/.test(cleaned)) {
    isNegative = true;
    cleaned = cleaned.slice(1, -1).trim();
  }

  // Strip currency codes/symbols and thousand separators
  cleaned = cleaned
    .replace(/^(?:inr|usd|eur|gbp|rs\.?|₹|\$|€|£)\s*/i, '')
    .replace(/\s*(?:inr|usd|eur|gbp|cr|dr)$/i, '')
    .replace(/[₹$€£,\s]/g, '');

  if (!/^-?\d+(?:\.\d+)?$/.test(cleaned)) {
    return null;
  }

  const parsed = Number(cleaned);
  if (!Number.isFinite(parsed)) return null;
  return isNegative ? -Math.abs(parsed) : parsed;
}

function splitLogicalCsvLines(csvContent: string): string[] {
  const normalized = csvContent.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const rawLines = normalized.split('\n');
  return rawLines.filter((l) => l.trim().length > 0);
}

export function validateCsvHeaders(headerLine: string, delimiter: string = ','): ValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];
  const rawHeaders = parseDelimitedLine(headerLine, delimiter);
  const headers = rawHeaders.map(normalizeHeaderName);

  const hasAmountCol = headers.some((h) => headerMatchesAny(h, AMOUNT_HEADER_PATTERNS));
  const hasDebitOrCreditCol =
    headers.some((h) => headerMatchesAny(h, DEBIT_HEADER_PATTERNS)) ||
    headers.some((h) => headerMatchesAny(h, CREDIT_HEADER_PATTERNS));

  if (!hasAmountCol && !hasDebitOrCreditCol) {
    errors.push(
      'Missing mandatory transaction amount column. Supported column names include "amount", "transaction_amount", "Amount", "amt", "value", "total", or "debit"/"credit".'
    );
  }

  const hasId = headers.some((h) => headerMatchesAny(h, ['transaction_id', 'txnid', 'txn_id', 'ref', 'utr', 'id']));
  const hasTime = headers.some((h) => headerMatchesAny(h, ['timestamp', 'date', 'time', 'created', 'posted']));
  const hasType = headers.some((h) => headerMatchesAny(h, ['type', 'channel', 'mode', 'category', 'method']));

  if (!hasId) warnings.push('Transaction ID column not found; assigning sequential IDs.');
  if (!hasTime) warnings.push('Timestamp/Date column not found; using batch sequence timestamps.');
  if (!hasType) warnings.push('Transaction type/channel column not found; defaulting channel classification.');

  return {
    valid: errors.length === 0,
    errors,
    warnings,
    parsedRowsCount: 0,
  };
}

function mapTransactionType(rawType: string): TransactionRecord['type'] {
  const upper = rawType.toUpperCase();
  if (upper.includes('UPI') || upper.includes('COLLECT')) return 'UPI_COLLECT';
  if (upper.includes('CARD') || upper.includes('POS') || upper.includes('CREDIT') || upper.includes('DEBIT')) {
    return 'CARD_PURCHASE';
  }
  if (upper.includes('CRYPTO') || upper.includes('EXCHANGE') || upper.includes('BTC')) return 'CRYPTO_EXCHANGE';
  if (upper.includes('ATM') || upper.includes('CASH')) return 'ATM_WITHDRAWAL';
  if (upper.includes('ONLINE') || upper.includes('GATEWAY') || upper.includes('NETBANK')) return 'ONLINE_GATEWAY';
  return 'P2P_TRANSFER';
}

export function parseAndAnalyzeCsv(csvContent: string, datasetName = 'User Uploaded CSV'): {
  summary: TransactionAnalysisSummary;
  validation: ValidationResult;
} {
  const lines = splitLogicalCsvLines(csvContent);
  if (lines.length < 2) {
    return {
      validation: {
        valid: false,
        errors: ['CSV file is empty or contains only a header line without transaction rows.'],
        warnings: [],
        parsedRowsCount: 0,
      },
      summary: createEmptySummary(datasetName),
    };
  }

  const delimiter = detectDelimiter(lines);

  // Locate header line within top 15 lines (skips bank metadata/title preamble rows)
  let headerIdx = 0;
  let foundHeader = false;
  for (let idx = 0; idx < Math.min(lines.length - 1, 15); idx++) {
    const candidateCols = parseDelimitedLine(lines[idx], delimiter).map(normalizeHeaderName);
    if (candidateCols.length < 2) continue;
    const hasAmt = candidateCols.some((h) => headerMatchesAny(h, AMOUNT_HEADER_PATTERNS));
    const hasDrCr =
      candidateCols.some((h) => headerMatchesAny(h, DEBIT_HEADER_PATTERNS)) ||
      candidateCols.some((h) => headerMatchesAny(h, CREDIT_HEADER_PATTERNS));
    if (hasAmt || hasDrCr) {
      headerIdx = idx;
      foundHeader = true;
      break;
    }
  }

  const headerLine = lines[headerIdx];
  const validation = validateCsvHeaders(headerLine, delimiter);
  if (!validation.valid || !foundHeader) {
    return { validation, summary: createEmptySummary(datasetName) };
  }

  const headers = parseDelimitedLine(headerLine, delimiter).map(normalizeHeaderName);
  const getColIndex = (names: string[]) => headers.findIndex((h) => headerMatchesAny(h, names));

  const idIdx = getColIndex(['transaction_id', 'txnid', 'txn_id', 'ref_no', 'reference', 'utr', 'id']);
  const timeIdx = getColIndex(['timestamp', 'txn_date', 'transaction_date', 'date', 'datetime', 'time', 'created']);
  const accIdx = getColIndex(['account_id', 'account_no', 'account', 'sender_id', 'sender', 'from_account', 'from']);
  const recIdx = getColIndex(['recipient_id', 'recipient', 'receiver', 'beneficiary', 'merchant', 'payee', 'to_account', 'to', 'description', 'narration']);
  const amtIdx = getColIndex(AMOUNT_HEADER_PATTERNS);
  const debitIdx = getColIndex(DEBIT_HEADER_PATTERNS);
  const creditIdx = getColIndex(CREDIT_HEADER_PATTERNS);
  const typeIdx = getColIndex(['type', 'channel', 'mode', 'category', 'method']);
  const statusIdx = getColIndex(['status', 'state', 'txn_status']);
  const cityIdx = getColIndex(['device_city', 'city', 'location', 'region', 'ip']);

  const records: TransactionRecord[] = [];
  const amounts: number[] = [];
  let skippedMalformedRows = 0;

  for (let i = headerIdx + 1; i < lines.length; i++) {
    const rawLine = lines[i];
    const cols = parseDelimitedLine(rawLine, delimiter);
    if (cols.length < 2 || cols.every((c) => !c)) continue;

    let amount: number | null = null;
    if (amtIdx !== -1) {
      amount = parseNumericAmount(cols[amtIdx]);
    }
    if (amount === null && (debitIdx !== -1 || creditIdx !== -1)) {
      const debitVal = debitIdx !== -1 ? parseNumericAmount(cols[debitIdx]) : null;
      const creditVal = creditIdx !== -1 ? parseNumericAmount(cols[creditIdx]) : null;
      if (debitVal !== null && debitVal !== 0) amount = Math.abs(debitVal);
      else if (creditVal !== null && creditVal !== 0) amount = Math.abs(creditVal);
    }

    if (amount === null || !Number.isFinite(amount)) {
      skippedMalformedRows++;
      continue;
    }

    const normalizedAmount = Math.abs(amount);
    amounts.push(normalizedAmount);

    const rawType = typeIdx !== -1 && cols[typeIdx] ? cols[typeIdx] : 'P2P_TRANSFER';
    const type = mapTransactionType(rawType);

    const rawStatus = statusIdx !== -1 && cols[statusIdx] ? cols[statusIdx].toUpperCase() : 'COMPLETED';
    const status = (['COMPLETED', 'FLAGGED', 'BLOCKED', 'PENDING'].includes(rawStatus)
      ? rawStatus
      : rawStatus.includes('FAIL') || rawStatus.includes('DECLIN')
        ? 'BLOCKED'
        : rawStatus.includes('PEND')
          ? 'PENDING'
          : 'COMPLETED') as TransactionRecord['status'];

    const rawTimestamp = timeIdx !== -1 && cols[timeIdx] ? cols[timeIdx] : '';
    const parsedTimeMs = rawTimestamp ? Date.parse(rawTimestamp) : NaN;
    const isoTimestamp = Number.isFinite(parsedTimeMs)
      ? new Date(parsedTimeMs).toISOString()
      : new Date(Date.now() - (lines.length - i) * 60000).toISOString();

    records.push({
      id: idIdx !== -1 && cols[idIdx] ? cols[idIdx] : `TXN-${10000 + records.length + 1}`,
      timestamp: isoTimestamp,
      accountId: accIdx !== -1 && cols[accIdx] ? cols[accIdx] : `ACC-${(records.length % 5) + 1}`,
      recipientId: recIdx !== -1 && cols[recIdx] ? cols[recIdx] : `REC-${(records.length % 3) + 1}`,
      amount: normalizedAmount,
      currency: 'INR',
      type,
      status,
      riskScore: 0,
      riskLevel: 'Low',
      riskFactors: [],
      flagged: false,
      deviceCity: cityIdx !== -1 && cols[cityIdx] ? cols[cityIdx] : undefined,
    });
  }

  if (records.length === 0) {
    return {
      validation: {
        valid: false,
        errors: [
          'Detected headers, but 0 rows contained a valid numeric transaction amount. Check that your amount column contains numbers.',
        ],
        warnings: validation.warnings,
        parsedRowsCount: 0,
      },
      summary: createEmptySummary(datasetName),
    };
  }

  if (skippedMalformedRows > 0) {
    validation.warnings.push(`Skipped ${skippedMalformedRows} non-numeric or summary footer row(s).`);
  }

  // Sensitivity calibration from Admin Intelligence Center
  const sensitivity = typeof localStorage !== 'undefined' ? getStoredRuleSensitivity() : 'Standard';
  const zThreshold = sensitivity === 'Strict' ? 2.0 : sensitivity === 'Relaxed' ? 3.0 : 2.5;
  const minOutlierAmount = sensitivity === 'Strict' ? 25000 : sensitivity === 'Relaxed' ? 75000 : 50000;
  const scoreMultiplier = sensitivity === 'Strict' ? 1.15 : sensitivity === 'Relaxed' ? 0.85 : 1.0;

  // Statistical calculations (Mean & Standard Deviation for Z-score)
  const mean = amounts.reduce((a, b) => a + b, 0) / amounts.length;
  const variance =
    amounts.length > 1
      ? amounts.reduce((acc, val) => acc + Math.pow(val - mean, 2), 0) / (amounts.length - 1)
      : 1;
  const stdDev = Math.sqrt(variance) || 1;

  // Track previous transaction timestamp per account/recipient in chronological order
  const chronIndices = records
    .map((r, idx) => ({ idx, ms: Date.parse(r.timestamp) || 0 }))
    .sort((a, b) => a.ms - b.ms);
  const lastEntityTimeByIndex = new Map<number, number>();
  const lastAccountMs = new Map<string, number>();

  for (const item of chronIndices) {
    const rec = records[item.idx];
    const prevMs = lastAccountMs.get(rec.accountId);
    if (prevMs !== undefined) {
      lastEntityTimeByIndex.set(item.idx, Math.abs(item.ms - prevMs));
    }
    lastAccountMs.set(rec.accountId, item.ms);
  }

  // Anomaly Rules Evaluation
  let rapidSequenceCount = 0;
  let highValueCount = 0;
  let offHoursCount = 0;
  let structuringCount = 0;
  let highRiskCategoryCount = 0;

  for (let i = 0; i < records.length; i++) {
    const r = records[i];
    let score = 5;
    const factors: string[] = [];

    // Rule 1: Statistical Z-Score Outlier
    const zScore = (r.amount - mean) / stdDev;
    if (zScore > zThreshold && r.amount >= minOutlierAmount) {
      score += Math.round(35 * scoreMultiplier);
      factors.push(`Unusual Amount: Value ₹${r.amount.toLocaleString()} is ${zScore.toFixed(1)}σ above cohort average.`);
      highValueCount++;
    }

    // Rule 2: Rapid Velocity (< 3 minutes between transactions for same account)
    const timeDiffMs = lastEntityTimeByIndex.get(i);
    if (timeDiffMs !== undefined && timeDiffMs < 180000) {
      score += Math.round(30 * scoreMultiplier);
      factors.push(`High Velocity: Subsequent transfer within ${Math.round(timeDiffMs / 1000)}s from same account.`);
      rapidSequenceCount++;
    }

    // Rule 3: Off-Hours Nocturnal Activity (between 01:00 AM and 04:30 AM UTC)
    const dateObj = new Date(r.timestamp);
    const hour = isNaN(dateObj.getTime()) ? 12 : dateObj.getUTCHours();
    if (hour >= 1 && hour <= 4 && r.amount > 10000) {
      score += Math.round(20 * scoreMultiplier);
      factors.push('Off-Hours Execution: Transaction initiated during high-risk nocturnal window (01:00-04:30 UTC).');
      offHoursCount++;
    }

    // Rule 4: Structuring / Smurfing Patterns
    if (
      (r.amount >= 49000 && r.amount <= 49999) ||
      (r.amount >= 99000 && r.amount <= 99999) ||
      (r.amount >= 195000 && r.amount <= 199999)
    ) {
      score += Math.round(25 * scoreMultiplier);
      factors.push('Threshold Structuring: Amount appears intentionally calibrated right beneath statutory regulatory limits.');
      structuringCount++;
    }

    // Rule 5: High Risk Channel / Recipient
    if (r.type === 'CRYPTO_EXCHANGE') {
      score += Math.round(25 * scoreMultiplier);
      factors.push('Unregulated Exchange: Transfer routed toward pseudo-anonymous cryptocurrency gateway.');
      highRiskCategoryCount++;
    } else if (r.recipientId.toLowerCase().includes('mule') || r.recipientId.toLowerCase().includes('casino')) {
      score += Math.round(35 * scoreMultiplier);
      factors.push('Suspicious Counterparty: Entity flagged in regional mule account watchlist.');
      highRiskCategoryCount++;
    }

    // Rule 6: Remote or Tor Location
    if (r.deviceCity && /(tor|proxy|vpn)/i.test(r.deviceCity)) {
      score += Math.round(30 * scoreMultiplier);
      factors.push('Anonymized Network: Originated via VPN/Tor exit relay.');
    }

    r.riskScore = Math.min(score, 99);
    r.riskFactors = factors;

    if (r.riskScore >= 75) {
      r.riskLevel = 'Critical';
      r.flagged = true;
    } else if (r.riskScore >= 50) {
      r.riskLevel = 'High';
      r.flagged = true;
    } else if (r.riskScore >= 30) {
      r.riskLevel = 'Medium';
      r.flagged = false;
    } else {
      r.riskLevel = 'Low';
      r.flagged = false;
    }
  }

  const flaggedRecords = records.filter((r) => r.flagged);
  const totalFlaggedAmount = flaggedRecords.reduce((acc, r) => acc + r.amount, 0);
  const totalVolume = records.reduce((acc, r) => acc + r.amount, 0);
  const avgRiskScore = records.length > 0 ? Math.round(records.reduce((acc, r) => acc + r.riskScore, 0) / records.length) : 0;

  const riskDistribution = {
    Low: records.filter((r) => r.riskLevel === 'Low').length,
    Medium: records.filter((r) => r.riskLevel === 'Medium').length,
    High: records.filter((r) => r.riskLevel === 'High').length,
    Critical: records.filter((r) => r.riskLevel === 'Critical').length,
  };

  const anomaliesDetected = [
    {
      type: 'Velocity Spikes',
      count: rapidSequenceCount,
      description: 'Multiple transfers executed in rapid succession (< 3 mins).',
    },
    {
      type: `Amount Outliers (Z-score > ${zThreshold})`,
      count: highValueCount,
      description: 'Transactions statistically divergent from standard volume.',
    },
    {
      type: 'Threshold Structuring',
      count: structuringCount,
      description: 'Values clustered directly under reporting limits.',
    },
    {
      type: 'Nocturnal Off-Hours',
      count: offHoursCount,
      description: 'High-value transfers during unusual zero-business hours.',
    },
    {
      type: 'High-Risk Counterparty',
      count: highRiskCategoryCount,
      description: 'Transactions tied to crypto or watchlist accounts.',
    },
  ].filter((a) => a.count > 0);

  validation.parsedRowsCount = records.length;

  return {
    validation,
    summary: {
      datasetName,
      totalTransactions: records.length,
      flaggedCount: flaggedRecords.length,
      totalFlaggedAmount,
      totalVolume,
      avgRiskScore,
      riskDistribution,
      anomaliesDetected,
      records,
    },
  };
}

function createEmptySummary(datasetName: string): TransactionAnalysisSummary {
  return {
    datasetName,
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
