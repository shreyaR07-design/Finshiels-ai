import {
  CashfreeConfigStatus,
  CashfreeCreateOrderResponse,
  CashfreeServerTransaction,
  CashfreeVerifyOrderResponse,
  DirectUpiIntentSession,
  DirectUpiIntentStatus,
  IncidentRecord,
  MobileHandoffSession,
  MobileHandoffStatus,
  ScamAnalysisResult,
  ScamClassification,
  ScreenshotAnalysisResult,
  SecurePayRiskVerdict,
  UpiPaymentRiskAnalysis,
} from '../types';

async function parseJsonApiResponse(
  res: Response,
  serviceLabel: string
): Promise<any> {
  const contentType = (res.headers.get('content-type') || '').toLowerCase();
  const rawText = await res.text();
  const trimmed = rawText.trim();

  if (
    !contentType.includes('application/json') &&
    (trimmed.startsWith('<!doctype') || trimmed.startsWith('<html') || trimmed.startsWith('<'))
  ) {
    throw new Error(
      `${serviceLabel} received HTML instead of JSON (HTTP ${res.status}). Ensure the FinShield backend server is running.`
    );
  }

  let data: any = null;
  if (trimmed) {
    try {
      data = JSON.parse(trimmed);
    } catch {
      throw new Error(
        `${serviceLabel} returned malformed JSON (HTTP ${res.status}). Please retry.`
      );
    }
  }

  if (!res.ok) {
    throw new Error(data?.error || `${serviceLabel} failed (HTTP ${res.status}).`);
  }

  if (!data || typeof data !== 'object') {
    throw new Error(`${serviceLabel} returned an empty JSON payload (HTTP ${res.status}).`);
  }

  return data;
}

export async function checkServerHealth(): Promise<{
  aiAvailable: boolean;
  provider?: string;
  model: string;
  ruleBasedReady?: boolean;
  localOcrReady?: boolean;
  reason?: string;
}> {
  try {
    const res = await fetch('/api/health', {
      headers: { Accept: 'application/json' },
    });
    const data = await parseJsonApiResponse(res, 'Health check');
    return {
      aiAvailable: Boolean(data?.aiAvailable),
      provider: typeof data?.provider === 'string' ? data.provider : undefined,
      model: typeof data?.model === 'string' ? data.model : 'Rule-Based + Local OCR',
      ruleBasedReady: data?.ruleBasedReady !== undefined ? Boolean(data.ruleBasedReady) : true,
      localOcrReady: data?.localOcrReady !== undefined ? Boolean(data.localOcrReady) : true,
      reason: typeof data?.reason === 'string' ? data.reason : undefined,
    };
  } catch (err: any) {
    return {
      aiAvailable: false,
      provider: 'unavailable',
      model: 'unavailable',
      ruleBasedReady: false,
      localOcrReady: false,
      reason: err?.message || 'Unable to reach FinShield backend health endpoint.',
    };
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
  contextType?: string,
  imageOptions?: { imageBase64?: string; mimeType?: string; qrPayload?: string }
): Promise<ScamAnalysisResult> {
  const res = await fetch('/api/gemini/analyze-scam', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify({
      messageText,
      contextType,
      ...(imageOptions?.imageBase64
        ? {
            imageBase64: imageOptions.imageBase64,
            mimeType: imageOptions.mimeType || 'image/png',
          }
        : {}),
      ...(imageOptions?.qrPayload ? { qrPayload: imageOptions.qrPayload } : {}),
    }),
  });

  const data = await parseJsonApiResponse(res, 'AI scam analysis');

  if (typeof data?.riskScore !== 'number' || !data?.riskCategory || !data?.classification) {
    throw new Error('Scam analysis service returned an incomplete analysis report. Please retry.');
  }

  const normalizedScore = Math.max(0, Math.min(100, Math.round(data.riskScore)));
  const classification: ScamClassification =
    data.classification === 'Safe' ||
    data.classification === 'Suspicious' ||
    data.classification === 'High Risk'
      ? data.classification
      : deriveClassification(normalizedScore, data.riskCategory);

  const extractedText =
    typeof data.extractedText === 'string' && data.extractedText.trim()
      ? data.extractedText.trim()
      : undefined;

  const aiPowered = Boolean(data.aiPowered);

  return {
    classification,
    riskCategory: data.riskCategory,
    riskScore: normalizedScore,
    summary: data.summary || 'Scam risk analysis completed.',
    detectedIndicators: Array.isArray(data.detectedIndicators) ? data.detectedIndicators : [],
    suspiciousKeywords: Array.isArray(data.suspiciousKeywords) ? data.suspiciousKeywords : [],
    recommendedActions: Array.isArray(data.recommendedActions) ? data.recommendedActions : [],
    safeToEngage: Boolean(data.safeToEngage),
    scamTypeDetected: data.scamTypeDetected || 'Suspected Social-Engineering Scam',
    aiPowered,
    analysisMode:
      data.analysisMode === 'ai' || data.analysisMode === 'rule-based'
        ? data.analysisMode
        : aiPowered
          ? 'ai'
          : 'rule-based',
    modelName: data.modelName || (aiPowered ? 'AI Model' : 'Rule-Based Engine'),
    ...(typeof data.fallbackReason === 'string' && data.fallbackReason.trim()
      ? { fallbackReason: data.fallbackReason.trim() }
      : {}),
    timestamp: new Date().toISOString(),
    sourceText: messageText || extractedText || '',
    ...(extractedText ? { extractedText } : {}),
  };
}

