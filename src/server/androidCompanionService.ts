import express, { NextFunction, Request, Response } from 'express';
import crypto from 'crypto';
import { IncidentRecord, RiskLevel, ScamAnalysisResult, ThreatClassification } from '../types';
import { db, requireSession, verifyCsrfIfCookieAuth } from './sessionAuth';
import {
  ensureUserProtectionRows,
  readSettings,
  recordProtectionEventAndAlert,
  rejectSensitivePayloads,
  sha256Hex,
} from './realTimeProtectionService';

export interface AndroidSmsEngineInput {
  trimmedMessage: string;
  channelLabel: string;
}

export interface AndroidIncidentInput {
  externalRef?: string;
  title: string;
  source: IncidentRecord['source'];
  riskLevel: RiskLevel;
  riskScore: number;
  summary: string;
  rawDataSnippet: string;
  detectedIndicators: string[];
  recommendedActions: string[];
}

export interface AndroidCompanionRouterDeps {
  evaluateScamMessage: (input: AndroidSmsEngineInput) => Promise<ScamAnalysisResult>;
  reportConfirmedThreatIncident: (
    input: AndroidIncidentInput
  ) => { incident: IncidentRecord; created: boolean };
}

interface AndroidPermissionsState {
  smsMonitoring: boolean;
  notificationListener: boolean;
  whatsappMonitoring: boolean;
  upiAlerts: boolean;
  postNotifications: boolean;
}

export interface AuthenticatedAndroidDevice {
  deviceId: string;
  userId: string;
  deviceName: string;
  deviceModel?: string;
  osVersion?: string;
  appVersion?: string;
  consentGranted: boolean;
  permissions: AndroidPermissionsState;
  authSource: 'device_token' | 'legacy_pairing_token';
  registeredAt: string;
  lastSeenAt: string;
}

db.exec(`
  CREATE TABLE IF NOT EXISTS android_pairing_codes (
    code_hash TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    expires_at TEXT NOT NULL,
    consumed_at TEXT,
    created_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_android_pairing_user ON android_pairing_codes(user_id);

  CREATE TABLE IF NOT EXISTS android_devices (
    device_id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    device_name TEXT NOT NULL,
    device_model TEXT,
    os_version TEXT,
    app_version TEXT,
    token_hash TEXT NOT NULL UNIQUE,
    token_prefix TEXT NOT NULL,
    consent_granted INTEGER NOT NULL DEFAULT 1,
    sms_permission INTEGER NOT NULL DEFAULT 0,
    notification_permission INTEGER NOT NULL DEFAULT 0,
    whatsapp_permission INTEGER NOT NULL DEFAULT 0,
    upi_permission INTEGER NOT NULL DEFAULT 0,
    alerts_permission INTEGER NOT NULL DEFAULT 0,
    status TEXT NOT NULL DEFAULT 'connected',
    registered_at TEXT NOT NULL,
    last_seen_at TEXT NOT NULL,
    revoked_at TEXT,
    updated_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_android_devices_user ON android_devices(user_id, revoked_at);
  CREATE INDEX IF NOT EXISTS idx_android_devices_token ON android_devices(token_hash);
`);

// Additional invasive mobile PII/device fields that Android must never send
const PROHIBITED_ANDROID_PII_KEYS = new Set([
  'imei',
  'imsi',
  'simserial',
  'iccid',
  'macaddress',
  'androidid',
  'advertisingid',
  'contacts',
  'contactlist',
  'gpslocation',
  'latitude',
  'longitude',
  'coordinates',
  'bankaccountnumber',
  'accountnumber',
  'ifsc',
  'aadhaar',
  'pan',
]);

function containsProhibitedMobilePii(value: unknown, depth = 0): string | null {
  if (depth > 4 || !value || typeof value !== 'object') return null;
  if (Array.isArray(value)) {
    for (const item of value) {
      const hit = containsProhibitedMobilePii(item, depth + 1);
      if (hit) return hit;
    }
    return null;
  }
  for (const [key, nested] of Object.entries(value as Record<string, unknown>)) {
    const normalized = key.toLowerCase().replace(/[^a-z0-9]/g, '');
    if (PROHIBITED_ANDROID_PII_KEYS.has(normalized)) {
      return key;
    }
    const nestedHit = containsProhibitedMobilePii(nested, depth + 1);
    if (nestedHit) return nestedHit;
  }
  return null;
}

export function rejectProhibitedMobileFields(req: Request, res: Response): boolean {
  if (rejectSensitivePayloads(req, res)) return true;
  const piiKey = containsProhibitedMobilePii(req.body);
  if (piiKey) {
    res.status(400).json({
      error: `Unnecessary personal/device identifier "${piiKey}" is rejected under FinShield data-minimization policy.`,
      code: 'UNNECESSARY_PII_REJECTED',
    });
    return true;
  }
  return false;
}

