import express, { Request, Response } from 'express';
import crypto from 'crypto';
import path from 'path';
import {
  db,
  extractSessionFromRequest,
  hashPassword,
  SESSION_TTL_MS,
  SessionPayload,
  setSessionCookie,
  signSessionToken,
  verifyCsrfIfCookieAuth,
  verifyPassword,
} from './sessionAuth';
import {
  CybersecurityCaseRecord,
  CybersecurityCaseStatus,
  CybersecurityCaseUpdate,
  CybersecuritySeverityLevel,
} from '../types';

export const cybersecurityCasesRouter = express.Router();

const MAX_EVIDENCE_BYTES = 2 * 1024 * 1024; // 2 MB

db.exec(`
  CREATE TABLE IF NOT EXISTS CybersecurityCases (
    id TEXT PRIMARY KEY,
    case_id TEXT UNIQUE NOT NULL,
    user_id TEXT NOT NULL,
    reporter_name TEXT NOT NULL,
    reporter_email TEXT NOT NULL,
    case_title TEXT NOT NULL,
    incident_type TEXT NOT NULL,
    description TEXT NOT NULL,
    evidence_name TEXT,
    evidence_mime TEXT,
    evidence_size INTEGER,
    evidence_data TEXT,
    evidence_notes TEXT,
    submitted_at TEXT NOT NULL,
    severity_level TEXT NOT NULL,
    case_status TEXT NOT NULL DEFAULT 'Submitted',
    assigned_officer TEXT,
    updates_json TEXT NOT NULL DEFAULT '[]',
    idempotency_key TEXT,
    updated_at TEXT NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_cyber_cases_user_submitted
    ON CybersecurityCases(user_id, submitted_at DESC);

  CREATE INDEX IF NOT EXISTS idx_cyber_cases_status_submitted
    ON CybersecurityCases(case_status, submitted_at DESC);

  CREATE UNIQUE INDEX IF NOT EXISTS idx_cyber_cases_user_idempotency
    ON CybersecurityCases(user_id, idempotency_key)
    WHERE idempotency_key IS NOT NULL;

  CREATE TABLE IF NOT EXISTS admin_config (
    id TEXT PRIMARY KEY,
    passcode_hash TEXT NOT NULL,
    claimed_by_user_id TEXT NOT NULL,
    claimed_at TEXT NOT NULL
  );
`);

export const VALID_CYBERSECURITY_CASE_STATUSES: CybersecurityCaseStatus[] = [
  'Submitted',
  'Under Review',
  'Investigation in Progress',
  'Resolved',
  'Rejected',
];

const VALID_STATUS_SET = new Set<string>(VALID_CYBERSECURITY_CASE_STATUSES);

export const VALID_CYBERSECURITY_SEVERITIES: CybersecuritySeverityLevel[] = [
  'Low',
  'Medium',
  'High',
  'Critical',
];

const VALID_SEVERITY_SET = new Set<string>(VALID_CYBERSECURITY_SEVERITIES);

export const VALID_CYBERSECURITY_INCIDENT_TYPES = new Set<string>([
  'UPI & QR Payment Fraud',
  'Phishing / Malicious URL',
  'OTP / Banking Credential Theft',
  'WhatsApp / Social Media Impersonation',
  'Fake Job / Investment Scam',
  'Online Shopping Fraud',
  'Identity Theft / SIM Swap',
  'Malware / Remote Access App',
  'Cyberbullying / Extortion',
  'AI Deepfake / Voice Clone Scam',
  'Transaction Ledger Anomaly',
  'Other Cybersecurity Incident',
]);

const ALLOWED_EVIDENCE_MIMES = new Set([
  'image/png',
  'image/jpeg',
  'image/webp',
  'application/pdf',
  'text/plain',
  'text/csv',
]);

const adminAttemptBuckets = new Map<string, { count: number; resetAt: number }>();

function checkAdminRateLimit(key: string, maxAttempts = 15, windowMs = 15 * 60 * 1000): boolean {
  const now = Date.now();
  const entry = adminAttemptBuckets.get(key);
  if (!entry || now > entry.resetAt) {
    adminAttemptBuckets.set(key, { count: 1, resetAt: now + windowMs });
    return true;
  }
  if (entry.count >= maxAttempts) {
    return false;
  }
  entry.count += 1;
  return true;
}

