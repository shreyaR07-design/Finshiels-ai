import { RiskLevel, SecurePayRiskVerdict, UpiWarningItem } from '../types';
import type { AppLanguage } from '../i18n/types';
import { getISTCalendarDayKey } from '../utils/dateTime';

const recentIstDay = (daysAgo: number): string =>
  getISTCalendarDayKey(Date.now() - daysAgo * 86400000);

export interface DeterministicFraudDbEntry {
  reportCount: number;
  category: string;
  reportedReason: string;
  lastReported: string;
}

export interface ScoreBreakdownItem {
  factor: string;
  points: number;
  reason: string;
  source: 'Baseline Uncertainty' | 'Fraud Database' | 'Pattern Analysis' | 'AI Risk Estimate';
}

export interface DeterministicRiskInput {
  upiId: string;
  preferredPspHandle?: string;
  recipientName?: string;
  amount: number;
  transactionNote?: string;
  transactionRef?: string;
  qrMode?: string;
  qrSource?: string;
  language?: AppLanguage;
  reportedDbMatch?: {
    matched: boolean;
    reportCount?: number;
    reportedReason?: string;
    lastReported?: string;
  } | null;
}

export interface DeterministicRiskOutput {
  valid: boolean;
  validationError?: string;
  inputType: 'vpa' | 'mobile';
  cleanUpiId: string;
  effectiveVpa: string;
  pspHandle: string;
  knownNpciHandleListMatch: boolean;
  deterministicScore: number;
  scoreBreakdown: ScoreBreakdownItem[];
  verifiedInformation: string[];
  unverifiedInformation: string[];
  warnings: UpiWarningItem[];
  databaseMatch: {
    matched: boolean;
    matchType?: 'exact';
    reportCount?: number;
    reportedReason?: string;
    lastReported?: string;
  };
  paymentBlocked: boolean;
}

export const KNOWN_NPCI_HANDLE_REFERENCE = new Set([
  'okaxis', 'okhdfcbank', 'okicici', 'oksbi', 'ybl', 'ibl', 'axl',
  'paytm', 'ptyes', 'ptaxis', 'pthdfc', 'ptsbi', 'upi', 'apl',
  'yapl', 'rapl', 'icici', 'sbi', 'hdfcbank', 'axisbank', 'kotak',
  'barodampay', 'fbl', 'indus', 'federal', 'cnrb', 'pingpay',
  'waaxis', 'wahdfcbank', 'waicici', 'wasbi', 'jupiteraxis', 'sliceaxis',
  'naviaxis', 'freecharge', 'airtel', 'jio', 'postbank',
]);

export const SEEDED_REPORTED_UPI_DB: Record<string, DeterministicFraudDbEntry> = {
  'refund_helpdesk99@ybl': {
    reportCount: 48,
    category: 'Fake Refund Collect Trap',
    reportedReason:
      'Used in fraudulent PhonePe/GPay collect requests disguised as e-commerce excess delivery refunds.',
    lastReported: recentIstDay(3),
  },
  'kyc.update.sbi@okaxis': {
    reportCount: 112,
    category: 'Bank KYC Impersonation',
    reportedReason:
      'Impersonates SBI KYC verification officer and demands token fee or collects funds via phishing.',
    lastReported: recentIstDay(1),
  },
  'army.canteen.pay@paytm': {
    reportCount: 67,
    category: 'OLX / Marketplace QR Reversal',
    reportedReason:
      'Attacker poses as armed forces buyer on classifieds and sends payment QR claiming recipient will receive advance.',
    lastReported: recentIstDay(2),
  },
  'electricity.discom1@ibl': {
    reportCount: 39,
    category: 'Utility Disconnection Extortion',
    reportedReason:
      'Demands immediate small payment under threat of 9:30 PM power disconnection.',
    lastReported: recentIstDay(4),
  },
  'lottery.claim.win@okicici': {
    reportCount: 84,
    category: 'Advance Fee / Lottery Scam',
    reportedReason:
      'Collects GST/processing deposit promising bogus prize payout.',
    lastReported: recentIstDay(5),
  },
  'mule.settlement9912@axl': {
    reportCount: 23,
    category: 'Mule Account Structuring',
    reportedReason:
      'Flagged in high-velocity ₹99,990 threshold structuring transfers during off-hours.',
    lastReported: recentIstDay(1),
  },
};

const LOCALIZED_SEEDED_DB_TEXT: Record<
  string,
  { kn: { category: string; reportedReason: string }; hi: { category: string; reportedReason: string } }