export function maskSenderIdentifier(rawSender: string): string {
  const trimmed = rawSender.trim().slice(0, 120);
  if (!trimmed) return 'Unknown Sender';

  // Preserve institutional SMS header tags like AX-HDFCBK or VM-SBIBNK
  if (/^[A-Za-z]{2}-[A-Za-z0-9]{3,12}$/.test(trimmed)) {
    return trimmed;
  }

  // Mask raw phone numbers while keeping last 4 digits for recognition
  const digits = trimmed.replace(/[^\d]/g, '');
  if (digits.length >= 7) {
    return `***-***-${digits.slice(-4)}`;
  }

  return trimmed;
}

export function redactSensitiveTextForStorage(rawText: string): string {
  return rawText
    // Redact OTP digits when accompanied by OTP / verification code phrasing
    .replace(
      /\b(otp|one[\s-]*time\s+password|verification\s+code|auth(?:entication)?\s+code)\b([^\n\d]{0,24})(\d{4,8})\b/gi,
      '$1$2[REDACTED_OTP]'
    )
    .replace(
      /\b(\d{4,8})\b([^\n]{0,24})\b(is\s+your\s+(?:otp|one[\s-]*time\s+password|verification\s+code))\b/gi,
      '[REDACTED_OTP]$2$3'
    )
    // Redact explicit PIN / MPIN / UPI PIN digits
    .replace(
      /\b((?:upi\s*|atm\s*|m)?pin|passcode|cvv|cvc)\b([^\n\d]{0,20})(\d{3,6})\b/gi,
      '$1$2[REDACTED_PIN]'
    )
    // Redact password values if accidentally pasted
    .replace(/\b(password|passcode)\s*(?:is|:|=)\s*([^\s,;]{3,40})/gi, '$1: [REDACTED_PASSWORD]')
    // Redact long 12-19 digit card/account numbers
    .replace(/\b(?:\d[ -]?){12,19}\b/g, '[REDACTED_NUMBER]');
}

interface RateBucket {
  timestamps: number[];
}

export function createSlidingWindowRateLimiter(options: {
  windowMs: number;
  maxRequests: number;
  scope: string;
  keyFn?: (req: Request) => string;
}) {
  const buckets = new Map<string, RateBucket>();

  return (req: Request, res: Response, next: NextFunction) => {
    const now = Date.now();
    const cutoff = now - options.windowMs;
    const rawKey = options.keyFn
      ? options.keyFn(req)
      : req.ip || String(req.headers['x-forwarded-for'] || 'unknown');
    const key = `${options.scope}:${rawKey}`;

    const bucket = buckets.get(key) || { timestamps: [] };
    bucket.timestamps = bucket.timestamps.filter((ts) => ts > cutoff);

    if (bucket.timestamps.length >= options.maxRequests) {
      const oldest = bucket.timestamps[0] || now;
      const retryAfterSec = Math.max(1, Math.ceil((oldest + options.windowMs - now) / 1000));
      res.setHeader('Retry-After', String(retryAfterSec));
      return res.status(429).json({
        error: `Too many requests to ${options.scope}. Retry in ${retryAfterSec}s.`,
        code: 'RATE_LIMIT_EXCEEDED',
        retryAfterSeconds: retryAfterSec,
      });
    }

    bucket.timestamps.push(now);
    buckets.set(key, bucket);

    // Opportunistic cleanup so memory stays bounded
    if (buckets.size > 5000) {
      for (const [bKey, bVal] of buckets.entries()) {
        if (bVal.timestamps.length === 0 || bVal.timestamps[bVal.timestamps.length - 1] <= cutoff) {
          buckets.delete(bKey);
        }
      }
    }

    next();
  };
}

function formatReadablePairingCode(rawHexOrAlnum: string): string {
  const clean = rawHexOrAlnum.toUpperCase().replace(/[^A-Z0-9]/g, '');
  return `${clean.slice(0, 4)}-${clean.slice(4, 8)}`;
}

function parseBooleanPermission(val: unknown, fallback = false): boolean {
  return typeof val === 'boolean' ? val : fallback;
}

function extractPermissionsInput(
  raw: unknown,
  fallback?: AndroidPermissionsState
): AndroidPermissionsState {
  const obj = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  return {
    smsMonitoring: parseBooleanPermission(obj.smsMonitoring, fallback?.smsMonitoring ?? false),
    notificationListener: parseBooleanPermission(
      obj.notificationListener,
      fallback?.notificationListener ?? false
    ),
    whatsappMonitoring: parseBooleanPermission(
      obj.whatsappMonitoring,
      fallback?.whatsappMonitoring ?? false
    ),
    upiAlerts: parseBooleanPermission(obj.upiAlerts, fallback?.upiAlerts ?? false),
    postNotifications: parseBooleanPermission(
      obj.postNotifications,
      fallback?.postNotifications ?? false
    ),
  };
}

