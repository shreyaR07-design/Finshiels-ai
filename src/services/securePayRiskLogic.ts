import { RiskLevel, SecurePayRiskVerdict, UpiWarningItem } from '../types';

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
    lastReported: '2026-11-24',
  },
  'kyc.update.sbi@okaxis': {
    reportCount: 112,
    category: 'Bank KYC Impersonation',
    reportedReason:
      'Impersonates SBI KYC verification officer and demands token fee or collects funds via phishing.',
    lastReported: '2026-11-26',
  },
  'army.canteen.pay@paytm': {
    reportCount: 67,
    category: 'OLX / Marketplace QR Reversal',
    reportedReason:
      'Attacker poses as armed forces buyer on classifieds and sends payment QR claiming recipient will receive advance.',
    lastReported: '2026-11-25',
  },
  'electricity.discom1@ibl': {
    reportCount: 39,
    category: 'Utility Disconnection Extortion',
    reportedReason:
      'Demands immediate small payment under threat of 9:30 PM power disconnection.',
    lastReported: '2026-11-23',
  },
  'lottery.claim.win@okicici': {
    reportCount: 84,
    category: 'Advance Fee / Lottery Scam',
    reportedReason:
      'Collects GST/processing deposit promising bogus prize payout.',
    lastReported: '2026-11-22',
  },
  'mule.settlement9912@axl': {
    reportCount: 23,
    category: 'Mule Account Structuring',
    reportedReason:
      'Flagged in high-velocity ₹99,990 threshold structuring transfers during off-hours.',
    lastReported: '2026-11-26',
  },
};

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
    // Allow spaces/hyphens ONLY if it resolves to a clean mobile number
    return normalizeIndianMobileTarget(trimmed) !== null;
  }
  return STRICT_UPI_VPA_REGEX.test(trimmed) || normalizeIndianMobileTarget(trimmed) !== null;
}

