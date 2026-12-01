import express, { Request, Response } from 'express';
import crypto from 'crypto';
import { parseDelimitedLine } from '../services/fraudEngine';
import {
  AnonymizedPatternPreview,
  CommunityAwarenessReport,
  CsvReportParseResponse,
  CybercrimeIncidentType,
  CybercrimeReportDraft,
} from '../types';
import {
  db,
  requireSession,
  verifyCsrfIfCookieAuth,
} from './sessionAuth';

export const cybercrimeReportRouter = express.Router();

db.exec(`
  CREATE TABLE IF NOT EXISTS community_scam_reports (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    incident_type TEXT NOT NULL,
    timeframe_label TEXT NOT NULL,
    amount_band TEXT NOT NULL,
    anonymized_indicator TEXT NOT NULL,
    anonymized_summary TEXT NOT NULL,
    redaction_notes_json TEXT NOT NULL,
    created_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_community_scam_created
    ON community_scam_reports(created_at DESC);
`);

const MAX_CSV_BYTES = 512 * 1024;
const MAX_PARSED_ROWS = 25;

const ALLOWED_INCIDENT_TYPES: CybercrimeIncidentType[] = [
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

const formatTemplateIstDay = (daysAgo: number): string =>
  new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date(Date.now() - daysAgo * 86400000));

const CSV_TEMPLATE_CONTENT = [
  'incident_type,date_time,suspected_amount,transaction_ref,suspected_contact,description',
  `"UPI and QR code scams","${formatTemplateIstDay(2)} 14:35","4500","UTR632910482711","fake-buyer@ybl / +919000000000","Caller posed as marketplace buyer and sent a QR code claiming it was needed to receive Rs 4500."`,
  `"Phishing and fake websites","${formatTemplateIstDay(1)} 10:15","0","","https://kyc-update-alert-example.xyz","Received SMS warning bank KYC expires tonight with link asking for NetBanking login and OTP."`,
].join('\n');

function normalizeIncidentType(raw: string): CybercrimeIncidentType {
  const text = raw.trim().toLowerCase();
  if (!text) return 'Other Financial Cyber Fraud';

  const exact = ALLOWED_INCIDENT_TYPES.find((t) => t.toLowerCase() === text);
  if (exact) return exact;

  if (/\b(upi|qr|collect request|vpa|gpay|phonepe|paytm)\b/i.test(text)) {
    return 'UPI and QR code scams';
  }
  if (/\b(phish|fake website|spoofed site|lookalike|domain|url|link)\b/i.test(text)) {
    return 'Phishing and fake websites';
  }
  if (/\b(otp|kyc|bank|credit card|debit card|netbanking|pin|sim swap)\b/i.test(text)) {
    return 'OTP and banking fraud';
  }
  if (/\b(whatsapp|telegram|instagram|facebook|social media|apk|sextortion)\b/i.test(text)) {
    return 'WhatsApp and social media scams';
  }
  if (/\b(shopping|ecommerce|e-commerce|fake store|parcel|delivery|refund)\b/i.test(text)) {
    return 'Online shopping fraud';
  }
  if (/\b(identity|aadhaar|pan|impersonation|loan in my name|passport)\b/i.test(text)) {
    return 'Identity theft';
  }
  if (/\b(investment|crypto|trading|stock|job|task scam|part time|recruitment)\b/i.test(text)) {
    return 'Investment and job scams';
  }
  if (/\b(bully|harass|doxx|abuse|blackmail|cyberbullying)\b/i.test(text)) {
    return 'Cyberbullying and online safety';
  }
  if (/\b(deepfake|ai voice|voice clone|digital arrest|fake video)\b/i.test(text)) {
    return 'AI-generated scams and deepfakes';
  }

  return 'Other Financial Cyber Fraud';
}

function detectDelimiter(headerLine: string): string {
  const commaCount = (headerLine.match(/,/g) || []).length;
  const tabCount = (headerLine.match(/\t/g) || []).length;
  const semiCount = (headerLine.match(/;/g) || []).length;
  if (tabCount > commaCount && tabCount >= semiCount) return '\t';
  if (semiCount > commaCount && semiCount > tabCount) return ';';
  return ',';
}

