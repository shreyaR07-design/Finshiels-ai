import express, { Request, Response } from 'express';
import crypto from 'crypto';
import {
  GmailScanMessageInput,
  IntegrationConnectionStatus,
  IntegrationSourceId,
  ProtectionChannel,
  ProtectionDashboardState,
  ProtectionIntegrationState,
  ProtectionMasterStatus,
  ProtectionNotificationItem,
  ProtectionSettingsState,
  RealTimeThreatEvent,
  ThreatClassification,
} from '../types';
import { analyzeMessageHeuristically } from '../services/scamHeuristics';
import { scanUrlSafety } from '../services/urlEngine';
import {
  classifyRiskScore,
  evaluateDeterministicUpiRisk,
} from '../services/securePayRiskLogic';
import {
  db,
  requireSession,
  verifyCsrfIfCookieAuth,
} from './sessionAuth';

export const realTimeProtectionRouter = express.Router();

db.exec(`
  CREATE TABLE IF NOT EXISTS protection_settings (
    user_id TEXT PRIMARY KEY,
    master_status TEXT NOT NULL DEFAULT 'active',
    sms_enabled INTEGER NOT NULL DEFAULT 1,
    gmail_enabled INTEGER NOT NULL DEFAULT 1,
    whatsapp_enabled INTEGER NOT NULL DEFAULT 1,
    url_enabled INTEGER NOT NULL DEFAULT 1,
    upi_enabled INTEGER NOT NULL DEFAULT 1,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS protection_integrations (
    user_id TEXT NOT NULL,
    integration_id TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'not_connected',
    consent_granted INTEGER NOT NULL DEFAULT 0,
    account_label TEXT,
    token_hash TEXT,
    token_prefix TEXT,
    connected_at TEXT,
    last_heartbeat_at TEXT,
    last_event_at TEXT,
    events_processed INTEGER NOT NULL DEFAULT 0,
    updated_at TEXT NOT NULL,
    PRIMARY KEY (user_id, integration_id)
  );
  CREATE INDEX IF NOT EXISTS idx_prot_integrations_token ON protection_integrations(token_hash);

  CREATE TABLE IF NOT EXISTS protection_events (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    external_ref TEXT,
    channel TEXT NOT NULL,
    integration_source TEXT NOT NULL,
    sender_or_source TEXT NOT NULL,
    subject_or_target TEXT NOT NULL,
    content_snippet TEXT NOT NULL,
    classification TEXT NOT NULL,
    risk_score INTEGER NOT NULL,
    indicators_json TEXT NOT NULL,
    explanation TEXT NOT NULL,
    recommended_action TEXT NOT NULL,
    detected_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_prot_events_user ON protection_events(user_id, detected_at DESC);
  CREATE UNIQUE INDEX IF NOT EXISTS idx_prot_events_dedup
    ON protection_events(user_id, integration_source, external_ref)
    WHERE external_ref IS NOT NULL;

  CREATE TABLE IF NOT EXISTS protection_notifications (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    event_id TEXT,
    channel TEXT NOT NULL,
    classification TEXT NOT NULL,
    title TEXT NOT NULL,
    message TEXT NOT NULL,
    read INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_prot_notifications_user ON protection_notifications(user_id, created_at DESC);
`);

interface IntegrationDefinition {
  id: IntegrationSourceId;
  name: string;
  permissions: string[];
  channelsSupported: ProtectionChannel[];
}

const INTEGRATION_DEFINITIONS: IntegrationDefinition[] = [
  {
    id: 'android',
    name: 'Android Companion App',
    permissions: [
      'SMS Notification Screening (Opt-In)',
      'WhatsApp Notification Preview Analysis',
      'UPI Payment Alert Inspection (No PIN/OTP)',
    ],
    channelsSupported: ['sms', 'whatsapp', 'upi'],
  },
  {
    id: 'gmail',
    name: 'Gmail Workspace Monitor',
    permissions: ['https://www.googleapis.com/auth/gmail.readonly (Read-Only Metadata & Snippet)'],
    channelsSupported: ['gmail'],
  },
  {
    id: 'chrome',
    name: 'Chrome Browser Extension',
    permissions: ['Active Tab URL Safety Verification', 'Suspicious Redirect Blocking'],
    channelsSupported: ['browser_url'],
  },
  {
    id: 'browser_notifications',
    name: 'Instant Security Notifications',
    permissions: ['Web Notifications API (Threat Alert Dispatch)'],
    channelsSupported: ['sms', 'gmail', 'whatsapp', 'browser_url', 'upi'],
  },
];

const PROHIBITED_SENSITIVE_KEY_TOKENS = new Set([
  'pin',
  'upipin',
  'mpin',
  'atmpin',
  'otp',
  'onetimepassword',
  'password',
  'passcode',
  'bankpassword',
  'netbankingpassword',
  'cvv',
  'cvc',
  'cardnumber',
  'secretpin',
]);

function containsSensitiveCredentialField(value: unknown, depth = 0): string | null {
  if (depth > 5 || !value || typeof value !== 'object') return null;
  if (Array.isArray(value)) {
    for (const item of value) {
      const hit = containsSensitiveCredentialField(item, depth + 1);
      if (hit) return hit;
    }
    return null;
  }

  for (const [key, nested] of Object.entries(value as Record<string, unknown>)) {
    const normalizedKey = key.toLowerCase().replace(/[^a-z0-9]/g, '');
    if (PROHIBITED_SENSITIVE_KEY_TOKENS.has(normalizedKey)) {
      return key;
    }
    const nestedHit = containsSensitiveCredentialField(nested, depth + 1);
    if (nestedHit) return nestedHit;
  }
  return null;
}

