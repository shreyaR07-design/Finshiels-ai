import express, { Request, Response } from 'express';
import crypto from 'crypto';
import { db, requireSession, verifyCsrfIfCookieAuth } from './sessionAuth';
import {
  classifyRiskScore,
  evaluateDeterministicUpiRisk,
} from '../services/securePayRiskLogic';

export type PaymentLifecycleStatus =
  | 'Created'
  | 'Risk Check Completed'
  | 'Awaiting Payment'
  | 'Pending Verification'
  | 'Successful'
  | 'Failed'
  | 'Cancelled';

export type PaymentMethodType =
  | 'UPI QR'
  | 'Cashfree Secure Checkout'
  | 'Mobile UPI Intent'
  | 'Mobile Handoff'
  | 'Manual UTR Record';

export interface ServerPaymentRecord {
  id: string;
  userId: string;
  recipientUpiId: string;
  recipientName?: string;
  amount: number;
  currency: 'INR';
  paymentNote?: string;
  transactionRef?: string;
  riskScore: number;
  riskClassification: 'Low Risk' | 'Suspicious' | 'High Risk';
  paymentMethod: PaymentMethodType;
  providerOrderId?: string;
  cfOrderId?: string;
  cfPaymentId?: string;
  providerPaymentMethod?: string;
  paymentStatus: PaymentLifecycleStatus;
  statusMessage?: string;
  utrRef?: string;
  serverVerified: boolean;
  webhookVerified: boolean;
  webhookEventType?: string;
  createdAt: string;
  updatedAt: string;
}

export const VALID_PAYMENT_STATUSES = new Set<PaymentLifecycleStatus>([
  'Created',
  'Risk Check Completed',
  'Awaiting Payment',
  'Pending Verification',
  'Successful',
  'Failed',
  'Cancelled',
]);

export const VALID_PAYMENT_METHODS = new Set<PaymentMethodType>([
  'UPI QR',
  'Cashfree Secure Checkout',
  'Mobile UPI Intent',
  'Mobile Handoff',
  'Manual UTR Record',
]);

const PROHIBITED_SENSITIVE_FIELDS = new Set([
  'pin',
  'upipin',
  'mpin',
  'otp',
  'cardpin',
  'atmpin',
  'password',
  'passcode',
  'netbankingpassword',
  'cardnumber',
  'cardno',
  'cvv',
  'cvc',
  'expiry',
  'expmonth',
  'expyear',
]);

export function findProhibitedSensitivePayloadField(payload: unknown): string | null {
  if (!payload || typeof payload !== 'object') return null;
  for (const key of Object.keys(payload as Record<string, unknown>)) {
    if (PROHIBITED_SENSITIVE_FIELDS.has(key.toLowerCase())) {
      return key;
    }
  }
  return null;
}

db.exec(`
  CREATE TABLE IF NOT EXISTS payment_records (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    recipient_upi_id TEXT NOT NULL,
    recipient_name TEXT,
    amount REAL NOT NULL,
    currency TEXT NOT NULL DEFAULT 'INR',
    payment_note TEXT,
    transaction_ref TEXT,
    risk_score INTEGER NOT NULL,
    risk_classification TEXT NOT NULL,
    payment_method TEXT NOT NULL,
    provider_order_id TEXT,
    cf_order_id TEXT,
    cf_payment_id TEXT,
    provider_payment_method TEXT,
    payment_status TEXT NOT NULL DEFAULT 'Created',
    status_message TEXT,
    utr_ref TEXT,
    server_verified INTEGER NOT NULL DEFAULT 0,
    webhook_verified INTEGER NOT NULL DEFAULT 0,
    webhook_event_type TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_payment_records_user_updated
    ON payment_records(user_id, updated_at DESC);

  CREATE INDEX IF NOT EXISTS idx_payment_records_provider_order
    ON payment_records(provider_order_id);
`);