function resolveColumnIndex(headers: string[], aliases: string[]): number {
  const normalized = headers.map((h) =>
    h
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '')
  );
  for (const alias of aliases) {
    const exactIdx = normalized.indexOf(alias);
    if (exactIdx !== -1) return exactIdx;
  }
  for (const alias of aliases) {
    const partialIdx = normalized.findIndex((col) => col.includes(alias));
    if (partialIdx !== -1) return partialIdx;
  }
  return -1;
}

function sanitizeCredentialKeywords(text: string): {
  cleaned: string;
  strippedSecret: boolean;
} {
  let strippedSecret = false;
  let cleaned = text;

  const secretPatterns: RegExp[] = [
    /\b(otp|one[- ]time[- ]password|upi\s*pin|atm\s*pin|pin|cvv|password|passcode)\s*[:=\-#]?\s*[A-Za-z0-9*]{3,16}\b/gi,
  ];
  for (const re of secretPatterns) {
    if (re.test(cleaned)) {
      strippedSecret = true;
      cleaned = cleaned.replace(re, '$1: [REDACTED CREDENTIAL]');
    }
  }

  return { cleaned, strippedSecret };
}

function parseIncidentCsvContent(
  csvContent: string,
  fileName: string
): { ok: true; data: CsvReportParseResponse } | { ok: false; error: string; code: string } {
  if (!csvContent || !csvContent.trim()) {
    return {
      ok: false,
      error: 'Uploaded file is empty. Upload a CSV incident report or download the FinShield CSV template.',
      code: 'EMPTY_FILE',
    };
  }

  if (Buffer.byteLength(csvContent, 'utf8') > MAX_CSV_BYTES) {
    return {
      ok: false,
      error: 'Uploaded file exceeds the 512 KB limit for cybercrime CSV templates.',
      code: 'FILE_TOO_LARGE',
    };
  }

  if (csvContent.includes('\u0000')) {
    return {
      ok: false,
      error: 'Invalid binary content detected. Please upload a valid UTF-8 CSV or text report template.',
      code: 'BINARY_FILE_REJECTED',
    };
  }

  const normalizedText = csvContent
    .replace(/^\uFEFF/, '')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n');

  const lines = normalizedText
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.length > 0 && !line.startsWith('#'));

  if (lines.length < 2) {
    return {
      ok: false,
      error:
        'The file must include a header row and at least one incident data row. Download the sample CSV template if needed.',
      code: 'INSUFFICIENT_CSV_ROWS',
    };
  }

  const delimiter = detectDelimiter(lines[0]);
  const headers = parseDelimitedLine(lines[0], delimiter).map((h) => h.trim());

  if (headers.length < 2 || headers.every((h) => !h)) {
    return {
      ok: false,
      error:
        'Could not detect structured columns in the header row. Expected comma-, semicolon-, or tab-separated fields.',
      code: 'INVALID_CSV_HEADER',
    };
  }

  const typeIdx = resolveColumnIndex(headers, [
    'incident_type',
    'scam_type',
    'fraud_type',
    'category',
    'type',
  ]);
  const dateIdx = resolveColumnIndex(headers, [
    'date_time',
    'datetime',
    'incident_date',
    'date',
    'timestamp',
    'occurred_at',
    'time',
  ]);
  const amountIdx = resolveColumnIndex(headers, [
    'suspected_amount',
    'amount',
    'loss_amount',
    'loss_inr',
    'txn_amount',
    'value',
  ]);
  const refIdx = resolveColumnIndex(headers, [
    'transaction_ref',
    'transaction_reference',
    'utr',
    'rrn',
    'txn_ref',
    'txn_id',
    'reference',
  ]);
  const contactIdx = resolveColumnIndex(headers, [
    'suspected_contact',
    'suspected_phone',
    'phone_email_website',
    'suspect_identifier',
    'contact',
    'phone',
    'mobile',
    'email',
    'website',
    'url',
    'upi_id',
    'sender',
  ]);
  const descIdx = resolveColumnIndex(headers, [
    'description',
    'incident_description',
    'summary',
    'details',
    'narrative',
    'notes',
    'message',
  ]);

  const matchedColumnsCount = [typeIdx, dateIdx, amountIdx, refIdx, contactIdx, descIdx].filter(
    (idx) => idx !== -1
  ).length;

  if (matchedColumnsCount < 2) {
    return {
      ok: false,
      error:
        'Unsupported CSV schema. Include columns such as incident_type, date_time, suspected_amount, transaction_ref, suspected_contact, and description.',
      code: 'UNRECOGNIZED_CSV_SCHEMA',
    };
  }

  const globalWarnings: string[] = [];
  const forbiddenHeaders = headers.filter((h) =>
    /\b(otp|pin|password|passcode|cvv|secret)\b/i.test(h)
  );
  if (forbiddenHeaders.length > 0) {
    globalWarnings.push(
      `Ignored sensitive credential column(s): ${forbiddenHeaders.join(', ')}. Never include OTPs, PINs, or passwords.`
    );
  }

  const reports: CybercrimeReportDraft[] = [];
  const dataLines = lines.slice(1, 1 + MAX_PARSED_ROWS);
  if (lines.length - 1 > MAX_PARSED_ROWS) {
    globalWarnings.push(
      `Loaded the first ${MAX_PARSED_ROWS} rows from ${lines.length - 1} total data rows.`
    );
  }

  dataLines.forEach((rawLine, idx) => {
    const cells = parseDelimitedLine(rawLine, delimiter);
    const getCell = (colIdx: number) =>
      colIdx >= 0 && colIdx < cells.length ? cells[colIdx].trim() : '';

    const rawType = getCell(typeIdx);
    const rawDate = getCell(dateIdx);
    const rawAmount = getCell(amountIdx).replace(/[₹,\s]/g, '');
    const rawRef = getCell(refIdx);
    const rawContact = getCell(contactIdx);
    const rawDesc = getCell(descIdx);

    if (!rawType && !rawDate && !rawAmount && !rawRef && !rawContact && !rawDesc) {
      return;
    }

    const rowWarnings: string[] = [];
    const descClean = sanitizeCredentialKeywords(rawDesc);
    const contactClean = sanitizeCredentialKeywords(rawContact);
    if (descClean.strippedSecret || contactClean.strippedSecret) {
      rowWarnings.push(
        'Credential-like tokens (OTP/PIN/password) detected in row were automatically redacted.'
      );
    }

    let normalizedAmount = '';
    if (rawAmount) {
      const numeric = Number(rawAmount.replace(/[^0-9.]/g, ''));
      if (Number.isFinite(numeric) && numeric >= 0) {
        normalizedAmount = String(Math.round(numeric * 100) / 100);
      } else {
        rowWarnings.push(`Could not parse numeric suspected amount "${rawAmount}".`);
      }
    }

    if (!descClean.cleaned && !contactClean.cleaned && !rawRef) {
      rowWarnings.push('Row has minimal narrative or suspect details; please review before reporting.');
    }

    reports.push({
      rowNumber: idx + 1,
      incidentType: normalizeIncidentType(rawType || descClean.cleaned),
      incidentDateTime: rawDate || new Date().toISOString().slice(0, 16),
      suspectedAmount: normalizedAmount,
      transactionRef: rawRef.slice(0, 80),
      suspectedContact: contactClean.cleaned.slice(0, 220),
      description: descClean.cleaned.slice(0, 2000),
      ...(rowWarnings.length > 0 ? { warnings: rowWarnings } : {}),
    });
  });

  if (reports.length === 0) {
    return {
      ok: false,
      error: 'No valid incident records could be extracted from the uploaded CSV rows.',
      code: 'NO_EXTRACTABLE_RECORDS',
    };
  }

  return {
    ok: true,
    data: {
      fileName: fileName.slice(0, 140),
      totalRowsParsed: reports.length,
      detectedColumns: headers,
      warnings: globalWarnings,
      reports,
    },
  };
}

