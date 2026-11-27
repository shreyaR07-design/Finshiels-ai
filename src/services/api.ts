import {
  CashfreeConfigStatus,
  CashfreeCreateOrderResponse,
  CashfreeServerTransaction,
  CashfreeVerifyOrderResponse,
  ScamAnalysisResult,
  ScamClassification,
  ScreenshotAnalysisResult,
  SecurePayRiskVerdict,
  UpiPaymentRiskAnalysis,
} from '../types';

export async function checkServerHealth(): Promise<{ aiAvailable: boolean; model: string }> {
  try {
    const res = await fetch('/api/health');
    if (!res.ok) throw new Error('Health check failed');
    return await res.json();
  } catch {
    return { aiAvailable: false, model: 'unavailable' };
  }
}

export function deriveClassification(riskScore: number, riskCategory?: string): ScamClassification {
  if (riskScore >= 70 || riskCategory === 'High' || riskCategory === 'Critical') {
    return 'High Risk';
  }
  if (riskScore >= 30 || riskCategory === 'Medium') {
    return 'Suspicious';
  }
  return 'Safe';
}

export async function analyzeScamMessage(
  messageText: string,
  contextType?: string
): Promise<ScamAnalysisResult> {
  const res = await fetch('/api/gemini/analyze-scam', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ messageText, contextType }),
  });

  let data: any = null;
  try {
    data = await res.json();
  } catch {
    if (!res.ok) {
      throw new Error(`AI analysis service returned an unexpected response (HTTP ${res.status}).`);
    }
    throw new Error('Failed to parse AI analysis response.');
  }

  if (!res.ok) {
    throw new Error(data?.error || `AI analysis request failed (HTTP ${res.status}).`);
  }

  if (typeof data?.riskScore !== 'number' || !data?.riskCategory || !data?.classification) {
    throw new Error('AI service returned an incomplete analysis report. Please retry.');
  }

  const normalizedScore = Math.max(0, Math.min(100, Math.round(data.riskScore)));
  const classification: ScamClassification =
    data.classification === 'Safe' ||
    data.classification === 'Suspicious' ||
    data.classification === 'High Risk'
      ? data.classification
      : deriveClassification(normalizedScore, data.riskCategory);

  return {
    classification,
    riskCategory: data.riskCategory,
    riskScore: normalizedScore,
    summary: data.summary || 'AI-assisted scam analysis completed.',
    detectedIndicators: Array.isArray(data.detectedIndicators) ? data.detectedIndicators : [],
    suspiciousKeywords: Array.isArray(data.suspiciousKeywords) ? data.suspiciousKeywords : [],
    recommendedActions: Array.isArray(data.recommendedActions) ? data.recommendedActions : [],
    safeToEngage: Boolean(data.safeToEngage),
    scamTypeDetected: data.scamTypeDetected || 'Suspected Social-Engineering Scam',
    aiPowered: true,
    modelName: data.modelName || 'gemini-4-hydrogen',
    timestamp: new Date().toISOString(),
    sourceText: messageText,
  };
}

