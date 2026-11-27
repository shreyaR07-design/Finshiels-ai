import { UpiSafetyCheck, UpiScenario, RiskLevel } from '../types';

export const UPI_DEMO_SCENARIOS: UpiScenario[] = [
  {
    id: 'upi-scen-1',
    title: 'OLX / Marketplace "Scan QR to Receive Money" Scam',
    category: 'Marketplace Buyer Scam',
    promptText:
      'A buyer on OLX agrees to buy my used bicycle for ₹8,000 without bargaining. He sends a QR code on WhatsApp and says: "I work for the Army/Govt. Just open Google Pay, scan this QR code, and enter your UPI PIN to claim the ₹8,000 deposit immediately into your account."',
    attackerTechnique: 'Reversal Fraud & QR Trap',
    warningSigns: [
      'Claims entering UPI PIN is required to receive funds (impossible on UPI architecture).',
      'Sends a QR code for "credit" when QR codes strictly initiate debit transfers.',
      'Unusual lack of negotiation and fabricated authority persona (e.g. Army officer).',
    ],
    explanation:
      'Scanning a QR code and entering your UPI PIN authorizes a withdrawal FROM your bank account to the fraudster. Receiving money on UPI requires zero user action on your phone.',
    safeAction: 'Do NOT scan the QR code and never enter your UPI PIN. Block the buyer immediately.',
  },
  {
    id: 'upi-scen-2',
    title: 'Surprise "Refund" Collect Request on PhonePe / GPay',
    category: 'Fake Refund Collect Request',
    promptText:
      'I got a notification on PhonePe: "Collect Request from merchant_refund_desk@ybl for ₹4,999 with note: Your Amazon excess delivery refund approved. Click Pay & enter PIN to credit back to your account."',
    attackerTechnique: 'Deceptive Collect Notification',
    warningSigns: [
      'Attacker uses the "Collect" (Pull) feature of UPI, disguised with misleading note text.',
      'Button says "Pay", which will deduct ₹4,999 immediately.',
      'Real merchant refunds are automatically credited via the original payment gateway without collect requests.',
    ],
    explanation:
      'A Collect Request requests money from YOU. The note "Refund" is just an unverified text message typed by the sender.',
    safeAction: 'Decline the collect request immediately and mark the VPA as spam in your UPI app.',
  },
  {
    id: 'upi-scen-3',
    title: 'Electricity / Utility Bill Disconnection Emergency',
    category: 'Utility Phishing',
    promptText:
      'SMS received: "Dear Consumer, your power supply will be disconnected tonight at 9:30 PM due to pending bill #9921. Call our billing officer immediately on 98112-XXXX or transfer ₹10 via UPI to prevent blackout."',
    attackerTechnique: 'Panic Coercion & Social Engineering',
    warningSigns: [
      'Threat of immediate evening utility disconnection.',
      'Personal mobile number provided instead of official discom board contact.',
      'Asking for a nominal ₹10 token payment to initiate account hijacking or screen-sharing.',
    ],
    explanation:
      'State electricity boards send formal billing notices with consumer CA numbers weeks in advance, never via urgent personal SMS asking for direct UPI.',
    safeAction: 'Verify pending bills only via your official state electricity board app or portal. Never call numbers from SMS.',
  },
  {
    id: 'upi-scen-4',
    title: '"Wrongly Transferred Money" Guilt Trap',
    category: 'Reverse Transfer Social Engineering',
    promptText:
      'A stranger calls in tears saying: "Sir, I accidentally sent ₹25,000 to your UPI number instead of my brother\'s hospital bill! Please send it back to this other UPI ID right now, my brother is in ICU."',
    attackerTechnique: 'Emotional Blackmail & Mule Laundering',
    warningSigns: [
      'Fabricated medical emergency to disable logical scrutiny.',
      'Asking you to send money to a DIFFERENT UPI ID than where money originated.',
      'Frequently done with forged SMS or stolen credit cards that may later be chargebacked.',
    ],
    explanation:
      'If someone genuinely sent money in error, legitimate procedure is for both parties to notify the respective banks for a formal inter-bank reversal. Sending money directly makes you an accomplice or victim of chargeback fraud.',
    safeAction: 'Check your real bank balance via your bank app (do not trust incoming SMS). Tell the caller you have informed your bank to process the reversal legally.',
  },
];

export const BEFORE_YOU_PAY_CHECKLIST = [
  {
    id: 'chk-1',
    rule: 'Are you trying to RECEIVE money?',
    explanation: 'If YES: Stop immediately. Receiving money on UPI NEVER requires your UPI PIN, QR code scan, or OTP.',
    isCritical: true,
  },
  {
    id: 'chk-2',
    rule: 'Did someone ask you to install an app first?',
    explanation: 'If anyone asks you to install AnyDesk, TeamViewer, RustDesk, or a custom .apk file, they are attempting full device takeover.',
    isCritical: true,
  },
  {
    id: 'chk-3',
    rule: 'Did you verify the recipient name on the UPI screen?',
    explanation: 'Before typing your PIN, examine the verified banking name shown by NPCI. Does it match the company or individual you intend to pay?',
    isCritical: false,
  },
  {
    id: 'chk-4',
    rule: 'Is there artificial time pressure or threat?',
    explanation: '"Pay within 5 minutes or police will come / electricity cut / account frozen" is a classic social engineering manipulation.',
    isCritical: true,
  },
  {
    id: 'chk-5',
    rule: 'Is this an unverified seller or social media store?',
    explanation: 'Instagram stores asking for advance UPI payment with zero cash-on-delivery or verified buyer protection often disappear post-payment.',
    isCritical: false,
  },
];