function syncIntegrationConnectionStatusForUser(userId: string): void {
  const nowIso = new Date().toISOString();
  const activeDevices = db
    .prepare(
      `SELECT device_name, last_seen_at
       FROM android_devices
       WHERE user_id = ? AND revoked_at IS NULL
       ORDER BY last_seen_at DESC`
    )
    .all(userId) as Array<{ device_name: string; last_seen_at: string }>;

  if (activeDevices.length > 0) {
    const label =
      activeDevices.length === 1
        ? activeDevices[0].device_name
        : `${activeDevices[0].device_name} (+${activeDevices.length - 1} more)`;
    db.prepare(
      `UPDATE protection_integrations
       SET status = 'connected',
           consent_granted = 1,
           account_label = ?,
           connected_at = COALESCE(connected_at, ?),
           last_heartbeat_at = ?,
           updated_at = ?
       WHERE user_id = ? AND integration_id = 'android'`
    ).run(label, nowIso, activeDevices[0].last_seen_at || nowIso, nowIso, userId);
    return;
  }

  // Only reset to not_connected if there isn't an active legacy heartbeat on protection_integrations
  const existingRow = db
    .prepare(
      `SELECT token_hash, last_heartbeat_at
       FROM protection_integrations
       WHERE user_id = ? AND integration_id = 'android'`
    )
    .get(userId) as { token_hash: string | null; last_heartbeat_at: string | null } | undefined;

  if (!existingRow?.token_hash || !existingRow?.last_heartbeat_at) {
    db.prepare(
      `UPDATE protection_integrations
       SET status = 'not_connected',
           account_label = NULL,
           connected_at = NULL,
           last_heartbeat_at = NULL,
           updated_at = ?
       WHERE user_id = ? AND integration_id = 'android'`
    ).run(nowIso, userId);
  }
}

export function authenticateAndroidDevice(req: Request): AuthenticatedAndroidDevice | null {
  const auth = req.headers.authorization;
  if (typeof auth !== 'string' || !auth.toLowerCase().startsWith('bearer ')) {
    return null;
  }
  const rawToken = auth.slice(7).trim();
  if (!rawToken || rawToken.length < 16) return null;

  const tokenHash = sha256Hex(rawToken);
  const nowIso = new Date().toISOString();

  // 1. Check dedicated registered Android device credentials (fs_and_...)
  const deviceRow = db
    .prepare(
      `SELECT device_id, user_id, device_name, device_model, os_version, app_version,
              consent_granted, sms_permission, notification_permission, whatsapp_permission,
              upi_permission, alerts_permission, registered_at, last_seen_at
       FROM android_devices
       WHERE token_hash = ? AND revoked_at IS NULL`
    )
    .get(tokenHash) as
    | {
        device_id: string;
        user_id: string;
        device_name: string;
        device_model: string | null;
        os_version: string | null;
        app_version: string | null;
        consent_granted: number;
        sms_permission: number;
        notification_permission: number;
        whatsapp_permission: number;
        upi_permission: number;
        alerts_permission: number;
        registered_at: string;
        last_seen_at: string;
      }
    | undefined;

  if (deviceRow) {
    db.prepare(
      `UPDATE android_devices
       SET last_seen_at = ?, status = 'connected', updated_at = ?
       WHERE device_id = ?`
    ).run(nowIso, nowIso, deviceRow.device_id);

    db.prepare(
      `UPDATE protection_integrations
       SET status = 'connected',
           account_label = COALESCE(account_label, ?),
           connected_at = COALESCE(connected_at, ?),
           last_heartbeat_at = ?,
           updated_at = ?
       WHERE user_id = ? AND integration_id = 'android'`
    ).run(deviceRow.device_name, nowIso, nowIso, nowIso, deviceRow.user_id);

    return {
      deviceId: deviceRow.device_id,
      userId: deviceRow.user_id,
      deviceName: deviceRow.device_name,
      ...(deviceRow.device_model ? { deviceModel: deviceRow.device_model } : {}),
      ...(deviceRow.os_version ? { osVersion: deviceRow.os_version } : {}),
      ...(deviceRow.app_version ? { appVersion: deviceRow.app_version } : {}),
      consentGranted: Boolean(deviceRow.consent_granted),
      permissions: {
        smsMonitoring: Boolean(deviceRow.sms_permission),
        notificationListener: Boolean(deviceRow.notification_permission),
        whatsappMonitoring: Boolean(deviceRow.whatsapp_permission),
        upiAlerts: Boolean(deviceRow.upi_permission),
        postNotifications: Boolean(deviceRow.alerts_permission),
      },
      authSource: 'device_token',
      registeredAt: deviceRow.registered_at,
      lastSeenAt: nowIso,
    };
  }

  // 2. Support legacy pairing token generated via /api/protection/integrations/android/pair
  const legacyRow = db
    .prepare(
      `SELECT user_id, account_label, consent_granted, connected_at
       FROM protection_integrations
       WHERE token_hash = ? AND integration_id = 'android'`
    )
    .get(tokenHash) as
    | {
        user_id: string;
        account_label: string | null;
        consent_granted: number;
        connected_at: string | null;
      }
    | undefined;

  if (!legacyRow) return null;

  db.prepare(
    `UPDATE protection_integrations
     SET status = 'connected',
         connected_at = COALESCE(connected_at, ?),
         last_heartbeat_at = ?,
         updated_at = ?
     WHERE user_id = ? AND integration_id = 'android'`
  ).run(nowIso, nowIso, nowIso, legacyRow.user_id);

  return {
    deviceId: `legacy_${tokenHash.slice(0, 12)}`,
    userId: legacyRow.user_id,
    deviceName: legacyRow.account_label || 'Android Companion Device',
    consentGranted: Boolean(legacyRow.consent_granted),
    permissions: {
      smsMonitoring: true,
      notificationListener: true,
      whatsappMonitoring: true,
      upiAlerts: true,
      postNotifications: true,
    },
    authSource: 'legacy_pairing_token',
    registeredAt: legacyRow.connected_at || nowIso,
    lastSeenAt: nowIso,
  };
}

