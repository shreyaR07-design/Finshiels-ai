import {
  SecurePayTransactionRecord,
  SecurePayTransactionStatus,
  UpiFraudDatabaseEntry,
  UpiQrParsedDetails,
} from '../types';

const REPORTED_UPI_DB_KEY = 'finshield_reported_upi_db_v1';
const SECURE_PAY_TXNS_KEY = 'finshield_secure_pay_txns_v1';

export const SEED_REPORTED_UPI_DATABASE: UpiFraudDatabaseEntry[] = [
  {
    upiId: 'refund_helpdesk99@ybl',
    reportCount: 48,
    category: 'Fake Refund Collect Trap',
    reportedReason:
      'Used in fraudulent PhonePe/GPay collect requests disguised as e-commerce excess delivery refunds.',
    lastReported: '2026-11-24',
    severity: 'Critical',
  },
  {
    upiId: 'kyc.update.sbi@okaxis',
    reportCount: 112,
    category: 'Bank KYC Impersonation',
    reportedReason:
      'Impersonates SBI KYC verification officer and demands ₹10 token fee or collects funds via phishing links.',
    lastReported: '2026-11-26',
    severity: 'Critical',
  },
  {
    upiId: 'army.canteen.pay@paytm',
    reportCount: 67,
    category: 'OLX / Marketplace QR Reversal',
    reportedReason:
      'Attacker poses as armed forces buyer on classifieds and sends payment QR claiming recipient will receive advance.',
    lastReported: '2026-11-25',
    severity: 'Critical',
  },
  {
    upiId: 'electricity.discom1@ibl',
    reportCount: 39,
    category: 'Utility Disconnection Extortion',
    reportedReason:
      'Demands immediate small payment under threat of 9:30 PM power disconnection.',
    lastReported: '2026-11-23',
    severity: 'High',
  },
  {
    upiId: 'lottery.claim.win@okicici',
    reportCount: 84,
    category: 'Advance Fee / Lottery Scam',
    reportedReason:
      'Collects GST/processing deposit promising bogus prize payout.',
    lastReported: '2026-11-22',
    severity: 'Critical',
  },
  {
    upiId: 'mule.settlement9912@axl',
    reportCount: 23,
    category: 'Mule Account Structuring',
    reportedReason:
      'Flagged in high-velocity ₹99,990 threshold structuring transfers during off-hours.',
    lastReported: '2026-11-26',
    severity: 'Critical',
  },
];

export const KNOWN_NPCI_PSP_HANDLES = new Set([
  'okaxis',
  'okhdfcbank',
  'okicici',
  'oksbi',
  'ybl',
  'ibl',
  'axl',
  'paytm',
  'ptyes',
  'ptaxis',
  'pthdfc',
  'ptsbi',
  'upi',
  'apl',
  'yapl',
  'rapl',
  'icici',
  'sbi',
  'hdfcbank',
  'axisbank',
  'kotak',
  'barodampay',
  'fbl',
  'indus',
  'federal',
  'cnrb',
  'pingpay',
  'waaxis',
  'wahdfcbank',
  'waicici',
  'wasbi',
  'jupiteraxis',
  'sliceaxis',
  'naviaxis',
  'freecharge',
  'airtel',
  'jio',
  'postbank',
]);

export const SAMPLE_UPI_QR_PRESETS = [
  {
    id: 'qr-safe-merchant',
    label: 'Retail Cafe Merchant QR',
    badge: 'Low Risk Test',
    uri: 'upi://pay?pa=bluebottle.roasters@okhdfcbank&pn=Blue%20Bottle%20Roasters&am=450.00&cu=INR&tn=Invoice%201042%20Coffee&mc=5814',
  },
  {
    id: 'qr-suspicious-unverified',
    label: 'Unverified Advance Deposit QR',
    badge: 'Suspicious Test',
    uri: 'upi://pay?pa=fastcash.support91@quickpay&pn=Instant%20Processing%20Desk&am=18500&cu=INR&tn=Urgent%20registration%20deposit%20refund%20claim',
  },
  {
    id: 'qr-highrisk-fraud-db',
    label: 'Reported Scam Collect QR',
    badge: 'High Risk Test',
    uri: 'upi://pay?pa=kyc.update.sbi@okaxis&pn=SBI%20KYC%20Helpdesk&am=4999&cu=INR&tn=Urgent%20KYC%20verification%20penalty%20avoid%20block&mode=02',
  },
];

