import express, { Request, Response } from 'express';
import crypto from 'crypto';
import path from 'path';
import {
  clearSessionCookie,
  createGuestSession,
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

const MAX_ATTACHMENT_BYTES = 2 * 1024 * 1024; // 2 MB

db.exec(`
  CREATE TABLE IF NOT EXISTS help_users (
    id TEXT PRIMARY KEY,
    email TEXT UNIQUE NOT NULL,
    display_name TEXT NOT NULL,
    password_hash TEXT NOT NULL,
    recovery_hash TEXT,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS complaints (
    id TEXT PRIMARY KEY,
    reference_id TEXT UNIQUE NOT NULL,
    user_id TEXT NOT NULL,
    title TEXT NOT NULL,
    category TEXT NOT NULL,
    description TEXT NOT NULL,
    attachment_name TEXT,
    attachment_mime TEXT,
    attachment_size INTEGER,
    attachment_data TEXT,
    status TEXT NOT NULL DEFAULT 'Submitted',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_complaints_user_created
    ON complaints(user_id, created_at DESC);

  CREATE TABLE IF NOT EXISTS reviews (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    author_label TEXT NOT NULL,
    rating INTEGER NOT NULL CHECK(rating >= 1 AND rating <= 5),
    review_text TEXT NOT NULL,
    suggestions TEXT,
    created_at TEXT NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_reviews_created
    ON reviews(created_at DESC);

  CREATE TABLE IF NOT EXISTS support_requests (
    id TEXT PRIMARY KEY,
    ticket_id TEXT UNIQUE NOT NULL,
    user_id TEXT NOT NULL,
    category TEXT NOT NULL,
    subject TEXT NOT NULL,
    description TEXT NOT NULL,
    contact_email TEXT,
    status TEXT NOT NULL DEFAULT 'Submitted',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_support_requests_user_created
    ON support_requests(user_id, created_at DESC);
`);

// Idempotent migration for existing SQLite databases missing recovery_hash or role
const userColumns = db.prepare('PRAGMA table_info(help_users)').all() as Array<{ name: string }>;
if (!userColumns.some((col) => col.name === 'recovery_hash')) {
  db.exec('ALTER TABLE help_users ADD COLUMN recovery_hash TEXT');
}
if (!userColumns.some((col) => col.name === 'role')) {
  db.exec("ALTER TABLE help_users ADD COLUMN role TEXT NOT NULL DEFAULT 'user'");
}

const authRateBuckets = new Map<string, { count: number; resetAt: number }>();

function checkAuthRateLimit(key: string, maxAttempts = 15, windowMs = 15 * 60 * 1000): boolean {
  const now = Date.now();
  const entry = authRateBuckets.get(key);
  if (!entry || now > entry.resetAt) {
    authRateBuckets.set(key, { count: 1, resetAt: now + windowMs });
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

export const VALID_COMPLAINT_CATEGORIES = new Set([
  'Phishing / Scam Incident',
  'UPI / Payment Fraud',
  'Account Security Concern',
  'Platform Bug / Error',
  'Privacy & Data Concern',
  'Other',
]);

export const VALID_COMPLAINT_STATUSES = new Set([
  'Submitted',
  'Under Review',
  'In Progress',
  'Resolved',
  'Rejected',
]);

export const VALID_SUPPORT_CATEGORIES = new Set([
  'Scam Guidance & Verification',
  'UPI / Payment Safety Help',
  'Account Recovery Support',
  'Technical / App Support',
  'General Inquiry',
]);

export const VALID_SUPPORT_STATUSES = new Set([
  'Submitted',
  'Under Review',
  'In Progress',
  'Resolved',
]);

const ALLOWED_ATTACHMENT_MIMES = new Set([
  'image/png',
  'image/jpeg',
  'image/webp',
  'application/pdf',
]);

function validateMagicBytes(buffer: Buffer, mimeType: string): boolean {
  if (buffer.length < 4) return false;
  if (mimeType === 'image/png') {
    return (
      buffer[0] === 0x89 &&
      buffer[1] === 0x50 &&
      buffer[2] === 0x4e &&
      buffer[3] === 0x47
    );
  }
  if (mimeType === 'image/jpeg') {
    return buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  }
  if (mimeType === 'image/webp') {
    return (
      buffer.length >= 12 &&
      buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
      buffer.subarray(8, 12).toString('ascii') === 'WEBP'
    );
  }
  if (mimeType === 'application/pdf') {
    return buffer.subarray(0, 5).toString('ascii') === '%PDF-';
  }
  return false;
}

function parseAttachmentPayload(attachment: unknown):
  | { ok: true; data: { name: string; mimeType: string; size: number; dataUrl: string } | null }
  | { ok: false; error: string } {
  if (attachment === undefined || attachment === null) {
    return { ok: true, data: null };
  }
  if (typeof attachment !== 'object') {
    return { ok: false, error: 'Invalid attachment format.' };
  }

  const raw = attachment as { name?: unknown; mimeType?: unknown; dataBase64?: unknown };
  const rawName = typeof raw.name === 'string' ? path.basename(raw.name.trim()) : 'attachment';
  const safeName = rawName.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 120) || 'attachment';

  const rawData = typeof raw.dataBase64 === 'string' ? raw.dataBase64.trim() : '';
  if (!rawData) {
    return { ok: false, error: 'Attachment payload is empty.' };
  }

  const dataUrlMatch = rawData.match(/^data:([^;,]+)(?:;[^,]*)?;base64,(.*)$/i);
  const detectedMime = dataUrlMatch ? dataUrlMatch[1].trim().toLowerCase() : '';
  const requestedMime =
    typeof raw.mimeType === 'string' ? raw.mimeType.split(';')[0].trim().toLowerCase() : '';
  const finalMime = (detectedMime || requestedMime).replace('image/jpg', 'image/jpeg');

  if (!ALLOWED_ATTACHMENT_MIMES.has(finalMime)) {
    return {
      ok: false,
      error: 'Unsupported attachment type. Allowed formats: PNG, JPEG, WebP, or PDF.',
    };
  }

  const base64Body = (dataUrlMatch ? dataUrlMatch[2] : rawData).replace(/\s+/g, '');
  if (!base64Body || !/^[A-Za-z0-9+/]+={0,2}$/.test(base64Body)) {
    return { ok: false, error: 'Attachment file encoding is invalid.' };
  }

  const buffer = Buffer.from(base64Body, 'base64');
  if (buffer.length === 0 || buffer.length > MAX_ATTACHMENT_BYTES) {
    return {
      ok: false,
      error: 'Attachment size must be greater than 0 bytes and at most 2 MB.',
    };
  }

  if (!validateMagicBytes(buffer, finalMime)) {
    return {
      ok: false,
      error: 'Attachment file contents do not match the declared file type (PNG, JPEG, WebP, or PDF).',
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

function generateReferenceId(prefix: 'CMP' | 'SUP'): string {
  const year = new Date().getFullYear();
  const token = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `${prefix}-${year}-${token}`;
}

function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) && email.length <= 160;
}

export const helpCenterRouter = express.Router();

// Ensure or inspect current Help Center user session
helpCenterRouter.get('/session', (req: Request, res: Response) => {
  const existing = extractSessionFromRequest(req);
  if (existing) {
    let resolvedRole: 'user' | 'admin' = existing.role === 'admin' ? 'admin' : 'user';
    if (existing.isAuthenticated) {
      const userRow = db
        .prepare('SELECT role FROM help_users WHERE id = ?')
        .get(existing.userId) as { role?: string } | undefined;
      if (userRow?.role === 'admin') {
        resolvedRole = 'admin';
      }
    }
    // Refresh token expiration cleanly
    const refreshed: SessionPayload = {
      ...existing,
      role: resolvedRole,
      exp: Date.now() + SESSION_TTL_MS,
    };
    const token = signSessionToken(refreshed);
    setSessionCookie(req, res, token);
    return res.json({
      session: {
        userId: refreshed.userId,
        isAuthenticated: refreshed.isAuthenticated,
        email: refreshed.email,
        displayName: refreshed.displayName,
        role: resolvedRole,
      },
      sessionToken: token,
    });
  }

  const created = createGuestSession(req, res);
  return res.json({
    session: {
      userId: created.payload.userId,
      isAuthenticated: false,
      displayName: created.payload.displayName,
    },
    sessionToken: created.token,
  });
});

// Register a Help Center / FinShield user account
helpCenterRouter.post('/auth/register', (req: Request, res: Response) => {
  if (!verifyCsrfIfCookieAuth(req)) {
    return res.status(403).json({ error: 'Invalid request origin.', code: 'CSRF_BLOCKED' });
  }

  const clientIp = getClientIp(req);
  if (!checkAuthRateLimit(`register:${clientIp}`, 20, 15 * 60 * 1000)) {
    return res.status(429).json({
      error: 'Too many registration attempts. Please wait a few minutes and try again.',
      code: 'RATE_LIMITED',
    });
  }

  const body = req.body ?? {};
  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
  const password = typeof body.password === 'string' ? body.password : '';
  const recoveryPhrase =
    typeof body.recoveryPhrase === 'string' ? body.recoveryPhrase.trim() : '';
  const displayName =
    typeof body.displayName === 'string' && body.displayName.trim()
      ? body.displayName.trim().slice(0, 60)
      : 'FinShield User';

  if (!isValidEmail(email)) {
    return res.status(400).json({ error: 'Please enter a valid email address.', code: 'INVALID_EMAIL' });
  }
  if (password.length < 8 || password.length > 128) {
    return res.status(400).json({
      error: 'Password must be between 8 and 128 characters.',
      code: 'INVALID_PASSWORD',
    });
  }
  if (recoveryPhrase && (recoveryPhrase.length < 4 || recoveryPhrase.length > 128)) {
    return res.status(400).json({
      error: 'Recovery passphrase must be between 4 and 128 characters.',
      code: 'INVALID_RECOVERY_PHRASE',
    });
  }

  const existing = db.prepare('SELECT id FROM help_users WHERE email = ?').get(email);
  if (existing) {
    return res.status(409).json({
      error: 'An account with this email already exists. Please sign in instead.',
      code: 'EMAIL_EXISTS',
    });
  }

  const userId = `usr_${crypto.randomUUID()}`;
  const nowIso = new Date().toISOString();
  const passwordHash = hashPassword(password);
  const recoveryHash = recoveryPhrase ? hashPassword(recoveryPhrase) : null;

  db.prepare(
    'INSERT INTO help_users (id, email, display_name, password_hash, recovery_hash, created_at) VALUES (?, ?, ?, ?, ?, ?)'
  ).run(userId, email, displayName, passwordHash, recoveryHash, nowIso);

  const payload: SessionPayload = {
    userId,
    isAuthenticated: true,
    email,
    displayName,
    role: 'user',
    exp: Date.now() + SESSION_TTL_MS,
  };
  const token = signSessionToken(payload);
  setSessionCookie(req, res, token);

  return res.status(201).json({
    session: {
      userId,
      isAuthenticated: true,
      email,
      displayName,
      role: 'user',
    },
    sessionToken: token,
  });
});

// Sign in to a Help Center / FinShield user account
helpCenterRouter.post('/auth/login', (req: Request, res: Response) => {
  if (!verifyCsrfIfCookieAuth(req)) {
    return res.status(403).json({ error: 'Invalid request origin.', code: 'CSRF_BLOCKED' });
  }

  const body = req.body ?? {};
  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
  const password = typeof body.password === 'string' ? body.password : '';
  const clientIp = getClientIp(req);

  if (!checkAuthRateLimit(`login:${clientIp}:${email}`, 25, 15 * 60 * 1000)) {
    return res.status(429).json({
      error: 'Too many sign-in attempts. Please wait a few minutes and try again.',
      code: 'RATE_LIMITED',
    });
  }

  if (!isValidEmail(email) || !password) {
    return res.status(400).json({
      error: 'Email and password are required.',
      code: 'INVALID_CREDENTIALS',
    });
  }

  const row = db
    .prepare('SELECT id, email, display_name, password_hash, role FROM help_users WHERE email = ?')
    .get(email) as
    | { id: string; email: string; display_name: string; password_hash: string; role?: string }
    | undefined;

  if (!row || !verifyPassword(password, row.password_hash)) {
    return res.status(401).json({
      error: 'Invalid email or password.',
      code: 'AUTH_FAILED',
    });
  }

  const resolvedRole: 'user' | 'admin' = row.role === 'admin' ? 'admin' : 'user';
  const payload: SessionPayload = {
    userId: row.id,
    isAuthenticated: true,
    email: row.email,
    displayName: row.display_name,
    role: resolvedRole,
    exp: Date.now() + SESSION_TTL_MS,
  };
  const token = signSessionToken(payload);
  setSessionCookie(req, res, token);

  return res.json({
    session: {
      userId: row.id,
      isAuthenticated: true,
      email: row.email,
      displayName: row.display_name,
      role: resolvedRole,
    },
    sessionToken: token,
  });
});

// Initiate Forgot Password flow (non-enumerating, no unauthenticated token exposure)
helpCenterRouter.post('/auth/forgot-password', (req: Request, res: Response) => {
  if (!verifyCsrfIfCookieAuth(req)) {
    return res.status(403).json({ error: 'Invalid request origin.', code: 'CSRF_BLOCKED' });
  }

  const body = req.body ?? {};
  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
  const clientIp = getClientIp(req);

  if (!checkAuthRateLimit(`forgot:${clientIp}`, 20, 15 * 60 * 1000)) {
    return res.status(429).json({
      error: 'Too many password reset requests. Please wait a few minutes.',
      code: 'RATE_LIMITED',
    });
  }

  if (!isValidEmail(email)) {
    return res.status(400).json({
      error: 'Please enter a valid email address.',
      code: 'INVALID_EMAIL',
    });
  }

  return res.json({
    ok: true,
    mode: 'recovery_phrase',
    message:
      'Automated email delivery is not configured in this local workspace. If an account exists with a Recovery Passphrase, verify it below to set a new password.',
  });
});

// Complete Password Reset using verified Recovery Passphrase
helpCenterRouter.post('/auth/reset-password', (req: Request, res: Response) => {
  if (!verifyCsrfIfCookieAuth(req)) {
    return res.status(403).json({ error: 'Invalid request origin.', code: 'CSRF_BLOCKED' });
  }

  const body = req.body ?? {};
  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
  const recoveryPhrase =
    typeof body.recoveryPhrase === 'string' ? body.recoveryPhrase.trim() : '';
  const newPassword = typeof body.newPassword === 'string' ? body.newPassword : '';
  const clientIp = getClientIp(req);

  if (!checkAuthRateLimit(`reset:${clientIp}:${email}`, 12, 15 * 60 * 1000)) {
    return res.status(429).json({
      error: 'Too many password reset attempts. Please try again later.',
      code: 'RATE_LIMITED',
    });
  }

  if (!isValidEmail(email)) {
    return res.status(400).json({ error: 'Please enter a valid email address.', code: 'INVALID_EMAIL' });
  }
  if (!recoveryPhrase || recoveryPhrase.length < 4) {
    return res.status(400).json({
      error: 'Recovery passphrase is required (minimum 4 characters).',
      code: 'INVALID_RECOVERY_PHRASE',
    });
  }
  if (newPassword.length < 8 || newPassword.length > 128) {
    return res.status(400).json({
      error: 'New password must be between 8 and 128 characters.',
      code: 'INVALID_PASSWORD',
    });
  }

  const row = db
    .prepare('SELECT id, recovery_hash FROM help_users WHERE email = ?')
    .get(email) as { id: string; recovery_hash: string | null } | undefined;

  if (!row || !row.recovery_hash || !verifyPassword(recoveryPhrase, row.recovery_hash)) {
    return res.status(400).json({
      error:
        'Unable to verify that email and recovery passphrase. If this account was created without a recovery passphrase, create a new account or sign in with your existing password.',
      code: 'RECOVERY_VERIFICATION_FAILED',
    });
  }

  const nextPasswordHash = hashPassword(newPassword);
  db.prepare('UPDATE help_users SET password_hash = ? WHERE id = ?').run(nextPasswordHash, row.id);

  return res.json({
    ok: true,
    message: 'Your password has been updated. Please sign in with your new password.',
  });
});

// Sign out and switch to a fresh isolated guest session
helpCenterRouter.post('/auth/logout', (req: Request, res: Response) => {
  if (!verifyCsrfIfCookieAuth(req)) {
    return res.status(403).json({ error: 'Invalid request origin.', code: 'CSRF_BLOCKED' });
  }
  clearSessionCookie(req, res);
  const created = createGuestSession(req, res);
  return res.json({
    session: {
      userId: created.payload.userId,
      isAuthenticated: false,
      displayName: created.payload.displayName,
    },
    sessionToken: created.token,
  });
});

function getSupabaseServerConfig(): { url: string; anonKey: string } | null {
  const rawUrl = (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '')
    .trim()
    .replace(/^["']|["']$/g, '')
    .trim();
  const rawKey = (process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY || '')
    .trim()
    .replace(/^["']|["']$/g, '')
    .trim();

  if (!rawUrl || !rawKey || rawKey.startsWith('sb_secret_')) {
    return null;
  }

  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return null;
    }
    const hostname = parsed.hostname.toLowerCase();
    const baseUrl =
      hostname.endsWith('.supabase.co') ||
      hostname.endsWith('.supabase.in') ||
      hostname.endsWith('.supabase.net')
        ? parsed.origin
        : rawUrl.replace(/\/(?:rest|auth|storage|realtime|functions|graphql)\/v\d+(?:\/.*)?$/i, '').replace(/\/+$/, '');
    return { url: baseUrl, anonKey: rawKey };
  } catch {
    return null;
  }
}

// Verify a real Supabase JWT with Supabase Auth and mint a matching FinShield Express session
helpCenterRouter.post('/auth/supabase-exchange', async (req: Request, res: Response) => {
  if (!verifyCsrfIfCookieAuth(req)) {
    return res.status(403).json({ error: 'Invalid request origin.', code: 'CSRF_BLOCKED' });
  }

  const supabaseCfg = getSupabaseServerConfig();
  if (!supabaseCfg) {
    return res.status(503).json({
      error: 'Supabase backend authentication configuration is missing.',
      code: 'SUPABASE_NOT_CONFIGURED',
    });
  }

  const authHeader = String(req.headers.authorization || '').trim();
  const bodyToken = typeof req.body?.accessToken === 'string' ? req.body.accessToken.trim() : '';
  const accessToken = authHeader.toLowerCase().startsWith('bearer ')
    ? authHeader.slice(7).trim()
    : bodyToken;

  if (!accessToken) {
    return res.status(401).json({
      error: 'Missing Supabase access token.',
      code: 'MISSING_SUPABASE_TOKEN',
    });
  }

  let verifiedUser: {
    id?: string;
    email?: string;
    user_metadata?: { display_name?: string; full_name?: string };
  } | null = null;

  try {
    const verifyRes = await fetch(`${supabaseCfg.url}/auth/v1/user`, {
      method: 'GET',
      headers: {
        apikey: supabaseCfg.anonKey,
        Authorization: `Bearer ${accessToken}`,
        Accept: 'application/json',
      },
    });
    if (!verifyRes.ok) {
      return res.status(401).json({
        error: 'Supabase session token is invalid or expired. Please sign in again.',
        code: 'INVALID_SUPABASE_TOKEN',
      });
    }
    verifiedUser = (await verifyRes.json()) as {
      id?: string;
      email?: string;
      user_metadata?: { display_name?: string; full_name?: string };
    };
  } catch {
    return res.status(502).json({
      error: 'Unable to verify Supabase session with authentication server.',
      code: 'SUPABASE_VERIFY_UNREACHABLE',
    });
  }

  const userId = typeof verifiedUser?.id === 'string' ? verifiedUser.id.trim() : '';
  const email = typeof verifiedUser?.email === 'string' ? verifiedUser.email.trim().toLowerCase() : '';
  if (!userId || !email) {
    return res.status(401).json({
      error: 'Supabase user verification returned an incomplete profile.',
      code: 'INVALID_SUPABASE_USER',
    });
  }

  const metaName =
    typeof verifiedUser?.user_metadata?.display_name === 'string'
      ? verifiedUser.user_metadata.display_name.trim()
      : typeof verifiedUser?.user_metadata?.full_name === 'string'
        ? verifiedUser.user_metadata.full_name.trim()
        : '';
  const displayName = (metaName || email.split('@')[0] || 'FinShield User').slice(0, 60);
  const nowIso = new Date().toISOString();

  let resolvedRole: 'user' | 'admin' = 'user';
  const byId = db
    .prepare('SELECT id, role FROM help_users WHERE id = ?')
    .get(userId) as { id: string; role?: string } | undefined;

  if (byId) {
    resolvedRole = byId.role === 'admin' ? 'admin' : 'user';
    db.prepare('UPDATE help_users SET email = ?, display_name = ? WHERE id = ?').run(
      email,
      displayName,
      userId
    );
  } else {
    const byEmail = db
      .prepare('SELECT id, role FROM help_users WHERE email = ?')
      .get(email) as { id: string; role?: string } | undefined;

    if (byEmail) {
      resolvedRole = byEmail.role === 'admin' ? 'admin' : 'user';
      db.prepare('UPDATE help_users SET id = ?, display_name = ? WHERE id = ?').run(
        userId,
        displayName,
        byEmail.id
      );
    } else {
      db.prepare(
        "INSERT INTO help_users (id, email, display_name, password_hash, recovery_hash, role, created_at) VALUES (?, ?, ?, '!supabase-auth!', NULL, 'user', ?)"
      ).run(userId, email, displayName, nowIso);
    }
  }

  const payload: SessionPayload = {
    userId,
    isAuthenticated: true,
    email,
    displayName,
    role: resolvedRole,
    exp: Date.now() + SESSION_TTL_MS,
  };
  const token = signSessionToken(payload);
  setSessionCookie(req, res, token);

  return res.json({
    session: {
      userId,
      isAuthenticated: true,
      email,
      displayName,
      role: resolvedRole,
    },
    sessionToken: token,
  });
});

// =============================================================================
// A. Complaints API (Private per-user access)
// =============================================================================
helpCenterRouter.get('/complaints', (req: Request, res: Response) => {
  const session = extractSessionFromRequest(req);
  if (!session) {
    return res.status(401).json({
      error: 'Active Help Center session required to view private complaints.',
      code: 'UNAUTHORIZED',
    });
  }

  const rows = db
    .prepare(
      `SELECT id, reference_id, title, category, description, attachment_name, attachment_mime, attachment_size, status, created_at, updated_at
       FROM complaints
       WHERE user_id = ?
       ORDER BY created_at DESC`
    )
    .all(session.userId) as Array<{
    id: string;
    reference_id: string;
    title: string;
    category: string;
    description: string;
    attachment_name: string | null;
    attachment_mime: string | null;
    attachment_size: number | null;
    status: string;
    created_at: string;
    updated_at: string;
  }>;

  return res.json({
    complaints: rows.map((r) => ({
      id: r.id,
      referenceId: r.reference_id,
      title: r.title,
      category: r.category,
      description: r.description,
      hasAttachment: Boolean(r.attachment_name),
      attachmentName: r.attachment_name || undefined,
      attachmentMime: r.attachment_mime || undefined,
      attachmentSize: r.attachment_size || undefined,
      status: r.status,
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    })),
  });
});

helpCenterRouter.get('/complaints/:id', (req: Request, res: Response) => {
  const session = extractSessionFromRequest(req);
  if (!session) {
    return res.status(401).json({
      error: 'Authentication required to inspect complaint records.',
      code: 'UNAUTHORIZED',
    });
  }

  const id = String(req.params.id || '').trim();
  const row = db
    .prepare(
      `SELECT id, reference_id, user_id, title, category, description, attachment_name, attachment_mime, attachment_size, attachment_data, status, created_at, updated_at
       FROM complaints
       WHERE id = ? OR reference_id = ?`
    )
    .get(id, id) as
    | {
        id: string;
        reference_id: string;
        user_id: string;
        title: string;
        category: string;
        description: string;
        attachment_name: string | null;
        attachment_mime: string | null;
        attachment_size: number | null;
        attachment_data: string | null;
        status: string;
        created_at: string;
        updated_at: string;
      }
    | undefined;

  if (!row) {
    return res.status(404).json({ error: 'Complaint record not found.', code: 'NOT_FOUND' });
  }

  if (row.user_id !== session.userId) {
    return res.status(403).json({
      error: 'Access denied: you can only view your own complaints.',
      code: 'FORBIDDEN',
    });
  }

  return res.json({
    complaint: {
      id: row.id,
      referenceId: row.reference_id,
      title: row.title,
      category: row.category,
      description: row.description,
      hasAttachment: Boolean(row.attachment_name),
      attachmentName: row.attachment_name || undefined,
      attachmentMime: row.attachment_mime || undefined,
      attachmentSize: row.attachment_size || undefined,
      attachmentDataUrl: row.attachment_data || undefined,
      status: row.status,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    },
  });
});

helpCenterRouter.post('/complaints', (req: Request, res: Response) => {
  if (!verifyCsrfIfCookieAuth(req)) {
    return res.status(403).json({ error: 'Invalid request origin.', code: 'CSRF_BLOCKED' });
  }

  const session = extractSessionFromRequest(req);
  if (!session) {
    return res.status(401).json({
      error: 'Active session required to submit a complaint.',
      code: 'UNAUTHORIZED',
    });
  }

  const body = req.body ?? {};
  const title = typeof body.title === 'string' ? body.title.trim() : '';
  const category = typeof body.category === 'string' ? body.category.trim() : '';
  const description = typeof body.description === 'string' ? body.description.trim() : '';

  if (title.length < 5 || title.length > 160) {
    return res.status(400).json({
      error: 'Complaint title must be between 5 and 160 characters.',
      code: 'INVALID_TITLE',
    });
  }
  if (!VALID_COMPLAINT_CATEGORIES.has(category)) {
    return res.status(400).json({
      error: 'Please select a valid complaint category.',
      code: 'INVALID_CATEGORY',
    });
  }
  if (description.length < 15 || description.length > 3000) {
    return res.status(400).json({
      error: 'Detailed description must be between 15 and 3,000 characters.',
      code: 'INVALID_DESCRIPTION',
    });
  }

  const attachmentRes = parseAttachmentPayload(body.attachment);
  if (attachmentRes.ok === false) {
    return res.status(400).json({
      error: attachmentRes.error,
      code: 'INVALID_ATTACHMENT',
    });
  }

  const id = crypto.randomUUID();
  const referenceId = generateReferenceId('CMP');
  const nowIso = new Date().toISOString();
  const att = attachmentRes.data;

  db.prepare(
    `INSERT INTO complaints (
       id, reference_id, user_id, title, category, description,
       attachment_name, attachment_mime, attachment_size, attachment_data,
       status, created_at, updated_at
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    referenceId,
    session.userId,
    title,
    category,
    description,
    att ? att.name : null,
    att ? att.mimeType : null,
    att ? att.size : null,
    att ? att.dataUrl : null,
    'Submitted',
    nowIso,
    nowIso
  );

  return res.status(201).json({
    complaint: {
      id,
      referenceId,
      title,
      category,
      description,
      hasAttachment: Boolean(att),
      attachmentName: att?.name,
      attachmentMime: att?.mimeType,
      attachmentSize: att?.size,
      status: 'Submitted',
      createdAt: nowIso,
      updatedAt: nowIso,
    },
  });
});

// =============================================================================
// B. Reviews & Feedback API (Public visibility without exposing private PII)
// =============================================================================
helpCenterRouter.get('/reviews', (_req: Request, res: Response) => {
  // Explicitly project ONLY non-PII public fields (never user_id or email)
  const rows = db
    .prepare(
      `SELECT id, author_label, rating, review_text, suggestions, created_at
       FROM reviews
       ORDER BY created_at DESC
       LIMIT 100`
    )
    .all() as Array<{
    id: string;
    author_label: string;
    rating: number;
    review_text: string;
    suggestions: string | null;
    created_at: string;
  }>;

  const statsRow = db
    .prepare('SELECT COUNT(*) as total, AVG(rating) as avg_rating FROM reviews')
    .get() as { total: number; avg_rating: number | null };

  return res.json({
    reviews: rows.map((r) => ({
      id: r.id,
      authorLabel: r.author_label,
      rating: r.rating,
      reviewText: r.review_text,
      suggestions: r.suggestions || undefined,
      createdAt: r.created_at,
    })),
    summary: {
      totalCount: Number(statsRow?.total || 0),
      averageRating:
        statsRow?.avg_rating !== null && statsRow?.avg_rating !== undefined
          ? Math.round(Number(statsRow.avg_rating) * 10) / 10
          : null,
    },
  });
});

helpCenterRouter.post('/reviews', (req: Request, res: Response) => {
  if (!verifyCsrfIfCookieAuth(req)) {
    return res.status(403).json({ error: 'Invalid request origin.', code: 'CSRF_BLOCKED' });
  }

  const session = extractSessionFromRequest(req);
  if (!session) {
    return res.status(401).json({
      error: 'Active session required to submit a review.',
      code: 'UNAUTHORIZED',
    });
  }

  const body = req.body ?? {};
  const ratingNum = Number(body.rating);
  const reviewText = typeof body.reviewText === 'string' ? body.reviewText.trim() : '';
  const suggestions = typeof body.suggestions === 'string' ? body.suggestions.trim() : '';
  const rawAlias = typeof body.authorLabel === 'string' ? body.authorLabel.trim() : '';

  if (!Number.isInteger(ratingNum) || ratingNum < 1 || ratingNum > 5) {
    return res.status(400).json({
      error: 'Please select a star rating between 1 and 5.',
      code: 'INVALID_RATING',
    });
  }
  if (reviewText.length < 5 || reviewText.length > 1500) {
    return res.status(400).json({
      error: 'Written review must be between 5 and 1,500 characters.',
      code: 'INVALID_REVIEW',
    });
  }
  if (suggestions.length > 1000) {
    return res.status(400).json({
      error: 'Suggestions must not exceed 1,000 characters.',
      code: 'SUGGESTIONS_TOO_LONG',
    });
  }

  // Strip email-like strings from public display label to guarantee no PII leakage
  const sanitizedAlias =
    rawAlias && !rawAlias.includes('@')
      ? rawAlias.slice(0, 40)
      : session.isAuthenticated && session.displayName && !session.displayName.includes('@')
        ? session.displayName.slice(0, 40)
        : 'FinShield User';

  const id = crypto.randomUUID();
  const nowIso = new Date().toISOString();

  db.prepare(
    `INSERT INTO reviews (id, user_id, author_label, rating, review_text, suggestions, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    session.userId,
    sanitizedAlias,
    ratingNum,
    reviewText,
    suggestions || null,
    nowIso
  );

  return res.status(201).json({
    review: {
      id,
      authorLabel: sanitizedAlias,
      rating: ratingNum,
      reviewText,
      suggestions: suggestions || undefined,
      createdAt: nowIso,
    },
  });
});

// =============================================================================
// C. Support Requests API (Private per-user access)
// =============================================================================
helpCenterRouter.get('/support-requests', (req: Request, res: Response) => {
  const session = extractSessionFromRequest(req);
  if (!session) {
    return res.status(401).json({
      error: 'Active Help Center session required to view your support requests.',
      code: 'UNAUTHORIZED',
    });
  }

  const rows = db
    .prepare(
      `SELECT id, ticket_id, category, subject, description, contact_email, status, created_at, updated_at
       FROM support_requests
       WHERE user_id = ?
       ORDER BY created_at DESC`
    )
    .all(session.userId) as Array<{
    id: string;
    ticket_id: string;
    category: string;
    subject: string;
    description: string;
    contact_email: string | null;
    status: string;
    created_at: string;
    updated_at: string;
  }>;

  return res.json({
    supportRequests: rows.map((r) => ({
      id: r.id,
      ticketId: r.ticket_id,
      category: r.category,
      subject: r.subject,
      description: r.description,
      contactEmail: r.contact_email || undefined,
      status: r.status,
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    })),
  });
});

helpCenterRouter.get('/support-requests/:id', (req: Request, res: Response) => {
  const session = extractSessionFromRequest(req);
  if (!session) {
    return res.status(401).json({
      error: 'Authentication required to inspect support request details.',
      code: 'UNAUTHORIZED',
    });
  }

  const id = String(req.params.id || '').trim();
  const row = db
    .prepare(
      `SELECT id, ticket_id, user_id, category, subject, description, contact_email, status, created_at, updated_at
       FROM support_requests
       WHERE id = ? OR ticket_id = ?`
    )
    .get(id, id) as
    | {
        id: string;
        ticket_id: string;
        user_id: string;
        category: string;
        subject: string;
        description: string;
        contact_email: string | null;
        status: string;
        created_at: string;
        updated_at: string;
      }
    | undefined;

  if (!row) {
    return res.status(404).json({ error: 'Support request not found.', code: 'NOT_FOUND' });
  }

  if (row.user_id !== session.userId) {
    return res.status(403).json({
      error: 'Access denied: you can only view your own support requests.',
      code: 'FORBIDDEN',
    });
  }

  return res.json({
    supportRequest: {
      id: row.id,
      ticketId: row.ticket_id,
      category: row.category,
      subject: row.subject,
      description: row.description,
      contactEmail: row.contact_email || undefined,
      status: row.status,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    },
  });
});

helpCenterRouter.post('/support-requests', (req: Request, res: Response) => {
  if (!verifyCsrfIfCookieAuth(req)) {
    return res.status(403).json({ error: 'Invalid request origin.', code: 'CSRF_BLOCKED' });
  }

  const session = extractSessionFromRequest(req);
  if (!session) {
    return res.status(401).json({
      error: 'Active session required to submit a help request.',
      code: 'UNAUTHORIZED',
    });
  }

  const body = req.body ?? {};
  const category = typeof body.category === 'string' ? body.category.trim() : '';
  const subject = typeof body.subject === 'string' ? body.subject.trim() : '';
  const description = typeof body.description === 'string' ? body.description.trim() : '';
  const contactEmail = typeof body.contactEmail === 'string' ? body.contactEmail.trim() : '';

  if (!VALID_SUPPORT_CATEGORIES.has(category)) {
    return res.status(400).json({
      error: 'Please select a valid help request category.',
      code: 'INVALID_CATEGORY',
    });
  }
  if (subject.length < 5 || subject.length > 160) {
    return res.status(400).json({
      error: 'Subject must be between 5 and 160 characters.',
      code: 'INVALID_SUBJECT',
    });
  }
  if (description.length < 15 || description.length > 3000) {
    return res.status(400).json({
      error: 'Description must be between 15 and 3,000 characters.',
      code: 'INVALID_DESCRIPTION',
    });
  }
  if (contactEmail && !isValidEmail(contactEmail)) {
    return res.status(400).json({
      error: 'Please enter a valid contact email address, or leave the field blank.',
      code: 'INVALID_EMAIL',
    });
  }

  const id = crypto.randomUUID();
  const ticketId = generateReferenceId('SUP');
  const nowIso = new Date().toISOString();

  db.prepare(
    `INSERT INTO support_requests (
       id, ticket_id, user_id, category, subject, description, contact_email, status, created_at, updated_at
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    ticketId,
    session.userId,
    category,
    subject,
    description,
    contactEmail || null,
    'Submitted',
    nowIso,
    nowIso
  );

  return res.status(201).json({
    supportRequest: {
      id,
      ticketId,
      category,
      subject,
      description,
      contactEmail: contactEmail || undefined,
      status: 'Submitted',
      createdAt: nowIso,
      updatedAt: nowIso,
    },
  });
});
