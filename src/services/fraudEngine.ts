import { TransactionRecord, TransactionAnalysisSummary, RiskLevel } from '../types';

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

export function validateCsvHeaders(headerLine: string): ValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];
  const headers = headerLine.split(',').map((h) => h.trim().toLowerCase().replace(/['"]/g, ''));

  const requiredFields = ['amount'];
  const recommendedFields = ['transaction_id', 'timestamp', 'type', 'status'];

  for (const field of requiredFields) {
    if (!headers.some((h) => h.includes(field) || h.includes('amt') || h.includes('value'))) {
      errors.push(`Missing mandatory column: "${field}". A transaction amount column is required.`);
    }
  }

  for (const field of recommendedFields) {
    if (!headers.some((h) => h.includes(field) || h.includes('id') || h.includes('time') || h.includes('date'))) {
      warnings.push(`Column "${field}" not found. Falling back to synthetic identifiers.`);
    }
  }

  return {
    valid: errors.length === 0,
    errors,
    warnings,
    parsedRowsCount: 0,
  };
}

export function parseAndAnalyzeCsv(csvContent: string, datasetName = 'User Uploaded CSV'): {
  summary: TransactionAnalysisSummary;
  validation: ValidationResult;
} {
  const lines = csvContent.trim().split('\n').filter((l) => l.trim().length > 0);
  if (lines.length < 2) {
    return {
      validation: {
        valid: false,
        errors: ['CSV file is empty or contains only a header line.'],
        warnings: [],
        parsedRowsCount: 0,
      },
      summary: createEmptySummary(datasetName),
    };
  }

  const headerLine = lines[0];
  const validation = validateCsvHeaders(headerLine);
  if (!validation.valid) {
    return { validation, summary: createEmptySummary(datasetName) };
  }

  const headers = headerLine.split(',').map((h) => h.trim().toLowerCase().replace(/['"]/g, ''));
  const getColIndex = (names: string[]) => {
    return headers.findIndex((h) => names.some((n) => h.includes(n)));
  };

  const idIdx = getColIndex(['transaction_id', 'txnid', 'txn_id', 'id']);
  const timeIdx = getColIndex(['timestamp', 'date', 'time', 'created']);
  const accIdx = getColIndex(['account_id', 'account', 'sender', 'from']);
  const recIdx = getColIndex(['recipient_id', 'recipient', 'receiver', 'to']);
  const amtIdx = getColIndex(['amount', 'amt', 'value', 'price']);
  const typeIdx = getColIndex(['type', 'channel', 'mode']);
  const statusIdx = getColIndex(['status', 'state']);
  const cityIdx = getColIndex(['device_city', 'city', 'location', 'ip']);

  const records: TransactionRecord[] = [];
  const amounts: number[] = [];

  for (let i = 1; i < lines.length; i++) {
    const rawLine = lines[i];
    const cols = rawLine.split(',').map((c) => c.trim().replace(/^["']|["']$/g, ''));
    if (cols.length < 2) continue;

    const rawAmt = amtIdx !== -1 ? parseFloat(cols[amtIdx]) : NaN;
    const amount = isNaN(rawAmt) ? 0 : rawAmt;
    amounts.push(amount);

    const rawType = typeIdx !== -1 && cols[typeIdx] ? cols[typeIdx].toUpperCase() : 'P2P_TRANSFER';
    const type = (['P2P_TRANSFER', 'CARD_PURCHASE', 'UPI_COLLECT', 'CRYPTO_EXCHANGE', 'ATM_WITHDRAWAL', 'ONLINE_GATEWAY'].includes(rawType)
      ? rawType
      : 'P2P_TRANSFER') as TransactionRecord['type'];

    const rawStatus = statusIdx !== -1 && cols[statusIdx] ? cols[statusIdx].toUpperCase() : 'COMPLETED';
    const status = (['COMPLETED', 'FLAGGED', 'BLOCKED', 'PENDING'].includes(rawStatus)
      ? rawStatus
      : 'COMPLETED') as TransactionRecord['status'];

    records.push({
      id: idIdx !== -1 && cols[idIdx] ? cols[idIdx] : `TXN-${10000 + i}`,
      timestamp: timeIdx !== -1 && cols[timeIdx] ? cols[timeIdx] : new Date(Date.now() - (lines.length - i) * 60000).toISOString(),
      accountId: accIdx !== -1 && cols[accIdx] ? cols[accIdx] : `ACC-${(i % 5) + 1}`,
      recipientId: recIdx !== -1 && cols[recIdx] ? cols[recIdx] : `REC-${(i % 3) + 1}`,
      amount,
      currency: 'INR',
      type,
      status,
      riskScore: 0,
      riskLevel: 'Low',
      riskFactors: [],
      flagged: false,
      deviceCity: cityIdx !== -1 ? cols[cityIdx] : undefined,
    });
  }

  // Statistical calculations (Mean & Standard Deviation for Z-score)
  const mean = amounts.length > 0 ? amounts.reduce((a, b) => a + b, 0) / amounts.length : 0;
  const variance =
    amounts.length > 1
      ? amounts.reduce((acc, val) => acc + Math.pow(val - mean, 2), 0) / (amounts.length - 1)
      : 1;
  const stdDev = Math.sqrt(variance) || 1;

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
    if (zScore > 2.5 && r.amount > 50000) {
      score += 35;
      factors.push(`Unusual Amount: Value ₹${r.amount.toLocaleString()} is ${zScore.toFixed(1)}σ above cohort average.`);
      highValueCount++;
    }

    // Rule 2: Rapid Velocity (< 3 minutes between transactions for same account or recipient)
    if (i > 0) {
      const prev = records[i - 1];
      const timeDiffMs = Math.abs(new Date(r.timestamp).getTime() - new Date(prev.timestamp).getTime());
      if (timeDiffMs < 180000 && (r.accountId === prev.accountId || r.recipientId === prev.recipientId)) {
        score += 30;
        factors.push(`High Velocity: Subsequent transfer within ${Math.round(timeDiffMs / 1000)}s to same entity.`);
        rapidSequenceCount++;
      }
    }

    // Rule 3: Off-Hours Nocturnal Activity (between 01:00 AM and 04:30 AM)
    const dateObj = new Date(r.timestamp);
    const hour = isNaN(dateObj.getTime()) ? 12 : dateObj.getUTCHours();
    if (hour >= 1 && hour <= 4 && r.amount > 10000) {
      score += 20;
      factors.push('Off-Hours Execution: Transaction initiated during high-risk nocturnal window (01:00-04:30 UTC).');
      offHoursCount++;
    }

    // Rule 4: Structuring / Smurfing Patterns (Amounts just below reporting ceilings like 49,900 or 99,990)
    if (
      (r.amount >= 49000 && r.amount <= 49999) ||
      (r.amount >= 99000 && r.amount <= 99999) ||
      (r.amount >= 195000 && r.amount <= 199999)
    ) {
      score += 25;
      factors.push('Threshold Structuring: Amount appears intentionally calibrated right beneath statutory regulatory limits.');
      structuringCount++;
    }

    // Rule 5: High Risk Channel / Recipient
    if (r.type === 'CRYPTO_EXCHANGE') {
      score += 25;
      factors.push('Unregulated Exchange: Transfer routed toward pseudo-anonymous cryptocurrency gateway.');
      highRiskCategoryCount++;
    } else if (r.recipientId.toLowerCase().includes('mule') || r.recipientId.toLowerCase().includes('casino')) {
      score += 35;
      factors.push('Suspicious Counterparty: Entity flagged in regional mule account watchlist.');
      highRiskCategoryCount++;
    }

    // Rule 6: Remote or Tor Location
    if (r.deviceCity && (r.deviceCity.includes('Tor') || r.deviceCity.includes('Proxy') || r.deviceCity.includes('VPN'))) {
      score += 30;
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
      type: 'Amount Outliers (Z-score > 2.5)',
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