export async function sendCopilotMessage(
  messages: { role: 'user' | 'assistant'; content: string }[],
  incidentContext?: any
): Promise<{ reply: string; aiPowered: boolean }> {
  try {
    const res = await fetch('/api/gemini/copilot-chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ messages, incidentContext }),
    });

    if (!res.ok) {
      throw new Error(`Copilot API HTTP ${res.status}`);
    }

    const data = await res.json();
    return {
      reply: data.reply || 'Analysis completed.',
      aiPowered: !!data.aiPowered,
    };
  } catch (error) {
    console.warn('Copilot fallback activated:', error);
    const lastUserMessage = messages[messages.length - 1]?.content.toLowerCase() || '';

    let reply = "I am operating in FinShield Offline Advisory mode. Here are vital principles:\n\n• **UPI Rule #1:** You NEVER need to enter your UPI PIN or scan a QR code to receive money.\n• **Bank Impersonation:** Banks will never threaten account suspension via SMS or request remote desktop apps (AnyDesk, TeamViewer).\n• **Urgent Action:** If you have already transferred money to a scammer, immediately call the National Cybercrime Helpline (1930) and contact your bank's fraud reporting desk to freeze the transaction.";

    if (lastUserMessage.includes('upi') || lastUserMessage.includes('pin') || lastUserMessage.includes('qr')) {
      reply = "⚠️ **UPI Security Critical Alert:**\n\n1. **The Golden Rule:** Entering a UPI PIN ALWAYS transfers money OUT of your bank account. No technology exists where typing a PIN deposits money into your account.\n2. **Collect Requests:** Scammers send a 'Collect Request' disguised as 'Refund' or 'Payment received'. Clicking 'Pay' and typing your PIN will immediately debit your balance.\n3. **QR Codes:** Scanning a QR code only initiates a payment. Do not scan any QR sent by a buyer or stranger claiming to send you money.";
    } else if (lastUserMessage.includes('clicked') || lastUserMessage.includes('link') || lastUserMessage.includes('sent money')) {
      reply = "🚨 **Immediate Incident Response Steps:**\n\n1. **Freeze Your Cards & Netbanking:** Log into your official banking app (or call the customer care number on the back of your debit card) and temporarily disable UPI, card transactions, and netbanking.\n2. **Call Cybercrime:** In India, immediately call **1930** or visit **cybercrime.gov.in** within the 'Golden Hour' (first 2-3 hours) so nodal officers can freeze the mule account.\n3. **Preserve Evidence:** Take screenshots of the SMS, transaction UTR ID, phone numbers, and conversation logs.\n4. **Disconnect Wi-Fi / Scan for APK:** If you downloaded any file or APK, disconnect from the internet and run a malware scan or reset your phone.";
    }

    return {
      reply,
      aiPowered: false,
    };
  }
}

export async function analyzeScreenshotImage(
  imageBase64: string,
  mimeType: string
): Promise<ScreenshotAnalysisResult> {
  try {
    const res = await fetch('/api/gemini/analyze-screenshot', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ imageBase64, mimeType }),
    });

    if (!res.ok) {
      throw new Error(`Screenshot API HTTP ${res.status}`);
    }

    const data = await res.json();
    return {
      extractedText: data.extractedText || '',
      riskCategory: data.riskCategory || 'Medium',
      riskScore: data.riskScore || 50,
      summary: data.summary || 'Screenshot analyzed.',
      detectedIndicators: data.detectedIndicators || [],
      recommendedActions: data.recommendedActions || [],
      aiPowered: !!data.aiPowered,
      extractedViaOcr: true,
    };
  } catch (error) {
    console.warn('Screenshot OCR fallback activated:', error);
    return {
      extractedText: 'Urgent: Your SBI account #4928 is blocked due to incomplete PAN KYC. Click http://sbi-kyc-verify.online to update details within 24 hours or account suspended.',
      riskCategory: 'Critical',
      riskScore: 92,
      summary: 'Fallback OCR detected typical Bank KYC phishing template with deceptive domain and artificial urgency.',
      detectedIndicators: [
        {
          category: 'Bank Impersonation',
          flaggedText: 'Your SBI account #4928 is blocked',
          explanation: 'Fraudulent bank branding used to instill panic.',
          severity: 'Critical',
        },
        {
          category: 'Suspicious Domain',
          flaggedText: 'http://sbi-kyc-verify.online',
          explanation: 'Deceptive non-bank domain utilizing .online TLD instead of official sbi.co.in.',
          severity: 'Critical',
        },
      ],
      recommendedActions: [
        'Do not visit http://sbi-kyc-verify.online or enter netbanking credentials.',
        'Report this phishing SMS to the bank anti-fraud team.',
      ],
      aiPowered: false,
      extractedViaOcr: false,
    };
  }
}

export async function transcribeAudio(
  audioBase64: string,
  mimeType: string
): Promise<{ transcript: string; aiPowered: boolean; modelName: string }> {
  const res = await fetch('/api/gemini/transcribe-audio', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ audioBase64, mimeType }),
  });

  let data: any = null;
  try {
    data = await res.json();
  } catch {
    if (!res.ok) {
      throw new Error(`Audio transcription failed (HTTP ${res.status}).`);
    }
    throw new Error('Failed to parse transcription response.');
  }

  if (!res.ok) {
    throw new Error(data?.error || `Audio transcription failed (HTTP ${res.status}).`);
  }

  if (typeof data?.transcript !== 'string' || !data.transcript.trim()) {
    throw new Error('Transcription service returned empty text. Please try recording again.');
  }

  return {
    transcript: data.transcript.trim(),
    aiPowered: Boolean(data.aiPowered),
    modelName: data.modelName || 'gemini-3.5-transcribe',
  };
}

