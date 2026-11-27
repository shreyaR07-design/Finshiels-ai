import { analyzeMessageHeuristically } from './scamHeuristics';
import { scanUrlSafety } from './urlEngine';
import { evaluateDeterministicUpiRisk, classifyRiskScore, STRICT_UPI_VPA_REGEX } from './securePayRiskLogic';

interface CopilotInputMessage {
  role: 'user' | 'assistant' | 'model';
  content: string;
}

export function generateRuleBasedCopilotReply(
  messages: CopilotInputMessage[],
  incidentContext?: unknown
): { reply: string; modelName: string } {
  const lastUserMsg =
    [...messages].reverse().find((m) => m.role === 'user')?.content?.trim() || '';

  const sections: string[] = [];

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
        `**Rule-Based URL Check (${urlRes.result.domain}):**\n` +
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

  const lower = lastUserMsg.toLowerCase();

  // 2. Topic-matched structured cybersecurity guidance
  if (/(phishing|clicked.*link|malicious\s+link|opened\s+link|apk|malware|anydesk|teamviewer|rustdesk|screen\s*share)/i.test(lower)) {
    sections.push(
      `**If You Clicked a Phishing Link or Installed a Suspicious App:**\n` +
        `1. **Disconnect & Do Not Enter Details:** Close the page immediately. If you did NOT enter an OTP, UPI PIN, card CVV, or NetBanking password and did NOT install an APK/remote app, your funds are usually still safe.\n` +
        `2. **Remove Remote Access Tools:** Uninstall any recently downloaded APK, AnyDesk, TeamViewer, or RustDesk immediately and switch the phone to Airplane Mode while cleaning up.\n` +
        `3. **Rotate Credentials from a Clean Device:** Change your NetBanking, UPI, email, and primary passwords from another trusted device.\n` +
        `4. **Lock Cards & Alert Your Bank:** Temporarily freeze debit/credit cards and UPI access inside your official bank app if any code was submitted.`
    );
  } else if (/(qr\s*code|scan.*qr|receive\s+(money|payment)|olx|marketplace|upi\s*pin|collect\s+request|refund)/i.test(lower)) {
    sections.push(
      `**UPI, QR Code & Collect Request Safety Rules:**\n` +
        `- **Receiving Money Never Needs a PIN or QR Scan:** On UPI, scanning a QR code, approving a "Pay / Collect" prompt, or entering your UPI PIN **ALWAYS deducts money** from your account.\n` +
        `- **Fake Refund / Army Buyer Trap:** Fraudsters write "Refund Approved" or "Advance Payment" in the note text, or send a QR claiming you must enter your PIN to receive cash. Decline the collect request immediately.\n` +
        `- **Verify Legal Name:** Check the bank-registered payee name displayed inside Google Pay, PhonePe, Paytm, or BHIM before confirming any legitimate outbound transfer.`
    );
  } else if (/(1930|report|unauthorized|fraud.*happened|lost\s+money|stolen|debited|chargeback|cybercrime)/i.test(lower)) {
    sections.push(
      `**Emergency Steps for Unauthorized Transactions (Golden Hour):**\n` +
        `1. **Call 1930 Immediately (India):** Dial **1930** (National Cybercrime Helpline) or file at **https://cybercrime.gov.in** within the first 1–2 hours so nodal banks can freeze downstream mule accounts.\n` +
        `2. **Freeze Bank Channels:** Call your bank's official 24x7 helpline (from the back of your card/official app) to block compromised cards, UPI, and NetBanking.\n` +
        `3. **Preserve Evidence:** Save the 12-digit UTR / transaction reference number, recipient VPA/account ID, SMS alerts, screenshots, and call logs—you can log them directly in FinShield's **Incident Center**.`
    );
  } else if (/(digital\s+arrest|police|cbi|ncb|customs|fedex|dhl|parcel|arrest\s+warrant|court\s+notice)/i.test(lower)) {
    sections.push(
      `**"Digital Arrest" / Fake Police & Courier Extortion Defense:**\n` +
        `- **No Law Enforcement Conducts "Digital Arrests":** Police, CBI, RBI, Customs, and Courts **never** interrogate citizens over WhatsApp/Skype video calls or demand money transfers to "verify" or "clear" your bank balance.\n` +
        `- **Classic Script:** Attackers claim an illegal parcel (FedEx/DHL) or Aadhaar-linked bank account was flagged and threaten immediate arrest unless you stay on video and transfer funds to a "RBI/Secretariat verification account".\n` +
        `- **What to Do:** Hang up immediately, block the number, do not share Aadhaar/PAN/bank balances, and verify via local police or report on **1930 / cybercrime.gov.in**.`
    );
  } else if (/(password|otp|cvv|netbanking|pin|bank\s+call|customer\s+care|kyc|electricity|disconnection)/i.test(lower)) {
    sections.push(
      `**Bank Credentials, KYC & Customer Care Hygiene:**\n` +
        `- **Zero-Sharing Rule:** No bank, RBI official, or merchant support desk will **ever** ask for your NetBanking password, OTP, CVV, ATM PIN, or UPI PIN over a call, SMS, or WhatsApp.\n` +
        `- **KYC & Utility Threats:** Ignore urgent SMS warnings claiming electricity disconnection tonight or immediate account freeze; check status strictly through your official bank app or state utility portal.\n` +
        `- **Helpline Poisoning:** Never call customer-care phone numbers found via random social media replies or unverified search ads—use only numbers inside the official app or bank card.`
    );
  } else if (/(job|task|telegram|whatsapp.*earn|crypto|investment|ponzi|double|guaranteed\s+return)/i.test(lower)) {
    sections.push(
      `**Fake Job, Task & High-Yield Investment Scam Defense:**\n` +
        `- **Prepaid Task Trap:** Scammers pay small amounts (₹150–₹500) for liking videos/reviews to build trust, then demand escalating "prepaid VIP deposits" or "tax/release fees" that are never returned.\n` +
        `- **Guaranteed Return Red Flag:** Legitimate employers never ask candidates for registration/security fees, and regulated investments never promise fixed daily returns.\n` +
        `- **Safe Action:** Stop paying any "unlock fee", leave the Telegram/WhatsApp group, and report recipient VPAs/bank accounts via **1930**.`
    );
  } else if (/(module|finshield|how\s+to\s+use|scam\s+detection|url\s+scanner|incident|simulator|secure\s+pay|ocr)/i.test(lower)) {
    sections.push(
      `**FinShield AI Workspace Guide (9 Modules):**\n` +
        `- **AI Scam Detection:** Paste SMS/email/WhatsApp text or upload/capture images to flag phishing, urgency, rewards, impersonation, and payment traps.\n` +
        `- **Transaction Fraud Detection:** Upload banking CSV files to detect Z-score amount outliers, velocity bursts, off-hours transfers, and structuring.\n` +
        `- **URL Safety Scanner:** Inspect suspicious links for HTTP, IP hosts, Punycode, shorteners, disposable TLDs, and brand lookalikes.\n` +
        `- **UPI Payment Safety / Secure Pay:** Parse QR codes, score UPI VPAs against fraud records, or run Cashfree Sandbox test checkout.\n` +
        `- **Screenshot & OCR / Incident Center / Simulator / Admin Center:** Extract text from screenshots via local OCR, log & export incident dossiers, practice scam drills, and tune rule sensitivity.`
    );
  } else if (sections.length === 0) {
    sections.push(
      `**FinShield Rule-Based Financial Safety Guidance:**\n` +
        `- **Verify Independently:** Never trust urgency, threats, or links inside unsolicited SMS, WhatsApp, or calls—open your official bank/merchant app directly.\n` +
        `- **Protect Secrets:** Never share OTPs, UPI PINs, CVVs, passwords, or install screen-sharing apps (AnyDesk/TeamViewer) for support or refunds.\n` +
        `- **Analyze Specific Content:** Paste any suspicious message, web URL, or UPI ID right here (or open the dedicated FinShield Scanner modules) for an instant deterministic risk score.\n` +
        `- **Emergency Reporting:** If money was fraudulently debited, call **1930** or file at **https://cybercrime.gov.in** immediately.`
    );
  }

  if (incidentContext && typeof incidentContext === 'object') {
    const title = (incidentContext as { title?: string }).title;
    if (title) {
      sections.push(`*Active workspace incident context noted: "${String(title).slice(0, 120)}".*`);
    }
  }

  sections.push(
    `*Advisory Mode: Generated by FinShield's Rule-Based Safety Engine (educational guidance only, not a bank or legal authority).*`
  );

  return {
    reply: sections.join('\n\n'),
    modelName: 'FinShield Rule-Based Advisory Engine',
  };
}