function classifyAmountBand(rawAmount: string): string {
  const num = Number(String(rawAmount || '').replace(/[^0-9.]/g, ''));
  if (!Number.isFinite(num) || num <= 0) {
    return 'No financial loss / Attempted scam';
  }
  if (num < 1000) return 'Under Rs 1,000';
  if (num < 10000) return 'Rs 1,000 – Rs 10,000';
  if (num < 50000) return 'Rs 10,000 – Rs 50,000';
  if (num < 200000) return 'Rs 50,000 – Rs 2,00,000';
  return 'Above Rs 2,00,000';
}

function deriveTimeframeLabel(dateTimeStr: string): string {
  const trimmed = dateTimeStr.trim();
  if (!trimmed) return 'Recent period';
  const parsed = new Date(trimmed);
  if (!Number.isNaN(parsed.getTime())) {
    return parsed.toLocaleDateString('en-IN', {
      timeZone: 'Asia/Kolkata',
      month: 'short',
      year: 'numeric',
    });
  }
  const ym = trimmed.match(/\b(20\d{2})[-/](\d{2})\b/);
  if (ym) {
    return `${ym[1]}-${ym[2]}`;
  }
  return 'Recent period';
}

function summarizeSuspectIndicatorAnonymously(suspectedContact: string): {
  indicator: string;
  strippedNotes: string[];
} {
  const notes: string[] = [];
  const raw = suspectedContact.trim();
  if (!raw) {
    return {
      indicator: 'Unsolicited digital scam vector',
      strippedNotes: notes,
    };
  }

  const tags: string[] = [];
  if (/https?:\/\//i.test(raw) || /\.[a-z]{2,10}(\/|$)/i.test(raw)) {
    const tldMatch = raw.match(/\.([a-z]{2,10})(?:[/:?#\s]|$)/i);
    const tld = tldMatch ? `.${tldMatch[1].toLowerCase()}` : 'lookalike';
    tags.push(`Suspicious external web link (${tld} domain pattern)`);
    notes.push('Exact phishing URL path redacted');
  }
  if (/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/.test(raw)) {
    tags.push('Spoofed/suspicious email sender pattern');
    notes.push('Email address redacted');
  } else if (/[a-zA-Z0-9._-]{2,}@[a-zA-Z0-9]{2,}/.test(raw)) {
    const handleMatch = raw.match(/@([a-zA-Z0-9]+)/);
    tags.push(
      handleMatch
        ? `Unverified UPI handle (@${handleMatch[1].toLowerCase()} PSP pattern)`
        : 'Unverified UPI VPA pattern'
    );
    notes.push('Exact UPI ID redacted');
  }
  if (/(?:\+?\d[\d\s-]{8,}\d)/.test(raw)) {
    tags.push('Unsolicited phone/messaging number');
    notes.push('Phone number redacted');
  }

  if (tags.length === 0) {
    tags.push('Suspicious digital sender / impersonation contact');
  }

  return {
    indicator: tags.join(' + '),
    strippedNotes: notes,
  };
}

export function stripPiiFromNarrative(text: string): {
  sanitizedText: string;
  redactionCount: number;
  notes: string[];
} {
  let out = text.trim();
  let count = 0;
  const noteSet = new Set<string>();

  const applyRedaction = (regex: RegExp, replacement: string, noteLabel: string) => {
    const matches = out.match(regex);
    if (matches && matches.length > 0) {
      count += matches.length;
      noteSet.add(noteLabel);
      out = out.replace(regex, replacement);
    }
  };

  // Credentials (OTP, PIN, password, CVV)
  applyRedaction(
    /\b(otp|pin|cvv|password|passcode|mpin|upi\s*pin)\s*[:=\-#]?\s*[A-Za-z0-9*]{3,18}\b/gi,
    '[REDACTED CREDENTIAL]',
    'OTP / PIN / password tokens removed'
  );

  // Email addresses
  applyRedaction(
    /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g,
    '[REDACTED EMAIL]',
    'Email addresses removed'
  );

  // UPI handles (e.g., name@okaxis, merchant@ybl)
  applyRedaction(
    /\b[A-Za-z0-9._-]{2,}@[A-Za-z0-9]{2,20}\b/g,
    '[REDACTED UPI HANDLE]',
    'UPI IDs removed'
  );

  // Full URLs (strip domain/path/query while keeping risk note)
  applyRedaction(
    /https?:\/\/[^\s,;)"']+/gi,
    '[REDACTED SUSPICIOUS URL]',
    'Specific URLs redacted'
  );

  // Indian PAN & Aadhaar style IDs
  applyRedaction(
    /\b[A-Z]{5}[0-9]{4}[A-Z]\b/g,
    '[REDACTED ID]',
    'Government/tax ID numbers removed'
  );

  // Transaction references / UTR / RRN strings
  applyRedaction(
    /\b(?:utr|rrn|txn|ref(?:erence)?)[:#\s-]*[A-Za-z0-9]{6,26}\b/gi,
    '[REDACTED TXN REF]',
    'Transaction reference / UTR codes removed'
  );

  // Phone numbers & 9-19 digit account/card/Aadhaar numbers
  let numericRedacted = false;
  out = out.replace(
    /(?:\+?\d{1,3}[\s-]?)?(?:\(?\d{3,5}\)?[\s-]?)?\d{3,5}[\s-]?\d{4,10}\b/g,
    (match: string) => {
      const digits = match.replace(/\D/g, '');
      if (digits.length >= 9) {
        count += 1;
        numericRedacted = true;
        return '[REDACTED NUMBER]';
      }
      return match;
    }
  );
  if (numericRedacted) {
    noteSet.add('Phone, bank account, or card numbers removed');
  }

  // Self-identifying name phrases (case-insensitive prefix + Capitalized proper name)
  applyRedaction(
    /\b([Mm]y name is|[Ii] am|[Tt]his is|[Cc]omplainant|[Mm]r\.?|[Mm]rs\.?|[Mm]s\.?|[Nn]ame\s*[:=-])\s+[A-Z][a-z]{1,24}(?:\s+[A-Z][a-z]{1,24}){0,2}\b/g,
    '$1 [REDACTED NAME]',
    'Personal names removed'
  );

  out = out.replace(/\s{2,}/g, ' ').trim();
  if (!out) {
    out = 'Suspicious cyber fraud attempt reported anonymously after removing personal details.';
  }

  return {
    sanitizedText: out.slice(0, 750),
    redactionCount: count,
    notes: Array.from(noteSet),
  };
}

export function buildAnonymizedCommunityPreview(input: {
  incidentType: string;
  incidentDateTime?: string;
  suspectedAmount?: string;
  transactionRef?: string;
  suspectedContact?: string;
  description: string;
}): AnonymizedPatternPreview {
  const incidentType = normalizeIncidentType(input.incidentType || '');
  const timeframeLabel = deriveTimeframeLabel(input.incidentDateTime || '');
  const amountBand = classifyAmountBand(input.suspectedAmount || '');
  const suspectSummary = summarizeSuspectIndicatorAnonymously(
    input.suspectedContact || ''
  );
  const narrativeResult = stripPiiFromNarrative(input.description || '');

  const allNotes = new Set<string>([
    ...narrativeResult.notes,
    ...suspectSummary.strippedNotes,
  ]);
  if (input.transactionRef && input.transactionRef.trim()) {
    allNotes.add('Transaction reference / UTR excluded');
  }
  allNotes.add('Reporter identity excluded');

  return {
    incidentType,
    timeframeLabel,
    amountBand,
    anonymizedIndicator: suspectSummary.indicator,
    anonymizedSummary: narrativeResult.sanitizedText,
    redactedFieldsCount:
      narrativeResult.redactionCount +
      suspectSummary.strippedNotes.length +
      (input.transactionRef?.trim() ? 1 : 0),
    redactionNotes: Array.from(allNotes),
  };
}

interface CommunityRow {
  id: string;
  incident_type: string;
  timeframe_label: string;
  amount_band: string;
  anonymized_indicator: string;
  anonymized_summary: string;
  redaction_notes_json: string;
  created_at: string;
}

function mapCommunityRow(row: CommunityRow): CommunityAwarenessReport {
  let redactionNotes: string[] = [];
  try {
    const parsed = JSON.parse(row.redaction_notes_json);
    if (Array.isArray(parsed)) {
      redactionNotes = parsed.filter((item) => typeof item === 'string');
    }
  } catch {
    redactionNotes = [];
  }

  return {
    id: row.id,
    incidentType: row.incident_type,
    timeframeLabel: row.timeframe_label,
    amountBand: row.amount_band,
    anonymizedIndicator: row.anonymized_indicator,
    anonymizedSummary: row.anonymized_summary,
    redactionNotes,
    createdAt: row.created_at,
  };
}

cybercrimeReportRouter.get('/template', (_req: Request, res: Response) => {
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader(
    'Content-Disposition',
    'attachment; filename="finshield-cybercrime-report-template.csv"'
  );
  return res.send(CSV_TEMPLATE_CONTENT);
});

cybercrimeReportRouter.post('/parse-csv', (req: Request, res: Response) => {
  const csvContent =
    typeof req.body?.csvContent === 'string' ? req.body.csvContent : '';
  const fileName =
    typeof req.body?.fileName === 'string' && req.body.fileName.trim()
      ? req.body.fileName.trim()
      : 'uploaded-report.csv';

  const parsed = parseIncidentCsvContent(csvContent, fileName);
  if (!parsed.ok) {
    return res.status(400).json({
      error: parsed.error,
      code: parsed.code,
    });
  }

  return res.json(parsed.data);
});

cybercrimeReportRouter.post('/preview-anonymization', (req: Request, res: Response) => {
  const body = req.body ?? {};
  const description =
    typeof body.description === 'string' ? body.description.trim() : '';
  if (!description) {
    return res.status(400).json({
      error: 'Incident description is required to preview anonymised community output.',
      code: 'MISSING_DESCRIPTION',
    });
  }

  const preview = buildAnonymizedCommunityPreview({
    incidentType: typeof body.incidentType === 'string' ? body.incidentType : '',
    incidentDateTime:
      typeof body.incidentDateTime === 'string' ? body.incidentDateTime : '',
    suspectedAmount:
      typeof body.suspectedAmount === 'string' ? body.suspectedAmount : '',
    transactionRef:
      typeof body.transactionRef === 'string' ? body.transactionRef : '',
    suspectedContact:
      typeof body.suspectedContact === 'string' ? body.suspectedContact : '',
    description,
  });

  return res.json({ preview });
});

cybercrimeReportRouter.get('/awareness', (req: Request, res: Response) => {
  const category =
    typeof req.query.category === 'string' ? req.query.category.trim() : 'All';
  const q = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';

  const stmt = db.prepare(`
    SELECT id, incident_type, timeframe_label, amount_band, anonymized_indicator, anonymized_summary, redaction_notes_json, created_at
    FROM community_scam_reports
    ORDER BY created_at DESC
    LIMIT 100
  `);
  const rows = stmt.all() as unknown as CommunityRow[];
  const mapped = rows.map(mapCommunityRow).filter((item) => {
    if (category !== 'All' && item.incidentType !== category) {
      return false;
    }
    if (!q) return true;
    const text = `${item.incidentType} ${item.anonymizedIndicator} ${item.anonymizedSummary} ${item.amountBand}`.toLowerCase();
    return text.includes(q);
  });

  return res.json({ reports: mapped });
});

cybercrimeReportRouter.post('/awareness', (req: Request, res: Response) => {
  const session = requireSession(req, res);
  if (!session) return;

  if (!verifyCsrfIfCookieAuth(req)) {
    return res.status(401).json({
      error: 'CSRF verification failed for session mutation.',
      code: 'CSRF_FAILED',
    });
  }

  const body = req.body ?? {};
  if (body.consentToShareAnonymized !== true) {
    return res.status(400).json({
      error:
        'Explicit user consent is required before publishing an anonymised scam pattern to community awareness.',
      code: 'CONSENT_REQUIRED',
    });
  }

  const description =
    typeof body.description === 'string' ? body.description.trim() : '';
  if (description.length < 15) {
    return res.status(400).json({
      error:
        'Please provide a brief incident description (at least 15 characters) explaining how the scam worked.',
      code: 'DESCRIPTION_TOO_SHORT',
    });
  }

  const preview = buildAnonymizedCommunityPreview({
    incidentType: typeof body.incidentType === 'string' ? body.incidentType : '',
    incidentDateTime:
      typeof body.incidentDateTime === 'string' ? body.incidentDateTime : '',
    suspectedAmount:
      typeof body.suspectedAmount === 'string' ? body.suspectedAmount : '',
    transactionRef:
      typeof body.transactionRef === 'string' ? body.transactionRef : '',
    suspectedContact:
      typeof body.suspectedContact === 'string' ? body.suspectedContact : '',
    description,
  });

  const id = `comm-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
  const createdAt = new Date().toISOString();

  const insertStmt = db.prepare(`
    INSERT INTO community_scam_reports (
      id, user_id, incident_type, timeframe_label, amount_band,
      anonymized_indicator, anonymized_summary, redaction_notes_json, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  insertStmt.run(
    id,
    session.userId,
    preview.incidentType,
    preview.timeframeLabel,
    preview.amountBand,
    preview.anonymizedIndicator,
    preview.anonymizedSummary,
    JSON.stringify(preview.redactionNotes),
    createdAt
  );

  const report: CommunityAwarenessReport = {
    id,
    incidentType: preview.incidentType,
    timeframeLabel: preview.timeframeLabel,
    amountBand: preview.amountBand,
    anonymizedIndicator: preview.anonymizedIndicator,
    anonymizedSummary: preview.anonymizedSummary,
    redactionNotes: preview.redactionNotes,
    createdAt,
  };

  return res.status(201).json({ report, preview });
});