export async function sendCopilotMessage(
  messages: { role: 'user' | 'assistant'; content: string }[],
  incidentContext?: any
): Promise<{
  reply: string;
  aiPowered: boolean;
  analysisMode?: 'ai' | 'rule-based';
  modelName?: string;
  fallbackReason?: string;
}> {
  const res = await fetch('/api/gemini/copilot-chat', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify({ messages, incidentContext }),
  });

  const data = await parseJsonApiResponse(res, 'AI Safety Copilot');
  const reply = typeof data?.reply === 'string' ? data.reply.trim() : '';
  if (!reply) {
    throw new Error('Safety Copilot returned an empty response. Please retry.');
  }

  const aiPowered = Boolean(data.aiPowered);

  return {
    reply,
    aiPowered,
    analysisMode:
      data.analysisMode === 'ai' || data.analysisMode === 'rule-based'
        ? data.analysisMode
        : aiPowered
          ? 'ai'
          : 'rule-based',
    modelName:
      typeof data.modelName === 'string' && data.modelName.trim()
        ? data.modelName.trim()
        : aiPowered
          ? 'AI Model'
          : 'Rule-Based Safety Engine',
    fallbackReason:
      typeof data.fallbackReason === 'string' && data.fallbackReason.trim()
        ? data.fallbackReason.trim()
        : undefined,
  };
}

export async function analyzeScreenshotImage(
  imageBase64: string,
  mimeType: string,
  qrPayload?: string
): Promise<ScreenshotAnalysisResult> {
  const res = await fetch('/api/gemini/analyze-screenshot', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify({
      imageBase64,
      mimeType,
      ...(qrPayload ? { qrPayload } : {}),
    }),
  });

  const data = await parseJsonApiResponse(res, 'Screenshot Vision OCR');
  if (typeof data?.riskScore !== 'number' || !data?.riskCategory) {
    throw new Error('Screenshot OCR returned an incomplete analysis payload.');
  }

  const aiPowered = Boolean(data.aiPowered);

  return {
    extractedText: typeof data.extractedText === 'string' ? data.extractedText : '',
    riskCategory: data.riskCategory,
    riskScore: Math.max(0, Math.min(100, Math.round(data.riskScore))),
    scamTypeDetected:
      typeof data.scamTypeDetected === 'string' && data.scamTypeDetected.trim()
        ? data.scamTypeDetected.trim()
        : undefined,
    summary: data.summary || 'Screenshot analyzed.',
    detectedIndicators: Array.isArray(data.detectedIndicators) ? data.detectedIndicators : [],
    recommendedActions: Array.isArray(data.recommendedActions) ? data.recommendedActions : [],
    aiPowered,
    analysisMode:
      data.analysisMode === 'ai' || data.analysisMode === 'rule-based'
        ? data.analysisMode
        : aiPowered
          ? 'ai'
          : 'rule-based',
    modelName:
      typeof data.modelName === 'string' && data.modelName.trim()
        ? data.modelName.trim()
        : aiPowered
          ? 'AI Vision Model'
          : 'Local Tesseract OCR + Rule-Based Engine',
    ...(typeof data.fallbackReason === 'string' && data.fallbackReason.trim()
      ? { fallbackReason: data.fallbackReason.trim() }
      : {}),
    extractedViaOcr: true,
  };
}