> = {
  'refund_helpdesk99@ybl': {
    kn: {
      category: 'ನಕಲಿ ಮರುಪಾವತಿ ಕಲೆಕ್ಟ್ ಬಲೆ',
      reportedReason:
        'ಹೆಚ್ಚುವರಿ ಡೆಲಿವರಿ ಮರುಪಾವತಿ ಹೆಸರಿನಲ್ಲಿ ನಕಲಿ PhonePe/GPay ಕಲೆಕ್ಟ್ ವಿನಂತಿಗಳಲ್ಲಿ ಬಳಸಲಾಗಿದೆ.',
    },
    hi: {
      category: 'नकली रिफ़ंड कलेक्ट जाल',
      reportedReason:
        'ई-कॉमर्स रिफ़ंड के नाम पर धोखाधड़ी वाली PhonePe/GPay कलेक्ट रिक्वेस्ट में उपयोग किया गया।',
    },
  },
  'kyc.update.sbi@okaxis': {
    kn: {
      category: 'ಬ್ಯಾಂಕ್ KYC ನಕಲು ವಂಚನೆ',
      reportedReason:
        'SBI KYC ಪರಿಶೀಲನಾ ಅಧಿಕಾರಿ ಎಂದು ನಟಿಸಿ ₹10 ಶುಲ್ಕ ಕೇಳುವ ಅಥವಾ ಫಿಶಿಂಗ್ ಮೂಲಕ ಹಣ ಸಂಗ್ರಹಿಸುವ ವಂಚನೆ.',
    },
    hi: {
      category: 'बैंक KYC नकल धोखाधड़ी',
      reportedReason:
        'SBI KYC अधिकारी बनकर ₹10 टोकन शुल्क माँगने या फ़िशिंग द्वारा पैसे निकालने का घोटाला।',
    },
  },
  'army.canteen.pay@paytm': {
    kn: {
      category: 'OLX / ಮಾರ್ಕೆಟ್‌ಪ್ಲೇಸ್ QR ರಿವರ್ಸ್ ವಂಚನೆ',
      reportedReason:
        'ಸೇನಾ ಅಧಿಕಾರಿ ಖರೀದಿದಾರನೆಂದು ನಟಿಸಿ ಮುಂಗಡ ಹಣ ಪಡೆಯಲು ಪಾವತಿ QR ಕಳುಹಿಸುವ ವಂಚನೆ.',
    },
    hi: {
      category: 'OLX / मार्केटप्लेस QR रिवर्सल घोटाला',
      reportedReason:
        'सशस्त्र बल खरीदार बनकर एडवांस भेजने के बहाने भुगतान QR कोड भेजकर पैसे निकालने का जाल।',
    },
  },
  'electricity.discom1@ibl': {
    kn: {
      category: 'ವಿದ್ಯುತ್ ಕಡಿತದ ಬೆದರಿಕೆ ವಂಚನೆ',
      reportedReason:
        'ರಾತ್ರಿ 9:30ಕ್ಕೆ ವಿದ್ಯುತ್ ಕಡಿತಗೊಳಿಸುವುದಾಗಿ ಬೆದರಿಸಿ ತಕ್ಷಣ ಸಣ್ಣ ಪಾವತಿ ಕೇಳುವ ವಂಚನೆ.',
    },
    hi: {
      category: 'बिजली काटने की धमकी वसूली',
      reportedReason:
        'रात 9:30 बजे बिजली काटने की धमकी देकर तुरंत छोटा भुगतान माँगने का घोटाला।',
    },
  },
  'lottery.claim.win@okicici': {
    kn: {
      category: 'ಮುಂಗಡ ಶುಲ್ಕ / ಲಾಟರಿ ವಂಚನೆ',
      reportedReason:
        'ಸುಳ್ಳು ಬಹುಮಾನದ ಆಮಿಷವೊಡ್ಡಿ GST/ಪ್ರಕ್ರಿಯೆ ಶುಲ್ಕ ವಸೂಲಿ ಮಾಡುವ ವಂಚನೆ.',
    },
    hi: {
      category: 'अग्रिम शुल्क / लॉटरी घोटाला',
      reportedReason:
        'फर्जी इनाम का झांसा देकर GST या प्रोसेसिंग शुल्क के नाम पर पैसे वसूलता है।',
    },
  },
  'mule.settlement9912@axl': {
    kn: {
      category: 'ಮ್ಯೂಲ್ ಖಾತೆ ವಂಚನೆ',
      reportedReason:
        'ತಡರಾತ್ರಿ ವೇಳೆ ವೇಗದ ₹99,990 ಮಿತಿಯ ಶಂಕಿತ ವರ್ಗಾವಣೆಗಳಲ್ಲಿ ಗುರುತಿಸಲ್ಪಟ್ಟಿದೆ.',
    },
    hi: {
      category: 'म्यूल खाता संरचना घोटाला',
      reportedReason:
        'गैर-कामकाजी घंटों में तेज़ गति वाले ₹99,990 सीमा लेनदेन में चिह्नित।',
    },
  },
};

export function getLocalizedSeededDbReason(
  upiId: string,
  entry: DeterministicFraudDbEntry,
  language: AppLanguage = 'en'
): string {
  if (language === 'en') return entry.reportedReason;
  const localized = LOCALIZED_SEEDED_DB_TEXT[upiId.toLowerCase()];
  return localized ? localized[language].reportedReason : entry.reportedReason;
}

export const STRICT_UPI_VPA_REGEX = /^[a-zA-Z0-9._-]{2,256}@[a-zA-Z0-9.-]{2,64}$/;
export const INDIAN_MOBILE_REGEX = /^[6-9]\d{9}$/;

