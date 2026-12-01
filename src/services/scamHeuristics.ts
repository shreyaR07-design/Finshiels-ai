import {
  RiskLevel,
  ScamAnalysisResult,
  ScamClassification,
  ScamIndicator,
  ScamIndicatorCategory,
} from '../types';
import type { AppLanguage } from '../i18n/types';
import { scanUrlSafety } from './urlEngine';
import { evaluateDeterministicUpiRisk } from './securePayRiskLogic';

interface RulePattern {
  category: ScamIndicatorCategory;
  regex: RegExp;
  weight: number;
  explanation: string;
  explanationKn: string;
  explanationHi: string;
  severity: RiskLevel;
}

const FRAUD_PATTERNS: RulePattern[] = [
  {
    category: 'Suspicious Words',
    regex: /\b(enter|share|send|provide|submit|verify|confirm)\s+(your\s+)?(upi\s*pin|pin|otp|one[\s-]*time\s+password|cvv|password|mpin|netbanking|pan(?:\s+card)?)\b/i,
    weight: 35,
    explanation:
      'Legitimate financial institutions never ask you to share or submit your UPI PIN, OTP, CVV, or banking password via chat or links.',
    explanationKn:
      'ಅಧಿಕೃತ ಬ್ಯಾಂಕ್ ಅಥವಾ ಹಣಕಾಸು ಸಂಸ್ಥೆಗಳು ಚಾಟ್ ಅಥವಾ ಲಿಂಕ್ ಮೂಲಕ ನಿಮ್ಮ UPI PIN, OTP, CVV ಅಥವಾ ಪಾಸ್‌ವರ್ಡ್ ಅನ್ನು ಎಂದಿಗೂ ಕೇಳುವುದಿಲ್ಲ.',
    explanationHi:
      'वैध वित्तीय संस्थान कभी भी चैट या लिंक के माध्यम से आपका UPI PIN, OTP, CVV या बैंकिंग पासवर्ड नहीं माँगते।',
    severity: 'Critical',
  },
  {
    category: 'Suspicious Words',
    regex: /\b(kyc\s+(?:update|pending|expired|suspended|deactivated|verify)|pan\s+(?:card\s+)?(?:link|update)|anydesk|teamviewer|rustdesk|quicksupport|screen\s*share|\.apk\b)\b/i,
    weight: 28,
    explanation:
      'Contains high-risk phishing or remote-access keywords commonly used to hijack accounts or install malicious APKs.',
    explanationKn:
      'ಖಾತೆ ಹ್ಯಾಕ್ ಮಾಡಲು ಅಥವಾ ಅಪಾಯಕಾರಿ APK ಆ್ಯಪ್‌ಗಳನ್ನು ಇನ್‌ಸ್ಟಾಲ್ ಮಾಡಲು ಬಳಸುವ ಫಿಶಿಂಗ್ ಅಥವಾ ರಿಮೋಟ್-ಪ್ರವೇಶ ಪದಗಳನ್ನು ಹೊಂದಿದೆ.',
    explanationHi:
      'इसमें खाते हैक करने या खतरनाक APK इंस्टॉल कराने के लिए उपयोग किए जाने वाले फ़िशिंग या रिमोट-एक्सेस शब्द हैं।',
    severity: 'High',
  },
  {
    category: 'Suspicious Words',
    regex: /https?:\/\/[^\s"'<>]+(?:\.xyz|\.top|\.click|\.site|\.online|\.buzz|\.tk|\.ml|\.ga|\.cf|\.icu|bit\.ly|tinyurl\.com|\.apk)/i,
    weight: 28,
    explanation:
      'Contains a low-reputation domain extension, URL shortener, or direct APK download link associated with phishing campaigns.',
    explanationKn:
      'ಫಿಶಿಂಗ್ ದಾಳಿಗಳಿಗೆ ಸಂಬಂಧಿಸಿದ ಕಡಿಮೆ-ವಿಶ್ವಾಸಾರ್ಹ ಡೊಮೇನ್, URL ಶಾರ್ಟ್‌ನರ್ ಅಥವಾ ನೇರ APK ಡೌನ್‌ಲೋಡ್ ಲಿಂಕ್ ಹೊಂದಿದೆ.',
    explanationHi:
      'इसमें फ़िशिंग अभियानों से जुड़ा संदिग्ध डोमेन एक्सटेंशन, URL शॉर्टनर या सीधा APK डाउनलोड लिंक शामिल है।',
    severity: 'High',
  },
  {
    category: 'Urgency Tactics',
    regex: /\b(immediately|within\s+\d+\s*(?:mins?|minutes?|hours?|hrs?)|today\s+only|before\s+\d{1,2}(?::\d{2})?\s*(?:am|pm)|tonight|last\s+chance|urgent(?:\s+action)?|account\s+(?:#?\d+\s+)?(?:will\s+be\s+|has\s+been\s+)?(?:blocked|suspended|deactivated|closed|frozen)|power\s+(?:supply\s+)?will\s+be\s+disconnected|electricity\s+(?:power\s+)?will\s+be\s+disconnected|contract\s+cancellation|penalty\s+will\s+be\s+imposed|digital\s+arrest|arrest\s+warrant)\b/i,
    weight: 24,
    explanation:
      'Creates artificial deadlines or threats of account suspension, disconnection, or legal penalty to pressure victims into acting hastily.',
    explanationKn:
      'ಬಲಿಪಶುಗಳನ್ನು ಆತುರಪಡಿಸಲು ಖಾತೆ ಸ್ಥಗಿತ, ವಿದ್ಯುತ್ ಕಡಿತ ಅಥವಾ ಕಾನೂನು ಕ್ರಮದ ಕೃತಕ ಗಡುವು ಮತ್ತು ಬೆದರಿಕೆಗಳನ್ನು ಸೃಷ್ಟಿಸುತ್ತದೆ.',
    explanationHi:
      'पीड़ितों पर जल्दबाज़ी में कदम उठाने का दबाव बनाने के लिए खाता बंद होने, बिजली कटने या कानूनी सजा की नकली धमकी देता है।',
    severity: 'High',
  },
  {
    category: 'Fake Rewards',
    regex: /\b(lottery|you\s+have\s+won|won\s+(?:₹|rs\.?|\$)\s*\d+|cashback\s+of\s+(?:₹|rs\.?|\$)\s*\d+|welcome\s+bonus|earn\s+(?:₹|rs\.?|\$)\s*[\d,]+\s*(?:to|[-–])?\s*(?:₹|rs\.?|\$)?[\d,]*\s*(?:daily|per\s+day)|guaranteed\s+return|double\s+your\s+money|100%\s+profit|shortlisted\s+for\s+easy\s+daily|scratch\s+(?:card\s+)?reward)\b/i,
    weight: 28,
    explanation:
      'Promises unrealistic daily payouts, unsolicited prize money, welcome bonuses, or guaranteed profits typical of advance-fee/task scams.',
    explanationKn:
      'ಅವಾಸ್ತವಿಕ ದೈನಂದಿನ ಗಳಿಕೆ, ಅನಪೇಕ್ಷಿತ ಬಹುಮಾನ ಅಥವಾ ಖಚಿತ ಲಾಭದ ಆಮಿಷ ತೋರುತ್ತದೆ; ಇದು ಟಾಸ್ಕ್ ವಂಚನೆಗಳ ಲಕ್ಷಣವಾಗಿದೆ.',
    explanationHi:
      'अवास्तविक दैनिक कमाई, अनचाहे इनाम या गारंटीड मुनाफे का लालच देता है, जो टास्क/इनाम घोटालों का सामान्य तरीका है।',
    severity: 'High',
  },
  {
    category: 'Impersonation',
    regex: /\b(sbi|state\s+bank|hdfc|icici|axis\s+bank|paytm|phonepe|gpay|google\s+(?:pay|hr)|rbi|reserve\s+bank|income\s+tax|police|cbi|ncb|customs|fedex|dhl|army\s+officer|confidential\s+board\s+meeting|mr\.\s*[a-z]+|customer\s+(?:care|support)\s+(?:desk|team|officer))\b/i,
    weight: 18,
    explanation:
      'References trusted banking brands, government/law-enforcement authorities, HR recruiters, or executives to establish false credibility.',
    explanationKn:
      'ಸುಳ್ಳು ವಿಶ್ವಾಸಾರ್ಹತೆ ಮೂಡಿಸಲು ಪ್ರಸಿದ್ಧ ಬ್ಯಾಂಕ್‌ಗಳು, ಸರ್ಕಾರಿ/ಪೊಲೀಸ್ ಅಧಿಕಾರಿಗಳು ಅಥವಾ HR ಹೆಸರುಗಳನ್ನು ಬಳಸುತ್ತದೆ.',
    explanationHi:
      'झूठा भरोसा बनाने के लिए प्रसिद्ध बैंकों, सरकारी/पुलिस अधिकारियों, HR या वरिष्ठ अधिकारियों के नाम का उपयोग करता है।',
    severity: 'Medium',
  },
  {
    category: 'Payment Requests',
    regex: /\b(registration\s+fee|refundable\s+(?:registration\s+)?fee|processing\s+fee|token\s+(?:amount|fee)|verification\s+fee|immediate\s+wire\s+payment|process\s+an?\s+immediate\s+(?:wire\s+)?payment|scan\s+(?:this\s+|it\s+|the\s+)?qr(?:\s+code)?.*?(?:claim|receive|refund|deposit)|enter\s+(?:your\s+)?(?:\d+-digit\s+)?upi\s*pin.*?(?:claim|receive|refund|deposit)|pay\s+(?:₹|rs\.?|\$)\s*[\d,]+\s+to\s+(?:unlock|verify|prevent|claim)|collect\s+request)\b/i,
    weight: 34,
    explanation:
      'Requests upfront deposits, verification fees, wire transfers, or entering a UPI PIN / scanning a QR code to claim incoming funds.',
    explanationKn:
      'ಮುಂಗಡ ಶುಲ್ಕ, ಪರಿಶೀಲನೆ ಶುಲ್ಕ ಪಾವತಿಸಲು ಅಥವಾ ಹಣ ಪಡೆಯಲು UPI PIN ನಮೂದಿಸಲು / QR ಸ್ಕ್ಯಾನ್ ಮಾಡಲು ಕೇಳುತ್ತದೆ.',
    explanationHi:
      'अग्रिम जमा, सत्यापन शुल्क या पैसे पाने के लिए UPI PIN दर्ज करने / QR कोड स्कैन करने की माँग करता है।',
    severity: 'Critical',
  },
];

const LEGITIMATE_BANK_ALERT_REGEX =
  /\b(?:a\/c|account)\s*(?:no\.?)?\s*[x*]{2,}\d{3,4}\s+(?:is\s+)?(?:debited|credited)\s+(?:by|with)\s+(?:inr|rs\.?|₹)\s*[\d,.]+.*?\b(?:avl\s*bal|available\s+bal|upi\s+ref)\b/i;

export interface HeuristicScamOptions {
  channel?: string;
  extractedViaOcr?: boolean;
  qrPayload?: string;
  fallbackReason?: string;
  language?: AppLanguage;
}

export function analyzeMessageHeuristically(
  rawText: string,
  options: HeuristicScamOptions = {}
): ScamAnalysisResult {
  const language: AppLanguage = options.language || 'en';
  const L = (enText: string, knText: string, hiText: string) =>
    language === 'kn' ? knText : language === 'hi' ? hiText : enText;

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
          explanation: L(pattern.explanation, pattern.explanationKn, pattern.explanationHi),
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

    const urlOutcome = scanUrlSafety(cleanUrl, language);
    if (urlOutcome.valid && urlOutcome.result) {
      const urlRes = urlOutcome.result;
      if (urlRes.riskScore >= 30) {
        totalScore += Math.min(30, Math.round(urlRes.riskScore * 0.4));
        const topNames = urlRes.indicators
          .filter((i) => i.level !== 'safe')
          .map((i) => i.name)
          .slice(0, 3)
          .join(', ');
        detectedIndicators.push({
          category: urlRes.brandImpersonation ? 'Impersonation' : 'Suspicious Words',
          flaggedText: cleanUrl,
          explanation: L(
            `Embedded link scored ${urlRes.riskScore}/100 (${topNames}).`,
            `ಒಳಗೊಂಡಿರುವ ಲಿಂಕ್ ${urlRes.riskScore}/100 ಅಪಾಯ ಅಂಕ ಪಡೆದಿದೆ (${topNames}).`,
            `एम्बेडेड लिंक का जोखिम स्कोर ${urlRes.riskScore}/100 है (${topNames})।`
          ),
          severity: urlRes.riskCategory === 'Critical' ? 'Critical' : 'High',
        });
      }
    }
  }

  // Inspect embedded UPI payment URI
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
        const upiRisk = evaluateDeterministicUpiRisk(
          {
            upiId: pa,
            recipientName: pn,
            amount: Number.isFinite(am) && am > 0 ? am : 100,
            transactionNote: tn,
            qrMode: mode,
            qrSource: 'qr_image',
          },
          language
        );

        if (upiRisk.deterministicScore >= 30) {
          totalScore += Math.min(40, Math.round(upiRisk.deterministicScore * 0.5));
          const warnTitles = upiRisk.warnings
            .slice(0, 2)
            .map((w) => w.title)
            .join('; ');
          detectedIndicators.push({
            category: 'Payment Requests',
            flaggedText: pa,
            explanation: L(
              `Embedded UPI QR payload (${pa}) triggered deterministic payment risk checks (${upiRisk.deterministicScore}/100): ${warnTitles}.`,
              `ಒಳಗೊಂಡಿರುವ UPI QR ಮಾಹಿತಿ (${pa}) ಪಾವತಿ ಅಪಾಯ ತಪಾಸಣೆಯನ್ನು ಪ್ರಚೋದಿಸಿದೆ (${upiRisk.deterministicScore}/100): ${warnTitles}.`,
              `एम्बेडेड UPI QR डेटा (${pa}) ने भुगतान जोखिम जांच ट्रिगर की (${upiRisk.deterministicScore}/100): ${warnTitles}।`
            ),
            severity: upiRisk.paymentBlocked ? 'Critical' : 'High',
          });
        }
      }
    } catch {
      // Ignore malformed UPI URI fragments
    }
  }

  const deduped: ScamIndicator[] = [];
  const seenKeys = new Set<string>();
  for (const ind of detectedIndicators) {
    const key = `${ind.category}:${ind.flaggedText.toLowerCase()}`;
    if (!seenKeys.has(key)) {
      seenKeys.add(key);
      deduped.push(ind);
    }
  }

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

  let scamTypeDetected = L(
    'Legitimate / Low-Risk Content',
    'ನ್ಯಾಯಸಮ್ಮತ / ಕಡಿಮೆ ಅಪಾಯದ ವಿಷಯ',
    'वैध / कम जोखिम वाली सामग्री'
  );
  if (classification !== 'Safe') {
    if (/kyc|pan/i.test(combinedSource)) {
      scamTypeDetected = L(
        'Bank KYC / PAN Phishing Scam',
        'ಬ್ಯಾಂಕ್ KYC / PAN ಫಿಶಿಂಗ್ ವಂಚನೆ',
        'बैंक KYC / PAN फ़िशिंग घोटाला'
      );
    } else if (/electricity|power\s+(?:supply\s+)?will\s+be\s+disconnected/i.test(combinedSource)) {
      scamTypeDetected = L(
        'Utility Bill Disconnection Threat',
        'ವಿದ್ಯುತ್ ಬಿಲ್ ಸಂಪರ್ಕ ಕಡಿತದ ಬೆದರಿಕೆ',
        'बिजली बिल कनेक्शन काटने की धमकी'
      );
    } else if (/anydesk|teamviewer|rustdesk|quicksupport|screen\s*share/i.test(combinedSource)) {
      scamTypeDetected = L(
        'Remote Access Device Takeover Scam',
        'ರಿಮೋಟ್ ಆ್ಯಪ್ ಸಾಧನ ಹೈಜಾಕ್ ವಂಚನೆ',
        'रिमोट एक्सेस डिवाइस नियंत्रण घोटाला'
      );
    } else if (/upi|pin|qr/i.test(combinedSource)) {
      scamTypeDetected = L(
        'UPI Reverse PIN / QR Payment Trap',
        'UPI ರಿವರ್ಸ್ PIN / QR ಪಾವತಿ ಬಲೆ',
        'UPI रिवर्स PIN / QR भुगतान जाल'
      );
    } else if (/wire\s+payment|board\s+meeting|vendor\s+account/i.test(combinedSource)) {
      scamTypeDetected = L(
        'Business Email / CEO Wire Fraud',
        'ವ್ಯಾಪಾರ ಇಮೇಲ್ / CEO ಹಣ ವರ್ಗಾವಣೆ ವಂಚನೆ',
        'बिज़नेस ईमेल / CEO वायर धोखाधड़ी'
      );
    } else if (/job|hr|daily\s+review|welcome\s+bonus|registration\s+fee/i.test(combinedSource)) {
      scamTypeDetected = L(
        'Fake Job & Advance-Fee Task Scam',
        'ನಕಲಿ ಉದ್ಯೋಗ ಮತ್ತು ಮುಂಗಡ-ಶುಲ್ಕ ಟಾಸ್ಕ್ ವಂಚನೆ',
        'नकली नौकरी और अग्रिम शुल्क टास्क घोटाला'
      );
    } else if (/lottery|won|cashback|scratch\s+card|guaranteed\s+return/i.test(combinedSource)) {
      scamTypeDetected = L(
        'Fake Reward / Advance-Fee Fraud',
        'ನಕಲಿ ಬಹುಮಾನ / ಮುಂಗಡ-ಶುಲ್ಕ ವಂಚನೆ',
        'नकली इनाम / अग्रिम शुल्क धोखाधड़ी'
      );
    } else if (/police|cbi|customs|fedex|digital\s+arrest/i.test(combinedSource)) {
      scamTypeDetected = L(
        'Impersonation / Digital Arrest Extortion',
        'ನಕಲಿ ಅಧಿಕಾರಿ / ಡಿಜಿಟಲ್ ಅರೆಸ್ಟ್ ಸುಲಿಗೆ',
        'सरकारी नकल / डिजिटल अरेस्ट वसूली'
      );
    } else {
      scamTypeDetected = L(
        'Suspected Social-Engineering Scam',
        'ಶಂಕಿತ ಸಾಮಾಜಿಕ-ಎಂಜಿನಿಯರಿಂಗ್ ವಂಚನೆ',
        'संदिग्ध सोशल-इंजीनियरिंग घोटाला'
      );
    }
  }

  const recommendedActions: string[] = [];
  if (classification === 'High Risk') {
    recommendedActions.push(
      L(
        'Do NOT click embedded links, scan shared QR codes, download APKs, or call phone numbers inside this message.',
        'ಈ ಸಂದೇಶದಲ್ಲಿರುವ ಲಿಂಕ್‌ಗಳನ್ನು ಕ್ಲಿಕ್ ಮಾಡಬೇಡಿ, QR ಕೋಡ್ ಸ್ಕ್ಯಾನ್ ಮಾಡಬೇಡಿ, APK ಡೌನ್‌ಲೋಡ್ ಮಾಡಬೇಡಿ ಅಥವಾ ನೀಡಿದ ಸಂಖ್ಯೆಗಳಿಗೆ ಕರೆ ಮಾಡಬೇಡಿ.',
        'इस संदेश में दिए लिंक पर क्लिक न करें, QR कोड स्कैन न करें, APK डाउनलोड न करें और दिए गए नंबरों पर कॉल न करें।'
      )
    );
    recommendedActions.push(
      L(
        'Never share OTPs, passwords, CVVs, or enter your UPI PIN—entering a PIN only authorizes money leaving your account.',
        'OTP, ಪಾಸ್‌ವರ್ಡ್, CVV ಹಂಚಿಕೊಳ್ಳಬೇಡಿ ಮತ್ತು UPI PIN ನಮೂದಿಸಬೇಡಿ—PIN ಕೇವಲ ಖಾತೆಯಿಂದ ಹಣ ಕಳುಹಿಸಲು ಮಾತ್ರ ಕೆಲಸ ಮಾಡುತ್ತದೆ.',
        'OTP, पासवर्ड, CVV साझा न करें और UPI PIN न डालें—PIN केवल खाते से पैसे भेजने के लिए होता है।'
      )
    );
    recommendedActions.push(
      L(
        'Verify independently using your bank’s official app or helpline, and dial 1930 / report at cybercrime.gov.in if money was sent.',
        'ನಿಮ್ಮ ಬ್ಯಾಂಕ್‌ನ ಅಧಿಕೃತ ಆ್ಯಪ್ ಅಥವಾ ಸಹಾಯವಾಣಿ ಮೂಲಕ ಪರಿಶೀಲಿಸಿ; ಹಣ ಕಡಿತವಾಗಿದ್ದರೆ ತಕ್ಷಣ 1930 ಗೆ ಕರೆ ಮಾಡಿ ಅಥವಾ cybercrime.gov.in ನಲ್ಲಿ ವರದಿ ಮಾಡಿ.',
        'अपने बैंक के आधिकारिक ऐप या हेल्पलाइन से जांच करें; पैसे कटने पर तुरंत 1930 पर कॉल करें या cybercrime.gov.in पर रिपोर्ट करें।'
      )
    );
  } else if (classification === 'Suspicious') {
    recommendedActions.push(
      L(
        'Treat this request cautiously and verify via an independent official channel before sending money or personal details.',
        'ಈ ವಿನಂತಿಯನ್ನು ಎಚ್ಚರಿಕೆಯಿಂದ ಪರಿಗಣಿಸಿ; ಹಣ ಅಥವಾ ವೈಯಕ್ತಿಕ ವಿವರ ಕಳುಹಿಸುವ ಮೊದಲು ಅಧಿಕೃತ ಮೂಲದಿಂದ ದೃಢೀಕರಿಸಿ.',
        'इस अनुरोध को सावधानी से देखें और पैसे या व्यक्तिगत जानकारी भेजने से पहले स्वतंत्र आधिकारिक चैनल से सत्यापित करें।'
      )
    );
    recommendedActions.push(
      L(
        'Inspect any destination URL carefully for lookalike domains or insecure HTTP connections.',
        'ನಕಲಿ ಡೊಮೇನ್ ಅಥವಾ ಅಸುರಕ್ಷಿತ HTTP ಸಂಪರ್ಕಗಳಿಗಾಗಿ ಯಾವುದೇ URL ಅನ್ನು ಎಚ್ಚರಿಕೆಯಿಂದ ಪರಿಶೀಲಿಸಿ.',
        'नकली डोमेन या असुरक्षित HTTP कनेक्शन के लिए किसी भी URL की ध्यान से जांच करें।'
      )
    );
  } else {
    recommendedActions.push(
      isLegitBankAlert
        ? L(
            'Matches a standard informational bank alert without deceptive links or credential demands. Still confirm unexpected debits inside your official banking app.',
            'ವಂಚಕ ಲಿಂಕ್‌ಗಳಿಲ್ಲದ ಸಾಮಾನ್ಯ ಬ್ಯಾಂಕ್ ಎಚ್ಚರಿಕೆಗೆ ಹೊಂದಿಕೆಯಾಗುತ್ತದೆ. ಆದರೂ ಅನಿರೀಕ್ಷಿತ ಕಡಿತಗಳನ್ನು ಅಧಿಕೃತ ಬ್ಯಾಂಕ್ ಆ್ಯಪ್‌ನಲ್ಲಿ ಖಚಿತಪಡಿಸಿಕೊಳ್ಳಿ.',
            'यह बिना किसी भ्रामक लिंक के एक सामान्य बैंक अलर्ट जैसा दिखता है। फिर भी अपने आधिकारिक बैंकिंग ऐप में अनपेक्षित कटौती की पुष्टि करें।'
          )
        : L(
            'No common fraud patterns or phishing URLs matched deterministic rules. Stay cautious with unsolicited requests.',
            'ಸಾಮಾನ್ಯ ವಂಚನೆ ಮಾದರಿಗಳು ಅಥವಾ ಫಿಶಿಂಗ್ URL ಗಳು ಪತ್ತೆಯಾಗಿಲ್ಲ. ಆದರೂ ಅಪರಿಚಿತ ವಿನಂತಿಗಳ ಬಗ್ಗೆ ಎಚ್ಚರದಿಂದಿರಿ.',
            'सामान्य धोखाधड़ी पैटर्न या फ़िशिंग URL नहीं मिले। अनजान अनुरोधों से फिर भी सावधान रहें।'
          )
    );
  }

  const modeLabel = options.extractedViaOcr
    ? L(
        'Local OCR + Rule-Based Engine',
        'ಸ್ಥಳೀಯ OCR + ನಿಯಮ-ಆಧಾರಿತ ಎಂಜಿನ್',
        'स्थानीय OCR + नियम-आधारित इंजन'
      )
    : L('FinShield Rule-Based Engine', 'FinShield ನಿಯಮ-ಆಧಾರಿತ ಎಂಜಿನ್', 'FinShield नियम-आधारित इंजन');

  const summary =
    classification === 'Safe'
      ? L(
          `${modeLabel} found no deceptive scam patterns in the submitted ${
            options.channel ? `${options.channel} content` : 'content'
          } (score ${normalizedScore}/100).`,
          `${modeLabel} ಸಲ್ಲಿಸಿದ ವಿಷಯದಲ್ಲಿ ಯಾವುದೇ ವಂಚನೆ ಮಾದರಿಗಳನ್ನು ಕಂಡುಹಿಡಿಯಲಿಲ್ಲ (ಅಂಕ ${normalizedScore}/100).`,
          `${modeLabel} को प्रस्तुत सामग्री में कोई भ्रामक घोटाला पैटर्न नहीं मिला (स्कोर ${normalizedScore}/100)।`
        )
      : L(
          `${modeLabel} flagged ${deduped.length} threat indicator(s) across ${distinctCategories} category(ies), consistent with ${scamTypeDetected}.`,
          `${modeLabel} ${distinctCategories} ವರ್ಗ(ಗಳಲ್ಲಿ) ${deduped.length} ಬೆದರಿಕೆ ಸೂಚಕ(ಗಳನ್ನು) ಗುರುತಿಸಿದೆ — ${scamTypeDetected}.`,
          `${modeLabel} ने ${distinctCategories} श्रेणी(यों) में ${deduped.length} खतरा संकेतक चिह्नित किए — ${scamTypeDetected}।`
        );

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
