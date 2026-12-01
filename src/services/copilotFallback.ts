import { analyzeMessageHeuristically } from './scamHeuristics';
import { scanUrlSafety } from './urlEngine';
import {
  evaluateDeterministicUpiRisk,
  classifyRiskScore,
  STRICT_UPI_VPA_REGEX,
} from './securePayRiskLogic';
import type { AppLanguage } from '../i18n/types';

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
    /^(hi|hello|hey|good\s*(morning|afternoon|evening)|namaste|namaskara|ನಮಸ್ಕಾರ|नमस्ते|yo|hii+)[\s!.?]*$/i.test(
      cleaned
    );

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
  },
  language: AppLanguage = 'en'
): string {
  const L = (enText: string, knText: string, hiText: string) =>
    language === 'kn' ? knText : language === 'hi' ? hiText : enText;

  switch (topic) {
    case 'upi_fraud':
      if (context.wantsEmergencySteps) {
        return L(
          `**If You Already Sent Money or Approved a Fraudulent UPI Request:**\n` +
            `1. **Freeze & Report Immediately:** Call **1930** (National Cybercrime Helpline in India) or submit at **https://cybercrime.gov.in** within the golden hour (first 1–2 hours) with the 12-digit **UTR number**.\n` +
            `2. **Raise a Bank / PSP Dispute:** Open your UPI app (GPay/PhonePe/Paytm/BHIM) or official bank app, flag the transaction as unauthorized/fraud, and ask your bank's nodal desk to block the beneficiary account.\n` +
            `3. **Secure Your Device:** If you clicked a link or installed any app alongside the UPI request, switch on Airplane Mode temporarily, uninstall unknown apps/AnyDesk, and reset your UPI PIN inside the official app.`,
          `**ನೀವು ಈಗಾಗಲೇ ಹಣ ಕಳುಹಿಸಿದ್ದರೆ ಅಥವಾ ವಂಚನೆಯ UPI ವಿನಂತಿಯನ್ನು ಅನುಮೋದಿಸಿದ್ದರೆ:**\n` +
            `1. **ತಕ್ಷಣ ಫ್ರೀಜ್ ಮಾಡಿ ಮತ್ತು ವರದಿ ಮಾಡಿ:** 12-ಅಂಕಿಯ **UTR ಸಂಖ್ಯೆಯೊಂದಿಗೆ** ಮೊದಲ 1–2 ಗಂಟೆಗಳ ಒಳಗೆ **1930** ಗೆ ಕರೆ ಮಾಡಿ ಅಥವಾ **https://cybercrime.gov.in** ನಲ್ಲಿ ದೂರು ಸಲ್ಲಿಸಿ.\n` +
            `2. **ಬ್ಯಾಂಕ್ / UPI ದೂರು ದಾಖಲಿಸಿ:** ನಿಮ್ಮ ಅಧಿಕೃತ UPI ಅಥವಾ ಬ್ಯಾಂಕ್ ಆ್ಯಪ್‌ನಲ್ಲಿ ವಹಿವಾಟನ್ನು ವಂಚನೆ ಎಂದು ಗುರುತಿಸಿ ಮತ್ತು ಹಣ ಪಡೆದ ಖಾತೆಯನ್ನು ಬ್ಲಾಕ್ ಮಾಡಲು ತಿಳಿಸಿ.\n` +
            `3. **ಸಾಧನವನ್ನು ಸುರಕ್ಷಿತಗೊಳಿಸಿ:** ಯಾವುದೇ ಅಪರಿಚಿತ ಆ್ಯಪ್ (AnyDesk/APK) ಇನ್‌ಸ್ಟಾಲ್ ಆಗಿದ್ದರೆ ತಕ್ಷಣ ಅಳಿಸಿ ಮತ್ತು ನಿಮ್ಮ UPI PIN ಬದಲಾಯಿಸಿ.`,
          `**यदि आपने पहले ही पैसे भेज दिए हैं या धोखाधड़ी वाली UPI रिक्वेस्ट स्वीकार कर ली है:**\n` +
            `1. **तुरंत फ़्रीज़ और रिपोर्ट करें:** 12 अंकों के **UTR नंबर** के साथ पहले 1–2 घंटों के भीतर **1930** पर कॉल करें या **https://cybercrime.gov.in** पर शिकायत दर्ज करें।\n` +
            `2. **बैंक / UPI विवाद दर्ज करें:** अपने UPI ऐप या आधिकारिक बैंक ऐप में लेनदेन को अनधिकृत धोखाधड़ी के रूप में चिह्नित करें।\n` +
            `3. **अपना फ़ोन सुरक्षित करें:** यदि कोई अज्ञात ऐप (AnyDesk/APK) इंस्टॉल हुआ है तो उसे तुरंत हटाएं और अपना UPI PIN रीसेट करें।`
        );
      }
      return L(
        `**UPI, QR Code & Collect Request Safety Guidance:**\n` +
          `- **Receiving Money NEVER Requires a PIN or QR Scan:** Scanning a QR code, approving a "Collect / Pay" request, or entering your UPI PIN **only sends money out**—it can never credit money into your bank.\n` +
          `- **Verify the Payee Name Inside Your App:** Before entering your UPI PIN, always check the **bank-registered legal name** shown by your UPI app (not the transaction note or sender's claimed name).\n` +
          `- **Watch for Marketplace / Fake Refund Traps:** Fraudsters on OLX, Quikr, or WhatsApp send QR codes or collect requests labeled "Refund Approved" or "Army Buyer Advance". Decline them immediately.\n` +
          `- **Test First in FinShield:** Paste the UPI ID or QR link into FinShield's **UPI Payment Safety** module to inspect fraud patterns before paying.`,
        `**UPI, QR ಕೋಡ್ ಮತ್ತು ಕಲೆಕ್ಟ್ ವಿನಂತಿ ಸುರಕ್ಷತಾ ಮಾರ್ಗದರ್ಶನ:**\n` +
          `- **ಹಣ ಪಡೆಯಲು ಎಂದಿಗೂ PIN ಅಥವಾ QR ಸ್ಕ್ಯಾನ್ ಅಗತ್ಯವಿಲ್ಲ:** QR ಕೋಡ್ ಸ್ಕ್ಯಾನ್ ಮಾಡುವುದು ಅಥವಾ UPI PIN ನಮೂದಿಸುವುದು **ಹಣವನ್ನು ಕಳುಹಿಸಲು ಮಾತ್ರ** ಕೆಲಸ ಮಾಡುತ್ತದೆ.\n` +
          `- **ನಿಮ್ಮ ಆ್ಯಪ್‌ನಲ್ಲಿ ಬ್ಯಾಂಕ್ ಹೆಸರು ಪರಿಶೀಲಿಸಿ:** PIN ನಮೂದಿಸುವ ಮೊದಲು UPI ಆ್ಯಪ್ ತೋರಿಸುವ ಅಧಿಕೃತ ಬ್ಯಾಂಕ್ ಹೆಸರನ್ನು ಪರೀಕ್ಷಿಸಿ.\n` +
          `- **ನಕಲಿ ಮರುಪಾವತಿ / OLX ಬಲೆಗಳಿಂದ ಎಚ್ಚರ:** "Refund Approved" ಅಥವಾ "Army Buyer" ಹೆಸರಿನ QR/ಕಲೆಕ್ಟ್ ವಿನಂತಿಗಳನ್ನು ತಕ್ಷಣ ತಿರಸ್ಕರಿಸಿ.\n` +
          `- **FinShield ನಲ್ಲಿ ಪರೀಕ್ಷಿಸಿ:** ಪಾವತಿಗೂ ಮುನ್ನ FinShield ನ **UPI ಸುರಕ್ಷತೆ** ಮಾಡ್ಯೂಲ್‌ನಲ್ಲಿ UPI ID ಪರಿಶೀಲಿಸಿ.`,
        `**UPI, QR कोड और कलेक्ट रिक्वेस्ट सुरक्षा मार्गदर्शन:**\n` +
          `- **पैसे प्राप्त करने के लिए कभी PIN या QR स्कैन की ज़रूरत नहीं होती:** QR स्कैन करने या UPI PIN डालने से केवल **पैसे खाते से बाहर जाते हैं**, कभी अंदर नहीं आते।\n` +
          `- **ऐप के अंदर बैंक-पंजीकृत नाम जांचें:** PIN डालने से पहले अपने UPI ऐप में दिखने वाला असली कानूनी नाम अवश्य देखें।\n` +
          `- **नकली रिफ़ंड और OLX जाल से बचें:** "Refund Approved" या "Army Buyer" वाली किसी भी QR/कलेक्ट रिक्वेस्ट को तुरंत अस्वीकार करें।\n` +
          `- **FinShield में जांचें:** भुगतान से पहले FinShield के **UPI सुरक्षा** मॉड्यूल में UPI ID की जांच करें।`
      );

    case 'otp_fraud':
      if (context.wantsEmergencySteps) {
        return L(
          `**Urgent Steps If an OTP, CVV, or Verification Code Was Shared:**\n` +
            `1. **Lock Cards & Channels Now:** Open your official bank app immediately (or call the bank helpline on the back of your card) to freeze debit/credit cards, disable online/international transactions, and temporarily block NetBanking/UPI.\n` +
            `2. **Check Call Forwarding & SIM Status:** Dial \`##002#\` on your phone to cancel any hidden call forwarding (such as \`*401#\` scams), and contact your telecom provider if your mobile signal suddenly drops (SIM swap sign).\n` +
            `3. **Report Within Minutes:** If any amount was debited, dial **1930** and file at **https://cybercrime.gov.in** with transaction IDs and call screenshots.\n` +
            `4. **Change Passwords:** Reset your bank, email, and primary app passwords from a clean, trusted device.`,
          `**OTP, CVV ಅಥವಾ ಪರಿಶೀಲನೆ ಕೋಡ್ ಹಂಚಿಕೊಂಡಿದ್ದರೆ ತಕ್ಷಣದ ಕ್ರಮಗಳು:**\n` +
            `1. **ಕಾರ್ಡ್ ಮತ್ತು ಖಾತೆಗಳನ್ನು ತಕ್ಷಣ ಲಾಕ್ ಮಾಡಿ:** ನಿಮ್ಮ ಅಧಿಕೃತ ಬ್ಯಾಂಕ್ ಆ್ಯಪ್ ತೆರೆದು ಡೆಬಿಟ್/ಕ್ರೆಡಿಟ್ ಕಾರ್ಡ್ ಮತ್ತು UPI/ನೆಟ್‌ಬ್ಯಾಂಕಿಂಗ್ ಅನ್ನು ತಕ್ಷಣ ಬ್ಲಾಕ್ ಮಾಡಿ.\n` +
            `2. **ಕಾಲ್ ಫಾರ್ವರ್ಡಿಂಗ್ ರದ್ದುಗೊಳಿಸಿ:** ಗುಪ್ತ ಕಾಲ್ ಫಾರ್ವರ್ಡಿಂಗ್ ರದ್ದುಗೊಳಿಸಲು \`##002#\` ಡಯಲ್ ಮಾಡಿ; ಸಿಗ್ನಲ್ ಹಠಾತ್ತನೆ ಹೋದರೆ ಟೆಲಿಕಾಂ ಕಂಪನಿಗೆ ತಿಳಿಸಿ.\n` +
            `3. **ತಕ್ಷಣ ವರದಿ ಮಾಡಿ:** ಹಣ ಕಡಿತವಾಗಿದ್ದರೆ **1930** ಗೆ ಕರೆ ಮಾಡಿ ಮತ್ತು **https://cybercrime.gov.in** ನಲ್ಲಿ ದೂರು ದಾಖಲಿಸಿ.\n` +
            `4. **ಪಾಸ್‌ವರ್ಡ್ ಬದಲಾಯಿಸಿ:** ಸುರಕ್ಷಿತ ಸಾಧನದಿಂದ ನಿಮ್ಮ ಬ್ಯಾಂಕ್ ಮತ್ತು ಇಮೇಲ್ ಪಾಸ್‌ವರ್ಡ್‌ಗಳನ್ನು ಬದಲಾಯಿಸಿ.`,
          `**यदि OTP, CVV या सत्यापन कोड साझा हो गया है तो तुरंत करें ये उपाय:**\n` +
            `1. **कार्ड और बैंकिंग तुरंत ब्लॉक करें:** अपने आधिकारिक बैंक ऐप से डेबिट/क्रेडिट कार्ड, UPI और नेटबैंकिंग को तुरंत लॉक करें।\n` +
            `2. **कॉल फॉरवर्डिंग जांचें:** किसी भी छिपी कॉल फॉरवर्डिंग को रद्द करने के लिए \`##002#\` डायल करें; नेटवर्क अचानक बंद होने पर टेलीकॉम ऑपरेटर से संपर्क करें।\n` +
            `3. **तुरंत रिपोर्ट करें:** पैसे कटने पर **1930** पर कॉल करें और **https://cybercrime.gov.in** पर शिकायत दर्ज करें।\n` +
            `4. **पासवर्ड बदलें:** किसी सुरक्षित डिवाइस से बैंक और ईमेल पासवर्ड तुरंत रीसेट करें।`
        );
      }
      return L(
        `**OTP & Verification Code Protection Rules:**\n` +
          `- **Never Share Any OTP:** Banks, RBI, couriers, merchants, and FinShield will **never** ask for your OTP, CVV, ATM PIN, or UPI PIN over a call, SMS, WhatsApp, or screen share.\n` +
          `- **Read the Full SMS Purpose:** Attackers often say an OTP is to "cancel an order" or "verify KYC", when the SMS actually authorizes a NetBanking login, eSIM swap, or card debit.\n` +
          `- **Reject Unsolicited OTPs & Call-Forwarding Codes:** Never dial USSD codes like \`*401#\` or \`*21#\` given by strangers.`,
        `**OTP ಮತ್ತು ಪರಿಶೀಲನೆ ಕೋಡ್ ಸುರಕ್ಷತಾ ನಿಯಮಗಳು:**\n` +
          `- **ಯಾವುದೇ OTP ಹಂಚಿಕೊಳ್ಳಬೇಡಿ:** ಬ್ಯಾಂಕ್, RBI ಅಥವಾ FinShield ಕರೆ ಅಥವಾ ಚಾಟ್ ಮೂಲಕ OTP, CVV ಅಥವಾ PIN ಕೇಳುವುದಿಲ್ಲ.\n` +
          `- **ಪೂರ್ಣ SMS ಉದ್ದೇಶವನ್ನು ಓದಿ:** "ಆರ್ಡರ್ ರದ್ದು ಮಾಡಲು" ಎಂದು ವಂಚಕರು ಹೇಳಿದರೂ, ಅದು ಹಣ ಕಡಿತ ಅಥವಾ ಲಾಗಿನ್ OTP ಆಗಿರಬಹುದು.\n` +
          `- **ಕಾಲ್-ಫಾರ್ವರ್ಡಿಂಗ್ ಕೋಡ್‌ಗಳನ್ನು ತಿರಸ್ಕರಿಸಿ:** ಅಪರಿಚಿತರು ನೀಡುವ \`*401#\` ಅಥವಾ \`*21#\` ನಂತಹ ಕೋಡ್‌ಗಳನ್ನು ಡಯಲ್ ಮಾಡಬೇಡಿ.`,
        `**OTP और सत्यापन कोड सुरक्षा नियम:**\n` +
          `- **कभी भी OTP साझा न करें:** बैंक, RBI या FinShield कभी कॉल, SMS या स्क्रीन-शेयर पर OTP, CVV या PIN नहीं माँगते।\n` +
          `- **पूरा SMS ध्यान से पढ़ें:** ठग "ऑर्डर रद्द करने" का बहाना बनाते हैं जबकि OTP असल में पैसे कटने या लॉगिन के लिए होता है।\n` +
          `- **अनजान USSD कोड डायल न करें:** अजनबियों द्वारा बताए गए \`*401#\` या \`*21#\` जैसे कोड कभी डायल न करें।`
      );

    case 'fake_websites':
      return L(
        `**How to Spot & Avoid Fake or Spoofed Websites:**\n` +
          `1. **Inspect the Exact Domain Name:** Look closely at the part right before \`.com\` / \`.in\` / \`.org\`. Fraudsters use lookalikes like \`hdfc-kyc-update.xyz\` or \`amaz0n-deals.shop\`.\n` +
          `2. **Do Not Trust HTTPS Padlocks Alone:** Phishing sites also use free HTTPS—it encrypts traffic, it does **not** prove legitimacy.\n` +
          `3. **Verify Safely:** Use FinShield's **URL Threat Scanner** before opening unfamiliar links.`,
        `**ನಕಲಿ ವೆಬ್‌ಸೈಟ್‌ಗಳನ್ನು ಗುರುತಿಸುವುದು ಹೇಗೆ:**\n` +
          `1. **ನಿಖರ ಡೊಮೇನ್ ಹೆಸರನ್ನು ಪರೀಕ್ಷಿಸಿ:** \`.com\` / \`.in\` ಮುಂಚಿನ ಪದವನ್ನು ಗಮನಿಸಿ (\`hdfc-kyc-update.xyz\` ನಂತಹ ನಕಲಿ ಹೆಸರುಗಳಿಂದ ಎಚ್ಚರ).\n` +
          `2. **HTTPS ಲಾಕ್ ಮಾತ್ರ ನಂಬಬೇಡಿ:** ನಕಲಿ ಸೈಟ್‌ಗಳೂ ಉಚಿತ HTTPS ಹೊಂದಿರುತ್ತವೆ.\n` +
          `3. **FinShield ನಲ್ಲಿ ಸ್ಕ್ಯಾನ್ ಮಾಡಿ:** ಲಿಂಕ್ ತೆರೆಯುವ ಮೊದಲು **URL ಬೆದರಿಕೆ ಸ್ಕ್ಯಾನರ್** ಬಳಸಿ ಪರಿಶೀಲಿಸಿ.`,
        `**नकली वेबसाइट की पहचान कैसे करें:**\n` +
          `1. **सटीक डोमेन नाम जांचें:** \`.com\` / \`.in\` से ठीक पहले का हिस्सा देखें (\`hdfc-kyc-update.xyz\` जैसी नकली वेबसाइट से सावधान रहें)।\n` +
          `2. **केवल HTTPS ताले पर भरोसा न करें:** फ़िशिंग साइटें भी मुफ़्त HTTPS प्रमाणपत्र इस्तेमाल करती हैं।\n` +
          `3. **FinShield से जांचें:** किसी भी अनजान लिंक को खोलने से पहले **URL खतरा स्कैनर** में जांचें।`
      );

    case 'phishing':
      return L(
        `**Phishing Link, Smishing & Remote-Access Malware Defense:**\n` +
          `- **Never Open Unsolicited Links:** Do not click links in urgent SMS/WhatsApp/email alerts claiming account suspension, KYC expiry, or tax refunds.\n` +
          `- **Refuse Screen-Sharing Apps:** Legitimate bank support **never** asks you to install AnyDesk, TeamViewer, RustDesk, or APK files.\n` +
          `- **If Clicked:** Disconnect internet, delete unknown APKs/remote apps, change passwords, and call **1930** if any debit occurred.`,
        `**ಫಿಶಿಂಗ್ ಲಿಂಕ್ ಮತ್ತು ರಿಮೋಟ್-ಪ್ರವೇಶ ಮಾಲ್‌ವೇರ್ ರಕ್ಷಣೆ:**\n` +
          `- **ಅನಪೇಕ್ಷಿತ ಲಿಂಕ್‌ಗಳನ್ನು ತೆರೆಯಬೇಡಿ:** KYC ಮುಕ್ತಾಯ ಅಥವಾ ಖಾತೆ ಬ್ಲಾಕ್ ಎಂಬ ತುರ್ತು ಲಿಂಕ್‌ಗಳನ್ನು ಕ್ಲಿಕ್ ಮಾಡಬೇಡಿ.\n` +
          `- **ಸ್ಕ್ರೀನ್-ಶೇರಿಂಗ್ ಆ್ಯಪ್‌ಗಳನ್ನು ನಿರಾಕರಿಸಿ:** AnyDesk, TeamViewer ಅಥವಾ APK ಫೈಲ್‌ಗಳನ್ನು ಇನ್‌ಸ್ಟಾಲ್ ಮಾಡಬೇಡಿ.\n` +
          `- **ಲಿಂಕ್ ಕ್ಲಿಕ್ ಮಾಡಿದ್ದರೆ:** ಅಪರಿಚಿತ ಆ್ಯಪ್ ಅಳಿಸಿ, ಪಾಸ್‌ವರ್ಡ್ ಬದಲಿಸಿ ಮತ್ತು ಹಣ ಕಡಿತವಾಗಿದ್ದರೆ **1930** ಗೆ ಕರೆ ಮಾಡಿ.`,
        `**फ़िशिंग लिंक और रिमोट-एक्सेस मैलवेयर से बचाव:**\n` +
          `- **अनजान लिंक न खोलें:** खाता बंद होने या KYC अपडेट के नाम पर आए लिंक पर क्लिक न करें।\n` +
          `- **स्क्रीन-शेयरिंग ऐप से बचें:** असली बैंक सहायता कभी AnyDesk, TeamViewer या APK फ़ाइल इंस्टॉल करने को नहीं कहती।\n` +
          `- **यदि क्लिक हो गया हो:** संदिग्ध ऐप हटाएं, पासवर्ड बदलें और पैसे कटने पर **1930** पर कॉल करें।`
      );

    case 'scam_messages':
      return L(
        `**Evaluating Suspicious SMS, WhatsApp, Email & Call Traps:**\n` +
          `- **Urgency & Fear Tactics:** Real police/CBI/customs NEVER conduct **"Digital Arrest"** or demand verification money on video calls or UPI.\n` +
          `- **Too-Good-To-Be-True Rewards & Jobs:** Prepaid task jobs, lottery prizes, or guaranteed crypto returns demanding deposits are scams.\n` +
          `- **Verify Safely:** Paste suspicious text into FinShield's **Scam & Phishing Lab** or **Screenshot & QR OCR**.`,
        `**ಅನುಮಾನಾಸ್ಪದ SMS, WhatsApp, ಇಮೇಲ್ ಮತ್ತು ಕರೆ ಬಲೆಗಳ ಪರಿಶೀಲನೆ:**\n` +
          `- **ಭಯ ಮತ್ತು ತುರ್ತು ತಂತ್ರ:** ನಿಜವಾದ ಪೊಲೀಸ್/CBI ಎಂದಿಗೂ ವೀಡಿಯೊ ಕರೆಯಲ್ಲಿ **"ಡಿಜಿಟಲ್ ಅರೆಸ್ಟ್"** ಮಾಡಿ ಹಣ ಕೇಳುವುದಿಲ್ಲ.\n` +
          `- **ನಕಲಿ ಉದ್ಯೋಗ ಮತ್ತು ಬಹುಮಾನ:** ಮುಂಗಡ ಹಣ ಕೇಳುವ ಟಾಸ್ಕ್ ಉದ್ಯೋಗಗಳು ಅಥವಾ ಲಾಟರಿ ಸಂದೇಶಗಳು ವಂಚನೆಯಾಗಿವೆ.\n` +
          `- **FinShield ನಲ್ಲಿ ಪರೀಕ್ಷಿಸಿ:** ಅನುಮಾನಾಸ್ಪದ ಸಂದೇಶವನ್ನು **ಸ್ಕ್ಯಾಮ್ ಪ್ರಯೋಗಾಲಯ**ದಲ್ಲಿ ವಿಶ್ಲೇಷಿಸಿ.`,
        `**संदिग्ध SMS, WhatsApp, ईमेल और कॉल जाल की पहचान:**\n` +
          `- **डर और जल्दबाज़ी की चाल:** असली पुलिस/CBI कभी वीडियो कॉल पर **"डिजिटल अरेस्ट"** नहीं करती और न ही UPI से पैसे माँगती है।\n` +
          `- **नकली नौकरी और इनाम:** पैसे जमा कराने वाले टास्क जॉब या लॉटरी संदेश 100% घोटाले हैं।\n` +
          `- **सुरक्षित जांच:** संदिग्ध संदेश को FinShield के **घोटाला और फ़िशिंग लैब** में स्कैन करें।`
      );

    case 'transaction_safety':
      return L(
        `**Digital Transaction & Card Safety Checklist:**\n` +
          `1. Enable real-time alerts and keep reasonable daily UPI/card limits.\n` +
          `2. Confirm payee name, amount, and domain before authorizing PIN or OTP.\n` +
          `3. Report unauthorized charges immediately to your bank and **1930**.`,
        `**ಡಿಜಿಟಲ್ ವಹಿವಾಟು ಮತ್ತು ಕಾರ್ಡ್ ಸುರಕ್ಷತಾ ಪಟ್ಟಿ:**\n` +
          `1. ನೈಜ-ಸಮಯದ ಎಚ್ಚರಿಕೆಗಳನ್ನು ಸಕ್ರಿಯಗೊಳಿಸಿ ಮತ್ತು ದೈನಂದಿನ UPI/ಕಾರ್ಡ್ ಮಿತಿಯನ್ನು ನಿಗದಿಪಡಿಸಿ.\n` +
          `2. PIN ಅಥವಾ OTP ದೃಢೀಕರಿಸುವ ಮೊದಲು ಸ್ವೀಕರಿಸುವವರ ಹೆಸರು ಮತ್ತು ಮೊತ್ತವನ್ನು ಖಚಿತಪಡಿಸಿಕೊಳ್ಳಿ.\n` +
          `3. ಅನಧಿಕೃತ ಕಡಿತಗಳನ್ನು ತಕ್ಷಣ ನಿಮ್ಮ ಬ್ಯಾಂಕ್ ಮತ್ತು **1930** ಗೆ ವರದಿ ಮಾಡಿ.`,
        `**डिजिटल लेनदेन और कार्ड सुरक्षा चेकलिस्ट:**\n` +
          `1. रियल-टाइम अलर्ट चालू रखें और दैनिक UPI/कार्ड सीमा सीमित रखें।\n` +
          `2. PIN या OTP दर्ज करने से पहले प्राप्तकर्ता का नाम और राशि अवश्य जांचें।\n` +
          `3. किसी भी अनधिकृत कटौती की तुरंत अपने बैंक और **1930** पर रिपोर्ट करें।`
      );

    case 'account_security':
      return L(
        `**Account & Financial Cybersecurity Best Practices:**\n` +
          `- Use unique strong passwords + app-based 2FA/biometric locks.\n` +
          `- Never install apps outside Google Play / Apple App Store.\n` +
          `- Use only official bank apps or helpline numbers printed on your physical card.`,
        `**ಖಾತೆ ಮತ್ತು ಆರ್ಥಿಕ ಸೈಬರ್ ಭದ್ರತಾ ಕ್ರಮಗಳು:**\n` +
          `- ಪ್ರತ್ಯೇಕ ಬಲವಾದ ಪಾಸ್‌ವರ್ಡ್‌ಗಳು + 2FA/ಬಯೋಮೆಟ್ರಿಕ್ ಲಾಕ್ ಬಳಸಿ.\n` +
          `- Google Play / App Store ಹೊರಗಿನ ಅಪರಿಚಿತ ಆ್ಯಪ್‌ಗಳನ್ನು ಇನ್‌ಸ್ಟಾಲ್ ಮಾಡಬೇಡಿ.\n` +
          `- ಅಧಿಕೃತ ಬ್ಯಾಂಕ್ ಆ್ಯಪ್ ಮತ್ತು ಕಾರ್ಡ್ ಹಿಂಭಾಗದ ಸಹಾಯವಾಣಿಯನ್ನು ಮಾತ್ರ ಬಳಸಿ.`,
        `**खाता और वित्तीय साइबर सुरक्षा उपाय:**\n` +
          `- अलग और मजबूत पासवर्ड तथा 2FA/बायोमेट्रिक लॉक का उपयोग करें।\n` +
          `- केवल आधिकारिक प्ले स्टोर / ऐप स्टोर से ही ऐप इंस्टॉल करें।\n` +
          `- केवल आधिकारिक बैंक ऐप या अपने कार्ड के पीछे लिखे हेल्पलाइन नंबर का उपयोग करें।`
      );

    case 'emergency_reporting':
      return L(
        `**Immediate Emergency Response Plan (Golden Hour Protocol):**\n` +
          `1. **Call 1930 Immediately:** Dial **1930** or file at **https://cybercrime.gov.in** within 1–2 hours to freeze stolen funds.\n` +
          `2. **Freeze Compromised Accounts:** Lock cards/UPI in your official bank app.\n` +
          `3. **Preserve Evidence:** Save UTR numbers, screenshots, phone numbers, and URLs, and submit a report in FinShield's **Report Cyber Case** portal.`,
        `**ತುರ್ತು ಪ್ರತಿಕ್ರಿಯೆ ಯೋಜನೆ (ಗೋಲ್ಡನ್ ಅವರ್ ಕ್ರಮ):**\n` +
          `1. **ತಕ್ಷಣ 1930 ಗೆ ಕರೆ ಮಾಡಿ:** ಹಣವನ್ನು ಫ್ರೀಜ್ ಮಾಡಲು 1–2 ಗಂಟೆಯೊಳಗೆ **1930** ಗೆ ಕರೆ ಮಾಡಿ ಅಥವಾ **https://cybercrime.gov.in** ನಲ್ಲಿ ವರದಿ ಮಾಡಿ.\n` +
          `2. **ಖಾತೆ/ಕಾರ್ಡ್ ಫ್ರೀಜ್ ಮಾಡಿ:** ಅಧಿಕೃತ ಬ್ಯಾಂಕ್ ಆ್ಯಪ್ ಮೂಲಕ ಕಾರ್ಡ್ ಮತ್ತು UPI ನಿರ್ಬಂಧಿಸಿ.\n` +
          `3. **ಪುರಾವೆ ಸಂಗ್ರಹಿಸಿ:** UTR ಸಂಖ್ಯೆ, ಸ್ಕ್ರೀನ್‌ಶಾಟ್‌ಗಳು ಮತ್ತು URL ಗಳನ್ನು ಉಳಿಸಿ FinShield ನ **ಸೈಬರ್ ದೂರು** ಪೋರ್ಟಲ್‌ನಲ್ಲಿ ಸಲ್ಲಿಸಿ.`,
        `**तत्काल आपातकालीन प्रतिक्रिया योजना (गोल्डन आवर प्रोटोकॉल):**\n` +
          `1. **तुरंत 1930 पर कॉल करें:** चोरी हुए पैसे फ़्रीज़ कराने के लिए 1–2 घंटे के भीतर **1930** डायल करें या **https://cybercrime.gov.in** पर शिकायत करें।\n` +
          `2. **खाता और कार्ड लॉक करें:** अपने आधिकारिक बैंक ऐप से कार्ड और UPI तुरंत ब्लॉक करें।\n` +
          `3. **साक्ष्य सहेजें:** UTR नंबर, स्क्रीनशॉट, फ़ोन नंबर और URL सुरक्षित रखें तथा FinShield के **साइबर शिकायत** पोर्टल में रिपोर्ट दर्ज करें।`
      );

    case 'finshield_help':
      return L(
        `**FinShield AI Platform Workspaces:**\n` +
          `- **Scam & Phishing Lab / Screenshot OCR:** Screen suspicious SMS, WhatsApp, emails, or screenshots.\n` +
          `- **Financial Monitor & URL Scanner:** Audit transaction anomalies and scan website links.\n` +
          `- **UPI Safety & Secure Pay:** Verify UPI IDs, scan payment QRs, and test protected payments.\n` +
          `- **Report Cyber Case / Help Center:** Submit tracked cybersecurity cases, practice Scam Simulator drills, and watch CyberDost/RBI awareness videos.`,
        `**FinShield AI ಪ್ಲಾಟ್‌ಫಾರ್ಮ್ ವಿಭಾಗಗಳು:**\n` +
          `- **ಸ್ಕ್ಯಾಮ್ ಪ್ರಯೋಗಾಲಯ / ಸ್ಕ್ರೀನ್‌ಶಾಟ್ OCR:** ಅನುಮಾನಾಸ್ಪದ SMS, WhatsApp, ಇಮೇಲ್ ಅಥವಾ ಚಿತ್ರಗಳನ್ನು ಪರಿಶೀಲಿಸಿ.\n` +
          `- **ಹಣಕಾಸು ಮೇಲ್ವಿಚಾರಕ / URL ಸ್ಕ್ಯಾನರ್:** ವಹಿವಾಟು ಅಸಹಜತೆಗಳು ಮತ್ತು ವೆಬ್ ಲಿಂಕ್‌ಗಳನ್ನು ಪರೀಕ್ಷಿಸಿ.\n` +
          `- **UPI ಸುರಕ್ಷತೆ ಮತ್ತು ಸುರಕ್ಷಿತ ಪಾವತಿ:** UPI ID ಪರಿಶೀಲಿಸಿ ಮತ್ತು QR ಪಾವತಿಗಳನ್ನು ಸುರಕ್ಷಿತಗೊಳಿಸಿ.\n` +
          `- **ಸೈಬರ್ ದೂರು / ಸಹಾಯ ಕೇಂದ್ರ:** ದೂರು ಸಲ್ಲಿಸಿ, ಸಿಮ್ಯುಲೇಟರ್ ಅಭ್ಯಾಸ ಮಾಡಿ ಮತ್ತು ಜಾಗೃತಿ ವೀಡಿಯೊಗಳನ್ನು ವೀಕ್ಷಿಸಿ.`,
        `**FinShield AI प्लेटफ़ॉर्म मॉड्यूल:**\n` +
          `- **घोटाला लैब / स्क्रीनशॉट OCR:** संदिग्ध SMS, WhatsApp, ईमेल और स्क्रीनशॉट की जांच करें।\n` +
          `- **वित्तीय मॉनिटर / URL स्कैनर:** लेनदेन विसंगतियों और वेबसाइट लिंक का विश्लेषण करें।\n` +
          `- **UPI सुरक्षा और सुरक्षित भुगतान:** UPI ID सत्यापित करें और सुरक्षित QR भुगतान करें।\n` +
          `- **साइबर शिकायत / सहायता केंद्र:** ट्रैक की जाने योग्य शिकायत दर्ज करें, सिम्युलेटर अभ्यास करें और जागरूकता वीडियो देखें।`
      );
  }
}