function getClientIp(req: Request): string {
  const fwd = String(req.headers['x-forwarded-for'] || '').split(',')[0]?.trim();
  return fwd || req.ip || 'local';
}

function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) && email.length <= 160;
}

function redactSensitiveCredentials(text: string): string {
  return text
    .replace(
      /\b(otp|one[- ]time[- ]password|upi\s*pin|atm\s*pin|mpin|cvv|password|passcode)\s*[:=\-#]?\s*[A-Za-z0-9*]{3,18}\b/gi,
      '$1: [REDACTED]'
    )
    .trim();
}

function validateMagicBytes(buffer: Buffer, mimeType: string): boolean {
  if (buffer.length === 0) return false;
  if (mimeType === 'image/png') {
    return (
      buffer.length >= 4 &&
      buffer[0] === 0x89 &&
      buffer[1] === 0x50 &&
      buffer[2] === 0x4e &&
      buffer[3] === 0x47
    );
  }
  if (mimeType === 'image/jpeg') {
    return buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  }
  if (mimeType === 'image/webp') {
    return (
      buffer.length >= 12 &&
      buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
      buffer.subarray(8, 12).toString('ascii') === 'WEBP'
    );
  }
  if (mimeType === 'application/pdf') {
    return buffer.length >= 5 && buffer.subarray(0, 5).toString('ascii') === '%PDF-';
  }
  if (mimeType === 'text/plain' || mimeType === 'text/csv') {
    return !buffer.includes(0x00);
  }
  return false;
}

function parseEvidenceAttachment(rawEvidence: unknown):
  | {
      ok: true;
      data: { name: string; mimeType: string; size: number; dataUrl: string } | null;
    }
  | { ok: false; error: string } {
  if (rawEvidence === undefined || rawEvidence === null) {
    return { ok: true, data: null };
  }
  if (typeof rawEvidence !== 'object' || Array.isArray(rawEvidence)) {
    return { ok: false, error: 'Invalid evidence attachment payload.' };
  }

  const obj = rawEvidence as { name?: unknown; mimeType?: unknown; dataBase64?: unknown };
  const rawName = typeof obj.name === 'string' ? path.basename(obj.name.trim()) : 'evidence';
  const safeName = rawName.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 120) || 'evidence';
  const rawData = typeof obj.dataBase64 === 'string' ? obj.dataBase64.trim() : '';

  if (!rawData) {
    return { ok: false, error: 'Evidence attachment data is empty.' };
  }

  const dataUrlMatch = rawData.match(/^data:([^;,]+)(?:;[^,]*)?;base64,(.*)$/i);
  const detectedMime = dataUrlMatch ? dataUrlMatch[1].trim().toLowerCase() : '';
  const requestedMime =
    typeof obj.mimeType === 'string' ? obj.mimeType.split(';')[0].trim().toLowerCase() : '';
  const finalMime = (detectedMime || requestedMime).replace('image/jpg', 'image/jpeg');

  if (!ALLOWED_EVIDENCE_MIMES.has(finalMime)) {
    return {
      ok: false,
      error: 'Unsupported evidence file type. Allowed formats: PNG, JPEG, WebP, PDF, TXT, or CSV.',
    };
  }

  const base64Body = (dataUrlMatch ? dataUrlMatch[2] : rawData).replace(/\s+/g, '');
  if (!base64Body || !/^[A-Za-z0-9+/]+={0,2}$/.test(base64Body)) {
    return { ok: false, error: 'Evidence attachment encoding is invalid.' };
  }

  const buffer = Buffer.from(base64Body, 'base64');
  if (buffer.length === 0 || buffer.length > MAX_EVIDENCE_BYTES) {
    return {
      ok: false,
      error: 'Evidence file size must be between 1 byte and 2 MB.',
    };
  }

  if (!validateMagicBytes(buffer, finalMime)) {
    return {
      ok: false,
      error: 'Evidence file content does not match its declared file format.',
    };
  }

  return {
    ok: true,
    data: {
      name: safeName,
      mimeType: finalMime,
      size: buffer.length,
      dataUrl: `data:${finalMime};base64,${base64Body}`,
    },
  };
}