export function rejectSensitivePayloads(req: Request, res: Response): boolean {
  const prohibitedField = containsSensitiveCredentialField(req.body);
  if (prohibitedField) {
    res.status(400).json({
      error: `Prohibited credential field "${prohibitedField}" rejected. FinShield never requests or stores bank passwords, UPI PINs, CVVs, or OTPs.`,
      code: 'SENSITIVE_DATA_NOT_ALLOWED',
    });
    return true;
  }
  return false;
}

export function sha256Hex(raw: string): string {
  return crypto.createHash('sha256').update(raw).digest('hex');
}

export function ensureUserProtectionRows(userId: string): void {
  const nowIso = new Date().toISOString();
  db.prepare(`
    INSERT OR IGNORE INTO protection_settings (
      user_id, master_status, sms_enabled, gmail_enabled, whatsapp_enabled, url_enabled, upi_enabled, updated_at
    ) VALUES (?, 'active', 1, 1, 1, 1, 1, ?)
  `).run(userId, nowIso);

  const insertIntegration = db.prepare(`
    INSERT OR IGNORE INTO protection_integrations (
      user_id, integration_id, status, consent_granted, events_processed, updated_at
    ) VALUES (?, ?, 'not_connected', 0, 0, ?)
  `);

  for (const def of INTEGRATION_DEFINITIONS) {
    insertIntegration.run(userId, def.id, nowIso);
  }
}

export function readSettings(userId: string): ProtectionSettingsState {
  ensureUserProtectionRows(userId);
  const row = db
    .prepare(
      `SELECT master_status, sms_enabled, gmail_enabled, whatsapp_enabled, url_enabled, upi_enabled, updated_at
       FROM protection_settings WHERE user_id = ?`
    )
    .get(userId) as
    | {
        master_status: string;
        sms_enabled: number;
        gmail_enabled: number;
        whatsapp_enabled: number;
        url_enabled: number;
        upi_enabled: number;
        updated_at: string;
      }
    | undefined;

  return {
    masterStatus: row?.master_status === 'paused' ? 'paused' : 'active',
    smsEnabled: Boolean(row?.sms_enabled ?? 1),
    gmailEnabled: Boolean(row?.gmail_enabled ?? 1),
    whatsappEnabled: Boolean(row?.whatsapp_enabled ?? 1),
    urlEnabled: Boolean(row?.url_enabled ?? 1),
    upiEnabled: Boolean(row?.upi_enabled ?? 1),
    updatedAt: row?.updated_at || new Date().toISOString(),
  };
}

function readIntegrations(
  userId: string,
  masterStatus: ProtectionMasterStatus
): ProtectionIntegrationState[] {
  ensureUserProtectionRows(userId);
  const rows = db
    .prepare(
      `SELECT integration_id, status, consent_granted, account_label, token_prefix,
              connected_at, last_heartbeat_at, last_event_at, events_processed
       FROM protection_integrations WHERE user_id = ?`
    )
    .all(userId) as Array<{
    integration_id: string;
    status: string;
    consent_granted: number;
    account_label: string | null;
    token_prefix: string | null;
    connected_at: string | null;
    last_heartbeat_at: string | null;
    last_event_at: string | null;
    events_processed: number;
  }>;

  const rowMap = new Map(rows.map((r) => [r.integration_id, r]));

  return INTEGRATION_DEFINITIONS.map((def) => {
    const row = rowMap.get(def.id);
    const rawStatus = (row?.status || 'not_connected') as IntegrationConnectionStatus;
    const effectiveStatus: IntegrationConnectionStatus =
      rawStatus === 'connected' && masterStatus === 'paused' ? 'paused' : rawStatus;

    return {
      id: def.id,
      name: def.name,
      status: effectiveStatus,
      consentGranted: Boolean(row?.consent_granted),
      permissions: def.permissions,
      channelsSupported: def.channelsSupported,
      ...(row?.account_label ? { accountLabel: row.account_label } : {}),
      ...(row?.token_prefix ? { tokenPrefix: row.token_prefix } : {}),
      ...(row?.connected_at ? { connectedAt: row.connected_at } : {}),
      ...(row?.last_heartbeat_at ? { lastHeartbeatAt: row.last_heartbeat_at } : {}),
      ...(row?.last_event_at ? { lastEventAt: row.last_event_at } : {}),
      eventsProcessed: Number(row?.events_processed || 0),
    };
  });
}