interface PaymentDbRow {
  id: string;
  user_id: string;
  recipient_upi_id: string;
  recipient_name: string | null;
  amount: number;
  currency: string;
  payment_note: string | null;
  transaction_ref: string | null;
  risk_score: number;
  risk_classification: string;
  payment_method: string;
  provider_order_id: string | null;
  cf_order_id: string | null;
  cf_payment_id: string | null;
  provider_payment_method: string | null;
  payment_status: string;
  status_message: string | null;
  utr_ref: string | null;
  server_verified: number;
  webhook_verified: number;
  webhook_event_type: string | null;
  created_at: string;
  updated_at: string;
}

function mapRowToPublicRecord(row: PaymentDbRow): Omit<ServerPaymentRecord, 'userId'> {
  return {
    id: row.id,
    recipientUpiId: row.recipient_upi_id,
    recipientName: row.recipient_name || undefined,
    amount: Number(row.amount),
    currency: 'INR',
    paymentNote: row.payment_note || undefined,
    transactionRef: row.transaction_ref || undefined,
    riskScore: Number(row.risk_score),
    riskClassification:
      row.risk_classification === 'High Risk' || row.risk_classification === 'Suspicious'
        ? row.risk_classification
        : 'Low Risk',
    paymentMethod: VALID_PAYMENT_METHODS.has(row.payment_method as PaymentMethodType)
      ? (row.payment_method as PaymentMethodType)
      : 'UPI QR',
    providerOrderId: row.provider_order_id || undefined,
    cfOrderId: row.cf_order_id || undefined,
    cfPaymentId: row.cf_payment_id || undefined,
    providerPaymentMethod: row.provider_payment_method || undefined,
    paymentStatus: VALID_PAYMENT_STATUSES.has(row.payment_status as PaymentLifecycleStatus)
      ? (row.payment_status as PaymentLifecycleStatus)
      : 'Created',
    statusMessage: row.status_message || undefined,
    utrRef: row.utr_ref || undefined,
    serverVerified: Boolean(row.server_verified),
    webhookVerified: Boolean(row.webhook_verified),
    webhookEventType: row.webhook_event_type || undefined,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function generateInternalPaymentId(): string {
  const year = new Date().getFullYear();
  const suffix = crypto.randomBytes(4).toString('hex').toUpperCase();
  return `PAY-${year}-${suffix}`;
}

export function getPaymentRecordRowById(id: string): PaymentDbRow | undefined {
  return db
    .prepare('SELECT * FROM payment_records WHERE id = ? OR provider_order_id = ?')
    .get(id, id) as PaymentDbRow | undefined;
}

export function getPaymentRecordRowByProviderOrderId(orderId: string): PaymentDbRow | undefined {
  return db
    .prepare('SELECT * FROM payment_records WHERE provider_order_id = ?')
    .get(orderId) as PaymentDbRow | undefined;
}

export function listUserCashfreePaymentRecords(
  userId: string
): Array<Omit<ServerPaymentRecord, 'userId'>> {
  const rows = db
    .prepare(
      `SELECT * FROM payment_records
       WHERE user_id = ? AND payment_method = 'Cashfree Secure Checkout'
       ORDER BY updated_at DESC
       LIMIT 30`
    )
    .all(userId) as unknown as PaymentDbRow[];
  return rows.map(mapRowToPublicRecord);
}

export function upsertCashfreePaymentRecordInDb(params: {
  paymentRecordId?: string;
  userId?: string;
  providerOrderId: string;
  cfOrderId?: string;
  cfPaymentId?: string;
  providerPaymentMethod?: string;
  recipientUpiId: string;
  recipientName?: string;
  amount: number;
  paymentNote?: string;
  transactionRef?: string;
  riskScore: number;
  riskClassification: 'Low Risk' | 'Suspicious' | 'High Risk';
  paymentStatus: PaymentLifecycleStatus;
  statusMessage: string;
  serverVerified: boolean;
  webhookVerified: boolean;
  webhookEventType?: string;
}): Omit<ServerPaymentRecord, 'userId'> | null {
  const nowIso = new Date().toISOString();

  // Check by providerOrderId first, then by paymentRecordId owned by userId
  let existing = getPaymentRecordRowByProviderOrderId(params.providerOrderId);
  if (!existing && params.paymentRecordId && params.userId) {
    const candidate = db
      .prepare('SELECT * FROM payment_records WHERE id = ? AND user_id = ?')
      .get(params.paymentRecordId, params.userId) as PaymentDbRow | undefined;
    if (candidate) existing = candidate;
  }

  if (existing) {
    // Only allow webhook updates without userId if the record already exists; otherwise enforce owner check
    if (params.userId && existing.user_id !== params.userId) {
      return null;
    }

    db.prepare(
      `UPDATE payment_records
       SET payment_method = 'Cashfree Secure Checkout',
           provider_order_id = ?,
           cf_order_id = COALESCE(?, cf_order_id),
           cf_payment_id = COALESCE(?, cf_payment_id),
           provider_payment_method = COALESCE(?, provider_payment_method),
           payment_status = ?,
           status_message = ?,
           server_verified = ?,
           webhook_verified = ?,
           webhook_event_type = COALESCE(?, webhook_event_type),
           updated_at = ?
       WHERE id = ?`
    ).run(
      params.providerOrderId,
      params.cfOrderId || null,
      params.cfPaymentId || null,
      params.providerPaymentMethod || null,
      params.paymentStatus,
      params.statusMessage,
      params.serverVerified ? 1 : existing.server_verified,
      params.webhookVerified ? 1 : existing.webhook_verified,
      params.webhookEventType || null,
      nowIso,
      existing.id
    );

    const updated = db
      .prepare('SELECT * FROM payment_records WHERE id = ?')
      .get(existing.id) as unknown as PaymentDbRow;
    return mapRowToPublicRecord(updated);
  }

  if (!params.userId) {
    // Cannot create a brand-new user-scoped record from an unauthenticated webhook alone
    return null;
  }

  const id =
    params.paymentRecordId && /^PAY-\d{4}-[A-F0-9]{8}$/.test(params.paymentRecordId)
      ? params.paymentRecordId
      : generateInternalPaymentId();

  db.prepare(
    `INSERT INTO payment_records (
       id, user_id, recipient_upi_id, recipient_name, amount, currency,
       payment_note, transaction_ref, risk_score, risk_classification,
       payment_method, provider_order_id, cf_order_id, cf_payment_id,
       provider_payment_method, payment_status, status_message, utr_ref,
       server_verified, webhook_verified, webhook_event_type, created_at, updated_at
     ) VALUES (?, ?, ?, ?, ?, 'INR', ?, ?, ?, ?, 'Cashfree Secure Checkout', ?, ?, ?, ?, ?, ?, NULL, ?, ?, ?, ?, ?)`
  ).run(
    id,
    params.userId,
    params.recipientUpiId,
    params.recipientName || null,
    Number(params.amount),
    params.paymentNote || null,
    params.transactionRef || null,
    Math.max(0, Math.min(100, Math.round(params.riskScore))),
    params.riskClassification,
    params.providerOrderId,
    params.cfOrderId || null,
    params.cfPaymentId || null,
    params.providerPaymentMethod || null,
    params.paymentStatus,
    params.statusMessage,
    params.serverVerified ? 1 : 0,
    params.webhookVerified ? 1 : 0,
    params.webhookEventType || null,
    nowIso,
    nowIso
  );

  const created = db
    .prepare('SELECT * FROM payment_records WHERE id = ?')
    .get(id) as unknown as PaymentDbRow;
  return mapRowToPublicRecord(created);
}

export const paymentsRouter = express.Router();

// List ONLY current user's/session's payment records (with optional search query)
paymentsRouter.get('/', (req: Request, res: Response) => {
  const session = requireSession(req, res);
  if (!session) return;

  const q = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';

  const rows = q
    ? (db
        .prepare(
          `SELECT * FROM payment_records
           WHERE user_id = ?
             AND (
               LOWER(id) = ?
               OR LOWER(COALESCE(utr_ref, '')) = ?
               OR LOWER(COALESCE(provider_order_id, '')) = ?
               OR LOWER(COALESCE(transaction_ref, '')) = ?
               OR LOWER(COALESCE(cf_payment_id, '')) = ?
             )
           ORDER BY updated_at DESC
           LIMIT 50`
        )
        .all(session.userId, q, q, q, q, q) as unknown as PaymentDbRow[])
    : (db
        .prepare(
          `SELECT * FROM payment_records
           WHERE user_id = ?
           ORDER BY updated_at DESC
           LIMIT 50`
        )
        .all(session.userId) as unknown as PaymentDbRow[]);

  return res.json({
    payments: rows.map(mapRowToPublicRecord),
  });
});

// Get single payment record (strictly owned by current user/session)
paymentsRouter.get('/:id', (req: Request, res: Response) => {
  const session = requireSession(req, res);
  if (!session) return;

  const id = String(req.params.id || '').trim();
  if (!id) {
    return res.status(400).json({ error: 'Payment record ID is required.', code: 'INVALID_PAYMENT_ID' });
  }

  const row = getPaymentRecordRowById(id);
  if (!row) {
    return res.status(404).json({ error: 'Payment record not found.', code: 'PAYMENT_NOT_FOUND' });
  }

  if (row.user_id !== session.userId) {
    return res.status(403).json({
      error: 'Access denied: you can only view your own payment records.',
      code: 'FORBIDDEN',
    });
  }

  return res.json({ payment: mapRowToPublicRecord(row) });
});

// Create a payment record (or prepare Risk Check Completed / Awaiting Payment)
paymentsRouter.post('/', (req: Request, res: Response) => {
  if (!verifyCsrfIfCookieAuth(req)) {
    return res.status(403).json({ error: 'Invalid request origin.', code: 'CSRF_BLOCKED' });
  }

  const session = requireSession(req, res);
  if (!session) return;

  const sensitiveField = findProhibitedSensitivePayloadField(req.body);
  if (sensitiveField) {
    return res.status(400).json({
      error: 'Security Policy Violation: FinShield never collects or stores UPI PINs, OTPs, or banking passwords.',
      code: 'SENSITIVE_DATA_NOT_ALLOWED',
    });
  }

  const body = req.body ?? {};
  const {
    paymentRecordId,
    upiId,
    preferredPspHandle,
    recipientName,
    amount,
    paymentNote,
    transactionRef,
    paymentMethod,
    paymentStatus,
    riskScore,
    riskClassification,
    utrRef,
    statusMessage,
    localDatabaseMatch,
  } = body;

  const deterministicCheck = evaluateDeterministicUpiRisk({
    upiId: typeof upiId === 'string' ? upiId : '',
    preferredPspHandle: typeof preferredPspHandle === 'string' ? preferredPspHandle : undefined,
    recipientName: typeof recipientName === 'string' ? recipientName.slice(0, 100) : undefined,
    amount: Number(amount),
    transactionNote: typeof paymentNote === 'string' ? paymentNote.slice(0, 140) : undefined,
    transactionRef: typeof transactionRef === 'string' ? transactionRef.slice(0, 35) : undefined,
    reportedDbMatch:
      localDatabaseMatch && typeof localDatabaseMatch === 'object' ? localDatabaseMatch : null,
  });

  if (!deterministicCheck.valid) {
    return res.status(400).json({
      error: deterministicCheck.validationError || 'Valid recipient UPI ID and amount are required.',
      code: 'INVALID_PAYMENT_INPUT',
    });
  }

  const method: PaymentMethodType = VALID_PAYMENT_METHODS.has(paymentMethod)
    ? paymentMethod
    : 'UPI QR';

  // Enforce strict initial status policy: clients can NEVER self-assert 'Successful' via POST
  const requestedStatus: PaymentLifecycleStatus = VALID_PAYMENT_STATUSES.has(paymentStatus)
    ? paymentStatus
    : 'Risk Check Completed';

  if (requestedStatus === 'Successful') {
    return res.status(403).json({
      error:
        'Payment records cannot be created as Successful without server-side gateway verification.',
      code: 'VERIFICATION_REQUIRED',
    });
  }

  const computedScore = Number.isFinite(Number(riskScore))
    ? Math.max(0, Math.min(100, Math.round(Number(riskScore))))
    : deterministicCheck.deterministicScore;
  const computedVerdict =
    riskClassification === 'High Risk' ||
    riskClassification === 'Suspicious' ||
    riskClassification === 'Low Risk'
      ? riskClassification
      : classifyRiskScore(computedScore).verdict;

  if (
    (computedVerdict === 'High Risk' || deterministicCheck.paymentBlocked) &&
    requestedStatus !== 'Created' &&
    requestedStatus !== 'Risk Check Completed' &&
    method !== 'Manual UTR Record'
  ) {
    return res.status(422).json({
      error: 'High-Risk recipients are blocked from entering Awaiting Payment.',
      code: 'HIGH_RISK_BLOCKED',
    });
  }

  let cleanUtr: string | null = null;
  if (typeof utrRef === 'string' && utrRef.trim()) {
    const trimmedUtr = utrRef.trim();
    if (!/^[A-Za-z0-9_-]{6,35}$/.test(trimmedUtr)) {
      return res.status(400).json({
        error: 'UTR / Reference ID must be 6–35 alphanumeric characters.',
        code: 'INVALID_UTR_FORMAT',
      });
    }
    cleanUtr = trimmedUtr;
  }

  const cleanNote =
    typeof paymentNote === 'string' && paymentNote.trim()
      ? paymentNote.trim().slice(0, 140)
      : null;
  const cleanRecipientName =
    typeof recipientName === 'string' && recipientName.trim()
      ? recipientName.trim().slice(0, 100)
      : null;
  const cleanTr =
    typeof transactionRef === 'string' && transactionRef.trim()
      ? transactionRef.trim().replace(/[^a-zA-Z0-9._-]/g, '').slice(0, 35)
      : null;
  const cleanMsg =
    typeof statusMessage === 'string' && statusMessage.trim()
      ? statusMessage.trim().slice(0, 300)
      : requestedStatus === 'Risk Check Completed'
        ? `Risk screening completed (${computedVerdict}, score ${computedScore}/100).`
        : requestedStatus === 'Awaiting Payment'
          ? `Ready via ${method}. Awaiting customer action.`
          : `Payment record ${requestedStatus}.`;

  const nowIso = new Date().toISOString();

  if (typeof paymentRecordId === 'string' && paymentRecordId.trim()) {
    const existing = db
      .prepare('SELECT * FROM payment_records WHERE id = ?')
      .get(paymentRecordId.trim()) as PaymentDbRow | undefined;
    if (existing) {
      if (existing.user_id !== session.userId) {
        return res.status(403).json({
          error: 'Access denied: cannot modify another user’s payment record.',
          code: 'FORBIDDEN',
        });
      }
      if (existing.server_verified === 1 && existing.payment_status === 'Successful') {
        return res.json({ payment: mapRowToPublicRecord(existing) });
      }
      db.prepare(
        `UPDATE payment_records
         SET payment_method = ?,
             payment_status = ?,
             status_message = ?,
             utr_ref = COALESCE(?, utr_ref),
             transaction_ref = COALESCE(?, transaction_ref),
             updated_at = ?
         WHERE id = ? AND user_id = ?`
      ).run(
        method,
        requestedStatus,
        cleanMsg,
        cleanUtr,
        cleanTr,
        nowIso,
        existing.id,
        session.userId
      );
      const updated = db
        .prepare('SELECT * FROM payment_records WHERE id = ?')
        .get(existing.id) as unknown as PaymentDbRow;
      return res.json({ payment: mapRowToPublicRecord(updated) });
    }
  }

  const id = generateInternalPaymentId();
  db.prepare(
    `INSERT INTO payment_records (
       id, user_id, recipient_upi_id, recipient_name, amount, currency,
       payment_note, transaction_ref, risk_score, risk_classification,
       payment_method, provider_order_id, cf_order_id, cf_payment_id,
       provider_payment_method, payment_status, status_message, utr_ref,
       server_verified, webhook_verified, webhook_event_type, created_at, updated_at
     ) VALUES (?, ?, ?, ?, ?, 'INR', ?, ?, ?, ?, ?, NULL, NULL, NULL, NULL, ?, ?, ?, 0, 0, NULL, ?, ?)`
  ).run(
    id,
    session.userId,
    deterministicCheck.effectiveVpa,
    cleanRecipientName,
    Number(Number(amount).toFixed(2)),
    cleanNote,
    cleanTr,
    computedScore,
    computedVerdict,
    method,
    requestedStatus,
    cleanMsg,
    cleanUtr,
    nowIso,
    nowIso
  );

  const created = db
    .prepare('SELECT * FROM payment_records WHERE id = ?')
    .get(id) as unknown as PaymentDbRow;

  return res.status(201).json({
    payment: mapRowToPublicRecord(created),
  });
});

// Update payment status (enforces ownership + prohibits fake 'Successful' without provider verification)
paymentsRouter.patch('/:id/status', (req: Request, res: Response) => {
  if (!verifyCsrfIfCookieAuth(req)) {
    return res.status(403).json({ error: 'Invalid request origin.', code: 'CSRF_BLOCKED' });
  }

  const session = requireSession(req, res);
  if (!session) return;

  const sensitiveField = findProhibitedSensitivePayloadField(req.body);
  if (sensitiveField) {
    return res.status(400).json({
      error: 'Security Policy Violation: FinShield never collects or stores UPI PINs, OTPs, or banking passwords.',
      code: 'SENSITIVE_DATA_NOT_ALLOWED',
    });
  }

  const id = String(req.params.id || '').trim();
  const existing = getPaymentRecordRowById(id);
  if (!existing) {
    return res.status(404).json({ error: 'Payment record not found.', code: 'PAYMENT_NOT_FOUND' });
  }

  if (existing.user_id !== session.userId) {
    return res.status(403).json({
      error: 'Access denied: you can only update your own payment records.',
      code: 'FORBIDDEN',
    });
  }

  const { paymentStatus, paymentMethod, utrRef, statusMessage } = req.body ?? {};
  if (!VALID_PAYMENT_STATUSES.has(paymentStatus)) {
    return res.status(400).json({
      error: 'Invalid payment status value.',
      code: 'INVALID_PAYMENT_STATUS',
    });
  }

  // Strictly block client-side assertion of 'Successful' on unverified flows or Cashfree orders
  if (paymentStatus === 'Successful') {
    return res.status(403).json({
      error:
        existing.payment_method === 'Cashfree Secure Checkout'
          ? 'Cashfree payments can only be marked Successful after server-side Cashfree verification or a signed Cashfree webhook.'
          : 'External UPI QR / Intent payments cannot be marked server-verified Successful without a payment provider confirmation. Use Pending Verification instead.',
      code: 'VERIFICATION_REQUIRED',
    });
  }

  // Do not downgrade an already server-verified Successful payment via client PATCH
  if (existing.server_verified === 1 && existing.payment_status === 'Successful') {
    return res.status(409).json({
      error: 'Server-verified Successful payment status cannot be overwritten from the client.',
      code: 'IMMUTABLE_VERIFIED_STATUS',
    });
  }

  let cleanUtr = existing.utr_ref;
  if (typeof utrRef === 'string' && utrRef.trim()) {
    const trimmedUtr = utrRef.trim();
    if (!/^[A-Za-z0-9_-]{6,35}$/.test(trimmedUtr)) {
      return res.status(400).json({
        error: 'UTR / Reference ID must be 6–35 alphanumeric characters.',
        code: 'INVALID_UTR_FORMAT',
      });
    }
    cleanUtr = trimmedUtr;
  }

  const nextMethod: PaymentMethodType =
    typeof paymentMethod === 'string' && VALID_PAYMENT_METHODS.has(paymentMethod as PaymentMethodType)
      ? (paymentMethod as PaymentMethodType)
      : (existing.payment_method as PaymentMethodType);

  const cleanMsg =
    typeof statusMessage === 'string' && statusMessage.trim()
      ? statusMessage.trim().slice(0, 300)
      : existing.status_message;

  const nowIso = new Date().toISOString();
  db.prepare(
    `UPDATE payment_records
     SET payment_method = ?,
         payment_status = ?,
         utr_ref = ?,
         status_message = ?,
         updated_at = ?
     WHERE id = ? AND user_id = ?`
  ).run(nextMethod, paymentStatus, cleanUtr, cleanMsg, nowIso, existing.id, session.userId);

  const updated = db
    .prepare('SELECT * FROM payment_records WHERE id = ?')
    .get(existing.id) as unknown as PaymentDbRow;

  return res.json({ payment: mapRowToPublicRecord(updated) });
});