const UPI_VPA_REGEX = /^[a-zA-Z0-9._-]{2,256}@[a-zA-Z0-9.-]{2,64}$/;

export function isValidUpiId(upiId: string): boolean {
  const trimmed = upiId.trim();
  if (!trimmed || /[\s<>'"`;()]/.test(trimmed)) return false;
  return UPI_VPA_REGEX.test(trimmed);
}

export function getUpiHandle(upiId: string): string {
  const parts = upiId.trim().toLowerCase().split('@');
  return parts.length === 2 ? parts[1] : '';
}

export function isKnownNpciHandle(upiId: string): boolean {
  const handle = getUpiHandle(upiId);
  return KNOWN_NPCI_PSP_HANDLES.has(handle);
}

/**
 * Safely parses a scanned QR payload or pasted UPI URI without executing scripts or navigating.
 */
export function parseUpiQrString(
  rawText: string,
  source: UpiQrParsedDetails['source'] = 'qr_uri'
): { ok: true; data: UpiQrParsedDetails } | { ok: false; error: string } {
  const trimmed = rawText.trim();
  if (!trimmed) {
    return { ok: false, error: 'Scanned payload is empty.' };
  }

  // Case 1: Standard NPCI upi://pay?... URI
  if (/^upi:\/\/pay\?/i.test(trimmed)) {
    try {
      const queryPart = trimmed.slice(trimmed.indexOf('?') + 1);
      const params = new URLSearchParams(queryPart);
      const pa = (params.get('pa') || '').trim();
      if (!pa || !isValidUpiId(pa)) {
        return {
          ok: false,
          error: 'QR code contains a UPI link, but the recipient UPI ID (pa) is missing or malformed.',
        };
      }

      const rawAmount = (params.get('am') || '').trim();
      const validAmount =
        rawAmount && /^\d+(\.\d{1,2})?$/.test(rawAmount) ? rawAmount : undefined;

      return {
        ok: true,
        data: {
          rawUri: trimmed,
          upiId: pa,
          recipientName: (params.get('pn') || '').trim() || undefined,
          amount: validAmount,
          currency: (params.get('cu') || 'INR').trim().toUpperCase(),
          transactionNote: (params.get('tn') || '').trim() || undefined,
          merchantCode: (params.get('mc') || '').trim() || undefined,
          transactionRef: (params.get('tr') || '').trim() || undefined,
          mode: (params.get('mode') || '').trim() || undefined,
          source,
          isVerifiedQrFormat: true,
        },
      };
    } catch {
      return { ok: false, error: 'Unable to parse UPI QR parameters.' };
    }
  }

  // Case 2: Non-UPI URL inside QR (potential phishing redirect QR)
  if (/^https?:\/\//i.test(trimmed) || /^javascript:/i.test(trimmed)) {
    return {
      ok: false,
      error:
        'This QR code points to a web link rather than an official UPI payment address (upi://pay). Do not open unknown payment links.',
    };
  }

  // Case 3: Plain UPI VPA inside QR
  if (isValidUpiId(trimmed)) {
    return {
      ok: true,
      data: {
        rawUri: `upi://pay?pa=${encodeURIComponent(trimmed)}&cu=INR`,
        upiId: trimmed,
        currency: 'INR',
        source,
        isVerifiedQrFormat: false,
      },
    };
  }

  return {
    ok: false,
    error: 'QR code does not contain a valid UPI payment payload or VPA (example: name@bank).',
  };
}

export interface ValidatedUpiUriResult {
  ok: true;
  uri: string;
  upiId: string;
  payeeName: string;
  payeeNameSource: 'confirmed' | 'derived_from_vpa';
  formattedAmount: string;
  currency: 'INR';
  transactionNote?: string;
}

export interface UpiIntentDeviceInfo {
  platform: 'android' | 'ios' | 'desktop';
  supportsDirectUpiIntent: boolean;
  isInIframe: boolean;
  label: string;
  unsupportedReason?: string;
}

function sanitizeUpiTextParam(raw: string, maxLength: number): string {
  return raw
    .replace(/[\u0000-\u001F\u007F<>`"'\\]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLength);
}

/**
 * Validates and builds a strict NPCI-compatible upi://pay URI using RFC 3986
 * percent-encoding (%20 for spaces rather than '+') and validated VPA/amount.
 * Never includes UPI PINs, OTPs, or sensitive credentials.
 */
export function buildValidatedUpiPaymentUri(params: {
  upiId: string;
  recipientName?: string;
  amount: number;
  transactionNote?: string;
}): ValidatedUpiUriResult | { ok: false; error: string } {
  const cleanVpa = typeof params.upiId === 'string' ? params.upiId.trim() : '';
  if (!isValidUpiId(cleanVpa)) {
    return {
      ok: false,
      error: 'Cannot generate UPI payment URI: confirmed payee VPA is missing or invalid.',
    };
  }

  const numericAmount = Number(params.amount);
  if (!Number.isFinite(numericAmount) || numericAmount <= 0 || numericAmount > 10000000) {
    return {
      ok: false,
      error: 'Cannot generate UPI payment URI: payment amount must be between ₹1 and ₹1,00,00,000.',
    };
  }

  const [vpaUser, vpaHandle] = cleanVpa.split('@');
  const safeVpa = `${encodeURIComponent(vpaUser)}@${encodeURIComponent(vpaHandle)}`;

  const cleanedName = params.recipientName ? sanitizeUpiTextParam(params.recipientName, 60) : '';
  const derivedFallback = sanitizeUpiTextParam(vpaUser.replace(/[._-]+/g, ' '), 60) || 'UPI Payee';
  const payeeName = cleanedName || derivedFallback;
  const payeeNameSource: 'confirmed' | 'derived_from_vpa' = cleanedName
    ? 'confirmed'
    : 'derived_from_vpa';

  const formattedAmount = numericAmount.toFixed(2);
  const queryParts: string[] = [
    `pa=${safeVpa}`,
    `pn=${encodeURIComponent(payeeName)}`,
    `am=${encodeURIComponent(formattedAmount)}`,
    'cu=INR',
  ];

  const cleanedNote = params.transactionNote
    ? sanitizeUpiTextParam(params.transactionNote, 80)
    : '';
  if (cleanedNote) {
    queryParts.push(`tn=${encodeURIComponent(cleanedNote)}`);
  }

  return {
    ok: true,
    uri: `upi://pay?${queryParts.join('&')}`,
    upiId: cleanVpa,
    payeeName,
    payeeNameSource,
    formattedAmount,
    currency: 'INR',
    transactionNote: cleanedNote || undefined,
  };
}

/**
 * Builds a sanitized upi://pay deep link for external supported UPI apps.
 * Never includes PIN or sensitive bank credentials.
 */
export function buildSafeUpiDeepLink(params: {
  upiId: string;
  recipientName?: string;
  amount: number;
  transactionNote?: string;
}): string {
  const result = buildValidatedUpiPaymentUri(params);
  return result.ok ? result.uri : '';
}

/**
 * Detects whether the current browser supports Android generic upi://pay app intents.
 */
export function detectUpiIntentDevice(): UpiIntentDeviceInfo {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return {
      platform: 'desktop',
      supportsDirectUpiIntent: false,
      isInIframe: false,
      label: 'Desktop Browser',
      unsupportedReason:
        'Direct upi://pay mobile app intents are only supported on Android mobile devices.',
    };
  }

  const ua = navigator.userAgent || '';
  let isInIframe = false;
  try {
    isInIframe = window.self !== window.top;
  } catch {
    isInIframe = true;
  }

  const isAndroid = /Android/i.test(ua);
  const isIOS =
    /iPhone|iPad|iPod/i.test(ua) ||
    (/Macintosh/i.test(ua) && (navigator.maxTouchPoints || 0) > 1);

  if (isAndroid) {
    return {
      platform: 'android',
      supportsDirectUpiIntent: true,
      isInIframe,
      label: 'Android Mobile Browser',
    };
  }

  if (isIOS) {
    return {
      platform: 'ios',
      supportsDirectUpiIntent: false,
      isInIframe,
      label: 'iOS Mobile Browser',
      unsupportedReason:
        'iOS browsers do not support Android generic upi://pay intents. Use Cashfree Hosted Checkout above, or scan/copy the UPI QR details into Google Pay, PhonePe, or Paytm.',
    };
  }

  return {
    platform: 'desktop',
    supportsDirectUpiIntent: false,
    isInIframe,
    label: 'Desktop Browser',
    unsupportedReason:
      'Desktop browsers cannot launch mobile UPI apps directly. Scan the UPI QR code below using any mobile UPI app, or use Cashfree Hosted Checkout above.',
  };
}

export function getReportedUpiDatabase(): UpiFraudDatabaseEntry[] {
  try {
    const raw = localStorage.getItem(REPORTED_UPI_DB_KEY);
    if (!raw) {
      localStorage.setItem(
        REPORTED_UPI_DB_KEY,
        JSON.stringify(SEED_REPORTED_UPI_DATABASE)
      );
      return SEED_REPORTED_UPI_DATABASE;
    }
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : SEED_REPORTED_UPI_DATABASE;
  } catch {
    return SEED_REPORTED_UPI_DATABASE;
  }
}

export function reportSuspiciousUpiId(
  upiId: string,
  reason: string,
  category = 'User Reported Fraud VPA'
): UpiFraudDatabaseEntry[] {
  const normalized = upiId.trim().toLowerCase();
  const db = getReportedUpiDatabase();
  const existingIdx = db.findIndex((e) => e.upiId.toLowerCase() === normalized);
  const today = new Date().toISOString().slice(0, 10);

  let updated: UpiFraudDatabaseEntry[];
  if (existingIdx >= 0) {
    updated = db.map((entry, idx) =>
      idx === existingIdx
        ? {
            ...entry,
            reportCount: entry.reportCount + 1,
            reportedReason: reason || entry.reportedReason,
            lastReported: today,
          }
        : entry
    );
  } else {
    updated = [
      {
        upiId: normalized,
        reportCount: 1,
        category,
        reportedReason: reason || 'Reported as suspicious payment recipient inside FinShield Secure Pay.',
        lastReported: today,
        severity: 'High',
      },
      ...db,
    ];
  }

  try {
    localStorage.setItem(REPORTED_UPI_DB_KEY, JSON.stringify(updated));
  } catch (e) {
    console.error('Failed to persist reported UPI entry', e);
  }
  return updated;
}

export function matchReportedUpiDatabase(upiId: string): UpiFraudDatabaseEntry | null {
  const normalized = upiId.trim().toLowerCase();
  const db = getReportedUpiDatabase();
  return db.find((e) => e.upiId.toLowerCase() === normalized) || null;
}

export function getSecurePayTransactions(): SecurePayTransactionRecord[] {
  try {
    const raw = localStorage.getItem(SECURE_PAY_TXNS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveSecurePayTransaction(
  record: Omit<SecurePayTransactionRecord, 'id' | 'createdAt' | 'updatedAt'>
): SecurePayTransactionRecord[] {
  const current = getSecurePayTransactions();
  const now = new Date().toISOString();
  const created: SecurePayTransactionRecord = {
    ...record,
    id: `sp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    createdAt: now,
    updatedAt: now,
  };
  const updated = [created, ...current].slice(0, 30);
  try {
    localStorage.setItem(SECURE_PAY_TXNS_KEY, JSON.stringify(updated));
  } catch (e) {
    console.error('Failed to save Secure Pay transaction', e);
  }
  return updated;
}

export function updateSecurePayTransactionStatus(
  id: string,
  status: SecurePayTransactionStatus,
  utrOrTxnId?: string,
  providerMessage?: string
): SecurePayTransactionRecord[] {
  const current = getSecurePayTransactions();
  const now = new Date().toISOString();
  const updated = current.map((tx) =>
    tx.id === id
      ? {
          ...tx,
          status,
          utrOrTxnId: utrOrTxnId?.trim() || tx.utrOrTxnId,
          providerMessage: providerMessage || tx.providerMessage,
          updatedAt: now,
        }
      : tx
  );
  try {
    localStorage.setItem(SECURE_PAY_TXNS_KEY, JSON.stringify(updated));
  } catch (e) {
    console.error('Failed to update Secure Pay transaction', e);
  }
  return updated;
}

export function lookupSecurePayTransactionByUtr(
  utrQuery: string
): SecurePayTransactionRecord | null {
  const needle = utrQuery.trim().toLowerCase();
  if (!needle) return null;
  const current = getSecurePayTransactions();
  return (
    current.find(
      (tx) =>
        tx.utrOrTxnId.toLowerCase() === needle ||
        (tx.cashfreeOrderId && tx.cashfreeOrderId.toLowerCase() === needle) ||
        (tx.cfPaymentId && tx.cfPaymentId.toLowerCase() === needle)
    ) || null
  );
}

export function upsertCashfreeTransactionRecord(params: {
  orderId: string;
  cfOrderId?: string;
  cfPaymentId?: string;
  upiId?: string;
  recipientName?: string;
  amount: number;
  currency?: string;
  transactionNote?: string;
  status: SecurePayTransactionStatus;
  paymentMethod?: string;
  riskScore?: number;
  verdict?: SecurePayTransactionRecord['verdict'];
  providerMessage: string;
  backendVerified: boolean;
  webhookVerified?: boolean;
}): { list: SecurePayTransactionRecord[]; record: SecurePayTransactionRecord } {
  const current = getSecurePayTransactions();
  const now = new Date().toISOString();
  const existingIdx = current.findIndex(
    (tx) => tx.cashfreeOrderId === params.orderId || tx.utrOrTxnId === params.orderId
  );

  let record: SecurePayTransactionRecord;
  let updated: SecurePayTransactionRecord[];

  if (existingIdx >= 0) {
    const existing = current[existingIdx];
    record = {
      ...existing,
      utrOrTxnId: params.cfPaymentId ? `CF-${params.cfPaymentId}` : existing.utrOrTxnId,
      cfOrderId: params.cfOrderId || existing.cfOrderId,
      cfPaymentId: params.cfPaymentId || existing.cfPaymentId,
      paymentMethod: params.paymentMethod || existing.paymentMethod,
      status: params.status,
      providerMessage: params.providerMessage,
      backendVerified: params.backendVerified,
      webhookVerified: params.webhookVerified ?? existing.webhookVerified,
      updatedAt: now,
    };
    updated = current.map((tx, idx) => (idx === existingIdx ? record : tx));
  } else {
    record = {
      id: `sp-cf-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      utrOrTxnId: params.cfPaymentId ? `CF-${params.cfPaymentId}` : params.orderId,
      cashfreeOrderId: params.orderId,
      cfOrderId: params.cfOrderId,
      cfPaymentId: params.cfPaymentId,
      upiId: params.upiId || 'cashfree-checkout@upi',
      recipientName: params.recipientName,
      amount: params.amount,
      currency: params.currency || 'INR',
      transactionNote: params.transactionNote,
      status: params.status,
      providerMode: 'Cashfree Test Gateway',
      paymentMethod: params.paymentMethod,
      riskScore: params.riskScore ?? 10,
      verdict: params.verdict ?? 'Low Risk',
      providerMessage: params.providerMessage,
      isDemo: false,
      backendVerified: params.backendVerified,
      webhookVerified: params.webhookVerified,
      createdAt: now,
      updatedAt: now,
    };
    updated = [record, ...current].slice(0, 30);
  }

  try {
    localStorage.setItem(SECURE_PAY_TXNS_KEY, JSON.stringify(updated));
  } catch (e) {
    console.error('Failed to persist Cashfree Secure Pay transaction', e);
  }

  return { list: updated, record };
}

