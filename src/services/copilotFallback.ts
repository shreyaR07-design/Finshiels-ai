import { analyzeMessageHeuristically } from './scamHeuristics';
import { scanUrlSafety } from './urlEngine';
import {
  evaluateDeterministicUpiRisk,
  classifyRiskScore,
  STRICT_UPI_VPA_REGEX,
} from './securePayRiskLogic';

export interface CopilotInputMessage {
  role: 'user' | 'assistant' | 'model';
  content: string;
}

type SafetyTopic =
  | 'upi_fraud'
  | 'phishing'
  | 'scam_messages'
  | 'fake_websites'
  | 'transaction_safety'
  | 'otp_fraud'
  | 'account_security'
  | 'emergency_reporting'
  | 'finshield_help';

interface TopicRule {
  topic: SafetyTopic;
  patterns: { regex: RegExp; weight: number }[];
}

const TOPIC_RULES: TopicRule[] = [
  {
    topic: 'otp_fraud',
    patterns: [
      { regex: /\b(otp|one[\s-]?time[\s-]?password|verification\s*code|6[\s-]?digit\s*code|4[\s-]?digit\s*code|passcode)\b/i, weight: 4 },
      { regex: /\b(shared|gave|told|entered|sent)\b.*\b(otp|code|cvv|pin)\b/i, weight: 5 },
      { regex: /\b(call\s*forwarding|\*401#|\*21#|sim\s*swap|no\s*network\s*suddenly|esim\s*fraud)\b/i, weight: 5 },
      { regex: /\b(cvv|card\s*pin|atm\s*pin|asked\s*for\s*code)\b/i, weight: 4 },
    ],
  },
  {
    topic: 'upi_fraud',
    patterns: [
      { regex: /\b(upi|vpa|gpay|google\s*pay|phonepe|paytm|bhim|npci|utr)\b/i, weight: 4 },
      { regex: /\b(qr\s*code|scan.*qr|receive\s*(money|payment|cash|refund)|olx|quikr|marketplace)\b/i, weight: 4 },
      { regex: /\b(collect\s*request|reverse\s*pin|upi\s*pin|enter\s*pin\s*to\s*receive|wrong\s*upi|wrong\s*transfer)\b/i, weight: 5 },
      { regex: /\b(fake\s*payment\s*screenshot|merchant\s*handle|@ybl|@okaxis|@okicici|@paytm)\b/i, weight: 4 },
    ],
  },
  {
    topic: 'fake_websites',
    patterns: [
      { regex: /\b(fake\s*(web)?site|spoofed\s*(web)?site|lookalike|typosquat|clone\s*site|fraud\s*site|scam\s*site)\b/i, weight: 5 },
      { regex: /\b(website|web\s*page|site|portal|online\s*store|shopping\s*site|checkout\s*page|login\s*page|domain|ssl|https|http)\b/i, weight: 3 },
      { regex: /\b(site|website|domain|store|shop|page|portal)\b.*\b(real|legit|legitimate|safe|fake|scam|genuine|trust)\b/i, weight: 5 },
      { regex: /\b(real|legit|legitimate|fake|scam|genuine)\b.*\b(site|website|domain|store|shop|page|portal)\b/i, weight: 5 },
    ],
  },
  {
    topic: 'phishing',
    patterns: [
      { regex: /\b(phishing|smishing|vishing|clicked\s*(a\s*)?(bad|weird|strange|suspicious|phishing)?\s*link|opened\s*(the\s*)?link)\b/i, weight: 5 },
      { regex: /\b(malicious\s*link|shortened\s*url|bit\.ly|tinyurl|t\.co|apk|malware|trojan|spyware)\b/i, weight: 4 },
      { regex: /\b(anydesk|teamviewer|rustdesk|quicksupport|screen\s*shar(e|ing)|remote\s*access)\b/i, weight: 5 },
      { regex: /\b(link\s+in\s+(sms|text|email|whatsapp)|weird\s*url|suspicious\s*link|unknown\s*link)\b/i, weight: 4 },
    ],
  },
  {
    topic: 'scam_messages',
    patterns: [
      { regex: /\b(scam\s*message|suspicious\s*(sms|text|message|email|whatsapp|telegram)|weird\s*(text|sms|message))\b/i, weight: 5 },
      { regex: /\b(sms|text\s*message|whatsapp|telegram|email)\b.*\b(scam|fake|fraud|suspicious|legit|real)\b/i, weight: 4 },
      { regex: /\b(digital\s*arrest|fake\s*(police|cbi|ncb|customs|rbi|court)|fedex|dhl|parcel\s*seized|arrest\s*warrant)\b/i, weight: 5 },
      { regex: /\b(kyc\s*(update|expired|suspend|block)|account\s*(will\s*be\s*)?(blocked|frozen|suspended)|electricity\s*(bill|disconnect))\b/i, weight: 4 },
      { regex: /\b(fake\s*job|part[\s-]?time\s*job|telegram\s*task|prepaid\s*task|lottery|prize|cashback|ponzi|guaranteed\s*return|crypto\s*double)\b/i, weight: 4 },
    ],
  },
  {
    topic: 'transaction_safety',
    patterns: [
      { regex: /\b(transaction\s*safety|safe\s*transaction|unknown\s*(debit|charge|transaction)|unauthorized\s*(debit|charge|transaction|transfer))\b/i, weight: 5 },
      { regex: /\b(card\s*(skimming|cloning|fraud)|credit\s*card|debit\s*card|international\s*transaction|merchant\s*charge|chargeback|dispute)\b/i, weight: 4 },
      { regex: /\b(how\s*(to\s*)?(pay|transact|transfer|send\s*money)\s*safely|check\s*before\s*paying|payment\s*safety|escrow)\b/i, weight: 4 },
      { regex: /\b(csv|anomaly|z-score|velocity|structuring|bank\s*statement)\b/i, weight: 3 },
    ],
  },
  {
    topic: 'account_security',
    patterns: [
      { regex: /\b(account\s*security|secure\s*(my\s*)?(bank|account|phone|device|email)|protect\s*(my\s*)?(bank|account|money))\b/i, weight: 5 },
      { regex: /\b(hacked|compromised|unauthorized\s*login|someone\s*logged\s*in|netbanking\s*password|bank\s*call|customer\s*care\s*number)\b/i, weight: 4 },
      { regex: /\b(2fa|two[\s-]?factor|mfa|password\s*hygiene|strong\s*password|biometric|device\s*lock)\b/i, weight: 4 },
      { regex: /\b(cyber\s*hygiene|financial\s*cybersecurity|online\s*banking\s*safety)\b/i, weight: 4 },
    ],
  },
  {
    topic: 'emergency_reporting',
    patterns: [
      { regex: /\b(1930|cybercrime\.gov\.in|report\s*(fraud|scam|cybercrime)|police\s*complaint|fir|nodal\s*officer)\b/i, weight: 5 },
      { regex: /\b(already\s*(sent|paid|transferred)|lost\s*money|money\s*(got\s*)?(stolen|debited|gone)|scammed|cheated|defrauded)\b/i, weight: 5 },
      { regex: /\b(get\s*(my\s*)?money\s*back|recover\s*(funds|money)|freeze\s*(my\s*)?(account|card)|block\s*card)\b/i, weight: 5 },
    ],
  },
  {
    topic: 'finshield_help',
    patterns: [
      { regex: /\b(finshield|how\s*(do\s*i|to)\s*use|what\s*modules|help\s*center|submit\s*complaint|incident\s*center|simulator|ocr\s*module)\b/i, weight: 5 },
    ],
  },
];

function scoreTopics(text: string): { topic: SafetyTopic; score: number }[] {
  const scores: { topic: SafetyTopic; score: number }[] = [];
  for (const rule of TOPIC_RULES) {
    let total = 0;
    for (const p of rule.patterns) {
      if (p.regex.test(text)) {
        total += p.weight;
      }
    }
    if (total > 0) {
      scores.push({ topic: rule.topic, score: total });
    }
  }
  scores.sort((a, b) => b.score - a.score);
  return scores;
}

function detectFollowUpIntent(text: string): {
  isFollowUp: boolean;
  wantsEmergencySteps: boolean;
  wantsVerificationSteps: boolean;
  wantsMoreDetail: boolean;
  wantsPrevention: boolean;
} {
  const lower = text.toLowerCase().trim();
  const isShort = lower.split(/\s+/).length <= 12;
  const hasPronounOrRef =
    /\b(it|that|this|they|them|the\s+link|the\s+message|the\s+site|the\s+number|those\s+steps|step\s*\d+)\b/i.test(lower);
  const wantsEmergencySteps =
    /\b(already\s*(paid|sent|clicked|shared|installed)|what\s*if\s*i\s*(did|already|sent|paid|clicked|shared)|too\s*late|money\s*(gone|deducted|lost))\b/i.test(lower);
  const wantsVerificationSteps =
    /\b(how\s*(do\s*i|can\s*i|to)\s*(check|verify|tell|know|spot)|is\s*(it|that|this)\s*(real|safe|legit|fake))\b/i.test(lower);
  const wantsMoreDetail =
    /\b(more\s*detail|explain\s*(more|further|that)|elaborate|what\s*next|next\s*step|and\s*then|why\??$)\b/i.test(lower);
  const wantsPrevention =
    /\b(how\s*(to|can\s*i)\s*(prevent|avoid|stop|stay\s*safe)|protect\s*myself)\b/i.test(lower);

  const isFollowUp =
    wantsEmergencySteps ||
    wantsMoreDetail ||
    (isShort && (hasPronounOrRef || wantsVerificationSteps || wantsPrevention));

  return {
    isFollowUp,
    wantsEmergencySteps,
    wantsVerificationSteps,
    wantsMoreDetail,
    wantsPrevention,
  };
}

function isUnclearOrGreeting(text: string): { isGreeting: boolean; isTooVague: boolean } {
  const cleaned = text.trim().toLowerCase();
  const words = cleaned.split(/\s+/).filter(Boolean);

  const isGreeting =
    /^(hi|hello|hey|good\s*(morning|afternoon|evening)|namaste|yo|hii+)[\s!.?]*$/i.test(cleaned);

  const hasSpecificDomainCue = scoreTopics(cleaned).length > 0;
  const hasUrlOrUpi =
    /https?:\/\/[^\s]+/i.test(cleaned) ||
    /\b[a-zA-Z0-9._-]{2,}@[a-zA-Z0-9.-]{2,}\b/.test(cleaned);

  const vaguePhrases =
    /^(help|help\s*me|scam\??|fraud\??|check\s*this|is\s*this\s*safe\??|what\s*should\s*i\s*do\??|what\s*do\s*i\s*do\??|i\s*need\s*help|question|unsafe|suspicious|danger|confused)[\s!.?]*$/i.test(
      cleaned
    );

  const isTooVague =
    !isGreeting &&
    !hasUrlOrUpi &&
    (vaguePhrases || (words.length <= 4 && !hasSpecificDomainCue));

  return { isGreeting, isTooVague };
}

function containsSensitiveSecretAttempt(text: string): boolean {
  return /\b(my\s*(otp|upi\s*pin|pin|cvv|password)\s*(is|:|=)\s*[a-zA-Z0-9*#]{3,}|here\s*is\s*my\s*(otp|pin|cvv|password)|should\s*i\s*tell\s*you\s*my\s*(otp|pin|password))\b/i.test(
    text
  );
}

function renderTopicGuidance(
  topic: SafetyTopic,
  context: {
    wantsEmergencySteps: boolean;
    wantsVerificationSteps: boolean;
    wantsMoreDetail: boolean;
  }
): string {
  switch (topic) {
    case 'upi_fraud':
      if (context.wantsEmergencySteps) {
        return (
          `**If You Already Sent Money or Approved a Fraudulent UPI Request:**\n` +
          `1. **Freeze & Report Immediately:** Call **1930** (National Cybercrime Helpline in India) or submit at **https://cybercrime.gov.in** within the golden hour (first 1–2 hours) with the 12-digit **UTR number**.\n` +
          `2. **Raise a Bank / PSP Dispute:** Open your UPI app (GPay/PhonePe/Paytm/BHIM) or official bank app, flag the transaction as unauthorized/fraud, and ask your bank's nodal desk to block the beneficiary account.\n` +
          `3. **Secure Your Device:** If you clicked a link or installed any app alongside the UPI request, switch on Airplane Mode temporarily, uninstall unknown apps/AnyDesk, and reset your UPI PIN inside the official app.`
        );
      }
      return (
        `**UPI, QR Code & Collect Request Safety Guidance:**\n` +
        `- **Receiving Money NEVER Requires a PIN or QR Scan:** Scanning a QR code, approving a "Collect / Pay" request, or entering your UPI PIN **only sends money out**—it can never credit money into your bank.\n` +
        `- **Verify the Payee Name Inside Your App:** Before entering your UPI PIN, always check the **bank-registered legal name** shown by your UPI app (not the transaction note or sender's claimed name).\n` +
        `- **Watch for Marketplace / Fake Refund Traps:** Fraudsters on OLX, Quikr, or WhatsApp send QR codes or collect requests labeled "Refund Approved" or "Army Buyer Advance". Decline them immediately.\n` +
        `- **Test First in FinShield:** Paste the UPI ID or QR link into FinShield's **4. UPI Payment Safety** module to inspect fraud patterns before paying.`
      );

    case 'otp_fraud':
      if (context.wantsEmergencySteps) {
        return (
          `**Urgent Steps If an OTP, CVV, or Verification Code Was Shared:**\n` +
          `1. **Lock Cards & Channels Now:** Open your official bank app immediately (or call the bank helpline on the back of your card) to freeze debit/credit cards, disable online/international transactions, and temporarily block NetBanking/UPI.\n` +
          `2. **Check Call Forwarding & SIM Status:** Dial \`##002#\` on your phone to cancel any hidden call forwarding (such as \`*401#\` scams), and contact your telecom provider if your mobile signal suddenly drops (SIM swap sign).\n` +
          `3. **Report Within Minutes:** If any amount was debited, dial **1930** and file at **https://cybercrime.gov.in** with transaction IDs and call screenshots.\n` +
          `4. **Change Passwords:** Reset your bank, email, and primary app passwords from a clean, trusted device.`
        );
      }
      return (
        `**OTP & Verification Code Protection Rules:**\n` +
        `- **Never Share Any OTP:** Banks, RBI, couriers, merchants, and FinShield will **never** ask for your OTP, CVV, ATM PIN, or UPI PIN over a call, SMS, WhatsApp, or screen share.\n` +
        `- **Read the Full SMS Purpose:** Attackers often say an OTP is to "cancel an order" or "verify KYC", when the SMS actually authorizes a NetBanking login, eSIM swap, or card debit.\n` +
        `- **Reject Unsolicited OTPs & Call-Forwarding Codes:** If you receive OTPs you did not trigger, someone may be testing your password—change your password immediately and never dial USSD codes like \`*401#\` or \`*21#\` given by strangers.`
      );

    case 'fake_websites':
      return (
        `**How to Spot & Avoid Fake or Spoofed Websites:**\n` +
        `1. **Inspect the Exact Domain Name:** Look closely at the part right before \`.com\` / \`.in\` / \`.org\`. Fraudsters use lookalikes like \`hdfc-kyc-update.xyz\`, \`amaz0n-deals.shop\`, or subdomains like \`sbi.verify-login.top\`.\n` +
        `2. **Do Not Trust HTTPS Padlocks Alone:** Phishing sites frequently use free HTTPS certificates—HTTPS only encrypts traffic, it does **not** prove the website belongs to a real company.\n` +
        `3. **Check Payment & Contact Signals:** Be suspicious of steep 80–90% discounts, countdown timers, missing physical address/GST/customer-care details, or checkouts forcing direct P2P UPI transfers instead of a verified merchant gateway.\n` +
        `4. **Verify Safely:** Use FinShield's **3. URL Safety Scanner** before opening links, or type the official brand website manually in your browser.`
      );

    case 'phishing':
      if (context.wantsEmergencySteps) {
        return (
          `**Immediate Steps If You Clicked a Phishing Link or Installed an Unknown App:**\n` +
          `1. **Did You Enter Anything?** If you only opened the page and closed it without submitting passwords, card numbers, OTPs, or downloading a file, your accounts are usually safe—clear browser tabs/cookies.\n` +
          `2. **Check for APKs or Remote Tools:** Check your Downloads and installed apps for \`.apk\` files, **AnyDesk**, **TeamViewer**, **RustDesk**, or **QuickSupport**. Switch to Airplane Mode while uninstalling them.\n` +
          `3. **Rotate Passwords & Freeze Cards:** If you typed any login, card, or OTP details, immediately freeze cards/UPI inside your bank app and reset your banking and email passwords from another clean device.\n` +
          `4. **Report Fraudulent Debits:** Call **1930** or visit **https://cybercrime.gov.in** right away if money moved.`
        );
      }
      return (
        `**Phishing Link, Smishing & Remote-Access Malware Defense:**\n` +
        `- **Never Open Unsolicited Links:** Do not click links in urgent SMS/WhatsApp/email alerts claiming account suspension, KYC expiry, tax refunds, or courier re-delivery.\n` +
        `- **Refuse Screen-Sharing Apps:** Legitimate bank or merchant support **never** asks you to install AnyDesk, TeamViewer, RustDesk, or APK files sent over WhatsApp/Telegram.\n` +
        `- **Scan Before Visiting:** Copy suspicious URLs (without opening them) into FinShield's **3. URL Safety Scanner** or paste the message into **1. AI Scam Detection**.`
      );

    case 'scam_messages':
      return (
        `**Evaluating Suspicious SMS, WhatsApp, Email & Call Traps:**\n` +
        `- **Urgency & Fear Tactics:** Scams pressure you with threats like *"account blocked tonight"*, *"electricity disconnected"*, or **"Digital Arrest"** (fake police/CBI/customs video calls). Real agencies never interrogate or collect bail/verification money over video calls or UPI.\n` +
        `- **Too-Good-To-Be-True Rewards & Jobs:** Watch out for prepaid Telegram/WhatsApp "like & review" task jobs, guaranteed crypto/stock returns, or lottery/cashback claims requiring a processing fee.\n` +
        `- **How to Verify:** Never reply to the sender or call numbers inside the message. Open your official bank/utility app independently, or paste the message into FinShield's **1. AI Scam Detection** or **5. Screenshot & OCR** module.`
      );

    case 'transaction_safety':
      return (
        `**Digital Transaction & Card Safety Checklist:**\n` +
        `1. **Enable Real-Time Alerts & Strict Limits:** Set low daily limits for UPI, online/card-not-present payments, and disable international card usage when not traveling.\n` +
        `2. **Verify Before Confirming:** Always confirm recipient identity, exact amount, and merchant domain before approving any UPI PIN, NetBanking OTP, or 3D-Secure prompt.\n` +
        `3. **Spot Unknown Charges Early:** Review statements weekly. For unauthorized card/bank debits, freeze the card immediately in your official bank app and file a dispute/chargeback + **1930** report.\n` +
        `4. **Audit Bulk Statements:** You can upload transaction CSV exports into FinShield's **2. Transaction Fraud** module to detect velocity bursts and outlier transfers.`
      );

    case 'account_security':
      return (
        `**Account & Financial Cybersecurity Best Practices:**\n` +
        `- **Unique Passwords + MFA:** Never reuse your email or social-media passwords on banking/payment apps. Enable app-based 2FA or biometric locks on both your primary email and financial apps.\n` +
        `- **Protect Your SIM & Device:** Set a SIM PIN with your carrier, keep OS/browser security patches updated, and never install apps from outside official app stores (Google Play / Apple App Store).\n` +
        `- **Official Channels Only:** Bookmark your bank's real website and use only helpline numbers printed on your physical card or inside the official banking app—never trust customer-care numbers from Google search ads or social media comments.`
      );

    case 'emergency_reporting':
      return (
        `**Immediate Emergency Response Plan (Golden Hour Protocol):**\n` +
        `1. **Call 1930 Immediately (India) / Local Cyber Helpline:** Dial **1930** right away or file at **https://cybercrime.gov.in**—reporting within the first 1–2 hours maximizes the chance of freezing stolen funds in downstream mule accounts.\n` +
        `2. **Freeze Compromised Channels:** Use your official bank mobile app or card-back helpline to block debit/credit cards, pause UPI, and disable NetBanking.\n` +
        `3. **Collect & Preserve Evidence:** Save the 12-digit **UTR / transaction reference**, recipient UPI ID/account number, bank SMS alerts, chat/call screenshots, and phishing URLs.\n` +
        `4. **Log & Track Locally:** Record the details in FinShield's **7. Incident Center** (for dossier export) or **10. Help Center** if you need guided assistance.`
      );

    case 'finshield_help':
      return (
        `**FinShield AI Platform Modules (10 Workspaces):**\n` +
        `- **1. AI Scam Detection & 5. Screenshot OCR:** Screen suspicious SMS/WhatsApp/emails, camera captures, or screenshots.\n` +
        `- **2. Transaction Fraud & 3. URL Scanner:** Audit banking CSVs for anomalies and scan suspicious website links.\n` +
        `- **4. UPI Payment Safety:** Verify UPI VPA patterns, scan payment QRs safely, and run Cashfree Sandbox tests.\n` +
        `- **6. AI Safety Copilot & 7. Incident Center:** Ask natural-language safety questions and manage incident dossiers.\n` +
        `- **8. Awareness Simulator, 9. Admin Intelligence & 10. Help Center:** Practice scam drills, review rule metrics, or submit complaints, reviews, and support tickets.`
      );
  }
}

export function generateRuleBasedCopilotReply(
  messages: CopilotInputMessage[],
  incidentContext?: unknown
): { reply: string; modelName: string } {
  const userMessages = messages.filter((m) => m.role === 'user' && m.content.trim().length > 0);
  const lastUserMsg = userMessages[userMessages.length - 1]?.content?.trim() || '';
  const previousUserMsgs = userMessages.slice(0, -1).map((m) => m.content.trim());

  const sections: string[] = [];

  // 0. Credential safety guard (never collect or echo OTPs/PINs/passwords/CVVs)
  if (containsSensitiveSecretAttempt(lastUserMsg)) {
    sections.push(
      `**Security Warning — Do Not Share Credentials Here or Anywhere:**\n` +
        `- Never type, paste, or share your **OTP, UPI PIN, ATM PIN, CVV, or banking password** in chat, over phone calls, or on unverified pages.\n` +
        `- FinShield Copilot never needs your private codes or passwords to help you stay safe.`
    );
  }

  // 1. Live payload screening if the user pasted a URL, UPI ID, or suspicious message snippet
  const urlMatch = lastUserMsg.match(/https?:\/\/[^\s"'<>()]+/i);
  const upiMatch = lastUserMsg.match(/\b[a-zA-Z0-9._-]{2,}@[a-zA-Z0-9.-]{2,}\b/);
  const looksLikeSubmittedMessage =
    lastUserMsg.length >= 60 ||
    /"[^"]{20,}"/.test(lastUserMsg) ||
    /i analyzed this message/i.test(lastUserMsg);

  if (urlMatch) {
    const cleanUrl = urlMatch[0].replace(/[.,;!?]+$/, '');
    const urlRes = scanUrlSafety(cleanUrl);
    if (urlRes.valid && urlRes.result) {
      sections.push(
        `**Rule-Based URL Screening (${urlRes.result.domain}):**\n` +
          `- **Risk Score:** ${urlRes.result.riskScore}/100 (${urlRes.result.riskCategory})\n` +
          `- **Findings:** ${urlRes.result.indicators.map((i) => i.name).join(', ')}\n` +
          `- **Guidance:** ${urlRes.result.recommendedActions[0]}`
      );
    }
  }

  if (upiMatch && STRICT_UPI_VPA_REGEX.test(upiMatch[0]) && !urlMatch?.[0].includes(upiMatch[0])) {
    const upiRes = evaluateDeterministicUpiRisk({
      upiId: upiMatch[0],
      amount: 1000,
      qrSource: 'manual',
    });
    if (upiRes.valid) {
      const { verdict } = classifyRiskScore(upiRes.deterministicScore);
      sections.push(
        `**Rule-Based UPI Check (${upiRes.cleanUpiId}):**\n` +
          `- **Deterministic Score:** ${upiRes.deterministicScore}/100 (${verdict})\n` +
          `- **Database Status:** ${
            upiRes.databaseMatch.matched
              ? `Matched ${upiRes.databaseMatch.reportCount} fraud report(s) (${upiRes.databaseMatch.reportedReason})`
              : '0 local fraud reports (note: zero reports does not verify ownership)'
          }\n` +
          `- **Key Reminder:** FinShield cannot verify bank-registered ownership; confirm the recipient's legal banking name inside your UPI app before entering a PIN.`
      );
    }
  }

  if (looksLikeSubmittedMessage) {
    const scamCheck = analyzeMessageHeuristically(lastUserMsg, { channel: 'Copilot Review' });
    if (scamCheck.riskScore >= 25) {
      sections.push(
        `**Rule-Based Message Screening:**\n` +
          `- **Verdict:** ${scamCheck.classification} (${scamCheck.riskScore}/100) — ${scamCheck.scamTypeDetected}\n` +
          `- **Matched Cues:** ${
            scamCheck.detectedIndicators.length > 0
              ? scamCheck.detectedIndicators
                  .slice(0, 4)
                  .map((i) => `${i.category} ("${i.flaggedText}")`)
                  .join('; ')
              : 'General heuristic caution'
          }\n` +
          `- **Immediate Action:** ${scamCheck.recommendedActions[0]}`
      );
    }
  }

  // 2. Topic scoring + multi-turn conversation context resolution
  const currentScores = scoreTopics(lastUserMsg);
  const followUp = detectFollowUpIntent(lastUserMsg);
  const clarity = isUnclearOrGreeting(lastUserMsg);

  // Determine prior topic from conversation history if current turn is a follow-up
  let priorTopic: SafetyTopic | null = null;
  for (let i = previousUserMsgs.length - 1; i >= 0; i -= 1) {
    const prevScores = scoreTopics(previousUserMsgs[i]);
    if (prevScores.length > 0) {
      priorTopic = prevScores[0].topic;
      break;
    }
  }

  if (clarity.isGreeting && !priorTopic) {
    sections.push(
      `Hello! I can help you evaluate suspicious messages, UPI/QR payment requests, fake websites, OTP fraud, unauthorized transactions, and account security.\n\n` +
        `To give you the most accurate guidance, could you share a bit more detail?\n` +
        `- **What happened?** (e.g., suspicious SMS/WhatsApp, phone call, payment link, QR code, or unknown debit)\n` +
        `- **Have you already clicked a link, shared an OTP, or sent money?**\n` +
        `*(Reminder: Never share your actual OTP, UPI PIN, CVV, or passwords.)*`
    );
  } else if (clarity.isTooVague && !priorTopic && sections.length === 0) {
    sections.push(
      `I want to give you exact, practical steps, so could you clarify a couple of details?\n` +
        `1. **Which channel or issue are you asking about?** (UPI/QR payment, suspicious SMS/WhatsApp/email, website link, OTP/call scam, or an unknown bank/card transaction)\n` +
        `2. **What is your current situation?** Are you checking before taking action, or did you already click a link, share an OTP, or transfer funds?\n\n` +
        `You can paste the suspicious message, website URL, or UPI ID here (with personal details removed) and I will screen it right away.`
    );
  } else {
    let chosenTopics: SafetyTopic[] = [];

    if (currentScores.length > 0) {
      chosenTopics = currentScores.slice(0, 2).map((s) => s.topic);
      // If user asks a follow-up emergency question ("what if I already sent money") keep prior context if helpful
      if (
        followUp.isFollowUp &&
        priorTopic &&
        !chosenTopics.includes(priorTopic) &&
        currentScores[0].score <= 5
      ) {
        chosenTopics = [priorTopic];
      }
    } else if (followUp.isFollowUp && priorTopic) {
      chosenTopics = [priorTopic];
      sections.push(
        `*Continuing from your earlier question about ${priorTopic.replace(/_/g, ' ')}:*`
      );
    } else if (followUp.wantsEmergencySteps) {
      chosenTopics = ['emergency_reporting'];
    } else if (sections.length === 0) {
      // Conversational fallback that still helps AND invites specifics
      sections.push(
        `**FinShield Rule-Based Financial Safety Guidance:**\n` +
          `- **Verify Independently:** Never trust urgency, threats, or links inside unsolicited SMS, WhatsApp, or calls—open your official bank/merchant app directly.\n` +
          `- **Protect Secrets:** Never share OTPs, UPI PINs, CVVs, passwords, or install screen-sharing apps (AnyDesk/TeamViewer).\n` +
          `- **Need Specific Help?** Tell me whether this involves a **UPI/QR request**, **suspicious website/link**, **OTP/phone call**, or **unauthorized transaction** (or paste the text/URL/UPI ID) so I can give tailored steps.`
      );
    }

    for (const topic of chosenTopics) {
      sections.push(
        renderTopicGuidance(topic, {
          wantsEmergencySteps: followUp.wantsEmergencySteps,
          wantsVerificationSteps: followUp.wantsVerificationSteps,
          wantsMoreDetail: followUp.wantsMoreDetail,
        })
      );
    }
  }

  if (incidentContext && typeof incidentContext === 'object') {
    const title = (incidentContext as { title?: string }).title;
    if (title) {
      sections.push(`*Active workspace incident context noted: "${String(title).slice(0, 120)}".*`);
    }
  }

  sections.push(
    `*Rule-Based Advisory Notice: This response was generated by FinShield's deterministic Rule-Based Safety Engine (external AI is currently inactive). Educational guidance only—not a bank or legal authority.*`
  );

  return {
    reply: sections.join('\n\n'),
    modelName: 'FinShield Rule-Based Advisory Engine',
  };
}