export function requireAndroidDeviceAuth(
  req: Request,
  res: Response
): AuthenticatedAndroidDevice | null {
  const device = authenticateAndroidDevice(req);
  if (!device) {
    res.status(401).json({
      error: 'Valid Android device authentication token required.',
      code: 'ANDROID_UNAUTHORIZED',
    });
    return null;
  }
  return device;
}

export function createAndroidCompanionRouter(
  deps: AndroidCompanionRouterDeps
): express.Router {
  const router = express.Router();

  const registerLimiter = createSlidingWindowRateLimiter({
    windowMs: 15 * 60 * 1000,
    maxRequests: 20,
    scope: 'android_register',
  });

  const analyzeLimiter = createSlidingWindowRateLimiter({
    windowMs: 60 * 1000,
    maxRequests: 45,
    scope: 'android_sms_analyze',
    keyFn: (req) => {
      const auth = String(req.headers.authorization || '');
      const ip = req.ip || 'unknown';
      return auth ? `${ip}:${sha256Hex(auth).slice(0, 12)}` : ip;
    },
  });

  const statusLimiter = createSlidingWindowRateLimiter({
    windowMs: 60 * 1000,
    maxRequests: 120,
    scope: 'android_status',
    keyFn: (req) => {
      const auth = String(req.headers.authorization || '');
      const ip = req.ip || 'unknown';
      return auth ? `${ip}:${sha256Hex(auth).slice(0, 12)}` : ip;
    },
  });

  // ===========================================================================
  // Web Session-Authenticated Management Routes (Pairing Codes & Device List)
  // ===========================================================================

  router.post('/pairing-code', (req: Request, res: Response) => {
    if (!verifyCsrfIfCookieAuth(req)) {
      return res.status(401).json({ error: 'Invalid session request origin.', code: 'CSRF_INVALID' });
    }
    const session = requireSession(req, res);
    if (!session) return;
    if (rejectProhibitedMobileFields(req, res)) return;

    ensureUserProtectionRows(session.userId);

    const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    const bytes = crypto.randomBytes(8);
    let rawCode = '';
    for (let i = 0; i < 8; i += 1) {
      rawCode += alphabet[bytes[i] % alphabet.length];
    }
    const displayCode = formatReadablePairingCode(rawCode);
    const codeHash = sha256Hex(rawCode);
    const nowMs = Date.now();
    const createdAt = new Date(nowMs).toISOString();
    const expiresAt = new Date(nowMs + 10 * 60 * 1000).toISOString();

    db.prepare(
      `INSERT INTO android_pairing_codes (code_hash, user_id, expires_at, created_at)
       VALUES (?, ?, ?, ?)`
    ).run(codeHash, session.userId, expiresAt, createdAt);

    // Truthfulness: issuing a pairing code does NOT mark Android as connected until device registration succeeds.
    return res.status(201).json({
      pairingCode: displayCode,
      expiresAt,
      expiresInSeconds: 600,
    });
  });

  router.get('/devices', (req: Request, res: Response) => {
    const session = requireSession(req, res);
    if (!session) return;

    const rows = db
      .prepare(
        `SELECT device_id, device_name, device_model, os_version, app_version, token_prefix,
                consent_granted, sms_permission, notification_permission, whatsapp_permission,
                upi_permission, alerts_permission, status, registered_at, last_seen_at, revoked_at
         FROM android_devices
         WHERE user_id = ?
         ORDER BY registered_at DESC`
      )
      .all(session.userId) as Array<any>;

    const devices = rows.map((row) => ({
      deviceId: row.device_id,
      deviceName: row.device_name,
      ...(row.device_model ? { deviceModel: row.device_model } : {}),
      ...(row.os_version ? { osVersion: row.os_version } : {}),
      ...(row.app_version ? { appVersion: row.app_version } : {}),
      tokenPrefix: row.token_prefix,
      consentGranted: Boolean(row.consent_granted),
      permissions: {
        smsMonitoring: Boolean(row.sms_permission),
        notificationListener: Boolean(row.notification_permission),
        whatsappMonitoring: Boolean(row.whatsapp_permission),
        upiAlerts: Boolean(row.upi_permission),
        postNotifications: Boolean(row.alerts_permission),
      },
      status: row.revoked_at ? 'disconnected' : row.status,
      registeredAt: row.registered_at,
      lastSeenAt: row.last_seen_at,
      ...(row.revoked_at ? { revokedAt: row.revoked_at } : {}),
    }));

    return res.json({ devices });
  });

  router.post('/devices/:deviceId/revoke', (req: Request, res: Response) => {
    if (!verifyCsrfIfCookieAuth(req)) {
      return res.status(401).json({ error: 'Invalid session request origin.', code: 'CSRF_INVALID' });
    }
    const session = requireSession(req, res);
    if (!session) return;

    const deviceId = String(req.params.deviceId || '').trim();
    if (!deviceId) {
      return res.status(400).json({ error: 'deviceId is required.', code: 'INVALID_DEVICE_ID' });
    }

    const nowIso = new Date().toISOString();
    const updateRes = db
      .prepare(
        `UPDATE android_devices
         SET status = 'disconnected',
             revoked_at = COALESCE(revoked_at, ?),
             updated_at = ?
         WHERE device_id = ? AND user_id = ?`
      )
      .run(nowIso, nowIso, deviceId, session.userId);

    if (!updateRes.changes) {
      return res.status(404).json({
        error: 'Android device not found for this account.',
        code: 'DEVICE_NOT_FOUND',
      });
    }

    syncIntegrationConnectionStatusForUser(session.userId);
    return res.json({ revoked: true, deviceId });
  });

  // ===========================================================================
  // Native Android Companion Registration & Authentication Endpoints
  // ===========================================================================

  router.post('/devices/register', registerLimiter, (req: Request, res: Response) => {
    if (rejectProhibitedMobileFields(req, res)) return;

    const body = req.body ?? {};
    const consentGranted = body.consentGranted === true;
    if (!consentGranted) {
      return res.status(400).json({
        error: 'Explicit user consent (consentGranted: true) is required to register an Android device.',
        code: 'CONSENT_REQUIRED',
      });
    }

    const deviceName =
      typeof body.deviceName === 'string' && body.deviceName.trim()
        ? body.deviceName.trim().slice(0, 80)
        : '';
    if (!deviceName) {
      return res.status(400).json({
        error: 'deviceName is required (e.g., "Pixel 8 Pro").',
        code: 'INVALID_DEVICE_NAME',
      });
    }

    const rawPairingCode =
      typeof body.pairingCode === 'string' ? body.pairingCode.trim() : '';
    const rawPairingToken =
      typeof body.pairingToken === 'string' ? body.pairingToken.trim() : '';

    if (!rawPairingCode && !rawPairingToken) {
      return res.status(400).json({
        error: 'Provide either a pairingCode or pairingToken issued by FinShield Real-Time Protection.',
        code: 'PAIRING_CREDENTIAL_REQUIRED',
      });
    }

    let userId: string | null = null;
    const nowIso = new Date().toISOString();

    if (rawPairingCode) {
      const normalizedCode = rawPairingCode.toUpperCase().replace(/[^A-Z0-9]/g, '');
      if (normalizedCode.length < 6 || normalizedCode.length > 12) {
        return res.status(400).json({
          error: 'Invalid pairing code format.',
          code: 'INVALID_PAIRING_CODE',
        });
      }

      const codeHash = sha256Hex(normalizedCode);
      const codeRow = db
        .prepare(
          `SELECT user_id, expires_at, consumed_at
           FROM android_pairing_codes
           WHERE code_hash = ?`
        )
        .get(codeHash) as
        | { user_id: string; expires_at: string; consumed_at: string | null }
        | undefined;

      if (!codeRow || codeRow.consumed_at) {
        return res.status(401).json({
          error: 'Pairing code is invalid or has already been used.',
          code: 'PAIRING_CODE_INVALID',
        });
      }
      if (Date.now() > new Date(codeRow.expires_at).getTime()) {
        return res.status(401).json({
          error: 'Pairing code has expired. Generate a new code from FinShield.',
          code: 'PAIRING_CODE_EXPIRED',
        });
      }

      const consumeRes = db
        .prepare(
          `UPDATE android_pairing_codes
           SET consumed_at = ?
           WHERE code_hash = ? AND consumed_at IS NULL`
        )
        .run(nowIso, codeHash);

      if (!consumeRes.changes) {
        return res.status(401).json({
          error: 'Pairing code was already redeemed.',
          code: 'PAIRING_CODE_INVALID',
        });
      }
      userId = codeRow.user_id;
    } else if (rawPairingToken) {
      const tokenHash = sha256Hex(rawPairingToken);
      const integRow = db
        .prepare(
          `SELECT user_id
           FROM protection_integrations
           WHERE token_hash = ? AND integration_id = 'android'`
        )
        .get(tokenHash) as { user_id: string } | undefined;

      if (!integRow) {
        return res.status(401).json({
          error: 'Pairing token is invalid or revoked.',
          code: 'PAIRING_TOKEN_INVALID',
        });
      }
      userId = integRow.user_id;
    }

    if (!userId) {
      return res.status(401).json({
        error: 'Unable to verify pairing credential.',
        code: 'PAIRING_FAILED',
      });
    }

    ensureUserProtectionRows(userId);

    const permissions = extractPermissionsInput(body.permissions);
    const deviceModel =
      typeof body.deviceModel === 'string' && body.deviceModel.trim()
        ? body.deviceModel.trim().slice(0, 80)
        : null;
    const osVersion =
      typeof body.osVersion === 'string' && body.osVersion.trim()
        ? body.osVersion.trim().slice(0, 40)
        : null;
    const appVersion =
      typeof body.appVersion === 'string' && body.appVersion.trim()
        ? body.appVersion.trim().slice(0, 32)
        : null;

    const deviceId = `and_dev_${crypto.randomBytes(8).toString('hex')}`;
    const deviceToken = `fs_and_${crypto.randomBytes(24).toString('hex')}`;
    const tokenHash = sha256Hex(deviceToken);
    const tokenPrefix = `${deviceToken.slice(0, 14)}...`;

    db.prepare(
      `INSERT INTO android_devices (
        device_id, user_id, device_name, device_model, os_version, app_version,
        token_hash, token_prefix, consent_granted, sms_permission, notification_permission,
        whatsapp_permission, upi_permission, alerts_permission, status,
        registered_at, last_seen_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?, ?, 'connected', ?, ?, ?)`
    ).run(
      deviceId,
      userId,
      deviceName,
      deviceModel,
      osVersion,
      appVersion,
      tokenHash,
      tokenPrefix,
      permissions.smsMonitoring ? 1 : 0,
      permissions.notificationListener ? 1 : 0,
      permissions.whatsappMonitoring ? 1 : 0,
      permissions.upiAlerts ? 1 : 0,
      permissions.postNotifications ? 1 : 0,
      nowIso,
      nowIso,
      nowIso
    );

    syncIntegrationConnectionStatusForUser(userId);
    const settings = readSettings(userId);

    return res.status(201).json({
      connected: true,
      deviceId,
      deviceToken,
      tokenPrefix,
      deviceName,
      permissions,
      protectionStatus: {
        masterStatus: settings.masterStatus,
        monitoringActive: settings.masterStatus === 'active' && permissions.smsMonitoring,
        channels: {
          smsEnabled: settings.smsEnabled,
          whatsappEnabled: settings.whatsappEnabled,
          upiEnabled: settings.upiEnabled,
          urlEnabled: settings.urlEnabled,
          gmailEnabled: settings.gmailEnabled,
        },
      },
      registeredAt: nowIso,
    });
  });

  // ===========================================================================
  // Device-Authenticated Endpoints (Status, Permissions, Heartbeat, SMS Analysis)
  // ===========================================================================

  router.get('/status', statusLimiter, (req: Request, res: Response) => {
    const device = requireAndroidDeviceAuth(req, res);
    if (!device) return;

    const settings = readSettings(device.userId);
    const monitoringActive =
      settings.masterStatus === 'active' &&
      device.consentGranted &&
      (device.permissions.smsMonitoring || device.permissions.notificationListener);

    return res.json({
      connected: true,
      deviceId: device.deviceId,
      deviceName: device.deviceName,
      consentGranted: device.consentGranted,
      masterStatus: settings.masterStatus,
      monitoringActive,
      channels: {
        smsEnabled: settings.smsEnabled,
        whatsappEnabled: settings.whatsappEnabled,
        upiEnabled: settings.upiEnabled,
        urlEnabled: settings.urlEnabled,
        gmailEnabled: settings.gmailEnabled,
      },
      permissions: device.permissions,
      lastSeenAt: device.lastSeenAt,
      settingsUpdatedAt: settings.updatedAt,
    });
  });

  router.patch('/permissions', statusLimiter, (req: Request, res: Response) => {
    if (rejectProhibitedMobileFields(req, res)) return;
    const device = requireAndroidDeviceAuth(req, res);
    if (!device) return;

    const body = req.body ?? {};
    const nextPermissions = extractPermissionsInput(body.permissions ?? body, device.permissions);
    const nextConsent =
      typeof body.consentGranted === 'boolean' ? body.consentGranted : device.consentGranted;
    const nowIso = new Date().toISOString();

    if (device.authSource === 'device_token') {
      db.prepare(
        `UPDATE android_devices
         SET consent_granted = ?,
             sms_permission = ?,
             notification_permission = ?,
             whatsapp_permission = ?,
             upi_permission = ?,
             alerts_permission = ?,
             updated_at = ?
         WHERE device_id = ?`
      ).run(
        nextConsent ? 1 : 0,
        nextPermissions.smsMonitoring ? 1 : 0,
        nextPermissions.notificationListener ? 1 : 0,
        nextPermissions.whatsappMonitoring ? 1 : 0,
        nextPermissions.upiAlerts ? 1 : 0,
        nextPermissions.postNotifications ? 1 : 0,
        nowIso,
        device.deviceId
      );
    }

    const settings = readSettings(device.userId);
    return res.json({
      updated: true,
      deviceId: device.deviceId,
      consentGranted: nextConsent,
      permissions: nextPermissions,
      masterStatus: settings.masterStatus,
      monitoringActive:
        settings.masterStatus === 'active' &&
        nextConsent &&
        (nextPermissions.smsMonitoring || nextPermissions.notificationListener),
      updatedAt: nowIso,
    });
  });

  router.post('/heartbeat', statusLimiter, (req: Request, res: Response) => {
    if (rejectProhibitedMobileFields(req, res)) return;
    const device = requireAndroidDeviceAuth(req, res);
    if (!device) return;

    const settings = readSettings(device.userId);
    return res.json({
      connected: true,
      deviceId: device.deviceId,
      deviceName: device.deviceName,
      masterStatus: settings.masterStatus,
      channels: {
        smsEnabled: settings.smsEnabled,
        whatsappEnabled: settings.whatsappEnabled,
        upiEnabled: settings.upiEnabled,
      },
      lastSeenAt: device.lastSeenAt,
    });
  });

  router.post('/sms/analyze', analyzeLimiter, async (req: Request, res: Response) => {
    if (rejectProhibitedMobileFields(req, res)) return;
    const device = requireAndroidDeviceAuth(req, res);
    if (!device) return;

    if (!device.consentGranted) {
      return res.status(403).json({
        error: 'User consent is currently disabled for this Android device.',
        code: 'CONSENT_REVOKED',
      });
    }

    const body = req.body ?? {};
    const channelRaw = typeof body.channel === 'string' ? body.channel.trim().toLowerCase() : 'sms';
    if (channelRaw !== 'sms' && channelRaw !== 'whatsapp') {
      return res.status(400).json({
        error: 'Channel must be "sms" or "whatsapp" on /api/android/sms/analyze.',
        code: 'INVALID_CHANNEL',
      });
    }

    const messageText = typeof body.messageText === 'string' ? body.messageText.trim() : '';
    if (!messageText) {
      return res.status(400).json({
        error: 'messageText is required.',
        code: 'EMPTY_MESSAGE_TEXT',
      });
    }
    if (messageText.length > 4000) {
      return res.status(400).json({
        error: 'messageText exceeds the 4,000 character limit.',
        code: 'INPUT_TOO_LONG',
      });
    }

    const settings = readSettings(device.userId);
    if (settings.masterStatus === 'paused') {
      return res.json({
        analyzed: false,
        ignored: true,
        reason: 'Real-Time Protection is currently paused by the user.',
        masterStatus: settings.masterStatus,
      });
    }

    if (channelRaw === 'sms' && !settings.smsEnabled) {
      return res.json({
        analyzed: false,
        ignored: true,
        reason: 'SMS Threat Monitoring is disabled in Real-Time Protection settings.',
      });
    }

    if (channelRaw === 'whatsapp' && !settings.whatsappEnabled) {
      return res.json({
        analyzed: false,
        ignored: true,
        reason: 'WhatsApp Message Analysis is disabled in Real-Time Protection settings.',
      });
    }

    if (channelRaw === 'sms' && !device.permissions.smsMonitoring && !device.permissions.notificationListener) {
      return res.status(403).json({
        error: 'SMS or Notification Listener permission has not been granted on this device.',
        code: 'PERMISSION_NOT_GRANTED',
      });
    }

    const rawSender = typeof body.sender === 'string' ? body.sender : 'SMS Sender';
    const maskedSender = maskSenderIdentifier(rawSender);
    const externalMessageId =
      typeof body.messageId === 'string' && body.messageId.trim()
        ? `${device.deviceId}:${body.messageId.trim().slice(0, 80)}`
        : undefined;

    try {
      // Reuse the existing FinShield AI Scam Detection engine
      const analysis = await deps.evaluateScamMessage({
        trimmedMessage: messageText,
        channelLabel: channelRaw === 'whatsapp' ? 'WhatsApp' : 'SMS',
      });

      const redactedSnippet = redactSensitiveTextForStorage(messageText);
      const threatIndicators =
        analysis.detectedIndicators.length > 0
          ? analysis.detectedIndicators.map(
              (ind) => `${ind.category}: ${redactSensitiveTextForStorage(ind.flaggedText)}`
            )
          : ['No deceptive scam indicators detected'];

      const recommendedAction =
        analysis.recommendedActions[0] ||
        (analysis.classification === 'Safe'
          ? 'No fraud markers found. Remain cautious with unsolicited payment requests.'
          : 'Do not click embedded links or share verification details.');

      const persisted = recordProtectionEventAndAlert({
        userId: device.userId,
        externalRef: externalMessageId,
        channel: channelRaw,
        integrationSource: 'android',
        senderOrSource: maskedSender,
        subjectOrTarget: analysis.scamTypeDetected,
        contentSnippet: redactedSnippet,
        classification: analysis.classification,
        riskScore: analysis.riskScore,
        indicators: threatIndicators,
        explanation: analysis.summary,
        recommendedAction,
      });

      let incidentReported = false;
      let incidentCaseNumber: string | undefined;

      if (
        analysis.classification === 'Suspicious' ||
        analysis.classification === 'High Risk'
      ) {
        const incidentRes = deps.reportConfirmedThreatIncident({
          externalRef: externalMessageId || persisted.event.id,
          title: `[Android ${channelRaw.toUpperCase()}] ${analysis.scamTypeDetected}`,
          source: 'Message Scanner',
          riskLevel: analysis.riskCategory,
          riskScore: analysis.riskScore,
          summary: `${analysis.classification} ${channelRaw.toUpperCase()} message from ${maskedSender} (${device.deviceName}): ${analysis.summary}`,
          rawDataSnippet: redactedSnippet,
          detectedIndicators: threatIndicators,
          recommendedActions:
            analysis.recommendedActions.length > 0
              ? analysis.recommendedActions
              : [recommendedAction],
        });
        incidentReported = true;
        incidentCaseNumber = incidentRes.incident.caseNumber;
      }

      return res.status(persisted.deduplicated ? 200 : 201).json({
        analyzed: true,
        deduplicated: persisted.deduplicated,
        eventId: persisted.event.id,
        channel: channelRaw,
        classification: analysis.classification,
        riskLevel: analysis.riskCategory,
        riskScore: analysis.riskScore,
        scamTypeDetected: analysis.scamTypeDetected,
        threatIndicators,
        detectedIndicators: analysis.detectedIndicators,
        explanation: analysis.summary,
        recommendedAction,
        recommendedActions: analysis.recommendedActions,
        safeToEngage: analysis.safeToEngage,
        analysisMode: analysis.analysisMode || (analysis.aiPowered ? 'ai' : 'rule-based'),
        incidentReported,
        ...(incidentCaseNumber ? { incidentCaseNumber } : {}),
        analyzedAt: persisted.event.detectedAt,
      });
    } catch (err: any) {
      console.error('Android SMS analysis error:', err);
      return res.status(500).json({
        error: 'Unable to complete SMS threat analysis. Please retry.',
        code: 'ANALYSIS_ERROR',
      });
    }
  });

  router.post('/devices/disconnect', statusLimiter, (req: Request, res: Response) => {
    const device = requireAndroidDeviceAuth(req, res);
    if (!device) return;

    const nowIso = new Date().toISOString();
    if (device.authSource === 'device_token') {
      db.prepare(
        `UPDATE android_devices
         SET status = 'disconnected',
             revoked_at = COALESCE(revoked_at, ?),
             updated_at = ?
         WHERE device_id = ?`
      ).run(nowIso, nowIso, device.deviceId);
    } else {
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
         WHERE user_id = ? AND integration_id = 'android'`
      ).run(nowIso, device.userId);
    }

    syncIntegrationConnectionStatusForUser(device.userId);
    return res.json({
      disconnected: true,
      deviceId: device.deviceId,
      status: 'not_connected',
    });
  });

  return router;
}
