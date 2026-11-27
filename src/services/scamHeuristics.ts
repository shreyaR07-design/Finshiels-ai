import { ScamAnalysisResult, ScamIndicator, RiskLevel } from '../types';

interface RulePattern {
  category: string;
  regex: RegExp;
  weight: number;
  explanation: string;
  severity: RiskLevel;
}

const FRAUD_PATTERNS: RulePattern[] = [
  {
    category: 'Credential Harvesting',
    regex: /(enter|share|send|provide|verify)\s+(your\s+)?(upi\s*pin|pin|otp|one\s*time\s*password|cvv|password|mpin)/i,
    weight: 35,
    explanation: 'Legitimate financial platforms NEVER ask you to reveal or enter your UPI PIN/OTP to receive payments or verify identity.',
    severity: 'Critical',
  },
  {
    category: 'Urgency & Coercion',
    regex: /(immediately|within\s*\d+\s*(mins?|hours?)|account\s+will\s+be\s+(blocked|suspended|deactivated|closed)|last\s+chance|urgent\s+action|fine\s+of)/i,
    weight: 20,
    explanation: 'Attackers manufacture artificial urgency to panic victims into acting before verifying.',
    severity: 'High',
  },
  {
    category: 'Impersonation',
    regex: /(sbi|hdfc|icici|paytm|phonepe|gpay|rbi|income\s*tax|police|cbi|customs|fedex|dhl|support\s*team|customer\s*care)/i,
    weight: 15,
    explanation: 'Scammers frequently mimic trusted banking institutions, government bodies, or courier services.',
    severity: 'Medium',
  },
  {
    category: 'Unrealistic Rewards',
    regex: /(lottery|won\s+(₹|\$|\d+)|cashback\s+of\s+(₹|\$|\d+)|guaranteed\s+return|double\s+your\s+money|crypto\s+investment|100%\s+profit)/i,
    weight: 25,
    explanation: 'Unsolicited high-value claims or guaranteed investment returns are classic hallmarks of advance-fee or Ponzi schemes.',
    severity: 'High',
  },
  {
    category: 'Suspicious URL',
    regex: /(https?:\/\/[^\s]+(\.xyz|\.top|\.click|\.site|\.online|\.buzz|\.tk|bit\.ly|tinyurl|\.apk))/i,
    weight: 25,
    explanation: 'Contains non-standard low-reputation top-level domains, URL shorteners, or direct APK downloads that bypass app store security.',
    severity: 'High',
  },
  {
    category: 'Remote Access Tool',
    regex: /(anydesk|teamviewer|rustdesk|quicksupport|screen\s*share|download\s+app\s+link)/i,
    weight: 30,
    explanation: 'Requesting installation of screen-sharing or remote desktop apps enables attackers to take over your banking sessions.',
    severity: 'Critical',
  },
  {
    category: 'KYC / Electricity Disconnection',
    regex: /(kyc\s+(update|pending|expired)|electricity\s+(will\s+be\s+disconnected|bill\s+due)|pan\s+card\s+link)/i,
    weight: 25,
    explanation: 'Common utility and KYC phishing vector designed to intimidate victims into clicking a phishing link.',
    severity: 'High',
  },
];

export function analyzeMessageHeuristically(text: string): ScamAnalysisResult {
  const detectedIndicators: ScamIndicator[] = [];
  let totalScore = 0;

  for (const pattern of FRAUD_PATTERNS) {
    const match = text.match(pattern.regex);
    if (match) {
      detectedIndicators.push({
        category: pattern.category,
        flaggedText: match[0],
        explanation: pattern.explanation,
        severity: pattern.severity,
      });
      totalScore += pattern.weight;
    }
  }

  // Cap score at 99 unless 0
  const normalizedScore = Math.min(Math.max(totalScore, 0), 98);

  let riskCategory: RiskLevel = 'Low';
  if (normalizedScore >= 75 || detectedIndicators.some((i) => i.severity === 'Critical')) {
    riskCategory = 'Critical';
  } else if (normalizedScore >= 50) {
    riskCategory = 'High';
  } else if (normalizedScore >= 25) {
    riskCategory = 'Medium';
  }

  // Recommended actions
  const recommendedActions: string[] = [];
  if (riskCategory === 'Critical' || riskCategory === 'High') {
    recommendedActions.push('Do NOT click any links, download attachments, or call the phone number provided.');
    recommendedActions.push('Never input your UPI PIN or share OTP codes—entering a PIN ALWAYS deducts funds from your bank.');
    recommendedActions.push('If you already shared credentials or transferred funds, call the Cybercrime Helpline (1930) and freeze your account immediately.');
  } else if (riskCategory === 'Medium') {
    recommendedActions.push('Verify this claim independently by visiting the official banking website or mobile app directly.');
    recommendedActions.push('Do not use contact numbers sent inside this message.');
  } else {
    recommendedActions.push('No obvious high-risk financial coercion patterns detected. Stay vigilant and verify unexpected requests.');
  }

  let scamTypeDetected = 'None detected';
  if (/kyc/i.test(text)) scamTypeDetected = 'Bank KYC Phishing Scam';
  else if (/electricity/i.test(text)) scamTypeDetected = 'Utility Bill Disconnection Phishing';
  else if (/lottery|won|cashback/i.test(text)) scamTypeDetected = 'Fake Lottery / Cashback Advance-Fee';
  else if (/upi|pin/i.test(text)) scamTypeDetected = 'UPI Collect / Reverse PIN Fraud';
  else if (/crypto|investment|guaranteed/i.test(text)) scamTypeDetected = 'High-Yield Investment Ponzi';
  else if (/fedex|customs|parcel/i.test(text)) scamTypeDetected = 'Digital Arrest / Parcel Courier Extortion';

  const classification =
    riskCategory === 'Low' ? 'Safe' : riskCategory === 'Medium' ? 'Suspicious' : 'High Risk';

  return {
    classification,
    riskCategory,
    riskScore: normalizedScore,
    summary:
      detectedIndicators.length > 0
        ? `Found ${detectedIndicators.length} prominent risk factor(s). High likelihood of social-engineering fraud.`
        : 'Message appears low risk based on heuristic analysis. Always inspect unverified sources.',
    detectedIndicators,
    suspiciousKeywords: detectedIndicators.map((i) => i.flaggedText),
    recommendedActions,
    safeToEngage: riskCategory === 'Low',
    scamTypeDetected,
    aiPowered: false,
    timestamp: new Date().toISOString(),
    sourceText: text,
  };
}
