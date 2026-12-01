import {
  SecurePayTransactionRecord,
  SecurePayTransactionStatus,
  UpiFraudDatabaseEntry,
  UpiQrParsedDetails,
} from '../types';
import type { AppLanguage } from '../i18n/types';
import {
  isValidUpiOrMobileTarget,
  normalizeIndianMobileTarget,
} from './securePayRiskLogic';

import { getISTCalendarDayKey } from '../utils/dateTime';

const engL = (lang: AppLanguage, enText: string, knText: string, hiText: string) =>
  lang === 'kn' ? knText : lang === 'hi' ? hiText : enText;

const REPORTED_UPI_DB_KEY = 'finshield_reported_upi_db_v1';
const SECURE_PAY_TXNS_KEY = 'finshield_secure_pay_txns_v1';

const recentIstDay = (daysAgo: number): string =>
  getISTCalendarDayKey(Date.now() - daysAgo * 86400000);

export const SEED_REPORTED_UPI_DATABASE: UpiFraudDatabaseEntry[] = [
  {
    upiId: 'refund_helpdesk99@ybl',
    reportCount: 48,
    category: 'Fake Refund Collect Trap',
    reportedReason:
      'Used in fraudulent PhonePe/GPay collect requests disguised as e-commerce excess delivery refunds.',
    lastReported: recentIstDay(3),
    severity: 'Critical',
  },
  {
    upiId: 'kyc.update.sbi@okaxis',
    reportCount: 112,
    category: 'Bank KYC Impersonation',
    reportedReason:
      'Impersonates SBI KYC verification officer and demands ₹10 token fee or collects funds via phishing links.',
    lastReported: recentIstDay(1),
    severity: 'Critical',
  },
  {
    upiId: 'army.canteen.pay@paytm',
    reportCount: 67,
    category: 'OLX / Marketplace QR Reversal',
    reportedReason:
      'Attacker poses as armed forces buyer on classifieds and sends payment QR claiming recipient will receive advance.',
    lastReported: recentIstDay(2),
    severity: 'Critical',
  },
  {
    upiId: 'electricity.discom1@ibl',
    reportCount: 39,
    category: 'Utility Disconnection Extortion',
    reportedReason:
      'Demands immediate small payment under threat of 9:30 PM power disconnection.',
    lastReported: recentIstDay(4),
    severity: 'High',
  },
  {
    upiId: 'lottery.claim.win@okicici',
    reportCount: 84,
    category: 'Advance Fee / Lottery Scam',
    reportedReason:
      'Collects GST/processing deposit promising bogus prize payout.',
    lastReported: recentIstDay(5),
    severity: 'Critical',
  },
  {
    upiId: 'mule.settlement9912@axl',
    reportCount: 23,
    category: 'Mule Account Structuring',
    reportedReason:
      'Flagged in high-velocity ₹99,990 threshold structuring transfers during off-hours.',
    lastReported: recentIstDay(1),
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

export const MOBILE_PSP_HANDLE_OPTIONS = [
  { handle: 'upi', label: '@upi (Universal NPCI Number Mapper)' },
  { handle: 'ybl', label: '@ybl (PhonePe / Yes Bank)' },
  { handle: 'okaxis', label: '@okaxis (Google Pay / Axis)' },
  { handle: 'okicici', label: '@okicici (Google Pay / ICICI)' },
  { handle: 'oksbi', label: '@oksbi (Google Pay / SBI)' },
  { handle: 'paytm', label: '@paytm (Paytm)' },
];

export function getMobilePspHandleOptions(language: AppLanguage = 'en') {
  return [
    {
      handle: 'upi',
      label: engL(
        language,
        '@upi (Universal NPCI Number Mapper)',
        '@upi (ಸಾರ್ವತ್ರಿಕ NPCI ಸಂಖ್ಯೆ ಮ್ಯಾಪರ್)',
        '@upi (सार्वभौमिक NPCI नंबर मैपर)'
      ),
    },
    {
      handle: 'ybl',
      label: engL(
        language,
        '@ybl (PhonePe / Yes Bank)',
        '@ybl (PhonePe / ಯೆಸ್ ಬ್ಯಾಂಕ್)',
        '@ybl (PhonePe / यस बैंक)'
      ),
    },
    {
      handle: 'okaxis',
      label: engL(
        language,
        '@okaxis (Google Pay / Axis)',
        '@okaxis (Google Pay / ಆಕ್ಸಿಸ್)',
        '@okaxis (Google Pay / एक्सिस)'
      ),
    },
    {
      handle: 'okicici',
      label: engL(
        language,
        '@okicici (Google Pay / ICICI)',
        '@okicici (Google Pay / ICICI)',
        '@okicici (Google Pay / ICICI)'
      ),
    },
    {
      handle: 'oksbi',
      label: engL(
        language,
        '@oksbi (Google Pay / SBI)',
        '@oksbi (Google Pay / SBI)',
        '@oksbi (Google Pay / SBI)'
      ),
    },
    {
      handle: 'paytm',
      label: '@paytm (Paytm)',
    },
  ];
}

export const SAMPLE_UPI_QR_PRESETS = [
  {
    id: 'qr-safe-merchant',
    label: 'Retail Cafe Merchant QR',
    badge: 'Safe / Low Risk Test',
    uri: 'upi://pay?pa=bluebottle.roasters@okhdfcbank&pn=Blue%20Bottle%20Roasters&am=450.00&cu=INR&tn=Invoice%201042%20Coffee&tr=FSCAFE1042&mc=5814',
  },
  {
    id: 'qr-suspicious-unverified',
    label: 'Unverified Advance Deposit QR',
    badge: 'Suspicious Test',
    uri: 'upi://pay?pa=fastcash.support91@quickpay&pn=Instant%20Processing%20Desk&am=18500&cu=INR&tn=Urgent%20registration%20deposit%20refund%20claim&tr=DEP881920',
  },
  {
    id: 'qr-highrisk-fraud-db',
    label: 'Reported Scam Collect QR',
    badge: 'High Risk Test',
    uri: 'upi://pay?pa=kyc.update.sbi@okaxis&pn=SBI%20KYC%20Helpdesk&am=4999&cu=INR&tn=Urgent%20KYC%20verification%20penalty%20avoid%20block&tr=KYCBLOCK99&mode=02',
  },
];

export function getSampleUpiQrPresets(language: AppLanguage = 'en') {
  return [
    {
      ...SAMPLE_UPI_QR_PRESETS[0],
      label: engL(
        language,
        'Retail Cafe Merchant QR',
        'ರಿಟೇಲ್ ಕೆಫೆ ವ್ಯಾಪಾರಿ QR',
        'रिटेल कैफ़े मर्चेंट QR'
      ),
      badge: engL(
        language,
        'Safe / Low Risk Test',
        'ಸುರಕ್ಷಿತ / ಕಡಿಮೆ ಅಪಾಯದ ಪರೀಕ್ಷೆ',
        'सुरक्षित / कम जोखिम परीक्षण'
      ),
    },
    {
      ...SAMPLE_UPI_QR_PRESETS[1],
      label: engL(
        language,
        'Unverified Advance Deposit QR',
        'ಪರಿಶೀಲಿಸದ ಮುಂಗಡ ಠೇವಣಿ QR',
        'असत्यापित अग्रिम जमा QR'
      ),
      badge: engL(language, 'Suspicious Test', 'ಅನುಮಾನಾಸ್ಪದ ಪರೀಕ್ಷೆ', 'संदिग्ध परीक्षण'),
    },
    {
      ...SAMPLE_UPI_QR_PRESETS[2],
      label: engL(
        language,
        'Reported Scam Collect QR',
        'ವರದಿಯಾದ ವಂಚನೆ ಕಲೆಕ್ಟ್ QR',
        'रिपोर्ट किया गया घोटाला कलेक्ट QR'
      ),
      badge: engL(language, 'High Risk Test', 'ಹೆಚ್ಚಿನ ಅಪಾಯದ ಪರೀಕ್ಷೆ', 'उच्च जोखिम परीक्षण'),
    },
  ];
}

const UPI_VPA_REGEX = /^[a-zA-Z0-9._-]{2,256}@[a-zA-Z0-9.-]{2,64}$/;

export function isValidUpiId(upiId: string): boolean {
  const trimmed = upiId.trim();
  if (!trimmed || /[\s<>'"`;()]/.test(trimmed)) return false;
  return UPI_VPA_REGEX.test(trimmed);
}

export function isValidRecipientIdentifier(input: string): boolean {
  return isValidUpiOrMobileTarget(input);
}

export function normalizeMobileNumberInput(input: string): string | null {
  return normalizeIndianMobileTarget(input);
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
  source: UpiQrParsedDetails['source'] = 'qr_uri',
  language: AppLanguage = 'en'
): { ok: true; data: UpiQrParsedDetails } | { ok: false; error: string } {
  const trimmed = rawText.trim();
  if (!trimmed) {
    return {
      ok: false,
      error: engL(
        language,
        'Scanned payload is empty.',
        'ಸ್ಕ್ಯಾನ್ ಮಾಡಿದ ಮಾಹಿತಿ ಖಾಲಿಯಾಗಿದೆ.',
        'स्कैन किया गया पेलोड खाली है।'
      ),
    };
  }

  // Case 1: Standard NPCI upi://pay?... URI
  if (/^upi:\/\/pay\?/i.test(trimmed)) {
    try {
      const queryPart = trimmed.slice(trimmed.indexOf('?') + 1);
      const params = new URLSearchParams(queryPart);
      const pa = (params.get('pa') || '').trim();
      const mobilePa = normalizeIndianMobileTarget(pa);
      if (!pa || (!isValidUpiId(pa) && !mobilePa)) {
        return {
          ok: false,
          error: engL(
            language,
            'QR code contains a UPI link, but the recipient UPI ID (pa) is missing or malformed.',
            'QR ಕೋಡ್‌ನಲ್ಲಿ UPI ಲಿಂಕ್ ಇದೆ, ಆದರೆ ಸ್ವೀಕರಿಸುವವರ UPI ID (pa) ಕಾಣೆಯಾಗಿದೆ ಅಥವಾ ತಪ್ಪಾಗಿದೆ.',
            'QR कोड में UPI लिंक है, लेकिन प्राप्तकर्ता UPI ID (pa) गायब या गलत है।'
          ),
        };
      }

      const rawAmount = (params.get('am') || '').trim();
      const validAmount =
        rawAmount && /^\d+(\.\d{1,2})?$/.test(rawAmount) ? rawAmount : undefined;

      return {
        ok: true,
        data: {
          rawUri: trimmed,
          upiId: mobilePa || pa,
          inputType: mobilePa ? 'mobile' : 'vpa',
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
      return {
        ok: false,
        error: engL(
          language,
          'Unable to parse UPI QR parameters.',
          'UPI QR ವಿವರಗಳನ್ನು ಓದಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ.',
          'UPI QR पैरामीटर पार्स करने में असमर्थ।'
        ),
      };
    }
  }

  // Case 2: Non-UPI URL inside QR (potential phishing redirect QR)
  if (/^https?:\/\//i.test(trimmed) || /^javascript:/i.test(trimmed) || /^data:/i.test(trimmed)) {
    return {
      ok: false,
      error: engL(
        language,
        'This QR code points to a web link rather than an official UPI payment address (upi://pay). Do not open unknown payment links.',
        'ಈ QR ಕೋಡ್ ಅಧಿಕೃತ UPI ವಿಳಾಸದ ಬದಲು ವೆಬ್ ಲಿಂಕ್‌ಗೆ ನಿರ್ದೇಶಿಸುತ್ತದೆ. ಅಜ್ಞಾತ ಪಾವತಿ ಲಿಂಕ್‌ಗಳನ್ನು ತೆರೆಯಬೇಡಿ.',
        'यह QR कोड आधिकारिक UPI पते (upi://pay) के बजाय वेब लिंक की ओर ले जाता है। अज्ञात भुगतान लिंक न खोलें।'
      ),
    };
  }

  // Case 3: Plain UPI VPA or 10-digit Indian mobile number inside QR
  if (isValidUpiId(trimmed)) {
    return {
      ok: true,
      data: {
        rawUri: `upi://pay?pa=${encodeURIComponent(trimmed)}&cu=INR`,
        upiId: trimmed,
        inputType: 'vpa',
        currency: 'INR',
        source,
        isVerifiedQrFormat: false,
      },
    };
  }

  const normalizedMobile = normalizeIndianMobileTarget(trimmed);
  if (normalizedMobile) {
    return {
      ok: true,
      data: {
        rawUri: `upi://pay?pa=${encodeURIComponent(`${normalizedMobile}@upi`)}&cu=INR`,
        upiId: normalizedMobile,
        inputType: 'mobile',
        currency: 'INR',
        source,
        isVerifiedQrFormat: false,
      },
    };
  }

  return {
    ok: false,
    error: engL(
      language,
      'QR code does not contain a valid UPI payment payload, VPA (name@bank), or 10-digit mobile number.',
      'QR ಕೋಡ್‌ನಲ್ಲಿ ಮಾನ್ಯವಾದ UPI ಪಾವತಿ ಮಾಹಿತಿ, VPA (name@bank), ಅಥವಾ 10-ಅಂಕಿಯ ಮೊಬೈಲ್ ಸಂಖ್ಯೆ ಇಲ್ಲ.',
      'QR कोड में मान्य UPI भुगतान विवरण, VPA (name@bank), या 10-अंकीय मोबाइल नंबर नहीं है।'
    ),
  };
}

export interface ValidatedUpiUriResult {
  ok: true;
  uri: string;
  queryString: string;
  upiId: string;
  originalTarget: string;
  isMobileDerivedVpa: boolean;
  payeeName: string;
  payeeNameSource: 'confirmed' | 'derived_from_vpa';
  formattedAmount: string;
  currency: 'INR';
  transactionNote?: string;
  transactionRef?: string;
}

export interface SupportedUpiAppLink {
  id: 'generic' | 'gpay' | 'phonepe' | 'paytm';
  label: string;
  shortTag: string;
  description: string;
  uri: string;
  supportedOnPlatform: boolean;
}

export interface UpiIntentDeviceInfo {
  platform: 'android' | 'ios' | 'desktop';
  isMobile: boolean;
  supportsDirectUpiIntent: boolean;
  isInIframe: boolean;
  label: string;
  unsupportedReason?: string;
}

export function generateDirectUpiTransactionRef(): string {
  const ts = Date.now().toString(36).toUpperCase();
  const rand = Math.random().toString(36).slice(2, 6).toUpperCase();
  return `FSUPI${ts}${rand}`.slice(0, 32);
}

const ACTIVE_DIRECT_UPI_INTENT_KEY = 'finshield_active_upi_intent_v1';

export interface ActiveDirectUpiIntentContext {
  intentId?: string;
  ledgerTxId: string;
  upiId: string;
  recipientName?: string;
  amount: number;
  transactionNote?: string;
  transactionRef: string;
  selectedAppId: SupportedUpiAppLink['id'];
  selectedAppLabel: string;
  launchedAt: string;
}

export function saveActiveDirectUpiIntentContext(ctx: ActiveDirectUpiIntentContext): void {
  try {
    localStorage.setItem(ACTIVE_DIRECT_UPI_INTENT_KEY, JSON.stringify(ctx));
  } catch {
    // ignore storage errors
  }
}

export function getActiveDirectUpiIntentContext(): ActiveDirectUpiIntentContext | null {
  try {
    const raw = localStorage.getItem(ACTIVE_DIRECT_UPI_INTENT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed.upiId !== 'string' || typeof parsed.launchedAt !== 'string') {
      return null;
    }
    // Expire stale return context after 30 minutes
    const ageMs = Date.now() - Date.parse(parsed.launchedAt);
    if (!Number.isFinite(ageMs) || ageMs < 0 || ageMs > 30 * 60 * 1000) {
      localStorage.removeItem(ACTIVE_DIRECT_UPI_INTENT_KEY);
      return null;
    }
    return parsed as ActiveDirectUpiIntentContext;
  } catch {
    return null;
  }
}

export function clearActiveDirectUpiIntentContext(): void {
  try {
    localStorage.removeItem(ACTIVE_DIRECT_UPI_INTENT_KEY);
  } catch {
    // ignore
  }
}

function sanitizeUpiTextParam(raw: string, maxLength: number): string {
  return raw
    .replace(/[\u0000-\u001F\u007F<>`"'\\]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLength);
}

export interface ConstructUpiPayUriParams {
  pa: string;
  pn?: string;
  am: number | string;
  cu?: string;
  tn?: string;
  tr?: string;
  preferredPspHandle?: string;
}

/**
 * Constructs a strict NPCI-compliant 'upi://pay' URI string including
 * 'pa' (payee address), 'pn' (payee name), and 'am' (amount) for direct
 * deep-linking to supported UPI apps on mobile devices.
 * Throws if 'pa' or 'am' fails validation; never includes sensitive credentials.
 */
export function constructUpiPayUri(
  params: ConstructUpiPayUriParams,
  language: AppLanguage = 'en'
): string {
  const rawInput = typeof params.pa === 'string' ? params.pa.trim() : '';
  const mobile = normalizeIndianMobileTarget(rawInput);
  const preferredHandle =
    typeof params.preferredPspHandle === 'string' &&
    /^[a-zA-Z0-9.-]{2,32}$/.test(params.preferredPspHandle.trim())
      ? params.preferredPspHandle.trim().toLowerCase()
      : 'upi';

  const cleanVpa = isValidUpiId(rawInput)
    ? rawInput
    : mobile
      ? `${mobile}@${preferredHandle}`
      : '';

  if (!cleanVpa || !isValidUpiId(cleanVpa)) {
    throw new Error(
      engL(
        language,
        'Cannot construct upi://pay URI: recipient UPI ID (pa) or 10-digit mobile number is missing or invalid.',
        'upi://pay URI ರಚಿಸಲು ಸಾಧ್ಯವಿಲ್ಲ: ಸ್ವೀಕರಿಸುವವರ UPI ID ಅಥವಾ 10-ಅಂಕಿಯ ಮೊಬೈಲ್ ಸಂಖ್ಯೆ ಅಮಾನ್ಯವಾಗಿದೆ.',
        'upi://pay URI नहीं बनाया जा सकता: प्राप्तकर्ता UPI ID या 10-अंकीय मोबाइल नंबर गायब या अमान्य है।'
      )
    );
  }

  const numericAmount = Number(params.am);
  if (!Number.isFinite(numericAmount) || numericAmount <= 0 || numericAmount > 10000000) {
    throw new Error(
      engL(
        language,
        'Cannot construct upi://pay URI: payment amount (am) must be between ₹1 and ₹1,00,00,000.',
        'upi://pay URI ರಚಿಸಲು ಸಾಧ್ಯವಿಲ್ಲ: ಪಾವತಿ ಮೊತ್ತವು ₹1 ಮತ್ತು ₹1,00,00,000 ನಡುವೆ ಇರಬೇಕು.',
        'upi://pay URI नहीं बनाया जा सकता: भुगतान राशि ₹1 और ₹1,00,00,000 के बीच होनी चाहिए।'
      )
    );
  }

  const [vpaUser, vpaHandle] = cleanVpa.split('@');
  const safeVpa = `${encodeURIComponent(vpaUser)}@${encodeURIComponent(vpaHandle)}`;

  const cleanedName = params.pn ? sanitizeUpiTextParam(params.pn, 60) : '';
  const derivedFallback = mobile
    ? `Mobile ${mobile}`
    : sanitizeUpiTextParam(vpaUser.replace(/[._-]+/g, ' '), 60) || 'UPI Payee';
  const payeeName = cleanedName || derivedFallback;

  const formattedAmount = numericAmount.toFixed(2);
  const currency =
    typeof params.cu === 'string' && /^[A-Z]{3}$/.test(params.cu.trim().toUpperCase())
      ? params.cu.trim().toUpperCase()
      : 'INR';

  const queryParts: string[] = [
    `pa=${safeVpa}`,
    `pn=${encodeURIComponent(payeeName)}`,
    `am=${encodeURIComponent(formattedAmount)}`,
    `cu=${currency}`,
  ];

  const cleanedNote = params.tn ? sanitizeUpiTextParam(params.tn, 80) : '';
  if (cleanedNote) {
    queryParts.push(`tn=${encodeURIComponent(cleanedNote)}`);
  }

  const cleanedRef = params.tr
    ? sanitizeUpiTextParam(params.tr, 35).replace(/[^a-zA-Z0-9._-]/g, '')
    : '';
  if (cleanedRef) {
    queryParts.push(`tr=${encodeURIComponent(cleanedRef)}`);
  }

  return `upi://pay?${queryParts.join('&')}`;
}

/**
 * Validates and builds a strict NPCI-compatible upi://pay URI result object
 * with detailed field metadata for QR generation and deep-linking.
 */
export function buildValidatedUpiPaymentUri(
  params: {
    upiId: string;
    preferredPspHandle?: string;
    recipientName?: string;
    amount: number;
    transactionNote?: string;
    transactionRef?: string;
  },
  language: AppLanguage = 'en'
): ValidatedUpiUriResult | { ok: false; error: string } {
  try {
    const rawInput = typeof params.upiId === 'string' ? params.upiId.trim() : '';
    const mobile = normalizeIndianMobileTarget(rawInput);
    const preferredHandle =
      typeof params.preferredPspHandle === 'string' &&
      /^[a-zA-Z0-9.-]{2,32}$/.test(params.preferredPspHandle.trim())
        ? params.preferredPspHandle.trim().toLowerCase()
        : 'upi';

    const uri = constructUpiPayUri(
      {
        pa: rawInput,
        pn: params.recipientName,
        am: params.amount,
        cu: 'INR',
        tn: params.transactionNote,
        tr: params.transactionRef,
        preferredPspHandle: preferredHandle,
      },
      language
    );

    const queryString = uri.slice('upi://pay?'.length);
    const cleanVpa = isValidUpiId(rawInput) ? rawInput : `${mobile}@${preferredHandle}`;
    const [vpaUser] = cleanVpa.split('@');
    const cleanedName = params.recipientName ? sanitizeUpiTextParam(params.recipientName, 60) : '';
    const derivedFallback = mobile
      ? `Mobile ${mobile}`
      : sanitizeUpiTextParam(vpaUser.replace(/[._-]+/g, ' '), 60) || 'UPI Payee';
    const payeeName = cleanedName || derivedFallback;
    const cleanedNote = params.transactionNote
      ? sanitizeUpiTextParam(params.transactionNote, 80)
      : '';
    const cleanedRef = params.transactionRef
      ? sanitizeUpiTextParam(params.transactionRef, 35).replace(/[^a-zA-Z0-9._-]/g, '')
      : '';

    return {
      ok: true,
      uri,
      queryString,
      upiId: cleanVpa,
      originalTarget: mobile || rawInput,
      isMobileDerivedVpa: Boolean(mobile),
      payeeName,
      payeeNameSource: cleanedName ? 'confirmed' : 'derived_from_vpa',
      formattedAmount: Number(params.amount).toFixed(2),
      currency: 'INR',
      transactionNote: cleanedNote || undefined,
      transactionRef: cleanedRef || undefined,
    };
  } catch (err: any) {
    return {
      ok: false,
      error:
        err?.message ||
        engL(
          language,
          'Cannot generate UPI payment URI: confirmed recipient UPI ID or amount is invalid.',
          'UPI ಪಾವತಿ URI ರಚಿಸಲು ಸಾಧ್ಯವಿಲ್ಲ: ಸ್ವೀಕರಿಸುವವರ UPI ID ಅಥವಾ ಮೊತ್ತ ಅಮಾನ್ಯವಾಗಿದೆ.',
          'UPI भुगतान URI जनरेट नहीं हो सकी: प्राप्तकर्ता UPI ID या राशि अमान्य है।'
        ),
    };
  }
}

/**
 * Builds user-triggered deep-link URIs for major supported Indian UPI apps.
 */
export function buildSupportedUpiAppLinks(
  validated: ValidatedUpiUriResult,
  platform: UpiIntentDeviceInfo['platform'],
  language: AppLanguage = 'en'
): SupportedUpiAppLink[] {
  const qs = validated.queryString;
  const isAndroid = platform === 'android';
  const isIOS = platform === 'ios';

  return [
    {
      id: 'generic',
      label: engL(
        language,
        'All Installed UPI Apps',
        'ಎಲ್ಲಾ ಇನ್‌ಸ್ಟಾಲ್ ಆದ UPI ಆ್ಯಪ್‌ಗಳು',
        'सभी इंस्टॉल किए गए UPI ऐप'
      ),
      shortTag: engL(language, 'Android Chooser', 'Android ಆಯ್ಕೆಗಾರ', 'Android चयनकर्ता'),
      description: engL(
        language,
        'Opens installed GPay, PhonePe, Paytm, BHIM & bank UPI apps',
        'ಇನ್‌ಸ್ಟಾಲ್ ಆಗಿರುವ GPay, PhonePe, Paytm, BHIM ಮತ್ತು ಬ್ಯಾಂಕ್ UPI ಆ್ಯಪ್‌ಗಳನ್ನು ತೆರೆಯುತ್ತದೆ',
        'इंस्टॉल किए गए GPay, PhonePe, Paytm, BHIM और बैंक UPI ऐप खोलता है'
      ),
      uri: validated.uri,
      supportedOnPlatform: isAndroid,
    },
    {
      id: 'gpay',
      label: 'Google Pay',
      shortTag: 'GPay',
      description: engL(
        language,
        'Direct Google Pay intent with recipient & amount prefilled',
        'ಸ್ವೀಕರಿಸುವವರು ಮತ್ತು ಮೊತ್ತದೊಂದಿಗೆ ನೇರ Google Pay ಇಂಟೆಂಟ್',
        'प्राप्तकर्ता और राशि पहले से भरे हुए सीधा Google Pay इंटेंट'
      ),
      uri: isIOS ? `gpay://upi/pay?${qs}` : `tez://upi/pay?${qs}`,
      supportedOnPlatform: isAndroid || isIOS,
    },
    {
      id: 'phonepe',
      label: 'PhonePe',
      shortTag: 'PhonePe',
      description: engL(
        language,
        'Direct PhonePe intent with recipient & amount prefilled',
        'ಸ್ವೀಕರಿಸುವವರು ಮತ್ತು ಮೊತ್ತದೊಂದಿಗೆ ನೇರ PhonePe ಇಂಟೆಂಟ್',
        'प्राप्तकर्ता और राशि पहले से भरे हुए सीधा PhonePe इंटेंट'
      ),
      uri: `phonepe://pay?${qs}`,
      supportedOnPlatform: isAndroid || isIOS,
    },
    {
      id: 'paytm',
      label: 'Paytm',
      shortTag: 'Paytm',
      description: engL(
        language,
        'Direct Paytm intent with recipient & amount prefilled',
        'ಸ್ವೀಕರಿಸುವವರು ಮತ್ತು ಮೊತ್ತದೊಂದಿಗೆ ನೇರ Paytm ಇಂಟೆಂಟ್',
        'प्राप्तकर्ता और राशि पहले से भरे हुए सीधा Paytm इंटेंट'
      ),
      uri: `paytmmp://pay?${qs}`,
      supportedOnPlatform: isAndroid || isIOS,
    },
  ];
}

/**
 * Builds a sanitized upi://pay deep link for external supported UPI apps.
 * Never includes PIN or sensitive bank credentials.
 */
export function buildSafeUpiDeepLink(params: {
  upiId: string;
  preferredPspHandle?: string;
  recipientName?: string;
  amount: number;
  transactionNote?: string;
  transactionRef?: string;
}): string {
  const result = buildValidatedUpiPaymentUri(params);
  return result.ok ? result.uri : '';
}

/**
 * Detects whether the current browser is Android, iOS, or Desktop and whether it is inside an iframe.
 */
export function detectUpiIntentDevice(language: AppLanguage = 'en'): UpiIntentDeviceInfo {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return {
      platform: 'desktop',
      isMobile: false,
      supportsDirectUpiIntent: false,
      isInIframe: false,
      label: engL(language, 'Desktop Browser', 'ಡೆಸ್ಕ್‌ಟಾಪ್ ಬ್ರೌಸರ್', 'डेस्कटॉप ब्राउज़र'),
      unsupportedReason: engL(
        language,
        'Desktop browsers cannot directly open mobile UPI apps. Use the Secure Mobile Handoff QR or Direct UPI QR to pay from your phone.',
        'ಡೆಸ್ಕ್‌ಟಾಪ್ ಬ್ರೌಸರ್‌ಗಳು ಮೊಬೈಲ್ UPI ಆ್ಯಪ್‌ಗಳನ್ನು ನೇರವಾಗಿ ತೆರೆಯಲು ಸಾಧ್ಯವಿಲ್ಲ. ನಿಮ್ಮ ಫೋನ್‌ನಿಂದ ಪಾವತಿಸಲು ನೇರ UPI QR ಅಥವಾ ಹ್ಯಾಂಡ್‌ಆಫ್ ಲಿಂಕ್ ಬಳಸಿ.',
        'डेस्कटॉप ब्राउज़र सीधे मोबाइल UPI ऐप नहीं खोल सकते। फ़ोन से भुगतान करने के लिए मोबाइल हैंडऑफ़ लिंक या डायनामिक UPI QR का उपयोग करें।'
      ),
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
      isMobile: true,
      supportsDirectUpiIntent: true,
      isInIframe,
      label: engL(language, 'Android Mobile Browser', 'Android ಮೊಬೈಲ್ ಬ್ರೌಸರ್', 'Android मोबाइल ब्राउज़र'),
    };
  }

  if (isIOS) {
    return {
      platform: 'ios',
      isMobile: true,
      supportsDirectUpiIntent: true,
      isInIframe,
      label: engL(language, 'iOS Mobile Browser', 'iOS ಮೊಬೈಲ್ ಬ್ರೌಸರ್', 'iOS मोबाइल ब्राउज़र'),
      unsupportedReason: engL(
        language,
        'iOS Safari/Chrome restricts generic upi://pay links, so choose a specific app button (Google Pay, PhonePe, or Paytm) or scan/copy the UPI details into your payment app.',
        'iOS Safari/Chrome ಸಾಮಾನ್ಯ upi://pay ಲಿಂಕ್‌ಗಳನ್ನು ನಿರ್ಬಂಧಿಸುತ್ತದೆ, ಆದ್ದರಿಂದ ನಿರ್ದಿಷ್ಟ ಆ್ಯಪ್ ಬಟನ್ (Google Pay, PhonePe, ಅಥವಾ Paytm) ಆಯ್ಕೆಮಾಡಿ.',
        'iOS Safari/Chrome सामान्य upi://pay लिंक को सीमित करता है, इसलिए Google Pay, PhonePe या Paytm बटन चुनें या UPI विवरण कॉपी करें।'
      ),
    };
  }

  return {
    platform: 'desktop',
    isMobile: false,
    supportsDirectUpiIntent: false,
    isInIframe,
    label: engL(language, 'Desktop / Laptop Browser', 'ಡೆಸ್ಕ್‌ಟಾಪ್ / ಲ್ಯಾಪ್‌ಟಾಪ್ ಬ್ರೌಸರ್', 'डेस्कटॉप / लैपटॉप ब्राउज़र'),
    unsupportedReason: engL(
      language,
      'A laptop browser cannot directly open a payment app on your phone. Use the Secure Mobile Handoff Session QR below on your phone, scan the Direct UPI QR inside your payment app, or test separately via Cashfree Sandbox.',
      'ಲ್ಯಾಪ್‌ಟಾಪ್ ಬ್ರೌಸರ್ ನಿಮ್ಮ ಫೋನ್‌ನಲ್ಲಿರುವ ಪಾವತಿ ಆ್ಯಪ್ ಅನ್ನು ನೇರವಾಗಿ ತೆರೆಯಲು ಸಾಧ್ಯವಿಲ್ಲ. ನಿಮ್ಮ ಫೋನ್‌ನಲ್ಲಿ ನೇರ UPI QR ಸ್ಕ್ಯಾನ್ ಮಾಡಿ ಅಥವಾ ಹ್ಯಾಂಡ್‌ಆಫ್ ಲಿಂಕ್ ಬಳಸಿ.',
      'लैपटॉप ब्राउज़र आपके फ़ोन पर भुगतान ऐप सीधे नहीं खोल सकता। अपने फ़ोन से नीचे दिए गए मोबाइल हैंडऑफ़ लिंक या डायनामिक UPI QR का उपयोग करें।'
    ),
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