export async function transcribeAudio(
  audioBase64: string,
  mimeType: string
): Promise<{ transcript: string; aiPowered: boolean; modelName: string }> {
  const res = await fetch('/api/gemini/transcribe-audio', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify({ audioBase64, mimeType }),
  });

  const data = await parseJsonApiResponse(res, 'Audio transcription');

  if (typeof data?.transcript !== 'string' || !data.transcript.trim()) {
    throw new Error('Transcription service returned empty text. Please try recording again.');
  }

  return {
    transcript: data.transcript.trim(),
    aiPowered: Boolean(data.aiPowered),
    modelName: data.modelName || 'Audio Transcription',
  };
}

export async function analyzeUpiPayment(payload: {
  upiId: string;
  preferredPspHandle?: string;
  recipientName?: string;
  amount: number;
  transactionNote?: string;
  transactionRef?: string;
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
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify(payload),
  });

  const data = await parseJsonApiResponse(res, 'Payment risk analysis');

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

export async function fetchServerIncidents(): Promise<IncidentRecord[]> {
  const res = await fetch('/api/incidents', {
    headers: { Accept: 'application/json' },
  });
  const data = await parseJsonApiResponse(res, 'Incident repository fetch');
  return Array.isArray(data?.incidents) ? data.incidents : [];
}

export async function createServerIncident(
  incident: Omit<IncidentRecord, 'id' | 'caseNumber' | 'createdAt' | 'updatedAt' | 'notes'>
): Promise<IncidentRecord> {
  const res = await fetch('/api/incidents', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify(incident),
  });
  const data = await parseJsonApiResponse(res, 'Create incident');
  if (!data?.incident?.id) {
    throw new Error('Server returned an incomplete incident record.');
  }
  return data.incident as IncidentRecord;
}

export async function updateServerIncidentStatus(
  id: string,
  status: IncidentRecord['status']
): Promise<IncidentRecord> {
  const res = await fetch(`/api/incidents/${encodeURIComponent(id)}/status`, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify({ status }),
  });
  const data = await parseJsonApiResponse(res, 'Update incident status');
  return data.incident as IncidentRecord;
}

export async function addServerIncidentNote(
  id: string,
  text: string,
  author = 'Analyst User'
): Promise<IncidentRecord> {
  const res = await fetch(`/api/incidents/${encodeURIComponent(id)}/notes`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify({ text, author }),
  });
  const data = await parseJsonApiResponse(res, 'Append incident note');
  return data.incident as IncidentRecord;
}

export async function getCashfreeConfig(): Promise<CashfreeConfigStatus> {
  try {
    const res = await fetch('/api/cashfree/config', {
      headers: { Accept: 'application/json' },
    });
    const data = await parseJsonApiResponse(res, 'Cashfree config');
    return {
      configured: Boolean(data?.configured),
      environment: data?.environment === 'production' ? 'production' : 'sandbox',
      missingVars: Array.isArray(data?.missingVars) ? data.missingVars : undefined,
    };
  } catch {
    return {
      configured: false,
      environment: 'sandbox',
      missingVars: ['CASHFREE_APP_ID', 'CASHFREE_SECRET_KEY'],
    };
  }
}

export async function fetchCashfreeTransactions(): Promise<CashfreeServerTransaction[]> {
  try {
    const res = await fetch('/api/cashfree/transactions', {
      headers: { Accept: 'application/json' },
    });
    const data = await parseJsonApiResponse(res, 'Cashfree transactions');
    return Array.isArray(data?.transactions) ? data.transactions : [];
  } catch {
    return [];
  }
}

export async function createCashfreeOrder(payload: {
  upiId: string;
  preferredPspHandle?: string;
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
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify(payload),
  });

  const data = await parseJsonApiResponse(res, 'Cashfree order creation');

  const paymentSessionId =
    typeof data?.paymentSessionId === 'string' && data.paymentSessionId.trim()
      ? data.paymentSessionId.trim()
      : typeof data?.payment_session_id === 'string' && data.payment_session_id.trim()
        ? data.payment_session_id.trim()
        : '';

  if (!paymentSessionId || !data?.orderId) {
    throw new Error('Cashfree order endpoint returned an incomplete order response.');
  }

  return {
    ...data,
    paymentSessionId,
    payment_session_id: paymentSessionId,
  } as CashfreeCreateOrderResponse;
}

export async function verifyCashfreeOrder(
  orderId: string
): Promise<CashfreeVerifyOrderResponse> {
  const res = await fetch(`/api/cashfree/verify-order/${encodeURIComponent(orderId.trim())}`, {
    method: 'GET',
    headers: { Accept: 'application/json' },
  });

  const data = await parseJsonApiResponse(res, 'Cashfree payment verification');
  return data as CashfreeVerifyOrderResponse;
}