function readDashboardState(userId: string): ProtectionDashboardState {
  const settings = readSettings(userId);
  const integrations = readIntegrations(userId, settings.masterStatus);

  const eventRows = db
    .prepare(
      `SELECT id, channel, integration_source, sender_or_source, subject_or_target,
              content_snippet, classification, risk_score, indicators_json,
              explanation, recommended_action, detected_at
       FROM protection_events
       WHERE user_id = ?
       ORDER BY detected_at DESC
       LIMIT 60`
    )
    .all(userId) as Array<{
    id: string;
    channel: ProtectionChannel;
    integration_source: IntegrationSourceId;
    sender_or_source: string;
    subject_or_target: string;
    content_snippet: string;
    classification: ThreatClassification;
    risk_score: number;
    indicators_json: string;
    explanation: string;
    recommended_action: string;
    detected_at: string;
  }>;

  const recentEvents: RealTimeThreatEvent[] = eventRows.map((row) => {
    let indicators: string[] = [];
    try {
      const parsed = JSON.parse(row.indicators_json);
      if (Array.isArray(parsed)) {
        indicators = parsed.filter((x) => typeof x === 'string');
      }
    } catch {
      indicators = [];
    }
    return {
      id: row.id,
      channel: row.channel,
      integrationSource: row.integration_source,
      senderOrSource: row.sender_or_source,
      subjectOrTarget: row.subject_or_target,
      contentSnippet: row.content_snippet,
      classification: row.classification,
      riskScore: row.risk_score,
      indicators,
      explanation: row.explanation,
      recommendedAction: row.recommended_action,
      detectedAt: row.detected_at,
    };
  });

  const notifRows = db
    .prepare(
      `SELECT id, event_id, channel, classification, title, message, read, created_at
       FROM protection_notifications
       WHERE user_id = ?
       ORDER BY created_at DESC
       LIMIT 50`
    )
    .all(userId) as Array<{
    id: string;
    event_id: string | null;
    channel: ProtectionChannel;
    classification: ThreatClassification;
    title: string;
    message: string;
    read: number;
    created_at: string;
  }>;

  const notifications: ProtectionNotificationItem[] = notifRows.map((row) => ({
    id: row.id,
    ...(row.event_id ? { eventId: row.event_id } : {}),
    channel: row.channel,
    classification: row.classification,
    title: row.title,
    message: row.message,
    read: Boolean(row.read),
    createdAt: row.created_at,
  }));

  const statsRow = db
    .prepare(
      `SELECT
         COUNT(*) as total_scanned,
         SUM(CASE WHEN classification = 'Safe' THEN 1 ELSE 0 END) as safe_count,
         SUM(CASE WHEN classification = 'Suspicious' THEN 1 ELSE 0 END) as suspicious_count,
         SUM(CASE WHEN classification = 'High Risk' THEN 1 ELSE 0 END) as high_risk_count
       FROM protection_events WHERE user_id = ?`
    )
    .get(userId) as
    | {
        total_scanned: number;
        safe_count: number | null;
        suspicious_count: number | null;
        high_risk_count: number | null;
      }
    | undefined;

  const unreadNotifications = notifications.filter((n) => !n.read).length;

  return {
    settings,
    integrations,
    recentEvents,
    notifications,
    stats: {
      totalScanned: Number(statsRow?.total_scanned || 0),
      safeCount: Number(statsRow?.safe_count || 0),
      suspiciousCount: Number(statsRow?.suspicious_count || 0),
      highRiskCount: Number(statsRow?.high_risk_count || 0),
      unreadNotifications,
    },
  };
}