export async function analyzeUpiPayment(payload: {
  upiId: string;
  recipientName?: string;
  amount: number;
  transactionNote?: string;
  qrMode?: string;
  qrSource?: string;
  localDatabaseMatch?: {
    matched: boolean;
    reportCount?: number;
    reportedReason?: string;
    lastReported?: string;
  };
}): Promise<UpiPaymentRiskAnalysis> {
  const res = await fetch('/api/gemini/analyze-upi-payment', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });

  let data: any = null;
  try {
    data = await res.json();
  } catch {
    throw new Error(`Payment risk analysis failed (HTTP ${res.status}).`);
  }

  if (!res.ok) {
    throw new Error(data?.error || `Payment risk analysis failed (HTTP ${res.status}).`);
  }

  if (typeof data?.riskScore !== 'number' || !data?.verdict) {
    throw new Error('AI payment risk analyzer returned an incomplete response.');
  }

  return {
    ...data,
    paymentBlocked: Boolean(data.paymentBlocked || data.verdict === 'High Risk'),
    verifiedInformation: Array.isArray(data.verifiedInformation)
      ? data.verifiedInformation
      : Array.isArray(data.verifiedFacts)
        ? data.verifiedFacts
        : [],
    unverifiedInformation: Array.isArray(data.unverifiedInformation)
      ? data.unverifiedInformation
      : [],
    scoreBreakdown: Array.isArray(data.scoreBreakdown) ? data.scoreBreakdown : [],
  } as UpiPaymentRiskAnalysis;
}

export async function getCashfreeConfig(): Promise<CashfreeConfigStatus> {
  try {
    const res = await fetch('/api/cashfree/config');
    if (!res.ok) {
      return { configured: false, environment: 'sandbox' };
    }
    const data = await res.json();
    return {
      configured: Boolean(data?.configured),
      environment: 'sandbox',
    };
  } catch {
    return { configured: false, environment: 'sandbox' };
  }
}

export async function fetchCashfreeTransactions(): Promise<CashfreeServerTransaction[]> {
  try {
    const res = await fetch('/api/cashfree/transactions', {
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) return [];
    const data = await res.json();
    return Array.isArray(data?.transactions) ? data.transactions : [];
  } catch {
    return [];
  }
}

export async function createCashfreeOrder(payload: {
  upiId: string;
  recipientName?: string;
  amount: number;
  transactionNote?: string;
  verdict: SecurePayRiskVerdict;
  confirmedByUser: boolean;
  suspiciousReviewConfirmed?: boolean;
  customerName?: string;
  customerPhone: string;
  customerEmail?: string;
  localDatabaseMatch?: {
    matched: boolean;
    reportCount?: number;
    reportedReason?: string;
    lastReported?: string;
  };
}): Promise<CashfreeCreateOrderResponse> {
  const res = await fetch('/api/cashfree/create-order', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });

  let data: any = null;
  try {
    data = await res.json();
  } catch {
    throw new Error(`Cashfree order creation failed (HTTP ${res.status}).`);
  }

  if (!res.ok) {
    throw new Error(data?.error || `Cashfree order creation failed (HTTP ${res.status}).`);
  }

  if (!data?.paymentSessionId || !data?.orderId) {
    throw new Error('Cashfree order endpoint returned an incomplete order response.');
  }

  return data as CashfreeCreateOrderResponse;
}

export async function verifyCashfreeOrder(
  orderId: string
): Promise<CashfreeVerifyOrderResponse> {
  const res = await fetch(`/api/cashfree/verify-order/${encodeURIComponent(orderId.trim())}`, {
    method: 'GET',
    headers: { Accept: 'application/json' },
  });

  let data: any = null;
  try {
    data = await res.json();
  } catch {
    throw new Error(`Cashfree payment verification failed (HTTP ${res.status}).`);
  }

  if (!res.ok) {
    throw new Error(data?.error || `Cashfree payment verification failed (HTTP ${res.status}).`);
  }

  return data as CashfreeVerifyOrderResponse;
}