export async function createMobileHandoffSession(payload: {
  upiId: string;
  preferredPspHandle?: string;
  recipientName?: string;
  amount: number;
  transactionNote?: string;
  transactionRef?: string;
  verdict: SecurePayRiskVerdict;
  riskScore: number;
  confirmedByUser: boolean;
  suspiciousReviewConfirmed?: boolean;
  localDatabaseMatch?: {
    matched: boolean;
    reportCount?: number;
    reportedReason?: string;
    lastReported?: string;
  };
}): Promise<MobileHandoffSession> {
  const res = await fetch('/api/secure-pay/handoff', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify(payload),
  });
  const data = await parseJsonApiResponse(res, 'Mobile handoff session');
  return data.session as MobileHandoffSession;
}

export async function getMobileHandoffSession(
  handoffId: string
): Promise<MobileHandoffSession> {
  const res = await fetch(
    `/api/secure-pay/handoff/${encodeURIComponent(handoffId.trim())}`,
    {
      method: 'GET',
      headers: { Accept: 'application/json' },
    }
  );
  const data = await parseJsonApiResponse(res, 'Mobile handoff lookup');
  return data.session as MobileHandoffSession;
}

export async function claimMobileHandoffSession(
  handoffId: string,
  token?: string,
  claimProof?: string
): Promise<{ session: MobileHandoffSession; claimProof?: string }> {
  const res = await fetch(
    `/api/secure-pay/handoff/${encodeURIComponent(handoffId.trim())}/claim`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        ...(claimProof ? { 'x-handoff-claim': claimProof } : {}),
      },
      body: JSON.stringify({
        ...(token ? { token } : {}),
        ...(claimProof ? { claimProof } : {}),
      }),
    }
  );
  const data = await parseJsonApiResponse(res, 'Mobile handoff verification');
  return {
    session: data.session as MobileHandoffSession,
    claimProof: typeof data.claimProof === 'string' ? data.claimProof : claimProof,
  };
}

export async function updateMobileHandoffSession(
  handoffId: string,
  payload: {
    status: MobileHandoffStatus;
    selectedApp?: string;
    utrRef?: string;
    statusMessage?: string;
  },
  claimProof?: string
): Promise<MobileHandoffSession> {
  const res = await fetch(
    `/api/secure-pay/handoff/${encodeURIComponent(handoffId.trim())}`,
    {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        ...(claimProof ? { 'x-handoff-claim': claimProof } : {}),
      },
      body: JSON.stringify({
        ...payload,
        ...(claimProof ? { claimProof } : {}),
      }),
    }
  );
  const data = await parseJsonApiResponse(res, 'Mobile handoff update');
  return data.session as MobileHandoffSession;
}

export async function createDirectUpiIntentSession(payload: {
  upiId: string;
  preferredPspHandle?: string;
  recipientName?: string;
  amount: number;
  transactionNote?: string;
  transactionRef?: string;
  selectedApp?: string;
  verdict: SecurePayRiskVerdict;
  riskScore: number;
  confirmedByUser: boolean;
  suspiciousReviewConfirmed?: boolean;
  localDatabaseMatch?: {
    matched: boolean;
    reportCount?: number;
    reportedReason?: string;
    lastReported?: string;
  };
}): Promise<DirectUpiIntentSession> {
  const res = await fetch('/api/secure-pay/intents', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify(payload),
  });
  const data = await parseJsonApiResponse(res, 'Direct UPI intent session');
  return data.intent as DirectUpiIntentSession;
}

export async function getDirectUpiIntentSession(
  intentId: string
): Promise<DirectUpiIntentSession> {
  const res = await fetch(
    `/api/secure-pay/intents/${encodeURIComponent(intentId.trim())}`,
    {
      method: 'GET',
      headers: { Accept: 'application/json' },
    }
  );
  const data = await parseJsonApiResponse(res, 'Direct UPI intent lookup');
  return data.intent as DirectUpiIntentSession;
}

export async function updateDirectUpiIntentSession(
  intentId: string,
  payload: {
    status: DirectUpiIntentStatus;
    selectedApp?: string;
    utrRef?: string;
    statusMessage?: string;
  }
): Promise<DirectUpiIntentSession> {
  const res = await fetch(
    `/api/secure-pay/intents/${encodeURIComponent(intentId.trim())}`,
    {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify(payload),
    }
  );
  const data = await parseJsonApiResponse(res, 'Direct UPI intent update');
  return data.intent as DirectUpiIntentSession;
}



