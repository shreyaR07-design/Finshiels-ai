import {
  RiskLevel,
  ScamAnalysisResult,
  ScamClassification,
  ScamIndicator,
  ScamIndicatorCategory,
} from '../types';
import { scanUrlSafety } from './urlEngine';
import { evaluateDeterministicUpiRisk } from './securePayRiskLogic';

interface RulePattern {
  category: ScamIndicatorCategory;
  regex: RegExp;
  weight: number;
  explanation: string;
  severity: RiskLevel;
}

const FRAUD_PATTERNS: RulePattern[] = [
  {
    category: 'Suspicious Words',
    regex: /\b(enter|share|send|provide|submit|verify|confirm)\s+(your\s+)?(upi\s*pin|pin|otp|one[\s-]*time\s+password|cvv|password|mpin|netbanking|pan(?:\s+card)?)\b/i,
    weight: 35,
    explanation:
      'Legitimate financial institutions never ask you to share or submit your UPI PIN, OTP, CVV, or banking password via chat or links.',
    severity: 'Critical',
  },
  {
    category: 'Suspicious Words',
    regex: /\b(kyc\s+(?:update|pending|expired|suspended|deactivated|verify)|pan\s+(?:card\s+)?(?:link|update)|anydesk|teamviewer|rustdesk|quicksupport|screen\s*share|\.apk\b)\b/i,
    weight: 28,
    explanation:
      'Contains high-risk phishing or remote-access keywords commonly used to hijack accounts or install malicious APKs.',
    severity: 'High',
  },
  {
    category: 'Suspicious Words',
    regex: /https?:\/\/[^\s"'<>]+(?:\.xyz|\.top|\.click|\.site|\.online|\.buzz|\.tk|\.ml|\.ga|\.cf|\.icu|bit\.ly|tinyurl\.com|\.apk)/i,
    weight: 28,
    explanation:
      'Contains a low-reputation domain extension, URL shortener, or direct APK download link associated with phishing campaigns.',
    severity: 'High',
  },
  {
    category: 'Urgency Tactics',
    regex: /\b(immediately|within\s+\d+\s*(?:mins?|minutes?|hours?|hrs?)|today\s+only|before\s+\d{1,2}(?::\d{2})?\s*(?:am|pm)|tonight|last\s+chance|urgent(?:\s+action)?|account\s+(?:#?\d+\s+)?(?:will\s+be\s+|has\s+been\s+)?(?:blocked|suspended|deactivated|closed|frozen)|power\s+(?:supply\s+)?will\s+be\s+disconnected|electricity\s+(?:power\s+)?will\s+be\s+disconnected|contract\s+cancellation|penalty\s+will\s+be\s+imposed|digital\s+arrest|arrest\s+warrant)\b/i,
    weight: 24,
    explanation:
      'Creates artificial deadlines or threats of account suspension, disconnection, or legal penalty to pressure victims into acting hastily.',
    severity: 'High',
  },
  {
    category: 'Fake Rewards',
    regex: /\b(lottery|you\s+have\s+won|won\s+(?:₹|rs\.?|\$)\s*\d+|cashback\s+of\s+(?:₹|rs\.?|\$)\s*\d+|welcome\s+bonus|earn\s+(?:₹|rs\.?|\$)\s*[\d,]+\s*(?:to|[-–])?\s*(?:₹|rs\.?|\$)?[\d,]*\s*(?:daily|per\s+day)|guaranteed\s+return|double\s+your\s+money|100%\s+profit|shortlisted\s+for\s+easy\s+daily|scratch\s+(?:card\s+)?reward)\b/i,
    weight: 28,
    explanation:
      'Promises unrealistic daily payouts, unsolicited prize money, welcome bonuses, or guaranteed profits typical of advance-fee/task scams.',
    severity: 'High',
  },
  {
    category: 'Impersonation',
    regex: /\b(sbi|state\s+bank|hdfc|icici|axis\s+bank|paytm|phonepe|gpay|google\s+(?:pay|hr)|rbi|reserve\s+bank|income\s+tax|police|cbi|ncb|customs|fedex|dhl|army\s+officer|confidential\s+board\s+meeting|mr\.\s*[a-z]+|customer\s+(?:care|support)\s+(?:desk|team|officer))\b/i,
    weight: 18,
    explanation:
      'References trusted banking brands, government/law-enforcement authorities, HR recruiters, or executives to establish false credibility.',
    severity: 'Medium',
  },
  {
    category: 'Payment Requests',
    regex: /\b(registration\s+fee|refundable\s+(?:registration\s+)?fee|processing\s+fee|token\s+(?:amount|fee)|verification\s+fee|immediate\s+wire\s+payment|process\s+an?\s+immediate\s+(?:wire\s+)?payment|scan\s+(?:this\s+|it\s+|the\s+)?qr(?:\s+code)?.*?(?:claim|receive|refund|deposit)|enter\s+(?:your\s+)?(?:\d+-digit\s+)?upi\s*pin.*?(?:claim|receive|refund|deposit)|pay\s+(?:₹|rs\.?|\$)\s*[\d,]+\s+to\s+(?:unlock|verify|prevent|claim)|collect\s+request)\b/i,
    weight: 34,
    explanation:
      'Requests upfront deposits, verification fees, wire transfers, or entering a UPI PIN / scanning a QR code to claim incoming funds.',
    severity: 'Critical',
  },
];

// Standard legitimate transactional alert signature (e.g. bank debit/credit SMS with official shortcode)
const LEGITIMATE_BANK_ALERT_REGEX =
  /\b(?:a\/c|account)\s*(?:no\.?)?\s*[x*]{2,}\d{3,4}\s+(?:is\s+)?(?:debited|credited)\s+(?:by|with)\s+(?:inr|rs\.?|₹)\s*[\d,.]+.*?\b(?:avl\s*bal|available\s+bal|upi\s+ref)\b/i;

export interface HeuristicScamOptions {
  channel?: string;
  extractedViaOcr?: boolean;
  qrPayload?: string;
  fallbackReason?: string;
}

export function analyzeMessageHeuristically(
  rawText: string,
  options: HeuristicScamOptions = {}
): ScamAnalysisResult {
  const trimmedText = rawText.trim();
  const combinedSource = [trimmedText, options.qrPayload?.trim()].filter(Boolean).join('\n');
  const detectedIndicators: ScamIndicator[] = [];
  let totalScore = 0;

  const isLegitBankAlert =
    LEGITIMATE_BANK_ALERT_REGEX.test(combinedSource) && !/https?:\/\//i.test(combinedSource);

  if (!isLegitBankAlert) {
    for (const pattern of FRAUD_PATTERNS) {
      const match = combinedSource.match(pattern.regex);
      if (match) {
        detectedIndicators.push({
          category: pattern.category,
          flaggedText: match[0].trim(),
          explanation: pattern.explanation,
          severity: pattern.severity,
        });
        totalScore += pattern.weight;
      }
    }
  }

  // Inspect embedded web URLs using urlEngine
  const urlMatches = combinedSource.match(/https?:\/\/[^\s"'<>()]+/gi) || [];
  const seenUrls = new Set<string>();
  for (const rawUrl of urlMatches.slice(0, 3)) {
    const cleanUrl = rawUrl.replace(/[.,;!?]+$/, '');
    if (seenUrls.has(cleanUrl)) continue;
    seenUrls.add(cleanUrl);

    const urlOutcome = scanUrlSafety(cleanUrl);
    if (urlOutcome.valid && urlOutcome.result) {
      const urlRes = urlOutcome.result;
      if (urlRes.riskScore >= 30) {
        totalScore += Math.min(30, Math.round(urlRes.riskScore * 0.4));
        detectedIndicators.push({
          category: urlRes.brandImpersonation ? 'Impersonation' : 'Suspicious Words',
          flaggedText: cleanUrl,
          explanation: `Embedded link scored ${urlRes.riskScore}/100 (${urlRes.indicators
            .filter((i) => i.level !== 'safe')
            .map((i) => i.name)
            .slice(0, 3)
            .join(', ')}).`,
          severity: urlRes.riskCategory === 'Critical' ? 'Critical' : 'High',
        });
      }
    }
  }

  // Inspect embedded UPI payment URI (e.g. from QR scan inside screenshot/photo)
  const upiUriMatch = combinedSource.match(/upi:\/\/pay\?[^\s"'<>]+/i);
  if (upiUriMatch) {
    try {
      const normalized = upiUriMatch[0].replace(/^upi:\/\/pay/i, 'https://upi.local/pay');
      const params = new URL(normalized).searchParams;
      const pa = params.get('pa') || '';
      const pn = params.get('pn') || undefined;
      const am = Number(params.get('am') || 100);
      const tn = params.get('tn') || undefined;
      const mode = params.get('mode') || undefined;

      if (pa) {
        const upiRisk = evaluateDeterministicUpiRisk({
          upiId: pa,
          recipientName: pn,
          amount: Number.isFinite(am) && am > 0 ? am : 100,
          transactionNote: tn,
          qrMode: mode,
          qrSource: 'qr_image',
        });

        if (upiRisk.deterministicScore >= 30) {
          totalScore += Math.min(40, Math.round(upiRisk.deterministicScore * 0.5));
          detectedIndicators.push({
            category: 'Payment Requests',
            flaggedText: pa,
            explanation: `Embedded UPI QR payload (${pa}) triggered deterministic payment risk checks (${upiRisk.deterministicScore}/100): ${upiRisk.warnings
              .slice(0, 2)
              .map((w) => w.title)
              .join('; ')}.`,
            severity: upiRisk.paymentBlocked ? 'Critical' : 'High',
          });
        }
      }
    } catch {
      // Ignore malformed UPI URI fragments
    }
  }

  // Deduplicate exact same flaggedText + category
  const deduped: ScamIndicator[] = [];
  const seenKeys = new Set<string>();
  for (const ind of detectedIndicators) {
    const key = `${ind.category}:${ind.flaggedText.toLowerCase()}`;
    if (!seenKeys.has(key)) {
      seenKeys.add(key);
      deduped.push(ind);
    }
  }

  // Boost when multiple distinct scam tactics co-occur
  const distinctCategories = new Set(deduped.map((i) => i.category)).size;
  if (distinctCategories >= 3) totalScore += 15;
  else if (distinctCategories === 2) totalScore += 8;

  const normalizedScore = isLegitBankAlert
    ? 8
    : Math.min(Math.max(totalScore, deduped.length > 0 ? 25 : 6), 98);

  const classification: ScamClassification =
    normalizedScore >= 70 ? 'High Risk' : normalizedScore >= 30 ? 'Suspicious' : 'Safe';

  const riskCategory: RiskLevel =
    normalizedScore >= 85
      ? 'Critical'
      : normalizedScore >= 70
        ? 'High'
        : normalizedScore >= 30
          ? 'Medium'
          : 'Low';

  let scamTypeDetected = 'Legitimate / Low-Risk Content';
  if (classification !== 'Safe') {
    if (/kyc|pan/i.test(combinedSource)) scamTypeDetected = 'Bank KYC / PAN Phishing Scam';
    else if (/electricity|power\s+(?:supply\s+)?will\s+be\s+disconnected/i.test(combinedSource))
      scamTypeDetected = 'Utility Bill Disconnection Threat';
    else if (/anydesk|teamviewer|rustdesk|quicksupport|screen\s*share/i.test(combinedSource))
      scamTypeDetected = 'Remote Access Device Takeover Scam';
    else if (/upi|pin|qr/i.test(combinedSource))
      scamTypeDetected = 'UPI Reverse PIN / QR Payment Trap';
    else if (/wire\s+payment|board\s+meeting|vendor\s+account/i.test(combinedSource))
      scamTypeDetected = 'Business Email / CEO Wire Fraud';
    else if (/job|hr|daily\s+review|welcome\s+bonus|registration\s+fee/i.test(combinedSource))
      scamTypeDetected = 'Fake Job & Advance-Fee Task Scam';
    else if (/lottery|won|cashback|scratch\s+card|guaranteed\s+return/i.test(combinedSource))
      scamTypeDetected = 'Fake Reward / Advance-Fee Fraud';
    else if (/police|cbi|customs|fedex|digital\s+arrest/i.test(combinedSource))
      scamTypeDetected = 'Impersonation / Digital Arrest Extortion';
    else scamTypeDetected = 'Suspected Social-Engineering Scam';
  }

  const recommendedActions: string[] = [];
  if (classification === 'High Risk') {
    recommendedActions.push(
      'Do NOT click embedded links, scan shared QR codes, download APKs, or call phone numbers inside this message.'
    );
    recommendedActions.push(
      'Never share OTPs, passwords, CVVs, or enter your UPI PIN—entering a PIN only authorizes money leaving your account.'
    );
    recommendedActions.push(
      'Verify independently using your bank’s official app or helpline, and dial 1930 / report at cybercrime.gov.in if money was sent.'
    );
  } else if (classification === 'Suspicious') {
    recommendedActions.push(
      'Treat this request cautiously and verify via an independent official channel before sending money or personal details.'
    );
    recommendedActions.push(
      'Inspect any destination URL carefully for lookalike domains or insecure HTTP connections.'
    );
  } else {
    recommendedActions.push(
      isLegitBankAlert
        ? 'Matches a standard informational bank alert without deceptive links or credential demands. Still confirm unexpected debits inside your official banking app.'
        : 'No common fraud patterns or phishing URLs matched deterministic rules. Stay cautious with unsolicited requests.'
    );
  }

  const modeLabel = options.extractedViaOcr
    ? 'Local OCR + Rule-Based Engine'
    : 'FinShield Rule-Based Engine';

  const summary =
    classification === 'Safe'
      ? `${modeLabel} found no deceptive scam patterns in the submitted ${
          options.channel ? `${options.channel} content` : 'content'
        } (score ${normalizedScore}/100).`
      : `${modeLabel} flagged ${deduped.length} threat indicator(s) across ${distinctCategories} category(ies), consistent with ${scamTypeDetected}.`;

  return {
    classification,
    riskCategory,
    riskScore: normalizedScore,
    summary,
    detectedIndicators: deduped,
    suspiciousKeywords: deduped.map((i) => i.flaggedText),
    recommendedActions,
    safeToEngage: classification === 'Safe',
    scamTypeDetected,
    aiPowered: false,
    analysisMode: 'rule-based',
    modelName: modeLabel,
    ...(options.fallbackReason ? { fallbackReason: options.fallbackReason } : {}),
    timestamp: new Date().toISOString(),
    sourceText: trimmedText || combinedSource,
    ...(options.extractedViaOcr && trimmedText ? { extractedText: trimmedText } : {}),
  };
}