export function analyzeUpiScenario(text: string): UpiSafetyCheck {
  const lower = text.toLowerCase();
  const signals: { title: string; detail: string; criticality: RiskLevel }[] = [];
  const violations: string[] = [];
  let score = 5;

  // 1. PIN to receive money (Cardinal Violation)
  if (/(enter|type|input|share|put).*(pin|upi\s*pin).*(receive|credit|accept|claim|refund|win|cashback|prize|deposit|reward)/i.test(text) ||
      /(receive|credit|get|claim).*(pin|upi\s*pin)/i.test(text)) {
    score += 50;
    signals.push({
      title: 'Cardinal UPI Rule Broken: PIN Requested to Receive',
      detail: 'The interaction claims you must enter a UPI PIN to receive money. In the UPI architecture, typing a PIN ONLY authorizes a debit transfer.',
      criticality: 'Critical',
    });
    violations.push('Attempting to use UPI PIN for inbound credit (Architecture Violation).');
  }

  // 2. QR Code to receive money
  if (/(scan|open|camera).*(qr|qr\s*code).*(receive|credit|payment|refund)/i.test(text) ||
      /(send|sent).*(qr\s*code).*(money|cash|advance)/i.test(text)) {
    score += 35;
    signals.push({
      title: 'QR Code Reversal Trap',
      detail: 'Scanning a QR code always places YOU in the payer seat. Fraudsters use this on OLX/Marketplaces to drain funds.',
      criticality: 'High',
    });
    violations.push('Using QR scanner for receiving payment.');
  }

  // 3. Collect Request Disguised as Refund
  if (/collect\s*request/i.test(lower) || /declined\s*or\s*pay/i.test(lower) || /refund.*pay/i.test(lower)) {
    score += 30;
    signals.push({
      title: 'Deceptive Collect / Pull Request',
      detail: 'Attackers initiate a "Collect Request" and attach misleading memo notes such as "Refund Approved".',
      criticality: 'High',
    });
  }

  // 4. Remote Desktop / Screen Share
  if (/anydesk|teamviewer|rustdesk|quicksupport|screen\s*share/i.test(lower)) {
    score += 45;
    signals.push({
      title: 'Device Takeover Request (Remote Tool)',
      detail: 'The counterparty is instructing you to install screen-sharing software, allowing them to intercept OTPs and bank credentials.',
      criticality: 'Critical',
    });
    violations.push('Installation of remote management tools requested.');
  }

  // 5. Urgency / Utility Disconnection / Legal Threats
  if (/disconnect|electricity|bill\s*due|police|arrest|legal\s*notice|immediately/i.test(lower)) {
    score += 20;
    signals.push({
      title: 'Coercive Urgency & Threat Vector',
      detail: 'Creating psychological urgency to prevent victims from consulting family or verifying with the institution.',
      criticality: 'Medium',
    });
  }

  const finalScore = Math.min(Math.max(score, 5), 99);

  let riskCategory: RiskLevel = 'Low';
  if (finalScore >= 75 || signals.some((s) => s.criticality === 'Critical')) {
    riskCategory = 'Critical';
  } else if (finalScore >= 45) {
    riskCategory = 'High';
  } else if (finalScore >= 25) {
    riskCategory = 'Medium';
  }

  const isCollectRequestScam = signals.some((s) => s.title.includes('Collect') || s.title.includes('PIN Requested'));

  const verificationSteps = [
    'Remember: Receiving money requires zero authorization on your mobile screen.',
    'Never open your UPI app via a link sent over WhatsApp, SMS, or email.',
    'If in doubt, call the official customer service number from the back of your debit card or the authentic bank website.',
    'If funds were fraudulently debited, immediately dial 1930 (National Cyber Crime Helpline) or submit a complaint on cybercrime.gov.in within the first two hours.',
  ];

  return {
    riskCategory,
    riskScore: finalScore,
    isCollectRequestScam,
    signalsFound: signals,
    verificationSteps,
    ruleViolations: violations,
    guidance:
      riskCategory === 'Critical' || riskCategory === 'High'
        ? 'HIGH FRAUD PROBABILITY: This scenario displays classic payment redirection indicators. Do NOT proceed with the transaction, do NOT enter your PIN, and reject any pending collect requests.'
        : 'Ensure you verify the verified merchant name on the NPCI screen before typing your PIN.',
  };
}