export function evaluateDeterministicUpiRisk(
  input: DeterministicRiskInput
): DeterministicRiskOutput {
  const rawUpi = typeof input.upiId === 'string' ? input.upiId.trim() : '';
  const normalizedMobile = normalizeIndianMobileTarget(rawUpi);
  const isVpa = Boolean(rawUpi && !/[\s<>'"`;()]/.test(rawUpi) && STRICT_UPI_VPA_REGEX.test(rawUpi));

  if (!isVpa && !normalizedMobile) {
    return {
      valid: false,
      validationError:
        'Invalid UPI ID or mobile number. Enter a valid VPA (example: merchant@okhdfcbank) or a 10-digit Indian mobile number.',
      inputType: 'vpa',
      cleanUpiId: rawUpi,
      effectiveVpa: rawUpi,
      pspHandle: '',
      knownNpciHandleListMatch: false,
      deterministicScore: 100,
      scoreBreakdown: [
        {
          factor: 'Invalid UPI / Mobile Format',
          points: 100,
          reason:
            'Submitted recipient identifier does not match valid VPA ("name@handle") or 10-digit Indian mobile syntax.',
          source: 'Pattern Analysis',
        },
      ],
      verifiedInformation: [],
      unverifiedInformation: [
        'Recipient identity could not be evaluated because the recipient UPI ID or mobile format is invalid.',
      ],
      warnings: [
        {
          category: 'Validation Error',
          title: 'Malformed UPI ID or Mobile Number',
          explanation:
            'The entered target is neither a valid UPI VPA nor a 10-digit Indian mobile number.',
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
      validationError: 'Invalid payment amount. Enter a value between ₹1 and ₹1,00,00,000.',
      inputType,
      cleanUpiId,
      effectiveVpa,
      pspHandle,
      knownNpciHandleListMatch: knownHandle,
      deterministicScore: 100,
      scoreBreakdown: [
        {
          factor: 'Invalid Payment Amount',
          points: 100,
          reason: 'Amount must be a positive finite INR value within transaction limits.',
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

  // Check seeded + caller-supplied reported fraud database (check both cleanUpiId & effectiveVpa)
  const serverDbHit =
    SEEDED_REPORTED_UPI_DB[cleanUpiId] || SEEDED_REPORTED_UPI_DB[effectiveVpa] || null;
  const localHit =
    input.reportedDbMatch && input.reportedDbMatch.matched ? input.reportedDbMatch : null;

  const databaseMatch = serverDbHit
    ? {
        matched: true,
        matchType: 'exact' as const,
        reportCount: serverDbHit.reportCount,
        reportedReason: serverDbHit.reportedReason,
        lastReported: serverDbHit.lastReported,
      }
    : localHit
      ? {
          matched: true,
          matchType: 'exact' as const,
          reportCount: Number(localHit.reportCount) || 1,
          reportedReason:
            localHit.reportedReason || 'Reported in FinShield local fraud database.',
          lastReported: localHit.lastReported || new Date().toISOString().slice(0, 10),
        }
      : { matched: false };

  // 1. Strictly separate VERIFIED INFORMATION (only factual local checks — NEVER invent bank/NPCI ownership verification)
  const verifiedInformation: string[] = [
    inputType === 'vpa'
      ? `UPI ID syntax is validly formatted (${cleanUpiId}).`
      : `Valid 10-digit Indian mobile format detected (${cleanUpiId}); mapped to "${effectiveVpa}" for standard UPI URI formatting.`,
    knownHandle
      ? `The handle "@${pspHandle}" appears in FinShield's static reference list of common UPI PSP handles (this confirms handle syntax only, NOT account ownership).`
      : `The handle "@${pspHandle}" is NOT in FinShield's static reference list of common UPI PSP handles.`,
    databaseMatch.matched
      ? `Matched ${databaseMatch.reportCount} fraud report(s) in FinShield's reported UPI database.`
      : `Checked FinShield's local reported UPI database: 0 prior reports found (absence of reports does NOT prove safety).`,
  ];

  if (cleanRef) {
    verifiedInformation.push(`Transaction reference parameter present (tr: ${cleanRef}).`);
  }

  if (input.qrSource && input.qrSource !== 'manual') {
    verifiedInformation.push(
      `Payment parameters were extracted locally from a ${
        input.qrSource === 'qr_camera'
          ? 'live camera QR scan'
          : input.qrSource === 'qr_image'
            ? 'QR code image upload'
            : 'UPI payment URI'
      }.`
    );
  }

  // 2. Strictly separate UNVERIFIED INFORMATION (never pretend bank/NPCI/history verification exists)
  const unverifiedInformation: string[] = [
    `Unverified Recipient Identity: FinShield has no live bank or NPCI directory lookup and CANNOT verify who actually owns "${cleanUpiId}".`,
    ...(inputType === 'mobile'
      ? [
          `Mobile Number Handle Unverified: FinShield cannot confirm whether "${cleanUpiId}" is linked to a bank UPI ID at "@${pspHandle}". Confirm the resolved payee name inside your official UPI app before entering PIN.`,
        ]
      : []),
    cleanName
      ? `Display name "${cleanName}" came from QR text or user input—it is NOT verified against any bank account holder record.`
      : `No recipient display name was provided for cross-checking.`,
    `Transaction History Unavailable: FinShield does not have access to this recipient's bank settlement history, merchant registration, or KYC status.`,
    `Zero previous fraud reports in this prototype do NOT indicate that a UPI ID is safe or legitimate.`,
  ];

  // 3. Build deterministic score breakdown + suspicious indicators
  const scoreBreakdown: ScoreBreakdownItem[] = [];
  const warnings: UpiWarningItem[] = [];

  // Baseline uncertainty for any unverified recipient
  scoreBreakdown.push({
    factor: 'Unverified Recipient Baseline',
    points: 10,
    reason:
      'FinShield cannot perform live bank/NPCI account-holder verification, and zero local reports do not guarantee safety.',
    source: 'Baseline Uncertainty',
  });

  // Always show an explicit "Unverified Recipient" warning when identity cannot be verified
  warnings.push({
    category: 'Unverified Recipient',
    title: 'Unverified Recipient',
    explanation: `FinShield cannot verify the bank-registered owner of "${cleanUpiId}". Confirm the legal banking name inside your official UPI app before authorizing any payment.`,
    severity: 'Medium',
    evidenceSource: 'Pattern Analysis',
  });

  if (inputType === 'mobile') {
    scoreBreakdown.push({
      factor: 'Mobile-Number Entry (Unverified UPI Mapping)',
      points: 12,
      reason: `Payment targets a mobile number (${cleanUpiId} -> ${effectiveVpa}) without a QR-embedded verified bank handle.`,
      source: 'Pattern Analysis',
    });
    warnings.push({
      category: 'Mobile Number UPI Mapping',
      title: 'Verify Mobile-to-Bank UPI Name in Your App',
      explanation: `Transferring via mobile number relies on "${effectiveVpa}". Double-check the recipient banking name shown inside Google Pay, PhonePe, or Paytm before entering your UPI PIN.`,
      severity: 'Medium',
      evidenceSource: 'Pattern Analysis',
    });
  }

  if (databaseMatch.matched) {
    scoreBreakdown.push({
      factor: `Reported Fraud Database Match (${databaseMatch.reportCount} reports)`,
      points: 80,
      reason:
        databaseMatch.reportedReason ||
        'This UPI ID is logged in FinShield’s reported fraudulent UPI database.',
      source: 'Fraud Database',
    });
    warnings.push({
      category: 'Reported Fraud Database',
      title: `High-Risk Fraudulent UPI ID (${databaseMatch.reportCount} reports)`,
      explanation:
        databaseMatch.reportedReason ||
        'This UPI ID has been reported for financial fraud. Payment initiation is blocked inside FinShield.',
      severity: 'Critical',
      evidenceSource: 'Fraud Database',
    });
  }

  if (!knownHandle) {
    scoreBreakdown.push({
      factor: `Unrecognized PSP Handle (@${pspHandle})`,
      points: 30,
      reason: `"@${pspHandle}" is not present in FinShield's reference list of standard NPCI PSP handles.`,
      source: 'Pattern Analysis',
    });
    warnings.push({
      category: 'Unknown PSP Handle',
      title: `Unrecognized UPI Handle "@${pspHandle}"`,
      explanation: `The handle "@${pspHandle}" is outside standard known bank/app handles (such as @okaxis, @oksbi, @ybl, @okhdfcbank).`,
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
      factor: 'High-Risk Social-Engineering Keywords',
      points: 35,
      reason:
        'The UPI ID, recipient name, or payment note contains terms frequently used in KYC, refund, prize, or support impersonation scams.',
      source: 'Pattern Analysis',
    });
    warnings.push({
      category: 'Scam Terminology Pattern',
      title: 'Suspicious Fraud-Linked Keywords Detected',
      explanation:
        'Detected terms associated with social-engineering scams (such as KYC, refund, helpdesk, prize, claim, or urgent penalty).',
      severity: 'High',
      evidenceSource: 'Pattern Analysis',
    });
  }

  if (cleanMode === '02' || /collect/i.test(cleanNote)) {
    scoreBreakdown.push({
      factor: 'Collect / Pull Request Pattern',
      points: 25,
      reason:
        'Payload indicates a collect/pull payment mode or memo; attackers abuse collect requests disguised as refunds.',
      source: 'Pattern Analysis',
    });
    warnings.push({
      category: 'Collect / Pull Trap Indicator',
      title: 'Collect / Pull Payment Indicator',
      explanation:
        'Never approve a collect request or enter your UPI PIN if you expect to receive money.',
      severity: 'High',
      evidenceSource: 'Pattern Analysis',
    });
  }

  if (amount >= 50000 || amount === 99990 || amount === 49999) {
    scoreBreakdown.push({
      factor: `Elevated Transfer Amount (₹${amount.toLocaleString('en-IN')})`,
      points: 18,
      reason:
        'High-value or statutory-threshold transfer amount increases potential financial loss if the recipient is fraudulent.',
      source: 'Pattern Analysis',
    });
    warnings.push({
      category: 'High-Value Exposure',
      title: `High Transfer Amount (₹${amount.toLocaleString('en-IN')})`,
      explanation:
        'Large transfers to unverified recipients carry heightened financial risk.',
      severity: 'Medium',
      evidenceSource: 'Pattern Analysis',
    });
  }

  if (!cleanName) {
    scoreBreakdown.push({
      factor: 'Missing Recipient Name',
      points: 6,
      reason: 'No recipient display name was supplied with the payment details.',
      source: 'Pattern Analysis',
    });
  }

  if (!input.qrSource || input.qrSource === 'manual') {
    scoreBreakdown.push({
      factor: 'Manual Entry (Unstructured Input)',
      points: 4,
      reason: 'Recipient identifier was entered manually rather than parsed from a structured QR payload.',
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