interface CyberCaseRow {
  id: string;
  case_id: string;
  user_id: string;
  reporter_name: string;
  reporter_email: string;
  case_title: string;
  incident_type: string;
  description: string;
  evidence_name: string | null;
  evidence_mime: string | null;
  evidence_size: number | null;
  evidence_data?: string | null;
  evidence_notes: string | null;
  submitted_at: string;
  severity_level: string;
  case_status: string;
  assigned_officer: string | null;
  updates_json: string;
  updated_at: string;
}

function parseUpdatesJson(raw: string): CybersecurityCaseUpdate[] {
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is CybersecurityCaseUpdate =>
        Boolean(item) &&
        typeof item.id === 'string' &&
        typeof item.status === 'string' &&
        typeof item.message === 'string' &&
        typeof item.author === 'string' &&
        typeof item.createdAt === 'string'
    );
  } catch {
    return [];
  }
}

function mapRowToCaseRecord(row: CyberCaseRow, includeEvidenceData = false): CybersecurityCaseRecord {
  const severity: CybersecuritySeverityLevel = VALID_SEVERITY_SET.has(row.severity_level)
    ? (row.severity_level as CybersecuritySeverityLevel)
    : 'Medium';
  const status: CybersecurityCaseStatus = VALID_STATUS_SET.has(row.case_status)
    ? (row.case_status as CybersecurityCaseStatus)
    : 'Submitted';

  return {
    id: row.id,
    caseId: row.case_id,
    userId: row.user_id,
    reporterName: row.reporter_name,
    reporterEmail: row.reporter_email,
    caseTitle: row.case_title,
    incidentType: row.incident_type,
    description: row.description,
    hasEvidence: Boolean(row.evidence_name || row.evidence_notes),
    ...(row.evidence_name ? { evidenceName: row.evidence_name } : {}),
    ...(row.evidence_mime ? { evidenceMime: row.evidence_mime } : {}),
    ...(typeof row.evidence_size === 'number' ? { evidenceSize: row.evidence_size } : {}),
    ...(includeEvidenceData && row.evidence_data ? { evidenceDataUrl: row.evidence_data } : {}),
    ...(row.evidence_notes ? { evidenceNotes: row.evidence_notes } : {}),
    submittedAt: row.submitted_at,
    severityLevel: severity,
    caseStatus: status,
    ...(row.assigned_officer ? { assignedOfficer: row.assigned_officer } : {}),
    updates: parseUpdatesJson(row.updates_json),
    updatedAt: row.updated_at,
  };
}

function generateUniqueCaseId(): string {
  const year = new Date().getFullYear();
  for (let attempt = 0; attempt < 10; attempt += 1) {
    const token = crypto.randomBytes(3).toString('hex').toUpperCase();
    const candidate = `CYB-${year}-${token}`;
    const existing = db
      .prepare('SELECT id FROM CybersecurityCases WHERE case_id = ?')
      .get(candidate);
    if (!existing) {
      return candidate;
    }
  }
  return `CYB-${year}-${Date.now().toString(36).toUpperCase()}`;
}

function requireAuthenticatedUser(req: Request, res: Response): SessionPayload | null {
  const session = extractSessionFromRequest(req);
  if (!session || !session.isAuthenticated) {
    res.status(401).json({
      error: 'Please sign in to your FinShield account to access cybersecurity case records.',
      code: 'AUTHENTICATION_REQUIRED',
    });
    return null;
  }
  return session;
}

function getAdminConfigState(): {
  mode: 'env' | 'claimed' | 'unclaimed';
  envPasscode: string;
  claimedHash?: string;
} {
  const envPasscode = process.env.ADMIN_PASSCODE?.trim() || '';
  if (envPasscode) {
    return { mode: 'env', envPasscode };
  }
  const row = db
    .prepare('SELECT passcode_hash FROM admin_config WHERE id = ?')
    .get('primary') as { passcode_hash: string } | undefined;
  if (row?.passcode_hash) {
    return { mode: 'claimed', envPasscode: '', claimedHash: row.passcode_hash };
  }
  return { mode: 'unclaimed', envPasscode: '' };
}