export function generateRuleBasedCopilotReply(
  messages: CopilotInputMessage[],
  incidentContext?: unknown,
  language: AppLanguage = 'en'
): { reply: string; modelName: string } {
  const L = (enText: string, knText: string, hiText: string) =>
    language === 'kn' ? knText : language === 'hi' ? hiText : enText;

  const userMessages = messages.filter((m) => m.role === 'user' && m.content.trim().length > 0);
  const lastUserMsg = userMessages[userMessages.length - 1]?.content?.trim() || '';
  const previousUserMsgs = userMessages.slice(0, -1).map((m) => m.content.trim());

  const sections: string[] = [];

  if (containsSensitiveSecretAttempt(lastUserMsg)) {
    sections.push(
      L(
        `**Security Warning — Do Not Share Credentials Here or Anywhere:**\n` +
          `- Never type, paste, or share your **OTP, UPI PIN, ATM PIN, CVV, or banking password** in chat, over phone calls, or on unverified pages.\n` +
          `- FinShield Copilot never needs your private codes or passwords to help you stay safe.`,
        `**ಭದ್ರತಾ ಎಚ್ಚರಿಕೆ — ಗೌಪ್ಯ ವಿವರಗಳನ್ನು ಎಲ್ಲಿಯೂ ಹಂಚಿಕೊಳ್ಳಬೇಡಿ:**\n` +
          `- ಚಾಟ್, ಕರೆ ಅಥವಾ ಪರಿಶೀಲಿಸದ ಪುಟಗಳಲ್ಲಿ ನಿಮ್ಮ **OTP, UPI PIN, ATM PIN, CVV ಅಥವಾ ಪಾಸ್‌ವರ್ಡ್** ಅನ್ನು ಎಂದಿಗೂ ಟೈಪ್ ಮಾಡಬೇಡಿ.\n` +
          `- ನಿಮಗೆ ಸಹಾಯ ಮಾಡಲು FinShield ಕೋಪೈಲಟ್‌ಗೆ ನಿಮ್ಮ ರಹಸ್ಯ ಪಿನ್ ಅಥವಾ OTP ಅಗತ್ಯವಿಲ್ಲ.`,
        `**सुरक्षा चेतावनी — अपनी गोपनीय जानकारी कहीं भी साझा न करें:**\n` +
          `- चैट, फ़ोन कॉल या असत्यापित पेज पर अपना **OTP, UPI PIN, ATM PIN, CVV या बैंकिंग पासवर्ड** कभी न लिखें और न साझा करें।\n` +
          `- FinShield कोपायलट को आपकी सुरक्षा में मदद के लिए आपके गुप्त कोड की आवश्यकता नहीं है।`
      )
    );
  }

  const urlMatch = lastUserMsg.match(/https?:\/\/[^\s"'<>()]+/i);
  const upiMatch = lastUserMsg.match(/\b[a-zA-Z0-9._-]{2,}@[a-zA-Z0-9.-]{2,}\b/);
  const looksLikeSubmittedMessage =
    lastUserMsg.length >= 60 ||
    /"[^"]{20,}"/.test(lastUserMsg) ||
    /i analyzed this message/i.test(lastUserMsg);

  if (urlMatch) {
    const cleanUrl = urlMatch[0].replace(/[.,;!?]+$/, '');
    const urlRes = scanUrlSafety(cleanUrl, language);
    if (urlRes.valid && urlRes.result) {
      sections.push(
        L(
          `**Rule-Based URL Screening (${urlRes.result.domain}):**\n` +
            `- **Risk Score:** ${urlRes.result.riskScore}/100 (${urlRes.result.riskCategory})\n` +
            `- **Findings:** ${urlRes.result.indicators.map((i) => i.name).join(', ')}\n` +
            `- **Guidance:** ${urlRes.result.recommendedActions[0]}`,
          `**ನಿಯಮ-ಆಧಾರಿತ URL ತಪಾಸಣೆ (${urlRes.result.domain}):**\n` +
            `- **ಅಪಾಯ ಅಂಕ:** ${urlRes.result.riskScore}/100\n` +
            `- **ಪತ್ತೆಯಾದ ಅಂಶಗಳು:** ${urlRes.result.indicators.map((i) => i.name).join(', ')}\n` +
            `- **ಮಾರ್ಗದರ್ಶನ:** ${urlRes.result.recommendedActions[0]}`,
          `**नियम-आधारित URL जांच (${urlRes.result.domain}):**\n` +
            `- **जोखिम स्कोर:** ${urlRes.result.riskScore}/100\n` +
            `- **निष्कर्ष:** ${urlRes.result.indicators.map((i) => i.name).join(', ')}\n` +
            `- **मार्गदर्शन:** ${urlRes.result.recommendedActions[0]}`
        )
      );
    }
  }

  if (upiMatch && STRICT_UPI_VPA_REGEX.test(upiMatch[0]) && !urlMatch?.[0].includes(upiMatch[0])) {
    const upiRes = evaluateDeterministicUpiRisk(
      {
        upiId: upiMatch[0],
        amount: 1000,
        qrSource: 'manual',
      },
      language
    );
    if (upiRes.valid) {
      const { verdict } = classifyRiskScore(upiRes.deterministicScore);
      sections.push(
        L(
          `**Rule-Based UPI Check (${upiRes.cleanUpiId}):**\n` +
            `- **Deterministic Score:** ${upiRes.deterministicScore}/100 (${verdict})\n` +
            `- **Database Status:** ${
              upiRes.databaseMatch.matched
                ? `Matched ${upiRes.databaseMatch.reportCount} fraud report(s) (${upiRes.databaseMatch.reportedReason})`
                : '0 local fraud reports (note: zero reports does not verify ownership)'
            }\n` +
            `- **Key Reminder:** Confirm the recipient's legal banking name inside your UPI app before entering a PIN.`,
          `**ನಿಯಮ-ಆಧಾರಿತ UPI ಪರಿಶೀಲನೆ (${upiRes.cleanUpiId}):**\n` +
            `- **ಅಪಾಯ ಅಂಕ:** ${upiRes.deterministicScore}/100\n` +
            `- **ಮುಖ್ಯ ಎಚ್ಚರಿಕೆ:** PIN ನಮೂದಿಸುವ ಮೊದಲು ನಿಮ್ಮ ಅಧಿಕೃತ UPI ಆ್ಯಪ್‌ನಲ್ಲಿ ಬ್ಯಾಂಕ್ ಹೆಸರನ್ನು ಖಚಿತಪಡಿಸಿಕೊಳ್ಳಿ.`,
          `**नियम-आधारित UPI जांच (${upiRes.cleanUpiId}):**\n` +
            `- **जोखिम स्कोर:** ${upiRes.deterministicScore}/100\n` +
            `- **मुख्य सलाह:** PIN डालने से पहले अपने आधिकारिक UPI ऐप में प्राप्तकर्ता का बैंकिंग नाम अवश्य जांचें।`
        )
      );
    }
  }

  if (looksLikeSubmittedMessage) {
    const scamCheck = analyzeMessageHeuristically(lastUserMsg, {
      channel: 'Copilot Review',
      language,
    });
    if (scamCheck.riskScore >= 25) {
      sections.push(
        L(
          `**Rule-Based Message Screening:**\n` +
            `- **Verdict:** ${scamCheck.classification} (${scamCheck.riskScore}/100) — ${scamCheck.scamTypeDetected}\n` +
            `- **Immediate Action:** ${scamCheck.recommendedActions[0]}`,
          `**ನಿಯಮ-ಆಧಾರಿತ ಸಂದೇಶ ಪರಿಶೀಲನೆ:**\n` +
            `- **ತೀರ್ಪು:** ${scamCheck.riskScore}/100 — ${scamCheck.scamTypeDetected}\n` +
            `- **ತಕ್ಷಣದ ಕ್ರಮ:** ${scamCheck.recommendedActions[0]}`,
          `**नियम-आधारित संदेश जांच:**\n` +
            `- **निर्णय:** ${scamCheck.riskScore}/100 — ${scamCheck.scamTypeDetected}\n` +
            `- **तत्काल कार्रवाई:** ${scamCheck.recommendedActions[0]}`
        )
      );
    }
  }

  const currentScores = scoreTopics(lastUserMsg);
  const followUp = detectFollowUpIntent(lastUserMsg);
  const clarity = isUnclearOrGreeting(lastUserMsg);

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
      L(
        `Hello! I can help you evaluate suspicious messages, UPI/QR payment requests, fake websites, OTP fraud, unauthorized transactions, and account security.\n\n` +
          `To give you the most accurate guidance, could you share a bit more detail?\n` +
          `- **What happened?** (e.g., suspicious SMS/WhatsApp, phone call, payment link, QR code, or unknown debit)\n` +
          `- **Have you already clicked a link, shared an OTP, or sent money?**\n` +
          `*(Reminder: Never share your actual OTP, UPI PIN, CVV, or passwords.)*`,
        `ನಮಸ್ಕಾರ! ಅನುಮಾನಾಸ್ಪದ ಸಂದೇಶಗಳು, UPI/QR ಪಾವತಿ ವಿನಂತಿಗಳು, ನಕಲಿ ವೆಬ್‌ಸೈಟ್‌ಗಳು, OTP ವಂಚನೆ ಮತ್ತು ಖಾತೆ ಸುರಕ್ಷತೆಯನ್ನು ಪರಿಶೀಲಿಸಲು ನಾನು ನಿಮಗೆ ಸಹಾಯ ಮಾಡಬಲ್ಲೆ.\n\n` +
          `ಹೆಚ್ಚು ನಿಖರ ಮಾರ್ಗದರ್ಶನಕ್ಕಾಗಿ, ದಯವಿಟ್ಟು ಸ್ವಲ್ಪ ವಿವರ ನೀಡಿ:\n` +
          `- **ಏನಾಯಿತು?** (ಅನುಮಾನಾಸ್ಪದ SMS/WhatsApp, ಕರೆ, ಲಿಂಕ್, QR ಕೋಡ್ ಅಥವಾ ಅನಧಿಕೃತ ಕಡಿತ)\n` +
          `- **ನೀವು ಈಗಾಗಲೇ ಲಿಂಕ್ ಕ್ಲಿಕ್ ಮಾಡಿದ್ದೀರಾ, OTP ಹಂಚಿಕೊಂಡಿದ್ದೀರಾ ಅಥವಾ ಹಣ ಕಳುಹಿಸಿದ್ದೀರಾ?**`,
        `नमस्ते! मैं संदिग्ध संदेशों, UPI/QR भुगतान अनुरोधों, नकली वेबसाइटों, OTP धोखाधड़ी और खाता सुरक्षा की जांच में आपकी मदद कर सकता हूँ।\n\n` +
          `सटीक सलाह के लिए कृपया थोड़ा और विवरण साझा करें:\n` +
          `- **क्या हुआ?** (संदिग्ध SMS/WhatsApp, फ़ोन कॉल, लिंक, QR कोड या अनजान कटौती)\n` +
          `- **क्या आपने पहले ही लिंक खोला, OTP साझा किया या पैसे भेजे हैं?**`
      )
    );
  } else if (clarity.isTooVague && !priorTopic && sections.length === 0) {
    sections.push(
      L(
        `I want to give you exact, practical steps, so could you clarify a couple of details?\n` +
          `1. **Which channel or issue are you asking about?** (UPI/QR payment, suspicious SMS/WhatsApp/email, website link, OTP/call scam, or an unknown bank/card transaction)\n` +
          `2. **What is your current situation?** Are you checking before taking action, or did you already click a link, share an OTP, or transfer funds?\n\n` +
          `You can paste the suspicious message, website URL, or UPI ID here (with personal details removed) and I will screen it right away.`,
        `ನಿಮಗೆ ನಿಖರವಾದ ಸುರಕ್ಷತಾ ಕ್ರಮಗಳನ್ನು ನೀಡಲು, ದಯವಿಟ್ಟು ಈ ವಿವರಗಳನ್ನು ಹಂಚಿಕೊಳ್ಳಿ:\n` +
          `1. **ಯಾವ ಸಮಸ್ಯೆಯ ಬಗ್ಗೆ ಕೇಳುತ್ತಿದ್ದೀರಿ?** (UPI/QR ಪಾವತಿ, SMS/WhatsApp ಸಂದೇಶ, ವೆಬ್‌ಸೈಟ್ ಲಿಂಕ್, OTP/ಕರೆ ವಂಚನೆ ಅಥವಾ ಬ್ಯಾಂಕ್ ವಹಿವಾಟು)\n` +
          `2. **ಪ್ರಸ್ತುತ ಪರಿಸ್ಥಿತಿ ಏನು?** ಪಾವತಿಗೂ ಮುನ್ನ ಪರಿಶೀಲಿಸುತ್ತಿದ್ದೀರಾ ಅಥವಾ ಈಗಾಗಲೇ ಹಣ ಕಳುಹಿಸಿದ್ದೀರಾ?\n\n` +
          `ನೀವು ಅನುಮಾನಾಸ್ಪದ ಸಂದೇಶ, URL ಅಥವಾ UPI ID ಅನ್ನು ಇಲ್ಲಿ ಅಂಟಿಸಬಹುದು.`,
        `सटीक और व्यावहारिक सुरक्षा सलाह देने के लिए कृपया ये दो बातें स्पष्ट करें:\n` +
          `1. **आप किस विषय या माध्यम के बारे में पूछ रहे हैं?** (UPI/QR भुगतान, संदिग्ध SMS/WhatsApp/ईमेल, वेबसाइट लिंक, OTP/कॉल घोटाला, या बैंक लेनदेन)\n` +
          `2. **वर्तमान स्थिति क्या है?** क्या आप पहले जांच कर रहे हैं या पहले ही लिंक खोल चुके/पैसे भेज चुके हैं?\n\n` +
          `आप यहाँ संदिग्ध संदेश, URL या UPI ID पेस्ट कर सकते हैं।`
      )
    );
  } else {
    let chosenTopics: SafetyTopic[] = [];

    if (currentScores.length > 0) {
      chosenTopics = currentScores.slice(0, 2).map((s) => s.topic);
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
    } else if (followUp.wantsEmergencySteps) {
      chosenTopics = ['emergency_reporting'];
    } else if (sections.length === 0) {
      sections.push(
        L(
          `**FinShield Rule-Based Financial Safety Guidance:**\n` +
            `- **Verify Independently:** Never trust urgency, threats, or links inside unsolicited SMS, WhatsApp, or calls—open your official bank/merchant app directly.\n` +
            `- **Protect Secrets:** Never share OTPs, UPI PINs, CVVs, passwords, or install screen-sharing apps (AnyDesk/TeamViewer).\n` +
            `- **Emergency Action:** If money was lost, immediately dial **1930** or report on **cybercrime.gov.in**.`,
          `**FinShield ನಿಯಮ-ಆಧಾರಿತ ಹಣಕಾಸು ಸುರಕ್ಷತಾ ಮಾರ್ಗದರ್ಶನ:**\n` +
            `- **ಸ್ವತಂತ್ರವಾಗಿ ಪರಿಶೀಲಿಸಿ:** ಅಪರಿಚಿತ SMS, WhatsApp ಅಥವಾ ಕರೆಗಳ ತುರ್ತು ಬೆದರಿಕೆಗಳನ್ನು ನಂಬಬೇಡಿ—ನೇರವಾಗಿ ಅಧಿಕೃತ ಬ್ಯಾಂಕ್ ಆ್ಯಪ್ ತೆರೆಯಿರಿ.\n` +
            `- **ರಹಸ್ಯಗಳನ್ನು ರಕ್ಷಿಸಿ:** OTP, UPI PIN, CVV, ಪಾಸ್‌ವರ್ಡ್ ಹಂಚಿಕೊಳ್ಳಬೇಡಿ ಮತ್ತು AnyDesk/TeamViewer ಇನ್‌ಸ್ಟಾಲ್ ಮಾಡಬೇಡಿ.\n` +
            `- **ತುರ್ತು ಸಹಾಯ:** ಹಣ ಕಳೆದುಕೊಂಡಿದ್ದರೆ ತಕ್ಷಣ **1930** ಗೆ ಕರೆ ಮಾಡಿ ಅಥವಾ **cybercrime.gov.in** ನಲ್ಲಿ ವರದಿ ಮಾಡಿ.`,
          `**FinShield नियम-आधारित वित्तीय सुरक्षा मार्गदर्शन:**\n` +
            `- **स्वतंत्र रूप से सत्यापित करें:** अनजान SMS, WhatsApp या कॉल की जल्दबाज़ी या धमकियों पर भरोसा न करें—सीधे अपना आधिकारिक बैंक ऐप खोलें।\n` +
            `- **गोपनीय जानकारी सुरक्षित रखें:** OTP, UPI PIN, CVV, पासवर्ड कभी साझा न करें और AnyDesk/TeamViewer इंस्टॉल न करें।\n` +
            `- **आपातकालीन कार्रवाई:** पैसे कटने पर तुरंत **1930** पर कॉल करें या **cybercrime.gov.in** पर रिपोर्ट करें।`
        )
      );
    }

    for (const topic of chosenTopics) {
      sections.push(
        renderTopicGuidance(
          topic,
          {
            wantsEmergencySteps: followUp.wantsEmergencySteps,
            wantsVerificationSteps: followUp.wantsVerificationSteps,
            wantsMoreDetail: followUp.wantsMoreDetail,
          },
          language
        )
      );
    }
  }

  if (incidentContext && typeof incidentContext === 'object') {
    const title = (incidentContext as { title?: string }).title;
    if (title) {
      sections.push(
        L(
          `*Active workspace incident context noted: "${String(title).slice(0, 120)}".*`,
          `*ಪ್ರಸ್ತುತ ದೂರು ಸಂದರ್ಭ: "${String(title).slice(0, 120)}".*`,
          `*सक्रिय शिकायत संदर्भ: "${String(title).slice(0, 120)}"।*`
        )
      );
    }
  }

  sections.push(
    L(
      `*Rule-Based Advisory Notice: Generated by FinShield's deterministic Safety Engine. Educational guidance only—not a bank or legal authority.*`,
      `*ನಿಯಮ-ಆಧಾರಿತ ಸಲಹಾ ಸೂಚನೆ: FinShield ಸುರಕ್ಷತಾ ಎಂಜಿನ್‌ನಿಂದ ರಚಿಸಲಾಗಿದೆ. ಇದು ಶೈಕ್ಷಣಿಕ ಮಾರ್ಗದರ್ಶನ ಮಾತ್ರ.*`,
      `*नियम-आधारित सलाह सूचना: FinShield सुरक्षा इंजन द्वारा तैयार। यह केवल शैक्षिक सुरक्षा मार्गदर्शन है।*`
    )
  );

  return {
    reply: sections.join('\n\n'),
    modelName: L(
      'FinShield Rule-Based Advisory Engine',
      'FinShield ನಿಯಮ-ಆಧಾರಿತ ಸಲಹಾ ಎಂಜಿನ್',
      'FinShield नियम-आधारित सलाह इंजन'
    ),
  };
}