export function normalizeIndianMobileTarget(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed || /@/.test(trimmed) || /[<>'"`;()a-zA-Z]/.test(trimmed)) return null;
  const digitsOnly = trimmed.replace(/[\s()-]/g, '').replace(/^\+/, '');
  const normalized =
    digitsOnly.startsWith('91') && digitsOnly.length === 12
      ? digitsOnly.slice(2)
      : digitsOnly.startsWith('0') && digitsOnly.length === 11
        ? digitsOnly.slice(1)
        : digitsOnly;
  return INDIAN_MOBILE_REGEX.test(normalized) ? normalized : null;
}

export function isValidUpiOrMobileTarget(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed || /[\s<>'"`;()]/.test(trimmed)) {
    return normalizeIndianMobileTarget(trimmed) !== null;
  }
  return STRICT_UPI_VPA_REGEX.test(trimmed) || normalizeIndianMobileTarget(trimmed) !== null;
}

export function evaluateDeterministicUpiRisk(
  input: DeterministicRiskInput,
  languageArg?: AppLanguage
): DeterministicRiskOutput {
  const language: AppLanguage = languageArg || input.language || 'en';
  const L = (enText: string, knText: string, hiText: string) =>
    language === 'kn' ? knText : language === 'hi' ? hiText : enText;

  const rawUpi = typeof input.upiId === 'string' ? input.upiId.trim() : '';
  const normalizedMobile = normalizeIndianMobileTarget(rawUpi);
  const isVpa = Boolean(rawUpi && !/[\s<>'"`;()]/.test(rawUpi) && STRICT_UPI_VPA_REGEX.test(rawUpi));

  if (!isVpa && !normalizedMobile) {
    return {
      valid: false,
      validationError: L(
        'Invalid UPI ID or mobile number. Enter a valid VPA (example: merchant@okhdfcbank) or a 10-digit Indian mobile number.',
        'ಅಮಾನ್ಯ UPI ID ಅಥವಾ ಮೊಬೈಲ್ ಸಂಖ್ಯೆ. ದಯವಿಟ್ಟು ಮಾನ್ಯವಾದ VPA (ಉದಾ: merchant@okhdfcbank) ಅಥವಾ 10-ಅಂಕಿಯ ಮೊಬೈಲ್ ಸಂಖ್ಯೆ ನಮೂದಿಸಿ.',
        'अमान्य UPI ID या मोबाइल नंबर। कृपया मान्य VPA (जैसे: merchant@okhdfcbank) या 10 अंकों का मोबाइल नंबर दर्ज करें।'
      ),
      inputType: 'vpa',
      cleanUpiId: rawUpi,
      effectiveVpa: rawUpi,
      pspHandle: '',
      knownNpciHandleListMatch: false,
      deterministicScore: 100,
      scoreBreakdown: [
        {
          factor: L('Invalid UPI / Mobile Format', 'ಅಮಾನ್ಯ UPI / ಮೊಬೈಲ್ ಸ್ವರೂಪ', 'अमान्य UPI / मोबाइल प्रारूप'),
          points: 100,
          reason: L(
            'Submitted recipient identifier does not match valid VPA ("name@handle") or 10-digit Indian mobile syntax.',
            'ನಮೂದಿಸಿದ ಸ್ವೀಕರಿಸುವವರ ID ಮಾನ್ಯ VPA ("name@handle") ಅಥವಾ 10-ಅಂಕಿಯ ಭಾರತೀಯ ಮೊಬೈಲ್ ಸಂಖ್ಯೆಗೆ ಹೊಂದಿಕೆಯಾಗುತ್ತಿಲ್ಲ.',
            'दर्ज प्राप्तकर्ता पहचानकर्ता मान्य VPA ("name@handle") या 10-अंकीय भारतीय मोबाइल प्रारूप से मेल नहीं खाता।'
          ),
          source: 'Pattern Analysis',
        },
      ],
      verifiedInformation: [],
      unverifiedInformation: [
        L(
          'Recipient identity could not be evaluated because the recipient UPI ID or mobile format is invalid.',
          'UPI ID ಅಥವಾ ಮೊಬೈಲ್ ಸ್ವರೂಪ ಅಮಾನ್ಯವಾಗಿರುವುದರಿಂದ ಸ್ವೀಕರಿಸುವವರ ಗುರುತನ್ನು ಪರಿಶೀಲಿಸಲಾಗಲಿಲ್ಲ.',
          'UPI ID या मोबाइल प्रारूप अमान्य होने के कारण प्राप्तकर्ता की पहचान की जांच नहीं की जा सकी।'
        ),
      ],
      warnings: [
        {
          category: L('Validation Error', 'ದೃಢೀಕರಣ ದೋಷ', 'सत्यापन त्रुटि'),
          title: L('Malformed UPI ID or Mobile Number', 'ತಪ್ಪಾದ UPI ID ಅಥವಾ ಮೊಬೈಲ್ ಸಂಖ್ಯೆ', 'गलत UPI ID या मोबाइल नंबर'),
          explanation: L(
            'The entered target is neither a valid UPI VPA nor a 10-digit Indian mobile number.',
            'ನಮೂದಿಸಿದ ವಿಳಾಸವು ಮಾನ್ಯ UPI VPA ಅಲ್ಲ ಮತ್ತು 10-ಅಂಕಿಯ ಮೊಬೈಲ್ ಸಂಖ್ಯೆಯೂ ಅಲ್ಲ.',
            'दर्ज किया गया लक्ष्य न तो मान्य UPI VPA है और न ही 10 अंकों का भारतीय मोबाइल नंबर।'
          ),
          severity: 'High',
          evidenceSource: 'Pattern Analysis',
        },
      ],
      databaseMatch: { matched: false },
      paymentBlocked: true,
    };
  }

  const inputType: 'vpa' | 'mobile' = isVpa ? 'vpa' : 'mobile';
  const cleanPreferredHandle =
    typeof input.preferredPspHandle === 'string'
      ? input.preferredPspHandle.trim().replace(/^@/, '').toLowerCase()
      : '';
  const safePreferredHandle = /^[a-z0-9.-]{2,32}$/.test(cleanPreferredHandle)
    ? cleanPreferredHandle
    : 'upi';

  const cleanUpiId = isVpa ? rawUpi.toLowerCase() : normalizedMobile!;
  const effectiveVpa = isVpa ? cleanUpiId : `${normalizedMobile!}@${safePreferredHandle}`;
  const pspHandle = isVpa ? cleanUpiId.split('@')[1] || '' : safePreferredHandle;
  const knownHandle = KNOWN_NPCI_HANDLE_REFERENCE.has(pspHandle);
  const cleanName = typeof input.recipientName === 'string' ? input.recipientName.trim() : '';
  const cleanNote = typeof input.transactionNote === 'string' ? input.transactionNote.trim() : '';
  const cleanRef = typeof input.transactionRef === 'string' ? input.transactionRef.trim() : '';
  const cleanMode = typeof input.qrMode === 'string' ? input.qrMode.trim() : '';
  const amount = Number(input.amount);

  if (!Number.isFinite(amount) || amount <= 0 || amount > 10000000) {
    return {
      valid: false,
      validationError: L(
        'Invalid payment amount. Enter a value between ₹1 and ₹1,00,00,000.',
        'ಅಮಾನ್ಯ ಪಾವತಿ ಮೊತ್ತ. ₹1 ಮತ್ತು ₹1,00,00,000 ನಡುವಿನ ಮೊತ್ತವನ್ನು ನಮೂದಿಸಿ.',
        'अमान्य भुगतान राशि। ₹1 और ₹1,00,00,000 के बीच की राशि दर्ज करें।'
      ),
      inputType,
      cleanUpiId,
      effectiveVpa,
      pspHandle,
      knownNpciHandleListMatch: knownHandle,
      deterministicScore: 100,
      scoreBreakdown: [
        {
          factor: L('Invalid Payment Amount', 'ಅಮಾನ್ಯ ಪಾವತಿ ಮೊತ್ತ', 'अमान्य भुगतान राशि'),
          points: 100,
          reason: L(
            'Amount must be a positive finite INR value within transaction limits.',
            'ಮೊತ್ತವು ವಹಿವಾಟು ಮಿತಿಯೊಳಗಿನ ಧನಾತ್ಮಕ ರೂಪಾಯಿ ಮೌಲ್ಯವಾಗಿರಬೇಕು.',
            'राशि लेनदेन सीमा के भीतर एक मान्य धनात्मक भारतीय रुपये का मान होनी चाहिए।'
          ),
          source: 'Pattern Analysis',
        },
      ],
      verifiedInformation: [],
      unverifiedInformation: [],
      warnings: [],
      databaseMatch: { matched: false },
      paymentBlocked: true,
    };
  }

  const serverDbHitKey = SEEDED_REPORTED_UPI_DB[cleanUpiId]
    ? cleanUpiId
    : SEEDED_REPORTED_UPI_DB[effectiveVpa]
      ? effectiveVpa
      : '';
  const serverDbHit = serverDbHitKey ? SEEDED_REPORTED_UPI_DB[serverDbHitKey] : null;
  const localHit =
    input.reportedDbMatch && input.reportedDbMatch.matched ? input.reportedDbMatch : null;

  const databaseMatch = serverDbHit
    ? {
        matched: true,
        matchType: 'exact' as const,
        reportCount: serverDbHit.reportCount,
        reportedReason: getLocalizedSeededDbReason(serverDbHitKey, serverDbHit, language),
        lastReported: serverDbHit.lastReported,
      }
    : localHit
      ? {
          matched: true,
          matchType: 'exact' as const,
          reportCount: Number(localHit.reportCount) || 1,
          reportedReason:
            localHit.reportedReason ||
            L(
              'Reported in FinShield local fraud database.',
              'FinShield ಸ್ಥಳೀಯ ವಂಚನೆ ಡೇಟಾಬೇಸ್‌ನಲ್ಲಿ ವರದಿಯಾಗಿದೆ.',
              'FinShield के स्थानीय धोखाधड़ी डेटाबेस में रिपोर्ट किया गया।'
            ),
          lastReported: localHit.lastReported || new Date().toISOString().slice(0, 10),
        }
      : { matched: false };

  const verifiedInformation: string[] = [
    inputType === 'vpa'
      ? L(
          `UPI ID syntax is validly formatted (${cleanUpiId}).`,
          `UPI ID ಸ್ವರೂಪ ಸರಿಯಾಗಿದೆ (${cleanUpiId}).`,
          `UPI ID का प्रारूप मान्य है (${cleanUpiId})।`
        )
      : L(
          `Valid 10-digit Indian mobile format detected (${cleanUpiId}); mapped to "${effectiveVpa}" for standard UPI URI formatting.`,
          `ಮಾನ್ಯ 10-ಅಂಕಿಯ ಭಾರತೀಯ ಮೊಬೈಲ್ ಸಂಖ್ಯೆ ಪತ್ತೆಯಾಗಿದೆ (${cleanUpiId}); "${effectiveVpa}" ಗೆ ಮ್ಯಾಪ್ ಮಾಡಲಾಗಿದೆ.`,
          `मान्य 10-अंकीय भारतीय मोबाइल प्रारूप पाया गया (${cleanUpiId}); मानक UPI के लिए "${effectiveVpa}" से जोड़ा गया।`
        ),
    knownHandle
      ? L(
          `The handle "@${pspHandle}" appears in FinShield's static reference list of common UPI PSP handles (this confirms handle syntax only, NOT account ownership).`,
          `"@${pspHandle}" ಹ್ಯಾಂಡಲ್ FinShield ನ ಸಾಮಾನ್ಯ UPI PSP ಹ್ಯಾಂಡಲ್ ಪಟ್ಟಿಯಲ್ಲಿದೆ (ಇದು ಸ್ವರೂಪವನ್ನು ಮಾತ್ರ ದೃಢಪಡಿಸುತ್ತದೆ, ಖಾತೆಯ ಮಾಲೀಕತ್ವವನ್ನಲ್ಲ).`,
          `हैंडल "@${pspHandle}" FinShield की सामान्य UPI PSP हैंडल सूची में है (यह केवल प्रारूप की पुष्टि करता है, खाते के स्वामित्व की नहीं)।`
        )
      : L(
          `The handle "@${pspHandle}" is NOT in FinShield's static reference list of common UPI PSP handles.`,
          `"@${pspHandle}" ಹ್ಯಾಂಡಲ್ FinShield ನ ಸಾಮಾನ್ಯ UPI PSP ಹ್ಯಾಂಡಲ್ ಪಟ್ಟಿಯಲ್ಲಿ ಇಲ್ಲ.`,
          `हैंडल "@${pspHandle}" FinShield की सामान्य UPI PSP हैंडल सूची में नहीं है।`
        ),
    databaseMatch.matched
      ? L(
          `Matched ${databaseMatch.reportCount} fraud report(s) in FinShield's reported UPI database.`,
          `FinShield ವರದಿಯಾದ UPI ಡೇಟಾಬೇಸ್‌ನಲ್ಲಿ ${databaseMatch.reportCount} ವಂಚನೆ ವರದಿ(ಗಳು) ಹೊಂದಿಕೆಯಾಗಿವೆ.`,
          `FinShield के रिपोर्ट किए गए UPI डेटाबेस में ${databaseMatch.reportCount} धोखाधड़ी रिपोर्ट मिलीं।`
        )
      : L(
          `Checked FinShield's local reported UPI database: 0 prior reports found (absence of reports does NOT prove safety).`,
          `FinShield ಸ್ಥಳೀಯ ವಂಚನೆ ಡೇಟಾಬೇಸ್ ಪರಿಶೀಲಿಸಲಾಗಿದೆ: 0 ಹಳೆಯ ವರದಿಗಳು ಕಂಡುಬಂದಿವೆ (ವರದಿ ಇಲ್ಲದಿರುವುದು ಸುರಕ್ಷತೆಯನ್ನು ಸಾಬೀತುಪಡಿಸುವುದಿಲ್ಲ).`,
          `FinShield के स्थानीय UPI डेटाबेस की जांच की गई: 0 पुरानी रिपोर्ट मिलीं (रिपोर्ट न होना सुरक्षा की गारंटी नहीं है)।`
        ),
  ];

  if (cleanRef) {
    verifiedInformation.push(
      L(
        `Transaction reference parameter present (tr: ${cleanRef}).`,
        `ವಹಿವಾಟು ಉಲ್ಲೇಖ ಪ್ಯಾರಾಮೀಟರ್ ಇದೆ (tr: ${cleanRef}).`,
        `लेनदेन संदर्भ पैरामीटर मौजूद है (tr: ${cleanRef})।`
      )
    );
  }

  if (input.qrSource && input.qrSource !== 'manual') {
    const srcLabel =
      input.qrSource === 'qr_camera'
        ? L('live camera QR scan', 'ನೇರ ಕ್ಯಾಮೆರಾ QR ಸ್ಕ್ಯಾನ್', 'लाइव कैमरा QR स्कैन')
        : input.qrSource === 'qr_image'
          ? L('QR code image upload', 'QR ಕೋಡ್ ಚಿತ್ರ ಅಪ್‌ಲೋಡ್', 'QR कोड इमेज अपलोड')
          : L('UPI payment URI', 'UPI ಪಾವತಿ URI', 'UPI भुगतान URI');
    verifiedInformation.push(
      L(
        `Payment parameters were extracted locally from a ${srcLabel}.`,
        `ಪಾವತಿ ವಿವರಗಳನ್ನು ${srcLabel} ಮೂಲಕ ಸ್ಥಳೀಯವಾಗಿ ಹೊರತೆಗೆಯಲಾಗಿದೆ.`,
        `भुगतान विवरण ${srcLabel} से स्थानीय रूप से निकाले गए।`
      )
    );
  }

  const unverifiedInformation: string[] = [
    L(
      `Unverified Recipient Identity: FinShield has no live bank or NPCI directory lookup and CANNOT verify who actually owns "${cleanUpiId}".`,
      `ಪರಿಶೀಲಿಸದ ಸ್ವೀಕರಿಸುವವರ ಗುರುತು: "${cleanUpiId}" ನಿಜವಾದ ಮಾಲೀಕರು ಯಾರೆಂದು FinShield ಪರಿಶೀಲಿಸಲು ಸಾಧ್ಯವಿಲ್ಲ.`,
      `असत्यापित प्राप्तकर्ता पहचान: FinShield के पास लाइव बैंक या NPCI जांच नहीं है और वह यह सत्यापित नहीं कर सकता कि "${cleanUpiId}" का असली मालिक कौन है।`
    ),
    ...(inputType === 'mobile'
      ? [
          L(
            `Mobile Number Handle Unverified: FinShield cannot confirm whether "${cleanUpiId}" is linked to a bank UPI ID at "@${pspHandle}". Confirm the resolved payee name inside your official UPI app before entering PIN.`,
            `ಮೊಬೈಲ್ ಸಂಖ್ಯೆ ಹ್ಯಾಂಡಲ್ ಅಪರಿಶೀಲಿತ: PIN ನಮೂದಿಸುವ ಮೊದಲು ನಿಮ್ಮ ಅಧಿಕೃತ UPI ಆ್ಯಪ್‌ನಲ್ಲಿ ಸರಿಯಾದ ಬ್ಯಾಂಕ್ ಹೆಸರನ್ನು ಖಚಿತಪಡಿಸಿಕೊಳ್ಳಿ.`,
            `मोबाइल नंबर हैंडल असत्यापित: PIN डालने से पहले अपने आधिकारिक UPI ऐप में दिखाई देने वाले असली बैंकिंग नाम की पुष्टि करें।`
          ),
        ]
      : []),
    cleanName
      ? L(
          `Display name "${cleanName}" came from QR text or user input—it is NOT verified against any bank account holder record.`,
          `ತೋರಿಸಿದ ಹೆಸರು "${cleanName}" ಬಳಕೆದಾರರ ಇನ್‌ಪುಟ್ ಅಥವಾ QR ನಿಂದ ಬಂದಿದೆ—ಇದು ಬ್ಯಾಂಕ್ ಖಾತೆಯ ದಾಖಲೆಯಿಂದ ದೃಢೀಕರಿಸಲ್ಪಟ್ಟಿಲ್ಲ.`,
          `प्रदर्शित नाम "${cleanName}" QR टेक्स्ट या इनपुट से आया है—यह किसी बैंक खाते के रिकॉर्ड से सत्यापित नहीं है।`
        )
      : L(
          'No recipient display name was provided for cross-checking.',
          'ಪರಿಶೀಲನೆಗಾಗಿ ಸ್ವೀಕರಿಸುವವರ ಹೆಸರನ್ನು ನೀಡಲಾಗಿಲ್ಲ.',
          'क्रॉस-चेकिंग के लिए कोई प्राप्तकर्ता नाम नहीं दिया गया था।'
        ),
    L(
      `Transaction History Unavailable: FinShield does not have access to this recipient's bank settlement history, merchant registration, or KYC status.`,
      `ವಹಿವಾಟು ಇತಿಹಾಸ ಲಭ್ಯವಿಲ್ಲ: FinShield ಗೆ ಈ ಸ್ವೀಕರಿಸುವವರ ಬ್ಯಾಂಕ್ KYC ಅಥವಾ ವ್ಯಾಪಾರಿ ನೋಂದಣಿ ಮಾಹಿತಿ ಲಭ್ಯವಿಲ್ಲ.`,
      `लेनदेन इतिहास उपलब्ध नहीं: FinShield के पास प्राप्तकर्ता के बैंक सेटलमेंट, मर्चेंट पंजीकरण या KYC की जानकारी नहीं है।`
    ),
    L(
      `Zero previous fraud reports in this prototype do NOT indicate that a UPI ID is safe or legitimate.`,
      `ಹಿಂದಿನ ವಂಚನೆ ವರದಿಗಳಿಲ್ಲದಿರುವುದು UPI ID ಸುರಕ್ಷಿತವಾಗಿದೆ ಎಂದು ಖಾತರಿಪಡಿಸುವುದಿಲ್ಲ.`,
      `पिछली धोखाधड़ी रिपोर्ट न होने का मतलब यह नहीं है कि UPI ID सुरक्षित या वैध है।`
    ),
  ];

  const scoreBreakdown: ScoreBreakdownItem[] = [];
  const warnings: UpiWarningItem[] = [];

  scoreBreakdown.push({
    factor: L('Unverified Recipient Baseline', 'ಪರಿಶೀಲಿಸದ ಸ್ವೀಕರಿಸುವವರ ಮೂಲ ಅಂಕ', 'असत्यापित प्राप्तकर्ता आधारभूत स्तर'),
    points: 10,
    reason: L(
      'FinShield cannot perform live bank/NPCI account-holder verification, and zero local reports do not guarantee safety.',
      'FinShield ನೇರ ಬ್ಯಾಂಕ್/NPCI ಖಾತೆದಾರರ ಪರಿಶೀಲನೆ ನಡೆಸುವುದಿಲ್ಲ; ಸ್ಥಳೀಯ ವರದಿಗಳಿಲ್ಲದಿರುವುದು ಸುರಕ್ಷತೆಯನ್ನು ಖಚಿತಪಡಿಸುವುದಿಲ್ಲ.',
      'FinShield लाइव बैंक/NPCI खाताधारक सत्यापन नहीं कर सकता, और स्थानीय रिपोर्ट न होना सुरक्षा की गारंटी नहीं है।'
    ),
    source: 'Baseline Uncertainty',
  });

  warnings.push({
    category: L('Unverified Recipient', 'ಪರಿಶೀಲಿಸದ ಸ್ವೀಕರಿಸುವವರು', 'असत्यापित प्राप्तकर्ता'),
    title: L('Unverified Recipient', 'ಪರಿಶೀಲಿಸದ ಸ್ವೀಕರಿಸುವವರು', 'असत्यापित प्राप्तकर्ता'),
    explanation: L(
      `FinShield cannot verify the bank-registered owner of "${cleanUpiId}". Confirm the legal banking name inside your official UPI app before authorizing any payment.`,
      `"${cleanUpiId}" ನ ಬ್ಯಾಂಕ್ ನೋಂದಾಯಿತ ಮಾಲೀಕರನ್ನು ಪರಿಶೀಲಿಸಲು ಸಾಧ್ಯವಿಲ್ಲ. ಪಾವತಿ ದೃಢೀಕರಿಸುವ ಮೊದಲು ಅಧಿಕೃತ UPI ಆ್ಯಪ್‌ನಲ್ಲಿ ಬ್ಯಾಂಕ್ ಹೆಸರನ್ನು ಖಚಿತಪಡಿಸಿ.`,
      `"${cleanUpiId}" के बैंक-पंजीकृत मालिक की पुष्टि नहीं की जा सकती। भुगतान करने से पहले अपने आधिकारिक UPI ऐप में कानूनी बैंकिंग नाम अवश्य जांचें।`
    ),
    severity: 'Medium',
    evidenceSource: 'Pattern Analysis',
  });

  if (inputType === 'mobile') {
    scoreBreakdown.push({
      factor: L('Mobile-Number Entry (Unverified UPI Mapping)', 'ಮೊಬೈಲ್ ಸಂಖ್ಯೆ ಇನ್‌ಪುಟ್ (ಅಪರಿಶೀಲಿತ UPI)', 'मोबाइल नंबर प्रविष्टि (असत्यापित UPI मैपिंग)'),
      points: 12,
      reason: L(
        `Payment targets a mobile number (${cleanUpiId} -> ${effectiveVpa}) without a QR-embedded verified bank handle.`,
        `ಪಾವತಿಯು ಪರಿಶೀಲಿಸಿದ ಬ್ಯಾಂಕ್ ಹ್ಯಾಂಡಲ್ ಇಲ್ಲದೆ ಮೊಬೈಲ್ ಸಂಖ್ಯೆಯನ್ನು (${cleanUpiId} -> ${effectiveVpa}) ಗುರಿಯಾಗಿಸಿದೆ.`,
        `भुगतान बिना सत्यापित बैंक हैंडल के मोबाइल नंबर (${cleanUpiId} -> ${effectiveVpa}) को लक्षित करता है।`
      ),
      source: 'Pattern Analysis',
    });
    warnings.push({
      category: L('Mobile Number UPI Mapping', 'ಮೊಬೈಲ್ ಸಂಖ್ಯೆ UPI ಮ್ಯಾಪಿಂಗ್', 'मोबाइल नंबर UPI मैपिंग'),
      title: L('Verify Mobile-to-Bank UPI Name in Your App', 'ನಿಮ್ಮ ಆ್ಯಪ್‌ನಲ್ಲಿ ಮೊಬೈಲ್ UPI ಹೆಸರು ಪರಿಶೀಲಿಸಿ', 'अपने ऐप में मोबाइल-से-बैंक UPI नाम जांचें'),
      explanation: L(
        `Transferring via mobile number relies on "${effectiveVpa}". Double-check the recipient banking name shown inside Google Pay, PhonePe, or Paytm before entering your UPI PIN.`,
        `UPI PIN ನಮೂದಿಸುವ ಮೊದಲು Google Pay, PhonePe ಅಥವಾ Paytm ನಲ್ಲಿ ತೋರಿಸುವ ಸ್ವೀಕರಿಸುವವರ ಬ್ಯಾಂಕ್ ಹೆಸರನ್ನು ಪರೀಕ್ಷಿಸಿ.`,
        `UPI PIN डालने से पहले Google Pay, PhonePe या Paytm के अंदर दिखाई देने वाले प्राप्तकर्ता के बैंकिंग नाम को दोबारा जांचें।`
      ),
      severity: 'Medium',
      evidenceSource: 'Pattern Analysis',
    });
  }

  if (databaseMatch.matched) {
    scoreBreakdown.push({
      factor: L(
        `Reported Fraud Database Match (${databaseMatch.reportCount} reports)`,
        `ವಂಚನೆ ಡೇಟಾಬೇಸ್ ಹೊಂದಾಣಿಕೆ (${databaseMatch.reportCount} ವರದಿಗಳು)`,
        `रिपोर्टेड धोखाधड़ी डेटाबेस मिलान (${databaseMatch.reportCount} रिपोर्ट)`
      ),
      points: 80,
      reason:
        databaseMatch.reportedReason ||
        L(
          'This UPI ID is logged in FinShield’s reported fraudulent UPI database.',
          'ಈ UPI ID FinShield ನ ವಂಚನೆ ಡೇಟಾಬೇಸ್‌ನಲ್ಲಿ ದಾಖಲಾಗಿದೆ.',
          'यह UPI ID FinShield के रिपोर्ट किए गए धोखाधड़ी डेटाबेस में दर्ज है।'
        ),
      source: 'Fraud Database',
    });
    warnings.push({
      category: L('Reported Fraud Database', 'ವರದಿಯಾದ ವಂಚನೆ ಡೇಟಾಬೇಸ್', 'रिपोर्ट किया गया धोखाधड़ी डेटाबेस'),
      title: L(
        `High-Risk Fraudulent UPI ID (${databaseMatch.reportCount} reports)`,
        `ಹೆಚ್ಚಿನ ಅಪಾಯದ ವಂಚಕ UPI ID (${databaseMatch.reportCount} ವರದಿಗಳು)`,
        `उच्च-जोखिम वाली धोखाधड़ी UPI ID (${databaseMatch.reportCount} रिपोर्ट)`
      ),
      explanation:
        databaseMatch.reportedReason ||
        L(
          'This UPI ID has been reported for financial fraud. Payment initiation is blocked inside FinShield.',
          'ಹಣಕಾಸು ವಂಚನೆಗಾಗಿ ಈ UPI ID ವರದಿಯಾಗಿದೆ. FinShield ನಲ್ಲಿ ಪಾವತಿಯನ್ನು ನಿರ್ಬಂಧಿಸಲಾಗಿದೆ.',
          'इस UPI ID की वित्तीय धोखाधड़ी के लिए रिपोर्ट की गई है। FinShield के अंदर भुगतान अवरुद्ध कर दिया गया है।'
        ),
      severity: 'Critical',
      evidenceSource: 'Fraud Database',
    });
  }

  if (!knownHandle) {
    scoreBreakdown.push({
      factor: L(`Unrecognized PSP Handle (@${pspHandle})`, `ಗುರುತಿಸಲಾಗದ PSP ಹ್ಯಾಂಡಲ್ (@${pspHandle})`, `अज्ञात PSP हैंडल (@${pspHandle})`),
      points: 30,
      reason: L(
        `"@${pspHandle}" is not present in FinShield's reference list of standard NPCI PSP handles.`,
        `"@${pspHandle}" ಪ್ರಮಾಣಿತ NPCI PSP ಹ್ಯಾಂಡಲ್ ಪಟ್ಟಿಯಲ್ಲಿ ಇಲ್ಲ.`,
        `"@${pspHandle}" मानक NPCI PSP हैंडल की संदर्भ सूची में मौजूद नहीं है।`
      ),
      source: 'Pattern Analysis',
    });
    warnings.push({
      category: L('Unknown PSP Handle', 'ಅಜ್ಞಾತ PSP ಹ್ಯಾಂಡಲ್', 'अज्ञात PSP हैंडल'),
      title: L(`Unrecognized UPI Handle "@${pspHandle}"`, `ಗುರುತಿಸಲಾಗದ UPI ಹ್ಯಾಂಡಲ್ "@${pspHandle}"`, `अज्ञात UPI हैंडल "@${pspHandle}"`),
      explanation: L(
        `The handle "@${pspHandle}" is outside standard known bank/app handles (such as @okaxis, @oksbi, @ybl, @okhdfcbank).`,
        `"@${pspHandle}" ಹ್ಯಾಂಡಲ್ ಪ್ರಮಾಣಿತ ಬ್ಯಾಂಕ್/ಆ್ಯಪ್ ಹ್ಯಾಂಡಲ್‌ಗಳ ಹೊರಗಿದೆ (@okaxis, @oksbi, @ybl).`,
        `हैंडल "@${pspHandle}" सामान्य ज्ञात बैंक/ऐप हैंडल से बाहर है।`
      ),
      severity: 'High',
      evidenceSource: 'Pattern Analysis',
    });
  }

  const combinedText = `${cleanUpiId} ${cleanName} ${cleanNote} ${cleanRef}`;
  if (
    /(kyc|refund|cashback|lottery|prize|army|customs|discom|electricity|penalty|blocked|suspend|urgent|claim|helpdesk|support|verify|otp|pin)/i.test(
      combinedText
    )
  ) {
    scoreBreakdown.push({
      factor: L('High-Risk Social-Engineering Keywords', 'ಹೆಚ್ಚಿನ ಅಪಾಯದ ವಂಚನೆ ಪದಗಳು', 'उच्च जोखिम वाले सोशल-इंजीनियरिंग कीवर्ड'),
      points: 35,
      reason: L(
        'The UPI ID, recipient name, or payment note contains terms frequently used in KYC, refund, prize, or support impersonation scams.',
        'UPI ID, ಹೆಸರು ಅಥವಾ ಟಿಪ್ಪಣಿಯಲ್ಲಿ KYC, ಮರುಪಾವತಿ, ಬಹುಮಾನ ಅಥವಾ ನಕಲಿ ಸಹಾಯ ಕೇಂದ್ರ ವಂಚನೆಯ ಪದಗಳಿವೆ.',
        'UPI ID, नाम या भुगतान नोट में KYC, रिफ़ंड, इनाम या सहायता नकल घोटालों से जुड़े शब्द मौजूद हैं।'
      ),
      source: 'Pattern Analysis',
    });
    warnings.push({
      category: L('Scam Terminology Pattern', 'ವಂಚನೆ ಪದಗಳ ಮಾದರಿ', 'घोटाला शब्दावली पैटर्न'),
      title: L('Suspicious Fraud-Linked Keywords Detected', 'ಅನುಮಾನಾಸ್ಪದ ವಂಚನೆ ಕೀವರ್ಡ್‌ಗಳು ಪತ್ತೆಯಾಗಿವೆ', 'संदिग्ध धोखाधड़ी-संबंधी कीवर्ड मिले'),
      explanation: L(
        'Detected terms associated with social-engineering scams (such as KYC, refund, helpdesk, prize, claim, or urgent penalty).',
        'KYC, ಮರುಪಾವತಿ, ಸಹಾಯ ಕೇಂದ್ರ, ಬಹುಮಾನ ಅಥವಾ ದಂಡದಂತಹ ವಂಚನೆ ಪದಗಳು ಪತ್ತೆಯಾಗಿವೆ.',
        'KYC, रिफ़ंड, हेल्पडेस्क, इनाम या जुर्माने जैसे सोशल-इंजीनियरिंग घोटाले से जुड़े शब्द पाए गए।'
      ),
      severity: 'High',
      evidenceSource: 'Pattern Analysis',
    });
  }

  if (cleanMode === '02' || /collect/i.test(cleanNote)) {
    scoreBreakdown.push({
      factor: L('Collect / Pull Request Pattern', 'ಕಲೆಕ್ಟ್ / ಪುಲ್ ವಿನಂತಿ ಮಾದರಿ', 'कलेक्ट / पुल रिक्वेस्ट पैटर्न'),
      points: 25,
      reason: L(
        'Payload indicates a collect/pull payment mode or memo; attackers abuse collect requests disguised as refunds.',
        'ಇದು ಕಲೆಕ್ಟ್ ಪಾವತಿ ವಿನಂತಿಯನ್ನು ಸೂಚಿಸುತ್ತದೆ; ವಂಚಕರು ಮರುಪಾವತಿ ಹೆಸರಿನಲ್ಲಿ ಇದನ್ನು ದುರುಪಯೋಗಪಡಿಸಿಕೊಳ್ಳುತ್ತಾರೆ.',
        'पेलोड कलेक्ट/पुल भुगतान मोड दर्शाता है; ठग रिफ़ंड के बहाने कलेक्ट रिक्वेस्ट का दुरुपयोग करते हैं।'
      ),
      source: 'Pattern Analysis',
    });
    warnings.push({
      category: L('Collect / Pull Trap Indicator', 'ಕಲೆಕ್ಟ್ / ಪುಲ್ ಬಲೆ ಸೂಚಕ', 'कलेक्ट / पुल जाल संकेतक'),
      title: L('Collect / Pull Payment Indicator', 'ಕಲೆಕ್ಟ್ / ಪುಲ್ ಪಾವತಿ ಸೂಚನೆ', 'कलेक्ट / पुल भुगतान संकेत'),
      explanation: L(
        'Never approve a collect request or enter your UPI PIN if you expect to receive money.',
        'ನೀವು ಹಣ ಪಡೆಯಲು ನಿರೀಕ್ಷಿಸುತ್ತಿದ್ದರೆ ಕಲೆಕ್ಟ್ ವಿನಂತಿಯನ್ನು ಎಂದಿಗೂ ಅನುಮೋದಿಸಬೇಡಿ ಅಥವಾ UPI PIN ನಮೂದಿಸಬೇಡಿ.',
        'यदि आपको पैसे मिलने की उम्मीद है तो कभी भी कलेक्ट रिक्वेस्ट स्वीकार न करें या UPI PIN न डालें।'
      ),
      severity: 'High',
      evidenceSource: 'Pattern Analysis',
    });
  }

  if (amount >= 50000 || amount === 99990 || amount === 49999) {
    scoreBreakdown.push({
      factor: L(
        `Elevated Transfer Amount (₹${amount.toLocaleString('en-IN')})`,
        `ಹೆಚ್ಚಿನ ವರ್ಗಾವಣೆ ಮೊತ್ತ (₹${amount.toLocaleString('en-IN')})`,
        `उच्च हस्तांतरण राशि (₹${amount.toLocaleString('en-IN')})`
      ),
      points: 18,
      reason: L(
        'High-value or statutory-threshold transfer amount increases potential financial loss if the recipient is fraudulent.',
        'ದೊಡ್ಡ ಮೊತ್ತದ ವರ್ಗಾವಣೆಯು ಸ್ವೀಕರಿಸುವವರು ವಂಚಕರಾಗಿದ್ದರೆ ಹೆಚ್ಚಿನ ಆರ್ಥಿಕ ನಷ್ಟದ ಅಪಾಯವನ್ನುಂಟುಮಾಡುತ್ತದೆ.',
        'बड़ी राशि का लेनदेन प्राप्तकर्ता के धोखेबाज़ होने पर बड़े वित्तीय नुकसान का जोखिम बढ़ाता है।'
      ),
      source: 'Pattern Analysis',
    });
    warnings.push({
      category: L('High-Value Exposure', 'ಹೆಚ್ಚಿನ ಮೌಲ್ಯದ ಅಪಾಯ', 'उच्च मूल्य जोखिम'),
      title: L(
        `High Transfer Amount (₹${amount.toLocaleString('en-IN')})`,
        `ದೊಡ್ಡ ವರ್ಗಾವಣೆ ಮೊತ್ತ (₹${amount.toLocaleString('en-IN')})`,
        `उच्च लेनदेन राशि (₹${amount.toLocaleString('en-IN')})`
      ),
      explanation: L(
        'Large transfers to unverified recipients carry heightened financial risk.',
        'ಪರಿಶೀಲಿಸದ ಸ್ವೀಕರಿಸುವವರಿಗೆ ದೊಡ್ಡ ಮೊತ್ತವನ್ನು ಕಳುಹಿಸುವುದು ಹೆಚ್ಚಿನ ಹಣಕಾಸು ಅಪಾಯವನ್ನು ಹೊಂದಿರುತ್ತದೆ.',
        'असत्यापित प्राप्तकर्ताओं को बड़ी राशि भेजने में अधिक वित्तीय जोखिम होता है।'
      ),
      severity: 'Medium',
      evidenceSource: 'Pattern Analysis',
    });
  }

  if (!cleanName) {
    scoreBreakdown.push({
      factor: L('Missing Recipient Name', 'ಸ್ವೀಕರಿಸುವವರ ಹೆಸರು ಲಭ್ಯವಿಲ್ಲ', 'प्राप्तकर्ता का नाम गायब है'),
      points: 6,
      reason: L(
        'No recipient display name was supplied with the payment details.',
        'ಪಾವತಿ ವಿವರಗಳೊಂದಿಗೆ ಸ್ವೀಕರಿಸುವವರ ಹೆಸರನ್ನು ಒದಗಿಸಲಾಗಿಲ್ಲ.',
        'भुगतान विवरण के साथ प्राप्तकर्ता का प्रदर्शित नाम नहीं दिया गया।'
      ),
      source: 'Pattern Analysis',
    });
  }

  if (!input.qrSource || input.qrSource === 'manual') {
    scoreBreakdown.push({
      factor: L('Manual Entry (Unstructured Input)', 'ಹಸ್ತಚಾಲಿತ ನಮೂದು', 'मैन्युअल प्रविष्टि'),
      points: 4,
      reason: L(
        'Recipient identifier was entered manually rather than parsed from a structured QR payload.',
        'ಸ್ವೀಕರಿಸುವವರ ID ಅನ್ನು QR ನಿಂದ ಸ್ಕ್ಯಾನ್ ಮಾಡುವ ಬದಲು ಹಸ್ತಚಾಲಿತವಾಗಿ ನಮೂದಿಸಲಾಗಿದೆ.',
        'प्राप्तकर्ता पहचानकर्ता को QR कोड से स्कैन करने के बजाय मैन्युअल रूप से दर्ज किया गया।'
      ),
      source: 'Pattern Analysis',
    });
  }

  const rawSum = scoreBreakdown.reduce((acc, item) => acc + item.points, 0);
  const deterministicScore = Math.max(0, Math.min(100, rawSum));

  return {
    valid: true,
    inputType,
    cleanUpiId,
    effectiveVpa,
    pspHandle,
    knownNpciHandleListMatch: knownHandle,
    deterministicScore,
    scoreBreakdown,
    verifiedInformation,
    unverifiedInformation,
    warnings,
    databaseMatch,
    paymentBlocked: databaseMatch.matched || deterministicScore >= 70,
  };
}

export function classifyRiskScore(score: number): {
  verdict: SecurePayRiskVerdict;
  riskCategory: RiskLevel;
} {
  const clamped = Math.max(0, Math.min(100, Math.round(score)));
  const verdict: SecurePayRiskVerdict =
    clamped >= 70 ? 'High Risk' : clamped >= 30 ? 'Suspicious' : 'Low Risk';
  const riskCategory: RiskLevel =
    clamped >= 85
      ? 'Critical'
      : clamped >= 70
        ? 'High'
        : clamped >= 30
          ? 'Medium'
          : 'Low';
  return { verdict, riskCategory };
}