export function recordProtectionEventAndAlert(params: {
  userId: string;
  externalRef?: string;
  channel: ProtectionChannel;
  integrationSource: IntegrationSourceId;
  senderOrSource: string;
  subjectOrTarget: string;
  contentSnippet: string;
  classification: ThreatClassification;
  riskScore: number;
  indicators: string[];
  explanation: string;
  recommendedAction: string;
}): { event: RealTimeThreatEvent; notification: ProtectionNotificationItem | null; deduplicated: boolean } {
  const nowIso = new Date().toISOString();

  if (params.externalRef) {
    const existing = db
      .prepare(
        `SELECT id, channel, integration_source, sender_or_source, subject_or_target,
                content_snippet, classification, risk_score, indicators_json,
                explanation, recommended_action, detected_at
         FROM protection_events
         WHERE user_id = ? AND integration_source = ? AND external_ref = ?`
      )
      .get(params.userId, params.integrationSource, params.externalRef) as any;

    if (existing) {
      return {
        event: {
          id: existing.id,
          channel: existing.channel,
          integrationSource: existing.integration_source,
          senderOrSource: existing.sender_or_source,
          subjectOrTarget: existing.subject_or_target,
          contentSnippet: existing.content_snippet,
          classification: existing.classification,
          riskScore: existing.risk_score,
          indicators: JSON.parse(existing.indicators_json || '[]'),
          explanation: existing.explanation,
          recommendedAction: existing.recommended_action,
          detectedAt: existing.detected_at,
        },
        notification: null,
        deduplicated: true,
      };
    }
  }

  const eventId = `rtp_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
  const indicatorsSlice = params.indicators.slice(0, 8);

  db.prepare(
    `INSERT INTO protection_events (
      id, user_id, external_ref, channel, integration_source, sender_or_source,
      subject_or_target, content_snippet, classification, risk_score,
      indicators_json, explanation, recommended_action, detected_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    eventId,
    params.userId,
    params.externalRef || null,
    params.channel,
    params.integrationSource,
    params.senderOrSource.slice(0, 200),
    params.subjectOrTarget.slice(0, 240),
    params.contentSnippet.slice(0, 600),
    params.classification,
    Math.max(0, Math.min(100, Math.round(params.riskScore))),
    JSON.stringify(indicatorsSlice),
    params.explanation.slice(0, 600),
    params.recommendedAction.slice(0, 400),
    nowIso
  );

  db.prepare(
    `UPDATE protection_integrations
     SET events_processed = events_processed + 1,
         last_event_at = ?,
         updated_at = ?
     WHERE user_id = ? AND integration_id = ?`
  ).run(nowIso, nowIso, params.userId, params.integrationSource);

  const event: RealTimeThreatEvent = {
    id: eventId,
    channel: params.channel,
    integrationSource: params.integrationSource,
    senderOrSource: params.senderOrSource.slice(0, 200),
    subjectOrTarget: params.subjectOrTarget.slice(0, 240),
    contentSnippet: params.contentSnippet.slice(0, 600),
    classification: params.classification,
    riskScore: Math.max(0, Math.min(100, Math.round(params.riskScore))),
    indicators: indicatorsSlice,
    explanation: params.explanation.slice(0, 600),
    recommendedAction: params.recommendedAction.slice(0, 400),
    detectedAt: nowIso,
  };

  let notification: ProtectionNotificationItem | null = null;
  if (params.classification === 'Suspicious' || params.classification === 'High Risk') {
    const notifId = `rtn_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
    const channelNames: Record<ProtectionChannel, string> = {
      sms: 'SMS Threat Guard',
      gmail: 'Gmail Phishing Guard',
      whatsapp: 'WhatsApp Message Guard',
      browser_url: 'Browser URL Guard',
      upi: 'UPI Transaction Guard',
    };
    const title = `${params.classification} Alert · ${channelNames[params.channel]}`;
    const message = `${params.subjectOrTarget.slice(0, 110)} (${event.riskScore}/100) — ${params.explanation.slice(0, 160)}`;

    db.prepare(
      `INSERT INTO protection_notifications (
        id, user_id, event_id, channel, classification, title, message, read, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?)`
    ).run(
      notifId,
      params.userId,
      eventId,
      params.channel,
      params.classification,
      title,
      message,
      nowIso
    );

    notification = {
      id: notifId,
      eventId,
      channel: params.channel,
      classification: params.classification,
      title,
      message,
      read: false,
      createdAt: nowIso,
    };
  }

  return { event, notification, deduplicated: false };
}

function classifyUrlOutcome(urlInput: string): {
  valid: boolean;
  error?: string;
  classification: ThreatClassification;
  riskScore: number;
  domain: string;
  indicators: string[];
  explanation: string;
  recommendedAction: string;
} {
  const outcome = scanUrlSafety(urlInput);
  if (!outcome.valid || !outcome.result) {
    return {
      valid: false,
      error: outcome.error || 'Invalid URL payload.',
      classification: 'Suspicious',
      riskScore: 45,
      domain: urlInput,
      indicators: ['Malformed URL'],
      explanation: outcome.error || 'URL could not be parsed cleanly.',
      recommendedAction: 'Avoid visiting unverified links.',
    };
  }

  const res = outcome.result;
  const classification: ThreatClassification =
    res.riskScore >= 70 || res.riskCategory === 'Critical' || res.riskCategory === 'High'
      ? 'High Risk'
      : res.riskScore >= 30 || res.riskCategory === 'Medium'
        ? 'Suspicious'
        : 'Safe';

  const nonSafeIndicators = res.indicators
    .filter((i) => i.level !== 'safe')
    .map((i) => i.name);

  return {
    valid: true,
    classification,
    riskScore: res.riskScore,
    domain: res.domain,
    indicators:
      nonSafeIndicators.length > 0
        ? nonSafeIndicators
        : ['HTTPS / Baseline Reputation Verified'],
    explanation:
      nonSafeIndicators.length > 0
        ? `URL safety scan flagged ${nonSafeIndicators.join(', ')} on ${res.domain}.`
        : `No malicious patterns detected on ${res.domain}.`,
    recommendedAction:
      res.recommendedActions[0] ||
      (classification === 'Safe'
        ? 'Safe to browse with standard caution.'
        : 'Do not enter credentials or payment details on this site.'),
  };
}

function resolveCompanionToken(req: Request): {
  userId: string;
  integrationId: 'android' | 'chrome';
} | null {
  const auth = req.headers.authorization;
  if (typeof auth !== 'string' || !auth.toLowerCase().startsWith('bearer ')) {
    return null;
  }
  const rawToken = auth.slice(7).trim();
  if (!rawToken || rawToken.length < 16) return null;

  const tokenHash = sha256Hex(rawToken);
  const row = db
    .prepare(
      `SELECT user_id, integration_id
       FROM protection_integrations
       WHERE token_hash = ? AND integration_id IN ('android', 'chrome')`
    )
    .get(tokenHash) as
    | { user_id: string; integration_id: 'android' | 'chrome' }
    | undefined;

  if (!row) return null;
  return { userId: row.user_id, integrationId: row.integration_id };
}

// =============================================================================
// User Session-Authenticated Dashboard Routes
// =============================================================================

realTimeProtectionRouter.get('/state', (req: Request, res: Response) => {
  const session = requireSession(req, res);
  if (!session) return;
  return res.json(readDashboardState(session.userId));
});

realTimeProtectionRouter.post('/status', (req: Request, res: Response) => {
  if (!verifyCsrfIfCookieAuth(req)) {
    return res.status(401).json({ error: 'Invalid session request origin.', code: 'CSRF_INVALID' });
  }
  const session = requireSession(req, res);
  if (!session) return;
  if (rejectSensitivePayloads(req, res)) return;

  ensureUserProtectionRows(session.userId);
  const current = readSettings(session.userId);
  const body = req.body ?? {};

  const nextMaster: ProtectionMasterStatus =
    body.masterStatus === 'paused'
      ? 'paused'
      : body.masterStatus === 'active'
        ? 'active'
        : current.masterStatus;

  const nextSms = typeof body.smsEnabled === 'boolean' ? body.smsEnabled : current.smsEnabled;
  const nextGmail = typeof body.gmailEnabled === 'boolean' ? body.gmailEnabled : current.gmailEnabled;
  const nextWhatsapp =
    typeof body.whatsappEnabled === 'boolean' ? body.whatsappEnabled : current.whatsappEnabled;
  const nextUrl = typeof body.urlEnabled === 'boolean' ? body.urlEnabled : current.urlEnabled;
  const nextUpi = typeof body.upiEnabled === 'boolean' ? body.upiEnabled : current.upiEnabled;
  const nowIso = new Date().toISOString();

  db.prepare(
    `UPDATE protection_settings
     SET master_status = ?, sms_enabled = ?, gmail_enabled = ?,
         whatsapp_enabled = ?, url_enabled = ?, upi_enabled = ?, updated_at = ?
     WHERE user_id = ?`
  ).run(
    nextMaster,
    nextSms ? 1 : 0,
    nextGmail ? 1 : 0,
    nextWhatsapp ? 1 : 0,
    nextUrl ? 1 : 0,
    nextUpi ? 1 : 0,
    nowIso,
    session.userId
  );

  return res.json(readDashboardState(session.userId));
});

realTimeProtectionRouter.post('/integrations/:id/pair', (req: Request, res: Response) => {
  if (!verifyCsrfIfCookieAuth(req)) {
    return res.status(401).json({ error: 'Invalid session request origin.', code: 'CSRF_INVALID' });
  }
  const session = requireSession(req, res);
  if (!session) return;
  if (rejectSensitivePayloads(req, res)) return;

  const integrationId = String(req.params.id || '').trim() as IntegrationSourceId;
  if (integrationId !== 'android' && integrationId !== 'chrome') {
    return res.status(400).json({
      error: 'Pairing tokens are only issued for Android Companion and Chrome Extension integrations.',
      code: 'INVALID_INTEGRATION',
    });
  }

  ensureUserProtectionRows(session.userId);
  const consentGranted = Boolean(req.body?.consentGranted ?? true);
  if (!consentGranted) {
    return res.status(400).json({
      error: 'Explicit user consent is required before generating a companion pairing key.',
      code: 'CONSENT_REQUIRED',
    });
  }

  const rawToken = `fs_rt_${integrationId}_${crypto.randomBytes(18).toString('hex')}`;
  const tokenHash = sha256Hex(rawToken);
  const tokenPrefix = rawToken.slice(0, 18) + '...';
  const nowIso = new Date().toISOString();

  // Truthfulness guarantee: pairing key issuance leaves status as 'not_connected'
  // until the companion app/extension calls /companion/heartbeat or /ingest/*.
  db.prepare(
    `UPDATE protection_integrations
     SET status = 'not_connected',
         consent_granted = 1,
         token_hash = ?,
         token_prefix = ?,
         account_label = ?,
         connected_at = NULL,
         last_heartbeat_at = NULL,
         updated_at = ?
     WHERE user_id = ? AND integration_id = ?`
  ).run(
    tokenHash,
    tokenPrefix,
    integrationId === 'android'
      ? 'Awaiting Android Companion Handshake'
      : 'Awaiting Chrome Extension Handshake',
    nowIso,
    session.userId,
    integrationId
  );

  return res.json({
    pairingToken: rawToken,
    tokenPrefix,
    integrationId,
    state: readDashboardState(session.userId),
  });
});

realTimeProtectionRouter.post('/integrations/gmail/connect', (req: Request, res: Response) => {
  if (!verifyCsrfIfCookieAuth(req)) {
    return res.status(401).json({ error: 'Invalid session request origin.', code: 'CSRF_INVALID' });
  }
  const session = requireSession(req, res);
  if (!session) return;
  if (rejectSensitivePayloads(req, res)) return;

  const emailAddress =
    typeof req.body?.emailAddress === 'string' && req.body.emailAddress.trim()
      ? req.body.emailAddress.trim().slice(0, 160)
      : '';

  if (!emailAddress || !emailAddress.includes('@')) {
    return res.status(400).json({
      error: 'Verified Gmail address from Google OAuth is required.',
      code: 'GMAIL_VERIFICATION_REQUIRED',
    });
  }

  ensureUserProtectionRows(session.userId);
  const nowIso = new Date().toISOString();

  db.prepare(
    `UPDATE protection_integrations
     SET status = 'connected',
         consent_granted = 1,
         account_label = ?,
         connected_at = COALESCE(connected_at, ?),
         last_heartbeat_at = ?,
         updated_at = ?
     WHERE user_id = ? AND integration_id = 'gmail'`
  ).run(emailAddress, nowIso, nowIso, nowIso, session.userId);

  return res.json(readDashboardState(session.userId));
});

realTimeProtectionRouter.post(
  '/integrations/browser_notifications/status',
  (req: Request, res: Response) => {
    if (!verifyCsrfIfCookieAuth(req)) {
      return res.status(401).json({ error: 'Invalid session request origin.', code: 'CSRF_INVALID' });
    }
    const session = requireSession(req, res);
    if (!session) return;
    if (rejectSensitivePayloads(req, res)) return;

    const permission = String(req.body?.permission || '').trim();
    const mappedStatus: IntegrationConnectionStatus =
      permission === 'granted'
        ? 'connected'
        : permission === 'denied'
          ? 'permission_denied'
          : 'not_connected';

    ensureUserProtectionRows(session.userId);
    const nowIso = new Date().toISOString();

    db.prepare(
      `UPDATE protection_integrations
       SET status = ?,
           consent_granted = ?,
           account_label = ?,
           connected_at = CASE WHEN ? = 'connected' THEN COALESCE(connected_at, ?) ELSE NULL END,
           last_heartbeat_at = CASE WHEN ? = 'connected' THEN ? ELSE NULL END,
           updated_at = ?
       WHERE user_id = ? AND integration_id = 'browser_notifications'`
    ).run(
      mappedStatus,
      permission === 'granted' ? 1 : 0,
      permission === 'granted'
        ? 'Browser Web Notifications Enabled'
        : permission === 'denied'
          ? 'Blocked in Browser Settings'
          : 'Not Enabled',
      mappedStatus,
      nowIso,
      mappedStatus,
      nowIso,
      nowIso,
      session.userId
    );

    return res.json(readDashboardState(session.userId));
  }
);

realTimeProtectionRouter.post('/integrations/:id/disconnect', (req: Request, res: Response) => {
  if (!verifyCsrfIfCookieAuth(req)) {
    return res.status(401).json({ error: 'Invalid session request origin.', code: 'CSRF_INVALID' });
  }
  const session = requireSession(req, res);
  if (!session) return;

  const integrationId = String(req.params.id || '').trim() as IntegrationSourceId;
  const isKnown = INTEGRATION_DEFINITIONS.some((d) => d.id === integrationId);
  if (!isKnown) {
    return res.status(400).json({ error: 'Unknown integration source.', code: 'INVALID_INTEGRATION' });
  }

  ensureUserProtectionRows(session.userId);
  const nowIso = new Date().toISOString();

  db.prepare(
    `UPDATE protection_integrations
     SET status = 'not_connected',
         consent_granted = 0,
         account_label = NULL,
         token_hash = NULL,
         token_prefix = NULL,
         connected_at = NULL,
         last_heartbeat_at = NULL,
         updated_at = ?
     WHERE user_id = ? AND integration_id = ?`
  ).run(nowIso, session.userId, integrationId);

  if (integrationId === 'android') {
    try {
      db.prepare(
        `UPDATE android_devices
         SET status = 'disconnected',
             revoked_at = COALESCE(revoked_at, ?),
             updated_at = ?
         WHERE user_id = ? AND revoked_at IS NULL`
      ).run(nowIso, nowIso, session.userId);
    } catch {
      // android_devices table may not be initialized if router hasn't loaded yet
    }
  }

  return res.json(readDashboardState(session.userId));
});

realTimeProtectionRouter.post('/scan-gmail', (req: Request, res: Response) => {
  if (!verifyCsrfIfCookieAuth(req)) {
    return res.status(401).json({ error: 'Invalid session request origin.', code: 'CSRF_INVALID' });
  }
  const session = requireSession(req, res);
  if (!session) return;
  if (rejectSensitivePayloads(req, res)) return;

  const settings = readSettings(session.userId);
  if (settings.masterStatus === 'paused') {
    return res.status(409).json({
      error: 'Real-Time Protection is currently paused. Resume protection to scan Gmail messages.',
      code: 'PROTECTION_PAUSED',
    });
  }
  if (!settings.gmailEnabled) {
    return res.status(409).json({
      error: 'Gmail phishing monitoring toggle is disabled.',
      code: 'CHANNEL_DISABLED',
    });
  }

  const gmailRow = db
    .prepare(
      `SELECT status FROM protection_integrations WHERE user_id = ? AND integration_id = 'gmail'`
    )
    .get(session.userId) as { status: string } | undefined;

  if (gmailRow?.status !== 'connected') {
    return res.status(400).json({
      error: 'Gmail integration is not connected.',
      code: 'GMAIL_NOT_CONNECTED',
    });
  }

  const rawMessages = Array.isArray(req.body?.messages) ? (req.body.messages as GmailScanMessageInput[]) : [];
  if (rawMessages.length === 0) {
    return res.json({
      scannedCount: 0,
      newEvents: [],
      newNotifications: [],
      state: readDashboardState(session.userId),
    });
  }

  const newEvents: RealTimeThreatEvent[] = [];
  const newNotifications: ProtectionNotificationItem[] = [];
  const nowIso = new Date().toISOString();

  db.prepare(
    `UPDATE protection_integrations SET last_heartbeat_at = ?, updated_at = ? WHERE user_id = ? AND integration_id = 'gmail'`
  ).run(nowIso, nowIso, session.userId);

  for (const msg of rawMessages.slice(0, 15)) {
    const messageId = typeof msg?.messageId === 'string' ? msg.messageId.trim().slice(0, 120) : '';
    const from = typeof msg?.from === 'string' ? msg.from.trim().slice(0, 200) : 'Unknown Sender';
    const subject = typeof msg?.subject === 'string' ? msg.subject.trim().slice(0, 240) : '(No Subject)';
    const snippet = typeof msg?.snippet === 'string' ? msg.snippet.trim().slice(0, 600) : '';
    const urls = Array.isArray(msg?.urls) ? msg.urls.filter((u) => typeof u === 'string').slice(0, 5) : [];

    const combinedText = [`Subject: ${subject}`, `From: ${from}`, snippet, ...urls]
      .filter(Boolean)
      .join('\n');

    const heuristicResult = analyzeMessageHeuristically(combinedText, {
      channel: 'Gmail',
    });

    let highestScore = heuristicResult.riskScore;
    let classification: ThreatClassification = heuristicResult.classification;
    const indicatorNames = heuristicResult.detectedIndicators.map(
      (i) => `${i.category}: ${i.flaggedText}`
    );

    for (const url of urls) {
      const urlCheck = classifyUrlOutcome(url);
      if (urlCheck.valid && urlCheck.riskScore > highestScore) {
        highestScore = urlCheck.riskScore;
      }
      if (urlCheck.valid && urlCheck.classification !== 'Safe') {
        indicatorNames.push(`Link (${urlCheck.domain}): ${urlCheck.indicators[0]}`);
        if (urlCheck.classification === 'High Risk') {
          classification = 'High Risk';
        } else if (classification === 'Safe') {
          classification = 'Suspicious';
        }
      }
    }

    const persisted = recordProtectionEventAndAlert({
      userId: session.userId,
      externalRef: messageId || undefined,
      channel: 'gmail',
      integrationSource: 'gmail',
      senderOrSource: from,
      subjectOrTarget: subject,
      contentSnippet: snippet || '(Empty preview)',
      classification,
      riskScore: highestScore,
      indicators:
        indicatorNames.length > 0 ? indicatorNames : ['No phishing markers detected'],
      explanation: heuristicResult.summary,
      recommendedAction:
        heuristicResult.recommendedActions[0] ||
        'Verify sender domain before clicking links or replying.',
    });

    if (!persisted.deduplicated) {
      newEvents.push(persisted.event);
      if (persisted.notification) {
        newNotifications.push(persisted.notification);
      }
    }
  }

  return res.json({
    scannedCount: newEvents.length,
    newEvents,
    newNotifications,
    state: readDashboardState(session.userId),
  });
});

realTimeProtectionRouter.post('/notifications/ack', (req: Request, res: Response) => {
  if (!verifyCsrfIfCookieAuth(req)) {
    return res.status(401).json({ error: 'Invalid session request origin.', code: 'CSRF_INVALID' });
  }
  const session = requireSession(req, res);
  if (!session) return;

  const notificationId =
    typeof req.body?.notificationId === 'string' ? req.body.notificationId.trim() : '';

  if (notificationId) {
    db.prepare(
      `UPDATE protection_notifications SET read = 1 WHERE user_id = ? AND id = ?`
    ).run(session.userId, notificationId);
  } else {
    db.prepare(
      `UPDATE protection_notifications SET read = 1 WHERE user_id = ?`
    ).run(session.userId);
  }

  return res.json(readDashboardState(session.userId));
});

// =============================================================================
// Companion App & Browser Extension Authenticated Ingest APIs
// =============================================================================

realTimeProtectionRouter.post('/companion/heartbeat', (req: Request, res: Response) => {
  if (rejectSensitivePayloads(req, res)) return;
  const companion = resolveCompanionToken(req);
  if (!companion) {
    return res.status(401).json({
      error: 'Invalid or revoked companion pairing token.',
      code: 'COMPANION_UNAUTHORIZED',
    });
  }

  const deviceLabel =
    typeof req.body?.deviceLabel === 'string' && req.body.deviceLabel.trim()
      ? req.body.deviceLabel.trim().slice(0, 120)
      : companion.integrationId === 'android'
        ? 'Android Companion Connected'
        : 'Chrome Extension Connected';

  const nowIso = new Date().toISOString();
  db.prepare(
    `UPDATE protection_integrations
     SET status = 'connected',
         account_label = ?,
         connected_at = COALESCE(connected_at, ?),
         last_heartbeat_at = ?,
         updated_at = ?
     WHERE user_id = ? AND integration_id = ?`
  ).run(
    deviceLabel,
    nowIso,
    nowIso,
    nowIso,
    companion.userId,
    companion.integrationId
  );

  const settings = readSettings(companion.userId);
  return res.json({
    connected: true,
    integrationId: companion.integrationId,
    masterStatus: settings.masterStatus,
    lastHeartbeatAt: nowIso,
  });
});

realTimeProtectionRouter.post('/ingest/mobile-event', (req: Request, res: Response) => {
  if (rejectSensitivePayloads(req, res)) return;
  const companion = resolveCompanionToken(req);
  if (!companion || companion.integrationId !== 'android') {
    return res.status(401).json({
      error: 'Valid Android Companion pairing token required.',
      code: 'COMPANION_UNAUTHORIZED',
    });
  }

  const body = req.body ?? {};
  const channel = String(body.channel || '').trim() as ProtectionChannel;
  if (channel !== 'sms' && channel !== 'whatsapp' && channel !== 'upi') {
    return res.status(400).json({
      error: 'Channel must be one of "sms", "whatsapp", or "upi".',
      code: 'INVALID_CHANNEL',
    });
  }

  const nowIso = new Date().toISOString();
  const deviceLabel =
    typeof body.deviceLabel === 'string' && body.deviceLabel.trim()
      ? body.deviceLabel.trim().slice(0, 120)
      : undefined;

  db.prepare(
    `UPDATE protection_integrations
     SET status = 'connected',
         account_label = COALESCE(?, account_label, 'Android Companion Connected'),
         connected_at = COALESCE(connected_at, ?),
         last_heartbeat_at = ?,
         updated_at = ?
     WHERE user_id = ? AND integration_id = 'android'`
  ).run(deviceLabel || null, nowIso, nowIso, nowIso, companion.userId);

  const settings = readSettings(companion.userId);
  if (settings.masterStatus === 'paused') {
    return res.json({
      accepted: false,
      ignored: true,
      reason: 'Real-Time Protection is paused by the user.',
    });
  }

  const channelEnabled =
    (channel === 'sms' && settings.smsEnabled) ||
    (channel === 'whatsapp' && settings.whatsappEnabled) ||
    (channel === 'upi' && settings.upiEnabled);

  if (!channelEnabled) {
    return res.json({
      accepted: false,
      ignored: true,
      reason: `Monitoring for "${channel}" is disabled in protection controls.`,
    });
  }

  if (channel === 'upi') {
    const upiId = typeof body.upiId === 'string' ? body.upiId.trim() : '';
    const amountNum = Number(body.amount);
    const recipientName =
      typeof body.recipientName === 'string' ? body.recipientName.trim() : undefined;
    const transactionNote =
      typeof body.transactionNote === 'string' ? body.transactionNote.trim() : undefined;

    if (!upiId) {
      return res.status(400).json({
        error: 'upiId or mobile target is required for UPI risk screening.',
        code: 'INVALID_UPI_PAYLOAD',
      });
    }

    const upiOutcome = evaluateDeterministicUpiRisk({
      upiId,
      recipientName,
      amount: Number.isFinite(amountNum) && amountNum > 0 ? amountNum : 1,
      transactionNote,
      qrSource: typeof body.qrSource === 'string' ? body.qrSource : 'manual',
    });

    if (!upiOutcome.valid) {
      return res.status(400).json({
        error: upiOutcome.validationError || 'Invalid UPI recipient format.',
        code: 'INVALID_UPI_FORMAT',
      });
    }

    let score = upiOutcome.deterministicScore;
    const indicators = upiOutcome.warnings.map((w) => `${w.category}: ${w.title}`);

    if (transactionNote) {
      const noteScan = analyzeMessageHeuristically(transactionNote, { channel: 'UPI Alert' });
      if (noteScan.riskScore > score) {
        score = noteScan.riskScore;
      }
      for (const ind of noteScan.detectedIndicators) {
        indicators.push(`${ind.category}: ${ind.flaggedText}`);
      }
    }

    const { verdict } = classifyRiskScore(score);
    const classification: ThreatClassification =
      verdict === 'High Risk' ? 'High Risk' : verdict === 'Suspicious' ? 'Suspicious' : 'Safe';

    const persisted = recordProtectionEventAndAlert({
      userId: companion.userId,
      externalRef: typeof body.eventId === 'string' ? body.eventId.slice(0, 120) : undefined,
      channel: 'upi',
      integrationSource: 'android',
      senderOrSource: recipientName ? `${recipientName} (${upiOutcome.effectiveVpa})` : upiOutcome.effectiveVpa,
      subjectOrTarget: `UPI Alert · ₹${(Number.isFinite(amountNum) && amountNum > 0 ? amountNum : 0).toLocaleString('en-IN')} → ${upiOutcome.effectiveVpa}`,
      contentSnippet: transactionNote || `Payee handle ${upiOutcome.pspHandle || 'unknown'}`,
      classification,
      riskScore: score,
      indicators: indicators.length > 0 ? indicators : ['Baseline UPI Payee Verification'],
      explanation:
        upiOutcome.warnings[0]?.explanation ||
        `Evaluated UPI recipient ${upiOutcome.effectiveVpa} at ${score}/100 risk.`,
      recommendedAction:
        classification === 'High Risk'
          ? 'Do NOT approve payment or enter UPI PIN. Verify recipient independently.'
          : classification === 'Suspicious'
            ? 'Double-check payee name and intent before authorizing.'
            : 'No known fraud reports matched this payee handle.',
    });

    return res.status(201).json({
      accepted: true,
      event: persisted.event,
      notification: persisted.notification,
    });
  }

  // SMS or WhatsApp text screening via scamHeuristics
  const sender =
    typeof body.sender === 'string' && body.sender.trim()
      ? body.sender.trim().slice(0, 160)
      : channel === 'whatsapp'
        ? 'WhatsApp Contact'
        : 'SMS Sender';
  const messageText =
    typeof body.messageText === 'string' ? body.messageText.trim().slice(0, 3000) : '';

  if (!messageText) {
    return res.status(400).json({
      error: 'messageText is required for SMS or WhatsApp screening.',
      code: 'EMPTY_MESSAGE_TEXT',
    });
  }

  const scanResult = analyzeMessageHeuristically(messageText, {
    channel: channel === 'whatsapp' ? 'WhatsApp' : 'SMS',
  });

  const persisted = recordProtectionEventAndAlert({
    userId: companion.userId,
    externalRef: typeof body.eventId === 'string' ? body.eventId.slice(0, 120) : undefined,
    channel,
    integrationSource: 'android',
    senderOrSource: sender,
    subjectOrTarget: scanResult.scamTypeDetected,
    contentSnippet: messageText,
    classification: scanResult.classification,
    riskScore: scanResult.riskScore,
    indicators:
      scanResult.detectedIndicators.length > 0
        ? scanResult.detectedIndicators.map((i) => `${i.category}: ${i.flaggedText}`)
        : ['No deceptive patterns matched'],
    explanation: scanResult.summary,
    recommendedAction:
      scanResult.recommendedActions[0] ||
      'Verify via official bank or organization channels.',
  });

  return res.status(201).json({
    accepted: true,
    event: persisted.event,
    notification: persisted.notification,
  });
});

realTimeProtectionRouter.post('/ingest/browser-url', (req: Request, res: Response) => {
  if (rejectSensitivePayloads(req, res)) return;
  const companion = resolveCompanionToken(req);
  if (!companion || companion.integrationId !== 'chrome') {
    return res.status(401).json({
      error: 'Valid Chrome Extension pairing token required.',
      code: 'COMPANION_UNAUTHORIZED',
    });
  }

  const body = req.body ?? {};
  const url = typeof body.url === 'string' ? body.url.trim().slice(0, 1000) : '';
  if (!url) {
    return res.status(400).json({ error: 'url field is required.', code: 'MISSING_URL' });
  }

  const nowIso = new Date().toISOString();
  const browserLabel =
    typeof body.browserLabel === 'string' && body.browserLabel.trim()
      ? body.browserLabel.trim().slice(0, 120)
      : undefined;

  db.prepare(
    `UPDATE protection_integrations
     SET status = 'connected',
         account_label = COALESCE(?, account_label, 'Chrome Extension Connected'),
         connected_at = COALESCE(connected_at, ?),
         last_heartbeat_at = ?,
         updated_at = ?
     WHERE user_id = ? AND integration_id = 'chrome'`
  ).run(browserLabel || null, nowIso, nowIso, nowIso, companion.userId);

  const settings = readSettings(companion.userId);
  if (settings.masterStatus === 'paused') {
    return res.json({
      accepted: false,
      ignored: true,
      reason: 'Real-Time Protection is paused by the user.',
    });
  }
  if (!settings.urlEnabled) {
    return res.json({
      accepted: false,
      ignored: true,
      reason: 'Browser URL protection is disabled in protection controls.',
    });
  }

  const urlCheck = classifyUrlOutcome(url);
  if (!urlCheck.valid) {
    return res.status(400).json({ error: urlCheck.error, code: 'INVALID_URL' });
  }

  const persisted = recordProtectionEventAndAlert({
    userId: companion.userId,
    externalRef: typeof body.eventId === 'string' ? body.eventId.slice(0, 120) : undefined,
    channel: 'browser_url',
    integrationSource: 'chrome',
    senderOrSource: urlCheck.domain,
    subjectOrTarget: url,
    contentSnippet:
      typeof body.pageTitle === 'string' && body.pageTitle.trim()
        ? `Tab Title: ${body.pageTitle.trim().slice(0, 200)}`
        : `Visited URL on ${urlCheck.domain}`,
    classification: urlCheck.classification,
    riskScore: urlCheck.riskScore,
    indicators: urlCheck.indicators,
    explanation: urlCheck.explanation,
    recommendedAction: urlCheck.recommendedAction,
  });

  return res.status(201).json({
    accepted: true,
    classification: urlCheck.classification,
    riskScore: urlCheck.riskScore,
    event: persisted.event,
    notification: persisted.notification,
  });
});