function isUserAdmin(session: SessionPayload): boolean {
  if (!session.isAuthenticated) return false;
  if (session.role === 'admin') return true;
  const userRow = db
    .prepare('SELECT role FROM help_users WHERE id = ?')
    .get(session.userId) as { role?: string } | undefined;
  return userRow?.role === 'admin';
}

function requireAdminUser(req: Request, res: Response): SessionPayload | null {
  const session = requireAuthenticatedUser(req, res);
  if (!session) return null;

  if (!isUserAdmin(session)) {
    res.status(403).json({
      error: 'Administrator privileges are required to view all cases or update case status.',
      code: 'ADMIN_REQUIRED',
    });
    return null;
  }
  return session;
}

function timingSafeTextMatch(a: string, b: string): boolean {
  const hashA = crypto.createHash('sha256').update(a).digest();
  const hashB = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

// =============================================================================
// 1. User Case Submission & Tracking Endpoints (/api/cybersecurity-cases)
// =============================================================================

// POST /api/cybersecurity-cases — Submit a new case directly to CybersecurityCases DB
cybersecurityCasesRouter.post('/', (req: Request, res: Response) => {
  if (!verifyCsrfIfCookieAuth(req)) {
    return res.status(403).json({ error: 'Invalid request origin.', code: 'CSRF_BLOCKED' });
  }

  const session = requireAuthenticatedUser(req, res);
  if (!session) return;

  const body = req.body ?? {};
  const reporterName =
    typeof body.reporterName === 'string'
      ? redactSensitiveCredentials(body.reporterName).slice(0, 120)
      : '';
  const reporterEmail =
    typeof body.reporterEmail === 'string' ? body.reporterEmail.trim().toLowerCase() : '';
  const caseTitle =
    typeof body.caseTitle === 'string'
      ? redactSensitiveCredentials(body.caseTitle).slice(0, 160)
      : '';
  const incidentType =
    typeof body.incidentType === 'string' ? body.incidentType.trim().slice(0, 100) : '';
  const description =
    typeof body.description === 'string'
      ? redactSensitiveCredentials(body.description).slice(0, 5000)
      : '';
  const severityLevel =
    typeof body.severityLevel === 'string' ? body.severityLevel.trim() : '';
  const evidenceNotes =
    typeof body.evidenceNotes === 'string'
      ? redactSensitiveCredentials(body.evidenceNotes).slice(0, 2000)
      : '';
  const idempotencyKey =
    typeof body.idempotencyKey === 'string' && body.idempotencyKey.trim()
      ? body.idempotencyKey.trim().slice(0, 100)
      : null;

  if (reporterName.length < 2) {
    return res.status(400).json({
      error: 'Reporter Name is required (minimum 2 characters).',
      code: 'INVALID_REPORTER_NAME',
    });
  }
  if (!isValidEmail(reporterEmail)) {
    return res.status(400).json({
      error: 'Please enter a valid Reporter Email address.',
      code: 'INVALID_REPORTER_EMAIL',
    });
  }
  if (caseTitle.length < 5) {
    return res.status(400).json({
      error: 'Case Title must be at least 5 characters.',
      code: 'INVALID_CASE_TITLE',
    });
  }
  if (!VALID_CYBERSECURITY_INCIDENT_TYPES.has(incidentType)) {
    return res.status(400).json({
      error: 'Please select a valid Incident Type.',
      code: 'INVALID_INCIDENT_TYPE',
    });
  }
  if (description.length < 15) {
    return res.status(400).json({
      error: 'Description must be at least 15 characters with details of the incident.',
      code: 'INVALID_DESCRIPTION',
    });
  }
  if (!VALID_SEVERITY_SET.has(severityLevel)) {
    return res.status(400).json({
      error: 'Please select a valid Severity Level (Low, Medium, High, or Critical).',
      code: 'INVALID_SEVERITY',
    });
  }

  const attachmentResult = parseEvidenceAttachment(body.evidence);
  if (attachmentResult.ok === false) {
    return res.status(400).json({
      error: attachmentResult.error,
      code: 'INVALID_EVIDENCE_ATTACHMENT',
    });
  }

  // Duplicate submission prevention via idempotencyKey
  if (idempotencyKey) {
    const existingByKey = db
      .prepare(
        `SELECT id, case_id, user_id, reporter_name, reporter_email, case_title, incident_type, description,
                evidence_name, evidence_mime, evidence_size, evidence_notes, submitted_at, severity_level,
                case_status, assigned_officer, updates_json, updated_at
         FROM CybersecurityCases
         WHERE user_id = ? AND idempotency_key = ?`
      )
      .get(session.userId, idempotencyKey) as CyberCaseRow | undefined;

    if (existingByKey) {
      return res.status(200).json({
        caseRecord: mapRowToCaseRecord(existingByKey, false),
        deduplicated: true,
      });
    }
  }

  // Guard against accidental rapid double-click duplicate within 20 seconds
  const recentDuplicate = db
    .prepare(
      `SELECT id, case_id, user_id, reporter_name, reporter_email, case_title, incident_type, description,
              evidence_name, evidence_mime, evidence_size, evidence_notes, submitted_at, severity_level,
              case_status, assigned_officer, updates_json, updated_at
       FROM CybersecurityCases
       WHERE user_id = ? AND case_title = ? AND incident_type = ? AND description = ?
         AND submitted_at >= ?
       ORDER BY submitted_at DESC
       LIMIT 1`
    )
    .get(
      session.userId,
      caseTitle,
      incidentType,
      description,
      new Date(Date.now() - 20_000).toISOString()
    ) as CyberCaseRow | undefined;

  if (recentDuplicate) {
    return res.status(200).json({
      caseRecord: mapRowToCaseRecord(recentDuplicate, false),
      deduplicated: true,
    });
  }

  const id = crypto.randomUUID();
  const caseId = generateUniqueCaseId();
  const submittedAt = new Date().toISOString();
  const initialUpdate: CybersecurityCaseUpdate = {
    id: `upd-${crypto.randomUUID()}`,
    status: 'Submitted',
    message: 'Case submitted and logged in the Cybersecurity Case Management database.',
    author: 'Cybersecurity Intake System',
    createdAt: submittedAt,
  };
  const updatesJson = JSON.stringify([initialUpdate]);
  const evidence = attachmentResult.data;

  db.prepare(
    `INSERT INTO CybersecurityCases (
       id, case_id, user_id, reporter_name, reporter_email, case_title,
       incident_type, description, evidence_name, evidence_mime, evidence_size,
       evidence_data, evidence_notes, submitted_at, severity_level, case_status,
       assigned_officer, updates_json, idempotency_key, updated_at
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    caseId,
    session.userId,
    reporterName,
    reporterEmail,
    caseTitle,
    incidentType,
    description,
    evidence ? evidence.name : null,
    evidence ? evidence.mimeType : null,
    evidence ? evidence.size : null,
    evidence ? evidence.dataUrl : null,
    evidenceNotes || null,
    submittedAt,
    severityLevel,
    'Submitted',
    null,
    updatesJson,
    idempotencyKey,
    submittedAt
  );

  const inserted = db
    .prepare(
      `SELECT id, case_id, user_id, reporter_name, reporter_email, case_title, incident_type, description,
              evidence_name, evidence_mime, evidence_size, evidence_notes, submitted_at, severity_level,
              case_status, assigned_officer, updates_json, updated_at
       FROM CybersecurityCases
       WHERE id = ?`
    )
    .get(id) as CyberCaseRow | undefined;

  if (!inserted) {
    return res.status(500).json({
      error: 'Database write could not be confirmed. Please retry your submission.',
      code: 'DB_WRITE_UNCONFIRMED',
    });
  }

  return res.status(201).json({
    caseRecord: mapRowToCaseRecord(inserted, false),
  });
});

// GET /api/cybersecurity-cases/my — Fetch only the signed-in user's submitted cases
cybersecurityCasesRouter.get('/my', (req: Request, res: Response) => {
  const session = requireAuthenticatedUser(req, res);
  if (!session) return;

  const rows = db
    .prepare(
      `SELECT id, case_id, user_id, reporter_name, reporter_email, case_title, incident_type, description,
              evidence_name, evidence_mime, evidence_size, evidence_notes, submitted_at, severity_level,
              case_status, assigned_officer, updates_json, updated_at
       FROM CybersecurityCases
       WHERE user_id = ?
       ORDER BY submitted_at DESC`
    )
    .all(session.userId) as unknown as CyberCaseRow[];

  return res.json({
    cases: rows.map((row) => mapRowToCaseRecord(row, false)),
  });
});

// GET /api/cybersecurity-cases/my/:id — Fetch single case belonging to the signed-in user
cybersecurityCasesRouter.get('/my/:id', (req: Request, res: Response) => {
  const session = requireAuthenticatedUser(req, res);
  if (!session) return;

  const lookupId = String(req.params.id || '').trim();
  const row = db
    .prepare(
      `SELECT id, case_id, user_id, reporter_name, reporter_email, case_title, incident_type, description,
              evidence_name, evidence_mime, evidence_size, evidence_data, evidence_notes, submitted_at,
              severity_level, case_status, assigned_officer, updates_json, updated_at
       FROM CybersecurityCases
       WHERE id = ? OR case_id = ?`
    )
    .get(lookupId, lookupId) as unknown as CyberCaseRow | undefined;

  if (!row) {
    return res.status(404).json({
      error: 'Cybersecurity case not found.',
      code: 'CASE_NOT_FOUND',
    });
  }

  if (row.user_id !== session.userId) {
    return res.status(403).json({
      error: 'Access denied: you can only view your own submitted cybersecurity cases.',
      code: 'FORBIDDEN',
    });
  }

  return res.json({
    caseRecord: mapRowToCaseRecord(row, true),
  });
});

// =============================================================================
// 2. Cybersecurity Admin Auth & Case Management Endpoints
// =============================================================================

cybersecurityCasesRouter.get('/admin/auth-status', (req: Request, res: Response) => {
  const session = requireAuthenticatedUser(req, res);
  if (!session) return;

  const config = getAdminConfigState();
  return res.json({
    isAdmin: isUserAdmin(session),
    mode: config.mode,
  });
});

cybersecurityCasesRouter.post('/admin/claim', (req: Request, res: Response) => {
  if (!verifyCsrfIfCookieAuth(req)) {
    return res.status(403).json({ error: 'Invalid request origin.', code: 'CSRF_BLOCKED' });
  }

  const session = requireAuthenticatedUser(req, res);
  if (!session) return;

  const config = getAdminConfigState();
  if (config.mode !== 'unclaimed') {
    return res.status(403).json({
      error: 'Administrator passcode has already been configured. Use the Admin Unlock form instead.',
      code: 'ADMIN_ALREADY_CLAIMED',
    });
  }

  const passcode = typeof req.body?.passcode === 'string' ? req.body.passcode.trim() : '';
  if (passcode.length < 6 || passcode.length > 128) {
    return res.status(400).json({
      error: 'Admin passcode must be between 6 and 128 characters.',
      code: 'INVALID_PASSCODE',
    });
  }

  const passcodeHash = hashPassword(passcode);
  const nowIso = new Date().toISOString();

  try {
    db.prepare(
      `INSERT INTO admin_config (id, passcode_hash, claimed_by_user_id, claimed_at)
       VALUES ('primary', ?, ?, ?)`
    ).run(passcodeHash, session.userId, nowIso);
  } catch {
    return res.status(409).json({
      error: 'Admin access was already claimed by another request.',
      code: 'ADMIN_ALREADY_CLAIMED',
    });
  }

  db.prepare("UPDATE help_users SET role = 'admin' WHERE id = ?").run(session.userId);

  const refreshed: SessionPayload = {
    ...session,
    role: 'admin',
    exp: Date.now() + SESSION_TTL_MS,
  };
  const token = signSessionToken(refreshed);
  setSessionCookie(req, res, token);

  return res.status(201).json({
    isAdmin: true,
    mode: 'claimed',
    session: {
      userId: refreshed.userId,
      isAuthenticated: true,
      email: refreshed.email,
      displayName: refreshed.displayName,
      role: 'admin',
    },
    sessionToken: token,
  });
});

cybersecurityCasesRouter.post('/admin/unlock', (req: Request, res: Response) => {
  if (!verifyCsrfIfCookieAuth(req)) {
    return res.status(403).json({ error: 'Invalid request origin.', code: 'CSRF_BLOCKED' });
  }

  const session = requireAuthenticatedUser(req, res);
  if (!session) return;

  const clientIp = getClientIp(req);
  if (!checkAdminRateLimit(`admin:${clientIp}:${session.userId}`, 15, 15 * 60 * 1000)) {
    return res.status(429).json({
      error: 'Too many admin unlock attempts. Please wait a few minutes and try again.',
      code: 'RATE_LIMITED',
    });
  }

  const passcode = typeof req.body?.passcode === 'string' ? req.body.passcode.trim() : '';
  if (!passcode) {
    return res.status(400).json({
      error: 'Admin passcode is required.',
      code: 'MISSING_PASSCODE',
    });
  }

  const config = getAdminConfigState();
  if (config.mode === 'unclaimed') {
    return res.status(400).json({
      error: 'Admin access has not been claimed yet. Set the initial admin passcode first.',
      code: 'ADMIN_UNCLAIMED',
    });
  }

  const verified =
    config.mode === 'env'
      ? timingSafeTextMatch(passcode, config.envPasscode)
      : Boolean(config.claimedHash && verifyPassword(passcode, config.claimedHash));

  if (!verified) {
    return res.status(401).json({
      error: 'Invalid administrator passcode.',
      code: 'INVALID_ADMIN_PASSCODE',
    });
  }

  db.prepare("UPDATE help_users SET role = 'admin' WHERE id = ?").run(session.userId);

  const refreshed: SessionPayload = {
    ...session,
    role: 'admin',
    exp: Date.now() + SESSION_TTL_MS,
  };
  const token = signSessionToken(refreshed);
  setSessionCookie(req, res, token);

  return res.json({
    isAdmin: true,
    mode: config.mode,
    session: {
      userId: refreshed.userId,
      isAuthenticated: true,
      email: refreshed.email,
      displayName: refreshed.displayName,
      role: 'admin',
    },
    sessionToken: token,
  });
});

// GET /api/cybersecurity-cases/admin/cases — List all submitted cases (Admin only)
cybersecurityCasesRouter.get('/admin/cases', (req: Request, res: Response) => {
  const session = requireAdminUser(req, res);
  if (!session) return;

  const statusFilter = typeof req.query.status === 'string' ? req.query.status.trim() : 'ALL';
  const severityFilter =
    typeof req.query.severity === 'string' ? req.query.severity.trim() : 'ALL';
  const search = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';

  const rows = db
    .prepare(
      `SELECT id, case_id, user_id, reporter_name, reporter_email, case_title, incident_type, description,
              evidence_name, evidence_mime, evidence_size, evidence_notes, submitted_at, severity_level,
              case_status, assigned_officer, updates_json, updated_at
       FROM CybersecurityCases
       ORDER BY submitted_at DESC`
    )
    .all() as unknown as CyberCaseRow[];

  const cases = rows
    .map((row) => mapRowToCaseRecord(row, false))
    .filter((item) => {
      if (statusFilter !== 'ALL' && item.caseStatus !== statusFilter) return false;
      if (severityFilter !== 'ALL' && item.severityLevel !== severityFilter) return false;
      if (!search) return true;
      const haystack = [
        item.caseId,
        item.caseTitle,
        item.reporterName,
        item.reporterEmail,
        item.incidentType,
        item.severityLevel,
        item.caseStatus,
        item.assignedOfficer || '',
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(search);
    });

  return res.json({ cases });
});

// GET /api/cybersecurity-cases/admin/cases/:id — Full case detail with evidence (Admin only)
cybersecurityCasesRouter.get('/admin/cases/:id', (req: Request, res: Response) => {
  const session = requireAdminUser(req, res);
  if (!session) return;

  const lookupId = String(req.params.id || '').trim();
  const row = db
    .prepare(
      `SELECT id, case_id, user_id, reporter_name, reporter_email, case_title, incident_type, description,
              evidence_name, evidence_mime, evidence_size, evidence_data, evidence_notes, submitted_at,
              severity_level, case_status, assigned_officer, updates_json, updated_at
       FROM CybersecurityCases
       WHERE id = ? OR case_id = ?`
    )
    .get(lookupId, lookupId) as unknown as CyberCaseRow | undefined;

  if (!row) {
    return res.status(404).json({
      error: 'Cybersecurity case not found.',
      code: 'CASE_NOT_FOUND',
    });
  }

  return res.json({
    caseRecord: mapRowToCaseRecord(row, true),
  });
});

// PATCH /api/cybersecurity-cases/admin/cases/:id — Update status, assigned officer, & investigation update (Admin only)
cybersecurityCasesRouter.patch('/admin/cases/:id', (req: Request, res: Response) => {
  if (!verifyCsrfIfCookieAuth(req)) {
    return res.status(403).json({ error: 'Invalid request origin.', code: 'CSRF_BLOCKED' });
  }

  const session = requireAdminUser(req, res);
  if (!session) return;

  const lookupId = String(req.params.id || '').trim();
  const row = db
    .prepare(
      `SELECT id, case_id, user_id, reporter_name, reporter_email, case_title, incident_type, description,
              evidence_name, evidence_mime, evidence_size, evidence_data, evidence_notes, submitted_at,
              severity_level, case_status, assigned_officer, updates_json, updated_at
       FROM CybersecurityCases
       WHERE id = ? OR case_id = ?`
    )
    .get(lookupId, lookupId) as unknown as CyberCaseRow | undefined;

  if (!row) {
    return res.status(404).json({
      error: 'Cybersecurity case not found.',
      code: 'CASE_NOT_FOUND',
    });
  }

  const body = req.body ?? {};
  const nextStatus =
    typeof body.caseStatus === 'string' ? body.caseStatus.trim() : row.case_status;

  if (!VALID_STATUS_SET.has(nextStatus)) {
    return res.status(400).json({
      error:
        'Invalid case status. Allowed values: Submitted, Under Review, Investigation in Progress, Resolved, Rejected.',
      code: 'INVALID_CASE_STATUS',
    });
  }

  const hasAssignedOfficerInput = typeof body.assignedOfficer === 'string';
  const nextOfficer = hasAssignedOfficerInput
    ? redactSensitiveCredentials(body.assignedOfficer).slice(0, 100) || null
    : row.assigned_officer;

  const rawUpdateNote =
    typeof body.updateMessage === 'string'
      ? redactSensitiveCredentials(body.updateMessage).slice(0, 1500)
      : '';

  const statusChanged = nextStatus !== row.case_status;
  const officerChanged = (nextOfficer || '') !== (row.assigned_officer || '');

  if (!statusChanged && !officerChanged && !rawUpdateNote) {
    return res.status(400).json({
      error: 'No status change, officer assignment, or investigation update was provided.',
      code: 'NO_CHANGES',
    });
  }

  const existingUpdates = parseUpdatesJson(row.updates_json);
  const nowIso = new Date().toISOString();
  const actorName = session.displayName || session.email || 'Cybersecurity Administrator';

  const noteParts: string[] = [];
  if (statusChanged) {
    noteParts.push(`Status changed from "${row.case_status}" to "${nextStatus}".`);
  }
  if (officerChanged) {
    noteParts.push(
      nextOfficer ? `Assigned Officer: ${nextOfficer}.` : 'Assigned Officer cleared.'
    );
  }
  if (rawUpdateNote) {
    noteParts.push(rawUpdateNote);
  }

  const newUpdate: CybersecurityCaseUpdate = {
    id: `upd-${crypto.randomUUID()}`,
    status: nextStatus as CybersecurityCaseStatus,
    message: noteParts.join(' '),
    author: actorName,
    createdAt: nowIso,
  };

  const nextUpdates = [...existingUpdates, newUpdate];

  db.prepare(
    `UPDATE CybersecurityCases
     SET case_status = ?, assigned_officer = ?, updates_json = ?, updated_at = ?
     WHERE id = ?`
  ).run(nextStatus, nextOfficer, JSON.stringify(nextUpdates), nowIso, row.id);

  const updatedRow = db
    .prepare(
      `SELECT id, case_id, user_id, reporter_name, reporter_email, case_title, incident_type, description,
              evidence_name, evidence_mime, evidence_size, evidence_data, evidence_notes, submitted_at,
              severity_level, case_status, assigned_officer, updates_json, updated_at
       FROM CybersecurityCases
       WHERE id = ?`
    )
    .get(row.id) as unknown as CyberCaseRow;

  return res.json({
    caseRecord: mapRowToCaseRecord(updatedRow, true),
  });
});
